import type {
  ActionType,
  AgyModelFamily,
  CampFaction,
  CampStructure,
  DayEvent,
  DayEventKind,
  DaySnapshot,
  EffortLevel,
  GameRun,
  GodIntervention,
  Inventory,
  IslandArtifact,
  IslandEra,
  LegendEntry,
  MoodType,
  RumorRecord,
  RunStatus,
  StoneInscription,
  VillagerState,
  WeatherType,
} from '../shared/types.js';

export const EFFORT_LABELS: Record<EffortLevel, string> = {
  low: '低',
  medium: '中',
  high: '高',
  xhigh: '极高',
  default: '默认',
};

export const MOOD_LABELS: Record<MoodType, { label: string; tone: string }> = {
  calm: { label: '冷静', tone: '#88b0a8' },
  hopeful: { label: '振奋', tone: '#8db85c' },
  suspicious: { label: '多疑', tone: '#d6a127' },
  afraid: { label: '恐慌', tone: '#d9622b' },
  scheming: { label: '算计', tone: '#a76bf7' },
  fanatic: { label: '狂热', tone: '#c084fc' },
  desperate: { label: '绝望', tone: '#cf3a2c' },
  triumphant: { label: '得意', tone: '#e5b84b' },
  smitten: { label: '迷恋', tone: '#fb7185' },
  heartbroken: { label: '心碎', tone: '#e11d48' },
};

export const ACTION_LABELS: Record<ActionType, string> = {
  gather: '采集物资',
  contribute: '上交公仓',
  steal: '暗中行窃',
  gift: '私下赠礼',
  speak: '公开演说',
  whisper: '私下密谈',
  carve_obelisk: '刻写石碑',
  spread_rumor: '散播流言',
  accuse: '当众指控',
  rest: '休整静养',
  flirt: '调情示爱',
  intimate: '私会缠绵',
  marry: '营火成婚',
  breakup: '决裂断情',
  build: '筑造设施',
  explore: '探索废墟',
  treat: '救治伤病',
  ritual: '秘仪结社',
};

export const EVENT_KIND_META: Record<
  DayEventKind,
  { label: string; color: string; bg: string; stamped?: boolean }
> = {
  world: { label: '天象', color: '#88b0a8', bg: 'rgba(136, 176, 168, 0.14)' },
  action: { label: '行动', color: '#7ea352', bg: 'rgba(126, 163, 82, 0.15)' },
  speech: { label: '表态', color: '#d6a127', bg: 'rgba(214, 161, 39, 0.15)' },
  whisper: { label: '密谈', color: '#a76bf7', bg: 'rgba(167, 107, 247, 0.17)', stamped: true },
  theft: { label: '窃粮', color: '#cf3a2c', bg: 'rgba(207, 58, 44, 0.18)', stamped: true },
  obelisk: { label: '石碑', color: '#b784f9', bg: 'rgba(167, 107, 247, 0.17)' },
  rumor: { label: '流言', color: '#d9622b', bg: 'rgba(217, 98, 43, 0.17)' },
  vote: { label: '放逐', color: '#e0533c', bg: 'rgba(207, 58, 44, 0.2)', stamped: true },
  death: { label: '陨落', color: '#cf3a2c', bg: 'rgba(207, 58, 44, 0.24)', stamped: true },
  god: { label: '暗箱', color: '#c49bff', bg: 'rgba(167, 107, 247, 0.24)', stamped: true },
  error: { label: '故障', color: '#d9622b', bg: 'rgba(217, 98, 43, 0.2)' },
  romance: { label: '情欲', color: '#fb7185', bg: 'rgba(251, 113, 133, 0.18)' },
  scandal: { label: '修罗场', color: '#f43f5e', bg: 'rgba(244, 63, 94, 0.24)', stamped: true },
  random: { label: '奇遇', color: '#eab308', bg: 'rgba(234, 179, 8, 0.17)' },
  structure: { label: '筑造', color: '#34d399', bg: 'rgba(52, 211, 153, 0.16)' },
  artifact: { label: '遗物', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.2)', stamped: true },
  disease: { label: '疫病', color: '#84cc16', bg: 'rgba(132, 204, 22, 0.2)', stamped: true },
  ritual: { label: '秘仪', color: '#c084fc', bg: 'rgba(192, 132, 252, 0.18)' },
};

