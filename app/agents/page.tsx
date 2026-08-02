import { PageHeader } from "@/components/PageHeader";
import { QueueGauge } from "@/components/QueueGauge";
import { AgentStatsPanel } from "@/components/AgentStatsPanel";
import { AgentActivityLive } from "@/components/AgentActivityLive";
import { AgentHealthPanel } from "@/components/AgentHealthPanel";

export const dynamic = "force-dynamic";

export default function AgentsPage() {
  return (
    <>
      <PageHeader
        title="エージェント稼働状況"
        description="全10エージェントの実行トレース・レイテンシ・トークン統計・LLMキューの状態"
      />
      <div className="p-6 space-y-6">
        <AgentHealthPanel />
        <QueueGauge />
        <div className="rounded-lg border border-border bg-panel overflow-hidden">
          <div className="px-4 py-3 border-b border-border">
            <h2 className="text-sm font-semibold">直近1時間のエージェント別統計</h2>
          </div>
          <AgentStatsPanel />
        </div>
        <AgentActivityLive />
      </div>
    </>
  );
}
