import { ISLAND_ZONES, ZONE_MAP } from './island.js';
import type {
  ArtifactEffectType,
  GeneratedWorld,
  IslandArtifact,
  TerrainTile,
  WorldBiomeId,
  WorldHistoryEvent,
  WorldMutator,
  WorldMutatorId,
  WorldPalette,
  WorldZone,
  ZoneId,
} from './types.js';

export const WORLD_WIDTH = 13;
export const WORLD_HEIGHT = 10;

export interface WorldBiomeSpec {
  id: WorldBiomeId;
  name: string;
  climateTag: string;
  tagline: string;
  palette: WorldPalette;
}

export const WORLD_BIOMES: Array<{
  id: WorldBiomeId;
  name: string;
  climateTag: string;
  tagline: string;
  palette: WorldPalette;
}> = [
  {
    id: 'salt_atoll',
    name: '黑盐环礁',
    climateTag: '咸雾烈风 · 卤壳滩涂',
    tagline: '苍白盐滩环抱灰蓝礁海，焦琥珀色火光在盐雾里明灭不定。',
    palette: {
      oceanDeep: '#09141d',
      oceanMid: '#122636',
      shallow: '#254a5d',
      beach: '#c7c2ae',
      landLow: '#8a9188',
      landHigh: '#596362',
      forest: '#2b4f45',
      rock: '#434b52',
      accent: '#d97706',
    },
  },
  {
    id: 'volcanic_ash',
    name: '灰烬火山岛',
    climateTag: '硫烟炽灰 · 玄武断层',
    tagline: '黑曜玄武岩脊切开焦炭海面，暗红火山灰下仍涌动硫磺热泉。',
    palette: {
      oceanDeep: '#120d10',
      oceanMid: '#24181b',
      shallow: '#452829',
      beach: '#63534e',
      landLow: '#48403e',
      landHigh: '#2f292a',
      forest: '#403b2c',
      rock: '#242022',
      accent: '#ea580c',
    },
  },
  {
    id: 'sunken_reef',
    name: '沉船骨礁',
    climateTag: '暗潮锈雾 · 舰骸浅滩',
    tagline: '数十艘旧世铁壳船斜插幽暗深海，铜绿浅滩遍布割骨钢肋。',
    palette: {
      oceanDeep: '#071318',
      oceanMid: '#0e252c',
      shallow: '#1d4f4f',
      beach: '#8f8470',
      landLow: '#5a6357',
      landHigh: '#4b4741',
      forest: '#24463d',
      rock: '#524038',
      accent: '#2dd4bf',
    },
  },
  {
    id: 'toxic_marsh',
    name: '腐绿毒泽',
    climateTag: '瘴气阴潮 · 菌林焦泥',
    tagline: '荧光菌林攀附在焦油泥沼之上，幽绿毒雾将每次喘息染上腥甜。',
    palette: {
      oceanDeep: '#09140f',
      oceanMid: '#13271e',
      shallow: '#234a34',
      beach: '#6c7353',
      landLow: '#3d5234',
      landHigh: '#2b3b29',
      forest: '#255c3c',
      rock: '#3a4239',
      accent: '#84cc16',
    },
  },
  {
    id: 'frost_basalt',
    name: '寒盐玄武礁',
    climateTag: '凛冽冻潮 · 冰裂黑岩',
    tagline: '冷钢色海浪拍击冰蚀黑岩，冻裂的盐湖在铅灰天穹下泛着寒芒。',
    palette: {
      oceanDeep: '#08111c',
      oceanMid: '#14263b',
      shallow: '#2b4d6b',
      beach: '#9db1bf',
      landLow: '#667b8c',
      landHigh: '#445463',
      forest: '#24434f',
      rock: '#303b47',
      accent: '#38bdf8',
    },
  },
  {
    id: 'rust_wasteland',
    name: '铁锈废土堡',
    climateTag: '赤尘磁暴 · 残垣钢骨',
    tagline: '风蚀红沙掩埋旧世混凝土要塞，残塔顶端偶有紫电磁暴嘶鸣。',
    palette: {
      oceanDeep: '#130e17',
      oceanMid: '#241a29',
      shallow: '#443045',
      beach: '#a66d53',
      landLow: '#7d4f3d',
      landHigh: '#593d35',
      forest: '#4d432e',
      rock: '#4b4447',
      accent: '#a855f7',
    },
  },
];

const BIOME_MAP: Record<WorldBiomeId, WorldBiomeSpec> = Object.fromEntries(
  WORLD_BIOMES.map((b) => [b.id, b]),
) as Record<WorldBiomeId, WorldBiomeSpec>;

export const WORLD_MUTATOR_CATALOG: Record<WorldMutatorId, WorldMutator> = {
  magnetic_obelisk: {
    id: 'magnetic_obelisk',
    name: '磁化碑心',
    icon: '🧲',
    effectSummary: '石碑压电晶芯异常活跃，刻碑与秘仪感召大增，血月异象更易动摇心神。',
  },
  fertile_shoals: {
    id: 'fertile_shoals',
    name: '丰饶潮坪',
    icon: '🐟',
    effectSummary: '暗流在此回旋聚拢鱼群与黑壳盐蚝，沿岸捕捞产出显著提高。',
  },
  aphrodisiac_spores: {
    id: 'aphrodisiac_spores',
    name: '绯雾孢林',
    icon: '🌸',
    effectSummary: '密林夜露夹带微醺甜香孢粉，众人情欲更易躁动，私会冲动难以压抑。',
  },
  bitter_tide: {
    id: 'bitter_tide',
    name: '苦卤恶潮',
    icon: '🌊',
    effectSummary: '高盐黑卤频频倒灌浅滩与裂谷，采集鱼水常遇减产与腐蚀风险。',
  },
  whispering_caves: {
    id: 'whispering_caves',
    name: '回音岩隙',
    icon: '🕳',
    effectSummary: '地下蜂窝溶洞会将低语传向四方，各地隐秘度下降，私聊与偷情更易败露。',
  },
  cursed_wreckage: {
    id: 'cursed_wreckage',
    name: '沉骸秘藏',
    icon: '⚓',
    effectSummary: '礁湾与残垣深埋旧世沉船遗物，探索发掘率大涨，但旧毒与锈刃陷阱更多。',
  },
  blood_cult_ruins: {
    id: 'blood_cult_ruins',
    name: '血潮古祭',
    icon: '🩸',
    effectSummary: '岛上遍布暗潮旧教刻痕，秘仪施法与秘密结社更容易聚众成形。',
  },
  abundant_timber: {
    id: 'abundant_timber',
    name: '铁桦密木',
    icon: '🪵',
    effectSummary: '耐盐铁桦与冲岸船木极为丰厚，筑造营地设施的木材消耗大幅降低。',
  },
};

const ALL_MUTATOR_IDS: WorldMutatorId[] = [
  'magnetic_obelisk',
  'fertile_shoals',
  'aphrodisiac_spores',
  'bitter_tide',
  'whispering_caves',
  'cursed_wreckage',
  'blood_cult_ruins',
  'abundant_timber',
];

const BIOME_MUTATOR_AFFINITY: Record<WorldBiomeId, WorldMutatorId[]> = {
  salt_atoll: ['fertile_shoals', 'bitter_tide', 'whispering_caves', 'magnetic_obelisk'],
  volcanic_ash: ['magnetic_obelisk', 'blood_cult_ruins', 'bitter_tide', 'whispering_caves'],
  sunken_reef: ['cursed_wreckage', 'fertile_shoals', 'abundant_timber', 'whispering_caves'],
  toxic_marsh: ['aphrodisiac_spores', 'bitter_tide', 'abundant_timber', 'blood_cult_ruins'],
  frost_basalt: ['whispering_caves', 'bitter_tide', 'magnetic_obelisk', 'cursed_wreckage'],
  rust_wasteland: ['magnetic_obelisk', 'cursed_wreckage', 'blood_cult_ruins', 'abundant_timber'],
};

const FALLBACK_ZONE_DEFAULTS: Record<
  ZoneId,
  { privacy: number; hazardLevel: number; richness: number; historyLine: string }
> = {
  campfire: {
    privacy: 14,
    hazardLevel: 12,
    richness: 1,
    historyLine: '旧世海岸灯塔的六角石基上，第 39 号船幸存者曾点燃过最后一堆求救柴火。',
  },
  shore: {
    privacy: 42,
    hazardLevel: 44,
    richness: 1.05,
    historyLine: '三年前失事的第 39 号渡盐船锈壳至今斜插在黑玄武礁间，潮落时露出船舱残骨。',
  },
  forest: {
    privacy: 85,
    hazardLevel: 34,
    richness: 1.05,
    historyLine: '灰潮后疯长的耐盐铁桦林深处留有前人伐木桩与几处仅容两人避雨的岩洞。',
  },
  spring: {
    privacy: 52,
    hazardLevel: 22,
    richness: 1.05,
    historyLine: '裂谷岩床下埋着旧世烧结滤石，日夜将渗入地表的黑盐卤水滤成清冽淡泉。',
  },
  granary: {
    privacy: 28,
    hazardLevel: 16,
    richness: 1,
    historyLine: '遇难船工拆下船壳铁皮搭成的补给棚，梁柱上至今留着刀刻的分粮账痕。',
  },
  obelisk: {
    privacy: 62,
    hazardLevel: 50,
    richness: 0.95,
    historyLine: '旧世黑盐气象观测站的磁化塔心，每逢气压骤降便会回温低鸣。',
  },
  cliff: {
    privacy: 88,
    hazardLevel: 76,
    richness: 0.9,
    historyLine: '悬海三十丈的断崖信号台，报废短波盒偶尔会漏出“样本正常”的冰冷杂音。',
  },
};

interface ArtifactTemplate {
  effectType: ArtifactEffectType;
  effectDesc: string;
  glyphs: string[];
  adjectives: string[];
  nouns: string[];
  storyAngles: string[];
}

