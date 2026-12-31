import type { WeatherType, ZoneId } from './types.js';

export type TerrainTile =
  | 'ocean'
  | 'shallow'
  | 'beach'
  | 'grass'
  | 'forest'
  | 'rock'
  | 'clearing'
  | 'spring';

export interface IslandZoneDef {
  id: ZoneId;
  name: string;
  shortDesc: string;
  resourceHint: string;
  x: number;
  y: number;
  accent: string;
  symbol: string;
}

export const MAP_WIDTH = 11;
export const MAP_HEIGHT = 9;

// 11x9 stylized island terrain grid
const RAW_GRID = [
  '~~~~~~~~~~~',
  '~~~..TTT~~~',
  '~~.gGTTRO.~',
  '~.gWWGGgB.~',
  '~.gWgCCgBB~',
  '~~.gGGGGSB~',
  '~~..gGGgB.~',
  '~~~..RRg..~',
  '~~~~~~~~~~~',
] as const;

const CHAR_TO_TERRAIN: Record<string, TerrainTile> = {
  '~': 'ocean',
  '.': 'shallow',
  B: 'beach',
  S: 'beach',
  g: 'grass',
  G: 'grass',
  T: 'forest',
  R: 'rock',
  O: 'rock',
  C: 'clearing',
  W: 'spring',
};

export const ISLAND_GRID: TerrainTile[][] = RAW_GRID.map((row) =>
  Array.from(row).map((ch) => CHAR_TO_TERRAIN[ch] ?? 'ocean'),
);

export const ISLAND_ZONES: IslandZoneDef[] = [
  {
    id: 'campfire',
    name: '营火广场',
    shortDesc: '岛屿正中，众人聚议与演说之处；在此发言全岛皆闻。',
    resourceHint: '公开广播 / 投票放逐 / 取暖稳心神',
    x: 5,
    y: 4,
    accent: '#f59e0b',
    symbol: '火',
  },
  {
    id: 'shore',
    name: '东岸渔礁',
    shortDesc: '潮汐退落时露出礁石鱼群，也是漂流物上岸之地。',
    resourceHint: '采集鱼干（fish）',
    x: 8,
    y: 5,
    accent: '#38bdf8',
    symbol: '渔',
  },
  {
    id: 'forest',
    name: '北坡密林',
    shortDesc: '树影深重，盛产柴薪，也最适合躲着众人私下密谈。',
    resourceHint: '采集木材（wood） / 隐秘私聊',
    x: 5,
    y: 1,
    accent: '#34d399',
    symbol: '林',
  },
  {
    id: 'spring',
    name: '西谷淡泉',
    shortDesc: '清冽山泉不断涌出，饮水能解渴并平复焦虑。',
    resourceHint: '采集淡水（water） / 恢复心智',
    x: 2,
    y: 3,
    accent: '#60a5fa',
    symbol: '泉',
  },
  {
    id: 'granary',
    name: '公共粮仓',
    shortDesc: '简陋木棚堆放全岛公产，无人看守时极易遭贼。',
    resourceHint: '上交公产 / 暗中偷窃',
    x: 4,
    y: 5,
    accent: '#d97706',
    symbol: '仓',
  },
  {
    id: 'obelisk',
    name: '黑曜石碑',
    shortDesc: '岛屿东北角矗立的古碑，表面刻满不可解的纹路。',
    resourceHint: '刻写传世铭文 / 引发信仰或异念',
    x: 7,
    y: 2,
    accent: '#c084fc',
    symbol: '碑',
  },
  {
    id: 'cliff',
    name: '南崖瞭望台',
    shortDesc: '孤悬海上的高崖，风急人稀，密谋与独处常在此发生。',
    resourceHint: '私密会面 / 暴风天有受伤风险',
    x: 5,
    y: 7,
    accent: '#94a3b8',
    symbol: '崖',
  },
];

export const ZONE_MAP: Record<ZoneId, IslandZoneDef> = Object.fromEntries(
  ISLAND_ZONES.map((z) => [z.id, z]),
) as Record<ZoneId, IslandZoneDef>;

export const WEATHER_META: Record<
  WeatherType,
  { label: string; icon: string; effectDesc: string }
> = {
  sunny: { label: '晴朗微风', icon: '☀', effectDesc: '采集顺利，人心较稳' },
  cloudy: { label: '海雾低云', icon: '☁', effectDesc: '视野受限，流言滋生' },
  fog: { label: '浓雾锁岛', icon: '🌫', effectDesc: '私聊与偷窃更难察觉' },
  rain: { label: '连绵冷雨', icon: '🌧', effectDesc: '柴火消耗加倍，心智微降' },
  storm: { label: '狂风暴雨', icon: '⛈', effectDesc: '采集减产，南崖与渔礁易受伤' },
  blood_moon: { label: '血月潮汐', icon: '☾', effectDesc: '石碑微光浮现，全岛猜忌加剧' },
};
