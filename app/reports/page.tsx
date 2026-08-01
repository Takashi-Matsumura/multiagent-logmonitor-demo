import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { ReportGenerateButton } from "@/components/ReportGenerateButton";
import { listReports } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString("ja-JP", { hour12: false });
}

export default function ReportsPage() {
  const reports = listReports();

  return (
    <>
      <PageHeader
        title="レポート"
        description="Reporterエージェントが生成した日次運用サマリ"
        actions={<ReportGenerateButton />}
      />
      <div className="p-6">
        {reports.length === 0 ? (
          <div className="rounded-lg border border-border bg-panel p-8 text-center text-sm text-muted">
            レポートはまだありません。「日次サマリを生成」から作成できます。
          </div>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border bg-panel overflow-hidden">
            {reports.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/reports/${r.id}`}
                  className="flex items-center justify-between px-4 py-3 hover:bg-foreground/5 transition-colors"
                >
                  <span className="text-sm font-medium">{r.title}</span>
                  <span className="text-xs text-muted">{formatTime(r.created_at)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