const ARTIFACT_TEMPLATES: ArtifactTemplate[] = [
  {
    effectType: 'charisma',
    effectDesc: '佩戴者言语极具煽动力，演说与号召投票时更易博取信任。',
    glyphs: ['哨', '印', '徽', '铃'],
    adjectives: ['镀铜', '旧港', '潮官', '鎏盐', '赤金', '渡船'],
    nouns: ['指挥哨', '船长印鉴', '议事响铃', '灯塔徽章', '传令号角'],
    storyAngles: [
      '曾属于第 39 号船最后一任发令官，柄身刻满压制哗变的指痕',
      '原是旧港航务议会的信物，在灰潮撤离夜随沉船漂入此礁',
      '历代管事者在营火前宣读配给令时必握此物，表面已被掌汗磨得发亮',
    ],
  },
  {
    effectType: 'stealth',
    effectDesc: '行动如影无声，潜行偷窃、散播暗流与隐秘行动大幅降低暴露风险。',
    glyphs: ['衣', '钥', '匣', '面'],
    adjectives: ['灰雾', '油布', '哑铁', '影织', '黑盐', '无声'],
    nouns: ['潜行披风', '万能撬匙', '暗格机匣', '夜行面罩', '鸦羽短靴'],
    storyAngles: [
      '灰潮拾荒客用防潮帆布与黑盐炭灰反复鞣制而成，夜色下几乎与礁岩融为一体',
      '旧世偷渡客藏在船底夹层里的吃饭家伙，曾撬开过三座港城盐仓',
      '失踪的守仓人在逃亡前埋于暗处，连同半页未写完的密道草图',
    ],
  },
  {
    effectType: 'medical',
    effectDesc: '救治伤病效果倍增，可根除黑盐热与创伤，大幅挽回生机。',
    glyphs: ['刃', '瓶', '针', '囊'],
    adjectives: ['灰医', '骨柄', '青瓷', '蒸馏', '铁锈', '圣盐'],
    nouns: ['柳叶手术刀', '精滤药瓶', '银针缝盒', '止血药匣', '解毒铜壶'],
    storyAngles: [
      '铁锈医社首席赤脚医官的随身器物，曾在黑盐热爆发时救活半船水手',
      '旧世港城检疫所遗留的精密器具，密封蜡层至今未曾受潮腐坏',
      '一位无名药徒临终前用油纸三层包好埋下，盼后来者不必再听人咳血而死',
    ],
  },
  {
    effectType: 'sanity_shield',
    effectDesc: '镇定神智，抵御血月低语、石碑幻象与漫长孤岛夜带来的精神侵蚀。',
    glyphs: ['镜', '钟', '晶', '灯'],
    adjectives: ['静心', '水银', '铅壳', '白晶', '镇魂', '旧世'],
    nouns: ['怀表残机', '定神棱镜', '风暴矿灯', '盐纹念珠', '石英音叉'],
    storyAngles: [
      '黑盐观测学会用以对抗压电低频噪声的校准器，贴耳可闻规律轻响',
      '旧灯塔守望人独居七年未疯的依仗，外壳上刻着密密麻麻的潮汐日期',
      '从黑曜晶脉边沿剥落的白石英伴生体，握在掌心时总比海风凉上三分',
    ],
  },
  {
    effectType: 'romance_aura',
    effectDesc: '散发令人目眩的危险魅力，调情升温更快且更容易促成暗夜缠绵。',
    glyphs: ['囊', '簪', '戒', '香'],
    adjectives: ['绯孢', '琥珀', '暖麝', '红盐', '暗潮', '鎏金'],
    nouns: ['微醺香囊', '珊瑚发簪', '双环情戒', '海蜜膏盒', '丝绒颈带'],
    storyAngles: [
      '封存着灰潮前歌女珍藏的暖香与岛上绯色孢粉，微温便散出撩人心魄的气息',
      '第 39 号船一对私奔男女在绝境中互赠的定情物，失踪后只余此物落入岩缝',
      '据传浸过黑盐暖泉的红晶饰物，佩戴者在火光映照下格外令人移不开眼',
    ],
  },
  {
    effectType: 'obelisk_power',
    effectDesc: '与磁化黑曜石碑强烈共鸣，刻写铭文与执行秘仪时威慑力与灵验度暴涨。',
    glyphs: ['碑', '盘', '契', '骨'],
    adjectives: ['黑曜', '压电', '血纹', '磁暴', '深渊', '蚀月'],
    nouns: ['刻石凿', '观测星盘', '黑盐圣契', '共振晶芯', '祭祀铜匕'],
    storyAngles: [
      '原为旧世气象站塔心的备用压电模块，靠近石碑时会发出低沉蜂鸣',
      '暗潮信徒长老以血卤淬火的仪式器，刃面残留着未曾褪尽的暗紫磁纹',
      '从石碑底座裂缝中震落的古玄武残片，似能回应天穹之外“观测者”的频段',
    ],
  },
  {
    effectType: 'harvest_boost',
    effectDesc: '顺应潮汐与地脉的旧世巧器，采集鱼干、柴薪或淡水时常获额外丰收。',
    glyphs: ['钩', '斧', '网', '盘'],
    adjectives: ['锻钢', '潮汐', '双刃', '耐盐', '滤石', '沉船'],
    nouns: ['捕鱼叉', '伐木手斧', '铜丝密网', '净水铜漏', '航海罗盘'],
    storyAngles: [
      '盐港老船工用船锚残钢反复锻打的利器，斩木叉鱼皆如切脂',
      '旧世海事队配发的求生工具，沾满干涸盐霜却依旧锋利无比',
      '前批遇难者在最饥饿的冬天改制而成，救过营地三次断粮之危',
    ],
  },
];

