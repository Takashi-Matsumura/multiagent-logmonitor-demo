// 日次サマリレポートの手動生成。
import { generateDailyReport } from "@/lib/agents/reporter";

export const dynamic = "force-dynamic";

export async function POST() {
  const result = await generateDailyReport();
  if (!result) {
    return Response.json({ error: "レポート生成に失敗しました" }, { status: 500 });
  }
  return Response.json({ id: result.id });
}
