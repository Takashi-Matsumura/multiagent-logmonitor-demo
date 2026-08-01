// [決定的] Notifier エージェント
// トリアージ済みテンプレートの発生をアラート化するかどうかを判定する。
// 24/365運用でのアラート疲れを防ぐため、重複排除・抑制ウィンドウ・
// バーストエスカレーションのルールを適用する。LLM は使わない。
import {
  bumpAlertOccurrence,
  createAlert,
  findActiveAlertByDedupKey,
  markAlertChannelsSent,
  recordAgentRun,
  type AlertRow,
  type TemplateRow,
} from "../db/queries";
import { sendMailAlert } from "../notify/mail";
import { sendWebhookAlert } from "../notify/webhook";

const SUPPRESS_WINDOW_MS = 15 * 60 * 1000; // 同一キーは15分間、新規アラートを起票しない
const BURST_WINDOW_MS = 5 * 60 * 1000; // このウィンドウ内での多発をバーストとみなす
const BURST_ESCALATE_COUNT = 5; // バースト内でこの回数を超えたら1段階エスカレーション

function escalateSeverity(current: string): string {
  if (current === "critical") return "critical";
  return "critical"; // warning/info からのエスカレーションは critical に引き上げる
}

function channelsForSeverity(severity: string): string[] {
  const channels = ["ui"];
  if (severity !== "info") channels.push("webhook");
  if (severity === "critical") channels.push("mail");
  return channels;
}

async function dispatch(alert: AlertRow): Promise<void> {
  const channels = channelsForSeverity(alert.severity);
  await Promise.allSettled([
    channels.includes("webhook") ? sendWebhookAlert(alert) : Promise.resolve(),
    channels.includes("mail") ? sendMailAlert(alert) : Promise.resolve(),
  ]);
  markAlertChannelsSent(alert.id, channels);
  recordAgentRun({
    agent: "notifier",
    refType: "alert",
    refId: alert.id,
    status: "ok",
    inputSummary: `${alert.host_name} / ${alert.severity}`,
    outputSummary: `channels=${channels.join(",")}`,
  });
}

/** トリアージ済みテンプレートの1発生をアラート判定する。 */
export async function notifyIfNeeded(template: TemplateRow, hostName: string): Promise<void> {
  if (!template.severity) return; // 未トリアージ (通常発生しないが安全側に倒す)

  const dedupKey = `${template.fingerprint}|${hostName}`;
  const existing = findActiveAlertByDedupKey(dedupKey);
  const now = Date.now();
  const title = `[${template.severity.toUpperCase()}] ${template.component ?? template.category ?? "不明"} (${hostName})`;
  const messageJa = template.summary_ja ?? template.pattern;

  if (!existing) {
    const alert = createAlert({
      incidentId: null,
      templateId: template.id,
      hostName,
      dedupKey,
      severity: template.severity,
      title,
      messageJa,
    });
    await dispatch(alert);
    return;
  }

  const lastAt = new Date(existing.last_at).getTime();
  const firstAt = new Date(existing.first_at).getTime();

  if (now - lastAt > SUPPRESS_WINDOW_MS) {
    // 抑制ウィンドウを超えた再発 -> 新規アラートとして起票し直す
    const alert = createAlert({
      incidentId: null,
      templateId: template.id,
      hostName,
      dedupKey,
      severity: template.severity,
      title,
      messageJa,
    });
    await dispatch(alert);
    return;
  }

  // 抑制ウィンドウ内 -> 発生回数だけ加算 (通知チャネルへの再送はしない)
  const nextCount = existing.occurrence_count + 1;
  const withinBurst = now - firstAt <= BURST_WINDOW_MS;
  const shouldEscalate = withinBurst && nextCount >= BURST_ESCALATE_COUNT && !existing.escalated && existing.severity !== "critical";

  bumpAlertOccurrence(existing.id, shouldEscalate ? escalateSeverity(existing.severity) : undefined);

  if (shouldEscalate) {
    // エスカレーションは重大度が上がった重要な変化なので、通知チャネルへ再送する
    const escalated: AlertRow = { ...existing, severity: escalateSeverity(existing.severity), occurrence_count: nextCount, escalated: 1 };
    await dispatch(escalated);
  }
}