// Deterministic seed hashing + Mulberry32 PRNG
function hashSeed(seed: number): number {
  let h = (Math.trunc(Number.isFinite(seed) ? seed : 40) | 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createMulberry32(seed: number): () => number {
  let a = hashSeed(seed);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function randInt(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

function randRange(rng: () => number, min: number, max: number): number {
  return min + rng() * (max - min);
}

function pick<T>(rng: () => number, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length) % arr.length];
}

function shuffle<T>(rng: () => number, arr: readonly T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function manhattan(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

// Smooth 2D value noise for organic coastlines and biome patches
function createNoiseField(width: number, height: number, rng: () => number): number[][] {
  const coarseW = Math.ceil(width / 2) + 2;
  const coarseH = Math.ceil(height / 2) + 2;
  const coarse: number[][] = Array.from({ length: coarseH }, () =>
    Array.from({ length: coarseW }, () => rng()),
  );
  const fine: number[][] = Array.from({ length: height }, () =>
    Array.from({ length: width }, () => rng()),
  );

  const out: number[][] = [];
  for (let y = 0; y < height; y += 1) {
    const row: number[] = [];
    const gy = y / 2;
    const y0 = Math.floor(gy);
    const fy = gy - y0;
    const sy = fy * fy * (3 - 2 * fy);
    for (let x = 0; x < width; x += 1) {
      const gx = x / 2;
      const x0 = Math.floor(gx);
      const fx = gx - x0;
      const sx = fx * fx * (3 - 2 * fx);
      const v00 = coarse[y0][x0];
      const v10 = coarse[y0][x0 + 1];
      const v01 = coarse[y0 + 1][x0];
      const v11 = coarse[y0 + 1][x0 + 1];
      const top = v00 + (v10 - v00) * sx;
      const bot = v01 + (v11 - v01) * sx;
      const smooth = top + (bot - top) * sy;
      row.push(smooth * 0.68 + fine[y][x] * 0.32);
    }
    out.push(row);
  }
  return out;
}

type IslandShapeArchetype =
  | 'crescent'
  | 'twin_lobe'
  | 'atoll_cove'
  | 'jagged_spur'
  | 'tilted_ridge';

interface Blob {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  angle: number;
  weight: number;
}

function evalBlob(x: number, y: number, b: Blob): number {
  const dx = x - b.cx;
  const dy = y - b.cy;
  const cos = Math.cos(b.angle);
  const sin = Math.sin(b.angle);
  const rx = (dx * cos + dy * sin) / b.rx;
  const ry = (-dx * sin + dy * cos) / b.ry;
  const d2 = rx * rx + ry * ry;
  return b.weight * Math.exp(-d2 * 1.15);
}

interface TerrainBuildResult {
  grid: TerrainTile[][];
  landMask: boolean[][];
  elevation: number[][];
  moisture: number[][];
  distFromWater: number[][];
}

function generateTerrain(
  width: number,
  height: number,
  biome: WorldBiomeId,
  rng: () => number,
): TerrainBuildResult {
  const noiseElev = createNoiseField(width, height, rng);
  const moisture = createNoiseField(width, height, rng);
  const detailNoise = createNoiseField(width, height, rng);

  const shape = pick<IslandShapeArchetype>(rng, [
    'crescent',
    'twin_lobe',
    'atoll_cove',
    'jagged_spur',
    'tilted_ridge',
  ]);

  const cxBase = (width - 1) / 2 + randRange(rng, -0.7, 0.7);
  const cyBase = (height - 1) / 2 + randRange(rng, -0.5, 0.5);
  const blobs: Blob[] = [];

  if (shape === 'crescent') {
    const coveAngle = randRange(rng, 0, Math.PI * 2);
    blobs.push({
      cx: cxBase,
      cy: cyBase,
      rx: randRange(rng, 3.6, 4.5),
      ry: randRange(rng, 2.7, 3.4),
      angle: randRange(rng, -0.5, 0.5),
      weight: 1.1,
    });
    // Two horns
    for (const sign of [-1, 1]) {
      const a = coveAngle + sign * randRange(rng, 1.1, 1.55);
      blobs.push({
        cx: cxBase + Math.cos(a) * randRange(rng, 2.1, 3.0),
        cy: cyBase + Math.sin(a) * randRange(rng, 1.5, 2.2),
        rx: randRange(rng, 2.0, 2.8),
        ry: randRange(rng, 1.6, 2.2),
        angle: a,
        weight: 0.78,
      });
    }
    // Deep carved bay
    blobs.push({
      cx: cxBase + Math.cos(coveAngle) * randRange(rng, 2.2, 3.2),
      cy: cyBase + Math.sin(coveAngle) * randRange(rng, 1.6, 2.3),
      rx: randRange(rng, 1.8, 2.5),
      ry: randRange(rng, 1.5, 2.1),
      angle: coveAngle,
      weight: -1.15,
    });
  } else if (shape === 'twin_lobe') {
    const axis = randRange(rng, -0.65, 0.65);
    const sepX = Math.cos(axis) * randRange(rng, 2.0, 2.8);
    const sepY = Math.sin(axis) * randRange(rng, 1.2, 1.8);
    blobs.push(
      {
        cx: cxBase - sepX,
        cy: cyBase - sepY,
        rx: randRange(rng, 2.4, 3.1),
        ry: randRange(rng, 2.1, 2.8),
        angle: randRange(rng, -0.8, 0.8),
        weight: 1.0,
      },
      {
        cx: cxBase + sepX,
        cy: cyBase + sepY,
        rx: randRange(rng, 2.3, 3.1),
        ry: randRange(rng, 2.0, 2.8),
        angle: randRange(rng, -0.8, 0.8),
        weight: 0.96,
      },
      // Narrow isthmus connector
      {
        cx: cxBase,
        cy: cyBase,
        rx: randRange(rng, 1.8, 2.4),
        ry: randRange(rng, 1.3, 1.8),
        angle: axis,
        weight: 0.62,
      },
    );
    // Pinch bays on perpendicular sides
    const perp = axis + Math.PI / 2;
    blobs.push({
      cx: cxBase + Math.cos(perp) * randRange(rng, 2.1, 2.9),
      cy: cyBase + Math.sin(perp) * randRange(rng, 1.8, 2.4),
      rx: 1.7,
      ry: 1.5,
      angle: perp,
      weight: -0.7,
    });
  } else if (shape === 'atoll_cove') {
    const ringCount = 4;
    const baseAngle = randRange(rng, 0, Math.PI * 2);
    for (let i = 0; i < ringCount; i += 1) {
      const a = baseAngle + (i / ringCount) * Math.PI * 2 + randRange(rng, -0.25, 0.25);
      blobs.push({
        cx: cxBase + Math.cos(a) * randRange(rng, 2.0, 2.9),
        cy: cyBase + Math.sin(a) * randRange(rng, 1.3, 2.0),
        rx: randRange(rng, 2.1, 2.8),
        ry: randRange(rng, 1.7, 2.3),
        angle: a,
        weight: i === 0 ? 0.55 : 0.95,
      });
    }
    // Central shallow depression / inlet
    blobs.push({
      cx: cxBase + randRange(rng, -0.6, 0.6),
      cy: cyBase + randRange(rng, -0.4, 0.4),
      rx: randRange(rng, 1.3, 1.8),
      ry: randRange(rng, 1.1, 1.5),
      angle: 0,
      weight: -0.35,
    });
  } else if (shape === 'jagged_spur') {
    blobs.push({
      cx: cxBase,
      cy: cyBase,
      rx: randRange(rng, 2.7, 3.4),
      ry: randRange(rng, 2.1, 2.7),
      angle: randRange(rng, -0.5, 0.5),
      weight: 1.0,
    });
    const spurCount = 3;
    const startA = randRange(rng, 0, Math.PI * 2);
    for (let i = 0; i < spurCount; i += 1) {
      const a = startA + (i / spurCount) * Math.PI * 2 + randRange(rng, -0.35, 0.35);
      blobs.push({
        cx: cxBase + Math.cos(a) * randRange(rng, 2.6, 3.6),
        cy: cyBase + Math.sin(a) * randRange(rng, 1.7, 2.5),
        rx: randRange(rng, 1.8, 2.4),
        ry: randRange(rng, 1.2, 1.7),
        angle: a,
        weight: 0.76,
      });
    }
    const biteA = startA + Math.PI / 3;
    blobs.push({
      cx: cxBase + Math.cos(biteA) * 2.8,
      cy: cyBase + Math.sin(biteA) * 2.0,
      rx: 1.6,
      ry: 1.4,
      angle: biteA,
      weight: -0.82,
    });
  } else {
    // tilted_ridge
    const tilt = randRange(rng, -0.85, 0.85);
    blobs.push(
      {
        cx: cxBase,
        cy: cyBase,
        rx: randRange(rng, 4.1, 5.0),
        ry: randRange(rng, 2.1, 2.7),
        angle: tilt,
        weight: 1.08,
      },
      {
        cx: cxBase + randRange(rng, -2.4, 2.4),
        cy: cyBase + randRange(rng, -1.5, 1.5),
        rx: randRange(rng, 2.0, 2.7),
        ry: randRange(rng, 1.6, 2.2),
        angle: tilt + 0.8,
        weight: 0.65,
      },
      {
        cx: cxBase + Math.cos(tilt + Math.PI / 2) * 2.4,
        cy: cyBase + Math.sin(tilt + Math.PI / 2) * 1.9,
        rx: 1.9,
        ry: 1.5,
        angle: tilt,
        weight: -0.78,
      },
    );
  }

  // Evaluate raw elevation; keep outermost 1-tile ocean frame strictly water
  const elevation: number[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => {
      if (x === 0 || x === width - 1 || y === 0 || y === height - 1) {
        return -1;
      }
      let h = 0;
      for (const b of blobs) {
        h += evalBlob(x, y, b);
      }
      // Subtle edge taper on second ring so coastlines feel organic
      const edgeDist = Math.min(x, width - 1 - x, y, height - 1 - y);
      const edgePenalty = edgeDist === 1 ? 0.14 : 0;
      return h + (noiseElev[y][x] - 0.5) * 0.52 - edgePenalty;
    }),
  );

  // Target connected land count strictly within 38..58 (use 42..54 for strong silhouette diversity)
  const targetLand = randInt(rng, 42, 54);
  const innerCoords: Array<{ x: number; y: number; e: number }> = [];
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      innerCoords.push({ x, y, e: elevation[y][x] });
    }
  }
  innerCoords.sort((a, b) => b.e - a.e);

  const landMask: boolean[][] = Array.from({ length: height }, () =>
    Array.from({ length: width }, () => false),
  );
  for (let i = 0; i < targetLand && i < innerCoords.length; i += 1) {
    const c = innerCoords[i];
    landMask[c.y][c.x] = true;
  }

  // Guarantee a single 4-connected main landmass
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const;

  const extractComponents = (): Array<Array<{ x: number; y: number }>> => {
    const visited: boolean[][] = Array.from({ length: height }, () =>
      Array.from({ length: width }, () => false),
    );
    const comps: Array<Array<{ x: number; y: number }>> = [];
    for (let y = 1; y < height - 1; y += 1) {
      for (let x = 1; x < width - 1; x += 1) {
        if (!landMask[y][x] || visited[y][x]) continue;
        const queue: Array<{ x: number; y: number }> = [{ x, y }];
        visited[y][x] = true;
        const comp: Array<{ x: number; y: number }> = [];
        while (queue.length > 0) {
          const cur = queue.shift()!;
          comp.push(cur);
          for (const [dx, dy] of dirs) {
            const nx = cur.x + dx;
            const ny = cur.y + dy;
            if (
              nx > 0 &&
              nx < width - 1 &&
              ny > 0 &&
              ny < height - 1 &&
              landMask[ny][nx] &&
              !visited[ny][nx]
            ) {
              visited[ny][nx] = true;
              queue.push({ x: nx, y: ny });
            }
          }
        }
        comps.push(comp);
      }
    }
    comps.sort((a, b) => b.length - a.length);
    return comps;
  };

  const comps = extractComponents();
  if (comps.length > 1) {
    // Keep only the largest component
    for (let c = 1; c < comps.length; c += 1) {
      for (const cell of comps[c]) {
        landMask[cell.y][cell.x] = false;
      }
    }
  }

  let landCount = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      if (landMask[y][x]) landCount += 1;
    }
  }

  // Grow along highest-elevation adjacent frontier if pruning dropped below targetLand
  while (landCount < Math.max(40, targetLand)) {
    let best: { x: number; y: number; score: number } | null = null;
    for (let y = 1; y < height - 1; y += 1) {
      for (let x = 1; x < width - 1; x += 1) {
        if (landMask[y][x]) continue;
        let landNeighbors = 0;
        for (const [dx, dy] of dirs) {
          if (landMask[y + dy][x + dx]) landNeighbors += 1;
        }
        if (landNeighbors === 0) continue;
        const score = elevation[y][x] + landNeighbors * 0.12;
        if (!best || score > best.score) {
          best = { x, y, score };
        }
      }
    }
    if (!best) break;
    landMask[best.y][best.x] = true;
    landCount += 1;
  }

  // Fill completely enclosed single-tile holes so there are no ugly 1-tile ocean dots inside land
  for (let y = 2; y < height - 2; y += 1) {
    for (let x = 2; x < width - 2; x += 1) {
      if (landMask[y][x]) continue;
      if (
        landMask[y - 1][x] &&
        landMask[y + 1][x] &&
        landMask[y][x - 1] &&
        landMask[y][x + 1] &&
        landCount < 58
      ) {
        landMask[y][x] = true;
        landCount += 1;
      }
    }
  }

  // BFS distance from water for all land tiles
  const distFromWater: number[][] = Array.from({ length: height }, () =>
    Array.from({ length: width }, () => 0),
  );
  const bfsQueue: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!landMask[y][x]) {
        bfsQueue.push({ x, y });
      } else {
        distFromWater[y][x] = 99;
      }
    }
  }
  while (bfsQueue.length > 0) {
    const cur = bfsQueue.shift()!;
    const nextDist = distFromWater[cur.y][cur.x] + 1;
    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx >= 0 && nx < width && ny >= 0 && ny < height && distFromWater[ny][nx] > nextDist) {
        distFromWater[ny][nx] = nextDist;
        bfsQueue.push({ x: nx, y: ny });
      }
    }
  }

  // Normalize elevation on land tiles to 0..1 for biome terrain layering
  let minLandE = Infinity;
  let maxLandE = -Infinity;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      if (!landMask[y][x]) continue;
      minLandE = Math.min(minLandE, elevation[y][x]);
      maxLandE = Math.max(maxLandE, elevation[y][x]);
    }
  }
  const eSpan = Math.max(0.001, maxLandE - minLandE);

  const grid: TerrainTile[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x): TerrainTile => {
      if (!landMask[y][x]) {
        // Check 4-neighbors and diagonal neighbors for shallow shelf
        let orthoLand = false;
        let diagLand = false;
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            if (dx === 0 && dy === 0) continue;
            const nx = x + dx;
            const ny = y + dy;
            if (nx >= 0 && nx < width && ny >= 0 && ny < height && landMask[ny][nx]) {
              if (dx === 0 || dy === 0) orthoLand = true;
              else diagLand = true;
            }
          }
        }
        if (orthoLand) return 'shallow';
        if (diagLand && detailNoise[y][x] > 0.36) return 'shallow';
        return 'ocean';
      }

      const normE = (elevation[y][x] - minLandE) / eSpan;
      const moist = moisture[y][x];
      const det = detailNoise[y][x];
      const coast = distFromWater[y][x] === 1;

      switch (biome) {
        case 'salt_atoll': {
          if (coast) {
            if (normE > 0.72) return 'basalt';
            return det > 0.44 ? 'saltflat' : 'beach';
          }
          if (normE > 0.76) return det > 0.55 ? 'ruins' : 'rock';
          if (moist > 0.58) return 'forest';
          if (det > 0.62) return 'saltflat';
          return 'grass';
        }
        case 'volcanic_ash': {
          if (coast) {
            if (det > 0.52) return 'basalt';
            return det > 0.24 ? 'ash' : 'beach';
          }
          if (normE > 0.68) return det > 0.45 ? 'basalt' : 'rock';
          if (moist > 0.64) return 'forest';
          if (det > 0.32) return 'ash';
          return det > 0.14 ? 'clearing' : 'grass';
        }
        case 'sunken_reef': {
          if (coast) {
            if (det > 0.68) return 'ruins';
            return det > 0.32 ? 'beach' : 'basalt';
          }
          if (normE > 0.74) return det > 0.4 ? 'ruins' : 'rock';
          if (moist > 0.62) return det > 0.42 ? 'forest' : 'marsh';
          if (det > 0.66) return 'ruins';
          return 'grass';
        }
        case 'toxic_marsh': {
          if (coast) {
            if (det > 0.48) return 'marsh';
            return det > 0.22 ? 'saltflat' : 'beach';
          }
          if (normE > 0.78) return det > 0.5 ? 'ruins' : 'rock';
          if (moist > 0.48) return det > 0.46 ? 'forest' : 'marsh';
          return det > 0.42 ? 'marsh' : 'grass';
        }
        case 'frost_basalt': {
          if (coast) {
            if (det > 0.48) return 'basalt';
            return det > 0.22 ? 'saltflat' : 'beach';
          }
          if (normE > 0.68) return det > 0.38 ? 'basalt' : 'rock';
          if (moist > 0.62) return 'forest';
          if (det > 0.46) return 'saltflat';
          return 'grass';
        }
        case 'rust_wasteland': {
          if (coast) {
            if (det > 0.62) return 'ruins';
            return det > 0.26 ? 'beach' : 'rock';
          }
          if (normE > 0.7) return det > 0.42 ? 'ruins' : 'rock';
          if (moist > 0.66) return 'forest';
          if (det > 0.45) return 'ruins';
          return det > 0.2 ? 'ash' : 'grass';
        }
      }
    }),
  );

  return { grid, landMask, elevation, moisture, distFromWater };
}

