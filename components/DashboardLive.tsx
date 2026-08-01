"use client";
import { useLiveStream } from "@/hooks/useLiveStream";
import { AlertList } from "./AlertList";
import { AgentRunFeed } from "./AgentRunFeed";
import { Panel, ConnectionBadge } from "./Panel";

export function DashboardLive() {
  const { alerts, agentRuns, connected } = useLiveStream(20, 60);
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <Panel title="最近のアラート" actions={<ConnectionBadge connected={connected} />}>
        <AlertList alerts={alerts.slice(0, 10)} />
      </Panel>
      <Panel title="エージェント活動 (ライブ)" actions={<ConnectionBadge connected={connected} />}>
        <AgentRunFeed runs={agentRuns.slice(0, 30)} />
      </Panel>
    </div>
  );
}
