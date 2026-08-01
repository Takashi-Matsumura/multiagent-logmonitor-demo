// [LLM] VulnReporter エージェント
// VulnScannerが検出した脆弱性を CVSS スコアだけでなく公開ポート・ホストの役割を踏まえて
// 優先順位付けする。個別に呼ぶと15件で2分かかるため、1回のバッチ呼び出しで処理する。
import { callLlmJson } from "../llm/client";
import { buildVulnPrioritySchema, isVulnPriorityResult, VULN_PRIORITY_SYSTEM_PROMPT } from "../llm/schemas";
import { listInventoryListening, listUnprioritizedVulns, recordAgentRun, savePriority, type VulnRow } from "../db/queries";

function describeVuln(v: VulnRow, listening: { proto: string; port: number; process: string | null }[]): string {
  const exposed = listening.some((l) => l.process && v.package_name.includes(l.process));
  const exposure = exposed ? "公開ポートで稼働中" : "公開状態は不明";
  return `[${v.id}] ${v.package_name} ${v.installed_version} (${v.cve_id}) CVSS ${v.cvss_score ?? "不明"} host=${v.host_name} ${exposure} 修正版=${v.fixed_version ?? "未提供"}`;
}

const BATCH_SIZE = 10; // 各項目の出力トークン数を考慮し、1回のn_predict予算内に収まる件数に抑える

/** 未優先順位付けの脆弱性を最大 BATCH_SIZE 件バッチで処理する。 */
export async function prioritizeVulnerabilities(): Promise<number> {
  const vulns = listUnprioritizedVulns(BATCH_SIZE);
  if (vulns.length === 0) return 0;

  const hostListening = new Map<string, { proto: string; port: number; process: string | null }[]>();
  for (const v of vulns) {
    if (!hostListening.has(v.host_name)) hostListening.set(v.host_name, listInventoryListening(v.host_name));
  }

  const userMessage = vulns.map((v) => describeVuln(v, hostListening.get(v.host_name) ?? [])).join("\n");
  const vulnIds = vulns.map((v) => String(v.id));

  try {
    const result = await callLlmJson({
      systemPrompt: VULN_PRIORITY_SYSTEM_PROMPT,
      userMessage,
      jsonSchema: buildVulnPrioritySchema(vulnIds),
      validate: isVulnPriorityResult,
      maxTokens: 1800,
      temperature: 0.2,
    });

    for (const item of result.data.items) {
      const vulnId = Number(item.vuln_id);
      if (Number.isFinite(vulnId)) savePriority(vulnId, item.priority, item.reason_ja, item.action_ja);
    }

    recordAgentRun({
      agent: "vuln_reporter",
      refType: "batch",
      refId: `${vulns.length}件`,
      status: "ok",
      inputSummary: `${vulns.length}件の脆弱性`,
      outputSummary: `${result.data.items.length}件の優先度を判定`,
      latencyMs: result.latencyMs,
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
      tokensPerSecond: result.tokensPerSecond,
      slotId: result.slotId,
    });
    return result.data.items.length;
  } catch (e) {
    recordAgentRun({
      agent: "vuln_reporter",
      refType: "batch",
      refId: `${vulns.length}件`,
      status: "error",
      error: e instanceof Error ? e.message : String(e),
    });
    return 0;
  }
}
