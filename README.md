# ログ監視AI — マルチエージェント型ログ監視・脆弱性診断

ローカルLLM (llama.cpp + gemma-3-4b-it) を推論基盤とした、お客様サーバ保守運用の一次切り分け支援Webアプリです。役割ごとに分離した10種のエージェントが、ログ監視から脆弱性診断までを分担します。

## 前提: ローカルLLMサーバ

以下2つの llama.cpp サーバが事前に起動している必要があります (APIキー不要)。

| 用途 | 既定URL | モデル |
|---|---|---|
| 推論 (トリアージ・根本原因分析・レポート等) | `http://127.0.0.1:8081` | gemma-3-4b-it (4スロット並列を想定) |
| 埋め込み (クラスタリング) | `http://127.0.0.1:8082` | bge-m3 (1024次元) |

疎通確認:

```bash
npm run check-llm
```

## セットアップ

```bash
npm install
cp .env.example .env.local   # 値は既定のままで動作します
npm run dev
```

[http://localhost:3000](http://localhost:3000) を開くとダッシュボードが表示されます。

### すぐに動作を確認する

1. ダッシュボードの「▶ デモ生成 開始」で合成ログ (web01/db01/app01) の生成を開始
2. シナリオボタン (例: 「sshdブルートフォース攻撃」) をクリックして手動注入も可能
3. `/agents` でエージェントの実行トレース・LLMキューの状態をリアルタイムに確認
4. `/incidents` で相関分析されたインシデントと根本原因分析 (Analyst) の結果を確認
5. `/vulnerabilities` の「デモインベントリ投入 + スキャン」で脆弱性診断パイプライン (OSV.dev照会 + CVSS計算 + 優先度判定) を実演

## アーキテクチャ

決定的処理 (パース・正規化・重複排除) で徹底的に絞り込み、LLM は未知パターンの代表サンプルにのみ適用する「漏斗」設計です (実測: gemma-3-4bの処理能力は並列4スロットで約1.5件/秒)。

```
生ログ → [Parser] → [Normalizer] → 既知テンプレート? --No--> [Triage(LLM)]
                                         │Yes                      │
                                         └──────────┬───────────────┘
                                                     ▼
                                          [Correlator: 埋め込み+クラスタリング]
                                                     │ バースト検知
                                                     ▼
                                          [Analyst(LLM): 根本原因分析]
                                                     │
                                          [Notifier: 重複排除・抑制・エスカレーション]
                                                     ▼
                                        UI / Webhook / メール
```

脆弱性診断は別系統: `POST /api/inventory` (インベントリ受信) → `[VulnScanner]` (OSV.dev照会 + CVSS v3.1計算) → `[VulnReporter(LLM)]` (公開ポート・ホスト役割を踏まえた優先度判定) → `/vulnerabilities`。

### エージェント一覧

| エージェント | 種別 | 役割 |
|---|---|---|
| Parser | 決定的 | syslog RFC3164/5424・nginx形式の解析 |
| Normalizer | 決定的 | 可変部マスク → フィンガープリント生成 |
| Triage | **LLM** | 未知テンプレートの重大度・分類・日本語要約 |
| Correlator | 埋め込み+決定的 | bge-m3クラスタリング・時間窓バースト検知 |
| Analyst | **LLM** | インシデントの根本原因・影響範囲・対応手順 |
| VulnScanner | 決定的+外部API | OSV.dev照会・CVSS v3.1計算 |
| VulnReporter | **LLM** | 脆弱性の優先順位付け (P1〜P4) |
| Reporter | **LLM** | 日次運用サマリレポート生成 |
| Notifier | 決定的 | 重複排除・抑制ウィンドウ・エスカレーション・通知発報 |
| Supervisor | 決定的 | パイプライン全体のオーケストレーション |

### エージェントの連携 (シーケンス図)

10エージェントはA2Aのような相互通信プロトコルを使っていません。実体は同一Node.jsプロセス内のTypeScript関数で、状態はすべてSQLiteを介して共有します。「Supervisor」がオーケストレーションを担うのは**ログ取り込み経路のみ**で、脆弱性診断・日次レポートは各Route Handler (`/api/inventory`, `/api/reports`) が直接エージェント関数を呼び出します (Supervisorは経由しません)。3つの起動シナリオを1枚のシーケンス図にまとめました。

```mermaid
sequenceDiagram
    autonumber
    participant Ingest as ログ取込元<br/>(デモ/rsyslog/アップロード)
    participant Sup as Supervisor<br/>(ingestLine)
    participant Prs as Parser
    participant Nor as Normalizer
    participant DB as SQLite
    participant Cor as Correlator
    participant Emb as bge-m3<br/>(:8082 埋め込み)
    participant Tri as Triage
    participant LLM as gemma-3-4b<br/>(:8081 /completion)
    participant Not as Notifier
    participant Chan as UI/Webhook/メール
    participant Ana as Analyst
    participant InvSrc as collect-inventory.sh<br/>(cron)
    participant InvApi as /api/inventory
    participant VS as VulnScanner
    participant OSV as OSV.dev
    participant VR as VulnReporter
    participant Operator as 運用担当者/worker
    participant RepApi as /api/reports
    participant Rep as Reporter

    rect rgb(232, 240, 253)
    Note over Ingest,Ana: シナリオ1: ログ取り込み → トリアージ → 通知 → インシデント分析
    Ingest->>Sup: ingestLine(host, rawLine)
    Sup->>Prs: parseLogLine()
    Prs-->>Sup: 構造化イベント
    Sup->>DB: raw_events 記録 / agent_runs 記録
    Sup->>Nor: normalizeEvent()
    Nor-->>Sup: pattern + fingerprint
    Sup->>DB: templates upsert / events 記録

    opt テンプレートの埋め込みが未登録
        Sup->>Cor: embedAndClusterTemplate() (fire-and-forget)
        Cor->>Emb: POST /v1/embeddings
        Emb-->>Cor: ベクトル
        Cor->>DB: embeddings / clusters 更新
    end

    alt 未知テンプレート (初回 or 前回エラー)
        Sup->>Tri: triageTemplate() (fire-and-forget)
        Tri->>LLM: POST /completion (json_schema)
        LLM-->>Tri: severity / category / summary_ja
        Tri->>DB: templates 更新
    else 既知テンプレート
        Note over Sup: キャッシュ済みのためLLM呼び出しなし
    end

    Sup->>Not: notifyIfNeeded()
    Not->>DB: 重複排除キー・抑制ウィンドウ判定
    alt 新規 or 抑制ウィンドウ超過 or バーストエスカレーション
        Not->>Chan: アラート発報 (severity別に UI/Webhook/メール)
    else 抑制ウィンドウ内
        Not->>DB: occurrence_count のみ加算 (再送しない)
    end

    Sup->>Cor: evaluateBurst()
    Cor->>DB: 直近5分のクラスタ内件数を集計
    opt バースト検知 (5分間に5件以上)
        Cor->>DB: incidents 起票/更新
        Cor->>Ana: analyzeIncident(incidentId) (fire-and-forget)
        Ana->>DB: 関連テンプレート・イベントを取得
        Ana->>LLM: POST /completion (json_schema)
        LLM-->>Ana: root_cause_ja / impact_ja / recommended_steps_ja
        Ana->>DB: incidents 更新
    end
    end

    rect rgb(253, 240, 232)
    Note over InvSrc,VR: シナリオ2: 脆弱性診断 (Supervisorを経由しない)
    InvSrc->>InvApi: POST /api/inventory
    InvApi->>DB: hosts / inventory_packages / inventory_listening 保存
    InvApi->>VS: scanHostVulnerabilities(host)
    VS->>OSV: POST /v1/querybatch
    OSV-->>VS: CVE ID一覧
    VS->>OSV: GET /v1/vulns/{id} (未キャッシュ分のみ)
    OSV-->>VS: 脆弱性詳細
    VS->>VS: CVSS v3.1 基本値を計算 (純粋関数)
    VS->>DB: vulns 保存
    InvApi->>VR: prioritizeVulnerabilities()
    VR->>DB: 未判定の脆弱性を最大10件取得
    VR->>LLM: POST /completion (動的json_schema, バッチ1回)
    LLM-->>VR: P1〜P4 優先度 + 理由 + 対応方法
    VR->>DB: vulns 更新
    end

    rect rgb(240, 253, 240)
    Note over Operator,Rep: シナリオ3: 日次レポート生成 (Supervisorを経由しない)
    Operator->>RepApi: POST /api/reports (または worker の定期実行)
    RepApi->>Rep: generateDailyReport()
    Rep->>DB: 直近24時間のincidents / 未対応vulnsを取得
    Rep->>LLM: POST /completion (schemaなし・自由文)
    LLM-->>Rep: Markdown形式の日次サマリ
    Rep->>DB: reports 保存
    end
```

## ログ取り込み

3経路に対応しています。

- **合成ログジェネレータ**: ダッシュボードから制御 (ネットワーク不要、即デモ可能)
- **`POST /api/ingest`**: rsyslog omhttp / fluent-bit / vector.dev からのpush受信 (単一JSON・JSON配列・NDJSON・プレーンテキストに対応)。`Authorization: Bearer $INGEST_TOKEN` が必要
- **ログファイルアップロード**: `/triage` 画面からドラッグ&ドロップ

## 脆弱性診断

実サーバに `scripts/collect-inventory.sh` を cron で仕込むと、`dpkg`/`rpm`/`apk` のパッケージ一覧と待受ポートを収集し `POST /api/inventory` へ送信します。

```bash
INGEST_URL=https://your-logmonitor-host INGEST_TOKEN=xxxx ./scripts/collect-inventory.sh
```

## 本番/24時間365日運用

Web (Next.js) とは別プロセスでバックグラウンドジョブ (定期的な脆弱性再スキャン・日次レポート生成) を実行できます。

```bash
npm run worker
```

`worker/index.ts` は [tsx](https://github.com/privatenumber/tsx) 経由で実行します (Node のネイティブTS実行は拡張子なし相対import・ディレクトリの`index.ts`自動解決に対応していないため)。Web側と同じ `DB_PATH` の SQLite ファイルを共有します。

### アクセス制御

`.env.local` で `DASHBOARD_PASSWORD` を設定すると、運用ダッシュボード (UI) 全体が共有パスワードで保護されます (`proxy.ts`)。未設定時は開発/デモ向けに認証ゲートが無効になります。`/api/ingest` と `/api/inventory` はこのゲートの対象外で、個別に `INGEST_TOKEN` による Bearer 認証を持ちます。

## 環境変数

`.env.example` を参照してください。

## 技術スタック

Next.js 16 (App Router) / React 19 / TypeScript / Tailwind CSS v4 / `node:sqlite` (追加依存なし) / llama.cpp (gemma-3-4b-it, bge-m3) / OSV.dev API

UIのアイコンは絵文字を使わず、`components/icons.tsx` の自作インラインSVG (ライブラリ追加なし、`currentColor`でライト/ダーク両テーマに自動追従) で統一しています。

Next.js 16 はテンプレートと破壊的変更が多いバージョンです。変更点は `AGENTS.md` と `node_modules/next/dist/docs/` を参照してください (例: `middleware.ts` → `proxy.ts`、`params`/`searchParams`の非同期化など)。
