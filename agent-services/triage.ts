// Triage エージェントを別プロセスのHTTPサービスとして公開する。
// ロジック本体は lib/agents/triage.ts のまま。このプロセスは gemma-3-4b への
// 最高頻度の呼び出し元になるため、LLM_CONCURRENCY を他プロセスより多めに
// 割り当てる (npm run agent:triage 参照。既定2、物理4スロットのうち最大の取り分)。
//
// 起動: npm run agent:triage
//   curl -X POST http://127.0.0.1:4103/triage -d '{"templateId":1}'
import { createJsonServer } from "../lib/agents/transport/server";
import { triageTemplate } from "../lib/agents/triage";
import { findTemplateById } from "../lib/db/queries";
import { getLlmQueue } from "../lib/llm/queue";

const PORT = Number(process.env.TRIAGE_PORT ?? 4103);

interface TriageBody {
  templateId: number;
}

createJsonServer(
  {
    "POST /triage": async (body) => {
      const { templateId } = body as TriageBody;
      const template = findTemplateById(templateId);
      if (!template) {
        return { status: 404, body: { error: `template ${templateId} が見つかりません` } };
      }
      const result = await triageTemplate(template); // 自己記録 (agent_runs)
      return { body: { result } };
    },
  },
  {
    port: PORT,
    name: "triage",
    health: () => {
      const q = getLlmQueue();
      return { queue: { active: q.active, pending: q.pending, concurrency: Number(process.env.LLM_CONCURRENCY ?? 4) } };
    },
  }
);
