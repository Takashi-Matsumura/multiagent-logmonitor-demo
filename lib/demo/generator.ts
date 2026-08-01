// 合成ログジェネレータ本体。web01/db01/app01 の仮想ホストに対し、
// 定期的にベースラインノイズを流しつつ、稀にインシデントシナリオをバーストで注入する。
// ネットワーク不要・実サーバ不要でパイプライン全体をリアルタイムに実演するために使う。
import { ingestLine } from "../agents/supervisor";
import { BASELINE_TEMPLATES, SCENARIOS, type Scenario } from "./scenarios";

export const DEMO_HOSTS = ["web01", "db01", "app01"];
const TICK_MS = 2500;
const SCENARIO_PROBABILITY = 0.06; // 1tickあたりの発火確率

interface GeneratorState {
  timer: ReturnType<typeof setInterval> | null;
  running: boolean;
  lastScenario: string | null;
}

declare global {
  var __logmonitorDemoState: GeneratorState | undefined;
}

function state(): GeneratorState {
  if (!globalThis.__logmonitorDemoState) {
    globalThis.__logmonitorDemoState = { timer: null, running: false, lastScenario: null };
  }
  return globalThis.__logmonitorDemoState;
}

function randomHost(): string {
  return DEMO_HOSTS[Math.floor(Math.random() * DEMO_HOSTS.length)];
}

function emitLine(host: string, line: string, delayMs: number): void {
  setTimeout(() => {
    try {
      ingestLine(host, "demo", line);
    } catch (e) {
      console.error("[demo] ingest失敗:", e);
    }
  }, delayMs);
}

function triggerScenarioInternal(scenario: Scenario): void {
  const host = randomHost();
  const lines = scenario.generate(host, new Date());
  state().lastScenario = scenario.id;
  lines.forEach((line, idx) => emitLine(host, line, idx * (150 + Math.random() * 400)));
}

function tick(): void {
  const noiseCount = 1 + Math.floor(Math.random() * 2);
  for (let i = 0; i < noiseCount; i++) {
    const host = randomHost();
    const template = BASELINE_TEMPLATES[Math.floor(Math.random() * BASELINE_TEMPLATES.length)];
    emitLine(host, template(host, new Date()), Math.random() * 800);
  }

  if (Math.random() < SCENARIO_PROBABILITY) {
    const scenario = SCENARIOS[Math.floor(Math.random() * SCENARIOS.length)];
    triggerScenarioInternal(scenario);
  }
}

export function startDemo(): void {
  const s = state();
  if (s.running) return;
  s.running = true;
  s.timer = setInterval(tick, TICK_MS);
}

export function stopDemo(): void {
  const s = state();
  s.running = false;
  if (s.timer) clearInterval(s.timer);
  s.timer = null;
}

export function isDemoRunning(): boolean {
  return state().running;
}

export function triggerScenarioById(id: string): boolean {
  const scenario = SCENARIOS.find((sc) => sc.id === id);
  if (!scenario) return false;
  triggerScenarioInternal(scenario);
  return true;
}

export function listScenarios(): { id: string; label: string }[] {
  return SCENARIOS.map((s) => ({ id: s.id, label: s.label }));
}
