// [決定的] Parser エージェント
// syslog RFC3164 / RFC5424 / nginx error log を解析する。LLM は使わない。
import type { ParsedLogEvent } from "./types";

const FACILITY_NAMES = [
  "kern", "user", "mail", "daemon", "auth", "syslog", "lpr", "news", "uucp", "cron",
  "authpriv", "ftp", "ntp", "security", "console", "solaris-cron",
  "local0", "local1", "local2", "local3", "local4", "local5", "local6", "local7",
];
const SEVERITY_NAMES = ["emerg", "alert", "crit", "err", "warning", "notice", "info", "debug"];
const MONTHS: Record<string, number> = {
  Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11,
};

function decodePri(pri: number): { facility: string | null; severity: string | null } {
  const severityIdx = pri % 8;
  const facilityIdx = Math.floor(pri / 8);
  return {
    facility: FACILITY_NAMES[facilityIdx] ?? null,
    severity: SEVERITY_NAMES[severityIdx] ?? null,
  };
}

function rfc3164Timestamp(month: string, day: string, time: string, referenceYear: number): string {
  const m = MONTHS[month];
  const [hh, mm, ss] = time.split(":").map(Number);
  if (m === undefined) return new Date().toISOString();
  return new Date(Date.UTC(referenceYear, m, Number(day), hh, mm, ss)).toISOString();
}

function nginxLevelToSyslog(level: string): string {
  const map: Record<string, string> = {
    emerg: "emerg", alert: "alert", crit: "crit", error: "err",
    warn: "warning", notice: "notice", info: "info", debug: "debug",
  };
  return map[level] ?? "info";
}

/**
 * 1行のログをパースする。フォーマットを順に試し、どれにも一致しなければ
 * 生メッセージとして扱う (パース不能でもパイプラインを止めない)。
 */
export function parseLogLine(rawLine: string, fallbackHost: string, receivedAt: Date = new Date()): ParsedLogEvent {
  let line = rawLine.trim();
  let facility: string | null = null;
  let severity: string | null = null;

  const priMatch = line.match(/^<(\d{1,3})>/);
  if (priMatch) {
    const decoded = decodePri(Number(priMatch[1]));
    facility = decoded.facility;
    severity = decoded.severity;
    line = line.slice(priMatch[0].length);
  }

  // RFC5424: VERSION TIMESTAMP HOST APP PROCID MSGID [SD] MSG
  const rfc5424 = line.match(
    /^(\d+)\s+(\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d{2}:?\d{2}))\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(?:(-|\[.*?\])\s+)?(.*)$/
  );
  if (rfc5424) {
    const [, , ts, host, app, procid, , , msg] = rfc5424;
    return {
      ts: new Date(ts).toISOString(),
      host: host === "-" ? fallbackHost : host,
      facility,
      syslogSeverity: severity,
      program: app === "-" ? null : app,
      pid: procid === "-" ? null : procid,
      message: (msg ?? "").trim(),
    };
  }

  // RFC3164: "Mon DD HH:MM:SS host program[pid]: message"
  const rfc3164 = line.match(/^(\w{3})\s+(\d{1,2})\s+(\d{2}:\d{2}:\d{2})\s+(\S+)\s+([\w.\-/]+)(?:\[(\d+)\])?:\s*(.*)$/);
  if (rfc3164) {
    const [, mon, day, time, host, program, pid, msg] = rfc3164;
    return {
      ts: rfc3164Timestamp(mon, day, time, receivedAt.getUTCFullYear()),
      host,
      facility,
      syslogSeverity: severity,
      program,
      pid: pid ?? null,
      message: msg.trim(),
    };
  }

  // nginx error log: "2026/01/12 03:16:01 [error] 991#0: message"
  const nginx = line.match(/^(\d{4}\/\d{2}\/\d{2}\s+\d{2}:\d{2}:\d{2})\s+\[(\w+)\]\s+(\d+)#\d+:\s*(.*)$/);
  if (nginx) {
    const [, ts, level, pid, msg] = nginx;
    return {
      ts: new Date(`${ts.replace(/\//g, "-").replace(" ", "T")}Z`).toISOString(),
      host: fallbackHost,
      facility: "daemon",
      syslogSeverity: nginxLevelToSyslog(level),
      program: "nginx",
      pid,
      message: msg.trim(),
    };
  }

  // フォールバック: どの書式にも一致しない行はそのままメッセージとして扱う
  return {
    ts: receivedAt.toISOString(),
    host: fallbackHost,
    facility,
    syslogSeverity: severity,
    program: null,
    pid: null,
    message: line,
  };
}
