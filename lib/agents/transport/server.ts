// エージェント間HTTP通信のサーバ側ヘルパー。node:http を直接使う軽量実装
// (Express/Fastify等の追加依存なし。各エージェントは1〜2ルートしか持たないため十分)。
// GET /health を自動で用意する — /api/agent-health からの死活監視・pid確認に使う。
import { createServer, type IncomingMessage } from "node:http";

export interface RouteResult {
  status?: number;
  body: unknown;
}

export type RouteHandler = (body: unknown, req: IncomingMessage) => Promise<RouteResult>;

export interface CreateJsonServerOptions {
  port: number;
  name: string;
  /** GET /health のレスポンスに追加するフィールドを都度計算する (LLMキューの稼働状況等)。 */
  health?: () => Record<string, unknown>;
}

export function createJsonServer(routes: Record<string, RouteHandler>, opts: CreateJsonServerOptions) {
  const startedAt = Date.now();

  const server = createServer(async (req, res) => {
    if (req.method === "GET" && req.url === "/health") {
      const extra = opts.health ? opts.health() : {};
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, agent: opts.name, pid: process.pid, uptimeMs: Date.now() - startedAt, ...extra }));
      return;
    }

    const key = `${req.method} ${req.url}`;
    const handler = routes[key];
    if (!handler) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: `未定義のルート: ${key}` }));
      return;
    }

    try {
      const chunks: Buffer[] = [];
      for await (const chunk of req as AsyncIterable<Buffer>) chunks.push(chunk);
      const raw = Buffer.concat(chunks).toString("utf-8");
      const body: unknown = raw.length > 0 ? JSON.parse(raw) : {};
      const result = await handler(body, req);
      res.writeHead(result.status ?? 200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(result.body));
    } catch (e) {
      console.error(`[${opts.name}] ${key} でエラー:`, e);
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }));
    }
  });

  server.listen(opts.port, () => {
    console.log(`[${opts.name}] listening on http://127.0.0.1:${opts.port} (pid=${process.pid})`);
  });

  return server;
}
