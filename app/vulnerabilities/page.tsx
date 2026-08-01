import { PageHeader } from "@/components/PageHeader";
import { PriorityBadge } from "@/components/PriorityBadge";
import { VulnScanControls } from "@/components/VulnScanControls";
import { countOpenVulnsByHost, listAllOpenVulns } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

function scoreColor(score: number | null): string {
  if (score == null) return "text-muted";
  if (score >= 9) return "text-sev-critical font-semibold";
  if (score >= 7) return "text-sev-warning font-semibold";
  return "text-foreground";
}

export default function VulnerabilitiesPage() {
  const vulns = listAllOpenVulns();
  const byHost = countOpenVulnsByHost();

  return (
    <>
      <PageHeader
        title="脆弱性"
        description="OSV.dev照会 + CVSS v3.1計算 (決定的) と、公開ポート・ホスト役割を踏まえた優先度判定 (LLM)"
        actions={<VulnScanControls />}
      />
      <div className="p-6 space-y-6">
        {byHost.length > 0 && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {byHost.map((h) => (
              <div key={h.host_name} className="rounded-lg border border-border bg-panel p-4">
                <div className="text-xs text-muted">{h.host_name}</div>
                <div className="text-2xl font-semibold mt-1 tabular-nums">{h.c}</div>
                <div className="text-xs text-muted mt-1">未対応の脆弱性</div>
              </div>
            ))}
          </div>
        )}

        {vulns.length === 0 ? (
          <div className="rounded-lg border border-border bg-panel p-8 text-center text-sm text-muted">
            脆弱性データがありません。「デモインベントリ投入 + スキャン」から実演できます
            (実CVEを持つDebian 12パッケージ構成で動作確認済み)。
          </div>
        ) : (
          <div className="rounded-lg border border-border bg-panel overflow-hidden overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted border-b border-border">
                  <th className="px-4 py-2.5 font-normal">優先度</th>
                  <th className="px-4 py-2.5 font-normal">ホスト</th>
                  <th className="px-4 py-2.5 font-normal">パッケージ</th>
                  <th className="px-4 py-2.5 font-normal">CVE</th>
                  <th className="px-4 py-2.5 font-normal">CVSS</th>
                  <th className="px-4 py-2.5 font-normal">修正版</th>
                  <th className="px-4 py-2.5 font-normal">理由・対応</th>
                </tr>
              </thead>
              <tbody>
                {vulns.map((v) => (
                  <tr key={v.id} className="border-b border-border last:border-0 align-top">
                    <td className="px-4 py-2.5">
                      <PriorityBadge priority={v.priority} />
                    </td>
                    <td className="px-4 py-2.5">{v.host_name}</td>
                    <td className="px-4 py-2.5 font-mono text-xs">
                      {v.package_name}
                      <br />
                      <span className="text-muted">{v.installed_version}</span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs">{v.cve_id}</td>
                    <td className={`px-4 py-2.5 tabular-nums ${scoreColor(v.cvss_score)}`}>{v.cvss_score ?? "-"}</td>
                    <td className="px-4 py-2.5 font-mono text-xs">{v.fixed_version ?? "未提供"}</td>
                    <td className="px-4 py-2.5 text-xs max-w-sm">
                      {v.rationale_ja ? (
                        <>
                          <div>{v.rationale_ja}</div>
                          <div className="text-muted mt-1">{v.action_ja}</div>
                        </>
                      ) : (
                        <span className="text-muted">優先度判定待ち</span>
                      )}
                    </td>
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
