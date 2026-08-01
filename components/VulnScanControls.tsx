"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function VulnScanControls() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function seed() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "seed_inventory" }),
      });
      const data = (await res.json()) as { hosts: number; found: number };
      setMessage(`${data.hosts}ホストに投入、${data.found}件の脆弱性を検出しました`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function rescan() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = (await res.json()) as { hosts?: number; found?: number; error?: string };
      setMessage(data.error ?? `${data.hosts}ホストを再スキャンしました (検出${data.found}件)`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-2 flex-wrap justify-end">
      {message && <span className="text-xs text-muted">{message}</span>}
      <button
        onClick={seed}
        disabled={busy}
        className="px-3 py-1.5 rounded-md text-sm font-medium border border-accent/30 bg-accent/10 text-accent hover:bg-accent/20 transition-colors disabled:opacity-50"
      >
        デモインベントリ投入 + スキャン
      </button>
      <button
        onClick={rescan}
        disabled={busy}
        className="px-3 py-1.5 rounded-md text-sm border border-border hover:bg-foreground/5 transition-colors disabled:opacity-50"
      >
        再スキャン
      </button>
    </div>
  );
}