interface PlacedZoneCoord {
  id: ZoneId;
  x: number;
  y: number;
}

function placeLandmarks(
  terrain: TerrainBuildResult,
  biome: WorldBiomeId,
  rng: () => number,
): Record<ZoneId, { x: number; y: number }> {
  const { grid, landMask, elevation, moisture, distFromWater } = terrain;
  const height = grid.length;
  const width = grid[0].length;

  const landTiles: Array<{
    x: number;
    y: number;
    e: number;
    m: number;
    d: number;
    waterAdj: number;
    tile: TerrainTile;
  }> = [];

  let sumX = 0;
  let sumY = 0;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const;

  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      if (!landMask[y][x]) continue;
      let waterAdj = 0;
      for (const [dx, dy] of dirs) {
        if (!landMask[y + dy][x + dx]) waterAdj += 1;
      }
      sumX += x;
      sumY += y;
      landTiles.push({
        x,
        y,
        e: elevation[y][x],
        m: moisture[y][x],
        d: distFromWater[y][x],
        waterAdj,
        tile: grid[y][x],
      });
    }
  }

  const centroidX = sumX / Math.max(1, landTiles.length);
  const centroidY = sumY / Math.max(1, landTiles.length);

  const placed: PlacedZoneCoord[] = [];
  const used = new Set<string>();

  const pickScored = (
    id: ZoneId,
    scoreFn: (t: (typeof landTiles)[number]) => number,
    preferredMinDist = 2,
  ): { x: number; y: number } => {
    const pickWithMinDist = (minDist: number) => {
      const scored = landTiles
        .filter((t) => {
          const key = `${t.x},${t.y}`;
          if (used.has(key)) return false;
          for (const p of placed) {
            if (manhattan(t, p) < minDist) return false;
          }
          return true;
        })
        .map((t) => ({ t, score: scoreFn(t) + rng() * 0.35 }))
        .sort((a, b) => b.score - a.score);
      return scored;
    };

    let candidates = pickWithMinDist(preferredMinDist);
    if (candidates.length === 0) {
      candidates = pickWithMinDist(1);
    }
    // Pick among top 2 slightly randomized for extra seed variety
    const topPool = candidates.slice(0, Math.min(2, candidates.length));
    const chosen = topPool[Math.floor(rng() * topPool.length)]?.t ?? landTiles[0];
    placed.push({ id, x: chosen.x, y: chosen.y });
    used.add(`${chosen.x},${chosen.y}`);
    return { x: chosen.x, y: chosen.y };
  };

  // 1. campfire: inland heartland clearing near centroid
  const campfire = pickScored('campfire', (t) => {
    const distCenter = Math.hypot(t.x - centroidX, t.y - centroidY);
    const inlandBonus = t.d >= 2 ? 4.5 : -2.5;
    const clearingBonus = t.tile === 'clearing' || t.tile === 'grass' ? 0.8 : 0;
    return inlandBonus + clearingBonus - distCenter * 0.85;
  });

  // 2. granary: distance 2..3 from campfire, sheltered inland/ruins
  const granary = pickScored('granary', (t) => {
    const dCamp = manhattan(t, campfire);
    const rangeBonus = dCamp === 2 ? 5.2 : dCamp === 3 ? 4.6 : -Math.abs(dCamp - 2.5) * 2.2;
    const inlandBonus = t.d >= 2 ? 1.8 : 0.2;
    const tileBonus = t.tile === 'ruins' || t.tile === 'clearing' ? 0.9 : 0;
    return rangeBonus + inlandBonus + tileBonus;
  });

  // 3. shore: coastal beach/saltflat tile
  const shore = pickScored('shore', (t) => {
    const coastBonus = t.waterAdj >= 1 ? 6.0 : -10;
    const beachBonus =
      t.tile === 'beach' ? 2.2 : t.tile === 'saltflat' ? 1.9 : t.tile === 'ruins' ? 0.8 : 0;
    const waterOpenBonus = t.waterAdj === 2 ? 0.9 : t.waterAdj === 1 ? 0.6 : 0.2;
    const campSep = Math.min(4, manhattan(t, campfire)) * 0.35;
    return coastBonus + beachBonus + waterOpenBonus + campSep;
  });

  // 4. cliff: exposed coastal headland far from shore
  const cliff = pickScored('cliff', (t) => {
    const coastBonus = t.waterAdj >= 1 ? 5.8 : -10;
    const headlandBonus = t.waterAdj >= 2 ? 2.4 : 0.4;
    const rockyBonus = t.tile === 'basalt' || t.tile === 'rock' ? 1.8 : 0;
    const farFromShore = Math.min(8, manhattan(t, shore)) * 0.55;
    const farFromCamp = Math.min(6, manhattan(t, campfire)) * 0.25;
    return coastBonus + headlandBonus + rockyBonus + farFromShore + farFromCamp + t.e * 1.1;
  });

  // 5. obelisk: high rugged rock/basalt/ruins away from campfire & cliff
  const obelisk = pickScored('obelisk', (t) => {
    const rockBonus =
      t.tile === 'basalt' || t.tile === 'ruins' ? 2.5 : t.tile === 'rock' ? 2.1 : 0;
    const elevBonus = t.e * 2.4;
    const farCliff = Math.min(6, manhattan(t, cliff)) * 0.45;
    const farShore = Math.min(6, manhattan(t, shore)) * 0.3;
    const sepCamp = Math.min(5, manhattan(t, campfire)) * 0.25;
    return rockBonus + elevBonus + farCliff + farShore + sepCamp;
  });

  // 6. forest: northern / inland woodland
  const forest = pickScored('forest', (t) => {
    const northBonus = (height - 1 - t.y) * 0.52;
    const forestBonus = t.tile === 'forest' ? 2.8 : t.tile === 'marsh' ? 1.4 : 0;
    const inlandBonus = t.d >= 2 ? 1.4 : 0.3;
    const moistBonus = t.m * 1.6;
    return northBonus + forestBonus + inlandBonus + moistBonus;
  });

  // 7. spring: inland water source away from coastline
  const spring = pickScored('spring', (t) => {
    const inlandBonus = t.d >= 3 ? 5.2 : t.d === 2 ? 4.0 : -3.5;
    const farShore = Math.min(7, manhattan(t, shore)) * 0.42;
    const moistBonus = t.m * 1.8;
    const farCliff = Math.min(6, manhattan(t, cliff)) * 0.22;
    return inlandBonus + farShore + moistBonus + farCliff;
  });

  // Stamp signature terrain under landmarks so map visuals always match zone roles
  grid[campfire.y][campfire.x] = 'clearing';
  if (grid[granary.y][granary.x] === 'ocean' || grid[granary.y][granary.x] === 'shallow') {
    grid[granary.y][granary.x] = 'clearing';
  } else if (biome === 'rust_wasteland' || biome === 'sunken_reef') {
    grid[granary.y][granary.x] = 'ruins';
  }
  grid[shore.y][shore.x] = biome === 'salt_atoll' ? 'saltflat' : 'beach';
  grid[cliff.y][cliff.x] =
    biome === 'volcanic_ash' || biome === 'frost_basalt' ? 'basalt' : 'rock';
  grid[obelisk.y][obelisk.x] =
    biome === 'rust_wasteland' || biome === 'sunken_reef'
      ? 'ruins'
      : biome === 'volcanic_ash' || biome === 'frost_basalt'
        ? 'basalt'
        : 'rock';
  grid[forest.y][forest.x] = biome === 'toxic_marsh' && rng() < 0.35 ? 'marsh' : 'forest';
  grid[spring.y][spring.x] = 'spring';

  // Ensure forest feels like a real grove by nudging one adjacent inland tile to forest if needed
  let adjacentForest = 0;
  for (const [dx, dy] of dirs) {
    const nx = forest.x + dx;
    const ny = forest.y + dy;
    if (grid[ny]?.[nx] === 'forest' || grid[ny]?.[nx] === 'marsh') {
      adjacentForest += 1;
    }
  }
  if (adjacentForest === 0) {
    for (const [dx, dy] of dirs) {
      const nx = forest.x + dx;
      const ny = forest.y + dy;
      const key = `${nx},${ny}`;
      if (landMask[ny]?.[nx] && !used.has(key)) {
        grid[ny][nx] = 'forest';
        break;
      }
    }
  }

  return { campfire, shore, forest, spring, granary, obelisk, cliff };
}

interface BiomeNamingPack {
  worldPrefixes: string[];
  worldCores: string[];
  worldSuffixes: string[];
  epithets: string[];
  zoneNames: Record<ZoneId, string[]>;
  zoneDescs: Record<ZoneId, string>;
  oldOriginEvent: string[];
  cataclysmLine: string[];
  inscriptionTemplates: string[];
}

