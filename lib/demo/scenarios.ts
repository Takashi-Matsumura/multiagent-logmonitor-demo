// 合成ログ生成: ベースラインノイズ + 名前付きインシデントシナリオ。
// ネットワーク不要・実サーバ不要でパイプライン全体をリアルタイムに実演するために使う。

export interface Scenario {
  id: string;
  label: string;
  generate: (host: string, now: Date) => string[];
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function fmtSyslogTs(d: Date): string {
  const mon = MONTHS[d.getUTCMonth()];
  const day = String(d.getUTCDate()).padStart(2, " ");
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  const ss = String(d.getUTCSeconds()).padStart(2, "0");
  return `${mon} ${day} ${hh}:${mm}:${ss}`;
}

function fmtNginxTs(d: Date): string {
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mi = String(d.getUTCMinutes()).padStart(2, "0");
  const ss = String(d.getUTCSeconds()).padStart(2, "0");
  return `${yyyy}/${mm}/${dd} ${hh}:${mi}:${ss}`;
}

function randInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function randIp(): string {
  return `${randInt(10, 223)}.${randInt(0, 255)}.${randInt(0, 255)}.${randInt(1, 254)}`;
}

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

const USERNAMES = ["admin", "root", "deploy", "test", "oracle", "postgres", "ubuntu", "www-data", "backup"];

/** 通常運用時のノイズ (info 相当) を生成するテンプレート群。 */
export const BASELINE_TEMPLATES: Array<(host: string, now: Date) => string> = [
  (host, now) => `${fmtSyslogTs(now)} ${host} CRON[${randInt(1000, 9999)}]: (root) CMD (/usr/local/bin/healthcheck.sh)`,
  (host, now) => `${fmtSyslogTs(now)} ${host} sshd[${randInt(1000, 9999)}]: Accepted publickey for ops from ${randIp()} port ${randInt(1024, 65535)} ssh2`,
  (host, now) => `${fmtSyslogTs(now)} ${host} systemd[1]: Started Session ${randInt(1, 999)} of user ops.`,
  (host, now) => `${fmtSyslogTs(now)} ${host} kernel: [${randInt(100000, 999999)}.${randInt(100, 999)}] eth0: link becomes ready`,
  (host, now) => `${fmtSyslogTs(now)} ${host} systemd[1]: Finished Daily apt download activities.`,
  (host, now) => `${fmtSyslogTs(now)} ${host} sudo: ops : TTY=pts/0 ; PWD=/home/ops ; USER=root ; COMMAND=/usr/bin/systemctl status nginx`,
];

/** 名前付きインシデントシナリオ。UI からの手動注入 (/api/demo) にも使う。 */
export const SCENARIOS: Scenario[] = [
  {
    id: "ssh_bruteforce",
    label: "sshdブルートフォース攻撃",
    generate: (host, now) => {
      const ip = randIp();
      const lines: string[] = [];
      const count = randInt(8, 14);
      for (let i = 0; i < count; i++) {
        const user = pick(USERNAMES);
        const prefix = Math.random() < 0.5 ? "invalid user " : "";
        lines.push(
          `${fmtSyslogTs(now)} ${host} sshd[${randInt(2000, 2999)}]: Failed password for ${prefix}${user} from ${ip} port ${randInt(30000, 65000)} ssh2`
        );
      }
      lines.push(`${fmtSyslogTs(now)} ${host} sshd[${randInt(2000, 2999)}]: PAM: Too many authentication failures for ${pick(USERNAMES)} from ${ip}`);
      return lines;
    },
  },
  {
    id: "oom_killer",
    label: "OOM Killerによるプロセス強制終了",
    generate: (host, now) => {
      const proc = pick(["mysqld", "java", "node", "python3"]);
      const pid = randInt(3000, 9000);
      return [
        `${fmtSyslogTs(now)} ${host} kernel: Out of memory: Killed process ${pid} (${proc}) total-vm:${randInt(4000000, 9000000)}kB, anon-rss:${randInt(2000000, 8000000)}kB`,
        `${fmtSyslogTs(now)} ${host} kernel: oom_reaper: reaped process ${pid} (${proc}), now anon-rss:0kB`,
        `${fmtSyslogTs(now)} ${host} systemd[1]: ${proc}.service: Main process exited, code=killed, status=9/KILL`,
        `${fmtSyslogTs(now)} ${host} systemd[1]: ${proc}.service: Failed with result 'signal'.`,
      ];
    },
  },
  {
    id: "disk_full",
    label: "ディスク容量枯渇",
    generate: (host, now) => [
      `${fmtSyslogTs(now)} ${host} kernel: EXT4-fs warning (device sda1): ext4_da_write_begin: Delayed block allocation failed for inode ${randInt(10000, 99999)} at logical offset ${randInt(1000, 9999)}`,
      `${fmtSyslogTs(now)} ${host} systemd[1]: Failed to write to /var/log: No space left on device`,
      `${fmtSyslogTs(now)} ${host} CRON[${randInt(1000, 9999)}]: (root) CMD (/usr/local/bin/backup.sh) -- exit status 1`,
    ],
  },
  {
    id: "nginx_5xx_spike",
    label: "nginx 5xxエラー急増",
    generate: (host, now) => {
      const lines: string[] = [];
      const count = randInt(6, 10);
      for (let i = 0; i < count; i++) {
        lines.push(
          `${fmtNginxTs(now)} [error] ${randInt(900, 999)}#0: *${randInt(1, 999)} upstream timed out (110: Connection timed out) while connecting to upstream, client: ${randIp()}, server: ${host}`
        );
      }
      return lines;
    },
  },
  {
    id: "cron_failure",
    label: "cronジョブの連続失敗",
    generate: (host, now) => [
      `${fmtSyslogTs(now)} ${host} CRON[${randInt(1000, 9999)}]: (root) CMD (/usr/local/bin/sync-data.sh) -- exit status 2`,
      `${fmtSyslogTs(now)} ${host} CRON[${randInt(1000, 9999)}]: (root) CMD (/usr/local/bin/sync-data.sh) -- exit status 2`,
      `${fmtSyslogTs(now)} ${host} systemd[1]: Failed to start Data synchronization job.`,
    ],
  },
  {
    id: "kernel_error",
    label: "kernel I/Oエラー",
    generate: (host, now) => [
      `${fmtSyslogTs(now)} ${host} kernel: EXT4-fs error (device sda1): ext4_find_entry:1455: inode #${randInt(10000, 99999)}: comm nginx: reading directory lblock 0`,
      `${fmtSyslogTs(now)} ${host} kernel: I/O error, dev sda, sector ${randInt(1000000, 9999999)} op 0x0:(READ) flags 0x0 phys_seg 1 prio class 0`,
      `${fmtSyslogTs(now)} ${host} kernel: Buffer I/O error on device sda1, logical block ${randInt(100000, 999999)}`,
    ],
  },
];
