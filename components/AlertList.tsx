"use client";
import type { AlertRow } from "@/lib/db/queries";
import { SeverityBadge } from "./SeverityBadge";

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString("ja-JP", { hour12: false });
}

export function AlertList({
  alerts,
  onChangeStatus,
}: {
  alerts: AlertRow[];
  onChangeStatus?: (id: number, status: "acked" | "closed") => void;
}) {
  if (alerts.length === 0) {
    return <div className="text-sm text-muted p-6 text-center">アラートはまだありません。</div>;
  }
  return (
    <ul className="divide-y divide-border">
      {alerts.map((a) => (
        <li key={a.id} className="px-4 py-3 flex items-start gap-3">
          <SeverityBadge severity={a.severity} />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 text-sm font-medium flex-wrap">
              <span className="truncate">{a.title}</span>
              {a.occurrence_count > 1 && <span className="text-xs text-muted shrink-0">×{a.occurrence_count}</span>}
              {a.escalated ? <span className="text-xs text-sev-critical shrink-0">↑ エスカレーション</span> : null}
            </div>
            <p className="text-sm text-muted mt-0.5">{a.message_ja}</p>
            <div className="text-xs text-muted mt-1">
              {a.host_name} ・ {formatTime(a.last_at)}
            </div>
          </div>
          {onChangeStatus && a.status !== "closed" ? (
            <div className="flex flex-col gap-1 shrink-0">
              {a.status === "new" && (
                <button
                  onClick={() => onChangeStatus(a.id, "acked")}
                  className="text-xs px-2 py-1 rounded border border-border hover:bg-foreground/5 transition-colors"
                >
                  確認
                </button>
              )}
              <button
                onClick={() => onChangeStatus(a.id, "closed")}
                className="text-xs px-2 py-1 rounded border border-border hover:bg-foreground/5 transition-colors"
              >
                クローズ
              </button>
            </div>
          ) : (
            <span className="text-xs text-muted shrink-0">
              {a.status === "acked" ? "確認済" : a.status === "closed" ? "クローズ済" : ""}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