const BIOME_NAMING: Record<WorldBiomeId, BiomeNamingPack> = {
  salt_atoll: {
    worldPrefixes: ['黑盐', '白卤', '焦琥', '枯潮', '咸骨', '碎盐'],
    worldCores: ['碎锚', '盲灯', '盐眼', '滞船', '断潮', '裂壳'],
    worldSuffixes: ['环礁', '盐屿', '孤礁', '漂流礁'],
    epithets: [
      '白盐覆骨的四十日滞潮之礁',
      '黑盐环流深处的苍白卤壳孤岛',
      '旧世盐港航线最后的失踪礁群',
    ],
    zoneNames: {
      campfire: ['黑盐六角火塘', '枯灯盐基广场', '晒卤旧灶火坪', '焦琥燃烟广场'],
      shore: ['碎骨盐潮湾', '黑蚝浅滩礁', '第39号锈船残滩', '白卤浮骸岸'],
      forest: ['耐盐铁桦林', '风蚀枯松林', '白霜灌木深林', '海盐缠藤密林'],
      spring: ['裂谷滤盐淡泉', '黑陶滤水洼', '白壳石隙清泉', '地底盐滤井'],
      granary: ['第39号锈船货棚', '盐板铁皮粮棚', '旧账公产盐仓', '浮木补给棚'],
      obelisk: ['黑盐磁化古碑', '潮汐压电残柱', '黑曜观测塔心', '盐霜刻誓碑'],
      cliff: ['断魂盐风崖', '旧信号悬海岬', '枯灯断崖瞭望台', '黑潮绝壁角'],
    },
    zoneDescs: {
      campfire: '旧世灯塔石基嵌着铸铁火槽，烟柱可穿透厚重盐雾，也是众人议事放逐之心。',
      shore: '退潮时大片苍白盐壳与黑礁裸露，鱼群、盐蚝与沉船漂流物皆随暗流上岸。',
      forest: '耐盐铁桦与扭曲海松盘根错节，枝影密实，既产柴薪也最易藏匿密谈与私情。',
      spring: '岩层下的旧世烧结滤石将苦卤筛成清泉，是维系全岛神智与生机的命脉。',
      granary: '拆自 39 号沉船的锈铁皮货棚，梁柱刻满旧日分粮账痕，门闩却早已松垮。',
      obelisk: '磁化玄武残柱表面结满黑盐晶纹，每逢气压骤降便低鸣回温，引动信仰与异念。',
      cliff: '孤悬海上的高危风崖，残存老式风标与短波盒，人迹罕至却暗藏失足风险。',
    },
    oldOriginEvent: [
      '旧陆盐港工匠在此砌起六角海岸灯塔与卤水滤槽，为东行渡盐船指引暗礁。',
      '黑盐气象观测学会在礁心竖起磁化感应柱，并沿西谷埋设烧结滤石水道。',
    ],
    cataclysmLine: [
      '“灰潮”裹挟黑盐风暴吞没港口，整座环礁被高盐黑卤反复浸泡，结出苍白盐滩与四十日滞潮环流。',
      '含铁黑盐狂澜连卷七昼夜，旧灯塔轰然折断，唯有底座火槽与磁化塔心死守礁面。',
    ],
    inscriptionTemplates: [
      '「黑盐覆岸之日，唯守{campfire}不熄者见四十潮尽。」',
      '「盐卤蚀铁而不蚀誓；凡在{obelisk}刻名者，潮声必回。」',
      '「{worldName}无归途，唯有四十夜忍饥不噬人者得见搜救烟。」',
    ],
  },
  volcanic_ash: {
    worldPrefixes: ['灰烬', '黑曜', '硫烟', '余烬', '焦岩', '赤炭'],
    worldCores: ['烬喉', '熔齿', '赤隙', '焚船', '焦脊', '火疤'],
    worldSuffixes: ['火山岛', '熔岩礁', '灰烬屿', '玄武岛'],
    epithets: [
      '黑曜岩脊与暗红火山灰窒息的炽热死岛',
      '硫磺热泉与余烬永不散去的焦岩孤屿',
      '被地火烤干泪水的黑盐渡船坟场',
    ],
    zoneNames: {
      campfire: ['黑曜灰坑火塘', '余烬熔石广场', '火山旧灶广场', '焦岩燃烟台'],
      shore: ['焦砾黑沙湾', '熔岩碎骨滩', '第39号焚船浅滩', '暗灰浮骸礁'],
      forest: ['焦杉枯灰密林', '黑皮耐火桦林', '烬雾残木林', '炭枝阴影林'],
      spring: ['硫磺滤石热泉', '玄武岩隙暖泉', '蒸汽净水潭', '地热澄泉谷'],
      granary: ['黑岩避灰储棚', '第39号焦木货仓', '熔石拱顶粮棚', '铁皮防灰公仓'],
      obelisk: ['黑曜雷蚀古碑', '地火压电塔柱', '焦纹神谕石碑', '赤灰磁化碑'],
      cliff: ['玄武断火绝壁', '硫风悬海高崖', '焦脊瞭望岬', '炽灰断魂崖'],
    },
    zoneDescs: {
      campfire: '火山玄武凹坑天然挡风，终年积着温热火山灰，是全岛聚议与求救烟柱之所。',
      shore: '黑色火山砾石与沸腾泡沫交织，暗潮常把晕厥海鱼与焦黑沉船箱冲上岸边。',
      forest: '耐火黑皮杉与焦枝交错成阴，灰雾弥漫极难看清人影，私聊与幽会常藏于此。',
      spring: '微温硫磺地热经玄武裂隙滤去苦咸，既能解渴又能驱散暴风寒意。',
      granary: '倚靠熔岩壁搭成的防灰铁皮货棚，堆放全岛公产，却总在夜深时响起脚步声。',
      obelisk: '雷击玻璃化的黑曜石柱直插灰原，余温烫手，狂热者视作地火与天穹的喉舌。',
      cliff: '风蚀玄武绝壁俯瞰黑红潮口，碎石松动、硫风刺骨，密谋与坠崖常在一念之间。',
    },
    oldOriginEvent: [
      '旧世地热勘测队在此开凿硫磺滤泉并竖立黑曜气象柱，试图捕捉海底火山潮汐。',
      '东海煤炭驳运站曾借火山凹坑设信号火灶，以玄武石垒起半座防风码头。',
    ],
    cataclysmLine: [
      '灰潮爆发那夜海底火山同步喷涌，暗红火山灰埋葬半座勘测站，冷却的玄武岩将礁岛锁成焦黑堡垒。',
      '黑盐海啸撞上炽热熔岩岸，冲天酸雾连下三十日灰雨，从此岛上草木尽染焦炭色。',
    ],
    inscriptionTemplates: [
      '「地火未熄，人心先灰；{worldName}只留活过四十夜的炭魂。」',
      '「在{obelisk}前起誓者，须知黑曜石既记忠诚，亦记背叛之血。」',
      '「硫泉可洗盐垢，洗不净{granary}门前窃粮之手。」',
    ],
  },
  sunken_reef: {
    worldPrefixes: ['沉船', '锈骨', '铜绿', '断桅', '铁骸', '幽潮'],
    worldCores: ['舰冢', '龙骨', '铁肋', '锚坟', '锈舱', '沉钟'],
    worldSuffixes: ['骨礁', '沉船屿', '残骸礁', '暗礁岛'],
    epithets: [
      '旧世铁壳船骸叠成迷宫的铜绿死海礁',
      '潮声敲打百具船肋的海上拾荒坟场',
      '连第 39 号渡盐船也未能逃出的黑盐舰冢',
    ],
    zoneNames: {
      campfire: ['船钟龙骨广场', '沉舰甲板火塘', '锈钢锅炉广场', '铜绿桅杆火坪'],
      shore: ['第39号舰骸浅滩', '断锚铜绿潮湾', '锈铁船肋渔礁', '沉舱漂物湾'],
      forest: ['沉桅缠藤密林', '漂木盐柳深林', '湿雾铁桦林', '锈壳苔藓林'],
      spring: ['铜管冷凝淡泉', '船底滤石清泉', '苔岩暗涌水洼', '旧舱蓄水泉'],
      granary: ['第39号船舱公仓', '锈壳铁皮货栈', '船长室补给棚', '锁链公产舱'],
      obelisk: ['锈铜潮汐塔碑', '沉钟磁化古碑', '黑曜航标残柱', '锚纹刻铭碑'],
      cliff: ['悬锚断舰高崖', '雾钟瞭望绝壁', '铁骨突角崖', '沉潮风蚀岬'],
    },
    zoneDescs: {
      campfire: '半截倾覆货轮的钢制甲板改造成的中央火场，火光照亮四壁锈迹与每一张猜疑的脸。',
      shore: '铜绿浅滩斜插着 39 号船与更古老的铁壳残骸，鱼群栖于船肋间，也是寻宝险地。',
      forest: '潮湿盐柳与藤蔓爬满倾倒桅杆，林木与船木混生，幽暗逼仄最宜密谋私会。',
      spring: '旧船冷凝铜管与岩床滤石意外汇成常流淡泉，水声在锈壳回廊间幽幽回响。',
      granary: '利用半完整铁皮货舱改造的公共粮仓，虽有铁门却挡不住监守自盗与暗手。',
      obelisk: '旧航标磁柱与船骸铜饰纠缠共生，退潮时会发出仿佛沉船汽笛般的低频震颤。',
      cliff: '一根巨型断锚挂在峭壁边缘，风急浪高、视野通透，常有人在此独守秘密。',
    },
    oldOriginEvent: [
      '灰潮前这里本是暗礁导航标与打捞中转站，几艘报废铁壳货轮被拖上浅滩充作防波堤。',
      '旧港航运工会曾在此修筑补给船坞，却因暗流诡谲只留下孤零零的磁化航标塔。',
    ],
    cataclysmLine: [
      '灰潮来袭时整支避难船队失控撞上礁牙，十几艘铁船叠压成骨山，把孤岛改造成锈铁与铜绿的迷宫。',
      '黑盐漩涡在岛周成型，此后每逢大雾，迷航的渡盐船残骸便如幽灵般被潮水拖上浅滩。',
    ],
    inscriptionTemplates: [
      '「铁船皆沉于{shore}，唯不沉人心者得渡四十日潮窗。」',
      '「{worldName}收留溺水者，也收取他们藏在船舱里的秘密。」',
      '「听见{obelisk}低鸣之夜，莫问是谁敲响了沉船之钟。」',
    ],
  },
  toxic_marsh: {
    worldPrefixes: ['腐绿', '瘴孢', '焦油', '幽沼', '毒雾', '荧菌'],
    worldCores: ['孢渊', '泥喉', '腐潮', '瘴林', '绿泡', '湿骨'],
    worldSuffixes: ['毒泽', '瘴岛', '菌礁', '泥沼屿'],
    epithets: [
      '荧光菌林与焦油泥沼吐息不止的幽绿危岛',
      '甜腻毒雾诱发幻觉与情欲的湿腐绝域',
      '每寸泥潭都藏着旧世骸骨与奇异生机的瘴礁',
    ],
    zoneNames: {
      campfire: ['焦泥石盘火塘', '驱瘴高台广场', '干岩枯树广场', '菌火聚议坪'],
      shore: ['焦油腐潮浅滩', '荧藻泥礁湾', '第39号陷泥船滩', '腥潮盐沼岸'],
      forest: ['荧光孢子密林', '毒雾绞杀菌林', '垂藤湿影深林', '绯菌沼泽林'],
      spring: ['澄石滤瘴清泉', '白砂隔毒泉眼', '岩心净水潭', '古陶除瘴井'],
      granary: ['高桩避沼粮棚', '第39号防潮货棚', '焦木公产栈', '干石公仓'],
      obelisk: ['荧苔磁化古碑', '瘴雾黑曜残柱', '孢纹神谕碑', '幽绿压电碑'],
      cliff: ['绝瘴黑岩高崖', '毒风瞭望岬', '腐潮断崖台', '枯石悬海角'],
    },
    zoneDescs: {
      campfire: '全岛少数干燥高岩台，必须靠不熄柴火驱散幽绿湿瘴，也是众人立约与审判之地。',
      shore: '泥沙混着焦油与荧光海藻，退潮时肥硕淤泥鱼翻涌，但极易割伤染上盐热病。',
      forest: '伞盖发着微弱青光的巨菌与铁桦交错，湿热孢雾让人神思恍惚，私会频生。',
      spring: '包裹在白砂与旧陶管中的稀有净泉，一旦失守，全岛便只能饮用带毒沼水。',
      granary: '架在腐木高桩上的铁皮公仓，防得了泥虫，却防不住半夜摸上木梯的黑影。',
      obelisk: '爬满荧光苔藓的磁化黑碑，雾夜中微光游走如活物，常令凝视者陷入狂热。',
      cliff: '伸出瘴雾带的嶙峋黑岩岬角，海风凛冽刺面，可清晰俯瞰全岛泥沼与远海。',
    },
    oldOriginEvent: [
      '旧世化工驳船与湿地观测站曾在此测试耐盐藻类，留下高桩仓库与净水陶井。',
      '港城弃置的焦油转运礁，早在灰潮前便因管道渗漏滋生出奇异的荧光菌群。',
    ],
    cataclysmLine: [
      '灰潮掀翻了岛上残存的化学储罐，黑盐与腐藻混合发酵，把大半陆地化作吐泡的焦油泥沼与荧光菌林。',
      '潮水退去后幽绿毒雾再未散尽，耐毒孢子一夜遮天，让整座岛在湿腐中散发诡谲生机。',
    ],
    inscriptionTemplates: [
      '「莫信{forest}里的甜风，那是{worldName}催人吐露真心的毒蜜。」',
      '「沼泥吞骨，唯{campfire}之火与{spring}之水可保四十日神明。」',
      '「荧光绕{obelisk}之夜，隐秘皆将发芽。」',
    ],
  },
  frost_basalt: {
    worldPrefixes: ['寒盐', '冰蚀', '冷钢', '霜黑', '冻潮', '裂冰'],
    worldCores: ['冻脊', '冰盐', '寒锚', '冷喉', '裂钢', '霜礁'],
    worldSuffixes: ['玄武礁', '寒盐岛', '冻屿', '冷礁'],
    epithets: [
      '冷钢寒潮日夜切削冰裂玄武岩的绝寒孤礁',
      '冻裂盐湖泛着死白冷光的黑岩囚笼',
      '柴火熄灭一夜便足以冻毙生魂的寒盐极地',
    ],
    zoneNames: {
      campfire: ['避风黑岩火塘', '冻盐灯座广场', '寒钢燃薪坪', '霜壁聚火广场'],
      shore: ['冷钢浮冰礁湾', '寒盐碎船浅滩', '第39号冻壳船岸', '冰蚀黑礁滩'],
      forest: ['霜桦冷杉密林', '冰挂铁木深林', '寒风折木林', '雪盐针叶林'],
      spring: ['裂冰地温淡泉', '寒岩不冻泉眼', '石髓滤冰清泉', '深谷暖脉泉'],
      granary: ['冻岩防寒粮棚', '第39号冰壳货仓', '厚木公产储棚', '冷钢锁门仓'],
      obelisk: ['霜蚀黑曜古碑', '冰晶压电残柱', '冷磁潮汐碑', '寒纹立誓碑'],
      cliff: ['冻风断崖瞭望台', '冰蚀玄武绝壁', '冷海突岩岬', '裂霜悬崖角'],
    },
    zoneDescs: {
      campfire: '三面玄武岩天然挡住刺骨寒风，唯有此处的火焰能撑过冻夜并升起求救白烟。',
      shore: '冷钢色海浪卷着碎冰盐渣拍岸，寒海鱼肥厚耐饥，但涉水过久极易失温受伤。',
      forest: '挂满盐霜的冷杉与铁桦紧密排列，风声掩盖低语，紧挨取暖时往往擦出情火。',
      spring: '依托岩底微弱地脉维持不冻的澄澈淡泉，是全岛唯一无需化冰取水的生命源。',
      granary: '半埋入冻土岩壁的铁木粮棚，天然低温能久存鱼干，也成了最值钱的争夺焦点。',
      obelisk: '凝满霜花的磁化黑碑在寒夜中发出清脆冰裂声，仿佛有人以冰针刻写神谕。',
      cliff: '结满冰釉的黑色玄武断崖，视野极广却步步惊心，暴风夜足可将人卷入寒海。',
    },
    oldOriginEvent: [
      '旧世极北寒流监测哨在此用冷钢板与黑玄武岩筑起避风堡，记录冰盐环流周期。',
      '港城破冰渡盐航线曾以此礁为冬歇中继站，遗留下不冻泉引水石槽。',
    ],
    cataclysmLine: [
      '灰潮改变洋流后，极寒黑盐冷流直灌此礁，盐湖冻裂、黑岩冰蚀，从此长冬不绝。',
      '一夜寒潮封死了旧中继站的所有铁门，留给后来者的只有刮骨冷风与冰面下的旧船残影。',
    ],
    inscriptionTemplates: [
      '「寒盐封海四十日，火熄于{campfire}者，先冻死于猜忌。」',
      '「{worldName}不怜弱者，唯有抱团取暖或藏刃过冬。」',
      '「霜落{obelisk}，每一道新刻痕皆是活人未冷的体温。」',
    ],
  },
  rust_wasteland: {
    worldPrefixes: ['铁锈', '赤尘', '废堡', '磁暴', '断塔', '红沙'],
    worldCores: ['钢冢', '残堡', '紫电', '赤垣', '旧闸', '锈穹'],
    worldSuffixes: ['废土堡', '铁锈岛', '残垣礁', '钢骨屿'],
    epithets: [
      '混凝土废墟与风蚀红沙交织的旧世孤堡礁',
      '残塔紫电嘶鸣不休的铁锈磁暴实验岛',
      '埋满旧世军工遗骸与暗箱疑云的赤尘残礁',
    ],
    zoneNames: {
      campfire: ['废堡信号火坛', '混凝土中庭火塘', '锈钢雷达基座', '赤尘燃烟广场'],
      shore: ['赤沙断锚湾', '锈闸浅滩礁', '第39号撞堡船滩', '铁屑潮汐岸'],
      forest: ['锈筋荒木丛林', '废墟铁桦林', '红沙荆棘密林', '断墙枯枝林'],
      spring: ['锈管暗涌淡泉', '旧堡滤水蓄池', '地下混凝土泉井', '赤岩渗滤泉'],
      granary: ['废堡地下公仓', '第39号铁皮物资库', '防爆门补给室', '锈闸粮仓'],
      obelisk: ['磁暴紫电残碑', '旧世观测发射塔', '黑曜天线柱', '赤锈神谕碑'],
      cliff: ['磁暴赤岩绝壁', '残堡哨塔断崖', '锈风悬海岬', '断桥瞭望崖'],
    },
    zoneDescs: {
      campfire: '旧世混凝土要塞坍塌中庭，残留信号火坛能送出笔直黑烟，也是权力博弈核心。',
      shore: '风蚀红沙混杂碎铁与旧闸残片，潮水常推上海鱼与密封完好的旧世军工漂流箱。',
      forest: '穿破坍塌墙体疯长的铁桦与荒棘构成复杂掩体，最适合秘密交易、躲藏与私会。',
      spring: '旧堡地下滤水池至今仍在缓慢渗出清冽淡水，管壁刻着模糊的旧世编号。',
      granary: '半坍塌的防爆储藏室改作全岛公仓，铁门变形半掩，每夜都有人盘算门后存粮。',
      obelisk: '裹着铜线圈与黑曜晶芯的旧观测塔残柱，磁暴夜会闪现紫光并传出诡异电波。',
      cliff: '悬空半截断桥与赤岩绝壁连成险峻制高点，风沙迷眼，亦是密谋与失足高发处。',
    },
    oldOriginEvent: [
      '旧世海防司令部与气象局曾合建这座混凝土孤堡，内部埋设加密短波与滤水地库。',
      '灰潮前夕，一批来历不明的观测员接管了孤堡残塔，在铁门上喷下“第四〇号”编号。',
    ],
    cataclysmLine: [
      '灰潮磁暴击穿了孤堡配电室，混凝土穹顶在咸风暴中风蚀崩塌，红沙与铁锈覆盖了所有旧日徽记。',
      '大潮退去后孤堡彻底与大陆失联，唯有磁化发射残柱仍在按四十日周期发出冰冷脉冲。',
    ],
    inscriptionTemplates: [
      '「{worldName}非避难所，乃旧世遗留之铁箱；四十日满，唯存心者出闸。」',
      '「紫电掠过{obelisk}之夜，莫信短波，只信手中之粮与枕边之人。」',
      '「赤沙会埋掉所有名字，除非你亲手刻进{obelisk}的铁骨里。」',
    ],
  },
};

