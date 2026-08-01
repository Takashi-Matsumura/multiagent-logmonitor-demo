import { notFound } from "next/navigation";
import { PageHeader } from "@/components/PageHeader";
import { SeverityBadge } from "@/components/SeverityBadge";
import { AgentRunFeed } from "@/components/AgentRunFeed";
import { IncidentStatusButton } from "@/components/IncidentStatusButton";
import {
  findIncidentById,
  listAgentRunsForIncident,
  listClusterTemplates,
  listRecentEventsForClusterHost,
} from "@/lib/db/queries";

export const dynamic = "force-dynamic";

const STATUS_LABELS: Record<string, string> = { open: "未対応", investigating: "分析中", resolved: "解決済み" };

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString("ja-JP", { hour12: false });
}

export default async function IncidentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const incidentId = Number(id);
  const incident = Number.isFinite(incidentId) ? findIncidentById(incidentId) : undefined;
  if (!incident) notFound();

  const templates = incident.cluster_id !== null ? listClusterTemplates(incident.cluster_id) : [];
  const events =
    incident.cluster_id !== null && incident.host_name
      ? listRecentEventsForClusterHost(incident.cluster_id, incident.host_name, 20)
      : [];
  const templateIds = templates.map((t) => t.id);
  const agentRuns = listAgentRunsForIncident(incident.id, templateIds);
  const steps: string[] = incident.recommended_steps_ja ? JSON.parse(incident.recommended_steps_ja) : [];

  return (
    <>
      <PageHeader
        title={incident.title}
        description={`${incident.host_name ?? "-"} ・ ${incident.event_count}件のイベント ・ 起票: ${formatTime(incident.opened_at)}`}
        actions={
          <div className="flex items-center gap-2">
            <SeverityBadge severity={incident.severity} />
            <span className="text-xs text-muted">{STATUS_LABELS[incident.status] ?? incident.status}</span>
            <IncidentStatusButton incidentId={incident.id} status={incident.status} />
          </div>
        }
      />
      <div className="p-6 space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-lg border border-border bg-panel p-4">
            <h2 className="text-sm font-semibold mb-3">根本原因分析 (Analyst)</h2>
            {incident.root_cause_ja ? (
              <div className="space-y-3 text-sm">
                <div>
                  <div className="text-xs text-muted mb-1">推定原因</div>
                  <p>{incident.root_cause_ja}</p>
                </div>
                <div>
                  <div className="text-xs text-muted mb-1">影響範囲</div>
                  <p>{incident.impact_ja}</p>
                </div>
                <div>
                  <div className="text-xs text-muted mb-1">推奨対応手順</div>
                  <ol className="list-decimal list-inside space-y-1">
                    {steps.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ol>
                </div>
                <div className="text-xs text-muted pt-1 border-t border-border">
                  確信度: {incident.analysis_confidence != null ? `${Math.round(incident.analysis_confidence * 100)}%` : "-"}
                  　※ AIによる一次推定です。最終判断は運用担当者が行ってください。
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted">分析中です。しばらくすると Analyst エージェントの結果が表示されます。</p>
            )}
          </div>

          <div className="rounded-lg border border-border bg-panel p-4">
            <h2 className="text-sm font-semibold mb-3">関連テンプレート (Triage結果)</h2>
            <ul className="space-y-3 text-sm">
              {templates.map((t) => (
                <li key={t.id} className="flex items-start gap-2">
                  {t.severity && <SeverityBadge severity={t.severity} />}
                  <div className="min-w-0">
                    <div className="text-xs text-muted font-mono truncate">{t.pattern}</div>
                    <div>{t.summary_ja}</div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="rounded-lg border border-border bg-panel overflow-hidden">
          <div className="px-4 py-3 border-b border-border">
            <h2 className="text-sm font-semibold">証跡: 元イベント (直近{events.length}件)</h2>
          </div>
          <ul className="divide-y divide-border font-mono text-xs max-h-60 overflow-auto">
            {events.map((e) => (
              <li key={e.id} className="px-4 py-2">
                <span className="text-muted">{e.ts}</span> {e.program}: {e.message}
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-lg border border-border bg-panel overflow-hidden">
          <div className="px-4 py-3 border-b border-border">
            <h2 className="text-sm font-semibold">このインシデントに関わったエージェントの実行トレース</h2>
          </div>
          <AgentRunFeed runs={agentRuns} />
        </div>
      </div>
    </>
  );
}
