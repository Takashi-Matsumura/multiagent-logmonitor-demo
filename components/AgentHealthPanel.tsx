"use client";
import { useEffect, useState } from "react";

interface ServiceHealth {
  name: string;
  mode: "local" | "http";
  url: string | null;
  ok: boolean;
  latencyMs: number | null;
  pid: number | null;
  uptimeMs: number | null;
  queue: { active: number; pending: number; concurrency: number } | null;
}

interface HealthResponse {
  transport: "local" | "http";
  services: ServiceHealth[];
}

const AGENT_KEY_LABELS: Record<string, string> = {
  parser: "Parser",
  normalizer: "Normalizer",
  triage: "Triage",
  correlator: "Correlator",
  analyst: "Analyst",
  notifier: "Notifier",
};

function formatUptime(ms: number | null): string {
  if (ms == null) return "-";
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}秒`;
  return `${Math.floor(s / 60)}分${s % 60}秒`;
}

export function AgentHealthPanel() {
  const [data, setData] = useState<HealthResponse | null>(null);

  useEffect(() => {
    let alive = true;
    const tick = () => {
      fetch("/api/agent-health")
        .then((r) => r.json())
        .then((d: HealthResponse) => {
          if (alive) setData(d);
        })
        .catch(() => {});
    };
    tick();
    const id = setInterval(tick, 3000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  if (!data) return null;

  if (data.transport === "local") {
    return (
      <div className="rounded-lg border border-border bg-panel p-4">
        <div className="text-xs text-muted mb-1">プロセス構成</div>
        <p className="text-sm">
          現在は<strong>ローカルモード</strong>です。全エージェントが同一Next.jsプロセス内の関数呼び出しとして動作しています。
        </p>
        <p className="text-xs text-muted mt-2">
          <code>npm run agents:all</code> でエージェントを別プロセス化し、<code>AGENT_TRANSPORT=http</code>{" "}
          (または各エージェントの <code>*_URL</code>) を設定すると、この下にプロセスごとの死活状況が表示されます。
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-border bg-panel overflow-hidden">
      <div className="px-4 py-3 border-b border-border flex items-center justify-between">
        <h2 className="text-sm font-semibold">エージェントサービス死活状況</h2>
        <span className="text-xs text-muted">HTTPモード</span>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-px bg-border">
        {data.services.map((s) => (
          <div key={s.name} className="bg-panel p-3">
            <div className="flex items-center gap-2">
              <span className={`w-2 h-2 rounded-full shrink-0 ${s.mode === "local" ? "bg-muted" : s.ok ? "bg-emerald-500" : "bg-sev-critical"}`} />
              <span className="text-sm font-medium">{AGENT_KEY_LABELS[s.name] ?? s.name}</span>
            </div>
            <div className="text-xs text-muted mt-1">
              {s.mode === "local" ? (
                "ローカル実行"
              ) : s.ok ? (
                <>
                  pid {s.pid} ・ {formatUptime(s.uptimeMs)} ・ {s.latencyMs}ms
                </>
              ) : (
                "応答なし"
              )}
            </div>
            {s.queue && (
              <div className="text-xs text-muted mt-1">
                LLMキュー: {s.queue.active}/{s.queue.concurrency} 稼働 (待機{s.queue.pending})
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