const SHIP39_CAPTAINS = [
  '老舵手陈铁索',
  '女船长陆寒霜',
  '大副赵黑手',
  '盐行管事顾九爷',
  '独眼轮机长韩锈骨',
  '测绘官白砚秋',
  '女舵手沈青缆',
  '押运队长梁断指',
];

const OLD_CULTS = [
  '听碑守望会',
  '灰潮圣盐社',
  '血汐灯徒',
  '黑曜缄默教',
  '无岸誓约团',
  '暗潮解经社',
  '余烬守火会',
];

const OLD_STATIONS = [
  '第七黑盐观测站',
  '东潮航标所',
  '第四〇号前置补给哨',
  '灰礁灯塔台',
  '旧港气象记录所',
  '黑潮验潮堡',
];

function selectBiome(
  rng: () => number,
  preferredBiome?: WorldBiomeId | 'random',
): WorldBiomeSpec {
  if (preferredBiome && preferredBiome !== 'random' && BIOME_MAP[preferredBiome]) {
    return BIOME_MAP[preferredBiome];
  }
  return pick(rng, WORLD_BIOMES);
}

function selectMutators(biome: WorldBiomeId, rng: () => number): WorldMutator[] {
  const count = rng() < 0.56 ? 3 : 2;
  const preferred = BIOME_MUTATOR_AFFINITY[biome];
  const chosen: WorldMutatorId[] = [];

  // Weighted sampling: biome-resonant mutators have higher weight while preserving variety
  const pool = [...ALL_MUTATOR_IDS];
  while (chosen.length < count && pool.length > 0) {
    const weights = pool.map((id) => (preferred.includes(id) ? 2.4 : 1.0));
    const total = weights.reduce((sum, w) => sum + w, 0);
    let r = rng() * total;
    let pickedIdx = 0;
    for (let i = 0; i < pool.length; i += 1) {
      r -= weights[i];
      if (r <= 0) {
        pickedIdx = i;
        break;
      }
    }
    const [pickedId] = pool.splice(pickedIdx, 1);
    chosen.push(pickedId);
  }

  return chosen.map((id) => ({ ...WORLD_MUTATOR_CATALOG[id] }));
}

