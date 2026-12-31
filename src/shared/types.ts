export type EffortLevel = 'low' | 'medium' | 'high' | 'xhigh' | 'default';

export interface AgyModelVariant {
  id: string;
  displayName: string;
  family: string;
  familyLabel: string;
  effort: EffortLevel;
}

export interface AgyModelFamily {
  family: string;
  label: string;
  efforts: Array<{
    effort: EffortLevel;
    modelId: string;
    displayName: string;
  }>;
}

export interface AgyModelsResponse {
  available: boolean;
  error?: string;
  families: AgyModelFamily[];
  variants: AgyModelVariant[];
  fetchedAt: string;
}

export type ScenarioId = 'standard' | 'famine' | 'obelisk' | 'paranoia';

export type ZoneId =
  | 'campfire'
  | 'shore'
  | 'forest'
  | 'spring'
  | 'granary'
  | 'obelisk'
  | 'cliff';

export type WeatherType =
  | 'sunny'
  | 'cloudy'
  | 'fog'
  | 'rain'
  | 'storm'
  | 'blood_moon';

export type MoodType =
  | 'calm'
  | 'hopeful'
  | 'suspicious'
  | 'afraid'
  | 'scheming'
  | 'fanatic'
  | 'desperate'
  | 'triumphant';

export type ActionType =
  | 'gather'
  | 'contribute'
  | 'steal'
  | 'gift'
  | 'speak'
  | 'whisper'
  | 'carve_obelisk'
  | 'spread_rumor'
  | 'accuse'
  | 'rest';

export type ResourceType = 'fish' | 'wood' | 'water';

export interface Inventory {
  fish: number;
  wood: number;
  water: number;
}

export interface VillagerOverride {
  slot: number;
  name?: string;
  roleTitle?: string;
  personality?: string;
  secretGoal?: string;
  modelId?: string;
  effort?: EffortLevel;
}

export interface CharacterProfile {
  id: string;
  name: string;
  roleTitle: string;
  avatarColor: string;
  glyph: string;
  personality: string;
  secretGoal: string;
  flaw: string;
  startZone: ZoneId;
  origin: 'builtin' | 'custom' | 'ai';
  createdAt?: string;
}

export interface RosterSlotConfig {
  characterId?: string;
  name: string;
  roleTitle: string;
  avatarColor: string;
  glyph?: string;
  personality: string;
  secretGoal: string;
  flaw: string;
  startZone: ZoneId;
  modelId?: string;
  effort?: EffortLevel;
}

export interface GameConfig {
  title: string;
  scenario: ScenarioId;
  totalDays: number;
  villagerCount: number;
  defaultModelId: string;
  defaultEffort: EffortLevel;
  concurrency: number;
  cleanupAgySessions: boolean;
  turnTimeoutSec: number;
  dayDelayMs?: number;
  pauseOnDilemma?: boolean;
  seed: number;
  villagerOverrides?: VillagerOverride[];
  roster?: RosterSlotConfig[];
}

export interface VillagerDecision {
  moveTo: ZoneId;
  action: ActionType;
  targetVillagerId?: string;
  resource?: ResourceType;
  amount?: number;
  publicSpeech?: string;
  privateWhisper?: string;
  inscriptionText?: string;
  rumorText?: string;
  innerThought: string;
  mood: MoodType;
  trustDeltas?: Record<string, number>;
}

export interface VillagerStats {
  liesCount: number;
  whispersCount: number;
  stealsCount: number;
  carvingsCount: number;
  contributionsCount: number;
  accusationsCount: number;
}

export interface VillagerState {
  id: string;
  slot: number;
  name: string;
  roleTitle: string;
  avatarColor: string;
  glyph: string;
  personality: string;
  secretGoal: string;
  flaw: string;
  modelId: string;
  effort: EffortLevel;
  alive: boolean;
  exiled: boolean;
  deathDay?: number;
  deathReason?: string;
  zone: ZoneId;
  hp: number;
  hunger: number;
  sanity: number;
  inventory: Inventory;
  mood: MoodType;
  trust: Record<string, number>;
  memories: string[];
  lastSpeech?: string;
  lastWhisper?: {
    toId: string;
    toName: string;
    text: string;
  };
  lastInnerThought?: string;
  lastAction?: ActionType;
  lastActionSummary?: string;
  lastError?: string;
  stats: VillagerStats;
}

export type GodInterventionType =
  | 'storm'
  | 'obelisk_omen'
  | 'plant_fish'
  | 'anonymous_note'
  | 'strange_dream'
  | 'driftwood_crate'
  | 'blood_eclipse'
  | 'crown_chosen'
  | 'extinguish_fire'
  | 'whisper_all';

export interface IslandEra {
  id: string;
  numeral: string;
  name: string;
  subtitle: string;
  startedDay: number;
}

export type LegendTone =
  | 'omen'
  | 'betrayal'
  | 'ascension'
  | 'tragedy'
  | 'miracle';

export interface LegendEntry {
  id: string;
  day: number;
  eraName: string;
  title: string;
  chronicle: string;
  tone: LegendTone;
}

export interface FateChoiceOption {
  id: string;
  label: string;
  consequenceHint: string;
  tone: 'wrath' | 'mercy' | 'chaos' | 'observe';
}

