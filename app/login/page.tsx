import { login } from "./actions";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-background">
      <form action={login} className="w-full max-w-sm rounded-lg border border-border bg-panel p-6 space-y-4">
        <div>
          <h1 className="text-lg font-semibold">ログ監視AI</h1>
          <p className="text-sm text-muted mt-1">運用ダッシュボードへのアクセスにはパスワードが必要です</p>
        </div>
        {error && <p className="text-sm text-sev-critical">パスワードが違います</p>}
        <input
          type="password"
          name="password"
          placeholder="パスワード"
          required
          autoFocus
          className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm outline-none focus:ring-2 focus:ring-accent/40"
        />
        <button
          type="submit"
          className="w-full px-3 py-2 rounded-md text-sm font-medium bg-accent text-white hover:opacity-90 transition-opacity"
        >
          ログイン
        </button>
      </form>
    </div>
  );
}
