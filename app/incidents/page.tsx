import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { SeverityBadge } from "@/components/SeverityBadge";
import { listIncidents } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

const STATUS_LABELS: Record<string, string> = { open: "未対応", investigating: "分析中", resolved: "解決済み" };

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString("ja-JP", { hour12: false });
}

export default function IncidentsPage() {
  const incidents = listIncidents();

  return (
    <>
      <PageHeader
        title="インシデント"
        description="Correlatorが検知した短時間多発 (バースト) をAnalystが根本原因分析したもの"
      />
      <div className="p-6">
        {incidents.length === 0 ? (
          <div className="rounded-lg border border-border bg-panel p-8 text-center text-sm text-muted">
            インシデントはまだありません。同じ種類のログが5分以内に5件以上発生すると自動起票されます (例: sshdブルートフォース攻撃シナリオを注入してみてください)。
          </div>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border bg-panel overflow-hidden">
            {incidents.map((inc) => (
              <li key={inc.id}>
                <Link
                  href={`/incidents/${inc.id}`}
                  className="flex items-center gap-3 px-4 py-3 hover:bg-foreground/5 transition-colors"
                >
                  <SeverityBadge severity={inc.severity} />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium truncate">{inc.title}</div>
                    <div className="text-xs text-muted mt-0.5">
                      {inc.host_name} ・ {inc.event_count}件 ・ {formatTime(inc.opened_at)}
                    </div>
                  </div>
                  <span className="text-xs text-muted shrink-0">{STATUS_LABELS[inc.status] ?? inc.status}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
