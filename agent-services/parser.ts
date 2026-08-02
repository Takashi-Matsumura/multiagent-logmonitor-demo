// Parser エージェントを別プロセスのHTTPサービスとして公開する。
// ロジック本体は lib/agents/parser.ts のまま。純粋関数でDB/LLM副作用を持たないため
// このサービスの存在価値は「障害分離」ではなく「通信コストの実測」にある
// (README参照: ローカル関数呼び出しではほぼ0msの処理がHTTPラウンドトリップで
// 数msになることを agent_runs.latency_ms で確認できる、というのが狙い)。
//
// 起動: npm run agent:parser
//   curl -X POST http://127.0.0.1:4101/parse -d '{"hostNameHint":"web01","rawLine":"...","receivedAtIso":"..."}'
import { createJsonServer } from "../lib/agents/transport/server";
import { parseLogLine } from "../lib/agents/parser";

const PORT = Number(process.env.PARSER_PORT ?? 4101);

interface ParseBody {
  hostNameHint: string;
  rawLine: string;
  receivedAtIso: string;
}

createJsonServer(
  {
    "POST /parse": async (body) => {
      const { hostNameHint, rawLine, receivedAtIso } = body as ParseBody;
      const parsed = parseLogLine(rawLine, hostNameHint, new Date(receivedAtIso));
      return { body: parsed };
    },
  },
  { port: PORT, name: "parser" }
);
