// [決定的] Pipeline (旧 Supervisor)
// ログ取り込みパイプライン全体のオーケストレーション:
//   Parser -> Normalizer -> (キャッシュ済みなら Notifier だけ / 未知なら Triage(LLM) -> Notifier)
//   -> Correlator (バースト検知) -> [新規インシデントのみ] Analyst(LLM)
//
// エージェント単位でトランスポートを切り替えられる設計にしている:
//   各エージェントに対応する `*_URL` 環境変数が設定されていれば別プロセスへHTTP呼び出し、
//   未設定ならローカル関数を直接呼ぶ (resolveAgentUrl を参照)。これにより「1エージェントだけ
//   切り出して単体デバッグする」「ローカル呼び出しとの通信コストを実測する」が両方できる。
//   何も設定しなければ全エージェントがローカル関数呼び出しになり、既存の動作と完全に同じ
//   (回帰リスクゼロ)。
//
// 設計の要点 (実測に基づく):
//   決定的処理 (Parser/Normalizer/DB書き込み) は同期的に高速実行して即座に返す。
//   LLM 呼び出し (Triage) は fire-and-forget で背景実行し、取り込み側 (デモ生成器や
//   /api/ingest) のレイテンシを LLM の速度 (実測 1.5件/秒) に引きずられないようにする。
//   既知テンプレートは LLM を一切呼ばずに即アラート判定できる。
import { parseLogLine } from "./parser";
import { normalizeEvent } from "./normalizer";
import { triageTemplate } from "./triage";
import { notifyIfNeeded } from "./notifier";
import { embedAndClusterTemplate, evaluateBurst, type BurstResult } from "./correlator";
import { analyzeIncident } from "./analyst";
import { callAgent, resolveAgentUrl } from "./transport/client";
import type { IngestResult, ParsedLogEvent } from "./types";
import {
  findTemplateById,
  hasEmbedding,
  insertEvent,
  insertRawEvent,
  recordAgentRun,
  upsertHost,
  upsertTemplateOccurrence,
} from "../db/queries";

const PARSER_URL = resolveAgentUrl(process.env.PARSER_URL, 4101);
const NORMALIZER_URL = resolveAgentUrl(process.env.NORMALIZER_URL, 4102);
const TRIAGE_URL = resolveAgentUrl(process.env.TRIAGE_URL, 4103);
const CORRELATOR_URL = resolveAgentUrl(process.env.CORRELATOR_URL, 4104);
const ANALYST_URL = resolveAgentUrl(process.env.ANALYST_URL, 4105);
const NOTIFIER_URL = resolveAgentUrl(process.env.NOTIFIER_URL, 4106);

// 同一テンプレートへの多重 LLM/埋め込み 呼び出しを防ぐ (バーストで同時に大量の同一未知ログが来た場合)
const inFlightTriage = new Set<number>();
const inFlightEmbedding = new Set<number>();

