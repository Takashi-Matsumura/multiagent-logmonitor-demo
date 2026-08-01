const COLORS: Record<string, string> = {
  critical: "bg-sev-critical/15 text-sev-critical border-sev-critical/30",
  warning: "bg-sev-warning/15 text-sev-warning border-sev-warning/30",
  info: "bg-sev-info/15 text-sev-info border-sev-info/30",
};

const LABELS: Record<string, string> = {
  critical: "重大",
  warning: "警告",
  info: "情報",
};

export function SeverityBadge({ severity }: { severity: string }) {
  const cls = COLORS[severity] ?? "bg-muted/15 text-muted border-muted/30";
  const label = LABELS[severity] ?? severity;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap ${cls}`}>
      {label}
    </span>
  );
}
