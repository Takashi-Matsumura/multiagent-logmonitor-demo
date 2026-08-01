// llama.cpp (gemma-3-4b, port 8081) の /completion エンドポイントを叩くクライアント。
//
// なぜ /v1/chat/completions ではなく /completion なのか (実測で確認済み):
//   8081 は --jinja なしで起動されているため、/v1/chat/completions の
//   response_format:{type:"json_schema"} は HTTP 400 "Failed to initialize samplers" になる。
//   ネイティブの /completion + トップレベル json_schema パラメータは GBNF 制約デコードが
//   正常動作し、JSON妥当性 8/8 を実測済み。そのためテンプレート組み立ては自前で行う。
import { buildGemmaPrompt } from "./gemma-template";
import { getLlmQueue } from "./queue";
import type { JsonSchema } from "./schemas";

const LLM_BASE_URL = process.env.LLM_BASE_URL ?? "http://127.0.0.1:8081";
// VulnReporter のようなバッチ生成 (n_predict 2000超) は実測37tok/sで60秒を超えうるため余裕を持たせる
const REQUEST_TIMEOUT_MS = 150_000;
const MAX_ATTEMPTS = 3;

export interface LlmCallMetrics {
  latencyMs: number;
  tokensIn: number;
  tokensOut: number;
  tokensPerSecond: number;
  slotId: number;
  attempts: number;
}

export interface LlmCallResult<T> extends LlmCallMetrics {
  data: T;
  raw: string;
}

interface CompletionResponse {
  content: string;
  id_slot?: number;
  tokens_evaluated?: number;
  tokens_predicted?: number;
  timings?: {
    predicted_per_second?: number;
  };
}

async function postCompletion(prompt: string, opts: {
  jsonSchema?: JsonSchema;
  maxTokens: number;
  temperature: number;
}): Promise<CompletionResponse> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(`${LLM_BASE_URL}/completion`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        prompt,
        n_predict: opts.maxTokens,
        temperature: opts.temperature,
        cache_prompt: true, // 安定した system 前置プレフィックスの再利用でレイテンシ短縮
        ...(opts.jsonSchema ? { json_schema: opts.jsonSchema } : {}),
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`llama.cpp /completion HTTP ${res.status}: ${body.slice(0, 300)}`);
    }
    return (await res.json()) as CompletionResponse;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * JSON Schema で制約された構造化出力を LLM から取得する。
 * 4スロットに合わせたキューで同時実行数を制限し、失敗時は最大 MAX_ATTEMPTS 回リトライする。
 */
export async function callLlmJson<T>(opts: {
  systemPrompt: string;
  userMessage: string;
  jsonSchema: JsonSchema;
  validate: (v: unknown) => v is T;
  maxTokens?: number;
  temperature?: number;
}): Promise<LlmCallResult<T>> {
  const queue = getLlmQueue();
  const prompt = buildGemmaPrompt(opts.systemPrompt, opts.userMessage);
  const maxTokens = opts.maxTokens ?? 300;
  const temperature = opts.temperature ?? 0.1;

  return queue.run(async () => {
    let lastError: unknown;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const start = performance.now();
      try {
        const res = await postCompletion(prompt, { jsonSchema: opts.jsonSchema, maxTokens, temperature });
        const latencyMs = Math.round(performance.now() - start);
        let parsed: unknown;
        try {
          parsed = JSON.parse(res.content);
        } catch (e) {
          throw new Error(`LLM出力がJSONとしてパースできません: ${String(e)} / content=${res.content.slice(0, 200)}`);
        }
        if (!opts.validate(parsed)) {
          throw new Error(`LLM出力がスキーマを満たしていません: ${JSON.stringify(parsed).slice(0, 200)}`);
        }
        return {
          data: parsed,
          raw: res.content,
          latencyMs,
          tokensIn: res.tokens_evaluated ?? 0,
          tokensOut: res.tokens_predicted ?? 0,
          tokensPerSecond: res.timings?.predicted_per_second ?? 0,
          slotId: res.id_slot ?? -1,
          attempts: attempt,
        };
      } catch (e) {
        lastError = e;
        if (attempt < MAX_ATTEMPTS) {
          await new Promise((r) => setTimeout(r, 200 * attempt));
        }
      }
    }
    throw lastError instanceof Error ? lastError : new Error(String(lastError));
  });
}

export interface LlmTextResult extends LlmCallMetrics {
  text: string;
}

/**
 * 制約なしの自由文生成 (Reporterのレポート本文など)。
 * JSON Schemaで縛るとレポートの文章が不自然になるため、あえて非構造化出力にする。
 */
export async function callLlmText(opts: {
  systemPrompt: string;
  userMessage: string;
  maxTokens?: number;
  temperature?: number;
}): Promise<LlmTextResult> {
  const queue = getLlmQueue();
  const prompt = buildGemmaPrompt(opts.systemPrompt, opts.userMessage);
  const maxTokens = opts.maxTokens ?? 600;
  const temperature = opts.temperature ?? 0.4;

  return queue.run(async () => {
    let lastError: unknown;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const start = performance.now();
      try {
        const res = await postCompletion(prompt, { maxTokens, temperature });
        const latencyMs = Math.round(performance.now() - start);
        return {
          text: res.content.trim(),
          latencyMs,
          tokensIn: res.tokens_evaluated ?? 0,
          tokensOut: res.tokens_predicted ?? 0,
          tokensPerSecond: res.timings?.predicted_per_second ?? 0,
          slotId: res.id_slot ?? -1,
          attempts: attempt,
        };
      } catch (e) {
        lastError = e;
        if (attempt < MAX_ATTEMPTS) {
          await new Promise((r) => setTimeout(r, 200 * attempt));
        }
      }
    }
    throw lastError instanceof Error ? lastError : new Error(String(lastError));
  });
}

/** LLM サーバの疎通確認用 (scripts/check-llm.mjs から利用)。 */
export async function pingLlm(): Promise<{ ok: boolean; model?: string; slots?: number }> {
  try {
    const res = await fetch(`${LLM_BASE_URL}/props`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return { ok: false };
    const data = (await res.json()) as { model_alias?: string; total_slots?: number };
    return { ok: true, model: data.model_alias, slots: data.total_slots };
  } catch {
    return { ok: false };
  }
}
