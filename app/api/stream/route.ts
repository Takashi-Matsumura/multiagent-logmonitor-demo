// SSE配信: エージェント活動 (agent_runs) とアラート (alerts) の追加分をリアルタイム配信する。
// プロセス内/別プロセスのどちらで書き込まれたデータでも SQLite をポーリングするだけで拾える
// ため、実装がシンプルなまま worker プロセス分離にも耐える。
import { listAlerts, listAlertsAfter, listRecentAgentRuns, listAgentRunsAfter } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

const POLL_MS = 700;
const HEARTBEAT_MS = 15_000;

export async function GET(request: Request) {
  const encoder = new TextEncoder();
  let closed = false;

  const stream = new ReadableStream({
    start(controller) {
      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          closed = true;
        }
      };

      // dev proxy 等によるバッファリング対策の先頭パディング
      controller.enqueue(encoder.encode(`:${" ".repeat(2048)}\n\n`));

      let lastAlertId = 0;
      let lastRunId = 0;
      for (const a of [...listAlerts(30)].reverse()) {
        send("alert", a);
        lastAlertId = Math.max(lastAlertId, a.id);
      }
      for (const r of [...listRecentAgentRuns(50)].reverse()) {
        send("agent_run", r);
        lastRunId = Math.max(lastRunId, r.id);
      }
      send("ready", { ok: true });

      const poll = setInterval(() => {
        try {
          for (const a of listAlertsAfter(lastAlertId)) {
            send("alert", a);
            lastAlertId = a.id;
          }
          for (const r of listAgentRunsAfter(lastRunId)) {
            send("agent_run", r);
            lastRunId = r.id;
          }
        } catch (e) {
          console.error("[sse] poll error:", e);
        }
      }, POLL_MS);

      const heartbeat = setInterval(() => send("heartbeat", { t: new Date().toISOString() }), HEARTBEAT_MS);

      request.signal.addEventListener("abort", () => {
        closed = true;
        clearInterval(poll);
        clearInterval(heartbeat);
        try {
          controller.close();
        } catch {
          // すでに close 済みの場合は無視
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
