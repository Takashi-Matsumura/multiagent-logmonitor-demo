// 24/365運用向けの別プロセススケジューラ。
// `npm run worker` (= tsx worker/index.ts) で Next.js サーバとは独立に起動する。
//
// 実装メモ: 当初 Node 25 のネイティブ TypeScript 実行 (`node worker/index.ts`) で
// ビルド不要にする想定だったが、実機検証の結果 Node のネイティブ ESM ローダは
// 拡張子なしの相対import (Next.js/Turbopackの標準的な書き方) もディレクトリの
// index.ts 自動解決も行わないことが判明した (lib/ 配下の大半のファイルがこの
// 書き方に依存している)。そのため tsx (Next.js/Turbopackと同じ解決規則を持つ)
// を軽量devDependencyとして採用している。tsconfig の paths ("@/...") は
// tsx 経由でも解決されないため、このファイル配下では必ず相対パスで import すること。
//
// なぜ Next.js の instrumentation.ts に統合しないか:
//   register() は next build のプリレンダリング時にも呼ばれ、また next dev の
//   HMR でも再評価されうるため、定期実行タイマーの二重起動・意図しない起動が起きやすい。
//   本番の 24/365 運用ではプロセスを分離し、Web (Next.js) はリクエスト処理に専念させる。
import { listInventoryHostNames } from "../lib/db/queries";
import { scanHostVulnerabilities } from "../lib/agents/vuln-scanner";
import { prioritizeVulnerabilities } from "../lib/agents/vuln-reporter";
import { generateDailyReport } from "../lib/agents/reporter";

const VULN_SCAN_INTERVAL_MS = Number(process.env.VULN_SCAN_INTERVAL_MS ?? 6 * 60 * 60 * 1000); // 既定6時間
const REPORT_INTERVAL_MS = Number(process.env.REPORT_INTERVAL_MS ?? 24 * 60 * 60 * 1000); // 既定24時間
const MAX_PRIORITIZE_ROUNDS_PER_CYCLE = 20; // 1サイクルあたり最大 20 * 10件 = 200件まで優先度判定

async function runVulnScanCycle(): Promise<void> {
  const hosts = listInventoryHostNames();
  if (hosts.length === 0) {
    console.log("[worker] インベントリ登録済みホストなし。脆弱性スキャンをスキップします");
    return;
  }

  console.log(`[worker] 脆弱性スキャン開始: ${hosts.length}ホスト`);
  for (const host of hosts) {
    const result = await scanHostVulnerabilities(host);
    console.log(`[worker]   ${host}: ${result.scanned}パッケージ中${result.found}件の脆弱性を検出`);
  }

  let prioritized = 0;
  for (let i = 0; i < MAX_PRIORITIZE_ROUNDS_PER_CYCLE; i++) {
    const n = await prioritizeVulnerabilities();
    if (n === 0) break;
    prioritized += n;
  }
  console.log(`[worker] 優先度判定完了: ${prioritized}件`);
}

async function runDailyReport(): Promise<void> {
  console.log("[worker] 日次レポート生成開始");
  const result = await generateDailyReport();
  console.log(result ? `[worker] レポート生成完了 (id=${result.id})` : "[worker] レポート生成に失敗しました");
}

async function main(): Promise<void> {
  console.log("[worker] 起動しました");
  console.log(`[worker] 脆弱性スキャン間隔: ${Math.round(VULN_SCAN_INTERVAL_MS / 3_600_000)}時間`);
  console.log(`[worker] 日次レポート間隔: ${Math.round(REPORT_INTERVAL_MS / 3_600_000)}時間`);

  await runVulnScanCycle();
  setInterval(() => void runVulnScanCycle(), VULN_SCAN_INTERVAL_MS);
  setInterval(() => void runDailyReport(), REPORT_INTERVAL_MS);

  const shutdown = () => {
    console.log("[worker] 終了します");
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((e) => {
  console.error("[worker] 起動に失敗しました:", e);
  process.exit(1);
});
