// ダッシュボードの簡易セッショントークン (共有パスワード方式)。
// 修正前は sha256(password) を固定値としてCookieに使っており、
//   - サーバ側で有効期限を検証しておらず、漏洩したCookieが事実上無期限で使えた
//   - パスワード自体から決定的に導出されるため、セッションという概念がなかった
// という問題があった (セキュリティレビューで指摘)。
// ここでは有効期限を埋め込んだ HMAC署名トークンに変更し、検証時にサーバ側で
// 期限切れを判定できるようにする。DBを使わないステートレスな方式のため、
// proxy.ts (Route Handler/ページとは別実行コンテキストになりうる) からも
// 安全に呼び出せる。
import { createHmac, timingSafeEqual } from "node:crypto";

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30日

function sign(expiresAt: number, password: string): string {
  return createHmac("sha256", password).update(String(expiresAt)).digest("hex");
}

/** ログイン成功時にCookieへ設定するトークンを発行する。 */
export function issueSessionToken(password: string): string {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  return `${expiresAt}.${sign(expiresAt, password)}`;
}

/** Cookie から取り出したトークンを検証する (期限切れ・署名不一致なら false)。 */
export function verifySessionToken(token: string | undefined, password: string): boolean {
  if (!token) return false;
  const dot = token.indexOf(".");
  if (dot < 0) return false;

  const expiresAtStr = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expiresAt = Number(expiresAtStr);
  if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) return false;

  const expectedSig = sign(expiresAt, password);
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** ログインフォームのパスワード比較をタイミングセーフに行う。 */
export function isCorrectPassword(input: string, expected: string): boolean {
  const a = Buffer.from(input);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