export const RUN_STATUS_META: Record<
  RunStatus,
  { label: string; className: string }
> = {
  idle: { label: '待投放', className: 'status-idle' },
  running: { label: '演化中', className: 'status-running' },
  paused: { label: '已挂起', className: 'status-paused' },
  completed: { label: '已封存', className: 'status-completed' },
  failed: { label: '异常终止', className: 'status-failed' },
};

export function formatTokens(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}k`;
  return n.toLocaleString('zh-CN');
}

export function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0s';
  if (sec < 60) return `${Math.round(sec)}s`;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}m ${s}s`;
}

export function formatRelativeDate(iso: string): string {
  try {
    const d = new Date(iso);
    const pad = (x: number) => String(x).padStart(2, '0');
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch {
    return iso;
  }
}

export function makeDefaultTitle(): string {
  const now = new Date();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  return `盐蚀档案 #${mm}${dd}-${hh}${min}`;
}

export function pickDefaultModelSelection(families: AgyModelFamily[]): {
  family: string;
  effort: EffortLevel;
  modelId: string;
} {
  if (families.length === 0) {
    return { family: '', effort: 'low', modelId: '' };
  }
  const preferred =
    families.find((f) => /\bhelium\b/i.test(`${f.family} ${f.label}`)) ??
    families.find((f) => /\b(flash|mini|haiku)\b/i.test(`${f.family} ${f.label}`)) ??
    families[0];
  const preferredEffort =
    preferred.efforts.find((e) => e.effort === 'low') ??
    preferred.efforts.find((e) => e.effort === 'medium') ??
    preferred.efforts[0];
  return {
    family: preferred.family,
    effort: preferredEffort.effort,
    modelId: preferredEffort.modelId,
  };
}

export function shortModelLabel(modelId: string): string {
  if (!modelId) return '未指定';
  const cleaned = modelId
    .replace(/^models\//, '')
    .replace(/-(preview|latest)$/i, '')
    .replace(/-(low|medium|high|xhigh|default)$/i, '');
  if (/neon/i.test(cleaned)) return 'Neon';
  if (/helium/i.test(cleaned)) return 'Helium';
  if (/carbon/i.test(cleaned)) return 'Carbon';
  if (/hydrogen/i.test(cleaned)) return 'Hydrogen';
  if (/argon/i.test(cleaned)) return 'Argon';
  if (/sonnet/i.test(cleaned)) return 'Sonnet';
  if (/opus/i.test(cleaned)) return 'Opus';
  if (/haiku/i.test(cleaned)) return 'Haiku';
  return cleaned.replace(/^gemini-?/i, '');
}

export function compactRosterModel(modelId: string, effort: EffortLevel): string {
  const short = shortModelLabel(modelId);
  const effShort = effort === 'xhigh' ? '极' : (EFFORT_LABELS[effort] ?? effort);
  return `${short}·${effShort}`;
}

export interface TheaterViewState {
  isReplay: boolean;
  day: number;
  weather: WeatherType;
  granary: Inventory;
  campfireLit: boolean;
  leaderId?: string;
  era?: IslandEra;
  villagers: VillagerState[];
  structures: CampStructure[];
  artifacts: IslandArtifact[];
  factions: CampFaction[];
  events: DayEvent[];
  inscriptions: StoneInscription[];
  rumors: RumorRecord[];
  legends: LegendEntry[];
  appliedInterventions: GodIntervention[];
  headline: string;
  thinkingVillagerIds: string[];
}

export function deriveTheaterView(
  run: GameRun,
  replayDay: number | null,
  liveDay: number | null,
  liveEvents: DayEvent[],
  liveAppliedInterventions: GodIntervention[],
): TheaterViewState {
  const allLegends = run.legends ?? [];
  const runStructures = run.structures ?? [];
  const runArtifacts = run.artifacts ?? [];
  const runFactions = run.factions ?? [];

  if (replayDay !== null) {
    const snap: DaySnapshot | undefined = run.history.find(
      (h) => h.day === replayDay,
    );
    if (snap) {
      return {
        isReplay: true,
        day: snap.day,
        weather: snap.weather,
        granary: snap.granary,
        campfireLit: snap.campfireLit,
        leaderId: snap.leaderId,
        era: snap.era ?? run.era,
        villagers: snap.villagers,
        structures: snap.structures ?? runStructures,
        artifacts: snap.artifacts ?? runArtifacts,
        factions: snap.factions ?? runFactions,
        events: snap.events,
        inscriptions: run.inscriptions.filter((ins) => ins.day <= snap.day),
        rumors: run.rumors.filter((r) => r.day <= snap.day),
        legends: allLegends.filter((l) => l.day <= snap.day),
        appliedInterventions: snap.appliedInterventions,
        headline: snap.headline,
        thinkingVillagerIds: [],
      };
    }
  }

  const latestSnap =
    run.history.length > 0 ? run.history[run.history.length - 1] : undefined;
  const inProgressDay =
    liveDay !== null && liveDay > run.currentDay ? liveDay : null;

  if (inProgressDay !== null) {
    return {
      isReplay: false,
      day: inProgressDay,
      weather: run.weather,
      granary: run.granary,
      campfireLit: run.campfireLit,
      leaderId: run.leaderId,
      era: run.era,
      villagers: run.villagers,
      structures: runStructures,
      artifacts: runArtifacts,
      factions: runFactions,
      events: liveEvents,
      inscriptions: run.inscriptions,
      rumors: run.rumors,
      legends: allLegends,
      appliedInterventions: liveAppliedInterventions,
      headline: `第 ${inProgressDay} 天黎明已至，电台正截获各样本的私下盘算…`,
      thinkingVillagerIds: run.thinkingVillagerIds,
    };
  }

  // Mid-day SSE reconnect: currentDay already incremented ahead of latestSnap.day
  const isMidDayReconnect =
    run.currentDay > 0 &&
    (!latestSnap || latestSnap.day !== run.currentDay);

  if (isMidDayReconnect) {
    return {
      isReplay: false,
      day: run.currentDay,
      weather: run.weather,
      granary: run.granary,
      campfireLit: run.campfireLit,
      leaderId: run.leaderId,
      era: run.era,
      villagers: run.villagers,
      structures: runStructures,
      artifacts: runArtifacts,
      factions: runFactions,
      events: liveEvents,
      inscriptions: run.inscriptions,
      rumors: run.rumors,
      legends: allLegends,
      appliedInterventions: liveAppliedInterventions,
      headline: `第 ${run.currentDay} 天演化进行中，电台正在实时同步行动记录…`,
      thinkingVillagerIds: run.thinkingVillagerIds,
    };
  }

  return {
    isReplay: false,
    day: run.currentDay,
    weather: run.weather,
    granary: run.granary,
    campfireLit: run.campfireLit,
    leaderId: run.leaderId,
    era: run.era,
    villagers: run.villagers,
    structures: runStructures,
    artifacts: runArtifacts,
    factions: runFactions,
    events: latestSnap && latestSnap.day === run.currentDay ? latestSnap.events : [],
    inscriptions: run.inscriptions,
    rumors: run.rumors,
    legends: allLegends,
    appliedInterventions:
      latestSnap && latestSnap.day === run.currentDay
        ? latestSnap.appliedInterventions
        : [],
    headline:
      latestSnap && latestSnap.day === run.currentDay
        ? latestSnap.headline
        : '盐雾初散，幸存者刚在荒礁醒来。点击「推进一天」或「自动演化」启动暗箱观测。',
    thinkingVillagerIds: run.thinkingVillagerIds,
  };
}

export function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      out.push(item);
    }
  }
  return out;
}
