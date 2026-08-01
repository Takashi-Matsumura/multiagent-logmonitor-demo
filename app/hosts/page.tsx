import { PageHeader } from "@/components/PageHeader";
import { listHostsWithStats } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString("ja-JP", { hour12: false });
}

export default function HostsPage() {
  const hosts = listHostsWithStats();

  return (
    <>
      <PageHeader
        title="監視対象ホスト"
        description="ログを送信してきたホストの一覧。合成ログ・実サーバ (/api/ingest) ・アップロードのいずれかで初めて観測された時点で自動登録される"
      />
      <div className="p-6">
        {hosts.length === 0 ? (
          <div className="rounded-lg border border-border bg-panel p-8 text-center text-sm text-muted">
            まだホストが登録されていません。ダッシュボードからデモ生成を開始するか、ログを送信してください。
          </div>
        ) : (
          <div className="rounded-lg border border-border bg-panel overflow-hidden overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted border-b border-border">
                  <th className="px-4 py-2.5 font-normal">ホスト名</th>
                  <th className="px-4 py-2.5 font-normal">OS</th>
                  <th className="px-4 py-2.5 font-normal">カーネル</th>
                  <th className="px-4 py-2.5 font-normal">役割</th>
                  <th className="px-4 py-2.5 font-normal">イベント数</th>
                  <th className="px-4 py-2.5 font-normal">未対応アラート</th>
                  <th className="px-4 py-2.5 font-normal">初回観測</th>
                  <th className="px-4 py-2.5 font-normal">最終観測</th>
                </tr>
              </thead>
              <tbody>
                {hosts.map((h) => (
                  <tr key={h.id} className="border-b border-border last:border-0">
                    <td className="px-4 py-2.5 font-medium">{h.name}</td>
                    <td className="px-4 py-2.5 text-muted">
                      {h.os_id ? `${h.os_id} ${h.os_version ?? ""}`.trim() : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-muted font-mono text-xs">{h.kernel ?? "—"}</td>
                    <td className="px-4 py-2.5 text-muted">{h.role ?? "—"}</td>
                    <td className="px-4 py-2.5 tabular-nums">{h.event_count}</td>
                    <td className={`px-4 py-2.5 tabular-nums ${h.open_alert_count > 0 ? "text-sev-warning font-medium" : "text-muted"}`}>
                      {h.open_alert_count}
                    </td>
                    <td className="px-4 py-2.5 text-muted text-xs">{formatTime(h.first_seen)}</td>
                    <td className="px-4 py-2.5 text-muted text-xs">{formatTime(h.last_seen)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
