"use client";
// /api/stream (SSE) を購読し、アラートとエージェント実行トレースをリアルタイムに保持するフック。
import { useEffect, useState } from "react";
import type { AlertRow, AgentRunRow } from "@/lib/db/queries";

export function useLiveStream(maxAlerts = 100, maxRuns = 200) {
  const [alerts, setAlerts] = useState<AlertRow[]>([]);
  const [agentRuns, setAgentRuns] = useState<AgentRunRow[]>([]);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const es = new EventSource("/api/stream");

    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);

    es.addEventListener("alert", (ev) => {
      const data = JSON.parse((ev as MessageEvent).data) as AlertRow;
      setAlerts((prev) => {
        const idx = prev.findIndex((a) => a.id === data.id);
        const next = idx >= 0 ? [...prev.slice(0, idx), data, ...prev.slice(idx + 1)] : [data, ...prev];
        next.sort((a, b) => new Date(b.last_at).getTime() - new Date(a.last_at).getTime());
        return next.slice(0, maxAlerts);
      });
    });

    es.addEventListener("agent_run", (ev) => {
      const data = JSON.parse((ev as MessageEvent).data) as AgentRunRow;
      setAgentRuns((prev) => {
        if (prev.some((r) => r.id === data.id)) return prev;
        return [data, ...prev].slice(0, maxRuns);
      });
    });

    return () => es.close();
  }, [maxAlerts, maxRuns]);

  return { alerts, agentRuns, connected };
}
