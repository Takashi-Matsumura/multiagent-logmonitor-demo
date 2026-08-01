// アラートの確認 (acked) / クローズ (closed) 操作。
import type { NextRequest } from "next/server";
import { setAlertStatus } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const alertId = Number(id);
  if (!Number.isFinite(alertId)) {
    return Response.json({ error: "不正なIDです" }, { status: 400 });
  }

  const body = await request.json().catch(() => ({}) as Record<string, unknown>);
  const status = body.status;
  if (status !== "acked" && status !== "closed") {
    return Response.json({ error: "status は acked | closed のいずれかです" }, { status: 400 });
  }

  setAlertStatus(alertId, status);
  return Response.json({ id: alertId, status });
}
