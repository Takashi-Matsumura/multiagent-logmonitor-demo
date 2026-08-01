// /api/ingest, /api/inventory 用のBearerトークン検証。
// 純粋関数のみで状態を持たないため、proxy.ts からも安全にimportできる。
import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Authorization ヘッダを検証する。
 * INGEST_TOKEN が未設定の場合は fail-closed (常に拒否) とする。
 * ローカルデモであっても .env.local に値を設定する運用を前提とする
 * (未設定=誰でも取り込み可能、というfail-open状態を避けるため)。
 */
export function isValidIngestAuth(authHeader: string | null, expectedToken: string | undefined): boolean {
  if (!expectedToken || !authHeader) return false;
  // 長さの違いによるタイミング差を無くすため、比較前に固定長へハッシュ化する
  const a = createHash("sha256").update(authHeader).digest();
  const b = createHash("sha256").update(`Bearer ${expectedToken}`).digest();
  return timingSafeEqual(a, b);
}
