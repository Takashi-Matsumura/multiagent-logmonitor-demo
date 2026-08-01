const COLORS: Record<string, string> = {
  P1: "bg-sev-critical/15 text-sev-critical border-sev-critical/30",
  P2: "bg-sev-warning/15 text-sev-warning border-sev-warning/30",
  P3: "bg-sev-info/15 text-sev-info border-sev-info/30",
  P4: "bg-muted/10 text-muted border-muted/30",
};

export function PriorityBadge({ priority }: { priority: string | null }) {
  if (!priority) return <span className="text-xs text-muted">判定待ち</span>;
  const cls = COLORS[priority] ?? "bg-muted/10 text-muted border-muted/30";
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${cls}`}>{priority}</span>
  );
}