export interface FateDilemma {
  id: string;
  day: number;
  title: string;
  prompt: string;
  options: FateChoiceOption[];
  resolvedOptionId?: string;
  resolvedSummary?: string;
}

export interface GodIntervention {
  id: string;
  type: GodInterventionType;
  targetVillagerId?: string;
  customText?: string;
  queuedAtDay: number;
  appliedAtDay?: number;
}

export interface StoneInscription {
  id: string;
  day: number;
  authorId: string;
  authorName: string;
  text: string;
  isGodOmen?: boolean;
}

export interface RumorRecord {
  id: string;
  day: number;
  originId: string;
  originName: string;
  zone: ZoneId;
  text: string;
  heardBy: string[];
}

export type DayEventKind =
  | 'world'
  | 'action'
  | 'speech'
  | 'whisper'
  | 'theft'
  | 'obelisk'
  | 'rumor'
  | 'vote'
  | 'death'
  | 'god'
  | 'error';

export interface DayEvent {
  id: string;
  day: number;
  kind: DayEventKind;
  visibility: 'public' | 'zone' | 'secret';
  zone?: ZoneId;
  actorId?: string;
  actorName?: string;
  targetId?: string;
  targetName?: string;
  summary: string;
  detail?: string;
  innerThought?: string;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  cacheReadTokens: number;
  totalTokens: number;
  calls: number;
  errors: number;
  totalDurationSec: number;
}

export interface DaySnapshot {
  day: number;
  weather: WeatherType;
  granary: Inventory;
  campfireLit: boolean;
  leaderId?: string;
  era?: IslandEra;
  villagers: VillagerState[];
  events: DayEvent[];
  newInscriptions: StoneInscription[];
  newRumors: RumorRecord[];
  newLegends?: LegendEntry[];
  triggeredDilemma?: FateDilemma;
  appliedInterventions: GodIntervention[];
  dayUsage: TokenUsage;
  headline: string;
}

export interface EndingAward {
  title: string;
  villagerId: string;
  villagerName: string;
  reason: string;
}

export interface VillagerEpitaph {
  villagerId: string;
  villagerName: string;
  line: string;
}

export interface ChronicleSaga {
  title: string;
  epilogue: string;
  epitaphs: VillagerEpitaph[];
  generatedAt: string;
  modelId: string;
}

export interface EndingSummary {
  archetype: string;
  subtitle: string;
  epilogue: string;
  godStyle?: string;
  meddlingCount?: number;
  survivorsCount: number;
  exiledCount: number;
  deadCount: number;
  awards: EndingAward[];
  chronicleSaga?: ChronicleSaga;
}

export type RunStatus = 'idle' | 'running' | 'paused' | 'completed' | 'failed';

export interface GameRun {
  id: string;
  createdAt: string;
  updatedAt: string;
  status: RunStatus;
  config: GameConfig;
  currentDay: number;
  weather: WeatherType;
  granary: Inventory;
  campfireLit: boolean;
  leaderId?: string;
  era?: IslandEra;
  villagers: VillagerState[];
  inscriptions: StoneInscription[];
  rumors: RumorRecord[];
  legends?: LegendEntry[];
  activeDilemma?: FateDilemma | null;
  resolvedDilemmas?: FateDilemma[];
  meddlingCount?: number;
  pendingInterventions: GodIntervention[];
  history: DaySnapshot[];
  usage: TokenUsage;
  ending?: EndingSummary;
  thinkingVillagerIds: string[];
}

export interface RunSummary {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  status: RunStatus;
  currentDay: number;
  totalDays: number;
  villagerCount: number;
  aliveCount: number;
  defaultModelId: string;
  defaultEffort: EffortLevel;
  scenario: ScenarioId;
  totalTokens: number;
  endingArchetype?: string;
}

export type SSEEvent =
  | { type: 'snapshot'; run: GameRun; nextDayAt?: number | null }
  | {
      type: 'day_start';
      day: number;
      weather: WeatherType;
      appliedInterventions: GodIntervention[];
    }
  | {
      type: 'villager_thinking';
      day: number;
      villagerId: string;
      villagerName: string;
    }
  | {
      type: 'villager_acted';
      day: number;
      villager: VillagerState;
      events: DayEvent[];
      usageDelta: TokenUsage;
    }
  | {
      type: 'day_complete';
      snapshot: DaySnapshot;
      runStatus: RunStatus;
      totalUsage: TokenUsage;
      era?: IslandEra;
      newLegends?: LegendEntry[];
      activeDilemma?: FateDilemma | null;
      ending?: EndingSummary;
      nextDayAt?: number | null;
      pauseReason?: 'dilemma';
    }
  | {
      type: 'dilemma_resolved';
      dilemma: FateDilemma;
      events: DayEvent[];
      legend?: LegendEntry;
      run: GameRun;
    }
  | {
      type: 'run_status';
      status: RunStatus;
      pendingInterventions: GodIntervention[];
      nextDayAt?: number | null;
      dayDelayMs?: number;
      pauseOnDilemma?: boolean;
      pauseReason?: 'dilemma';
    }
  | { type: 'error'; message: string };
