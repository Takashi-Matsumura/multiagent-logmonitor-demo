// アクセス制御 (Next.js 16: middleware.ts は非推奨、proxy.ts が後継)。
// 運用ダッシュボード (UI) を共有パスワードで簡易的に保護する。
// DASHBOARD_PASSWORD 未設定時はゲートを無効化する (開発/デモ時の既定)。
// /api/ingest, /api/inventory は cron/収集エージェントからの機械アクセスのため対象外
// (それぞれ INGEST_TOKEN による Bearer 認証を個別に持つ)。
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { verifySessionToken } from "./lib/auth/session";

export function proxy(request: NextRequest) {
  const password = process.env.DASHBOARD_PASSWORD;
  if (!password) return NextResponse.next();

  const cookie = request.cookies.get("dashboard_auth")?.value;
  if (verifySessionToken(cookie, password)) return NextResponse.next();

  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = {
  // api・静的アセット・ログインページ自身は対象外 (除外しないとリダイレクトループやCSS読み込み失敗を招く)
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|login|.*\\.svg$).*)"],
};
