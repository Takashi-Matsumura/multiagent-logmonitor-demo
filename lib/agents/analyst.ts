// [LLM] Analyst エージェント
// Correlator が起票したインシデント (相関済みイベント群) に対して根本原因を推定する。
// トリアージより低頻度・高コストな呼び出しのため、インシデント単位でのみ実行する。
//
// 多重分析防止ガード (inFlightAnalysis) はこの関数自身が持つ。以前は呼び出し元の
// Correlator側にあったが、「同一インシデントへの多重分析を防ぐ」という不変条件は
// Analyst自身が守るべき責務であり、こうすることでローカル呼び出し・別プロセスからの
// HTTP呼び出しのどちらの経路でも同じ関数を通る限り自動的に効く。
import { callLlmJson } from "../llm/client";
import { ANALYST_SCHEMA, ANALYST_SYSTEM_PROMPT, isAnalystResult } from "../llm/schemas";
import { findIncidentById, listClusterTemplates, listRecentEventsForClusterHost, recordAgentRun, saveIncidentAnalysis } from "../db/queries";

const inFlightAnalysis = new Set<number>();

export async function analyzeIncident(incidentId: number): Promise<void> {
  if (inFlightAnalysis.has(incidentId)) return;
  inFlightAnalysis.add(incidentId);
  try {
    await analyzeIncidentInternal(incidentId);
  } finally {
    inFlightAnalysis.delete(incidentId);
  }
}

async function analyzeIncidentInternal(incidentId: number): Promise<void> {
  const incident = findIncidentById(incidentId);
  if (!incident || incident.cluster_id === null || !incident.host_name) return;

  const templates = listClusterTemplates(incident.cluster_id);
  const events = listRecentEventsForClusterHost(incident.cluster_id, incident.host_name, 20);

  const templateSummary = templates
    .map((t) => `- [${t.severity ?? "未分類"}] ${t.category ?? ""}/${t.component ?? ""}: ${t.summary_ja ?? t.pattern}`)
    .join("\n");
  const eventSummary = events
    .slice(0, 15)
    .map((e) => `${e.ts} ${e.program ?? ""}: ${e.message}`)
    .join("\n");

  const userMessage = `ホスト: ${incident.host_name}\nインシデントタイトル: ${incident.title}\n直近${incident.event_count}件のイベント\n\n[関連テンプレート]\n${templateSummary}\n\n[直近のイベント抜粋]\n${eventSummary}`;

  try {
    const result = await callLlmJson({
      systemPrompt: ANALYST_SYSTEM_PROMPT,
      userMessage,
      jsonSchema: ANALYST_SCHEMA,
      validate: isAnalystResult,
      maxTokens: 500,
      temperature: 0.2,
    });
    saveIncidentAnalysis(incidentId, result.data);
    recordAgentRun({
      agent: "analyst",
      refType: "incident",
      refId: incidentId,
      status: "ok",
      inputSummary: incident.title,
      outputSummary: result.data.root_cause_ja,
      latencyMs: result.latencyMs,
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
      tokensPerSecond: result.tokensPerSecond,
      slotId: result.slotId,
    });
  } catch (e) {
    recordAgentRun({
      agent: "analyst",
      refType: "incident",
      refId: incidentId,
      status: "error",
      inputSummary: incident.title,
      error: e instanceof Error ? e.message : String(e),
    });
  }
}
