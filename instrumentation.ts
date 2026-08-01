// サーバインスタンス起動時に1回呼ばれる (Next.js 16)。
// register() は全ランタイムで呼ばれるため NEXT_RUNTIME で Node.js のみに限定する。
// ここでは DB 接続とスキーマ適用を事前に済ませ、初回アクセスの遅延を防ぐだけに留める
// (デモ生成の自動開始はしない。ユーザーが画面から明示的に開始する)。
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { getDb } = await import("./lib/db");
  getDb();
  console.log("[instrumentation] DB ready");
}
