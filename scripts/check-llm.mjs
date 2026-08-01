#!/usr/bin/env node
// ローカル LLM 基盤の疎通確認スクリプト。
// 8081 (gemma, /completion + json_schema制約) と 8082 (bge-m3 embeddings) への
// 疎通、GBNF制約デコードの妥当性、並列4件のスループットを確認する。
// 実サーバがなくても `node scripts/check-llm.mjs` だけで LLM 基盤の健全性を検証できる。

const LLM_BASE_URL = process.env.LLM_BASE_URL ?? "http://127.0.0.1:8081";
const EMBEDDING_BASE_URL = process.env.EMBEDDING_BASE_URL ?? "http://127.0.0.1:8082";

const SCHEMA = {
  type: "object",
  properties: {
    severity: { type: "string", enum: ["info", "warning", "critical"] },
    category: { type: "string" },
    summary_ja: { type: "string" },
    confidence: { type: "number" },
  },
  required: ["severity", "category", "summary_ja", "confidence"],
};

const SAMPLE_LINES = [
  "Failed password for invalid user admin from 203.0.113.9 port 55122 ssh2",
  "Out of memory: Killed process 4412 (mysqld) total-vm:8123456kB",
  "upstream timed out (110: Connection timed out) while connecting to upstream",
  "EXT4-fs (sda1): error count since last fsck: 12",
];

function buildPrompt(line) {
  const sys = "あなたはLinuxサーバのsyslog一次切り分けエンジンです。ログ行を分類し日本語で要約してください。";
  return `<start_of_turn>user\n${sys}\n\nログ行: ${line}<end_of_turn>\n<start_of_turn>model\n`;
}

async function callCompletion(line) {
  const t0 = performance.now();
  const res = await fetch(`${LLM_BASE_URL}/completion`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt: buildPrompt(line),
      n_predict: 200,
      temperature: 0.1,
      cache_prompt: true,
      json_schema: SCHEMA,
    }),
  });
  const ms = Math.round(performance.now() - t0);
  if (!res.ok) {
    const body = await res.text();
    return { ok: false, ms, error: `HTTP ${res.status}: ${body.slice(0, 200)}` };
  }
  const data = await res.json();
  let parsed = null;
  let validJson = false;
  try {
    parsed = JSON.parse(data.content);
    validJson = true;
  } catch {
    // JSONパース失敗 (validJson=false のまま)
  }
  return {
    ok: true,
    ms,
    validJson,
    parsed,
    slot: data.id_slot,
    tps: data.timings?.predicted_per_second,
  };
}

async function main() {
  console.log(`== LLM基盤 疎通確認 ==`);
  console.log(`gemma (8081): ${LLM_BASE_URL}`);
  console.log(`bge-m3 (8082): ${EMBEDDING_BASE_URL}`);
  console.log("");

  // 1. /props 疎通確認
  try {
    const res = await fetch(`${LLM_BASE_URL}/props`, { signal: AbortSignal.timeout(5000) });
    const data = await res.json();
    console.log(`[OK] gemma /props: model=${data.model_alias} slots=${data.total_slots}`);
  } catch (e) {
    console.error(`[NG] gemma /props に接続できません: ${e}`);
    process.exitCode = 1;
    return;
  }

  // 2. 単発の json_schema 制約デコード確認
  console.log("");
  console.log("-- 単発呼び出し (JSON Schema制約) --");
  let allValid = true;
  for (const line of SAMPLE_LINES.slice(0, 2)) {
    const r = await callCompletion(line);
    allValid = allValid && r.ok && r.validJson;
    console.log(`  ${r.ms}ms slot=${r.slot} json=${r.validJson ? "OK" : "NG"} tps=${r.tps?.toFixed(1)} :: ${line.slice(0, 50)}`);
  }

  // 3. 並列4件のスループット確認 (実測: 4スロット構成)
  console.log("");
  console.log("-- 並列4件スループット --");
  const t0 = performance.now();
  const results = await Promise.all(SAMPLE_LINES.map(callCompletion));
  const wallMs = Math.round(performance.now() - t0);
  const validCount = results.filter((r) => r.ok && r.validJson).length;
  console.log(`  wall=${wallMs}ms (${(wallMs / SAMPLE_LINES.length).toFixed(0)}ms/件) json妥当性=${validCount}/${SAMPLE_LINES.length}`);

  // 4. embeddings 疎通確認
  console.log("");
  try {
    const res = await fetch(`${EMBEDDING_BASE_URL}/v1/embeddings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input: ["test"] }),
      signal: AbortSignal.timeout(10000),
    });
    const data = await res.json();
    console.log(`[OK] bge-m3 /v1/embeddings: dim=${data.data?.[0]?.embedding?.length}`);
  } catch (e) {
    console.error(`[NG] bge-m3 に接続できません: ${e}`);
  }

  console.log("");
  console.log(allValid && validCount === SAMPLE_LINES.length ? "== 総合結果: OK ==" : "== 総合結果: 一部失敗 ==");
}

main();
