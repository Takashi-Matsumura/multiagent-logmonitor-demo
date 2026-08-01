// デモ用インベントリ投入。実サーバなしで脆弱性診断パイプライン全体 (VulnScanner->OSV->CVSS->VulnReporter)
// を実演するため、実在の CVE を持つことを確認済みの Debian 12 パッケージ構成を使う
// (openssl 3.0.11-1~deb12u2 / sudo 1.9.13p3-1+deb12u1 は OSV.dev で CVE 検出済み)。
import { replaceInventoryListening, replaceInventoryPackages, upsertHost } from "../db/queries";
import { scanHostVulnerabilities } from "../agents/vuln-scanner";
import { prioritizeVulnerabilities } from "../agents/vuln-reporter";

interface SampleInventory {
  os: { id: string; version_id: string; kernel: string };
  packages: { name: string; version: string }[];
  listening: { proto: string; port: number; process: string }[];
}

const SAMPLE_INVENTORIES: Record<string, SampleInventory> = {
  web01: {
    os: { id: "debian", version_id: "12", kernel: "6.1.0-18-amd64" },
    packages: [
      { name: "openssl", version: "3.0.11-1~deb12u2" },
      { name: "nginx", version: "1.22.1-9" },
      { name: "sudo", version: "1.9.13p3-1+deb12u1" },
    ],
    listening: [
      { proto: "tcp", port: 443, process: "nginx" },
      { proto: "tcp", port: 80, process: "nginx" },
      { proto: "tcp", port: 22, process: "sshd" },
    ],
  },
  db01: {
    os: { id: "debian", version_id: "12", kernel: "6.1.0-18-amd64" },
    packages: [
      { name: "openssl", version: "3.0.11-1~deb12u2" },
      { name: "sudo", version: "1.9.13p3-1+deb12u1" },
    ],
    listening: [{ proto: "tcp", port: 22, process: "sshd" }],
  },
  app01: {
    os: { id: "debian", version_id: "12", kernel: "6.1.0-18-amd64" },
    packages: [{ name: "openssl", version: "3.0.11-1~deb12u2" }],
    listening: [{ proto: "tcp", port: 22, process: "sshd" }],
  },
};

const PRIORITIZE_ROUNDS = 3; // CVSS上位30件程度を優先度判定してから最初の画面表示に間に合わせる

export async function seedDemoInventory(): Promise<{ hosts: number; found: number; prioritized: number }> {
  let found = 0;
  for (const [host, inv] of Object.entries(SAMPLE_INVENTORIES)) {
    upsertHost(host, { os_id: inv.os.id, os_version: inv.os.version_id, kernel: inv.os.kernel });
    replaceInventoryPackages(host, inv.packages);
    replaceInventoryListening(host, inv.listening);
    const result = await scanHostVulnerabilities(host);
    found += result.found;
  }

  let prioritized = 0;
  for (let i = 0; i < PRIORITIZE_ROUNDS; i++) {
    const n = await prioritizeVulnerabilities();
    prioritized += n;
    if (n === 0) break;
  }

  return { hosts: Object.keys(SAMPLE_INVENTORIES).length, found, prioritized };
}
