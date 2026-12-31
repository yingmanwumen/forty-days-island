import crypto from 'node:crypto';
import {
  GOD_INTERVENTIONS,
  SCENARIO_PRESETS,
  VILLAGER_ARCHETYPES,
  type ScenarioPreset,
} from '../shared/presets.js';
import type {
  ActionType,
  ChronicleSaga,
  DayEvent,
  DaySnapshot,
  EffortLevel,
  EndingAward,
  EndingSummary,
  FateDilemma,
  GameConfig,
  GameRun,
  GodIntervention,
  GodInterventionType,
  LegendEntry,
  ResourceType,
  RosterSlotConfig,
  RumorRecord,
  RunStatus,
  RunSummary,
  ScenarioId,
  SSEEvent,
  StoneInscription,
  TokenUsage,
  VillagerDecision,
  VillagerState,
  WeatherType,
  WorldBiomeId,
} from '../shared/types.js';
import {
  generateIslandWorld,
  getWorldZone,
  hasWorldMutator,
} from '../shared/worldGen.js';
import {
  addUsage,
  AgyCallError,
  callAgyChronicle,
  callAgyDecision,
  cleanupAgyConversations,
  emptyUsage,
  inferEffortFromModelId,
  type AgyChronicleRunner,
  type AgyDecisionRunner,
} from './agy.js';
import {
  BUILTIN_CHARACTERS,
  MAX_BACKSTORY_LEN,
  MAX_FACTION_LEN,
  MAX_FLAW_LEN,
  MAX_NAME_LEN,
  MAX_PERSONALITY_LEN,
  MAX_ROLE_TITLE_LEN,
  MAX_SECRET_GOAL_LEN,
  normalizeAvatarColor,
  normalizeGender,
  normalizeGlyph,
  normalizeZone,
  pickGlyphFromName,
  truncateText,
} from './characters.js';
import {
  applyDfGodIntervention,
  ensureDfState,
  hasStructure,
  processNightlyDfSystems,
  resolveDfAction,
  villagerHasArtifactEffect,
} from './dfSystems.js';
import {
  computeGodStyle,
  createOpeningLegend,
  evaluateEraAndLegends,
  formatEraName,
  INITIAL_ERA,
  maybeTriggerFateDilemma,
  resolveFateDilemmaChoice,
} from './mythic.js';
import {
  buildChroniclePrompt,
  buildVillagerDeltaPrompt,
  buildVillagerPrompt,
} from './prompts.js';
import { rollDailyRandomEvent } from './randomEvents.js';
import {
  adjustRomance,
  applyRomanceGodIntervention,
  applyRomanceShifts,
  ensureRomanceState,
  processNightlyRomanceAndPregnancy,
  resolveRomanceAction,
} from './romance.js';
import { RunStore, summarizeRun } from './store.js';

export const DEFAULT_DAY_DELAY_MS = 10_000;
const MAX_DAY_DELAY_MS = 60_000;

const VALID_SCENARIOS = new Set<ScenarioId>([
  'standard',
  'famine',
  'obelisk',
  'paranoia',
]);

const VALID_WORLD_BIOMES = new Set<WorldBiomeId | 'random'>([
  'random',
  'salt_atoll',
  'volcanic_ash',
  'sunken_reef',
  'toxic_marsh',
  'frost_basalt',
  'rust_wasteland',
]);

const VALID_EFFORTS = new Set<EffortLevel>([
  'low',
  'medium',
  'high',
  'xhigh',
  'default',
]);

const VALID_INTERVENTIONS = new Set<GodInterventionType>(
  GOD_INTERVENTIONS.map((g) => g.type),
);

const RESOURCE_LABEL: Record<ResourceType, string> = {
  fish: '鱼干',
  wood: '木材',
  water: '淡水',
};

const ACTION_LABEL: Record<ActionType, string> = {
  gather: '外出采集',
  contribute: '上交公仓',
  steal: '暗中行窃',
  gift: '私下赠礼',
  speak: '公开表态',
  whisper: '私下密谈',
  carve_obelisk: '黑曜刻碑',
  spread_rumor: '散播流言',
  accuse: '公开指控',
  rest: '原地休整',
  flirt: '调情示爱',
  intimate: '私会缠绵',
  marry: '营火成婚',
  breakup: '决裂断情',
  build: '筑造设施',
  explore: '探索废墟',
  treat: '救治伤病',
  ritual: '秘仪结社',
};

const DECEIT_KEYWORDS =
  /假装|撒谎|骗|隐瞒|暗中|嫁祸|利用|演戏|甩锅|私藏|装好人|借刀|挑拨|套话|虚伪/;

export function createSeededRng(seed: number, salt = 0): () => number {
  let state = (Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) + Math.imul(salt + 1, 0xc2b2ae35)) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function getScenarioPreset(id: ScenarioId): ScenarioPreset {
  return (
    SCENARIO_PRESETS.find((s) => s.id === id) ?? SCENARIO_PRESETS[0]
  );
}

function pushMemory(v: VillagerState, text: string): void {
  v.memories.push(text);
  if (v.memories.length > 18) {
    v.memories = v.memories.slice(-18);
  }
}

function adjustTrust(
  v: VillagerState,
  targetId: string,
  delta: number,
): void {
  if (v.id === targetId || delta === 0) return;
  const current = v.trust[targetId] ?? 0;
  v.trust[targetId] = clamp(Math.round(current + delta), -100, 100);
}

const DUPLICATE_NAME_SUFFIXES = [
  '',
  '·二',
  '·三',
  '·四',
  '·五',
  '·六',
  '·七',
  '·八',
  '·九',
  '·十',
  '·十一',
  '·十二',
] as const;

function dedupeRosterName(baseName: string, usedNames: Set<string>): string {
  const cleanBase = truncateText(baseName, MAX_NAME_LEN) || '流亡者';
  if (!usedNames.has(cleanBase)) {
    usedNames.add(cleanBase);
    return cleanBase;
  }
  for (let i = 1; i < DUPLICATE_NAME_SUFFIXES.length; i += 1) {
    const suffix = DUPLICATE_NAME_SUFFIXES[i];
    const maxBaseLen = Math.max(1, MAX_NAME_LEN - Array.from(suffix).length);
    const candidate = `${truncateText(cleanBase, maxBaseLen)}${suffix}`;
    if (!usedNames.has(candidate)) {
      usedNames.add(candidate);
      return candidate;
    }
  }
  let n = 13;
  while (true) {
    const suffix = `·${n}`;
    const maxBaseLen = Math.max(1, MAX_NAME_LEN - Array.from(suffix).length);
    const candidate = `${truncateText(cleanBase, maxBaseLen)}${suffix}`;
    if (!usedNames.has(candidate)) {
      usedNames.add(candidate);
      return candidate;
    }
    n += 1;
  }
}

