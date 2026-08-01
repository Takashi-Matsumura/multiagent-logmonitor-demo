// インシデントのステータス変更 (未対応 / 分析中 / 解決済み)。
import type { NextRequest } from "next/server";
import { setIncidentStatus } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const incidentId = Number(id);
  if (!Number.isFinite(incidentId)) {
    return Response.json({ error: "不正なIDです" }, { status: 400 });
  }

  const body = await request.json().catch(() => ({}) as Record<string, unknown>);
  const status = body.status;
  if (status !== "open" && status !== "investigating" && status !== "resolved") {
    return Response.json({ error: "status は open | investigating | resolved のいずれかです" }, { status: 400 });
  }

  setIncidentStatus(incidentId, status);
  return Response.json({ id: incidentId, status });
}
