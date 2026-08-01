// [決定的] Normalizer エージェント
// メッセージの可変部分 (IP・数値・ユーザー名など) をプレースホルダに置換して
// テンプレート化し、SHA-1 でフィンガープリントを作る。
// これにより「未知パターンだけを LLM に渡す」ファネルが成立する。LLM は使わない。
import { createHash } from "node:crypto";
import type { NormalizedEvent, ParsedLogEvent } from "./types";

export function maskMessage(message: string): string {
  let masked = message;
  masked = masked.replace(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/g, "<IP>");
  masked = masked.replace(/\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b/g, "<UUID>");
  masked = masked.replace(/\b0x[0-9a-fA-F]+\b/g, "<HEX>");
  masked = masked.replace(/"[^"]*"|'[^']*'/g, "<STR>");
  masked = masked.replace(/\buser\s+\S+/gi, "user <USER>");
  masked = masked.replace(/\b\d+\b/g, "<NUM>");
  return masked.trim();
}

export function fingerprint(program: string | null, pattern: string): string {
  return createHash("sha1").update(`${program ?? ""}|${pattern}`).digest("hex");
}

export function normalizeEvent(parsed: ParsedLogEvent): NormalizedEvent {
  const pattern = maskMessage(parsed.message);
  return {
    ...parsed,
    pattern,
    fingerprint: fingerprint(parsed.program, pattern),
  };
}
