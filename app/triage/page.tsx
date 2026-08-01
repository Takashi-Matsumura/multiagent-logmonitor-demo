"use client";
import { useCallback, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { AgentActivityLive } from "@/components/AgentActivityLive";

interface UploadResult {
  accepted?: number;
  filename?: string;
  host?: string;
  error?: string;
}

export default function TriagePage() {
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<UploadResult | null>(null);

  const upload = useCallback(async (file: File) => {
    setBusy(true);
    setResult(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: form });
      const data = (await res.json()) as UploadResult;
      setResult(data);
    } catch (e) {
      setResult({ error: String(e) });
    } finally {
      setBusy(false);
    }
  }, []);

  return (
    <>
      <PageHeader
        title="一次切り分け"
        description="ログファイルをアップロードすると、その場でParser/Normalizer/Triageエージェントが処理する"
      />
      <div className="p-6 space-y-6">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const file = e.dataTransfer.files?.[0];
            if (file) void upload(file);
          }}
          className={`rounded-lg border-2 border-dashed p-10 text-center transition-colors ${
            dragging ? "border-accent bg-accent/5" : "border-border"
          }`}
        >
          <p className="text-sm text-muted mb-3">syslog / auth.log / nginx error.log などのログファイルをここにドラッグ&ドロップ</p>
          <label className="inline-block px-4 py-2 rounded-md text-sm border border-border bg-panel hover:bg-foreground/5 cursor-pointer transition-colors">
            ファイルを選択
            <input
              type="file"
              className="hidden"
              accept=".log,.txt"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void upload(f);
              }}
            />
          </label>
          {busy && <p className="text-xs text-muted mt-3">アップロード・解析中...</p>}
          {result?.accepted !== undefined && (
            <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-3">
              {result.filename} を受理: {result.accepted}行 (ホスト: {result.host})。下のエージェント活動で処理状況を確認できます。
            </p>
          )}
          {result?.error && <p className="text-xs text-sev-critical mt-3">エラー: {result.error}</p>}
        </div>

        <AgentActivityLive />
      </div>
    </>
  );
}
