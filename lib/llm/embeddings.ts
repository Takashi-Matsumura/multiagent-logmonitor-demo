// bge-m3 (port 8082) 埋め込みクライアント。1024次元、バッチ入力対応 (実測確認済み)。
const EMBEDDING_BASE_URL = process.env.EMBEDDING_BASE_URL ?? "http://127.0.0.1:8082";
export const EMBEDDING_DIM = Number(process.env.EMBEDDING_DIM ?? 1024);

interface EmbeddingResponse {
  data: { embedding: number[]; index: number }[];
}

/** 複数テキストの埋め込みをバッチ取得する。 */
export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const res = await fetch(`${EMBEDDING_BASE_URL}/v1/embeddings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ input: texts }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`bge-m3 /v1/embeddings HTTP ${res.status}: ${body.slice(0, 300)}`);
  }
  const data = (await res.json()) as EmbeddingResponse;
  // data.index の順序保証はされないため、明示的に並べ替える
  const sorted = [...data.data].sort((a, b) => a.index - b.index);
  return sorted.map((d) => d.embedding);
}

export async function embedText(text: string): Promise<number[]> {
  const [v] = await embedTexts([text]);
  return v;
}

/** コサイン類似度。総当たり比較はテンプレート数が数千件規模までを想定 (それ以上はANN検討)。 */
export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/** SQLite BLOB との相互変換 (Float32Array のバイト列として保存)。 */
export function vectorToBlob(vector: number[]): Uint8Array {
  const f32 = new Float32Array(vector);
  return new Uint8Array(f32.buffer);
}

export function blobToVector(blob: Uint8Array): number[] {
  const f32 = new Float32Array(blob.buffer, blob.byteOffset, blob.byteLength / 4);
  return Array.from(f32);
}