function buildArtifactWithTemplate(
  rng: () => number,
  template: ArtifactTemplate,
  zone: ZoneId,
  worldContext: {
    worldName?: string;
    zoneName: string;
    captain?: string;
    cultName?: string;
    biomeName?: string;
  },
  id: string,
  usedNames?: Set<string>,
): IslandArtifact {
  let name = '';
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const adj = pick(rng, template.adjectives);
    const noun = pick(rng, template.nouns);
    const candidate = `${adj}${noun}`;
    if (!usedNames || !usedNames.has(candidate)) {
      name = candidate;
      break;
    }
  }
  if (!name) {
    name = `${pick(rng, template.adjectives)}${pick(rng, template.nouns)}`;
  }
  usedNames?.add(name);

  const glyph = pick(rng, template.glyphs);
  const baseStory = pick(rng, template.storyAngles);
  const locationPrefix = worldContext.worldName
    ? `出土于${worldContext.worldName}「${worldContext.zoneName}」：`
    : `发现于「${worldContext.zoneName}」：`;

  let extraHook = '';
  if (worldContext.captain && rng() < 0.45) {
    extraHook = `，传言曾随${worldContext.captain}一并失踪。`;
  } else if (worldContext.cultName && rng() < 0.45) {
    extraHook = `，背面留有${worldContext.cultName}的暗记。`;
  } else {
    extraHook = '。';
  }

  return {
    id,
    name,
    glyph,
    originStory: `${locationPrefix}${baseStory}${extraHook}`,
    effectType: template.effectType,
    effectDesc: template.effectDesc,
    foundZone: zone,
  };
}

export function rollProceduralArtifact(
  rng: () => number,
  zone: ZoneId,
  world?: GeneratedWorld,
  idSuffix?: string,
): IslandArtifact {
  const zoneInfo = getWorldZone(world, zone);
  const usedNames = new Set((world?.hiddenArtifacts ?? []).map((a) => a.name));

  // Prefer zone-resonant effects slightly while allowing any effect
  const zoneAffinity: Record<ZoneId, ArtifactEffectType[]> = {
    campfire: ['charisma', 'sanity_shield'],
    shore: ['harvest_boost', 'stealth', 'charisma'],
    forest: ['romance_aura', 'stealth', 'harvest_boost'],
    spring: ['medical', 'sanity_shield'],
    granary: ['stealth', 'harvest_boost', 'charisma'],
    obelisk: ['obelisk_power', 'sanity_shield', 'romance_aura'],
    cliff: ['sanity_shield', 'obelisk_power', 'charisma'],
  };
  const preferredEffects = zoneAffinity[zone] ?? [];
  const weights = ARTIFACT_TEMPLATES.map((t) =>
    preferredEffects.includes(t.effectType) ? 2.2 : 1.0,
  );
  const total = weights.reduce((s, w) => s + w, 0);
  let r = rng() * total;
  let template = ARTIFACT_TEMPLATES[0];
  for (let i = 0; i < ARTIFACT_TEMPLATES.length; i += 1) {
    r -= weights[i];
    if (r <= 0) {
      template = ARTIFACT_TEMPLATES[i];
      break;
    }
  }

  const token =
    idSuffix ?? `${Math.floor(rng() * 0xffffff).toString(16).padStart(6, '0')}`;
  const id = `art_${zone}_${token}`;

  return buildArtifactWithTemplate(
    rng,
    template,
    zone,
    {
      worldName: world?.worldName,
      zoneName: zoneInfo.name,
      biomeName: world?.biomeName,
    },
    id,
    usedNames,
  );
}

