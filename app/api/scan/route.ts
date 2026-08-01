// 脆弱性スキャンの手動実行。host省略時はインベントリ登録済みの全ホストを対象にする。
import type { NextRequest } from "next/server";
import { listInventoryHostNames } from "@/lib/db/queries";
import { scanHostVulnerabilities } from "@/lib/agents/vuln-scanner";
import { prioritizeVulnerabilities } from "@/lib/agents/vuln-reporter";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}) as Record<string, unknown>);
  const host = typeof body.host === "string" ? body.host : undefined;
  const hosts = host ? [host] : listInventoryHostNames();

  if (hosts.length === 0) {
    return Response.json({ error: "インベントリが登録されたホストがありません" }, { status: 400 });
  }

  let totalFound = 0;
  for (const h of hosts) {
    const r = await scanHostVulnerabilities(h);
    totalFound += r.found;
  }
  const prioritized = await prioritizeVulnerabilities();

  return Response.json({ hosts: hosts.length, found: totalFound, prioritized });
}
