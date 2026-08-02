// Correlator エージェントを別プロセスのHTTPサービスとして公開する。
// ロジック本体は lib/agents/correlator.ts のまま。このファイルはHTTP変換 +
// 「バースト検知時のAnalystへの直接ディスパッチ」を担う。
//
// このディスパッチが本プロジェクトで唯一の「Supervisor(pipeline.ts)を経由しない
// エージェント→エージェント直接呼び出し」であり、別プロセス化後もその関係を保つため
// あえて pipeline.ts 側では仲介しない (agent-services/correlator.ts が自分自身の
// ANALYST_URL を見て判断する)。
//
// 起動: npm run agent:correlator
//   curl -X POST http://127.0.0.1:4104/embed-cluster -d '{"templateId":1,"pattern":"..."}'
//   curl -X POST http://127.0.0.1:4104/evaluate-burst -d '{"templateId":1,"hostName":"web01"}'
import { createJsonServer } from "../lib/agents/transport/server";
import { callAgent, resolveAgentUrl } from "../lib/agents/transport/client";
import { embedAndClusterTemplate, evaluateBurst } from "../lib/agents/correlator";
import { findTemplateById } from "../lib/db/queries";

const PORT = Number(process.env.CORRELATOR_PORT ?? 4104);
const ANALYST_URL = resolveAgentUrl(process.env.ANALYST_URL, 4105);

interface EmbedClusterBody {
  templateId: number;
  pattern: string;
}

interface EvaluateBurstBody {
  templateId: number;
  hostName: string;
}

createJsonServer(
  {
    "POST /embed-cluster": async (body) => {
      const { templateId, pattern } = body as EmbedClusterBody;
      const clusterId = await embedAndClusterTemplate(templateId, pattern); // 自己記録
      return { body: { clusterId } };
    },
    "POST /evaluate-burst": async (body) => {
      const { templateId, hostName } = body as EvaluateBurstBody;
      const template = findTemplateById(templateId);
      if (!template) {
        return { status: 404, body: { error: `template ${templateId} が見つかりません` } };
      }
      const incident = await evaluateBurst(template, hostName); // 自己記録

      if (incident) {
        if (ANALYST_URL) {
          void callAgent(ANALYST_URL, "/analyze", { incidentId: incident.incidentId }, { timeoutMs: 180_000 }).catch((e) =>
            console.error("[correlator] Analystへのディスパッチ失敗:", e)
          );
        } else {
          // ANALYST_URL 未設定時はローカルの analyzeIncident に動的importでフォールバックする。
          // 静的importにしないのは、Correlatorサービスが Analyst 側のモジュール
          // (llm/client.ts 等) を常に読み込んでしまうと障害分離の意味が薄れるため。
          const { analyzeIncident } = await import("../lib/agents/analyst");
          void analyzeIncident(incident.incidentId);
        }
      }

      return { body: { incident } };
    },
  },
  { port: PORT, name: "correlator" }
);
