import { notFound } from "next/navigation";
import { PageHeader } from "@/components/PageHeader";
import { findReportById } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString("ja-JP", { hour12: false });
}

export default async function ReportDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const reportId = Number(id);
  const report = Number.isFinite(reportId) ? findReportById(reportId) : undefined;
  if (!report) notFound();

  return (
    <>
      <PageHeader title={report.title} description={`生成: ${formatTime(report.created_at)}`} />
      <div className="p-6">
        <div className="rounded-lg border border-border bg-panel p-6 max-w-3xl">
          <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">{report.content_md}</pre>
        </div>
      </div>
    </>
  );
}
