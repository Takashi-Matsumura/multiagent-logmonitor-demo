// 型付きクエリ関数。node:sqlite の DatabaseSync.prepare() を薄くラップする。
import { getDb, nowIso } from "./index";

// ---------- 型定義 ----------

export interface HostRow {
  id: number;
  name: string;
  os_id: string | null;
  os_version: string | null;
  kernel: string | null;
  role: string | null;
  first_seen: string;
  last_seen: string;
}

export interface TemplateRow {
  id: number;
  fingerprint: string;
  pattern: string;
  sample_message: string;
  occurrence_count: number;
  first_seen: string;
  last_seen: string;
  severity: string | null;
  category: string | null;
  component: string | null;
  summary_ja: string | null;
  suggested_action_ja: string | null;
  confidence: number | null;
  triage_status: "pending" | "ok" | "error";
  triaged_at: string | null;
}

export interface EventRow {
  id: number;
  raw_event_id: number | null;
  host_name: string;
  ts: string;
  facility: string | null;
  syslog_severity: string | null;
  program: string | null;
  pid: string | null;
  message: string;
  fingerprint: string;
  template_id: number | null;
  created_at: string;
}

export interface AlertRow {
  id: number;
  incident_id: number | null;
  template_id: number | null;
  host_name: string;
  dedup_key: string;
  severity: string;
  title: string;
  message_ja: string;
  status: "new" | "acked" | "closed";
  occurrence_count: number;
  escalated: number;
  channels_sent: string | null;
  first_at: string;
  last_at: string;
  acked_at: string | null;
  closed_at: string | null;
}

export interface ClusterRow {
  id: number;
  label: string | null;
  centroid_template_id: number | null;
  created_at: string;
  updated_at: string;
}

export interface IncidentRow {
  id: number;
  cluster_id: number | null;
  host_name: string | null;
  title: string;
  severity: string;
  status: "open" | "investigating" | "resolved";
  event_count: number;
  root_cause_ja: string | null;
  impact_ja: string | null;
  recommended_steps_ja: string | null;
  analysis_confidence: number | null;
  opened_at: string;
  updated_at: string;
  closed_at: string | null;
}

export interface AgentRunRow {
  id: number;
  agent: string;
  ref_type: string | null;
  ref_id: string | null;
  status: "ok" | "error";
  input_summary: string | null;
  output_summary: string | null;
  latency_ms: number | null;
  tokens_in: number | null;
  tokens_out: number | null;
  tokens_per_second: number | null;
  slot_id: number | null;
  error: string | null;
  created_at: string;
}

// ---------- hosts ----------

export function upsertHost(name: string, patch?: Partial<Pick<HostRow, "os_id" | "os_version" | "kernel" | "role">>): void {
  const db = getDb();
  const ts = nowIso();
  db.prepare(
    `INSERT INTO hosts (name, os_id, os_version, kernel, role, first_seen, last_seen)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(name) DO UPDATE SET
       os_id = COALESCE(excluded.os_id, hosts.os_id),
       os_version = COALESCE(excluded.os_version, hosts.os_version),
       kernel = COALESCE(excluded.kernel, hosts.kernel),
       role = COALESCE(excluded.role, hosts.role),
       last_seen = excluded.last_seen`
  ).run(name, patch?.os_id ?? null, patch?.os_version ?? null, patch?.kernel ?? null, patch?.role ?? null, ts, ts);
}

export function listHosts(): HostRow[] {
  return getDb().prepare(`SELECT * FROM hosts ORDER BY last_seen DESC`).all() as unknown as HostRow[];
}

export interface HostWithStats extends HostRow {
  event_count: number;
  open_alert_count: number;
}

export function listHostsWithStats(): HostWithStats[] {
  return getDb()
    .prepare(
      `SELECT hosts.*,
         (SELECT COUNT(*) FROM events WHERE events.host_name = hosts.name) as event_count,
         (SELECT COUNT(*) FROM alerts WHERE alerts.host_name = hosts.name AND alerts.status != 'closed') as open_alert_count
       FROM hosts ORDER BY last_seen DESC`
    )
    .all() as unknown as HostWithStats[];
}

