// エージェント間で受け渡す共通型。

export interface ParsedLogEvent {
  ts: string; // ISO8601
  host: string;
  facility: string | null;
  syslogSeverity: string | null;
  program: string | null;
  pid: string | null;
  message: string;
}

export interface NormalizedEvent extends ParsedLogEvent {
  pattern: string;
  fingerprint: string;
}

export interface IngestResult {
  eventId: number;
  templateId: number;
  hostName: string;
  triagePending: boolean;
}
