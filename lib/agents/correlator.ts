// [埋め込み + 決定的] Correlator エージェント
// 1. 新規テンプレートを bge-m3 で埋め込み、既存テンプレートとの類似度でクラスタに割り当てる
//    (総当たりコサイン。実測: SSH系テンプレート同士 cos 0.80〜0.96 / 無関係なテンプレート
//    0.53〜0.58 と明確に分離することを確認済み。閾値0.75を採用)。
// 2. 同一クラスタ・同一ホストでの短時間多発 (バースト) を検知し、インシデントを起票/更新する。
import { embedText, vectorToBlob, blobToVector, cosineSimilarity } from "../llm/embeddings";
import {
  addClusterMember,
  bumpIncidentEventCount,
  countRecentEventsInCluster,
  createCluster,
  createIncident,
  findClusterIdByTemplate,
  findOpenIncidentByCluster,
  listOtherEmbeddings,
  recordAgentRun,
  touchCluster,
  upsertEmbedding,
  type TemplateRow,
} from "../db/queries";
import { analyzeIncident } from "./analyst";

const CLUSTER_SIM_THRESHOLD = 0.75;
const BURST_WINDOW_MS = 5 * 60 * 1000;
const BURST_EVENT_THRESHOLD = 5;

const inFlightAnalysis = new Set<number>();

export async function embedAndClusterTemplate(templateId: number, pattern: string): Promise<number | null> {
  const t0 = performance.now();
  try {
    const vector = await embedText(pattern);
    upsertEmbedding(templateId, vector.length, vectorToBlob(vector));

    const others = listOtherEmbeddings(templateId);
    let bestSim = -1;
    let bestTemplateId: number | null = null;
    for (const o of others) {
      const sim = cosineSimilarity(vector, blobToVector(o.vector));
      if (sim > bestSim) {
        bestSim = sim;
        bestTemplateId = o.template_id;
      }
    }

    let clusterId: number;
    if (bestTemplateId !== null && bestSim >= CLUSTER_SIM_THRESHOLD) {
      const existing = findClusterIdByTemplate(bestTemplateId);
      if (existing !== undefined) {
        clusterId = existing;
        touchCluster(clusterId);
      } else {
        clusterId = createCluster(bestTemplateId);
        addClusterMember(clusterId, bestTemplateId);
      }
    } else {
      clusterId = createCluster(templateId);
    }
    addClusterMember(clusterId, templateId);

    recordAgentRun({
      agent: "correlator",
      refType: "template",
      refId: templateId,
      status: "ok",
      inputSummary: pattern.slice(0, 160),
      outputSummary: `cluster #${clusterId}${bestSim >= 0 ? ` (最近傍類似度 ${bestSim.toFixed(2)})` : " (新規クラスタ)"}`,
      latencyMs: Math.round(performance.now() - t0),
    });
    return clusterId;
  } catch (e) {
    recordAgentRun({
      agent: "correlator",
      refType: "template",
      refId: templateId,
      status: "error",
      error: e instanceof Error ? e.message : String(e),
    });
    return null;
  }
}

/** テンプレートの発生がバースト (短時間の多発) かどうかを判定し、必要ならインシデントを起票/更新する。 */
export async function evaluateBurst(template: TemplateRow, hostName: string): Promise<void> {
  if (!template.severity || template.severity === "info") return; // info はインシデント化しない

  const clusterId = findClusterIdByTemplate(template.id);
  if (clusterId === undefined) return; // 埋め込み/クラスタリングが未完了 (次回発生時に再評価される)

  const since = new Date(Date.now() - BURST_WINDOW_MS).toISOString();
  const count = countRecentEventsInCluster(clusterId, hostName, since);
  if (count < BURST_EVENT_THRESHOLD) return;

  const existing = findOpenIncidentByCluster(clusterId, hostName);
  if (existing) {
    bumpIncidentEventCount(existing.id, count, template.severity === "critical" ? "critical" : existing.severity);
    recordAgentRun({
      agent: "correlator",
      refType: "incident",
      refId: existing.id,
      status: "ok",
      inputSummary: `cluster#${clusterId} host=${hostName}`,
      outputSummary: `既存インシデント更新 (直近${BURST_WINDOW_MS / 60000}分で${count}件)`,
    });
    return;
  }

  const incident = createIncident({
    clusterId,
    hostName,
    title: `${template.component ?? template.category ?? "不明な事象"}の多発 (${hostName})`,
    severity: template.severity,
    eventCount: count,
  });
  recordAgentRun({
    agent: "correlator",
    refType: "incident",
    refId: incident.id,
    status: "ok",
    inputSummary: `cluster#${clusterId} host=${hostName}`,
    outputSummary: `新規インシデント起票 (直近${BURST_WINDOW_MS / 60000}分で${count}件のバースト検知)`,
  });

  if (!inFlightAnalysis.has(incident.id)) {
    inFlightAnalysis.add(incident.id);
    void analyzeIncident(incident.id).finally(() => inFlightAnalysis.delete(incident.id));
  }
}
