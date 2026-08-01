"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function ReportGenerateButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function generate() {
    setBusy(true);
    try {
      const res = await fetch("/api/reports", { method: "POST" });
      const data = (await res.json()) as { id?: number };
      if (data.id) {
        router.push(`/reports/${data.id}`);
      } else {
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      onClick={generate}
      disabled={busy}
      className="px-3 py-1.5 rounded-md text-sm font-medium border border-accent/30 bg-accent/10 text-accent hover:bg-accent/20 transition-colors disabled:opacity-50"
    >
      {busy ? "生成中..." : "日次サマリを生成"}
    </button>
  );
}
