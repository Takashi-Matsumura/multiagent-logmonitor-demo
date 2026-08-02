// Analyst エージェントを別プロセスのHTTPサービスとして公開する。
// ロジック本体は lib/agents/analyst.ts のまま (多重分析防止ガードもそちら側で保持)。
//
// 起動: npm run agent:analyst
//   curl -X POST http://127.0.0.1:4105/analyze -d '{"incidentId":1}'
import { createJsonServer } from "../lib/agents/transport/server";
import { analyzeIncident } from "../lib/agents/analyst";
import { getLlmQueue } from "../lib/llm/queue";

const PORT = Number(process.env.ANALYST_PORT ?? 4105);

interface AnalyzeBody {
  incidentId: number;
}

createJsonServer(
  {
    "POST /analyze": async (body) => {
      const { incidentId } = body as AnalyzeBody;
      await analyzeIncident(incidentId); // 自己記録 (agent_runs)、多重分析防止も自己管理
      return { body: { ok: true } };
    },
  },
  {
    port: PORT,
    name: "analyst",
    health: () => {
      const q = getLlmQueue();
      return { queue: { active: q.active, pending: q.pending, concurrency: Number(process.env.LLM_CONCURRENCY ?? 4) } };
    },
  }
);
