import { PageHeader } from "@/components/PageHeader";
import { AlertsBoard } from "@/components/AlertsBoard";

export const dynamic = "force-dynamic";

export default function AlertsPage() {
  return (
    <>
      <PageHeader
        title="アラートボード"
        description="重複排除・15分抑制ウィンドウ・バーストエスカレーション適用後のアラート一覧"
      />
      <div className="p-6">
        <AlertsBoard />
      </div>
    </>
  );
}
