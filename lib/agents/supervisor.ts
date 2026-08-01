// [決定的] Supervisor
// パイプライン全体のオーケストレーション:
//   Parser -> Normalizer -> (キャッシュ済みなら Notifier だけ / 未知なら Triage(LLM) -> Notifier)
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
import { embedAndClusterTemplate, evaluateBurst } from "./correlator";
import {
  findTemplateById,
  hasEmbedding,
  insertEvent,
  insertRawEvent,
  recordAgentRun,
  upsertHost,
  upsertTemplateOccurrence,
} from "../db/queries";

// 同一テンプレートへの多重 LLM/埋め込み 呼び出しを防ぐ (バーストで同時に大量の同一未知ログが来た場合)
const inFlightTriage = new Set<number>();
const inFlightEmbedding = new Set<number>();

export interface IngestResult {
  eventId: number;
  templateId: number;
  hostName: string;
  triagePending: boolean;
}

/** 取り込みパイプラインの入口。1行のログを処理する。 */
export function ingestLine(hostNameHint: string, source: string, rawLine: string): IngestResult {
  const rawEventId = insertRawEvent(hostNameHint, source, rawLine);

  const t0 = performance.now();
  const parsed = parseLogLine(rawLine, hostNameHint);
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
  const normalized = normalizeEvent(parsed);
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
    void embedAndClusterTemplate(template.id, normalized.pattern).finally(() => inFlightEmbedding.delete(template.id));
  }

  const needsTriage = template.triage_status !== "ok";
  if (needsTriage) {
    if (!inFlightTriage.has(template.id)) {
      inFlightTriage.add(template.id);
      void triageAndNotify(template.id, parsed.host).finally(() => inFlightTriage.delete(template.id));
    }
  } else {
    void notifyIfNeeded(template, parsed.host);
    void evaluateBurst(template, parsed.host);
  }

  return { eventId, templateId: template.id, hostName: parsed.host, triagePending: needsTriage };
}

async function triageAndNotify(templateId: number, hostName: string): Promise<void> {
  const template = findTemplateById(templateId);
  if (!template) return;
  const result = await triageTemplate(template);
  if (!result) return; // トリアージ失敗時はアラート化しない (次回発生時に再トライされる)
  const updated = findTemplateById(templateId);
  if (!updated) return;
  await notifyIfNeeded(updated, hostName);
  await evaluateBurst(updated, hostName);
}
