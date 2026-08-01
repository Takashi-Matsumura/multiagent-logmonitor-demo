// 汎用 Webhook 通知。ALERT_WEBHOOK_URL 未設定なら何もしない (Slack Incoming Webhook /
// Teams / PagerDuty など、JSON POST を受けられる任意の宛先に接続できる)。
import type { AlertRow } from "../db/queries";

export async function sendWebhookAlert(alert: AlertRow): Promise<void> {
  const url = process.env.ALERT_WEBHOOK_URL;
  if (!url) return;
  try {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: alert.id,
        severity: alert.severity,
        title: alert.title,
        message: alert.message_ja,
        host: alert.host_name,
        occurrence_count: alert.occurrence_count,
        first_at: alert.first_at,
        last_at: alert.last_at,
      }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (e) {
    console.error("[notifier] webhook送信失敗:", e);
  }
}
