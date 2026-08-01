// [決定的 + 外部API] VulnScanner エージェント
// ホストのインベントリ (パッケージ一覧) を OSV.dev に照会し、CVSS v3.1 基本値を計算して
// vulns テーブルに保存する。LLM は使わない (優先順位付けは VulnReporter が別途行う)。
import { extractCvssVector, extractFixedVersion, getVulnDetail, queryBatch, toOsvEcosystem } from "../osv";
import { parseCvss31 } from "../cvss";
import { findHostByName, listInventoryPackages, recordAgentRun, upsertVuln } from "../db/queries";

export async function scanHostVulnerabilities(hostName: string): Promise<{ scanned: number; found: number }> {
  const t0 = performance.now();
  const host = findHostByName(hostName);
  if (!host?.os_id) {
    recordAgentRun({ agent: "vuln_scanner", refType: "host", refId: hostName, status: "error", error: "OS情報が未登録のホストです" });
    return { scanned: 0, found: 0 };
  }

  const ecosystem = toOsvEcosystem(host.os_id, host.os_version);
  if (!ecosystem) {
    recordAgentRun({ agent: "vuln_scanner", refType: "host", refId: hostName, status: "error", error: `未対応のOSエコシステム: ${host.os_id}` });
    return { scanned: 0, found: 0 };
  }

  const packages = listInventoryPackages(hostName);
  if (packages.length === 0) {
    recordAgentRun({ agent: "vuln_scanner", refType: "host", refId: hostName, status: "error", error: "インベントリが未登録です" });
    return { scanned: 0, found: 0 };
  }

  try {
    const idsByIndex = await queryBatch(packages.map((p) => ({ name: p.name, ecosystem, version: p.version })));

    let found = 0;
    for (const [index, ids] of idsByIndex) {
      const pkg = packages[index];
      for (const id of ids) {
        const detail = await getVulnDetail(id);
        if (!detail) continue;
        const cvssVector = extractCvssVector(detail);
        const cvss = cvssVector ? parseCvss31(cvssVector) : null;
        const fixedVersion = extractFixedVersion(detail, pkg.name, ecosystem);
        upsertVuln({
          hostName,
          packageName: pkg.name,
          installedVersion: pkg.version,
          cveId: id,
          fixedVersion,
          cvssScore: cvss?.baseScore ?? null,
          cvssVector,
        });
        found++;
      }
    }

    recordAgentRun({
      agent: "vuln_scanner",
      refType: "host",
      refId: hostName,
      status: "ok",
      inputSummary: `${packages.length}パッケージ (${ecosystem})`,
      outputSummary: `${found}件の脆弱性を検出`,
      latencyMs: Math.round(performance.now() - t0),
    });
    return { scanned: packages.length, found };
  } catch (e) {
    recordAgentRun({
      agent: "vuln_scanner",
      refType: "host",
      refId: hostName,
      status: "error",
      error: e instanceof Error ? e.message : String(e),
    });
    return { scanned: packages.length, found: 0 };
  }
}
