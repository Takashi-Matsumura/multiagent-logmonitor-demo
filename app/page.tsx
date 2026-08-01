import { PageHeader } from "@/components/PageHeader";
import { DemoControls } from "@/components/DemoControls";
import { StatTile } from "@/components/StatTile";
import { DashboardLive } from "@/components/DashboardLive";
import { listHosts, countEventsInLast, countOpenAlerts, countTemplates } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

const ONE_HOUR_MS = 60 * 60 * 1000;

export default function DashboardPage() {
  const hosts = listHosts();
  const eventsLastHour = countEventsInLast(ONE_HOUR_MS);
  const openAlerts = countOpenAlerts();
  const templateCount = countTemplates();

  return (
    <>
      <PageHeader
        title="ダッシュボード"
        description="ローカルLLM (gemma-3-4b / llama.cpp) によるマルチエージェント型ログ監視の概況"
        actions={<DemoControls />}
      />
      <div className="p-6 space-y-6">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <StatTile label="監視ホスト数" value={hosts.length} />
          <StatTile label="直近1時間のイベント数" value={eventsLastHour} />
          <StatTile label="未対応アラート" value={openAlerts} />
          <StatTile label="既知テンプレート数" value={templateCount} sub="LLM呼び出しを削減するキャッシュ" />
        </div>
        <DashboardLive />
      </div>
    </>
  );
}
