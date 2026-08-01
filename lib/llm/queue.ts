// llama.cpp のスロット数に合わせた同時実行数制限キュー。
// 実測: 8081 は 4 スロット並列。5件目以降はスロット空き待ちでレイテンシが伸びるため、
// アプリ側でも同時実行数を 4 に揃えてキューイングし、待ち時間を可視化する。
//
// 依存追加なしの自前実装（p-limit 相当）。

export interface TaskQueue {
  run<T>(task: () => Promise<T>): Promise<T>;
  readonly pending: number;
  readonly active: number;
}

export function createQueue(concurrency: number): TaskQueue {
  let active = 0;
  const waiting: (() => void)[] = [];

  function schedule() {
    if (active >= concurrency) return;
    const start = waiting.shift();
    if (start) {
      active++;
      start();
    }
  }

  return {
    run<T>(task: () => Promise<T>): Promise<T> {
      return new Promise<T>((resolve, reject) => {
        waiting.push(() => {
          task()
            .then(resolve, reject)
            .finally(() => {
              active--;
              schedule();
            });
        });
        schedule();
      });
    },
    get pending() {
      return waiting.length;
    },
    get active() {
      return active;
    },
  };
}

declare global {
  var __logmonitorLlmQueue: TaskQueue | undefined;
}

/** プロセス内で共有する LLM 呼び出し用キュー (dev HMR でも再生成しない)。 */
export function getLlmQueue(): TaskQueue {
  if (!globalThis.__logmonitorLlmQueue) {
    const concurrency = Number(process.env.LLM_CONCURRENCY ?? 4);
    globalThis.__logmonitorLlmQueue = createQueue(concurrency);
  }
  return globalThis.__logmonitorLlmQueue;
}
