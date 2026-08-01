// CVSS v3.1 基本値 (Base Score) 計算。
// OSV.dev はベクタ文字列 (例: "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:N/A:H") のみを返し、
// 数値スコアを返さないため (実測確認済み)、公式仕様に基づき自前で計算する。
// 参照: https://www.first.org/cvss/v3.1/specification-document

const AV: Record<string, number> = { N: 0.85, A: 0.62, L: 0.55, P: 0.2 };
const AC: Record<string, number> = { L: 0.77, H: 0.44 };
const PR_UNCHANGED: Record<string, number> = { N: 0.85, L: 0.62, H: 0.27 };
const PR_CHANGED: Record<string, number> = { N: 0.85, L: 0.68, H: 0.5 };
const UI: Record<string, number> = { N: 0.85, R: 0.62 };
const CIA: Record<string, number> = { H: 0.56, L: 0.22, N: 0 };

export interface Cvss31Result {
  baseScore: number;
  severity: "none" | "low" | "medium" | "high" | "critical";
  vector: string;
}

function roundUp1(input: number): number {
  const intInput = Math.round(input * 100000);
  if (intInput % 10000 === 0) {
    return intInput / 100000;
  }
  return (Math.floor(intInput / 10000) + 1) / 10;
}

function severityOf(score: number): Cvss31Result["severity"] {
  if (score <= 0) return "none";
  if (score < 4.0) return "low";
  if (score < 7.0) return "medium";
  if (score < 9.0) return "high";
  return "critical";
}

/**
 * "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:N/A:H" 形式のベクタ文字列を解析し
 * 基本値を計算する。CVSS v3.1 以外 (v2, v4) や解析不能な文字列は null を返す。
 */
export function parseCvss31(vector: string): Cvss31Result | null {
  if (!vector.startsWith("CVSS:3.1") && !vector.startsWith("CVSS:3.0")) return null;

  const parts = vector.split("/").slice(1);
  const metrics: Record<string, string> = {};
  for (const part of parts) {
    const [key, value] = part.split(":");
    if (key && value) metrics[key] = value;
  }

  const av = AV[metrics.AV];
  const ac = AC[metrics.AC];
  const ui = UI[metrics.UI];
  const scope = metrics.S; // "U" | "C"
  const pr = scope === "C" ? PR_CHANGED[metrics.PR] : PR_UNCHANGED[metrics.PR];
  const c = CIA[metrics.C];
  const i = CIA[metrics.I];
  const a = CIA[metrics.A];

  if ([av, ac, ui, pr, c, i, a].some((v) => v === undefined) || (scope !== "U" && scope !== "C")) {
    return null;
  }

  const iscBase = 1 - (1 - c) * (1 - i) * (1 - a);
  const isc = scope === "U" ? 6.42 * iscBase : 7.52 * (iscBase - 0.029) - 3.25 * Math.pow(iscBase - 0.02, 15);
  const exploitability = 8.22 * av * ac * pr * ui;

  let baseScore: number;
  if (isc <= 0) {
    baseScore = 0;
  } else if (scope === "U") {
    baseScore = roundUp1(Math.min(isc + exploitability, 10));
  } else {
    baseScore = roundUp1(Math.min(1.08 * (isc + exploitability), 10));
  }

  return { baseScore, severity: severityOf(baseScore), vector };
}
