// node:sqlite シングルトン接続。
// Next.js Route Handler / worker プロセスの両方から同じ DB ファイルを開く。
// node:sqlite は追加依存なしで Node 22+ に同梱されている (Node 25.9 で動作確認済み)。
import { DatabaseSync, type SQLInputValue, type SQLOutputValue, type StatementResultingChanges } from "node:sqlite";
import { mkdirSync, readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";

const DB_PATH = process.env.DB_PATH ?? "./data/logmonitor.db";

// node:sqlite は行を Object.create(null) (null プロトタイプ) で返す。
// React は「Server Component から Client Component へ渡せるのは plain object のみ」を
// 強制しており、null プロトタイプのオブジェクトをそのまま props に渡すとレンダリングが
// 失敗する (実機で確認済み: "Only plain objects... Classes or null prototypes are not
// supported")。そのため prepare() をラップし、get/all の返り値を常に plain object 化する。
type Row = Record<string, SQLOutputValue>;

function toPlain(row: Row | undefined): Row | undefined {
  return row === undefined ? undefined : { ...row };
}

export interface PlainStatement {
  get(...params: SQLInputValue[]): Row | undefined;
  all(...params: SQLInputValue[]): Row[];
  run(...params: SQLInputValue[]): StatementResultingChanges;
}

export interface PlainDb {
  exec(sql: string): void;
  prepare(sql: string): PlainStatement;
}

function wrapDb(raw: DatabaseSync): PlainDb {
  return {
    exec: (sql) => raw.exec(sql),
    prepare: (sql) => {
      const stmt = raw.prepare(sql);
      return {
        get: (...params) => toPlain(stmt.get(...params)),
        all: (...params) => stmt.all(...params).map((r) => ({ ...r })),
        run: (...params) => stmt.run(...params),
      };
    },
  };
}

declare global {
  var __logmonitorDb: PlainDb | undefined;
}

function createConnection(): PlainDb {
  const dir = dirname(DB_PATH);
  if (dir && dir !== "." && !existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }

  const raw = new DatabaseSync(DB_PATH);
  // 複数プロセス (Next.js + agent-services + worker) が同じDBファイルを開く運用を
  // 前提とするため、スキーマ適用より前に busy_timeout を設定する。特に複数プロセスが
  // 同時起動して CREATE TABLE IF NOT EXISTS 等の DDL がぶつかるタイミングで、
  // 既定 (busy_timeout=0) だと即座に SQLITE_BUSY で落ちる。
  // 注意: DatabaseSync は完全同期APIのため、busy待機中はこのプロセスのイベントループ
  // 全体 (HTTPサーバ含む) がブロックされる。5秒はデモ規模のトラフィックでは十分。
  raw.exec("PRAGMA busy_timeout = 5000");
  const schemaPath = join(process.cwd(), "lib", "db", "schema.sql");
  const schema = readFileSync(schemaPath, "utf-8");
  raw.exec(schema);
  return wrapDb(raw);
}

/**
 * プロセス内で1つの DB 接続を共有する。
 * Next.js dev の HMR で instrumentation.ts / route handler が再評価されても
 * globalThis 経由で再接続を避ける。
 */
export function getDb(): PlainDb {
  if (!globalThis.__logmonitorDb) {
    globalThis.__logmonitorDb = createConnection();
  }
  return globalThis.__logmonitorDb;
}

export function nowIso(): string {
  return new Date().toISOString();
}
