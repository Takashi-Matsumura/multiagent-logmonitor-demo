"use client";
import { useMemo, useState } from "react";
import { useLiveStream } from "@/hooks/useLiveStream";
import { AlertList } from "./AlertList";
import { ConnectionBadge } from "./Panel";

export function AlertsBoard() {
  const { alerts, connected } = useLiveStream(300, 0);
  const [overrides, setOverrides] = useState<Record<number, "acked" | "closed">>({});
  const [filter, setFilter] = useState<"open" | "all">("open");

  async function changeStatus(id: number, status: "acked" | "closed") {
    setOverrides((prev) => ({ ...prev, [id]: status }));
    await fetch(`/api/alerts/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    }).catch(() => {});
  }

  const merged = useMemo(
    () => alerts.map((a) => (overrides[a.id] ? { ...a, status: overrides[a.id] } : a)),
    [alerts, overrides]
  );
  const filtered = filter === "open" ? merged.filter((a) => a.status !== "closed") : merged;

  return (
    <div className="rounded-lg border border-border bg-panel overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-border">
        <div className="flex items-center gap-1 text-sm">
          <button
            onClick={() => setFilter("open")}
            className={`px-2.5 py-1 rounded ${filter === "open" ? "bg-accent/10 text-accent" : "text-muted hover:text-foreground"}`}
          >
            未クローズ
          </button>
          <button
            onClick={() => setFilter("all")}
            className={`px-2.5 py-1 rounded ${filter === "all" ? "bg-accent/10 text-accent" : "text-muted hover:text-foreground"}`}
          >
            すべて
          </button>
        </div>
        <ConnectionBadge connected={connected} />
      </div>
      <AlertList alerts={filtered} onChangeStatus={changeStatus} />
    </div>
  );
}