export function generateIslandWorld(
  seed: number,
  preferredBiome?: WorldBiomeId | 'random',
): GeneratedWorld {
  const cleanSeed = Math.trunc(Number.isFinite(seed) ? seed : 40);
  // First select biome deterministically from seed (or explicit preferredBiome)
  const biomeRng = createMulberry32(cleanSeed ^ 0x51f2a9c3);
  const biomeSpec = selectBiome(biomeRng, preferredBiome);
  const biome = biomeSpec.id;

  // Mix biome identity into main generation stream so switching biome in World Forge
  // immediately regenerates biome-tailored geography, history, and relics while remaining
  // 100% deterministic for any (seed, preferredBiome) pair.
  const rng = createMulberry32(cleanSeed ^ hashString(biome));
  const naming = BIOME_NAMING[biome];

  // 1. Procedural World Name & historical cast
  const worldName = `${pick(rng, naming.worldPrefixes)}「${pick(rng, naming.worldCores)}」${pick(rng, naming.worldSuffixes)}`;
  const epithet = pick(rng, naming.epithets);
  const captain = pick(rng, SHIP39_CAPTAINS);
  const cultName = pick(rng, OLD_CULTS);
  const oldStation = pick(rng, OLD_STATIONS);

  // 2. World Mutators (2..3)
  const mutators = selectMutators(biome, rng);
  const mutatorIds = new Set(mutators.map((m) => m.id));

  // 3. Organic DF Island Terrain (13 x 10)
  const terrain = generateTerrain(WORLD_WIDTH, WORLD_HEIGHT, biome, rng);

  // 4. Procedural 7 Landmarks Placement
  const coords = placeLandmarks(terrain, biome, rng);

  // 5. Procedural Zone Naming, Stats & Landmark Micro-History
  const zoneIds: ZoneId[] = [
    'campfire',
    'shore',
    'forest',
    'spring',
    'granary',
    'obelisk',
    'cliff',
  ];

  const zoneNames: Record<ZoneId, string> = {} as Record<ZoneId, string>;
  for (const zid of zoneIds) {
    zoneNames[zid] = pick(rng, naming.zoneNames[zid]);
  }

  const baseZoneAccent: Record<ZoneId, string> = {
    campfire: biomeSpec.palette.accent,
    shore: '#38bdf8',
    forest: '#34d399',
    spring: '#60a5fa',
    granary: '#d97706',
    obelisk: '#c084fc',
    cliff: '#94a3b8',
  };

  const baseZoneSymbol: Record<ZoneId, string> = {
    campfire: '火',
    shore: '渔',
    forest: '林',
    spring: '泉',
    granary: '仓',
    obelisk: '碑',
    cliff: '崖',
  };

  const baseResourceHint: Record<ZoneId, string> = {
    campfire: '公开广播 / 投票放逐 / 营火成婚与取暖',
    shore: '采集鱼干（fish） / 探索沉船漂流骸',
    forest: '采集木材（wood） / 隐秘私聊与幽会',
    spring: '采集淡水（water） / 救治与平复心智',
    granary: '上交公产 / 暗中偷窃 / 筑造防盗设施',
    obelisk: '刻写传世铭文 / 执行秘仪与结社',
    cliff: '高隐秘密会 / 探索险地遗物 / 暴风高危',
  };

  const biomeHazardBias: Record<WorldBiomeId, number> = {
    salt_atoll: 0,
    volcanic_ash: 8,
    sunken_reef: 4,
    toxic_marsh: 9,
    frost_basalt: 7,
    rust_wasteland: 6,
  };

  const zoneHistoryBuilders: Record<ZoneId, () => string> = {
    campfire: () =>
      pick(rng, [
        `灰潮前曾是${oldStation}的信号基座，第 39 号船幸存者曾在此守火二十七夜。`,
        `石槽深处至今埋着烧熔的旧铜哨，据说最后熄灭这里营火的人随后神秘失踪。`,
      ]),
    shore: () =>
      pick(rng, [
        `三年前${captain}掌舵的第 39 号渡盐船在此触礁折断，半截船壳仍随潮汐呻吟。`,
        `每逢大退潮，浅滩总会吐出旧世封蜡木箱与刻着未知编号的锈铁牌。`,
      ]),
    forest: () =>
      pick(rng, [
        `林间风蚀岩洞内留有两副紧挨的草席与半枚断戒，似是前批流亡者秘会之所。`,
        `树干高处刻着${cultName}留下的避风暗记，林深雾重，连喊声都会被枝叶吞没。`,
      ]),
    spring: () =>
      pick(rng, [
        `岩底埋着${oldStation}遗留的烧结滤石管，曾有人为独霸这口净泉而血溅石阶。`,
        `泉壁刻有极细的潮汐刻度，只要黑盐未漫过第三道刻线，泉水便始终清冽。`,
      ]),
    granary: () =>
      pick(rng, [
        `${captain}带人拆下沉船铁皮搭起此棚，门梁上仍留着十三道触目惊心的查账刀痕。`,
        `棚角曾被整齐补过新钉，仿佛在 40 号船漂来之前，已有神秘之手清点过存粮。`,
      ]),
    obelisk: () =>
      pick(rng, [
        `${cultName}曾在此立誓封碑，压电石心在血月夜回温发烫，能令靠近者听见低语。`,
        `碑背密布被凿毁又重刻的旧世坐标，底座裂缝间隐约透出奇异磁鸣。`,
      ]),
    cliff: () =>
      pick(rng, [
        `崖顶锈死的短波盒偶尔会漏出“样本正常”的冰冷杂音，令人毛骨悚然。`,
        `曾有一名 39 号船守望者在此失足坠海，崖石上至今留着他未写完的求救划痕。`,
      ]),
  };

  const zones: WorldZone[] = zoneIds.map((id) => {
    const pos = coords[id];
    let privacy = 50;
    let hazardLevel = 30;
    let richness = randRange(rng, 0.88, 1.22);

    switch (id) {
      case 'campfire':
        privacy = randInt(rng, 10, 20);
        hazardLevel = randInt(rng, 8, 18);
        richness = randRange(rng, 0.9, 1.1);
        break;
      case 'granary':
        privacy = randInt(rng, 22, 36);
        hazardLevel = randInt(rng, 12, 24);
        richness = randRange(rng, 0.92, 1.15);
        break;
      case 'shore':
        privacy = randInt(rng, 36, 52);
        hazardLevel = randInt(rng, 36, 56);
        richness = randRange(rng, 0.9, 1.3);
        break;
      case 'spring':
        privacy = randInt(rng, 46, 62);
        hazardLevel = randInt(rng, 18, 36);
        richness = randRange(rng, 0.9, 1.28);
        break;
      case 'obelisk':
        privacy = randInt(rng, 58, 72);
        hazardLevel = randInt(rng, 42, 64);
        richness = randRange(rng, 0.82, 1.18);
        break;
      case 'forest':
        privacy = randInt(rng, 78, 92);
        hazardLevel = randInt(rng, 28, 48);
        richness = randRange(rng, 0.92, 1.32);
        break;
      case 'cliff':
        privacy = randInt(rng, 80, 94);
        hazardLevel = randInt(rng, 64, 88);
        richness = randRange(rng, 0.8, 1.16);
        break;
    }

    hazardLevel += biomeHazardBias[biome];

    // Mutator effects on landmark properties
    if (mutatorIds.has('whispering_caves')) {
      privacy -= id === 'campfire' ? 4 : 14;
    }
    if (mutatorIds.has('fertile_shoals') && id === 'shore') {
      richness += 0.22;
    }
    if (mutatorIds.has('abundant_timber') && id === 'forest') {
      richness += 0.22;
    }
    if (mutatorIds.has('bitter_tide') && (id === 'shore' || id === 'spring')) {
      richness -= 0.16;
      hazardLevel += 8;
    }
    if (mutatorIds.has('cursed_wreckage') && (id === 'shore' || id === 'cliff')) {
      hazardLevel += 10;
      richness += 0.08;
    }
    if (mutatorIds.has('magnetic_obelisk') && id === 'obelisk') {
      hazardLevel += 10;
    }
    if (mutatorIds.has('blood_cult_ruins') && (id === 'obelisk' || id === 'forest')) {
      hazardLevel += 6;
    }
    if (mutatorIds.has('aphrodisiac_spores') && id === 'forest') {
      privacy += 4;
    }

    return {
      id,
      name: zoneNames[id],
      baseKind: id,
      shortDesc: naming.zoneDescs[id],
      resourceHint: baseResourceHint[id],
      x: pos.x,
      y: pos.y,
      accent: baseZoneAccent[id],
      symbol: baseZoneSymbol[id],
      privacy: clamp(Math.round(privacy), 6, 96),
      hazardLevel: clamp(Math.round(hazardLevel), 5, 98),
      richness: Number(clamp(richness, 0.75, 1.45).toFixed(2)),
      historyLine: zoneHistoryBuilders[id](),
    };
  });

  // 6. Hidden Legendary Artifacts (4 buried across distinct landmarks)
  const artifactZones: ZoneId[] = [
    'shore',
    'forest',
    'obelisk',
    'cliff',
  ];
  // Occasionally swap one of forest/cliff with spring/granary so artifact burial sites vary too
  if (rng() < 0.35) {
    artifactZones[1] = pick(rng, ['forest', 'spring']);
  }
  if (rng() < 0.28) {
    artifactZones[3] = pick(rng, ['cliff', 'granary']);
  }
  const uniqueArtifactZones = Array.from(new Set(artifactZones));
  for (const fallbackZ of ['shore', 'forest', 'obelisk', 'cliff', 'spring', 'granary'] as ZoneId[]) {
    if (uniqueArtifactZones.length >= 4) break;
    if (!uniqueArtifactZones.includes(fallbackZ)) uniqueArtifactZones.push(fallbackZ);
  }

  const shuffledTemplates = shuffle(rng, ARTIFACT_TEMPLATES).slice(0, 4);
  const usedArtifactNames = new Set<string>();
  const hiddenArtifacts: IslandArtifact[] = uniqueArtifactZones
    .slice(0, 4)
    .map((z, idx) =>
      buildArtifactWithTemplate(
        rng,
        shuffledTemplates[idx],
        z,
        {
          worldName,
          zoneName: zoneNames[z],
          captain,
          cultName,
          biomeName: biomeSpec.name,
        },
        `world_art_${cleanSeed}_${idx + 1}_${shuffledTemplates[idx].effectType}`,
        usedArtifactNames,
      ),
    );

  // 7. Dwarf Fortress Genesis Pre-History (6..8 chronological events)
  const preYear = randInt(rng, 11, 24);
  const anomalyYear = randInt(rng, 3, 6);
  const cultYear = randInt(rng, 7, 10);
  const signalYear = randInt(rng, 11, 13);
  const wreckYear = randInt(rng, 14, 15);
  const primaryMutator = mutators[0];
  const secondaryMutator = mutators[1];
  const relicObelisk = hiddenArtifacts[2];
  const relicShore = hiddenArtifacts[0];

  const history: WorldHistoryEvent[] = [
    {
      id: `wh_${cleanSeed}_1`,
      yearLabel: `灰潮前 ${preYear} 年`,
      title: `${oldStation}落成`,
      summary: `${pick(rng, naming.oldOriginEvent)}人们在「${zoneNames.campfire}」点起首座长明灯，并在「${zoneNames.obelisk}」校定潮汐标尺。`,
      zoneId: 'campfire',
      tone: 'founding',
    },
    {
      id: `wh_${cleanSeed}_2`,
      yearLabel: '灰潮元年',
      title: `${worldName}封潮之变`,
      summary: `${pick(rng, naming.cataclysmLine)}此后黑盐环流每四十日才开启一次短暂“潮尽航道”。`,
      zoneId: 'cliff',
      tone: 'cataclysm',
    },
    {
      id: `wh_${cleanSeed}_3`,
      yearLabel: `黑盐纪第 ${anomalyYear} 年`,
      title: `异象初现：${primaryMutator.name}`,
      summary: `首批漂流拾荒者记录下岛上「${primaryMutator.name}」的异变——${primaryMutator.effectSummary}他们在「${zoneNames.spring}」留下警示后仓皇出海。`,
      zoneId: 'spring',
      tone: 'omen',
    },
    {
      id: `wh_${cleanSeed}_4`,
      yearLabel: `黑盐纪第 ${cultYear} 年`,
      title: `${cultName}踞碑立誓`,
      summary: `一批自称「${cultName}」的狂热漂流者占据「${zoneNames.obelisk}」，在血月夜将「${relicObelisk.name}」封入岩隙。数月内教团因猜忌与私情内讧瓦解。`,
      zoneId: 'obelisk',
      tone: 'cult',
    },
  ];

  if (rng() < 0.72) {
    history.push({
      id: `wh_${cleanSeed}_5`,
      yearLabel: `黑盐纪第 ${signalYear} 年`,
      title: `无源短波与${secondaryMutator.name}`,
      summary: `「${zoneNames.cliff}」报废的短波盒突然自动回响起“四十日观测样本重置”的杂音，同期岛上又显露出「${secondaryMutator.name}」征兆。`,
      zoneId: 'cliff',
      tone: 'omen',
    });
  }

  history.push({
    id: `wh_${cleanSeed}_6`,
    yearLabel: `黑盐纪第 ${wreckYear} 年`,
    title: `第 39 号渡盐船触礁`,
    summary: `${captain}率领的第 39 号渡盐驳船撞毁于「${zoneNames.shore}」。幸存者拆船建成「${zoneNames.granary}」，却在第三十二夜爆发窃粮血案，遗物「${relicShore.name}」自此深埋残骸。`,
    zoneId: 'shore',
    tone: 'wreck',
  });

  if (rng() < 0.55) {
    history.push({
      id: `wh_${cleanSeed}_7`,
      yearLabel: '黑盐纪第 16 年',
      title: '无人整修的补给棚',
      summary: `海雾散去的一夜后，「${zoneNames.granary}」的破门被人从外部重新钉牢，「${zoneNames.obelisk}」底座也多出一行工整如机器刻出的古语。`,
      zoneId: 'granary',
      tone: 'omen',
    });
  }

  history.push({
    id: `wh_${cleanSeed}_8`,
    yearLabel: '黑盐纪第 17 年 · 漂流前夜',
    title: '第 40 号渡盐船卷入环流',
    summary: `第 40 号渡盐驳船在黑盐风暴中失控倾覆，新一批幸存者被暗流推向${worldName}。距离下一次“潮尽航道”敞开，正好还剩四十昼夜。`,
    zoneId: 'campfire',
    tone: 'omen',
  });

  // 8. Opening Inscription harmonized with biome & procedural landmarks
  const openingInscription = pick(rng, naming.inscriptionTemplates)
    .replaceAll('{worldName}', worldName)
    .replaceAll('{campfire}', zoneNames.campfire)
    .replaceAll('{shore}', zoneNames.shore)
    .replaceAll('{forest}', zoneNames.forest)
    .replaceAll('{spring}', zoneNames.spring)
    .replaceAll('{granary}', zoneNames.granary)
    .replaceAll('{obelisk}', zoneNames.obelisk)
    .replaceAll('{cliff}', zoneNames.cliff);

  return {
    seed: cleanSeed,
    worldName,
    epithet,
    biome,
    biomeName: biomeSpec.name,
    climateTag: biomeSpec.climateTag,
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    grid: terrain.grid,
    zones,
    history,
    mutators,
    hiddenArtifacts,
    openingInscription,
    palette: { ...biomeSpec.palette },
  };
}

export function getWorldZone(
  world: GeneratedWorld | undefined,
  zoneId: ZoneId,
): WorldZone {
  const found = world?.zones?.find((z) => z.id === zoneId);
  if (found) return found;

  const base = ZONE_MAP[zoneId];
  const fallback = FALLBACK_ZONE_DEFAULTS[zoneId];
  return {
    id: base.id,
    name: base.name,
    baseKind: base.id,
    shortDesc: base.shortDesc,
    resourceHint: base.resourceHint,
    x: base.x,
    y: base.y,
    accent: base.accent,
    symbol: base.symbol,
    privacy: fallback.privacy,
    hazardLevel: fallback.hazardLevel,
    richness: fallback.richness,
    historyLine: fallback.historyLine,
  };
}

export function getWorldZones(world: GeneratedWorld | undefined): WorldZone[] {
  if (world?.zones && world.zones.length > 0) {
    return world.zones;
  }
  return ISLAND_ZONES.map((z) => getWorldZone(undefined, z.id));
}

export function hasWorldMutator(
  world: GeneratedWorld | undefined,
  id: WorldMutatorId,
): boolean {
  return Boolean(world?.mutators?.some((m) => m.id === id));
}
