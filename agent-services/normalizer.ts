// Normalizer エージェントを別プロセスのHTTPサービスとして公開する。
// ロジック本体は lib/agents/normalizer.ts のまま。Parser同様、純粋関数の分離なので
// 障害分離の価値はほぼゼロで、通信コストの実測用途が主 (README参照)。
//
// 起動: npm run agent:normalizer
//   curl -X POST http://127.0.0.1:4102/normalize -d '{"parsed":{...ParsedLogEvent...}}'
import { createJsonServer } from "../lib/agents/transport/server";
import { normalizeEvent } from "../lib/agents/normalizer";
import type { ParsedLogEvent } from "../lib/agents/types";

const PORT = Number(process.env.NORMALIZER_PORT ?? 4102);

interface NormalizeBody {
  parsed: ParsedLogEvent;
}

createJsonServer(
  {
    "POST /normalize": async (body) => {
      const { parsed } = body as NormalizeBody;
      const normalized = normalizeEvent(parsed);
      return { body: normalized };
    },
  },
  { port: PORT, name: "normalizer" }
);
