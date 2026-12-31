import fs from 'node:fs';
import path from 'node:path';
import type { GameRun, RunSummary } from '../shared/types.js';
import { ensureDfState } from './dfSystems.js';
import { ensureRomanceState } from './romance.js';

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;

export function summarizeRun(run: GameRun): RunSummary {
  const aliveCount = run.villagers.filter((v) => v.alive && !v.exiled).length;
  return {
    id: run.id,
    title: run.config.title,
    createdAt: run.createdAt,
    updatedAt: run.updatedAt,
    status: run.status,
    currentDay: run.currentDay,
    totalDays: run.config.totalDays,
    villagerCount: run.villagers.length,
    aliveCount,
    defaultModelId: run.config.defaultModelId,
    defaultEffort: run.config.defaultEffort,
    scenario: run.config.scenario,
    worldName: run.world?.worldName,
    biomeName: run.world?.biomeName,
    totalTokens: run.usage.totalTokens,
    endingArchetype: run.ending?.archetype,
  };
}

export class RunStore {
  readonly runsDir: string;

  constructor(runsDir?: string) {
    this.runsDir = runsDir ?? path.resolve(process.cwd(), 'data', 'runs');
  }

  private ensureDir(): void {
    fs.mkdirSync(this.runsDir, { recursive: true });
  }

  private filePathFor(id: string): string {
    if (!SAFE_ID_RE.test(id)) {
      throw new Error(`非法的实验 ID: ${id}`);
    }
    return path.join(this.runsDir, `${id}.json`);
  }

  saveRun(run: GameRun): void {
    this.ensureDir();
    const target = this.filePathFor(run.id);
    const tmp = `${target}.${process.pid}.${Date.now()}.${Math.random()
      .toString(36)
      .slice(2, 8)}.tmp`;

    const payload = JSON.stringify(run, null, 2);
    fs.writeFileSync(tmp, payload, 'utf8');
    fs.renameSync(tmp, target);
  }

  loadRun(id: string): GameRun | null {
    if (!SAFE_ID_RE.test(id)) return null;
    const target = this.filePathFor(id);
    if (!fs.existsSync(target)) return null;

    try {
      const raw = fs.readFileSync(target, 'utf8');
      const run = JSON.parse(raw) as GameRun;
      if (run.status === 'running') {
        run.status = 'paused';
      }
      run.thinkingVillagerIds = [];
      if (!run.era) {
        run.era = {
          id: 'adrift',
          numeral: '第Ⅰ纪',
          name: '失落漂流',
          subtitle: '黑盐覆岸，残火初燃',
          startedDay: 0,
        };
      }
      if (!Array.isArray(run.legends)) {
        run.legends = [];
      }
      if (run.activeDilemma === undefined) {
        run.activeDilemma = null;
      }
      if (!Array.isArray(run.resolvedDilemmas)) {
        run.resolvedDilemmas = [];
      }
      if (typeof run.meddlingCount !== 'number' || !Number.isFinite(run.meddlingCount)) {
        run.meddlingCount = 0;
      }
      if (!Array.isArray(run.recentRandomEventIds)) {
        run.recentRandomEventIds = [];
      }
      ensureRomanceState(run);
      ensureDfState(run);
      return run;
    } catch {
      return null;
    }
  }

  listRuns(): RunSummary[] {
    if (!fs.existsSync(this.runsDir)) return [];

    const files = fs.readdirSync(this.runsDir).filter((f) => f.endsWith('.json'));
    const summaries: RunSummary[] = [];

    for (const file of files) {
      const id = file.slice(0, -5);
      const run = this.loadRun(id);
      if (run) {
        summaries.push(summarizeRun(run));
      }
    }

    summaries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return summaries;
  }

  deleteRun(id: string): boolean {
    if (!SAFE_ID_RE.test(id)) return false;
    const target = this.filePathFor(id);
    if (!fs.existsSync(target)) return false;
    fs.unlinkSync(target);
    return true;
  }
}
