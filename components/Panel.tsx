import type { ReactNode } from "react";

export function Panel({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="rounded-lg border border-border bg-panel overflow-hidden flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 border-b border-border">
        <h2 className="text-sm font-semibold">{title}</h2>
        {actions}
      </div>
      <div className="flex-1 overflow-auto max-h-[520px]">{children}</div>
    </div>
  );
}

export function ConnectionBadge({ connected }: { connected: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs ${connected ? "text-emerald-600 dark:text-emerald-400" : "text-muted"}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${connected ? "bg-emerald-500 animate-pulse" : "bg-muted"}`} />
      {connected ? "ライブ接続中" : "未接続"}
    </span>
  );
}
