"use client";
import { useLiveStream } from "@/hooks/useLiveStream";
import { AgentRunFeed } from "./AgentRunFeed";
import { Panel, ConnectionBadge } from "./Panel";

export function AgentActivityLive() {
  const { agentRuns, connected } = useLiveStream(0, 300);
  return (
    <Panel title="エージェント実行トレース (ライブ)" actions={<ConnectionBadge connected={connected} />}>
      <AgentRunFeed runs={agentRuns} />
    </Panel>
  );
}
