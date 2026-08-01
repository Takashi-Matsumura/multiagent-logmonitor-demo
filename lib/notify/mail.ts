// SMTP メール通知。SMTP_HOST / ALERT_MAIL_TO が未設定なら何もしない。
import nodemailer, { type Transporter } from "nodemailer";
import type { AlertRow } from "../db/queries";

let cachedTransporter: Transporter | null | undefined;

function getTransporter(): Transporter | null {
  if (cachedTransporter !== undefined) return cachedTransporter;
  const host = process.env.SMTP_HOST;
  if (!host) {
    cachedTransporter = null;
    return cachedTransporter;
  }
  cachedTransporter = nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT ?? 587),
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
  return cachedTransporter;
}

export async function sendMailAlert(alert: AlertRow): Promise<void> {
  const to = process.env.ALERT_MAIL_TO;
  const transporter = getTransporter();
  if (!transporter || !to) return;
  try {
    await transporter.sendMail({
      from: process.env.SMTP_FROM ?? "logmonitor@example.com",
      to,
      subject: alert.title,
      text: `${alert.message_ja}\n\nホスト: ${alert.host_name}\n発生回数: ${alert.occurrence_count}\n重大度: ${alert.severity}`,
    });
  } catch (e) {
    console.error("[notifier] メール送信失敗:", e);
  }
}
