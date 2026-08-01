import { agentRunStatsInLast } from "@/lib/db/queries";
import { AgentBadge } from "./AgentBadge";

const ONE_HOUR_MS = 60 * 60 * 1000;

export function AgentStatsPanel() {
  const stats = agentRunStatsInLast(ONE_HOUR_MS);

  if (stats.length === 0) {
    return <div className="text-sm text-muted p-4">直近1時間の実行データがありません。</div>;
  }

  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-xs text-muted border-b border-border">
          <th className="px-4 py-2 font-normal">エージェント</th>
          <th className="px-4 py-2 font-normal">実行回数</th>
          <th className="px-4 py-2 font-normal">平均レイテンシ</th>
          <th className="px-4 py-2 font-normal">エラー数</th>
        </tr>
      </thead>
      <tbody>
        {stats.map((s) => (
          <tr key={s.agent} className="border-b border-border last:border-0">
            <td className="px-4 py-2">
              <AgentBadge agent={s.agent} />
            </td>
            <td className="px-4 py-2 tabular-nums">{s.count}</td>
            <td className="px-4 py-2 tabular-nums">{Math.round(s.avg_latency_ms ?? 0)}ms</td>
            <td className={`px-4 py-2 tabular-nums ${s.error_count > 0 ? "text-sev-critical" : ""}`}>{s.error_count}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
