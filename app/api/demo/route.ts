// 合成ログ生成の開始/停止とシナリオ手動注入。
import type { NextRequest } from "next/server";
import { isDemoRunning, listScenarios, startDemo, stopDemo, triggerScenarioById } from "@/lib/demo/generator";
import { seedDemoInventory } from "@/lib/demo/inventory";

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json({ running: isDemoRunning(), scenarios: listScenarios() });
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}) as Record<string, unknown>);
  const action = body.action;

  if (action === "start") {
    startDemo();
    return Response.json({ running: true });
  }
  if (action === "stop") {
    stopDemo();
    return Response.json({ running: false });
  }
  if (action === "scenario") {
    const id = body.scenarioId;
    if (typeof id !== "string") {
      return Response.json({ error: "scenarioId が必要です" }, { status: 400 });
    }
    const ok = triggerScenarioById(id);
    if (!ok) return Response.json({ error: "未知のシナリオIDです" }, { status: 404 });
    return Response.json({ triggered: id });
  }
  if (action === "seed_inventory") {
    const result = await seedDemoInventory();
    return Response.json(result);
  }
  return Response.json({ error: "action は start | stop | scenario | seed_inventory のいずれかです" }, { status: 400 });
}
