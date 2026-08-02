-- マルチエージェント ログ監視・脆弱性診断アプリ DBスキーマ
-- node:sqlite (DatabaseSync) 用。起動時に db/index.ts から exec される。

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
-- busy_timeout の実体は db/index.ts の createConnection() で本スキーマ適用より前に
-- 明示実行している (複数プロセス同時起動時のDDL競合対策)。ここでの指定は保険。
PRAGMA busy_timeout = 5000;

-- 監視対象ホスト
CREATE TABLE IF NOT EXISTS hosts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  os_id TEXT,
  os_version TEXT,
  kernel TEXT,
  role TEXT,
  first_seen TEXT NOT NULL,
  last_seen TEXT NOT NULL
);

-- 受信生ログ（監査・再処理用）
CREATE TABLE IF NOT EXISTS raw_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  host_name TEXT NOT NULL,
  source TEXT NOT NULL, -- 'demo' | 'ingest' | 'upload'
  payload TEXT NOT NULL,
  received_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_raw_events_received_at ON raw_events (received_at);

-- テンプレート: フィンガープリント単位のトリアージ結果キャッシュ（★LLM呼び出し削減の要）
CREATE TABLE IF NOT EXISTS templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fingerprint TEXT NOT NULL UNIQUE,
  pattern TEXT NOT NULL,
  sample_message TEXT NOT NULL,
  occurrence_count INTEGER NOT NULL DEFAULT 0,
  first_seen TEXT NOT NULL,
  last_seen TEXT NOT NULL,
  -- トリアージ結果 (Triage エージェント出力)
  severity TEXT, -- 'info' | 'warning' | 'critical'
  category TEXT,
  component TEXT,
  summary_ja TEXT,
  suggested_action_ja TEXT,
  confidence REAL,
  triage_status TEXT NOT NULL DEFAULT 'pending', -- 'pending' | 'ok' | 'error'
  triaged_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_templates_triage_status ON templates (triage_status);

-- パース済み正規化イベント
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  raw_event_id INTEGER REFERENCES raw_events(id),
  host_name TEXT NOT NULL,
  ts TEXT NOT NULL,
  facility TEXT,
  syslog_severity TEXT,
  program TEXT,
  pid TEXT,
  message TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  template_id INTEGER REFERENCES templates(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_fingerprint ON events (fingerprint);
CREATE INDEX IF NOT EXISTS idx_events_host_ts ON events (host_name, ts);
CREATE INDEX IF NOT EXISTS idx_events_created_at ON events (created_at);

-- テンプレートの埋め込みベクトル (bge-m3, 1024次元)
CREATE TABLE IF NOT EXISTS embeddings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  template_id INTEGER NOT NULL UNIQUE REFERENCES templates(id),
  dim INTEGER NOT NULL,
  vector BLOB NOT NULL, -- Float32Array のバイト列
  created_at TEXT NOT NULL
);

