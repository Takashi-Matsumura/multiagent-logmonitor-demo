"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function IncidentStatusButton({ incidentId, status }: { incidentId: number; status: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  if (status === "resolved") {
    return null;
  }

  async function resolve() {
    setBusy(true);
    try {
      await fetch(`/api/incidents/${incidentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "resolved" }),
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      disabled={busy}
      onClick={resolve}
      className="text-xs px-3 py-1.5 rounded border border-border hover:bg-foreground/5 transition-colors disabled:opacity-50"
    >
      解決済みにする
    </button>
  );
}
