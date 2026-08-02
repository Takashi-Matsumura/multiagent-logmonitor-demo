// 実サーバのログ収集エージェント (rsyslog omhttp / fluent-bit / vector.dev) からの
// push 受信エンドポイント。単一JSON / JSON配列 / NDJSON / プレーンテキストを受け付ける。
// 決定的な取り込み処理 (パース・正規化・DB保存) は待ってから応答する。LLMトリアージ等の
// 後続処理は非同期で走る (pipeline.ingestLine を参照)。
import type { NextRequest } from "next/server";
import { ingestLine } from "@/lib/agents/pipeline";
import { isValidIngestAuth } from "@/lib/auth/ingest-token";

export const dynamic = "force-dynamic";

function extractMessage(item: unknown): string | null {
  if (typeof item === "string") return item;
  if (item && typeof item === "object") {
    const o = item as Record<string, unknown>;
    for (const key of ["message", "log", "msg"]) {
      if (typeof o[key] === "string" && (o[key] as string).length > 0) return o[key] as string;
    }
  }
  return null;
}

function extractHost(item: unknown, fallback: string): string {
  if (item && typeof item === "object") {
    const o = item as Record<string, unknown>;
    for (const key of ["host", "hostname"]) {
      if (typeof o[key] === "string" && (o[key] as string).length > 0) return o[key] as string;
    }
  }
  return fallback;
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

  const fallbackHost =
    request.headers.get("x-host") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown-host";

  const rawBody = await request.text();
  const trimmed = rawBody.trim();
  if (trimmed.length === 0) {
    return Response.json({ error: "空のリクエストボディです" }, { status: 400 });
  }

  let items: unknown[];
  try {
    if (trimmed.startsWith("[")) {
      // JSON 配列 (rsyslog omhttp batch.format=jsonarray, fluent-bit http output)
      const parsed = JSON.parse(trimmed);
      items = Array.isArray(parsed) ? parsed : [parsed];
    } else if (trimmed.startsWith("{")) {
      // 単一 JSON オブジェクト、または NDJSON (vector.dev http sink)
      const lines = trimmed.split("\n").filter((l) => l.trim().length > 0);
      items = lines.length > 1 ? lines.map((l) => JSON.parse(l)) : [JSON.parse(trimmed)];
    } else {
      // プレーンテキスト (1行1ログ)
      items = trimmed.split("\n").filter((l) => l.trim().length > 0);
    }
  } catch (e) {
    return Response.json({ error: `本文のパースに失敗しました: ${String(e)}` }, { status: 400 });
  }

  let accepted = 0;
  for (const item of items) {
    const message = extractMessage(item);
    if (!message) continue;
    const host = extractHost(item, fallbackHost);
    await ingestLine(host, "ingest", message);
    accepted++;
  }

  return Response.json({ accepted, rejected: items.length - accepted }, { status: 202 });
}
