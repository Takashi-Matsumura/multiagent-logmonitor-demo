// エージェント間HTTP通信のクライアント側ヘルパー。
// lib/llm/client.ts (LLM呼び出し用、3回リトライあり) とは別物: こちらは
// エージェント間の呼び出し用で、自動リトライは行わない。トリアージ/分析など
// 非冪等な処理を二重実行してしまう (LLM呼び出しの二重発生、agent_runsの二重記録)
// リスクを避けるため。失敗したら呼び出し元がキャッチして処理を打ち切る。
export interface CallAgentOptions {
  timeoutMs: number;
}

export async function callAgent<T>(baseUrl: string, path: string, body: unknown, opts: CallAgentOptions): Promise<T> {
  const res = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(opts.timeoutMs),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`${baseUrl}${path} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
  return (await res.json()) as T;
}

/**
 * 環境変数からエージェントのURLを解決する。
 * - 個別の *_URL が設定されていればそれを使う (1エージェントだけ切り出してデバッグする用途)
 * - 未設定でも AGENT_TRANSPORT=http なら既定ポートを補完する (一括起動の利便性)
 * - どちらもなければ null (呼び出し元はローカル関数を直接呼ぶ)
 */
export function resolveAgentUrl(explicitEnvVar: string | undefined, defaultPort: number): string | null {
  if (explicitEnvVar) return explicitEnvVar;
  if (process.env.AGENT_TRANSPORT === "http") return `http://127.0.0.1:${defaultPort}`;
  return null;
}
