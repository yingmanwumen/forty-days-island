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

export type GenderType = '男' | '女' | '非二元';

export type ZoneId =
  | 'campfire'
  | 'shore'
  | 'forest'
  | 'spring'
  | 'granary'
  | 'obelisk'
  | 'cliff';

export type WorldBiomeId =
  | 'salt_atoll'
  | 'volcanic_ash'
  | 'sunken_reef'
  | 'toxic_marsh'
  | 'frost_basalt'
  | 'rust_wasteland';

export type TerrainTile =
  | 'ocean'
  | 'shallow'
  | 'beach'
  | 'grass'
  | 'forest'
  | 'rock'
  | 'clearing'
  | 'spring'
  | 'marsh'
  | 'basalt'
  | 'ruins'
  | 'saltflat'
  | 'ash';

export interface WorldZone {
  id: ZoneId;
  name: string;
  baseKind: ZoneId;
  shortDesc: string;
  resourceHint: string;
  x: number;
  y: number;
  accent: string;
  symbol: string;
  /** 0..100: higher privacy reduces chance of whispers/affairs being caught */
  privacy: number;
  /** 0..100: environmental danger during harsh weather or exploration */
  hazardLevel: number;
  /** 0.7..1.5: resource yield modifier for this procedural zone */
  richness: number;
  /** One-line Dwarf Fortress style landmark pre-history */
  historyLine: string;
}

export interface WorldHistoryEvent {
  id: string;
  yearLabel: string;
  title: string;
  summary: string;
  zoneId?: ZoneId;
  tone: 'founding' | 'cataclysm' | 'wreck' | 'cult' | 'omen';
}

export type WorldMutatorId =
  | 'magnetic_obelisk'
  | 'fertile_shoals'
  | 'aphrodisiac_spores'
  | 'bitter_tide'
  | 'whispering_caves'
  | 'cursed_wreckage'
  | 'blood_cult_ruins'
  | 'abundant_timber';

export interface WorldMutator {
  id: WorldMutatorId;
  name: string;
  icon: string;
  effectSummary: string;
}

export type ArtifactEffectType =
  | 'charisma'
  | 'stealth'
  | 'medical'
  | 'sanity_shield'
  | 'romance_aura'
  | 'obelisk_power'
  | 'harvest_boost';

export interface IslandArtifact {
  id: string;
  name: string;
  glyph: string;
  originStory: string;
  effectType: ArtifactEffectType;
  effectDesc: string;
  foundZone: ZoneId;
  discoveredDay?: number;
  holderId?: string;
}

export type StructureType =
  | 'watchtower'
  | 'smokehouse'
  | 'shelter'
  | 'shrine'
  | 'still'
  | 'palisade';

export interface CampStructure {
  id: string;
  type: StructureType;
  name: string;
  zone: ZoneId;
  builtDay: number;
  builderId: string;
  builderName: string;
  durability: number;
  effectDesc: string;
}

export type ConditionType =
  | 'salt_fever'
  | 'paranoia_rot'
  | 'injured'
  | 'lovesick'
  | 'pregnant'
  | 'blessed';

export interface VillagerCondition {
  type: ConditionType;
  label: string;
  sinceDay: number;
  severity: number;
  sourceId?: string;
  detail?: string;
}

export interface CampFaction {
  id: string;
  name: string;
  creed: string;
  color: string;
  foundedDay: number;
  founderId: string;
  memberIds: string[];
}

export interface WorldPalette {
  oceanDeep: string;
  oceanMid: string;
  shallow: string;
  beach: string;
  landLow: string;
  landHigh: string;
  forest: string;
  rock: string;
  accent: string;
}

export interface GeneratedWorld {
  seed: number;
  worldName: string;
  epithet: string;
  biome: WorldBiomeId;
  biomeName: string;
  climateTag: string;
  width: number;
  height: number;
  grid: TerrainTile[][];
  zones: WorldZone[];
  history: WorldHistoryEvent[];
  mutators: WorldMutator[];
  hiddenArtifacts: IslandArtifact[];
  openingInscription: string;
  palette: WorldPalette;
}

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
  | 'triumphant'
  | 'smitten'
  | 'heartbroken';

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
  | 'rest'
  | 'flirt'
  | 'intimate'
  | 'marry'
  | 'breakup'
  | 'build'
  | 'explore'
  | 'treat'
  | 'ritual';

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
  gender?: GenderType;
  faction?: string;
  backstory?: string;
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
  gender?: GenderType;
  faction?: string;
  backstory?: string;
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
  worldBiome?: WorldBiomeId | 'random';
  totalDays: number;
  villagerCount: number;
  defaultModelId: string;
  defaultEffort: EffortLevel;
  concurrency: number;
  cleanupAgySessions: boolean;
  sessionReuse?: boolean;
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
  structureType?: StructureType;
  ritualKind?: 'bless' | 'curse' | 'cult';
  publicSpeech?: string;
  privateWhisper?: string;
  inscriptionText?: string;
  rumorText?: string;
  innerThought: string;
  mood: MoodType;
  trustDeltas?: Record<string, number>;
  romanceDeltas?: Record<string, number>;
}

export interface VillagerStats {
  liesCount: number;
  whispersCount: number;
  stealsCount: number;
  carvingsCount: number;
  contributionsCount: number;
  accusationsCount: number;
  flirtsCount?: number;
  intimaciesCount?: number;
  affairsCount?: number;
  marriagesCount?: number;
  heartbreaksCount?: number;
  buildsCount?: number;
  explorationsCount?: number;
  healsCount?: number;
  ritualsCount?: number;
}

export interface PregnancyState {
  partnerId: string;
  partnerName: string;
  sinceDay: number;
  secret?: boolean;
}

export interface VillagerState {
  id: string;
  slot: number;
  name: string;
  roleTitle: string;
  gender?: GenderType;
  faction?: string;
  backstory?: string;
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
  romance?: Record<string, number>;
  loverIds?: string[];
  spouseId?: string;
  marriageDay?: number;
  pregnantBy?: PregnancyState;
  lastIntimacyDay?: number;
  conditions?: VillagerCondition[];
  artifactIds?: string[];
  factionId?: string;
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
  agySessionId?: string;
  agySessionModelId?: string;
  agySessionUsage?: TokenUsage;
  agySessionLastDay?: number;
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
  | 'whisper_all'
  | 'aphrodisiac_mist'
  | 'expose_affair'
  | 'salt_plague'
  | 'drop_artifact';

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
  | 'miracle'
  | 'romance'
  | 'scandal'
  | 'discovery';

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
  | 'error'
  | 'romance'
  | 'scandal'
  | 'random'
  | 'structure'
  | 'artifact'
  | 'disease'
  | 'ritual';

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
  structures?: CampStructure[];
  artifacts?: IslandArtifact[];
  factions?: CampFaction[];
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
  world?: GeneratedWorld;
  currentDay: number;
  weather: WeatherType;
  granary: Inventory;
  campfireLit: boolean;
  leaderId?: string;
  era?: IslandEra;
  villagers: VillagerState[];
  structures?: CampStructure[];
  artifacts?: IslandArtifact[];
  factions?: CampFaction[];
  inscriptions: StoneInscription[];
  rumors: RumorRecord[];
  legends?: LegendEntry[];
  activeDilemma?: FateDilemma | null;
  resolvedDilemmas?: FateDilemma[];
  meddlingCount?: number;
  recentRandomEventIds?: string[];
  aphrodisiacNightDay?: number;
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
  worldName?: string;
  biomeName?: string;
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
