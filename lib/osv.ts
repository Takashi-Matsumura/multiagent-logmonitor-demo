// OSV.dev クライアント。APIキー不要、到達性確認済み。
// querybatch は CVE/GHSA の ID のみを返す (詳細なし)。詳細は個別に /v1/vulns/{id} で取得し、
// SQLite にキャッシュする (オフライン時のフォールバックにもなる)。
import { getDb, nowIso } from "./db";

const OSV_API_URL = process.env.OSV_API_URL ?? "https://api.osv.dev";
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6時間

export interface OsvVulnDetail {
  id: string;
  summary?: string;
  details?: string;
  severity?: { type: string; score: string }[];
  affected?: {
    package?: { name: string; ecosystem: string };
    ranges?: { type: string; events: { introduced?: string; fixed?: string }[] }[];
  }[];
  references?: { type: string; url: string }[];
}

/** OS の os-release 情報から OSV のエコシステム文字列を推定する。 */
export function toOsvEcosystem(osId: string, versionId: string | null): string | null {
  const id = osId.toLowerCase();
  if (id === "debian") return versionId ? `Debian:${versionId}` : "Debian";
  if (id === "ubuntu") return versionId ? `Ubuntu:${versionId}` : "Ubuntu";
  if (id === "alpine") return versionId ? `Alpine:v${versionId}` : "Alpine";
  if (id === "rhel" || id === "redhat") return "Red Hat";
  if (id === "rocky") return versionId ? `Rocky Linux:${versionId}` : "Rocky Linux";
  if (id === "almalinux") return versionId ? `AlmaLinux:${versionId}` : "AlmaLinux";
  return null;
}

interface QueryBatchResult {
  results: { vulns?: { id: string; modified: string }[] }[];
}

/** パッケージ (name, ecosystem, version) の配列から該当する脆弱性IDを一括取得する。 */
export async function queryBatch(
  packages: { name: string; ecosystem: string; version: string }[]
): Promise<Map<number, string[]>> {
  const idsByIndex = new Map<number, string[]>();
  const CHUNK = 100;

  for (let offset = 0; offset < packages.length; offset += CHUNK) {
    const chunk = packages.slice(offset, offset + CHUNK);
    const res = await fetch(`${OSV_API_URL}/v1/querybatch`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        queries: chunk.map((p) => ({ package: { name: p.name, ecosystem: p.ecosystem }, version: p.version })),
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`OSV /v1/querybatch HTTP ${res.status}`);
    const data = (await res.json()) as QueryBatchResult;
    data.results.forEach((r, i) => {
      const ids = (r.vulns ?? []).map((v) => v.id);
      if (ids.length > 0) idsByIndex.set(offset + i, ids);
    });
  }
  return idsByIndex;
}

function getCached(id: string): OsvVulnDetail | null {
  const row = getDb().prepare(`SELECT data, cached_at FROM osv_cache WHERE id = ?`).get(id) as unknown as
    | { data: string; cached_at: string }
    | undefined;
  if (!row) return null;
  if (Date.now() - new Date(row.cached_at).getTime() > CACHE_TTL_MS) return null;
  return JSON.parse(row.data) as OsvVulnDetail;
}

function setCached(id: string, detail: OsvVulnDetail): void {
  getDb()
    .prepare(
      `INSERT INTO osv_cache (id, data, cached_at) VALUES (?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET data = excluded.data, cached_at = excluded.cached_at`
    )
    .run(id, JSON.stringify(detail), nowIso());
}

/** 単一の脆弱性詳細を取得する。SQLiteキャッシュ (TTL 6時間) を優先し、オフライン時は期限切れでもキャッシュにフォールバックする。 */
export async function getVulnDetail(id: string): Promise<OsvVulnDetail | null> {
  const cached = getCached(id);
  if (cached) return cached;

  try {
    const res = await fetch(`${OSV_API_URL}/v1/vulns/${encodeURIComponent(id)}`, {
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`OSV /v1/vulns/${id} HTTP ${res.status}`);
    const detail = (await res.json()) as OsvVulnDetail;
    setCached(id, detail);
    return detail;
  } catch (e) {
    // オフライン等でAPIに到達できない場合、期限切れキャッシュがあればそれで代用する
    const stale = getDb().prepare(`SELECT data FROM osv_cache WHERE id = ?`).get(id) as unknown as { data: string } | undefined;
    if (stale) return JSON.parse(stale.data) as OsvVulnDetail;
    console.error(`[osv] ${id} の詳細取得に失敗:`, e);
    return null;
  }
}

/** 脆弱性詳細から、指定パッケージ・エコシステムに対応する修正済みバージョンを抽出する。 */
export function extractFixedVersion(detail: OsvVulnDetail, packageName: string, ecosystem: string): string | null {
  for (const affected of detail.affected ?? []) {
    if (affected.package?.name !== packageName) continue;
    if (affected.package.ecosystem !== ecosystem) continue;
    for (const range of affected.ranges ?? []) {
      const fixedEvent = range.events.find((e) => e.fixed);
      if (fixedEvent?.fixed) return fixedEvent.fixed;
    }
  }
  return null;
}

/** CVSS_V3 系のベクタ文字列を取り出す (severityが複数種類含まれうるため優先的に選ぶ)。 */
export function extractCvssVector(detail: OsvVulnDetail): string | null {
  const entry = detail.severity?.find((s) => s.type === "CVSS_V3") ?? detail.severity?.[0];
  return entry?.score ?? null;
}