export function findHostByName(name: string): HostRow | undefined {
  return getDb().prepare(`SELECT * FROM hosts WHERE name = ?`).get(name) as unknown as HostRow | undefined;
}

// ---------- raw_events ----------

export function insertRawEvent(hostName: string, source: string, payload: string): number {
  const db = getDb();
  const result = db
    .prepare(`INSERT INTO raw_events (host_name, source, payload, received_at) VALUES (?, ?, ?, ?)`)
    .run(hostName, source, payload, nowIso());
  return Number(result.lastInsertRowid);
}

// ---------- templates ----------

export function findTemplateByFingerprint(fingerprint: string): TemplateRow | undefined {
  return getDb()
    .prepare(`SELECT * FROM templates WHERE fingerprint = ?`)
    .get(fingerprint) as unknown as TemplateRow | undefined;
}

export function upsertTemplateOccurrence(fingerprint: string, pattern: string, sampleMessage: string): TemplateRow {
  const db = getDb();
  const ts = nowIso();
  const existing = findTemplateByFingerprint(fingerprint);
  if (existing) {
    db.prepare(
      `UPDATE templates SET occurrence_count = occurrence_count + 1, last_seen = ? WHERE id = ?`
    ).run(ts, existing.id);
    return { ...existing, occurrence_count: existing.occurrence_count + 1, last_seen: ts };
  }
  const result = db
    .prepare(
      `INSERT INTO templates (fingerprint, pattern, sample_message, occurrence_count, first_seen, last_seen, triage_status)
       VALUES (?, ?, ?, 1, ?, ?, 'pending')`
    )
    .run(fingerprint, pattern, sampleMessage, ts, ts);
  return findTemplateByFingerprint(fingerprint) ?? {
    id: Number(result.lastInsertRowid),
    fingerprint,
    pattern,
    sample_message: sampleMessage,
    occurrence_count: 1,
    first_seen: ts,
    last_seen: ts,
    severity: null,
    category: null,
    component: null,
    summary_ja: null,
    suggested_action_ja: null,
    confidence: null,
    triage_status: "pending",
    triaged_at: null,
  };
}

export function findTemplateById(id: number): TemplateRow | undefined {
  return getDb().prepare(`SELECT * FROM templates WHERE id = ?`).get(id) as unknown as TemplateRow | undefined;
}

export function listPendingTemplates(limit = 50): TemplateRow[] {
  return getDb()
    .prepare(`SELECT * FROM templates WHERE triage_status = 'pending' ORDER BY first_seen ASC LIMIT ?`)
    .all(limit) as unknown as TemplateRow[];
}

export function saveTriageResult(
  templateId: number,
  result: {
    severity: string;
    category: string;
    component: string;
    summary_ja: string;
    suggested_action_ja: string;
    confidence: number;
  } | null,
  status: "ok" | "error"
): void {
  const db = getDb();
  const ts = nowIso();
  if (status === "ok" && result) {
    db.prepare(
      `UPDATE templates SET severity=?, category=?, component=?, summary_ja=?, suggested_action_ja=?, confidence=?, triage_status='ok', triaged_at=? WHERE id=?`
    ).run(result.severity, result.category, result.component, result.summary_ja, result.suggested_action_ja, result.confidence, ts, templateId);
  } else {
    db.prepare(`UPDATE templates SET triage_status='error', triaged_at=? WHERE id=?`).run(ts, templateId);
  }
}

export function listRecentTemplates(limit = 100): TemplateRow[] {
  return getDb()
    .prepare(`SELECT * FROM templates ORDER BY last_seen DESC LIMIT ?`)
    .all(limit) as unknown as TemplateRow[];
}

// ---------- events ----------

