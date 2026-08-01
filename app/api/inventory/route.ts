// 監視対象サーバの構成インベントリ (パッケージ一覧・OS情報・待受ポート) を受信する。
// scripts/collect-inventory.sh から cron 実行で送られてくることを想定。
// 受信は決定的処理のみを同期実行して即座に202を返し、OSV照会 (VulnScanner) と
// 優先順位付け (VulnReporter, LLM) は非同期で走る。
import type { NextRequest } from "next/server";
import { upsertHost, replaceInventoryPackages, replaceInventoryListening } from "@/lib/db/queries";
import { scanHostVulnerabilities } from "@/lib/agents/vuln-scanner";
import { prioritizeVulnerabilities } from "@/lib/agents/vuln-reporter";
import { isValidIngestAuth } from "@/lib/auth/ingest-token";

export const dynamic = "force-dynamic";

interface InventoryPayload {
  host: string;
  os?: { id?: string; version_id?: string; kernel?: string };
  packages?: { name: string; version: string }[];
  listening?: { proto: string; port: number; process?: string | null }[];
}

async function runVulnPipeline(hostName: string): Promise<void> {
  try {
    await scanHostVulnerabilities(hostName);
    await prioritizeVulnerabilities();
  } catch (e) {
    console.error(`[inventory] ${hostName} の脆弱性スキャンに失敗:`, e);
  }
}

export async function POST(request: NextRequest) {
  const token = process.env.INGEST_TOKEN;
  if (!token) {
    // fail-closed: トークン未設定を「認証不要」として扱わない (誤設定時の全面公開を防ぐ)
    return Response.json({ error: "サーバ設定エラー: INGEST_TOKEN が未設定です" }, { status: 503 });
  }
  if (!isValidIngestAuth(request.headers.get("authorization"), token)) {
    return Response.json({ error: "認証エラー: Authorization: Bearer <token> が必要です" }, { status: 401 });
  }

  let payload: InventoryPayload;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "本文がJSONとして解釈できません" }, { status: 400 });
  }

  if (!payload.host || typeof payload.host !== "string") {
    return Response.json({ error: "host は必須です" }, { status: 400 });
  }

  upsertHost(payload.host, {
    os_id: payload.os?.id,
    os_version: payload.os?.version_id,
    kernel: payload.os?.kernel,
  });
  replaceInventoryPackages(payload.host, payload.packages ?? []);
  replaceInventoryListening(
    payload.host,
    (payload.listening ?? []).map((l) => ({ proto: l.proto, port: l.port, process: l.process ?? null }))
  );

  void runVulnPipeline(payload.host);

  return Response.json(
    { accepted: true, host: payload.host, packages: payload.packages?.length ?? 0 },
    { status: 202 }
  );
}
