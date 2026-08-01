// LLM推論キューの現在状態 (稼働中/待機中件数)。/agents 画面のスロットゲージ表示に使う。
import { getLlmQueue } from "@/lib/llm/queue";

export const dynamic = "force-dynamic";

export async function GET() {
  const queue = getLlmQueue();
  return Response.json({
    active: queue.active,
    pending: queue.pending,
    concurrency: Number(process.env.LLM_CONCURRENCY ?? 4),
  });
}
