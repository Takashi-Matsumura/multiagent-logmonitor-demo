"use client";
import { useEffect, useState } from "react";

interface QueueState {
  active: number;
  pending: number;
  concurrency: number;
}

export function QueueGauge() {
  const [state, setState] = useState<QueueState | null>(null);

  useEffect(() => {
    let alive = true;
    const tick = () => {
      fetch("/api/queue")
        .then((r) => r.json())
        .then((d: QueueState) => {
          if (alive) setState(d);
        })
        .catch(() => {});
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  if (!state) return null;
  const slots = Array.from({ length: state.concurrency }, (_, i) => i < state.active);

  return (
    <div className="rounded-lg border border-border bg-panel p-4">
      <div className="text-xs text-muted mb-2">LLM推論キュー (llama.cpp 実測4スロット並列)</div>
      <div className="flex items-center gap-2">
        {slots.map((busy, i) => (
          <div
            key={i}
            className={`h-8 flex-1 rounded transition-colors ${busy ? "bg-accent animate-pulse" : "bg-border"}`}
            title={busy ? `slot#${i}: 処理中` : `slot#${i}: 空き`}
          />
        ))}
      </div>
      <div className="text-xs text-muted mt-2">
        実行中 {state.active} / 待機中 {state.pending}
      </div>
    </div>
  );
}
