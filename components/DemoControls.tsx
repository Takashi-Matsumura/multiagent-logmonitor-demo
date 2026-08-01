"use client";
import { useEffect, useState } from "react";

interface ScenarioInfo {
  id: string;
  label: string;
}

export function DemoControls() {
  const [running, setRunning] = useState(false);
  const [scenarios, setScenarios] = useState<ScenarioInfo[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/demo")
      .then((r) => r.json())
      .then((d: { running: boolean; scenarios: ScenarioInfo[] }) => {
        setRunning(d.running);
        setScenarios(d.scenarios ?? []);
      })
      .catch(() => {});
  }, []);

  async function toggle() {
    setBusy(true);
    try {
      const res = await fetch("/api/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: running ? "stop" : "start" }),
      });
      const data = (await res.json()) as { running: boolean };
      setRunning(data.running);
    } finally {
      setBusy(false);
    }
  }

  async function inject(id: string) {
    setBusy(true);
    try {
      await fetch("/api/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "scenario", scenarioId: id }),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        onClick={toggle}
        disabled={busy}
        className={`px-3 py-1.5 rounded-md text-sm font-medium border transition-colors disabled:opacity-50 ${
          running
            ? "bg-sev-critical/10 text-sev-critical border-sev-critical/30 hover:bg-sev-critical/20"
            : "bg-accent/10 text-accent border-accent/30 hover:bg-accent/20"
        }`}
      >
        {running ? "● デモ生成 停止" : "▶ デモ生成 開始"}
      </button>
      {scenarios.length > 0 && (
        <>
          <div className="w-px h-5 bg-border mx-1" />
          {scenarios.map((s) => (
            <button
              key={s.id}
              onClick={() => inject(s.id)}
              disabled={busy}
              className="px-2.5 py-1.5 rounded-md text-xs border border-border bg-panel hover:bg-foreground/5 transition-colors disabled:opacity-50"
              title="このシナリオを即座に注入する"
            >
              {s.label}
            </button>
          ))}
        </>
      )}
    </div>
  );
}
