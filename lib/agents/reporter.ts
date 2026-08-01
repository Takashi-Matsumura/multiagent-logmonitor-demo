// [LLM] Reporter エージェント
// 直近24時間のインシデント・未対応の脆弱性状況をまとめた日次サマリレポートを
// Markdown形式で生成する。JSON Schemaで縛らず自由文で生成する (レポートらしい文章にするため)。
import { callLlmText } from "../llm/client";
import { listAllOpenVulns, listIncidents, recordAgentRun, saveReport } from "../db/queries";

const REPORTER_SYSTEM_PROMPT = `あなたはLinuxサーバの24時間365日運用監視を担当する日次サマリレポート作成エージェントです。
直近24時間のインシデント状況と、現在未対応の脆弱性状況を踏まえ、日本語でMarkdown形式の日次運用報告書を作成してください。

- 見出し(##)と箇条書きを使うこと
- 担当者が朝会で読み上げられる程度の分量 (300〜500字程度) に収めること
- インシデントが0件なら「大きな異常はありませんでした」といった趣旨を簡潔に書くこと
- 前置きの挨拶文は不要。本文から始めること`;

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export async function generateDailyReport(): Promise<{ id: number; contentMd: string } | null> {
  const sinceIso = new Date(Date.now() - ONE_DAY_MS).toISOString();
  const recentIncidents = listIncidents(200).filter((i) => i.opened_at >= sinceIso);
  const openVulns = listAllOpenVulns();

  const incidentSummary =
    recentIncidents.length > 0
      ? recentIncidents.map((i) => `- [${i.severity}] ${i.title} (${i.host_name}, ${i.event_count}件, 状態:${i.status})`).join("\n")
      : "該当なし";

  const p1 = openVulns.filter((v) => v.priority === "P1").length;
  const p2 = openVulns.filter((v) => v.priority === "P2").length;
  const unprioritized = openVulns.filter((v) => !v.priority).length;
  const vulnSummary =
    openVulns.length > 0 ? `合計${openVulns.length}件 (P1:${p1}件 / P2:${p2}件 / 判定待ち:${unprioritized}件)` : "該当なし";

  const userMessage = `[直近24時間のインシデント]\n${incidentSummary}\n\n[未対応の脆弱性]\n${vulnSummary}`;

  try {
    const result = await callLlmText({
      systemPrompt: REPORTER_SYSTEM_PROMPT,
      userMessage,
      maxTokens: 800,
      temperature: 0.4,
    });

    const title = `日次運用サマリ ${new Date().toISOString().slice(0, 10)}`;
    const id = saveReport({ kind: "daily_summary", title, contentMd: result.text });

    recordAgentRun({
      agent: "reporter",
      refType: "batch",
      refId: "daily",
      status: "ok",
      inputSummary: `インシデント${recentIncidents.length}件 / 脆弱性${openVulns.length}件`,
      outputSummary: result.text.slice(0, 200),
      latencyMs: result.latencyMs,
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
      tokensPerSecond: result.tokensPerSecond,
      slotId: result.slotId,
    });
    return { id, contentMd: result.text };
  } catch (e) {
    recordAgentRun({
      agent: "reporter",
      refType: "batch",
      refId: "daily",
      status: "error",
      error: e instanceof Error ? e.message : String(e),
    });
    return null;
  }
}