-- 相関クラスタ
CREATE TABLE IF NOT EXISTS clusters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  label TEXT,
  centroid_template_id INTEGER REFERENCES templates(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cluster_members (
  cluster_id INTEGER NOT NULL REFERENCES clusters(id),
  template_id INTEGER NOT NULL REFERENCES templates(id),
  PRIMARY KEY (cluster_id, template_id)
);

-- インシデント (Correlator が起票、Analyst が根本原因を埋める)
CREATE TABLE IF NOT EXISTS incidents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cluster_id INTEGER REFERENCES clusters(id),
  host_name TEXT,
  title TEXT NOT NULL,
  severity TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open', -- 'open' | 'investigating' | 'resolved'
  event_count INTEGER NOT NULL DEFAULT 0,
  root_cause_ja TEXT,
  impact_ja TEXT,
  recommended_steps_ja TEXT, -- JSON配列文字列
  analysis_confidence REAL,
  opened_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  closed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_incidents_status ON incidents (status);

CREATE TABLE IF NOT EXISTS incident_events (
  incident_id INTEGER NOT NULL REFERENCES incidents(id),
  event_id INTEGER NOT NULL REFERENCES events(id),
  PRIMARY KEY (incident_id, event_id)
);

-- アラート（重複排除・抑制付き）
CREATE TABLE IF NOT EXISTS alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  incident_id INTEGER REFERENCES incidents(id),
  template_id INTEGER REFERENCES templates(id),
  host_name TEXT NOT NULL,
  dedup_key TEXT NOT NULL,
  severity TEXT NOT NULL,
  title TEXT NOT NULL,
  message_ja TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new', -- 'new' | 'acked' | 'closed'
  occurrence_count INTEGER NOT NULL DEFAULT 1,
  escalated INTEGER NOT NULL DEFAULT 0,
  channels_sent TEXT, -- JSON配列文字列 ('ui','webhook','mail')
  first_at TEXT NOT NULL,
  last_at TEXT NOT NULL,
  acked_at TEXT,
  closed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_alerts_dedup_key ON alerts (dedup_key);
CREATE INDEX IF NOT EXISTS idx_alerts_status ON alerts (status);
CREATE INDEX IF NOT EXISTS idx_alerts_last_at ON alerts (last_at);

-- インベントリ (脆弱性チェック用)
CREATE TABLE IF NOT EXISTS inventory_packages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  host_name TEXT NOT NULL,
  name TEXT NOT NULL,
  version TEXT NOT NULL,
  collected_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_inventory_packages_host ON inventory_packages (host_name);

CREATE TABLE IF NOT EXISTS inventory_listening (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  host_name TEXT NOT NULL,
  proto TEXT NOT NULL,
  port INTEGER NOT NULL,
  process TEXT,
  collected_at TEXT NOT NULL
);

-- 検出済み脆弱性
CREATE TABLE IF NOT EXISTS vulns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  host_name TEXT NOT NULL,
  package_name TEXT NOT NULL,
  installed_version TEXT NOT NULL,
  cve_id TEXT NOT NULL,
  fixed_version TEXT,
  cvss_score REAL,
  cvss_vector TEXT,
  priority TEXT, -- 'low' | 'medium' | 'high' | 'critical' (VulnReporterが文脈判断で決定)
  rationale_ja TEXT,
  action_ja TEXT,
  status TEXT NOT NULL DEFAULT 'open', -- 'open' | 'acked' | 'resolved'
  detected_at TEXT NOT NULL,
  UNIQUE (host_name, package_name, cve_id)
);
CREATE INDEX IF NOT EXISTS idx_vulns_host ON vulns (host_name);
CREATE INDEX IF NOT EXISTS idx_vulns_status ON vulns (status);

-- OSV.dev 詳細レスポンスキャッシュ
CREATE TABLE IF NOT EXISTS osv_cache (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL, -- JSON
  cached_at TEXT NOT NULL
);

-- 生成済みレポート
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL, -- 'daily_summary' | 'vulnerability'
  host_name TEXT,
  period_start TEXT,
  period_end TEXT,
  title TEXT NOT NULL,
  content_md TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- エージェント実行トレース（★UIでマルチエージェント性を可視化する中核データ）
CREATE TABLE IF NOT EXISTS agent_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  agent TEXT NOT NULL, -- 'parser' | 'normalizer' | 'triage' | 'correlator' | 'analyst' | 'vuln_scanner' | 'vuln_reporter' | 'reporter' | 'notifier' | 'supervisor'
  ref_type TEXT, -- 'template' | 'incident' | 'host' | 'batch'
  ref_id TEXT,
  status TEXT NOT NULL, -- 'ok' | 'error'
  input_summary TEXT,
  output_summary TEXT,
  latency_ms INTEGER,
  tokens_in INTEGER,
  tokens_out INTEGER,
  tokens_per_second REAL,
  slot_id INTEGER,
  error TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_runs_created_at ON agent_runs (created_at);
CREATE INDEX IF NOT EXISTS idx_agent_runs_agent ON agent_runs (agent);
