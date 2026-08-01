import { SparkleIcon } from "./icons";

export const AGENT_LABELS: Record<string, string> = {
  parser: "Parser（解析）",
  normalizer: "Normalizer（正規化）",
  triage: "Triage（一次切り分け）",
  correlator: "Correlator（相関分析）",
  analyst: "Analyst（根本原因）",
  vuln_scanner: "VulnScanner（脆弱性検出）",
  vuln_reporter: "VulnReporter（脆弱性優先度）",
  reporter: "Reporter（レポート）",
  notifier: "Notifier（通知）",
  supervisor: "Supervisor（統括）",
};

const LLM_AGENTS = new Set(["triage", "analyst", "vuln_reporter", "reporter"]);

export function isLlmAgent(agent: string): boolean {
  return LLM_AGENTS.has(agent);
}

export function AgentBadge({ agent }: { agent: string }) {
  const llm = isLlmAgent(agent);
  const label = AGENT_LABELS[agent] ?? agent;
  const cls = llm
    ? "bg-accent/15 text-accent border-accent/30"
    : "bg-muted/10 text-muted border-muted/30";
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium border whitespace-nowrap ${cls}`}>
      {llm && (
        <span title="LLM推論エージェント">
          <SparkleIcon className="w-3 h-3" />
        </span>
      )}
      {label}
    </span>
  );
}