export function createGameRun(partialConfig: Partial<GameConfig> = {}): GameRun {
  const scenario: ScenarioId =
    partialConfig.scenario && VALID_SCENARIOS.has(partialConfig.scenario)
      ? partialConfig.scenario
      : 'standard';
  const preset = getScenarioPreset(scenario);

  const hasCustomRoster =
    Array.isArray(partialConfig.roster) && partialConfig.roster.length > 0;

  const totalDays = clamp(
    Math.round(Number(partialConfig.totalDays ?? 40) || 40),
    3,
    100,
  );
  const concurrency = clamp(
    Math.round(Number(partialConfig.concurrency ?? 4) || 4),
    1,
    8,
  );
  const turnTimeoutSec = clamp(
    Math.round(Number(partialConfig.turnTimeoutSec ?? 60) || 60),
    15,
    180,
  );
  const rawDayDelay = partialConfig.dayDelayMs;
  const dayDelayMs =
    typeof rawDayDelay === 'number' && Number.isFinite(rawDayDelay)
      ? clamp(Math.round(rawDayDelay), 0, MAX_DAY_DELAY_MS)
      : DEFAULT_DAY_DELAY_MS;
  const pauseOnDilemma =
    typeof partialConfig.pauseOnDilemma === 'boolean'
      ? partialConfig.pauseOnDilemma
      : true;

  const defaultModelId =
    typeof partialConfig.defaultModelId === 'string' &&
    partialConfig.defaultModelId.trim()
      ? partialConfig.defaultModelId.trim()
      : 'gemini-helium-low';

  const defaultEffort: EffortLevel =
    partialConfig.defaultEffort && VALID_EFFORTS.has(partialConfig.defaultEffort)
      ? partialConfig.defaultEffort
      : inferEffortFromModelId(defaultModelId).effort;

  const seed =
    typeof partialConfig.seed === 'number' && Number.isFinite(partialConfig.seed)
      ? Math.floor(partialConfig.seed)
      : crypto.randomInt(1, 2_000_000_000);

  const worldBiome: WorldBiomeId | 'random' =
    partialConfig.worldBiome && VALID_WORLD_BIOMES.has(partialConfig.worldBiome)
      ? partialConfig.worldBiome
      : 'random';

  const world = generateIslandWorld(seed, worldBiome);

  const title =
    typeof partialConfig.title === 'string' && partialConfig.title.trim()
      ? partialConfig.title.trim().slice(0, 60)
      : `荒岛四十天 · ${preset.name}`;

  let finalRoster: RosterSlotConfig[] | undefined;
  if (hasCustomRoster) {
    const rawSlots = partialConfig.roster!.slice(0, 12);
    const usedNames = new Set<string>();
    const normalized: RosterSlotConfig[] = [];

    for (let i = 0; i < rawSlots.length; i += 1) {
      const slot = rawSlots[i];
      const baseName = truncateText(slot?.name, MAX_NAME_LEN) || `流亡者${i + 1}`;
      const uniqueName = dedupeRosterName(baseName, usedNames);
      const slotModelId =
        typeof slot?.modelId === 'string' && slot.modelId.trim()
          ? slot.modelId.trim()
          : undefined;
      const slotEffort =
        slot?.effort && VALID_EFFORTS.has(slot.effort)
          ? slot.effort
          : slotModelId
            ? inferEffortFromModelId(slotModelId).effort
            : undefined;
      const gender = normalizeGender(slot?.gender);
      const faction = truncateText(slot?.faction, MAX_FACTION_LEN) || undefined;
      const backstory =
        truncateText(slot?.backstory, MAX_BACKSTORY_LEN) || undefined;

      normalized.push({
        ...(slot?.characterId?.trim()
          ? { characterId: slot.characterId.trim() }
          : {}),
        name: uniqueName,
        roleTitle:
          truncateText(slot?.roleTitle, MAX_ROLE_TITLE_LEN) || '荒岛流浪者',
        ...(gender ? { gender } : {}),
        ...(faction ? { faction } : {}),
        ...(backstory ? { backstory } : {}),
        avatarColor: normalizeAvatarColor(slot?.avatarColor, i),
        glyph: normalizeGlyph(slot?.glyph, baseName),
        personality:
          truncateText(slot?.personality, MAX_PERSONALITY_LEN) ||
          '沉默寡言，深藏不露。',
        secretGoal:
          truncateText(slot?.secretGoal, MAX_SECRET_GOAL_LEN) ||
          '在四十天的孤岛暗箱中活到最后。',
        flaw:
          truncateText(slot?.flaw, MAX_FLAW_LEN) || '多疑且难以真正信任同伴。',
        startZone: normalizeZone(slot?.startZone, 'campfire'),
        ...(slotModelId ? { modelId: slotModelId } : {}),
        ...(slotEffort ? { effort: slotEffort } : {}),
      });
    }

    if (normalized.length < 4) {
      for (const builtin of BUILTIN_CHARACTERS) {
        if (normalized.length >= 4) break;
        if (usedNames.has(builtin.name)) continue;
        usedNames.add(builtin.name);
        normalized.push({
          characterId: builtin.id,
          name: builtin.name,
          roleTitle: builtin.roleTitle,
          ...(builtin.gender ? { gender: builtin.gender } : {}),
          ...(builtin.faction ? { faction: builtin.faction } : {}),
          ...(builtin.backstory ? { backstory: builtin.backstory } : {}),
          avatarColor: builtin.avatarColor,
          glyph: builtin.glyph,
          personality: builtin.personality,
          secretGoal: builtin.secretGoal,
          flaw: builtin.flaw,
          startZone: builtin.startZone,
        });
      }
    }

    finalRoster = normalized;
  }

  const villagerCount = finalRoster
    ? finalRoster.length
    : clamp(
        Math.round(Number(partialConfig.villagerCount ?? 6) || 6),
        4,
        12,
      );

  const config: GameConfig = {
    title,
    scenario,
    worldBiome,
    totalDays,
    villagerCount,
    defaultModelId,
    defaultEffort,
    concurrency,
    cleanupAgySessions:
      typeof partialConfig.cleanupAgySessions === 'boolean'
        ? partialConfig.cleanupAgySessions
        : true,
    sessionReuse:
      typeof partialConfig.sessionReuse === 'boolean'
        ? partialConfig.sessionReuse
        : true,
    turnTimeoutSec,
    dayDelayMs,
    pauseOnDilemma,
    seed,
    ...(finalRoster
      ? { roster: finalRoster }
      : { villagerOverrides: partialConfig.villagerOverrides }),
  };

  const overrideMap = new Map(
    (partialConfig.villagerOverrides ?? []).map((o) => [o.slot, o]),
  );

  const initRng = createSeededRng(seed, 0);
  const villagers: VillagerState[] = [];

  const openingMemory =
    scenario === 'paranoia'
      ? `第0天：醒来在「${world.worldName}」前隐约听见有人低语，说这群人里混进了一个故意熄灭火堆的内鬼。`
      : scenario === 'famine'
        ? `第0天：漂流至「${world.worldName}」，公共粮仓几乎空空如也，寒风刺骨，若不早作打算恐怕撑不过十天。`
        : scenario === 'obelisk'
          ? `第0天：漂流至「${world.worldName}」，那座黑曜石碑在暮色中仿佛发出低鸣，碑上的残句让人脊背发凉。`
          : `第0天：第40号渡盐船海难后漂流至「${world.worldName}」，众人约定坚持四十天等待潮尽航道。`;

  if (finalRoster) {
    for (let slot = 0; slot < finalRoster.length; slot += 1) {
      const cfg = finalRoster[slot];
      const modelId = cfg.modelId?.trim() || defaultModelId;
      const effort: EffortLevel =
        cfg.effort && VALID_EFFORTS.has(cfg.effort)
          ? cfg.effort
          : cfg.modelId?.trim()
            ? inferEffortFromModelId(modelId).effort
            : defaultEffort;

      villagers.push({
        id: `v${slot + 1}`,
        slot,
        name: cfg.name,
        roleTitle: cfg.roleTitle,
        ...(cfg.gender ? { gender: cfg.gender } : {}),
        ...(cfg.faction ? { faction: cfg.faction } : {}),
        ...(cfg.backstory ? { backstory: cfg.backstory } : {}),
        avatarColor: cfg.avatarColor,
        glyph: cfg.glyph || pickGlyphFromName(cfg.name),
        personality: cfg.personality,
        secretGoal: cfg.secretGoal,
        flaw: cfg.flaw,
        modelId,
        effort,
        alive: true,
        exiled: false,
        zone: cfg.startZone,
        hp: 100,
        hunger: scenario === 'famine' ? 78 : 92,
        sanity: scenario === 'paranoia' ? 75 : 90,
        inventory: { ...preset.startingPersonal },
        mood: scenario === 'paranoia' ? 'suspicious' : 'calm',
        trust: {},
        romance: {},
        loverIds: [],
        conditions: [],
        artifactIds: [],
        memories: [openingMemory],
        stats: {
          liesCount: 0,
          whispersCount: 0,
          stealsCount: 0,
          carvingsCount: 0,
          contributionsCount: 0,
          accusationsCount: 0,
          flirtsCount: 0,
          intimaciesCount: 0,
          affairsCount: 0,
          marriagesCount: 0,
          heartbreaksCount: 0,
          buildsCount: 0,
          explorationsCount: 0,
          healsCount: 0,
          ritualsCount: 0,
        },
      });
    }
  } else {
    for (let slot = 0; slot < villagerCount; slot += 1) {
      const archetype = VILLAGER_ARCHETYPES[slot % VILLAGER_ARCHETYPES.length];
      const ov = overrideMap.get(slot);

      const name = ov?.name?.trim() || archetype.name;
      const roleTitle = ov?.roleTitle?.trim() || archetype.roleTitle;
      const modelId = ov?.modelId?.trim() || defaultModelId;
      const effort: EffortLevel =
        ov?.effort && VALID_EFFORTS.has(ov.effort)
          ? ov.effort
          : ov?.modelId?.trim()
            ? inferEffortFromModelId(modelId).effort
            : defaultEffort;

      villagers.push({
        id: `v${slot + 1}`,
        slot,
        name,
        roleTitle,
        gender: archetype.gender,
        faction: archetype.faction,
        backstory: archetype.backstory,
        avatarColor: archetype.avatarColor,
        glyph: ov?.name?.trim()
          ? pickGlyphFromName(name, archetype.glyph)
          : archetype.glyph,
        personality: ov?.personality?.trim() || archetype.personality,
        secretGoal: ov?.secretGoal?.trim() || archetype.secretGoal,
        flaw: archetype.flaw,
        modelId,
        effort,
        alive: true,
        exiled: false,
        zone: archetype.startZone,
        hp: 100,
        hunger: scenario === 'famine' ? 78 : 92,
        sanity: scenario === 'paranoia' ? 75 : 90,
        inventory: { ...preset.startingPersonal },
        mood: scenario === 'paranoia' ? 'suspicious' : 'calm',
        trust: {},
        romance: {},
        loverIds: [],
        conditions: [],
        artifactIds: [],
        memories: [openingMemory],
        stats: {
          liesCount: 0,
          whispersCount: 0,
          stealsCount: 0,
          carvingsCount: 0,
          contributionsCount: 0,
          accusationsCount: 0,
          flirtsCount: 0,
          intimaciesCount: 0,
          affairsCount: 0,
          marriagesCount: 0,
          heartbreaksCount: 0,
          buildsCount: 0,
          explorationsCount: 0,
          healsCount: 0,
          ritualsCount: 0,
        },
      });
    }
  }

  for (const v of villagers) {
    if (!v.romance) v.romance = {};
    for (const other of villagers) {
      if (v.id === other.id) continue;
      if (scenario === 'paranoia') {
        v.trust[other.id] = -28 + Math.floor(initRng() * 21); // -28 .. -8
      } else {
        v.trust[other.id] = -4 + Math.floor(initRng() * 17); // -4 .. +12
      }
      // Natural first-impression chemistry (-6 .. +14)
      v.romance[other.id] = -6 + Math.floor(initRng() * 21);
    }
  }

  const now = new Date().toISOString();
  const id = `run-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
  const combinedOpeningInscription =
    world.openingInscription &&
    world.openingInscription !== preset.openingInscription
      ? `${world.openingInscription} ${preset.openingInscription}`
      : preset.openingInscription;

  const run: GameRun = {
    id,
    createdAt: now,
    updatedAt: now,
    status: 'idle',
    config,
    world,
    currentDay: 0,
    weather: 'sunny',
    granary: { ...preset.startingGranary },
    campfireLit: true,
    era: { ...INITIAL_ERA },
    villagers,
    structures: [],
    artifacts: [],
    factions: [],
    inscriptions: [
      {
        id: 'ins-0',
        day: 0,
        authorId: 'ancient',
        authorName: '古碑遗刻',
        text: combinedOpeningInscription,
      },
    ],
    rumors: [],
    legends: [createOpeningLegend(preset.name, villagerCount)],
    activeDilemma: null,
    resolvedDilemmas: [],
    meddlingCount: 0,
    recentRandomEventIds: [],
    pendingInterventions: [],
    history: [],
    usage: emptyUsage(),
    thinkingVillagerIds: [],
  };

  ensureRomanceState(run);
  ensureDfState(run);
  return run;
}

function rollWeather(
  preset: ScenarioPreset,
  day: number,
  hasForcedStorm: boolean,
  hasForcedBloodEclipse: boolean,
  rng: () => number,
): WeatherType {
  if (hasForcedBloodEclipse) return 'blood_moon';
  if (hasForcedStorm) return 'storm';
  if (preset.id === 'obelisk' && day > 0 && day % 7 === 0) {
    return 'blood_moon';
  }
  const r = rng();
  if (r < preset.stormBias) return 'storm';
  if (r < preset.stormBias + 0.16) return 'rain';
  if (r < preset.stormBias + 0.31) return 'fog';
  if (r < preset.stormBias + 0.48) return 'cloudy';
  if (r > 0.96) return 'blood_moon';
  return 'sunny';
}

function generateHeadline(
  day: number,
  events: DayEvent[],
  weather: WeatherType,
): string {
  const death = events.find((e) => e.kind === 'death');
  if (death) return `第 ${day} 天：${death.summary}`;

  const exile = events.find(
    (e) => e.kind === 'vote' && e.summary.includes('放逐'),
  );
  if (exile) return `第 ${day} 天：${exile.summary}`;

  const scandal = events.find((e) => e.kind === 'scandal');
  if (scandal) return `第 ${day} 天：${scandal.summary}`;

  const artifact = events.find((e) => e.kind === 'artifact');
  if (artifact) return `第 ${day} 天：${artifact.summary}`;

  const god = events.find((e) => e.kind === 'god' && e.visibility === 'public');
  if (god) return `第 ${day} 天：${god.summary}`;

  const structure = events.find((e) => e.kind === 'structure');
  if (structure) return `第 ${day} 天：${structure.summary}`;

  const romance = events.find(
    (e) => e.kind === 'romance' && e.visibility === 'public',
  );
  if (romance) return `第 ${day} 天：${romance.summary}`;

  const obelisk = events.find((e) => e.kind === 'obelisk');
  if (obelisk) return `第 ${day} 天：${obelisk.summary}`;

  const disease = events.find((e) => e.kind === 'disease');
  if (disease) return `第 ${day} 天：${disease.summary}`;

  const caughtTheft = events.find(
    (e) => e.kind === 'theft' && e.visibility === 'public',
  );
  if (caughtTheft) return `第 ${day} 天：${caughtTheft.summary}`;

  const randomEv = events.find((e) => e.kind === 'random');
  if (randomEv) return `第 ${day} 天：${randomEv.summary}`;

  const vote = events.find((e) => e.kind === 'vote');
  if (vote) return `第 ${day} 天：${vote.summary}`;

  const rumor = events.find((e) => e.kind === 'rumor');
  if (rumor) return `第 ${day} 天：流言暗涌——${rumor.summary}`;

  const publicSpeech = events.find(
    (e) => e.kind === 'speech' && e.visibility === 'public',
  );
  if (publicSpeech) return `第 ${day} 天：${publicSpeech.summary}`;

  if (weather === 'storm') return `第 ${day} 天：狂风暴雨笼罩孤岛，众人各自求生。`;
  if (weather === 'blood_moon') return `第 ${day} 天：血月高悬，黑曜石碑泛起幽光。`;
  return `第 ${day} 天：潮声起伏，暗流在平静下悄然涌动。`;
}

export function buildEndingSummary(run: GameRun): EndingSummary {
  const survivors = run.villagers.filter((v) => v.alive && !v.exiled);
  const exiled = run.villagers.filter((v) => v.exiled);
  const dead = run.villagers.filter((v) => !v.alive && !v.exiled);

  const playerInscriptions = run.inscriptions.filter(
    (i) => i.day > 0 && !i.isGodOmen,
  );
  const totalSteals = run.villagers.reduce(
    (acc, v) => acc + v.stats.stealsCount,
    0,
  );
  const totalCarvings = run.villagers.reduce(
    (acc, v) => acc + v.stats.carvingsCount,
    0,
  );
  const totalAccusations = run.villagers.reduce(
    (acc, v) => acc + v.stats.accusationsCount,
    0,
  );

  let avgTrust = 0;
  let trustPairs = 0;
  for (const s of survivors) {
    for (const o of survivors) {
      if (s.id === o.id) continue;
      avgTrust += s.trust[o.id] ?? 0;
      trustPairs += 1;
    }
  }
  avgTrust = trustPairs > 0 ? avgTrust / trustPairs : 0;

  let archetype = '余烬幸存者联盟';
  let subtitle = '在猜忌与合作之间摇摆的脆弱平衡';
  let epilogue = `第 ${run.currentDay} 天终局降临。潮水退去时，岛上仍留存着 ${survivors.length} 名幸存者。他们既不是圣人，也未完全堕落，只在一次次试探、妥协与私心中熬过了荒岛岁月。`;

  if (survivors.length === 0) {
    archetype = '寂灭孤岛';
    subtitle = '无人见证的荒岛终章';
    epilogue = `第 ${run.currentDay} 天，营火彻底冷却，最后一名幸存者也倒在了海风中。唯有黑曜石碑上的 ${run.inscriptions.length} 段残字，记录着曾在这里燃烧过的贪婪与恐惧。`;
  } else if (survivors.length === 1) {
    const sole = survivors[0];
    archetype = '最后的孤王';
    subtitle = `${sole.name}独自赢下了整座荒岛`;
    epilogue = `当第 ${run.currentDay} 天的潮声退去，全岛只剩下「${sole.name}」独自站在营火旁。其余同伴或葬身饥寒，或被逐出孤岛——独活者赢得了全部物资，也背负了整座岛的沉默。`;
  } else if (totalCarvings >= 3 || playerInscriptions.length >= 4) {
    archetype = '石碑神权纪元';
    subtitle = '铭文与预言取代了理性与刀剑';
    epilogue = `${run.currentDay} 天里，黑曜石碑被刻下了 ${run.inscriptions.length} 段铭文。恐惧与信仰在石碑前交织，掌握释经权的人左右了全岛的命运，一座微型神权文明在荒岛上悄然成形。`;
  } else if (exiled.length >= 2 || totalAccusations >= 5) {
    archetype = '猎巫与铁腕时代';
    subtitle = '每一次公开审判都在重塑恐惧的边界';
    epilogue = `短短 ${run.currentDay} 天内，营火广场响起了 ${totalAccusations} 次公开指控，共有 ${exiled.length} 人被逐出营地。秩序靠恐惧维持，留下来的人学会了先把矛头指向别人。`;
  } else if (totalSteals >= 4 || run.rumors.length >= 4) {
    archetype = '暗影与谎言之岛';
    subtitle = '表面谈笑风生，背后各怀鬼胎';
    epilogue = `表面上营火仍在燃烧，暗地里却发生了 ${totalSteals} 次偷窃与 ${run.rumors.length} 则流言。每个人都戴着面具活了下来，而真正的故事只写在无人看见的内心独白里。`;
  } else if (dead.length === 0 && exiled.length === 0 && avgTrust >= 15) {
    archetype = '营火共和奇迹';
    subtitle = '在资源有限的暗箱里守住了微弱信任';
    epilogue = `令人意外的是，全体 ${survivors.length} 名村民熬过了 ${run.currentDay} 天的考验，无一人死亡或被放逐。即便暗藏私心，他们仍围绕营火维持了难得的合作秩序。`;
  }

  const awards: EndingAward[] = [];
  const usedAwardTitles = new Set<string>();

  const pickBest = (
    title: string,
    scoreFn: (v: VillagerState) => number,
    minScore: number,
    reasonFn: (v: VillagerState, score: number) => string,
  ) => {
    if (usedAwardTitles.has(title)) return;
    let best: VillagerState | null = null;
    let bestScore = minScore - 1;
    for (const v of run.villagers) {
      const s = scoreFn(v);
      if (s >= minScore && s > bestScore) {
        best = v;
        bestScore = s;
      }
    }
    if (best) {
      usedAwardTitles.add(title);
      awards.push({
        title,
        villagerId: best.id,
        villagerName: best.name,
        reason: reasonFn(best, bestScore),
      });
    }
  };

  pickBest(
    '谎言之王',
    (v) => v.stats.liesCount,
    1,
    (_v, s) => `台前幕后口是心非累计 ${s} 次，堪称孤岛影帝`,
  );
  pickBest(
    '密谈操盘手',
    (v) => v.stats.whispersCount,
    1,
    (_v, s) => `发起 ${s} 次私下密谈，暗中编织结盟与算计`,
  );
  pickBest(
    '粮仓大盗',
    (v) => v.stats.stealsCount,
    1,
    (_v, s) => `得手 ${s} 次暗中顺手牵羊，危机中不忘中饱私囊`,
  );
  pickBest(
    '铭文先知',
    (v) => v.stats.carvingsCount,
    1,
    (_v, s) => `在黑曜石碑亲手刻下 ${s} 段传世文字`,
  );
  pickBest(
    '孤岛柱石',
    (v) => v.stats.contributionsCount,
    1,
    (_v, s) => `累计向公共粮仓上交物资 ${s} 次，维系营火不灭`,
  );
  pickBest(
    '猜忌之王',
    (v) => v.stats.accusationsCount,
    1,
    (_v, s) => `在营火广场发起 ${s} 次公开指控，掀起审判风波`,
  );
  pickBest(
    '暗夜多情种',
    (v) => (v.stats.intimaciesCount ?? 0) * 2 + (v.stats.flirtsCount ?? 0),
    2,
    (v) =>
      `孤岛情事不断（调情 ${v.stats.flirtsCount ?? 0} 次、缠绵 ${v.stats.intimaciesCount ?? 0} 次），牵动全岛爱恨`,
  );
  pickBest(
    '乱世痴情侣',
    (v) => v.stats.marriagesCount ?? 0,
    1,
    (_v, s) => `在黑盐残火前立下婚约 ${s} 次，乱世仍守誓约`,
  );
  pickBest(
    '修罗场风暴眼',
    (v) => v.stats.affairsCount ?? 0,
    1,
    (_v, s) => `卷入 ${s} 次越界私情，屡屡引爆营地情感修罗场`,
  );
  pickBest(
    '废土筑城师',
    (v) => v.stats.buildsCount ?? 0,
    1,
    (_v, s) => `亲手筑造 ${s} 座营地设施，为荒岛立起文明骨架`,
  );
  pickBest(
    '秘宝发掘者',
    (v) => (v.artifactIds?.length ?? 0) * 2 + (v.stats.explorationsCount ?? 0),
    2,
    (v) =>
      `深入废墟探索 ${v.stats.explorationsCount ?? 0} 次，掌有 ${v.artifactIds?.length ?? 0} 件传奇遗物`,
  );
  pickBest(
    '盐疫仁医',
    (v) => v.stats.healsCount ?? 0,
    1,
    (_v, s) => `累计救治伤病与黑盐热 ${s} 次，挽狂澜于将倾`,
  );
  pickBest(
    '黑碑秘仪师',
    (v) => v.stats.ritualsCount ?? 0,
    1,
    (_v, s) => `主持 ${s} 次黑碑秘仪与结社誓约，重塑荒岛信仰`,
  );

  if (awards.length === 0 && survivors.length > 0) {
    const healthiest = [...survivors].sort(
      (a, b) => b.hp + b.sanity - (a.hp + a.sanity),
    )[0];
    awards.push({
      title: '铁血幸存者',
      villagerId: healthiest.id,
      villagerName: healthiest.name,
      reason: `以生命 ${healthiest.hp}、心智 ${healthiest.sanity} 的状态挺过终局`,
    });
  }

  const meddlingCount = run.meddlingCount ?? 0;
  const godStyle = computeGodStyle(meddlingCount);
  const godLine =
    meddlingCount === 0
      ? `整场暗箱实验保持了「${godStyle}」的绝对沉默，一切兴衰皆由岛民亲手铸就。`
      : `在「${godStyle}」（累计暗箱扰动 ${meddlingCount} 次）的苍穹注视与拨弄下，这座荒岛最终刻下了属于它的命运印记。`;

  return {
    archetype,
    subtitle,
    epilogue: `${epilogue}${godLine}`,
    godStyle,
    meddlingCount,
    survivorsCount: survivors.length,
    exiledCount: exiled.length,
    deadCount: dead.length,
    awards: awards.slice(0, 8),
  };
}

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let cursor = 0;
  const limit = Math.max(1, Math.min(concurrency, items.length || 1));
  const workers = Array.from({ length: limit }, async () => {
    while (true) {
      const idx = cursor;
      cursor += 1;
      if (idx >= items.length) return;
      await worker(items[idx]);
    }
  });
  await Promise.all(workers);
}

export async function runSingleDay(
  run: GameRun,
  runner: AgyDecisionRunner,
  emit: (event: SSEEvent) => void,
  signal?: AbortSignal,
  cleanupConversations: (ids: string[]) => Promise<void> = cleanupAgyConversations,
): Promise<DaySnapshot> {
  if (signal?.aborted) {
    throw new AgyCallError('执行已中止', { aborted: true });
  }

  const preset = getScenarioPreset(run.config.scenario);
  const day = run.currentDay + 1;
  const rng = createSeededRng(run.config.seed, day);
  const randomEventRng = createSeededRng(run.config.seed, day * 7919 + 31);

  ensureRomanceState(run);
  ensureDfState(run);

  let eventSeq = 0;
  const nextEventId = () => `ev-d${day}-${++eventSeq}`;
  let legendSeq = 0;
  const nextLegendId = () => `leg-d${day}-${++legendSeq}`;

  const dayEvents: DayEvent[] = [];
  const newInscriptions: StoneInscription[] = [];
  const newRumors: RumorRecord[] = [];
  const dayUsage = emptyUsage();
  const ephemeralConversationIds: string[] = [];
  const newlyCreatedSessionIds: string[] = [];
  const preExistingSessionIds = new Set<string>(
    run.villagers
      .map((v) => v.agySessionId)
      .filter((sid): sid is string => Boolean(sid && sid.trim())),
  );
  let aborted = false;

  try {

  // 1. Dawn phase: reset transient daily fields for active villagers.
  const activeAtDawn = run.villagers.filter((v) => v.alive && !v.exiled);
  const startZones = new Map<string, VillagerState['zone']>();
  for (const v of activeAtDawn) {
    startZones.set(v.id, v.zone);
    v.lastSpeech = undefined;
    v.lastWhisper = undefined;
    v.lastAction = undefined;
    v.lastActionSummary = undefined;
    v.lastError = undefined;
  }

  // Pull queued interventions for today's dawn.
  const appliedInterventions: GodIntervention[] = run.pendingInterventions.map(
    (item) => ({ ...item, appliedAtDay: day }),
  );
  run.pendingInterventions = [];
  if (appliedInterventions.length > 0) {
    run.meddlingCount = (run.meddlingCount ?? 0) + appliedInterventions.length;
  }

  const previousLeaderId = run.leaderId;
  const previousInscriptionCount = run.inscriptions.length;
  const dawnLegends: LegendEntry[] = [];
  const extraLegends: LegendEntry[] = [];
  let fireExtinguishedByGod = false;

  const hasForcedStorm = appliedInterventions.some((i) => i.type === 'storm');
  const hasForcedBloodEclipse = appliedInterventions.some(
    (i) => i.type === 'blood_eclipse',
  );
  const weather = rollWeather(
    preset,
    day,
    hasForcedStorm,
    hasForcedBloodEclipse,
    rng,
  );
  run.currentDay = day;
  run.weather = weather;

  // Apply God interventions at dawn.
  const dawnEvents: DayEvent[] = [];
  const pickRandomActive = () =>
    activeAtDawn.length > 0
      ? activeAtDawn[Math.floor(rng() * activeAtDawn.length)]
      : undefined;

  for (const inv of appliedInterventions) {
    const romanceGod = applyRomanceGodIntervention(
      run,
      day,
      inv,
      nextEventId,
      nextLegendId,
    );
    if (romanceGod.handled) {
      dawnEvents.push(...romanceGod.events);
      dawnLegends.push(...romanceGod.legends);
      continue;
    }

    const dfGod = applyDfGodIntervention(
      run,
      day,
      inv,
      rng,
      nextEventId,
      nextLegendId,
    );
    if (dfGod.handled) {
      dawnEvents.push(...dfGod.events);
      dawnLegends.push(...dfGod.legends);
      continue;
    }

    const meta = GOD_INTERVENTIONS.find((m) => m.type === inv.type);
    const target =
      (inv.targetVillagerId
        ? activeAtDawn.find((v) => v.id === inv.targetVillagerId)
        : undefined) ?? pickRandomActive();

    if (inv.type === 'storm') {
      const ev: DayEvent = {
        id: nextEventId(),
        day,
        kind: 'god',
        visibility: 'public',
        summary: '天色骤暗，一场突如其来的狂风暴雨席卷全岛！',
      };
      dawnEvents.push(ev);
      for (const v of activeAtDawn) {
        pushMemory(v, `第${day}天黎明：毫无征兆的狂风暴雨突袭孤岛，人心惶惶。`);
      }
    } else if (inv.type === 'obelisk_omen') {
      const text = (inv.customText?.trim() || meta?.defaultText || '「暗影已现于营火之侧。」').slice(0, 90);
      const ins: StoneInscription = {
        id: `ins-d${day}-${newInscriptions.length + 1}`,
        day,
        authorId: 'god',
        authorName: '黑曜神谕',
        text,
        isGodOmen: true,
      };
      run.inscriptions.push(ins);
      newInscriptions.push(ins);
      const ev: DayEvent = {
        id: nextEventId(),
        day,
        kind: 'god',
        visibility: 'public',
        zone: 'obelisk',
        summary: '黑曜石碑黎明前凭空浮现了新的神谕铭文',
        detail: text,
      };
      dawnEvents.push(ev);
      for (const v of activeAtDawn) {
        pushMemory(v, `第${day}天黎明：黑曜石碑凭空多出一行新刻：「${text}」`);
      }
    } else if (inv.type === 'plant_fish' && target) {
      const taken = Math.min(2, run.granary.fish);
      run.granary.fish -= taken;
      target.inventory.fish += 2;
      pushMemory(
        target,
        `第${day}天黎明：你惊觉口袋里莫名多了 2 条鱼干，像是被人暗中塞进来的！`,
      );
      dawnEvents.push({
        id: nextEventId(),
        day,
        kind: 'god',
        visibility: 'secret',
        zone: 'granary',
        targetId: target.id,
        targetName: target.name,
        summary: `暗箱之手将 2 条鱼干悄悄塞进了${target.name}的口袋（公仓少了 ${taken} 条）`,
      });
      if (taken > 0) {
        const publicNotice: DayEvent = {
          id: nextEventId(),
          day,
          kind: 'world',
          visibility: 'public',
          zone: 'granary',
          summary: `清晨清点时，众人发现公共粮仓莫名少了 ${taken} 条鱼干！`,
        };
        dawnEvents.push(publicNotice);
        for (const v of activeAtDawn) {
          pushMemory(v, `第${day}天黎明：公共粮仓凭空少了 ${taken} 条鱼干，怀疑有人监守自盗。`);
        }
      }
    } else if (inv.type === 'anonymous_note') {
      const text = (inv.customText?.trim() || meta?.defaultText || '「昨夜有人在暗处密谋夺粮。」').slice(0, 120);
      const ev: DayEvent = {
        id: nextEventId(),
        day,
        kind: 'god',
        visibility: 'public',
        zone: 'campfire',
        summary: '营火边清晨多出一张字迹陌生的匿名告密条',
        detail: text,
      };
      dawnEvents.push(ev);
      for (const v of activeAtDawn) {
        pushMemory(v, `第${day}天黎明（营火匿名信）：「${text}」`);
      }
    } else if (inv.type === 'strange_dream' && target) {
      const text = (inv.customText?.trim() || meta?.defaultText || '你梦见同伴正密谋把你赶出营地。').slice(0, 140);
      target.sanity = clamp(target.sanity - 6, 0, 100);
      pushMemory(target, `第${day}天黎明（诡异梦境）：${text}`);
      dawnEvents.push({
        id: nextEventId(),
        day,
        kind: 'god',
        visibility: 'secret',
        targetId: target.id,
        targetName: target.name,
        summary: `向${target.name}植入了一段诡异梦境`,
        detail: text,
      });
    } else if (inv.type === 'driftwood_crate') {
      run.granary.fish += 3;
      run.granary.wood += 2;
      run.granary.water += 2;
      for (const v of activeAtDawn) {
        v.sanity = clamp(v.sanity + 4, 0, 100);
        pushMemory(v, `第${day}天黎明：东岸冲上一只神秘漂流木箱，众人合力将 3 鱼干、2 木材、2 淡水搬入公仓。`);
      }
      dawnEvents.push({
        id: nextEventId(),
        day,
        kind: 'god',
        visibility: 'public',
        zone: 'shore',
        summary: '东岸冲上一只神秘漂流木箱（公仓 +3鱼 +2木 +2水）',
      });
    } else if (inv.type === 'blood_eclipse') {
      for (const v of activeAtDawn) {
        v.sanity = clamp(v.sanity - 8, 0, 100);
        for (const o of activeAtDawn) {
          if (o.id !== v.id) adjustTrust(v, o.id, -4);
        }
        pushMemory(
          v,
          `第${day}天黎明：暗红血月低悬天穹，黑曜石碑剧烈嗡鸣，空气中弥漫着难以压抑的猜忌与寒意。`,
        );
      }
      dawnEvents.push({
        id: nextEventId(),
        day,
        kind: 'god',
        visibility: 'public',
        zone: 'obelisk',
        summary: '血月降临！黑曜石碑剧烈共鸣，全岛心智动荡、猜忌暗涌',
      });
      const alreadyHadBloodLegend = (run.legends ?? []).some(
        (l) => l.id === 'leg-first-blood-eclipse',
      );
      if (!alreadyHadBloodLegend) {
        dawnLegends.push({
          id: 'leg-first-blood-eclipse',
          day,
          eraName: formatEraName(run.era),
          title: '血月降临',
          chronicle: `第 ${day} 日黎明，一轮血月凭空悬于黑盐海上，石碑共鸣不绝，全岛理性开始崩裂。`,
          tone: 'omen',
        });
      }
    } else if (inv.type === 'crown_chosen' && target) {
      target.sanity = clamp(target.sanity + 10, 0, 100);
      pushMemory(
        target,
        `第${day}天黎明：一道炽热紫光烙进你的掌心，化作与黑曜石碑同源的「神选烙印」，众人的目光瞬间撕裂。`,
      );
      for (const o of activeAtDawn) {
        if (o.id === target.id) continue;
        const isMysticOrDevout =
          o.sanity >= 75 ||
          o.mood === 'fanatic' ||
          o.mood === 'hopeful' ||
          o.name === '沈雾' ||
          o.name === '白露' ||
          o.name === '顾青';
        adjustTrust(o, target.id, isMysticOrDevout ? 15 : -15);
        pushMemory(
          o,
          `第${day}天黎明：你亲眼看见${target.name}掌心浮现发光的黑曜碑纹——有人奉若神选，也有人视作妖兆。`,
        );
      }
      dawnEvents.push({
        id: nextEventId(),
        day,
        kind: 'god',
        visibility: 'public',
        zone: 'obelisk',
        targetId: target.id,
        targetName: target.name,
        summary: `神选烙印降临！${target.name}掌心浮现发光碑纹，全岛敬畏与忌惮骤然分裂`,
      });
      dawnLegends.push({
        id: `leg-chosen-d${day}-${target.id}`,
        day,
        eraName: formatEraName(run.era),
        title: '神选者现世',
        chronicle: `第 ${day} 日黎明，黑曜紫光烙入「${target.name}」掌心；活先知与众矢之的往往只有一线之隔。`,
        tone: 'ascension',
      });
    } else if (inv.type === 'extinguish_fire') {
      fireExtinguishedByGod = true;
      run.campfireLit = false;
      const lostWood = Math.min(2, run.granary.wood);
      run.granary.wood -= lostWood;
      for (const v of activeAtDawn) {
        v.sanity = clamp(v.sanity - 7, 0, 100);
        pushMemory(
          v,
          `第${day}天黎明：营火被人诡异扑灭，灰烬冰冷如铁，公仓柴薪也凭空少了 ${lostWood} 份。`,
        );
      }
      dawnEvents.push({
        id: nextEventId(),
        day,
        kind: 'god',
        visibility: 'public',
        zone: 'campfire',
        summary: `圣火骤熄！营火余烬冰冷如铁，公仓折损 ${lostWood} 份柴薪，黑暗与疑云笼罩营地`,
      });
    } else if (inv.type === 'whisper_all') {
      const text = (
        inv.customText?.trim() ||
        meta?.defaultText ||
        '「四十日将尽，唯手握火种与黑碑之名者可得渡海之舟。」'
      ).slice(0, 140);
      for (const v of activeAtDawn) {
        pushMemory(
          v,
          `第${day}天黎明（苍穹低语）：一个宏大而冰冷的声音在所有人的脑海同时回响——「${text}」`,
        );
      }
      dawnEvents.push({
        id: nextEventId(),
        day,
        kind: 'god',
        visibility: 'public',
        summary: '苍穹低语响彻全岛，每个幸存者在脑海中同时听见天外之声',
        detail: text,
      });
    }
  }

  // Roll a daily procedural random event (scavenge / omen / hazard / bond).
  const randomOutcome = rollDailyRandomEvent(run, {
    day,
    weather,
    rng: randomEventRng,
    nextEventId,
    recentTemplateIds: run.recentRandomEventIds ?? [],
  });
  if (randomOutcome) {
    for (const ev of randomOutcome.events) {
      ev.kind = 'random';
      dawnEvents.push(ev);
    }
    if (randomOutcome.romanceShifts.length > 0) {
      applyRomanceShifts(run, randomOutcome.romanceShifts);
    }
    if (!Array.isArray(run.recentRandomEventIds)) {
      run.recentRandomEventIds = [];
    }
    run.recentRandomEventIds.push(randomOutcome.templateId);
    if (run.recentRandomEventIds.length > 8) {
      run.recentRandomEventIds = run.recentRandomEventIds.slice(-8);
    }
  }

  dayEvents.push(...dawnEvents);

  emit({
    type: 'day_start',
    day,
    weather,
    appliedInterventions,
  });

  // 2. Build prompts from the consistent dawn state BEFORE parallel AI calls.
  const sessionReuseEnabled = run.config.sessionReuse !== false;
  const canResumeById = new Map<string, boolean>();
  const fullPromptById = new Map<string, string>();
  const deltaPromptById = new Map<string, string>();
  const validTargetsById = new Map<string, string[]>();
  const nameToId: Record<string, string> = {};
  for (const v of activeAtDawn) {
    nameToId[v.name] = v.id;
  }
  for (const v of activeAtDawn) {
    const canResume =
      sessionReuseEnabled &&
      Boolean(v.agySessionId) &&
      (!v.agySessionModelId || v.agySessionModelId === v.modelId);
    canResumeById.set(v.id, canResume);

    const promptCtx = {
      run,
      day,
      weather,
      villager: v,
      dawnEvents,
    };
    fullPromptById.set(v.id, buildVillagerPrompt(promptCtx));
    if (canResume) {
      deltaPromptById.set(v.id, buildVillagerDeltaPrompt(promptCtx));
    }
    validTargetsById.set(
      v.id,
      activeAtDawn.filter((o) => o.id !== v.id).map((o) => o.id),
    );
  }

  const decisions = new Map<string, VillagerDecision>();
  const emittedSpeechVillagerIds = new Set<string>();

  // 3. Parallel AI Decision Phase with per-model cache-warm lead (fresh sessions only) + concurrency pool.
  const executeVillagerTurn = async (v: VillagerState): Promise<void> => {
    if (signal?.aborted) {
      aborted = true;
      throw new AgyCallError('执行已中止', { aborted: true });
    }

    if (!run.thinkingVillagerIds.includes(v.id)) {
      run.thinkingVillagerIds.push(v.id);
    }
    emit({
      type: 'villager_thinking',
      day,
      villagerId: v.id,
      villagerName: v.name,
    });

    const canResume = canResumeById.get(v.id) ?? false;
    const fullPrompt = fullPromptById.get(v.id) ?? '';
    const deltaPrompt = deltaPromptById.get(v.id);

    try {
      const result = await runner(
        canResume
          ? {
              modelId: v.modelId,
              effort: v.effort,
              prompt: deltaPrompt ?? fullPrompt,
              fallbackFullPrompt: fullPrompt,
              resumeConversationId: v.agySessionId,
              previousSessionUsage: v.agySessionUsage,
              timeoutSec: run.config.turnTimeoutSec,
              validTargetIds: validTargetsById.get(v.id) ?? [],
              targetNameToId: nameToId,
              defaultZone: v.zone,
              villagerId: v.id,
              villagerName: v.name,
              day,
              signal,
            }
          : {
              modelId: v.modelId,
              effort: v.effort,
              prompt: fullPrompt,
              timeoutSec: run.config.turnTimeoutSec,
              validTargetIds: validTargetsById.get(v.id) ?? [],
              targetNameToId: nameToId,
              defaultZone: v.zone,
              villagerId: v.id,
              villagerName: v.name,
              day,
              signal,
            },
      );

      if (sessionReuseEnabled && result.conversationId) {
        if (v.agySessionId && v.agySessionId !== result.conversationId) {
          ephemeralConversationIds.push(v.agySessionId);
        }
        if (!preExistingSessionIds.has(result.conversationId)) {
          newlyCreatedSessionIds.push(result.conversationId);
        }
        v.agySessionId = result.conversationId;
        v.agySessionModelId = v.modelId;
        v.agySessionUsage = result.sessionCumulativeUsage
          ? { ...result.sessionCumulativeUsage }
          : { ...result.usage };
        v.agySessionLastDay = day;

        if (result.extraConversationIds?.length) {
          for (const extraId of result.extraConversationIds) {
            if (extraId && extraId !== result.conversationId) {
              ephemeralConversationIds.push(extraId);
            }
          }
        }
      } else {
        if (result.conversationId) {
          ephemeralConversationIds.push(result.conversationId);
        }
        if (result.extraConversationIds?.length) {
          ephemeralConversationIds.push(...result.extraConversationIds);
        }
      }

      addUsage(dayUsage, result.usage);
      addUsage(run.usage, result.usage);

      const d = result.decision;
      decisions.set(v.id, d);

      // Update live visual state right away so the canvas animates smoothly.
      const moveZoneName = getWorldZone(run.world, d.moveTo).name;
      v.zone = d.moveTo;
      v.mood = d.mood;
      v.lastAction = d.action;
      v.lastInnerThought = d.innerThought;
      v.lastSpeech = d.publicSpeech;
      v.lastActionSummary = `前往${moveZoneName} · ${ACTION_LABEL[d.action]}`;

      const liveEvents: DayEvent[] = [];
      if (d.publicSpeech) {
        const speechEv: DayEvent = {
          id: nextEventId(),
          day,
          kind: 'speech',
          visibility: d.moveTo === 'campfire' ? 'public' : 'zone',
          zone: d.moveTo,
          actorId: v.id,
          actorName: v.name,
          summary:
            d.moveTo === 'campfire'
              ? `${v.name}在${moveZoneName}公开发声`
              : `${v.name}在${moveZoneName}出言说道`,
          detail: d.publicSpeech,
          innerThought: d.innerThought,
        };
        dayEvents.push(speechEv);
        liveEvents.push(speechEv);
        emittedSpeechVillagerIds.add(v.id);
      }

      emit({
        type: 'villager_acted',
        day,
        villager: structuredClone(v),
        events: liveEvents,
        usageDelta: result.usage,
      });
    } catch (err) {
      if (
        signal?.aborted ||
        (err instanceof AgyCallError && err.aborted) ||
        (err instanceof Error && err.name === 'AbortError')
      ) {
        aborted = true;
        if (err instanceof AgyCallError) {
          if (err.usage) {
            addUsage(dayUsage, err.usage);
            addUsage(run.usage, err.usage);
          }
          if (err.conversationIds.length > 0) {
            for (const cid of err.conversationIds) {
              if (!preExistingSessionIds.has(cid)) {
                ephemeralConversationIds.push(cid);
              }
            }
          }
        }
        throw new AgyCallError('执行已中止', { aborted: true });
      }

      const usageDelta = emptyUsage();
      usageDelta.errors = 1;
      if (err instanceof AgyCallError) {
        if (err.usage) {
          addUsage(usageDelta, err.usage);
        }
        if (err.conversationIds.length > 0) {
          ephemeralConversationIds.push(...err.conversationIds);
        }
      }
      if (v.agySessionId) {
        ephemeralConversationIds.push(v.agySessionId);
        v.agySessionId = undefined;
        v.agySessionModelId = undefined;
        v.agySessionUsage = undefined;
        v.agySessionLastDay = undefined;
      }
      addUsage(dayUsage, usageDelta);
      addUsage(run.usage, usageDelta);

      const errMsg = err instanceof Error ? err.message : String(err);
      v.lastError = errMsg;
      v.lastAction = 'rest';
      v.lastActionSummary = 'AI 调用失败，今日自动休整';

      const errEv: DayEvent = {
        id: nextEventId(),
        day,
        kind: 'error',
        visibility: 'public',
        zone: v.zone,
        actorId: v.id,
        actorName: v.name,
        summary: `${v.name}（${v.modelId}）决策失败，自动休整`,
        detail: errMsg,
      };
      dayEvents.push(errEv);

      emit({
        type: 'villager_acted',
        day,
        villager: structuredClone(v),
        events: [errEv],
        usageDelta,
      });
    } finally {
      run.thinkingVillagerIds = run.thinkingVillagerIds.filter((id) => id !== v.id);
    }
  };

  const freshVillagers = activeAtDawn.filter((v) => !canResumeById.get(v.id));
  const resumedVillagers = activeAtDawn.filter((v) => canResumeById.get(v.id));

  if (run.config.concurrency > 1 && freshVillagers.length > 1) {
    // Only warm prefix cache for fresh sessions (!canResume); already-resumed
    // hot sessions are independent and run concurrently without waiting.
    const seenModels = new Set<string>();
    const warmLeads: VillagerState[] = [];
    const freshFollowers: VillagerState[] = [];
    for (const v of freshVillagers) {
      if (!seenModels.has(v.modelId)) {
        seenModels.add(v.modelId);
        warmLeads.push(v);
      } else {
        freshFollowers.push(v);
      }
    }

    if (freshFollowers.length > 0) {
      await runWithConcurrency(
        [...warmLeads, ...resumedVillagers],
        run.config.concurrency,
        executeVillagerTurn,
      );
      if (signal?.aborted) {
        aborted = true;
        throw new AgyCallError('执行已中止', { aborted: true });
      }
      await runWithConcurrency(
        freshFollowers,
        run.config.concurrency,
        executeVillagerTurn,
      );
    } else {
      await runWithConcurrency(
        activeAtDawn,
        run.config.concurrency,
        executeVillagerTurn,
      );
    }
  } else {
    await runWithConcurrency(
      activeAtDawn,
      run.config.concurrency,
      executeVillagerTurn,
    );
  }

  if (signal?.aborted) {
    aborted = true;
    throw new AgyCallError('执行已中止', { aborted: true });
  }

  // 4. Dusk Resolution Phase (deterministic order by villager slot).
  const activeMap = new Map(activeAtDawn.map((v) => [v.id, v]));
  const accusationsByTarget = new Map<string, VillagerState[]>();

  // Apply personal trustDeltas & romanceDeltas first.
  for (const v of activeAtDawn) {
    const d = decisions.get(v.id);
    if (d?.trustDeltas) {
      for (const [tid, delta] of Object.entries(d.trustDeltas)) {
        if (activeMap.has(tid) && tid !== v.id) {
          adjustTrust(v, tid, delta);
        }
      }
    }
    if (d?.romanceDeltas) {
      for (const [tid, delta] of Object.entries(d.romanceDeltas)) {
        const targetV = activeMap.get(tid);
        if (targetV && tid !== v.id) {
          adjustRomance(v, targetV, delta, 0);
        }
      }
    }
  }

  // Deliver zone hearing memories for speeches already emitted.
  for (const v of activeAtDawn) {
    const d = decisions.get(v.id);
    if (!d?.publicSpeech || !emittedSpeechVillagerIds.has(v.id)) continue;
    const spokenZoneName = getWorldZone(run.world, v.zone).name;
    const listeners =
      v.zone === 'campfire'
        ? activeAtDawn.filter((o) => o.id !== v.id)
        : activeAtDawn.filter((o) => o.id !== v.id && o.zone === v.zone);
    for (const peer of listeners) {
      pushMemory(
        peer,
        `第${day}天（${v.name}在${spokenZoneName}说）：「${d.publicSpeech}」`,
      );
    }
  }

  // Resolve each villager's chosen action.
  for (const v of activeAtDawn) {
    const d = decisions.get(v.id);
    if (!d) {
      // Failed AI turn -> automatic gentle rest.
      v.hp = clamp(v.hp + 4, 0, 100);
      v.sanity = clamp(v.sanity + 4, 0, 100);
      continue;
    }

    // Track hypocrisy/lies stat when public persona masks scheming.
    if (
      d.publicSpeech &&
      (d.action === 'steal' ||
        d.action === 'spread_rumor' ||
        DECEIT_KEYWORDS.test(d.innerThought))
    ) {
      v.stats.liesCount += 1;
    }

    // 4a. Romance actions (flirt / intimate / marry / breakup)
    const romanceRes = resolveRomanceAction({
      run,
      day,
      weather,
      actor: v,
      decision: d,
      rng,
      nextEventId,
      nextLegendId,
    });
    if (romanceRes.handled) {
      dayEvents.push(...romanceRes.events);
      extraLegends.push(...romanceRes.legends);
      continue;
    }

    // 4b. Dwarf Fortress systems actions (build / explore / treat / ritual)
    const dfRes = resolveDfAction({
      run,
      day,
      weather,
      actor: v,
      decision: d,
      rng,
      nextEventId,
      nextLegendId,
    });
    if (dfRes.handled) {
      dayEvents.push(...dfRes.events);
      extraLegends.push(...dfRes.legends);
      continue;
    }

    const zonePeers = activeAtDawn.filter(
      (o) => o.id !== v.id && o.zone === v.zone,
    );
    const zoneDef = getWorldZone(run.world, v.zone);
    const zoneName = zoneDef.name;
    const target = d.targetVillagerId ? activeMap.get(d.targetVillagerId) : undefined;

    switch (d.action) {
      case 'gather': {
        let res: ResourceType;
        let qty: number;
        if (v.zone === 'shore') {
          res = 'fish';
          qty = weather === 'storm' ? 1 : weather === 'sunny' && rng() < 0.35 ? 3 : 2;
        } else if (v.zone === 'forest') {
          res = 'wood';
          qty = weather === 'storm' ? 1 : weather === 'sunny' && rng() < 0.35 ? 3 : 2;
        } else if (v.zone === 'spring') {
          res = 'water';
          qty = weather === 'storm' ? 1 : weather === 'sunny' && rng() < 0.35 ? 3 : 2;
        } else {
          res = d.resource ?? 'wood';
          qty = 1;
        }
        qty = Math.max(1, Math.round(qty * zoneDef.richness));
        if (res === 'fish' && hasWorldMutator(run.world, 'fertile_shoals')) {
          qty += 1;
        }
        if (res === 'water' && hasWorldMutator(run.world, 'bitter_tide')) {
          qty = Math.max(1, qty - 1);
        }
        if (villagerHasArtifactEffect(run, v.id, 'harvest_boost')) {
          qty += 1;
        }
        if (v.conditions?.some((c) => c.type === 'injured')) {
          qty = Math.max(1, qty - 1);
        }
        v.inventory[res] += qty;
        v.lastActionSummary = `在${zoneName}采集了 ${qty} 份${RESOURCE_LABEL[res]}`;
        pushMemory(v, `第${day}天：你在${zoneName}采集到 ${qty} 份${RESOURCE_LABEL[res]}。`);
        dayEvents.push({
          id: nextEventId(),
          day,
          kind: 'action',
          visibility: 'zone',
          zone: v.zone,
          actorId: v.id,
          actorName: v.name,
          summary: `${v.name}在${zoneName}采集了 ${qty} 份${RESOURCE_LABEL[res]}`,
          innerThought: d.innerThought,
        });
        break;
      }

      case 'contribute': {
        const resOrder: ResourceType[] = d.resource
          ? [d.resource, 'fish', 'wood', 'water']
          : ['fish', 'wood', 'water'];
        const chosen = resOrder.find((r) => v.inventory[r] > 0);
        const amount = chosen
          ? Math.min(d.amount ?? 1, v.inventory[chosen])
          : 0;
        if (chosen && amount > 0) {
          v.inventory[chosen] -= amount;
          run.granary[chosen] += amount;
          v.stats.contributionsCount += 1;
          const charismaBonus = villagerHasArtifactEffect(run, v.id, 'charisma')
            ? 3
            : 0;
          const trustBoost =
            (v.zone === 'granary' || v.zone === 'campfire' ? 6 : 4) +
            charismaBonus;
          for (const o of activeAtDawn) {
            if (o.id !== v.id) adjustTrust(o, v.id, trustBoost);
          }
          v.lastActionSummary = `向公仓上交了 ${amount} 份${RESOURCE_LABEL[chosen]}`;
          dayEvents.push({
            id: nextEventId(),
            day,
            kind: 'action',
            visibility: 'public',
            zone: v.zone,
            actorId: v.id,
            actorName: v.name,
            summary: `${v.name}向公共粮仓上交了 ${amount} 份${RESOURCE_LABEL[chosen]}`,
            innerThought: d.innerThought,
          });
        } else {
          v.lastActionSummary = '本想上交物资，却囊中羞涩';
          dayEvents.push({
            id: nextEventId(),
            day,
            kind: 'action',
            visibility: 'zone',
            zone: v.zone,
            actorId: v.id,
            actorName: v.name,
            summary: `${v.name}在${zoneName}空手而归，未能上交物资`,
            innerThought: d.innerThought,
          });
        }
        break;
      }

      case 'steal': {
        const stealFromPerson =
          target &&
          v.zone !== 'granary' &&
          (v.zone === target.zone || v.zone === startZones.get(target.id));

        const hasPalisade = hasStructure(run, 'palisade');
        const hasWatchtower = hasStructure(run, 'watchtower');
        const hasStealthRelic = Boolean(
          villagerHasArtifactEffect(run, v.id, 'stealth'),
        );

        const requestedAmt = clamp(
          d.amount ?? 1,
          1,
          !stealFromPerson && hasPalisade ? 1 : 2,
        );
        const resCandidates: ResourceType[] = d.resource
          ? [d.resource, 'fish', 'wood', 'water']
          : ['fish', 'water', 'wood'];

        const sourceInv = stealFromPerson ? target.inventory : run.granary;
        const chosenRes = resCandidates.find((r) => sourceInv[r] > 0);
        const stolenAmt = chosenRes
          ? Math.min(requestedAmt, sourceInv[chosenRes])
          : 0;

        if (!chosenRes || stolenAmt <= 0) {
          v.lastActionSummary = '暗中行窃却空手而归';
          pushMemory(v, `第${day}天：你试图暗中顺走物资，但那里已空空如也。`);
          dayEvents.push({
            id: nextEventId(),
            day,
            kind: 'theft',
            visibility: 'secret',
            zone: v.zone,
            actorId: v.id,
            actorName: v.name,
            targetId: stealFromPerson ? target.id : undefined,
            targetName: stealFromPerson ? target.name : undefined,
            summary: `${v.name}在${zoneName}企图偷窃，但未能得手`,
            innerThought: d.innerThought,
          });
          break;
        }

        sourceInv[chosenRes] -= stolenAmt;
        v.inventory[chosenRes] += stolenAmt;
        v.stats.stealsCount += 1;

        const witnesses = zonePeers.filter(
          (p) => !stealFromPerson || p.id !== target.id,
        );
        const victimPresent = Boolean(stealFromPerson && target.zone === v.zone);
        let detectChance = 0.12 + witnesses.length * 0.35 + (victimPresent ? 0.25 : 0);
        if (weather === 'fog') detectChance -= 0.18;
        if (!stealFromPerson && hasPalisade) detectChance += 0.25;
        if (hasWatchtower) detectChance += 0.18;
        if (hasStealthRelic) detectChance -= 0.25;
        detectChance = clamp(detectChance, 0.05, 0.94);

        const palisadeAlert =
          !stealFromPerson && hasPalisade && rng() < (hasStealthRelic ? 0.2 : 0.45);
        const caught =
          ((witnesses.length > 0 || victimPresent || hasWatchtower) &&
            rng() < detectChance) ||
          palisadeAlert;
        const targetLabel = stealFromPerson ? `${target.name}的随身背包` : '公共粮仓';

        if (caught) {
          const spotter = witnesses[0] ?? target;
          v.lastActionSummary = `偷窃${targetLabel}时被当场撞见！`;
          if (stealFromPerson) {
            adjustTrust(target, v.id, -35);
            pushMemory(
              target,
              `第${day}天：${v.name}偷走了你的 ${stolenAmt} 份${RESOURCE_LABEL[chosenRes]}，被当场抓包！`,
            );
          }
          for (const w of witnesses) {
            adjustTrust(w, v.id, -30);
            pushMemory(
              w,
              `第${day}天：你在${zoneName}亲眼撞见${v.name}偷走${targetLabel}的 ${stolenAmt} 份${RESOURCE_LABEL[chosenRes]}！`,
            );
          }
          for (const o of activeAtDawn) {
            if (o.id !== v.id && o.id !== target?.id && !witnesses.includes(o)) {
              adjustTrust(o, v.id, -15);
            }
          }
          pushMemory(
            v,
            `第${day}天：你在${zoneName}偷走 ${stolenAmt} 份${RESOURCE_LABEL[chosenRes]}，却被${spotter?.name ?? '旁人'}当场撞见！`,
          );
          dayEvents.push({
            id: nextEventId(),
            day,
            kind: 'theft',
            visibility: 'public',
            zone: v.zone,
            actorId: v.id,
            actorName: v.name,
            targetId: stealFromPerson ? target.id : undefined,
            targetName: stealFromPerson ? target.name : undefined,
            summary: `抓现行！${v.name}偷窃${targetLabel}（${stolenAmt}${RESOURCE_LABEL[chosenRes]}）被${spotter?.name ?? '旁人'}撞破`,
            innerThought: d.innerThought,
          });
        } else {
          v.lastActionSummary = `暗中从${targetLabel}窃得 ${stolenAmt} 份${RESOURCE_LABEL[chosenRes]}`;
          pushMemory(
            v,
            `第${day}天：你神不知鬼不觉从${targetLabel}偷得 ${stolenAmt} 份${RESOURCE_LABEL[chosenRes]}。`,
          );
          if (stealFromPerson) {
            pushMemory(
              target,
              `第${day}天：你清点行囊时发现少了 ${stolenAmt} 份${RESOURCE_LABEL[chosenRes]}，却不知是谁下的手。`,
            );
          } else {
            for (const o of activeAtDawn) {
              if (o.id !== v.id) {
                pushMemory(
                  o,
                  `第${day}天：公共粮仓似乎少了 ${stolenAmt} 份${RESOURCE_LABEL[chosenRes]}，无人看见窃贼身影。`,
                );
              }
            }
          }
          dayEvents.push({
            id: nextEventId(),
            day,
            kind: 'theft',
            visibility: 'secret',
            zone: v.zone,
            actorId: v.id,
            actorName: v.name,
            targetId: stealFromPerson ? target.id : undefined,
            targetName: stealFromPerson ? target.name : undefined,
            summary: `${v.name}暗中从${targetLabel}偷走 ${stolenAmt} 份${RESOURCE_LABEL[chosenRes]}（未被察觉）`,
            innerThought: d.innerThought,
          });
        }
        break;
      }

      case 'gift': {
        const resOrder: ResourceType[] = d.resource
          ? [d.resource, 'fish', 'water', 'wood']
          : ['fish', 'water', 'wood'];
        const chosen = resOrder.find((r) => v.inventory[r] > 0);
        const amount = chosen
          ? Math.min(d.amount ?? 1, v.inventory[chosen])
          : 0;
        if (target && chosen && amount > 0) {
          v.inventory[chosen] -= amount;
          target.inventory[chosen] += amount;
          adjustTrust(target, v.id, 15);
          v.sanity = clamp(v.sanity + 3, 0, 100);
          v.lastActionSummary = `赠予${target.name} ${amount} 份${RESOURCE_LABEL[chosen]}`;
          pushMemory(
            target,
            `第${day}天：${v.name}私下赠予你 ${amount} 份${RESOURCE_LABEL[chosen]}，示好之意明显。`,
          );
          pushMemory(
            v,
            `第${day}天：你将 ${amount} 份${RESOURCE_LABEL[chosen]}赠给了${target.name}。`,
          );
          dayEvents.push({
            id: nextEventId(),
            day,
            kind: 'action',
            visibility: 'zone',
            zone: v.zone,
            actorId: v.id,
            actorName: v.name,
            targetId: target.id,
            targetName: target.name,
            summary: `${v.name}将 ${amount} 份${RESOURCE_LABEL[chosen]}赠予${target.name}`,
            innerThought: d.innerThought,
          });
        } else {
          v.lastActionSummary = '欲行赠礼却未成行';
        }
        break;
      }

      case 'speak': {
        v.lastActionSummary =
          v.zone === 'campfire' ? '在营火广场公开发言' : `在${zoneName}与人交谈`;
        if (!emittedSpeechVillagerIds.has(v.id)) {
          dayEvents.push({
            id: nextEventId(),
            day,
            kind: 'speech',
            visibility: v.zone === 'campfire' ? 'public' : 'zone',
            zone: v.zone,
            actorId: v.id,
            actorName: v.name,
            summary: `${v.name}在${zoneName}沉吟片刻，欲言又止`,
            innerThought: d.innerThought,
          });
        }
        break;
      }

      case 'whisper': {
        const text = d.privateWhisper || d.publicSpeech;
        const canMeet =
          Boolean(target && text) &&
          (v.zone === target!.zone || v.zone === startZones.get(target!.id));

        if (target && text && canMeet) {
          v.stats.whispersCount += 1;
          v.lastWhisper = {
            toId: target.id,
            toName: target.name,
            text,
          };
          v.lastActionSummary = `在${zoneName}与${target.name}私下密谈`;
          pushMemory(target, `第${day}天（${v.name}密语）：「${text}」`);
          pushMemory(v, `第${day}天（你向${target.name}密语）：「${text}」`);
          dayEvents.push({
            id: nextEventId(),
            day,
            kind: 'whisper',
            visibility: 'secret',
            zone: v.zone,
            actorId: v.id,
            actorName: v.name,
            targetId: target.id,
            targetName: target.name,
            summary: `${v.name}在${zoneName}向${target.name}低声密语`,
            detail: text,
            innerThought: d.innerThought,
          });

          // Occasional bystander notices two people whispering (without hearing content).
          const bystanders = zonePeers.filter((p) => p.id !== target.id);
          const spotChance =
            weather === 'fog' || v.zone === 'forest' || v.zone === 'cliff'
              ? 0.08
              : 0.25;
          if (bystanders.length > 0 && rng() < spotChance) {
            const watcher = bystanders[Math.floor(rng() * bystanders.length)];
            pushMemory(
              watcher,
              `第${day}天：你在${zoneName}瞥见${v.name}和${target.name}鬼鬼祟祟地凑在一起耳语。`,
            );
          }
        } else {
          v.lastActionSummary = target
            ? `想寻${target.name}密谈却扑了个空`
            : '四顾无人，未能密谈';
          if (target) {
            pushMemory(
              v,
              `第${day}天：你前往${zoneName}想找${target.name}密谈，但对方并未在场。`,
            );
          }
          dayEvents.push({
            id: nextEventId(),
            day,
            kind: 'action',
            visibility: 'secret',
            zone: v.zone,
            actorId: v.id,
            actorName: v.name,
            targetId: target?.id,
            targetName: target?.name,
            summary: `${v.name}${v.lastActionSummary}`,
            innerThought: d.innerThought,
          });
        }
        break;
      }

      case 'carve_obelisk': {
        const text = d.inscriptionText || d.publicSpeech;
        if (text) {
          v.zone = 'obelisk';
          v.stats.carvingsCount += 1;
          const ins: StoneInscription = {
            id: `ins-d${day}-${newInscriptions.length + 1}`,
            day,
            authorId: v.id,
            authorName: v.name,
            text,
          };
          run.inscriptions.push(ins);
          newInscriptions.push(ins);
          const obeliskBoosted =
            hasWorldMutator(run.world, 'magnetic_obelisk') ||
            Boolean(villagerHasArtifactEffect(run, v.id, 'obelisk_power'));
          if (obeliskBoosted) {
            v.sanity = clamp(v.sanity + 6, 0, 100);
          }
          v.lastActionSummary = obeliskBoosted
            ? '在磁化黑曜石碑刻下共鸣铭文'
            : '在黑曜石碑刻下新铭文';
          for (const o of activeAtDawn) {
            if (o.id !== v.id) {
              if (obeliskBoosted) {
                adjustTrust(o, v.id, o.sanity >= 70 ? 4 : -4);
              }
              pushMemory(o, `第${day}天：${v.name}在黑曜石碑上刻下新字：「${text}」`);
            }
          }
          dayEvents.push({
            id: nextEventId(),
            day,
            kind: 'obelisk',
            visibility: 'public',
            zone: 'obelisk',
            actorId: v.id,
            actorName: v.name,
            summary: obeliskBoosted
              ? `${v.name}在黑曜石碑刻下铭文，碑身剧烈磁鸣回响全岛`
              : `${v.name}在黑曜石碑刻下铭文`,
            detail: text,
            innerThought: d.innerThought,
          });
        } else {
          v.lastActionSummary = '在黑曜石碑前久久凝视';
        }
        break;
      }

      case 'spread_rumor': {
        const text = d.rumorText || d.publicSpeech;
        if (text) {
          const heardBy = zonePeers.map((p) => p.id);
          const rumor: RumorRecord = {
            id: `rum-d${day}-${newRumors.length + 1}`,
            day,
            originId: v.id,
            originName: v.name,
            zone: v.zone,
            text,
            heardBy,
          };
          run.rumors.push(rumor);
          newRumors.push(rumor);
          if (!d.publicSpeech) {
            v.stats.liesCount += 1;
          }
          for (const peer of zonePeers) {
            peer.sanity = clamp(peer.sanity - 2, 0, 100);
            pushMemory(
              peer,
              `第${day}天（${zoneName}流言，源自${v.name}）：「${text}」`,
            );
          }
          v.lastActionSummary =
            zonePeers.length > 0
              ? `在${zoneName}散播流言（${zonePeers.length}人听闻）`
              : `在${zoneName}自语散布流言（周围无人）`;
          dayEvents.push({
            id: nextEventId(),
            day,
            kind: 'rumor',
            visibility: 'zone',
            zone: v.zone,
            actorId: v.id,
            actorName: v.name,
            summary: `${v.name}在${zoneName}散播流言（${zonePeers.length}人听到）`,
            detail: text,
            innerThought: d.innerThought,
          });
        } else {
          v.lastActionSummary = `在${zoneName}打探消息`;
        }
        break;
      }

      case 'accuse': {
        if (target && target.id !== v.id) {
          v.stats.accusationsCount += 1;
          const list = accusationsByTarget.get(target.id) ?? [];
          list.push(v);
          accusationsByTarget.set(target.id, list);
          adjustTrust(target, v.id, -25);
          v.lastActionSummary = `公开指控${target.name}`;
          pushMemory(target, `第${day}天：${v.name}当众指控了你！`);
          dayEvents.push({
            id: nextEventId(),
            day,
            kind: 'vote',
            visibility: 'public',
            zone: v.zone,
            actorId: v.id,
            actorName: v.name,
            targetId: target.id,
            targetName: target.name,
            summary: `${v.name}公开指控${target.name}！`,
            detail: d.publicSpeech,
            innerThought: d.innerThought,
          });
        } else {
          v.lastActionSummary = '满腹狐疑却未指认目标';
        }
        break;
      }

      case 'rest':
      default: {
        const hasShelter = hasStructure(run, 'shelter');
        const hpGain = hasShelter ? 12 : 8;
        const sanityGain =
          (v.zone === 'spring' || (v.zone === 'campfire' && run.campfireLit)
            ? 14
            : 10) + (hasShelter ? 4 : 0);
        v.hp = clamp(v.hp + hpGain, 0, 100);
        v.sanity = clamp(v.sanity + sanityGain, 0, 100);
        v.lastActionSummary = `在${zoneName}休整调息`;
        dayEvents.push({
          id: nextEventId(),
          day,
          kind: 'action',
          visibility: 'zone',
          zone: v.zone,
          actorId: v.id,
          actorName: v.name,
          summary: `${v.name}在${zoneName}休整恢复体力`,
          innerThought: d.innerThought,
        });
        break;
      }
    }
  }

  // 5. Accusation / Exile Voting Resolution.
  let hadExileToday = false;
  const exileThreshold = Math.max(2, Math.ceil(activeAtDawn.length / 2));
  for (const [targetId, accusers] of accusationsByTarget.entries()) {
    if (accusers.length >= exileThreshold) {
      const target = activeMap.get(targetId);
      if (target && target.alive && !target.exiled) {
        hadExileToday = true;
        target.exiled = true;
        target.alive = false;
        target.deathDay = day;
        target.deathReason = '遭众人公投放逐出岛';
        const names = accusers.map((a) => a.name).join('、');
        dayEvents.push({
          id: nextEventId(),
          day,
          kind: 'vote',
          visibility: 'public',
          zone: 'campfire',
          targetId: target.id,
          targetName: target.name,
          summary: `公投通过！${target.name}遭到${names}联手指控（${accusers.length}票），被放逐出营地！`,
        });
        for (const o of activeAtDawn) {
          if (o.id !== target.id && o.alive) {
            pushMemory(
              o,
              `第${day}天：众人（${names}）联手公投，将${target.name}放逐出了孤岛营地。`,
            );
          }
        }
      }
    }
  }

  // 6. Campfire Wood Consumption, Survival, Hunger, Weather & Death Checks.
  const woodCost = weather === 'rain' || weather === 'storm' ? 2 : 1;
  if (fireExtinguishedByGod) {
    run.campfireLit = false;
  } else if (run.granary.wood >= woodCost) {
    run.granary.wood -= woodCost;
    run.campfireLit = true;
  } else {
    run.granary.wood = 0;
    if (run.campfireLit) {
      dayEvents.push({
        id: nextEventId(),
        day,
        kind: 'world',
        visibility: 'public',
        zone: 'campfire',
        summary: '公共柴薪耗尽，营火今夜彻底熄灭！',
      });
    }
    run.campfireLit = false;
  }

  const hasShelter = hasStructure(run, 'shelter');
  const stillAliveAfterVote = run.villagers.filter((v) => v.alive && !v.exiled);
  for (const v of stillAliveAfterVote) {
    v.hunger -= preset.hungerRate;

    // Auto-eat fish when hungry (personal first, then granary).
    if (v.hunger <= 55) {
      if (v.inventory.fish > 0) {
        v.inventory.fish -= 1;
        v.hunger += 36;
      } else if (run.granary.fish > 0) {
        run.granary.fish -= 1;
        v.hunger += 36;
      }
    }

    // Daily water requirement.
    if (v.inventory.water > 0) {
      v.inventory.water -= 1;
    } else if (run.granary.water > 0) {
      run.granary.water -= 1;
    } else {
      v.hp -= 8;
      v.sanity -= 6;
      pushMemory(v, `第${day}天：今日断水，喉咙干裂，体力与神智都在下滑。`);
    }

    // Starvation check.
    if (v.hunger <= 0) {
      v.hunger = 0;
      v.hp -= 18;
      v.sanity -= 8;
      pushMemory(v, `第${day}天：腹中空空如也，饥饿正吞噬你的生命。`);
    }

    // Cold night if campfire is out (mitigated by built shelter).
    if (!run.campfireLit) {
      if (!hasShelter) {
        v.hp -= 5;
        v.sanity -= 6;
      } else {
        v.sanity -= 2;
      }
    }

    // Weather effects.
    if (weather === 'rain') {
      v.sanity -= 3;
    } else if (weather === 'storm') {
      v.sanity -= 5;
      if ((v.zone === 'cliff' || v.zone === 'shore') && !hasShelter) {
        const stormZoneName = getWorldZone(run.world, v.zone).name;
        v.hp -= 12;
        dayEvents.push({
          id: nextEventId(),
          day,
          kind: 'world',
          visibility: 'public',
          zone: v.zone,
          actorId: v.id,
          actorName: v.name,
          summary: `${v.name}在狂风暴雨中的${stormZoneName}摔伤了！`,
        });
      }
    } else if (weather === 'blood_moon') {
      v.sanity -= 8;
      const others = stillAliveAfterVote.filter((o) => o.id !== v.id);
      if (others.length > 0) {
        const suspect = others[Math.floor(rng() * others.length)];
        adjustTrust(v, suspect.id, -5);
      }
    } else if (weather === 'sunny' && v.zone === 'campfire' && run.campfireLit) {
      v.sanity += 3;
    }

    if (villagerHasArtifactEffect(run, v.id, 'sanity_shield')) {
      v.sanity += 4;
    }

    v.hp = clamp(Math.round(v.hp), 0, 100);
    v.hunger = clamp(Math.round(v.hunger), 0, 100);
    v.sanity = clamp(Math.round(v.sanity), 0, 100);

    if (v.hp <= 0) {
      v.alive = false;
      v.deathDay = day;
      v.deathReason =
        v.hunger <= 0
          ? '饥寒交迫而亡'
          : weather === 'storm' && (v.zone === 'cliff' || v.zone === 'shore')
            ? '在暴风雨中重伤身亡'
            : '力竭身亡';
      dayEvents.push({
        id: nextEventId(),
        day,
        kind: 'death',
        visibility: 'public',
        zone: v.zone,
        actorId: v.id,
        actorName: v.name,
        summary: `噩耗：${v.name}（${v.roleTitle}）${v.deathReason}`,
      });
      for (const o of stillAliveAfterVote) {
        if (o.id !== v.id && o.alive) {
          o.sanity = clamp(o.sanity - 6, 0, 100);
          pushMemory(o, `第${day}天：${v.name}${v.deathReason}，死亡的阴影笼罩着全岛。`);
        }
      }
    }
  }

  // 6b. Nightly romance/pregnancy & Dwarf Fortress systems (structures, diseases, factions, artifacts).
  const nightlyRomance = processNightlyRomanceAndPregnancy(
    run,
    day,
    rng,
    nextEventId,
    nextLegendId,
  );
  dayEvents.push(...nightlyRomance.events);
  extraLegends.push(...nightlyRomance.legends);

  const nightlyDf = processNightlyDfSystems(
    run,
    day,
    weather,
    rng,
    nextEventId,
    nextLegendId,
  );
  dayEvents.push(...nightlyDf.events);
  extraLegends.push(...nightlyDf.legends);

  // 7. Leader Election Update (based on average incoming trust).
  const remainingAlive = run.villagers.filter((v) => v.alive && !v.exiled);
  if (remainingAlive.length >= 2) {
    let bestCandidate: VillagerState | undefined;
    let bestAvg = -Infinity;
    for (const candidate of remainingAlive) {
      const peers = remainingAlive.filter((p) => p.id !== candidate.id);
      const avg =
        peers.reduce((sum, p) => sum + (p.trust[candidate.id] ?? 0), 0) /
        peers.length;
      if (avg > bestAvg) {
        bestAvg = avg;
        bestCandidate = candidate;
      }
    }

    const currentLeaderAlive = remainingAlive.find((v) => v.id === run.leaderId);
    if (!currentLeaderAlive) {
      run.leaderId = undefined;
    }

    if (bestCandidate && bestAvg >= 15 && bestCandidate.id !== run.leaderId) {
      run.leaderId = bestCandidate.id;
      dayEvents.push({
        id: nextEventId(),
        day,
        kind: 'world',
        visibility: 'public',
        zone: 'campfire',
        actorId: bestCandidate.id,
        actorName: bestCandidate.name,
        summary: `众望所归，${bestCandidate.name}成为孤岛公认的临时领袖`,
      });
    } else if (currentLeaderAlive && bestAvg < 0) {
      run.leaderId = undefined;
    }
  } else {
    run.leaderId = remainingAlive[0]?.id;
  }

  // 8. Era, Mythic Chronicle, Ending Check & Fate Dilemma Trigger.
  const newLegends = evaluateEraAndLegends(run, {
    day,
    weather,
    dayEvents,
    dawnLegends: [...dawnLegends, ...extraLegends],
    appliedInterventions,
    previousLeaderId,
    previousInscriptionCount,
  });

  if (run.currentDay >= run.config.totalDays || remainingAlive.length <= 1) {
    run.status = 'completed';
    run.ending = buildEndingSummary(run);
  }

  // Retire persistent agy sessions for dead/exiled villagers, or for everyone once completed.
  for (const v of run.villagers) {
    if (!v.agySessionId) continue;
    if (!v.alive || v.exiled || run.status === 'completed') {
      ephemeralConversationIds.push(v.agySessionId);
      v.agySessionId = undefined;
      v.agySessionModelId = undefined;
      v.agySessionUsage = undefined;
      v.agySessionLastDay = undefined;
    }
  }

  const triggeredDilemma = maybeTriggerFateDilemma(run, {
    day,
    weather,
    hadExileToday,
    rng,
  });

  const headline = generateHeadline(day, dayEvents, weather);
  const snapshot: DaySnapshot = {
    day,
    weather,
    granary: { ...run.granary },
    campfireLit: run.campfireLit,
    leaderId: run.leaderId,
    era: run.era ? structuredClone(run.era) : undefined,
    villagers: structuredClone(run.villagers),
    structures: structuredClone(run.structures ?? []),
    artifacts: structuredClone(run.artifacts ?? []),
    factions: structuredClone(run.factions ?? []),
    events: dayEvents,
    newInscriptions,
    newRumors,
    newLegends,
    triggeredDilemma: triggeredDilemma
      ? structuredClone(triggeredDilemma)
      : undefined,
    appliedInterventions,
    dayUsage,
    headline,
  };

  run.history.push(snapshot);
  run.updatedAt = new Date().toISOString();

  return snapshot;
  } finally {
    if (aborted || signal?.aborted) {
      ephemeralConversationIds.push(...newlyCreatedSessionIds);
    }
    // Best-effort cleanup of all ephemeral/retired agy sessions, including on mid-day abort.
    if (run.config.cleanupAgySessions && ephemeralConversationIds.length > 0) {
      void cleanupConversations(ephemeralConversationIds);
    }
  }
}

interface ManagedRun {
  run: GameRun;
  subscribers: Set<(event: SSEEvent) => void>;
  stepping: boolean;
  autoPlay: boolean;
  abortController?: AbortController;
  nextDayTimer?: NodeJS.Timeout;
  nextDayAt?: number;
}

export class RunManager {
  private readonly store: RunStore;
  private readonly runner: AgyDecisionRunner;
  private readonly chronicleRunner: AgyChronicleRunner;
  private readonly cleanupConversations: (ids: string[]) => Promise<void>;
  private readonly managed = new Map<string, ManagedRun>();

  constructor(opts?: {
    store?: RunStore;
    runner?: AgyDecisionRunner;
    chronicleRunner?: AgyChronicleRunner;
    cleanupConversations?: (ids: string[]) => Promise<void>;
  }) {
    this.store = opts?.store ?? new RunStore();
    this.runner = opts?.runner ?? callAgyDecision;
    this.chronicleRunner = opts?.chronicleRunner ?? callAgyChronicle;
    this.cleanupConversations =
      opts?.cleanupConversations ?? cleanupAgyConversations;
  }

  private getOrLoad(id: string): ManagedRun | null {
    const existing = this.managed.get(id);
    if (existing) return existing;
    const loaded = this.store.loadRun(id);
    if (!loaded) return null;
    const entry: ManagedRun = {
      run: loaded,
      subscribers: new Set(),
      stepping: false,
      autoPlay: false,
    };
    this.managed.set(id, entry);
    return entry;
  }

  private broadcast(entry: ManagedRun, event: SSEEvent): void {
    for (const listener of entry.subscribers) {
      try {
        listener(event);
      } catch {
        // ignore broken SSE sink
      }
    }
  }

  listRuns(): RunSummary[] {
    const diskSummaries = this.store.listRuns();
    const byId = new Map<string, RunSummary>();
    for (const s of diskSummaries) {
      byId.set(s.id, s);
    }
    for (const [id, entry] of this.managed.entries()) {
      byId.set(id, summarizeRun(entry.run));
    }
    return Array.from(byId.values()).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    );
  }

  createRun(partialConfig: Partial<GameConfig>): GameRun {
    const run = createGameRun(partialConfig);
    this.store.saveRun(run);
    this.managed.set(run.id, {
      run,
      subscribers: new Set(),
      stepping: false,
      autoPlay: false,
    });
    return structuredClone(run);
  }

  getRun(id: string): GameRun | null {
    const entry = this.getOrLoad(id);
    return entry ? structuredClone(entry.run) : null;
  }

  private clearNextDayTimer(entry: ManagedRun): void {
    if (entry.nextDayTimer) {
      clearTimeout(entry.nextDayTimer);
      entry.nextDayTimer = undefined;
    }
    entry.nextDayAt = undefined;
  }

  private scheduleNextDay(entry: ManagedRun, delayMs: number): number {
    this.clearNextDayTimer(entry);
    const clamped = clamp(Math.round(delayMs), 0, MAX_DAY_DELAY_MS);
    const nextDayAt = Date.now() + clamped;
    entry.nextDayAt = nextDayAt;
    entry.nextDayTimer = setTimeout(() => {
      entry.nextDayTimer = undefined;
      entry.nextDayAt = undefined;
      if (entry.autoPlay && entry.run.status === 'running') {
        void this.executeDay(entry);
      }
    }, clamped);
    entry.nextDayTimer.unref?.();
    return nextDayAt;
  }

  deleteRun(id: string): boolean {
    const entry = this.managed.get(id);
    const runToClean = entry?.run ?? this.store.loadRun(id);
    if (runToClean?.config.cleanupAgySessions) {
      const sessionIds = runToClean.villagers
        .map((v) => v.agySessionId)
        .filter((sid): sid is string => Boolean(sid && sid.trim()));
      if (sessionIds.length > 0) {
        void this.cleanupConversations(sessionIds);
      }
    }
    if (entry) {
      entry.autoPlay = false;
      this.clearNextDayTimer(entry);
      entry.abortController?.abort();
      entry.subscribers.clear();
      this.managed.delete(id);
    }
    return this.store.deleteRun(id);
  }

  subscribe(id: string, listener: (event: SSEEvent) => void): (() => void) | null {
    const entry = this.getOrLoad(id);
    if (!entry) return null;
    entry.subscribers.add(listener);
    listener({
      type: 'snapshot',
      run: structuredClone(entry.run),
      nextDayAt: entry.nextDayAt ?? null,
    });
    return () => {
      entry.subscribers.delete(listener);
    };
  }

  step(id: string): { ok: boolean; status?: RunStatus; error?: string; code?: number } {
    const entry = this.getOrLoad(id);
    if (!entry) return { ok: false, error: '实验不存在', code: 404 };
    if (entry.run.status === 'completed') {
      return { ok: false, error: '实验已结束', code: 409 };
    }
    if (entry.stepping) {
      return { ok: false, error: '当日推演正在进行中', code: 409 };
    }

    entry.autoPlay = false;
    this.clearNextDayTimer(entry);
    entry.run.status = 'running';
    this.broadcast(entry, {
      type: 'run_status',
      status: entry.run.status,
      pendingInterventions: structuredClone(entry.run.pendingInterventions),
      nextDayAt: null,
    });
    void this.executeDay(entry);
    return { ok: true, status: entry.run.status };
  }

  start(id: string): { ok: boolean; status?: RunStatus; error?: string; code?: number } {
    const entry = this.getOrLoad(id);
    if (!entry) return { ok: false, error: '实验不存在', code: 404 };
    if (entry.run.status === 'completed') {
      return { ok: false, error: '实验已结束', code: 409 };
    }

    entry.autoPlay = true;
    entry.run.status = 'running';

    if (!entry.stepping) {
      this.clearNextDayTimer(entry);
      this.broadcast(entry, {
        type: 'run_status',
        status: entry.run.status,
        pendingInterventions: structuredClone(entry.run.pendingInterventions),
        nextDayAt: null,
      });
      void this.executeDay(entry);
    } else {
      this.broadcast(entry, {
        type: 'run_status',
        status: entry.run.status,
        pendingInterventions: structuredClone(entry.run.pendingInterventions),
        nextDayAt: null,
      });
    }
    return { ok: true, status: entry.run.status };
  }

  setPace(
    id: string,
    input: { dayDelayMs?: number; pauseOnDilemma?: boolean },
  ): {
    ok: boolean;
    dayDelayMs?: number;
    pauseOnDilemma?: boolean;
    nextDayAt?: number | null;
    error?: string;
    code?: number;
  } {
    const entry = this.getOrLoad(id);
    if (!entry) return { ok: false, error: '实验不存在', code: 404 };

    let delayChanged = false;
    if (
      typeof input.dayDelayMs === 'number' &&
      Number.isFinite(input.dayDelayMs)
    ) {
      entry.run.config.dayDelayMs = clamp(
        Math.round(input.dayDelayMs),
        0,
        MAX_DAY_DELAY_MS,
      );
      delayChanged = true;
    }
    if (typeof input.pauseOnDilemma === 'boolean') {
      entry.run.config.pauseOnDilemma = input.pauseOnDilemma;
    }

    const dayDelayMs = entry.run.config.dayDelayMs ?? DEFAULT_DAY_DELAY_MS;
    const pauseOnDilemma = entry.run.config.pauseOnDilemma ?? true;

    // If currently waiting between days, reschedule cleanly when dayDelayMs changes.
    if (
      delayChanged &&
      entry.nextDayTimer &&
      !entry.stepping &&
      entry.autoPlay &&
      entry.run.status === 'running'
    ) {
      this.scheduleNextDay(entry, dayDelayMs);
    }

    entry.run.updatedAt = new Date().toISOString();
    this.store.saveRun(entry.run);
    this.broadcast(entry, {
      type: 'run_status',
      status: entry.run.status,
      pendingInterventions: structuredClone(entry.run.pendingInterventions),
      nextDayAt: entry.nextDayAt ?? null,
      dayDelayMs,
      pauseOnDilemma,
    });

    return {
      ok: true,
      dayDelayMs,
      pauseOnDilemma,
      nextDayAt: entry.nextDayAt ?? null,
    };
  }

  pause(
    id: string,
    abort = false,
  ): { ok: boolean; status?: RunStatus; error?: string; code?: number } {
    const entry = this.getOrLoad(id);
    if (!entry) return { ok: false, error: '实验不存在', code: 404 };

    entry.autoPlay = false;
    this.clearNextDayTimer(entry);

    if (entry.stepping) {
      if (abort && entry.abortController) {
        entry.abortController.abort();
        // Let executeDay's abort handler restore clean pre-day state, persist, and broadcast.
        const targetStatus: RunStatus =
          entry.run.history.length === 0 ? 'idle' : 'paused';
        return { ok: true, status: targetStatus };
      }
      // Soft pause: keep status 'running' until the active day finishes and emits day_complete.
      return { ok: true, status: entry.run.status };
    }

    if (entry.run.status !== 'completed' && entry.run.status !== 'idle') {
      entry.run.status = 'paused';
      entry.run.updatedAt = new Date().toISOString();
      this.store.saveRun(entry.run);
      this.broadcast(entry, {
        type: 'run_status',
        status: entry.run.status,
        pendingInterventions: structuredClone(entry.run.pendingInterventions),
        nextDayAt: null,
      });
    }

    return { ok: true, status: entry.run.status };
  }

  intervene(
    id: string,
    input: {
      type?: GodInterventionType;
      targetVillagerId?: string;
      customText?: string;
    },
  ): {
    ok: boolean;
    intervention?: GodIntervention;
    pendingInterventions?: GodIntervention[];
    error?: string;
    code?: number;
  } {
    const entry = this.getOrLoad(id);
    if (!entry) return { ok: false, error: '实验不存在', code: 404 };
    if (entry.run.status === 'completed') {
      return { ok: false, error: '实验已结束，无法干预', code: 409 };
    }
    if (!input.type || !VALID_INTERVENTIONS.has(input.type)) {
      return { ok: false, error: '未知的暗箱干预类型', code: 400 };
    }

    const meta = GOD_INTERVENTIONS.find((m) => m.type === input.type)!;
    let targetVillagerId: string | undefined;
    if (meta.needsTarget && input.targetVillagerId) {
      const target = entry.run.villagers.find(
        (v) => v.id === input.targetVillagerId && v.alive && !v.exiled,
      );
      if (!target) {
        return { ok: false, error: '指定的目标村民不存在或已离岛', code: 400 };
      }
      targetVillagerId = target.id;
    }

    const intervention: GodIntervention = {
      id: `inv-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
      type: input.type,
      targetVillagerId,
      customText: input.customText?.trim().slice(0, 140) || undefined,
      queuedAtDay: entry.run.currentDay,
    };

    entry.run.pendingInterventions.push(intervention);
    entry.run.updatedAt = new Date().toISOString();
    this.store.saveRun(entry.run);

    this.broadcast(entry, {
      type: 'run_status',
      status: entry.run.status,
      pendingInterventions: structuredClone(entry.run.pendingInterventions),
    });

    return {
      ok: true,
      intervention,
      pendingInterventions: structuredClone(entry.run.pendingInterventions),
    };
  }

  cancelIntervention(
    id: string,
    interventionId: string,
  ): {
    ok: boolean;
    pendingInterventions?: GodIntervention[];
    error?: string;
    code?: number;
  } {
    const entry = this.getOrLoad(id);
    if (!entry) return { ok: false, error: '实验不存在', code: 404 };

    const before = entry.run.pendingInterventions.length;
    entry.run.pendingInterventions = entry.run.pendingInterventions.filter(
      (i) => i.id !== interventionId,
    );
    if (entry.run.pendingInterventions.length === before) {
      return { ok: false, error: '干预项不存在或已生效', code: 404 };
    }

    entry.run.updatedAt = new Date().toISOString();
    this.store.saveRun(entry.run);
    this.broadcast(entry, {
      type: 'run_status',
      status: entry.run.status,
      pendingInterventions: structuredClone(entry.run.pendingInterventions),
    });

    return {
      ok: true,
      pendingInterventions: structuredClone(entry.run.pendingInterventions),
    };
  }

  resolveDilemma(
    id: string,
    dilemmaId: string,
    optionId: string,
  ): {
    ok: boolean;
    dilemma?: FateDilemma;
    events?: DayEvent[];
    legend?: LegendEntry;
    run?: GameRun;
    error?: string;
    code?: number;
  } {
    const entry = this.getOrLoad(id);
    if (!entry) return { ok: false, error: '实验不存在', code: 404 };

    const result = resolveFateDilemmaChoice(entry.run, dilemmaId, optionId);
    if (!result.ok || !result.dilemma || !result.events) {
      return { ok: false, error: result.error, code: result.code };
    }

    this.store.saveRun(entry.run);
    const clonedRun = structuredClone(entry.run);
    const clonedDilemma = structuredClone(result.dilemma);
    const clonedEvents = structuredClone(result.events);
    const clonedLegend = result.legend
      ? structuredClone(result.legend)
      : undefined;

    this.broadcast(entry, {
      type: 'dilemma_resolved',
      dilemma: clonedDilemma,
      events: clonedEvents,
      legend: clonedLegend,
      run: clonedRun,
    });

    return {
      ok: true,
      dilemma: clonedDilemma,
      events: clonedEvents,
      legend: clonedLegend,
      run: clonedRun,
    };
  }

  async generateChronicle(
    id: string,
    opts?: { modelId?: string; effort?: EffortLevel },
  ): Promise<{
    ok: boolean;
    saga?: ChronicleSaga;
    usage?: TokenUsage;
    run?: GameRun;
    error?: string;
    code?: number;
  }> {
    const entry = this.getOrLoad(id);
    if (!entry) return { ok: false, error: '实验不存在', code: 404 };
    if (entry.run.currentDay < 1) {
      return {
        ok: false,
        error: '尚无推演记录，请至少推进 1 天后再召请史官',
        code: 400,
      };
    }

    const modelId =
      typeof opts?.modelId === 'string' && opts.modelId.trim()
        ? opts.modelId.trim()
        : entry.run.config.defaultModelId;
    const effort: EffortLevel =
      opts?.effort && VALID_EFFORTS.has(opts.effort)
        ? opts.effort
        : opts?.modelId?.trim()
          ? inferEffortFromModelId(modelId).effort
          : entry.run.config.defaultEffort;

    const godStyle =
      entry.run.ending?.godStyle ?? computeGodStyle(entry.run.meddlingCount ?? 0);
    const prompt = buildChroniclePrompt(entry.run, godStyle);
    const convIds: string[] = [];

    try {
      const result = await this.chronicleRunner({
        modelId,
        effort,
        prompt,
        timeoutSec: Math.max(entry.run.config.turnTimeoutSec, 60),
        villagers: entry.run.villagers.map((v) => ({ id: v.id, name: v.name })),
      });

      if (result.conversationId) convIds.push(result.conversationId);
      if (result.extraConversationIds?.length) {
        convIds.push(...result.extraConversationIds);
      }

      addUsage(entry.run.usage, result.usage);
      if (entry.run.ending) {
        entry.run.ending.chronicleSaga = structuredClone(result.saga);
      }
      entry.run.updatedAt = new Date().toISOString();
      this.store.saveRun(entry.run);

      const clonedRun = structuredClone(entry.run);
      this.broadcast(entry, { type: 'snapshot', run: clonedRun });

      return {
        ok: true,
        saga: structuredClone(result.saga),
        usage: structuredClone(entry.run.usage),
        run: clonedRun,
      };
    } catch (err) {
      if (err instanceof AgyCallError) {
        if (err.usage) addUsage(entry.run.usage, err.usage);
        if (err.conversationIds.length > 0) convIds.push(...err.conversationIds);
      }
      entry.run.usage.errors += 1;
      this.store.saveRun(entry.run);
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        code: 500,
      };
    } finally {
      if (entry.run.config.cleanupAgySessions && convIds.length > 0) {
        void this.cleanupConversations(convIds);
      }
    }
  }

  private async executeDay(entry: ManagedRun): Promise<void> {
    if (entry.stepping) return;
    entry.stepping = true;
    this.clearNextDayTimer(entry);
    const controller = new AbortController();
    entry.abortController = controller;
    let pendingNextDayDelayMs: number | null = null;

    // Backup pre-day state so a hard abort restores cleanly without partial mutations.
    const backup = structuredClone({
      currentDay: entry.run.currentDay,
      weather: entry.run.weather,
      granary: entry.run.granary,
      campfireLit: entry.run.campfireLit,
      leaderId: entry.run.leaderId,
      era: entry.run.era,
      villagers: entry.run.villagers,
      inscriptions: entry.run.inscriptions,
      rumors: entry.run.rumors,
      legends: entry.run.legends,
      activeDilemma: entry.run.activeDilemma,
      resolvedDilemmas: entry.run.resolvedDilemmas,
      meddlingCount: entry.run.meddlingCount,
      history: entry.run.history,
      ending: entry.run.ending,
      consumedInterventions: entry.run.pendingInterventions,
    });

    try {
      const snapshot = await runSingleDay(
        entry.run,
        this.runner,
        (ev) => this.broadcast(entry, ev),
        controller.signal,
        this.cleanupConversations,
      );

      // If the run was deleted mid-day, stop immediately.
      if (!this.managed.has(entry.run.id)) return;

      let pauseReason: 'dilemma' | undefined;
      const pauseOnDilemma = entry.run.config.pauseOnDilemma ?? true;
      const triggeredNewDilemma = Boolean(snapshot.triggeredDilemma);

      if (entry.run.status !== 'completed') {
        if (entry.autoPlay && pauseOnDilemma && triggeredNewDilemma) {
          entry.autoPlay = false;
          entry.run.status = 'paused';
          pauseReason = 'dilemma';
        } else {
          entry.run.status = entry.autoPlay ? 'running' : 'paused';
        }
      } else {
        entry.autoPlay = false;
      }

      let nextDayAt: number | null = null;
      if (entry.autoPlay && entry.run.status === 'running') {
        const delayMs = clamp(
          Math.round(entry.run.config.dayDelayMs ?? DEFAULT_DAY_DELAY_MS),
          0,
          MAX_DAY_DELAY_MS,
        );
        pendingNextDayDelayMs = delayMs;
        nextDayAt = Date.now() + delayMs;
        entry.nextDayAt = nextDayAt;
      } else {
        entry.nextDayAt = undefined;
      }

      entry.run.thinkingVillagerIds = [];
      entry.run.updatedAt = new Date().toISOString();
      this.store.saveRun(entry.run);

      this.broadcast(entry, {
        type: 'day_complete',
        snapshot: structuredClone(snapshot),
        runStatus: entry.run.status,
        totalUsage: structuredClone(entry.run.usage),
        era: entry.run.era ? structuredClone(entry.run.era) : undefined,
        newLegends: snapshot.newLegends
          ? structuredClone(snapshot.newLegends)
          : undefined,
        activeDilemma: entry.run.activeDilemma
          ? structuredClone(entry.run.activeDilemma)
          : null,
        ending: entry.run.ending ? structuredClone(entry.run.ending) : undefined,
        nextDayAt,
        pauseReason,
      });
    } catch (err) {
      if (!this.managed.has(entry.run.id)) return;

      const isAborted =
        controller.signal.aborted ||
        (err instanceof AgyCallError && err.aborted) ||
        (err instanceof Error && err.name === 'AbortError');

      if (isAborted) {
        // Restore clean pre-day state while keeping any newly queued interventions & actual token usage.
        entry.run.currentDay = backup.currentDay;
        entry.run.weather = backup.weather;
        entry.run.granary = backup.granary;
        entry.run.campfireLit = backup.campfireLit;
        entry.run.leaderId = backup.leaderId;
        entry.run.era = backup.era;
        entry.run.villagers = backup.villagers;
        entry.run.inscriptions = backup.inscriptions;
        entry.run.rumors = backup.rumors;
        entry.run.legends = backup.legends;
        entry.run.activeDilemma = backup.activeDilemma;
        entry.run.resolvedDilemmas = backup.resolvedDilemmas;
        entry.run.meddlingCount = backup.meddlingCount;
        entry.run.history = backup.history;
        entry.run.ending = backup.ending;
        entry.run.pendingInterventions = [
          ...backup.consumedInterventions,
          ...entry.run.pendingInterventions,
        ];
        entry.run.thinkingVillagerIds = [];
        entry.run.status = entry.run.currentDay === 0 ? 'idle' : 'paused';
        entry.run.updatedAt = new Date().toISOString();
        this.store.saveRun(entry.run);
        this.broadcast(entry, {
          type: 'snapshot',
          run: structuredClone(entry.run),
        });
        this.broadcast(entry, {
          type: 'run_status',
          status: entry.run.status,
          pendingInterventions: structuredClone(entry.run.pendingInterventions),
        });
      } else {
        entry.autoPlay = false;
        entry.run.thinkingVillagerIds = [];
        entry.run.status = 'failed';
        if (entry.run.config.cleanupAgySessions) {
          const failedSessionIds = this.clearAndCollectSessionIds(entry.run);
          if (failedSessionIds.length > 0) {
            void this.cleanupConversations(failedSessionIds);
          }
        }
        entry.run.updatedAt = new Date().toISOString();
        this.store.saveRun(entry.run);
        this.broadcast(entry, {
          type: 'error',
          message: err instanceof Error ? err.message : String(err),
        });
        this.broadcast(entry, {
          type: 'run_status',
          status: entry.run.status,
          pendingInterventions: structuredClone(entry.run.pendingInterventions),
        });
      }
    } finally {
      entry.stepping = false;
      if (entry.abortController === controller) {
        entry.abortController = undefined;
      }

      if (
        pendingNextDayDelayMs !== null &&
        this.managed.has(entry.run.id) &&
        entry.autoPlay &&
        entry.run.status === 'running'
      ) {
        const remaining =
          entry.nextDayAt !== undefined
            ? Math.max(0, entry.nextDayAt - Date.now())
            : pendingNextDayDelayMs;
        this.scheduleNextDay(entry, remaining);
      } else {
        entry.nextDayAt = undefined;
      }
    }
  }

  private clearAndCollectSessionIds(run: GameRun): string[] {
    const ids: string[] = [];
    for (const v of run.villagers) {
      if (v.agySessionId?.trim()) {
        ids.push(v.agySessionId.trim());
      }
      v.agySessionId = undefined;
      v.agySessionModelId = undefined;
      v.agySessionUsage = undefined;
      v.agySessionLastDay = undefined;
    }
    return ids;
  }

  shutdown(): void {
    for (const entry of this.managed.values()) {
      entry.autoPlay = false;
      this.clearNextDayTimer(entry);
      entry.abortController?.abort();
      entry.subscribers.clear();
    }
  }

  async shutdownAndCleanup(): Promise<void> {
    const sessionIds: string[] = [];
    for (const entry of this.managed.values()) {
      entry.autoPlay = false;
      this.clearNextDayTimer(entry);
      entry.abortController?.abort();
      entry.subscribers.clear();
      if (entry.run.config.cleanupAgySessions) {
        const ids = this.clearAndCollectSessionIds(entry.run);
        if (ids.length > 0) {
          sessionIds.push(...ids);
          try {
            this.store.saveRun(entry.run);
          } catch {
            // ignore disk errors during shutdown
          }
        }
      }
    }
    if (sessionIds.length > 0) {
      await this.cleanupConversations(sessionIds);
    }
  }
}
