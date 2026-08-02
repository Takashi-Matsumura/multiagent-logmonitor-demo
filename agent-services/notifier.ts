// Notifier エージェントを別プロセスのHTTPサービスとして公開する。
// ロジック本体は lib/agents/notifier.ts のまま (重複させない)。このファイルは
// HTTPリクエスト/レスポンスへの薄い変換 (プロセス境界) だけを担う。
//
// 起動: npm run agent:notifier (単体で Next.js を起動せずに動作確認できる)
//   curl -X POST http://127.0.0.1:4106/notify -d '{"templateId":1,"hostName":"web01"}'
import { createJsonServer } from "../lib/agents/transport/server";
import { notifyIfNeeded } from "../lib/agents/notifier";
import { findTemplateById } from "../lib/db/queries";

const PORT = Number(process.env.NOTIFIER_PORT ?? 4106);

interface NotifyRequestBody {
  templateId: number;
  hostName: string;
}

createJsonServer(
  {
    "POST /notify": async (body) => {
      const { templateId, hostName } = body as NotifyRequestBody;
      const template = findTemplateById(templateId);
      if (!template) {
        return { status: 404, body: { error: `template ${templateId} が見つかりません` } };
      }
      await notifyIfNeeded(template, hostName); // 自己記録 (agent_runs)
      return { body: { ok: true } };
    },
  },
  { port: PORT, name: "notifier" }
);
