// 6エージェントサービスの /health を並列fetchして集約する。
// AGENT_TRANSPORT / 各エージェントの *_URL が未設定の場合はローカル関数呼び出し
// モードなので、そのエージェントは「ローカル実行中」として返す (サービス化されていない)。
import { resolveAgentUrl } from "@/lib/agents/transport/client";

export const dynamic = "force-dynamic";

const AGENTS = [
  { name: "parser", url: resolveAgentUrl(process.env.PARSER_URL, 4101) },
  { name: "normalizer", url: resolveAgentUrl(process.env.NORMALIZER_URL, 4102) },
  { name: "triage", url: resolveAgentUrl(process.env.TRIAGE_URL, 4103) },
  { name: "correlator", url: resolveAgentUrl(process.env.CORRELATOR_URL, 4104) },
  { name: "analyst", url: resolveAgentUrl(process.env.ANALYST_URL, 4105) },
  { name: "notifier", url: resolveAgentUrl(process.env.NOTIFIER_URL, 4106) },
] as const;

interface ServiceHealth {
  name: string;
  mode: "local" | "http";
  url: string | null;
  ok: boolean;
  latencyMs: number | null;
  pid: number | null;
  uptimeMs: number | null;
  queue: { active: number; pending: number; concurrency: number } | null;
}

async function checkAgent(name: string, url: string | null): Promise<ServiceHealth> {
  if (!url) {
    return { name, mode: "local", url: null, ok: true, latencyMs: null, pid: null, uptimeMs: null, queue: null };
  }
  const t0 = performance.now();
  try {
    const res = await fetch(`${url}/health`, { signal: AbortSignal.timeout(2000) });
    const latencyMs = Math.round(performance.now() - t0);
    if (!res.ok) return { name, mode: "http", url, ok: false, latencyMs, pid: null, uptimeMs: null, queue: null };
    const data = (await res.json()) as { pid?: number; uptimeMs?: number; queue?: ServiceHealth["queue"] };
    return { name, mode: "http", url, ok: true, latencyMs, pid: data.pid ?? null, uptimeMs: data.uptimeMs ?? null, queue: data.queue ?? null };
  } catch {
    return { name, mode: "http", url, ok: false, latencyMs: null, pid: null, uptimeMs: null, queue: null };
  }
}

export async function GET() {
  const services = await Promise.all(AGENTS.map((a) => checkAgent(a.name, a.url)));
  const anyHttp = services.some((s) => s.mode === "http");
  return Response.json({ transport: anyHttp ? "http" : "local", services });
}
