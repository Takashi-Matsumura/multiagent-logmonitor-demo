// 各エージェントの JSON Schema (GBNF 制約デコード用) と対応する TS 型。
// llama.cpp の /completion は json_schema をそのまま文法制約に変換するため、
// enum / required / additionalProperties はサーバ側で強制される。

export type JsonSchema = Record<string, unknown>;

// ---------- Triage エージェント ----------

export type Severity = "info" | "warning" | "critical";

export interface TriageResult {
  severity: Severity;
  category: string;
  component: string;
  summary_ja: string;
  suggested_action_ja: string;
  confidence: number;
}

export const TRIAGE_SCHEMA: JsonSchema = {
  type: "object",
  properties: {
    severity: { type: "string", enum: ["info", "warning", "critical"] },
    category: {
      type: "string",
      enum: [
        "authentication",
        "network",
        "filesystem",
        "memory",
        "process",
        "scheduled_task",
        "service",
        "security",
        "performance",
        "other",
      ],
    },
    component: { type: "string" },
    summary_ja: { type: "string" },
    suggested_action_ja: { type: "string" },
    confidence: { type: "number" },
  },
  required: ["severity", "category", "component", "summary_ja", "suggested_action_ja", "confidence"],
};

export function isTriageResult(v: unknown): v is TriageResult {
  if (typeof v !== "object" || v === null) return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.severity === "string" &&
    ["info", "warning", "critical"].includes(o.severity) &&
    typeof o.category === "string" &&
    typeof o.component === "string" &&
    typeof o.summary_ja === "string" &&
    typeof o.suggested_action_ja === "string" &&
    typeof o.confidence === "number"
  );
}

export const TRIAGE_SYSTEM_PROMPT = `あなたはLinuxサーバの運用監視を24時間365日で行う一次切り分け(トリアージ)エージェントです。
与えられたログのテンプレート(可変部分を <PLACEHOLDER> に置き換え済み)を分析し、以下を判定してください。

- severity: info(通常運用の一部) / warning(要注意だが即対応不要) / critical(即時対応が必要)
- category: 事象の種類
- component: 関連するコンポーネント名(例: sshd, nginx, kernel, cron)
- summary_ja: 日本語で1〜2文の簡潔な要約
- suggested_action_ja: 一次対応者が次に取るべきアクションを日本語で1文
- confidence: 判定の確信度 (0.0〜1.0)

出力はJSONのみ。余計な説明は不要です。`;

// ---------- Analyst エージェント ----------

export interface AnalystResult {
  root_cause_ja: string;
  impact_ja: string;
  recommended_steps_ja: string[];
  confidence: number;
}

export const ANALYST_SCHEMA: JsonSchema = {
  type: "object",
  properties: {
    root_cause_ja: { type: "string" },
    impact_ja: { type: "string" },
    recommended_steps_ja: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 5 },
    confidence: { type: "number" },
  },
  required: ["root_cause_ja", "impact_ja", "recommended_steps_ja", "confidence"],
};

export function isAnalystResult(v: unknown): v is AnalystResult {
  if (typeof v !== "object" || v === null) return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.root_cause_ja === "string" &&
    typeof o.impact_ja === "string" &&
    Array.isArray(o.recommended_steps_ja) &&
    o.recommended_steps_ja.every((s) => typeof s === "string") &&
    typeof o.confidence === "number"
  );
}

export const ANALYST_SYSTEM_PROMPT = `あなたはLinuxサーバの運用監視を24時間365日で行う根本原因分析(Root Cause Analysis)エージェントです。
一次切り分けエージェントが検知した関連イベント群(インシデント)が渡されます。以下を日本語で判定してください。

- root_cause_ja: 推定される根本原因 (1〜3文)
- impact_ja: 想定される影響範囲・ビジネスへの影響 (1〜2文)
- recommended_steps_ja: 二次対応者が取るべき具体的な対応手順 (1〜5項目、実行可能な単位で)
- confidence: 判定の確信度 (0.0〜1.0)。情報が不足している場合は低めに設定すること

この判定はあくまで一次推定であり、最終判断は人間の運用担当者が行うことを前提とする。
出力はJSONのみ。余計な説明は不要です。`;

// ---------- VulnReporter エージェント ----------

export type VulnPriority = "P1" | "P2" | "P3" | "P4";

export interface VulnPriorityItem {
  vuln_id: string;
  priority: VulnPriority;
  reason_ja: string;
  action_ja: string;
}

export interface VulnPriorityResult {
  items: VulnPriorityItem[];
}

/** vuln_id の enum を実際のバッチ対象IDに限定した動的スキーマを構築する (CVE捏造を文法レベルで防止)。 */
export function buildVulnPrioritySchema(vulnIds: string[]): JsonSchema {
  return {
    type: "object",
    properties: {
      items: {
        type: "array",
        minItems: 1,
        maxItems: vulnIds.length,
        items: {
          type: "object",
          properties: {
            vuln_id: { type: "string", enum: vulnIds },
            priority: { type: "string", enum: ["P1", "P2", "P3", "P4"] },
            reason_ja: { type: "string" },
            action_ja: { type: "string" },
          },
          required: ["vuln_id", "priority", "reason_ja", "action_ja"],
        },
      },
    },
    required: ["items"],
  };
}

export function isVulnPriorityResult(v: unknown): v is VulnPriorityResult {
  if (typeof v !== "object" || v === null) return false;
  const o = v as Record<string, unknown>;
  if (!Array.isArray(o.items)) return false;
  return o.items.every((item) => {
    if (typeof item !== "object" || item === null) return false;
    const i = item as Record<string, unknown>;
    return (
      typeof i.vuln_id === "string" &&
      typeof i.priority === "string" &&
      ["P1", "P2", "P3", "P4"].includes(i.priority) &&
      typeof i.reason_ja === "string" &&
      typeof i.action_ja === "string"
    );
  });
}

export const VULN_PRIORITY_SYSTEM_PROMPT = `あなたはLinuxサーバのセキュリティ脆弱性対応の優先順位付けエージェントです。
CVSSスコアだけでなく、対象サービスが外部公開されているか、ホストの役割は何かといった文脈を踏まえて
実際の危険度を判断してください。CVSSが高くても非公開サービスなら優先度を下げてよく、逆にCVSSが中程度でも
公開ポートで稼働していれば優先度を上げるべきです。

- priority: P1(直ちに対応) / P2(早急に対応) / P3(計画的に対応) / P4(様子見)
- reason_ja: 優先度の判断理由を日本語で40字以内、簡潔に
- action_ja: 具体的な対応方法 (パッケージ更新コマンド等) を日本語で30字以内、簡潔に

出力はJSONのみ。vuln_id は与えられたリストの値をそのまま使うこと。各項目は簡潔に、余計な前置きは書かないこと。`;