export function insertEvent(e: {
  rawEventId: number | null;
  hostName: string;
  ts: string;
  facility: string | null;
  syslogSeverity: string | null;
  program: string | null;
  pid: string | null;
  message: string;
  fingerprint: string;
  templateId: number;
}): number {
  const db = getDb();
  const result = db
    .prepare(
      `INSERT INTO events (raw_event_id, host_name, ts, facility, syslog_severity, program, pid, message, fingerprint, template_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(e.rawEventId, e.hostName, e.ts, e.facility, e.syslogSeverity, e.program, e.pid, e.message, e.fingerprint, e.templateId, nowIso());
  return Number(result.lastInsertRowid);
}

export function listRecentEvents(limit = 100): (EventRow & { severity: string | null; category: string | null; summary_ja: string | null })[] {
  return getDb()
    .prepare(
      `SELECT events.*, templates.severity as severity, templates.category as category, templates.summary_ja as summary_ja
       FROM events
       JOIN templates ON templates.id = events.template_id
       ORDER BY events.id DESC LIMIT ?`
    )
    .all(limit) as unknown as (EventRow & { severity: string | null; category: string | null; summary_ja: string | null })[];
}

export function countEventsSince(isoTs: string): number {
  const row = getDb()
    .prepare(`SELECT COUNT(*) as c FROM events WHERE created_at >= ?`)
    .get(isoTs) as unknown as { c: number };
  return row.c;
}

/** 直近 durationMs 以内のイベント数。Reactコンポーネント本体で Date.now() を直接呼ばないための薄いラッパー。 */
export function countEventsInLast(durationMs: number): number {
  return countEventsSince(new Date(Date.now() - durationMs).toISOString());
}

export function countOpenAlerts(): number {
  const row = getDb().prepare(`SELECT COUNT(*) as c FROM alerts WHERE status != 'closed'`).get() as unknown as { c: number };
  return row.c;
}

export function countTemplates(): number {
  const row = getDb().prepare(`SELECT COUNT(*) as c FROM templates`).get() as unknown as { c: number };
  return row.c;
}

// ---------- embeddings ----------

export function upsertEmbedding(templateId: number, dim: number, vector: Uint8Array): void {
  getDb()
    .prepare(
      `INSERT INTO embeddings (template_id, dim, vector, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(template_id) DO UPDATE SET dim = excluded.dim, vector = excluded.vector, created_at = excluded.created_at`
    )
    .run(templateId, dim, vector, nowIso());
}

export function hasEmbedding(templateId: number): boolean {
  return getDb().prepare(`SELECT 1 FROM embeddings WHERE template_id = ?`).get(templateId) !== undefined;
}

export function listOtherEmbeddings(excludeTemplateId: number): { template_id: number; vector: Uint8Array }[] {
  return getDb()
    .prepare(`SELECT template_id, vector FROM embeddings WHERE template_id != ?`)
    .all(excludeTemplateId) as unknown as { template_id: number; vector: Uint8Array }[];
}

// ---------- clusters ----------

export function findClusterIdByTemplate(templateId: number): number | undefined {
  const row = getDb().prepare(`SELECT cluster_id FROM cluster_members WHERE template_id = ?`).get(templateId) as unknown as
    | { cluster_id: number }
    | undefined;
  return row?.cluster_id;
}

export function createCluster(centroidTemplateId: number): number {
  const ts = nowIso();
  const result = getDb()
    .prepare(`INSERT INTO clusters (label, centroid_template_id, created_at, updated_at) VALUES (NULL, ?, ?, ?)`)
    .run(centroidTemplateId, ts, ts);
  return Number(result.lastInsertRowid);
}

export function touchCluster(clusterId: number): void {
  getDb().prepare(`UPDATE clusters SET updated_at = ? WHERE id = ?`).run(nowIso(), clusterId);
}

export function addClusterMember(clusterId: number, templateId: number): void {
  getDb().prepare(`INSERT OR IGNORE INTO cluster_members (cluster_id, template_id) VALUES (?, ?)`).run(clusterId, templateId);
}

export function listClusterTemplates(clusterId: number): TemplateRow[] {
  return getDb()
    .prepare(
      `SELECT templates.* FROM templates JOIN cluster_members ON cluster_members.template_id = templates.id WHERE cluster_members.cluster_id = ?`
    )
    .all(clusterId) as unknown as TemplateRow[];
}

// ---------- incidents ----------

export function countRecentEventsInCluster(clusterId: number, hostName: string, sinceIso: string): number {
  const row = getDb()
    .prepare(
      `SELECT COUNT(*) as c FROM events
       JOIN cluster_members ON cluster_members.template_id = events.template_id
       WHERE cluster_members.cluster_id = ? AND events.host_name = ? AND events.created_at >= ?`
    )
    .get(clusterId, hostName, sinceIso) as unknown as { c: number };
  return row.c;
}

export function findOpenIncidentByCluster(clusterId: number, hostName: string): IncidentRow | undefined {
  return getDb()
    .prepare(`SELECT * FROM incidents WHERE cluster_id = ? AND host_name = ? AND status != 'resolved' ORDER BY id DESC LIMIT 1`)
    .get(clusterId, hostName) as unknown as IncidentRow | undefined;
}

export function createIncident(i: { clusterId: number; hostName: string; title: string; severity: string; eventCount: number }): IncidentRow {
  const ts = nowIso();
  const result = getDb()
    .prepare(
      `INSERT INTO incidents (cluster_id, host_name, title, severity, status, event_count, opened_at, updated_at)
       VALUES (?, ?, ?, ?, 'open', ?, ?, ?)`
    )
    .run(i.clusterId, i.hostName, i.title, i.severity, i.eventCount, ts, ts);
  return getDb().prepare(`SELECT * FROM incidents WHERE id = ?`).get(Number(result.lastInsertRowid)) as unknown as IncidentRow;
}

export function bumpIncidentEventCount(incidentId: number, eventCount: number, severity?: string): void {
  const ts = nowIso();
  if (severity) {
    getDb().prepare(`UPDATE incidents SET event_count = ?, severity = ?, updated_at = ? WHERE id = ?`).run(eventCount, severity, ts, incidentId);
  } else {
    getDb().prepare(`UPDATE incidents SET event_count = ?, updated_at = ? WHERE id = ?`).run(eventCount, ts, incidentId);
  }
}

export function saveIncidentAnalysis(
  incidentId: number,
  result: { root_cause_ja: string; impact_ja: string; recommended_steps_ja: string[]; confidence: number } | null
): void {
  const ts = nowIso();
  if (result) {
    getDb()
      .prepare(
        `UPDATE incidents SET root_cause_ja=?, impact_ja=?, recommended_steps_ja=?, analysis_confidence=?, status='investigating', updated_at=? WHERE id=?`
      )
      .run(result.root_cause_ja, result.impact_ja, JSON.stringify(result.recommended_steps_ja), result.confidence, ts, incidentId);
  } else {
    getDb().prepare(`UPDATE incidents SET updated_at=? WHERE id=?`).run(ts, incidentId);
  }
}

export function setIncidentStatus(incidentId: number, status: "open" | "investigating" | "resolved"): void {
  const db = getDb();
  const ts = nowIso();
  if (status === "resolved") {
    db.prepare(`UPDATE incidents SET status = 'resolved', closed_at = ?, updated_at = ? WHERE id = ?`).run(ts, ts, incidentId);
  } else {
    db.prepare(`UPDATE incidents SET status = ?, updated_at = ? WHERE id = ?`).run(status, ts, incidentId);
  }
}

export function listIncidents(limit = 100): IncidentRow[] {
  return getDb().prepare(`SELECT * FROM incidents ORDER BY updated_at DESC LIMIT ?`).all(limit) as unknown as IncidentRow[];
}

export function findIncidentById(id: number): IncidentRow | undefined {
  return getDb().prepare(`SELECT * FROM incidents WHERE id = ?`).get(id) as unknown as IncidentRow | undefined;
}

export function listRecentEventsForClusterHost(clusterId: number, hostName: string, limit = 30): EventRow[] {
  return getDb()
    .prepare(
      `SELECT events.* FROM events JOIN cluster_members ON cluster_members.template_id = events.template_id
       WHERE cluster_members.cluster_id = ? AND events.host_name = ? ORDER BY events.id DESC LIMIT ?`
    )
    .all(clusterId, hostName, limit) as unknown as EventRow[];
}

export function listAgentRunsForIncident(incidentId: number, templateIds: number[]): AgentRunRow[] {
  const db = getDb();
  if (templateIds.length === 0) {
    return db
      .prepare(`SELECT * FROM agent_runs WHERE ref_type = 'incident' AND ref_id = ? ORDER BY id ASC`)
      .all(String(incidentId)) as unknown as AgentRunRow[];
  }
  const placeholders = templateIds.map(() => "?").join(",");
  return db
    .prepare(
      `SELECT * FROM agent_runs
       WHERE (ref_type = 'incident' AND ref_id = ?) OR (ref_type = 'template' AND ref_id IN (${placeholders}))
       ORDER BY id ASC`
    )
    .all(String(incidentId), ...templateIds.map(String)) as unknown as AgentRunRow[];
}

// ---------- alerts ----------

export function findActiveAlertByDedupKey(dedupKey: string): AlertRow | undefined {
  return getDb()
    .prepare(`SELECT * FROM alerts WHERE dedup_key = ? AND status != 'closed' ORDER BY id DESC LIMIT 1`)
    .get(dedupKey) as unknown as AlertRow | undefined;
}

export function createAlert(a: {
  incidentId: number | null;
  templateId: number | null;
  hostName: string;
  dedupKey: string;
  severity: string;
  title: string;
  messageJa: string;
}): AlertRow {
  const db = getDb();
  const ts = nowIso();
  const result = db
    .prepare(
      `INSERT INTO alerts (incident_id, template_id, host_name, dedup_key, severity, title, message_ja, status, occurrence_count, escalated, first_at, last_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'new', 1, 0, ?, ?)`
    )
    .run(a.incidentId, a.templateId, a.hostName, a.dedupKey, a.severity, a.title, a.messageJa, ts, ts);
  return getDb().prepare(`SELECT * FROM alerts WHERE id = ?`).get(Number(result.lastInsertRowid)) as unknown as AlertRow;
}

export function bumpAlertOccurrence(alertId: number, escalateTo?: string): void {
  const db = getDb();
  const ts = nowIso();
  if (escalateTo) {
    db.prepare(
      `UPDATE alerts SET occurrence_count = occurrence_count + 1, last_at = ?, severity = ?, escalated = 1 WHERE id = ?`
    ).run(ts, escalateTo, alertId);
  } else {
    db.prepare(`UPDATE alerts SET occurrence_count = occurrence_count + 1, last_at = ? WHERE id = ?`).run(ts, alertId);
  }
}

export function markAlertChannelsSent(alertId: number, channels: string[]): void {
  getDb().prepare(`UPDATE alerts SET channels_sent = ? WHERE id = ?`).run(JSON.stringify(channels), alertId);
}

export function setAlertStatus(alertId: number, status: "acked" | "closed"): void {
  const db = getDb();
  const ts = nowIso();
  if (status === "acked") {
    db.prepare(`UPDATE alerts SET status = 'acked', acked_at = ? WHERE id = ?`).run(ts, alertId);
  } else {
    db.prepare(`UPDATE alerts SET status = 'closed', closed_at = ? WHERE id = ?`).run(ts, alertId);
  }
}

export function listAlerts(limit = 200): AlertRow[] {
  return getDb().prepare(`SELECT * FROM alerts ORDER BY last_at DESC LIMIT ?`).all(limit) as unknown as AlertRow[];
}

export function listAlertsAfter(id: number, limit = 200): AlertRow[] {
  return getDb()
    .prepare(`SELECT * FROM alerts WHERE id > ? ORDER BY id ASC LIMIT ?`)
    .all(id, limit) as unknown as AlertRow[];
}

// ---------- inventory ----------

export interface InventoryPackageRow {
  id: number;
  host_name: string;
  name: string;
  version: string;
  collected_at: string;
}

export function replaceInventoryPackages(hostName: string, packages: { name: string; version: string }[]): void {
  const db = getDb();
  const ts = nowIso();
  db.prepare(`DELETE FROM inventory_packages WHERE host_name = ?`).run(hostName);
  const insert = db.prepare(`INSERT INTO inventory_packages (host_name, name, version, collected_at) VALUES (?, ?, ?, ?)`);
  for (const p of packages) insert.run(hostName, p.name, p.version, ts);
}

export function listInventoryPackages(hostName: string): InventoryPackageRow[] {
  return getDb().prepare(`SELECT * FROM inventory_packages WHERE host_name = ?`).all(hostName) as unknown as InventoryPackageRow[];
}

export function listInventoryHostNames(): string[] {
  return (getDb().prepare(`SELECT DISTINCT host_name FROM inventory_packages`).all() as unknown as { host_name: string }[]).map(
    (r) => r.host_name
  );
}

export function replaceInventoryListening(hostName: string, ports: { proto: string; port: number; process: string | null }[]): void {
  const db = getDb();
  const ts = nowIso();
  db.prepare(`DELETE FROM inventory_listening WHERE host_name = ?`).run(hostName);
  const insert = db.prepare(`INSERT INTO inventory_listening (host_name, proto, port, process, collected_at) VALUES (?, ?, ?, ?, ?)`);
  for (const p of ports) insert.run(hostName, p.proto, p.port, p.process, ts);
}

export function listInventoryListening(hostName: string): { proto: string; port: number; process: string | null }[] {
  return getDb()
    .prepare(`SELECT proto, port, process FROM inventory_listening WHERE host_name = ?`)
    .all(hostName) as unknown as { proto: string; port: number; process: string | null }[];
}

// ---------- vulns ----------

export interface VulnRow {
  id: number;
  host_name: string;
  package_name: string;
  installed_version: string;
  cve_id: string;
  fixed_version: string | null;
  cvss_score: number | null;
  cvss_vector: string | null;
  priority: string | null;
  rationale_ja: string | null;
  action_ja: string | null;
  status: "open" | "acked" | "resolved";
  detected_at: string;
}

export function upsertVuln(v: {
  hostName: string;
  packageName: string;
  installedVersion: string;
  cveId: string;
  fixedVersion: string | null;
  cvssScore: number | null;
  cvssVector: string | null;
}): number {
  const db = getDb();
  const ts = nowIso();
  const result = db
    .prepare(
      `INSERT INTO vulns (host_name, package_name, installed_version, cve_id, fixed_version, cvss_score, cvss_vector, status, detected_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?)
       ON CONFLICT(host_name, package_name, cve_id) DO UPDATE SET
         installed_version = excluded.installed_version,
         fixed_version = excluded.fixed_version,
         cvss_score = excluded.cvss_score,
         cvss_vector = excluded.cvss_vector`
    )
    .run(v.hostName, v.packageName, v.installedVersion, v.cveId, v.fixedVersion, v.cvssScore, v.cvssVector, ts);
  if (Number(result.lastInsertRowid) > 0) return Number(result.lastInsertRowid);
  const row = db
    .prepare(`SELECT id FROM vulns WHERE host_name = ? AND package_name = ? AND cve_id = ?`)
    .get(v.hostName, v.packageName, v.cveId) as unknown as { id: number };
  return row.id;
}

export function savePriority(vulnId: number, priority: string, rationaleJa: string, actionJa: string): void {
  getDb().prepare(`UPDATE vulns SET priority=?, rationale_ja=?, action_ja=? WHERE id=?`).run(priority, rationaleJa, actionJa, vulnId);
}

export function listVulnsByHost(hostName: string): VulnRow[] {
  return getDb()
    .prepare(`SELECT * FROM vulns WHERE host_name = ? AND status != 'resolved' ORDER BY cvss_score DESC`)
    .all(hostName) as unknown as VulnRow[];
}

export function listAllOpenVulns(): VulnRow[] {
  return getDb().prepare(`SELECT * FROM vulns WHERE status = 'open' ORDER BY cvss_score DESC`).all() as unknown as VulnRow[];
}

export function listUnprioritizedVulns(limit = 15): VulnRow[] {
  return getDb()
    .prepare(`SELECT * FROM vulns WHERE status='open' AND priority IS NULL ORDER BY cvss_score DESC LIMIT ?`)
    .all(limit) as unknown as VulnRow[];
}

export function countOpenVulnsByHost(): { host_name: string; c: number }[] {
  return getDb().prepare(`SELECT host_name, COUNT(*) as c FROM vulns WHERE status='open' GROUP BY host_name`).all() as unknown as {
    host_name: string;
    c: number;
  }[];
}

export function setVulnStatus(vulnId: number, status: "acked" | "resolved"): void {
  getDb().prepare(`UPDATE vulns SET status = ? WHERE id = ?`).run(status, vulnId);
}

// ---------- reports ----------

export interface ReportRow {
  id: number;
  kind: string;
  host_name: string | null;
  period_start: string | null;
  period_end: string | null;
  title: string;
  content_md: string;
  created_at: string;
}

export function saveReport(r: { kind: string; hostName?: string; periodStart?: string; periodEnd?: string; title: string; contentMd: string }): number {
  const db = getDb();
  const ts = nowIso();
  const result = db
    .prepare(
      `INSERT INTO reports (kind, host_name, period_start, period_end, title, content_md, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(r.kind, r.hostName ?? null, r.periodStart ?? null, r.periodEnd ?? null, r.title, r.contentMd, ts);
  return Number(result.lastInsertRowid);
}

export function listReports(limit = 30): ReportRow[] {
  return getDb().prepare(`SELECT * FROM reports ORDER BY id DESC LIMIT ?`).all(limit) as unknown as ReportRow[];
}

export function findReportById(id: number): ReportRow | undefined {
  return getDb().prepare(`SELECT * FROM reports WHERE id = ?`).get(id) as unknown as ReportRow | undefined;
}

// ---------- agent_runs ----------

export function recordAgentRun(r: {
  agent: string;
  refType?: string;
  refId?: string | number;
  status: "ok" | "error";
  inputSummary?: string;
  outputSummary?: string;
  latencyMs?: number;
  tokensIn?: number;
  tokensOut?: number;
  tokensPerSecond?: number;
  slotId?: number;
  error?: string;
}): number {
  const db = getDb();
  const result = db
    .prepare(
      `INSERT INTO agent_runs (agent, ref_type, ref_id, status, input_summary, output_summary, latency_ms, tokens_in, tokens_out, tokens_per_second, slot_id, error, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      r.agent,
      r.refType ?? null,
      r.refId !== undefined ? String(r.refId) : null,
      r.status,
      r.inputSummary ?? null,
      r.outputSummary ?? null,
      r.latencyMs ?? null,
      r.tokensIn ?? null,
      r.tokensOut ?? null,
      r.tokensPerSecond ?? null,
      r.slotId ?? null,
      r.error ?? null,
      nowIso()
    );
  return Number(result.lastInsertRowid);
}

export function listRecentAgentRuns(limit = 100): AgentRunRow[] {
  return getDb().prepare(`SELECT * FROM agent_runs ORDER BY id DESC LIMIT ?`).all(limit) as unknown as AgentRunRow[];
}

export function listAgentRunsAfter(id: number, limit = 200): AgentRunRow[] {
  return getDb()
    .prepare(`SELECT * FROM agent_runs WHERE id > ? ORDER BY id ASC LIMIT ?`)
    .all(id, limit) as unknown as AgentRunRow[];
}

export function agentRunStats(sinceIso: string): { agent: string; count: number; avg_latency_ms: number; error_count: number }[] {
  return getDb()
    .prepare(
      `SELECT agent, COUNT(*) as count, AVG(latency_ms) as avg_latency_ms, SUM(CASE WHEN status='error' THEN 1 ELSE 0 END) as error_count
       FROM agent_runs WHERE created_at >= ? GROUP BY agent`
    )
    .all(sinceIso) as unknown as { agent: string; count: number; avg_latency_ms: number; error_count: number }[];
}

/** 直近 durationMs 以内のエージェント別統計。Reactコンポーネント本体で Date.now() を直接呼ばないための薄いラッパー。 */
export function agentRunStatsInLast(durationMs: number): ReturnType<typeof agentRunStats> {
  return agentRunStats(new Date(Date.now() - durationMs).toISOString());
}