/** 取り込みパイプラインの入口。1行のログを処理する。 */
export async function ingestLine(hostNameHint: string, source: string, rawLine: string): Promise<IngestResult> {
  const rawEventId = insertRawEvent(hostNameHint, source, rawLine);
  const receivedAtIso = new Date().toISOString();

  const t0 = performance.now();
  const parsed: ParsedLogEvent = PARSER_URL
    ? await callAgent(PARSER_URL, "/parse", { hostNameHint, rawLine, receivedAtIso }, { timeoutMs: 2000 })
    : parseLogLine(rawLine, hostNameHint, new Date(receivedAtIso));
  recordAgentRun({
    agent: "parser",
    refType: "raw_event",
    refId: rawEventId,
    status: "ok",
    inputSummary: rawLine.slice(0, 160),
    outputSummary: `host=${parsed.host} program=${parsed.program ?? "?"}`,
    latencyMs: Math.round(performance.now() - t0),
  });

  upsertHost(parsed.host);

  const t1 = performance.now();
  const normalized = NORMALIZER_URL
    ? await callAgent<{ pattern: string; fingerprint: string }>(NORMALIZER_URL, "/normalize", { parsed }, { timeoutMs: 2000 })
    : normalizeEvent(parsed);
  const template = upsertTemplateOccurrence(normalized.fingerprint, normalized.pattern, parsed.message);
  recordAgentRun({
    agent: "normalizer",
    refType: "template",
    refId: template.id,
    status: "ok",
    inputSummary: parsed.message.slice(0, 160),
    outputSummary: normalized.pattern.slice(0, 160),
    latencyMs: Math.round(performance.now() - t1),
  });

  const eventId = insertEvent({
    rawEventId,
    hostName: parsed.host,
    ts: parsed.ts,
    facility: parsed.facility,
    syslogSeverity: parsed.syslogSeverity,
    program: parsed.program,
    pid: parsed.pid,
    message: parsed.message,
    fingerprint: normalized.fingerprint,
    templateId: template.id,
  });

  if (!hasEmbedding(template.id) && !inFlightEmbedding.has(template.id)) {
    // まだ埋め込みがないテンプレートだけ埋め込み+クラスタリングする (occurrence_countではなく
    // 埋め込みの有無で判定することで、過去に失敗/未処理のテンプレートも次回発生時に自然に回収される)
    inFlightEmbedding.add(template.id);
    const run = CORRELATOR_URL
      ? callAgent(CORRELATOR_URL, "/embed-cluster", { templateId: template.id, pattern: normalized.pattern }, { timeoutMs: 60_000 })
      : embedAndClusterTemplate(template.id, normalized.pattern);
    void run.catch((e) => console.error("[pipeline] embed-cluster失敗:", e)).finally(() => inFlightEmbedding.delete(template.id));
  }

  const needsTriage = template.triage_status !== "ok";
  if (needsTriage) {
    if (!inFlightTriage.has(template.id)) {
      inFlightTriage.add(template.id);
      void triageAndNotify(template.id, parsed.host).finally(() => inFlightTriage.delete(template.id));
    }
  } else {
    void dispatchNotify(template.id, parsed.host);
    void dispatchBurst(template.id, parsed.host);
  }

  return { eventId, templateId: template.id, hostName: parsed.host, triagePending: needsTriage };
}

async function triageAndNotify(templateId: number, hostName: string): Promise<void> {
  if (TRIAGE_URL) {
    try {
      // triage は非冪等 (LLM呼び出し) なのでリトライしない。サービス側が自身の agent_runs に
      // 成否を記録するので、ここでの失敗はログのみで良い。
      await callAgent(TRIAGE_URL, "/triage", { templateId }, { timeoutMs: 180_000 });
    } catch (e) {
      console.error("[pipeline] triage失敗:", e);
      return;
    }
  } else {
    const template = findTemplateById(templateId);
    if (!template) return;
    const result = await triageTemplate(template); // 自己記録
    if (!result) return; // トリアージ失敗時はアラート化しない (次回発生時に再トライされる)
  }
  await dispatchNotify(templateId, hostName);
  await dispatchBurst(templateId, hostName);
}

async function dispatchNotify(templateId: number, hostName: string): Promise<void> {
  if (NOTIFIER_URL) {
    await callAgent(NOTIFIER_URL, "/notify", { templateId, hostName }, { timeoutMs: 30_000 }).catch((e) =>
      console.error("[pipeline] notify失敗:", e)
    );
    return;
  }
  const template = findTemplateById(templateId);
  if (!template) return;
  await notifyIfNeeded(template, hostName); // 自己記録
}

async function dispatchBurst(templateId: number, hostName: string): Promise<void> {
  if (CORRELATOR_URL) {
    // Correlatorサービス自身が (自分の環境変数 ANALYST_URL を見て) Analystへ直接ディスパッチする。
    // Pipelineはここを仲介しない — Supervisorを経由しない「エージェント→エージェント」直接呼び出しを
    // プロセス境界をまたいで再現するため (agent-services/correlator.ts を参照)。
    await callAgent(CORRELATOR_URL, "/evaluate-burst", { templateId, hostName }, { timeoutMs: 15_000 }).catch((e) =>
      console.error("[pipeline] evaluate-burst失敗:", e)
    );
    return;
  }

  const template = findTemplateById(templateId);
  if (!template) return;
  const incident: BurstResult | null = await evaluateBurst(template, hostName); // 自己記録
  if (!incident) return;

  if (ANALYST_URL) {
    void callAgent(ANALYST_URL, "/analyze", { incidentId: incident.incidentId }, { timeoutMs: 180_000 }).catch((e) =>
      console.error("[pipeline] analyze失敗:", e)
    );
  } else {
    void analyzeIncident(incident.incidentId); // 自己記録
  }
}
