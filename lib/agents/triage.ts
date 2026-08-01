// [LLM] Triage エージェント
// ファネルを通過してきた「未知テンプレート」だけを LLM に渡し、重大度・分類・
// 日本語要約を得る。結果は templates テーブルにキャッシュされ、以後同じ
// フィンガープリントの再登場では LLM を呼ばない。
import { callLlmJson } from "../llm/client";
import { TRIAGE_SCHEMA, TRIAGE_SYSTEM_PROMPT, isTriageResult, type TriageResult } from "../llm/schemas";
import { recordAgentRun, saveTriageResult, type TemplateRow } from "../db/queries";

export async function triageTemplate(template: TemplateRow): Promise<TriageResult | null> {
  const userMessage = `テンプレート: ${template.pattern}\nサンプルログ: ${template.sample_message}`;
  try {
    const result = await callLlmJson({
      systemPrompt: TRIAGE_SYSTEM_PROMPT,
      userMessage,
      jsonSchema: TRIAGE_SCHEMA,
      validate: isTriageResult,
      maxTokens: 300,
      temperature: 0.1,
    });
    saveTriageResult(template.id, result.data, "ok");
    recordAgentRun({
      agent: "triage",
      refType: "template",
      refId: template.id,
      status: "ok",
      inputSummary: template.pattern.slice(0, 200),
      outputSummary: `${result.data.severity}/${result.data.category}: ${result.data.summary_ja}`,
      latencyMs: result.latencyMs,
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
      tokensPerSecond: result.tokensPerSecond,
      slotId: result.slotId,
    });
    return result.data;
  } catch (e) {
    saveTriageResult(template.id, null, "error");
    recordAgentRun({
      agent: "triage",
      refType: "template",
      refId: template.id,
      status: "error",
      inputSummary: template.pattern.slice(0, 200),
      error: e instanceof Error ? e.message : String(e),
    });
    return null;
  }
}
