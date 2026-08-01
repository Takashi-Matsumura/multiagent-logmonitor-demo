"use client";
import type { AgentRunRow } from "@/lib/db/queries";
import { AgentBadge } from "./AgentBadge";

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("ja-JP", { hour12: false });
}

export function AgentRunFeed({ runs }: { runs: AgentRunRow[] }) {
  if (runs.length === 0) {
    return <div className="text-sm text-muted p-6 text-center">エージェントの活動はまだありません。デモ生成を開始してください。</div>;
  }
  return (
    <ul className="divide-y divide-border text-xs">
      {runs.map((r) => (
        <li key={r.id} className={`px-4 py-2.5 ${r.status === "error" ? "bg-sev-critical/5" : ""}`}>
          <div className="flex items-center gap-2 flex-wrap font-mono">
            <span className="text-muted shrink-0">{formatTime(r.created_at)}</span>
            <AgentBadge agent={r.agent} />
            {r.status === "error" && <span className="text-sev-critical">エラー</span>}
            {r.latency_ms != null && <span className="text-muted">{r.latency_ms}ms</span>}
            {r.tokens_per_second != null && r.tokens_per_second > 0 && (
              <span className="text-muted">{r.tokens_per_second.toFixed(1)}tok/s</span>
            )}
            {r.slot_id != null && r.slot_id >= 0 && <span className="text-muted">slot#{r.slot_id}</span>}
          </div>
          {r.output_summary && <div className="mt-1 text-foreground/80">{r.output_summary}</div>}
          {r.error && <div className="mt-1 text-sev-critical">{r.error}</div>}
        </li>
      ))}
    </ul>
  );
}
