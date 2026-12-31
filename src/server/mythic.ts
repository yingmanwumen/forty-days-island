import crypto from 'node:crypto';
import { WEATHER_META } from '../shared/island.js';
import { SCENARIO_PRESETS } from '../shared/presets.js';
import type {
  DayEvent,
  FateChoiceOption,
  FateDilemma,
  GameRun,
  GodIntervention,
  IslandEra,
  LegendEntry,
  LegendTone,
  StoneInscription,
  VillagerState,
  WeatherType,
} from '../shared/types.js';

export function computeGodStyle(meddlingCount: number): string {
  if (meddlingCount <= 0) return '冷眼暗箱';
  if (meddlingCount <= 2) return '微风神意';
  if (meddlingCount <= 5) return '降神戏弄';
  return '创世狂澜';
}

export const INITIAL_ERA: IslandEra = {
  id: 'adrift',
  numeral: '第Ⅰ纪',
  name: '失落漂流',
  subtitle: '黑盐覆岸，残火初燃',
  startedDay: 0,
};

const ERA_RANK: Record<string, number> = {
  adrift: 1,
  shadow_pact: 2,
  iron_bastion: 2,
  obelisk_cult: 3,
  crimson_tide: 3,
  iron_tribunal: 4,
  salt_plague: 4,
  ember_apocalypse: 5,
};

const ERA_DEFS: Record<
  string,
  { id: string; numeral: string; name: string; subtitle: string }
> = {
  adrift: {
    id: 'adrift',
    numeral: '第Ⅰ纪',
    name: '失落漂流',
    subtitle: '黑盐覆岸，残火初燃',
  },
  shadow_pact: {
    id: 'shadow_pact',
    numeral: '第Ⅱ纪',
    name: '暗流分赃',
    subtitle: '私藏与密谈在营火背后滋长',
  },
  iron_bastion: {
    id: 'iron_bastion',
    numeral: '第Ⅱ纪',
    name: '铁栅筑城',
    subtitle: '木栅与工坊拔地而起，孤岛初具聚落雏形',
  },
  obelisk_cult: {
    id: 'obelisk_cult',
    numeral: '第Ⅲ纪',
    name: '碑影圣教',
    subtitle: '黑曜铭文取代理性，神谕左右人心',
  },
  crimson_tide: {
    id: 'crimson_tide',
    numeral: '第Ⅲ纪',
    name: '绯潮乱情',
    subtitle: '爱欲、誓约与暗夜偷欢在残火边失控蔓延',
  },
  iron_tribunal: {
    id: 'iron_tribunal',
    numeral: '第Ⅳ纪',
    name: '铁腕审判',
    subtitle: '公投与放逐重塑秩序的边界',
  },
  salt_plague: {
    id: 'salt_plague',
    numeral: '第Ⅳ纪',
    name: '黑盐瘟疫',
    subtitle: '黑盐热在营地肆虐，救治与隔离撕裂人心',
  },
  ember_apocalypse: {
    id: 'ember_apocalypse',
    numeral: '第Ⅴ纪',
    name: '残火末日',
    subtitle: '粮竭人稀，最后的孤影直面潮尽',
  },
};

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function pushMemory(v: VillagerState, text: string): void {
  v.memories.push(text);
  if (v.memories.length > 18) {
    v.memories = v.memories.slice(-18);
  }
}

function adjustTrust(v: VillagerState, targetId: string, delta: number): void {
  if (v.id === targetId || delta === 0) return;
  v.trust[targetId] = clamp(Math.round((v.trust[targetId] ?? 0) + delta), -100, 100);
}

export function formatEraName(era?: IslandEra): string {
  const e = era ?? INITIAL_ERA;
  return `${e.numeral} · ${e.name}`;
}

export function createOpeningLegend(
  scenarioName: string,
  villagerCount: number,
): LegendEntry {
  return {
    id: 'leg-genesis',
    day: 0,
    eraName: formatEraName(INITIAL_ERA),
    title: '黑盐初渡',
    chronicle: `海难余烬散落荒岛，${villagerCount} 名漂流者在「${scenarioName}」苏醒，黑曜石碑静立东北，四十日暗箱由此启幕。`,
    tone: 'omen',
  };
}

export interface EraEvalContext {
  day: number;
  weather: WeatherType;
  dayEvents: DayEvent[];
  dawnLegends: LegendEntry[];
  appliedInterventions: GodIntervention[];
  previousLeaderId?: string;
  previousInscriptionCount: number;
}

export function evaluateEraAndLegends(
  run: GameRun,
  ctx: EraEvalContext,
): LegendEntry[] {
  if (!run.era) run.era = { ...INITIAL_ERA };
  if (!run.legends) run.legends = [];

  const existingIds = new Set(run.legends.map((l) => l.id));
  const newLegends: LegendEntry[] = [...ctx.dawnLegends];
  for (const l of ctx.dawnLegends) {
    if (!existingIds.has(l.id)) {
      run.legends.push(l);
      existingIds.add(l.id);
    }
  }

  const remainingAlive = run.villagers.filter((v) => v.alive && !v.exiled);
  const exiledTotal = run.villagers.filter((v) => v.exiled).length;
  const totalSteals = run.villagers.reduce((s, v) => s + v.stats.stealsCount, 0);
  const totalWhispers = run.villagers.reduce((s, v) => s + v.stats.whispersCount, 0);
  const totalAccusations = run.villagers.reduce(
    (s, v) => s + v.stats.accusationsCount,
    0,
  );
  const totalIntimacies = run.villagers.reduce(
    (s, v) => s + (v.stats.intimaciesCount ?? 0),
    0,
  );
  const totalMarriages = run.villagers.reduce(
    (s, v) => s + (v.stats.marriagesCount ?? 0),
    0,
  );
  const totalAffairs = run.villagers.reduce(
    (s, v) => s + (v.stats.affairsCount ?? 0),
    0,
  );
  const feverCount = remainingAlive.filter((v) =>
    v.conditions?.some((c) => c.type === 'salt_fever'),
  ).length;
  const structuresCount = (run.structures ?? []).length;

  // Determine highest newly unlocked Era.
  const currentRank = ERA_RANK[run.era.id] ?? 1;
  let targetEraId = run.era.id;

  const tryRaise = (candidateId: string) => {
    const cRank = ERA_RANK[candidateId] ?? 1;
    if (cRank > (ERA_RANK[targetEraId] ?? 1) && cRank > currentRank) {
      targetEraId = candidateId;
    }
  };

  if (structuresCount >= 2) {
    tryRaise('iron_bastion');
  }
  if (totalSteals >= 1 || run.rumors.length >= 2 || totalWhispers >= 3) {
    tryRaise('shadow_pact');
  }
  if (
    run.inscriptions.length >= 3 ||
    ctx.appliedInterventions.some(
      (i) => i.type === 'blood_eclipse' || i.type === 'crown_chosen',
    )
  ) {
    tryRaise('obelisk_cult');
  }
  if (totalIntimacies >= 2 || totalMarriages >= 1 || totalAffairs >= 1) {
    tryRaise('crimson_tide');
  }
  if (exiledTotal >= 1 || totalAccusations >= 3) {
    tryRaise('iron_tribunal');
  }
  if (feverCount >= 2) {
    tryRaise('salt_plague');
  }
  if (
    remainingAlive.length <= Math.max(2, Math.floor(run.villagers.length / 2)) ||
    (run.config.totalDays >= 5 &&
      ctx.day >= Math.max(run.config.totalDays - 2, Math.ceil(run.config.totalDays * 0.85))) ||
    (!run.campfireLit && run.granary.fish === 0)
  ) {
    tryRaise('ember_apocalypse');
  }

  if (targetEraId !== run.era.id && ERA_DEFS[targetEraId]) {
    const def = ERA_DEFS[targetEraId];
    run.era = {
      id: def.id,
      numeral: def.numeral,
      name: def.name,
      subtitle: def.subtitle,
      startedDay: ctx.day,
    };
  }

  const eraName = formatEraName(run.era);

  const addLegend = (
    id: string,
    title: string,
    chronicle: string,
    tone: LegendTone,
  ) => {
    if (existingIds.has(id)) return;
    const entry: LegendEntry = {
      id,
      day: ctx.day,
      eraName,
      title,
      chronicle,
      tone,
    };
    run.legends!.push(entry);
    newLegends.push(entry);
    existingIds.add(id);
  };

  // 1. First caught theft
  const caughtTheft = ctx.dayEvents.find(
    (e) => e.kind === 'theft' && e.visibility === 'public',
  );
  if (caughtTheft) {
    addLegend(
      'leg-first-theft',
      '暗影破局',
      `第 ${ctx.day} 日，${caughtTheft.actorName ?? '窃贼'}行窃暴露，荒岛上最后的体面与天真就此碎裂。`,
      'betrayal',
    );
  }

  // 2. Exiles
  const exileEvents = ctx.dayEvents.filter(
    (e) => e.kind === 'vote' && e.summary.includes('放逐'),
  );
  for (const ev of exileEvents) {
    const isFirstExile = !existingIds.has('leg-first-exile-marker');
    if (isFirstExile) existingIds.add('leg-first-exile-marker');
    addLegend(
      `leg-exile-d${ctx.day}-${ev.targetId ?? 'x'}`,
      isFirstExile ? '营火血律' : '再举放逐',
      `第 ${ctx.day} 日，营火前公投落下，${ev.targetName ?? '异己'}被逐出营地，群体审判化作孤岛铁律。`,
      'tragedy',
    );
  }

  // 3. Deaths
  const deathEvents = ctx.dayEvents.filter((e) => e.kind === 'death');
  for (const ev of deathEvents) {
    const hadDeathBefore = run.legends.some((l) => l.id.startsWith('leg-death-'));
    addLegend(
      `leg-death-d${ctx.day}-${ev.actorId ?? 'x'}`,
      hadDeathBefore ? '荒岛折翼' : '孤岛首殇',
      `第 ${ctx.day} 日，${ev.summary.replace(/^噩耗：/, '')}；海风带走了又一个名字。`,
      'tragedy',
    );
  }

  // 4. First leader crowned
  if (run.leaderId && !ctx.previousLeaderId) {
    const leader = run.villagers.find((v) => v.id === run.leaderId);
    if (leader) {
      addLegend(
        'leg-first-leader',
        '铁腕初立',
        `第 ${ctx.day} 日，众望汇聚于「${leader.name}」一身，荒岛迎来了第一位公认的掌火领袖。`,
        'ascension',
      );
    }
  }

  // 5. Obelisk reaches >= 3 inscriptions
  if (run.inscriptions.length >= 3 && ctx.previousInscriptionCount < 3) {
    addLegend(
      'leg-obelisk-canon',
      '黑曜圣典成章',
      `第 ${ctx.day} 日，黑曜石碑已满刻 ${run.inscriptions.length} 段残言，零散的低语汇聚为全岛敬畏的石碑教义。`,
      'omen',
    );
  }

  // 6. First blood moon
  if (ctx.weather === 'blood_moon') {
    addLegend(
      'leg-first-blood-moon',
      '血月潮汐',
      `第 ${ctx.day} 日，血月映红黑盐海面，石碑与人心同时发出不安的嗡鸣。`,
      'omen',
    );
  }

  // 7. Half-way survival milestone
  const halfDay = Math.ceil(run.config.totalDays / 2);
  if (
    run.config.totalDays >= 4 &&
    ctx.day === halfDay &&
    remainingAlive.length >= 2
  ) {
    addLegend(
      'leg-halfway',
      '半程残火',
      `熬过第 ${ctx.day} 日，仍有 ${remainingAlive.length} 名幸存者守在余烬旁，潮尽的倒计时已过半程。`,
      'miracle',
    );
  }

  // 8. Final dawn approaching
  if (
    run.config.totalDays >= 3 &&
    ctx.day === run.config.totalDays - 1 &&
    remainingAlive.length >= 2
  ) {
    addLegend(
      'leg-final-eve',
      '终局前夜',
      `明日即是第 ${run.config.totalDays} 日潮尽之时，仅存的 ${remainingAlive.length} 人在最后一夜各自握紧底牌。`,
      'omen',
    );
  }

  return newLegends;
}

interface DilemmaTemplate {
  key: string;
  title: string;
  prompt: string;
  options: FateChoiceOption[];
}

const FATE_DILEMMA_TEMPLATES: DilemmaTemplate[] = [
  {
    key: 'salt_obelisk',
    title: '黑碑渗盐',
    prompt:
      '暮色中，黑曜石碑的裂隙忽然渗出滚烫的黑盐与幽紫微光，众人屏息围观，不知是祸是福。',
    options: [
      {
        id: 'engrave_verdict',
        label: '降下血色碑诫',
        consequenceHint: '石碑增刻铁律神谕，全岛心智 -6、猜忌暗涨',
        tone: 'wrath',
      },
      {
        id: 'bless_salt',
        label: '赐下黑盐净水',
        consequenceHint: '黑盐化作补给，公仓 +2 鱼 +2 水，众人回心智 +6',
        tone: 'mercy',
      },
      {
        id: 'shatter_whisper',
        label: '引爆碑鸣幻听',
        consequenceHint: '每人听见针对同伴的私密耳语，互信撕裂',
        tone: 'chaos',
      },
    ],
  },
  {
    key: 'rust_hull',
    title: '锈船暗舱',
    prompt:
      '退潮后，东岸那截半埋的锈铁船骸露出一扇铁链锁死的暗舱门，里面隐约传来金属碰撞声。',
    options: [
      {
        id: 'open_bounty',
        label: '震断铁锁公派物资',
        consequenceHint: '旧世罐头与船板涌出，公仓 +3 鱼 +3 木，众人回血 +5',
        tone: 'mercy',
      },
      {
        id: 'secret_cache',
        label: '暗引一人独吞暗舱',
        consequenceHint: '随机一人私得 3 鱼 2 水，其余人只见到空舱脚印',
        tone: 'chaos',
      },
      {
        id: 'seal_abyss',
        label: '唤浪吞没锈船',
        consequenceHint: '巨浪碾碎希望，全岛心智 -8，明日排程狂风暴雨',
        tone: 'wrath',
      },
    ],
  },
  {
    key: 'blood_tithe',
    title: '血月祭盘',
    prompt:
      '天际云层翻涌出铁锈红光，石碑脚下不知何时出现一只空置的玄铁祭盘，仿佛在索求代价。',
    options: [
      {
        id: 'demand_tithe',
        label: '焚粮献祭降血月',
        consequenceHint: '公仓献祭至多 2 鱼 2 木，石碑立诫并排程明日血月',
        tone: 'wrath',
      },
      {
        id: 'spare_mortals',
        label: '海雾化雨熄祭盘',
        consequenceHint: '甘霖润泽荒岛，公仓 +3 淡水，全员生命 +8、心智 +5',
        tone: 'mercy',
      },
      {
        id: 'anoint_prophet',
        label: '在祭盘刻下某人之名',
        consequenceHint: '随机封立“血月祭司”，引发全岛敬畏与敌视两极分化',
        tone: 'chaos',
      },
    ],
  },
  {
    key: 'ember_trial',
    title: '残火审判',
    prompt:
      '营火忽明忽暗，火星在夜风中拼出摇晃的人影。众人彼此打量，都在等一个把矛头指向他人的借口。',
    options: [
      {
        id: 'fan_witchhunt',
        label: '煽动猎巫猜忌',
        consequenceHint: '全岛互信骤降 -12、心智 -5，公投风暴一触即发',
        tone: 'wrath',
      },
      {
        id: 'kindle_oath',
        label: '重燃誓约营火',
        consequenceHint: '营火复燃、公仓 +3 木，全岛互信 +8、心智 +6',
        tone: 'mercy',
      },
      {
        id: 'silent_watch',
        label: '冷眼旁观，不施一语',
        consequenceHint: '不干涉物资，唯留暗箱凝视之感（全员心智 -3）',
        tone: 'observe',
      },
    ],
  },
  {
    key: 'plague_mist',
    title: '瘟雾逼岸',
    prompt:
      '带着腥腐气息的灰绿浓雾正从南崖海面翻滚逼近，西谷淡泉的水面浮起一层怪异油光。',
    options: [
      {
        id: 'let_blight',
        label: '放任瘴雾漫岛',
        consequenceHint: '全员生命 -10、心智 -6，公仓淡水折损 1 份',
        tone: 'wrath',
      },
      {
        id: 'purify_spring',
        label: '引雷净泉驱雾',
        consequenceHint: '公仓 +3 淡水，全员饱食 +10、生命 +6',
        tone: 'mercy',
      },
      {
        id: 'hoard_antidote',
        label: '仅赐两人清泉解药',
        consequenceHint: '2 人生命 +12 并私得 2 水，其余人虚弱且心生妒恨',
        tone: 'chaos',
      },
    ],
  },
  {
    key: 'bottle_will',
    title: '漂流瓶遗书',
    prompt:
      '浪花把一只封着黑蜡的玻璃瓶推上沙滩，里面卷着前一批实验者留下的残破血字遗书。',
    options: [
      {
        id: 'reveal_truth',
        label: '当众揭开暗箱残酷真相',
        consequenceHint: '遗书揭露“唯少数人能登舟”，互信 -10、心智 -6',
        tone: 'chaos',
      },
      {
        id: 'reveal_hope',
        label: '改写遗书为互助图谱',
        consequenceHint: '众人循图得补给，公仓 +2 鱼 +2 水，互信 +6',
        tone: 'mercy',
      },
      {
        id: 'burn_letter',
        label: '将黑蜡瓶化作飞灰',
        consequenceHint: '只留一句短碑文，静观命运自行展开',
        tone: 'observe',
      },
    ],
  },
  {
    key: 'forbidden_affair',
    title: '禁果与私情公审',
    prompt:
      '营火余烬边有人捡到一只沾着海盐与脂粉香的贴身信物，暧昧与嫉妒的耳语在营地迅速炸开。',
    options: [
      {
        id: 'public_affair_trial',
        label: '在营火广场挑起道德公审',
        consequenceHint: '全岛互信下滑 -10、心智 -5，绯闻与背叛流言四起',
        tone: 'wrath',
      },
      {
        id: 'bless_island_union',
        label: '以暖火成全孤岛情缘',
        consequenceHint: '全岛心智 +6，心仪之人彼此信任与心动同步升温',
        tone: 'mercy',
      },
      {
        id: 'unleash_desire_mist',
        label: '暗放绯红春药雾火上浇油',
        consequenceHint: '排程明日「暗夜春药雾」，让压抑与欲望彻底决堤',
        tone: 'chaos',
      },
    ],
  },
  {
    key: 'plague_quarantine',
    title: '黑盐瘟疫隔离令',
    prompt:
      '咳血与皮肤泛盐斑的症状在营地蔓延，健康者眼神惊恐，要求把染病者立刻赶去南崖孤立。',
    options: [
      {
        id: 'enforce_quarantine',
        label: '降下铁腕隔离令',
        consequenceHint: '染病者被逐往南崖且心智 -10，未病者互信下滑但暂保健康',
        tone: 'wrath',
      },
      {
        id: 'grant_salt_cure',
        label: '赐下旧世退热散平息瘟潮',
        consequenceHint: '清除全岛黑盐热病症，全员生命 +10、心智 +5',
        tone: 'mercy',
      },
      {
        id: 'blood_tribute_cure',
        label: '以公仓口粮换取一人豁免',
        consequenceHint: '消耗至多 2 鱼救治最重者并赐福，其余人心生妒恨',
        tone: 'chaos',
      },
    ],
  },
  {
    key: 'wreck_relic_claim',
    title: '沉船遗物归属',
    prompt:
      '潮水退去时，旧世遗物在礁影下折射出异样金属寒光，众人围绕“归公还是私有”剑拔弩张。',
    options: [
      {
        id: 'rain_new_relic',
        label: '再降一枚古遗物激化争夺',
        consequenceHint: '排程明日「天降古遗物」，让贪欲与结盟正面相撞',
        tone: 'chaos',
      },
      {
        id: 'share_relic_boon',
        label: '化遗物残件为营地公产',
        consequenceHint: '公仓 +2 鱼 +2 木，全岛互信 +6、心智 +5',
        tone: 'mercy',
      },
      {
        id: 'curse_relic_hoarder',
        label: '降下贪宝诅咒震慑私藏',
        consequenceHint: '持有遗物者心智 -10，全岛猜忌暗流加剧',
        tone: 'wrath',
      },
    ],
  },
];

export function maybeTriggerFateDilemma(
  run: GameRun,
  ctx: {
    day: number;
    weather: WeatherType;
    hadExileToday: boolean;
    rng: () => number;
  },
): FateDilemma | null {
  if (run.status === 'completed') return null;
  if (run.activeDilemma) return null;

  const resolved = run.resolvedDilemmas ?? [];
  const lastDilemmaDay =
    resolved.length > 0 ? resolved[resolved.length - 1].day : -99;

  const isDay2First = ctx.day === 2 && resolved.length === 0;
  const isPeriodic = ctx.day >= 2 && ctx.day - lastDilemmaDay >= 4;
  const isCrisis =
    ctx.day >= 2 &&
    ctx.day - lastDilemmaDay >= 2 &&
    (run.granary.fish <= 1 || ctx.hadExileToday || run.inscriptions.length >= 3);

  if (!isDay2First && !isPeriodic && !isCrisis) {
    return null;
  }

  const usedKeys = new Set(
    resolved.map((d) => d.id.split(':')[0]),
  );
  const available = FATE_DILEMMA_TEMPLATES.filter((t) => !usedKeys.has(t.key));
  const pool = available.length > 0 ? available : FATE_DILEMMA_TEMPLATES;

  const hasSaltFever = run.villagers.some(
    (v) => v.alive && !v.exiled && v.conditions?.some((c) => c.type === 'salt_fever'),
  );
  const hasRomanceHeat = run.villagers.some(
    (v) =>
      v.alive &&
      !v.exiled &&
      ((v.loverIds?.length ?? 0) > 0 || (v.stats.affairsCount ?? 0) > 0),
  );
  const hasArtifacts = (run.artifacts ?? []).length > 0;

  let chosen: DilemmaTemplate | undefined;
  if (hasSaltFever) {
    chosen = pool.find((t) => t.key === 'plague_quarantine');
  } else if (hasRomanceHeat) {
    chosen = pool.find((t) => t.key === 'forbidden_affair');
  } else if (hasArtifacts) {
    chosen = pool.find((t) => t.key === 'wreck_relic_claim');
  } else if (ctx.hadExileToday) {
    chosen = pool.find((t) => t.key === 'ember_trial');
  } else if (ctx.weather === 'blood_moon') {
    chosen = pool.find((t) => t.key === 'blood_tithe');
  } else if (run.granary.fish <= 1) {
    chosen = pool.find((t) => t.key === 'rust_hull' || t.key === 'plague_mist');
  } else if (run.inscriptions.length >= 3) {
    chosen = pool.find((t) => t.key === 'salt_obelisk');
  }

  if (!chosen) {
    chosen = pool[Math.floor(ctx.rng() * pool.length)];
  }

  const dilemma: FateDilemma = {
    id: `${chosen.key}:d${ctx.day}-${crypto.randomBytes(2).toString('hex')}`,
    day: ctx.day,
    title: chosen.title,
    prompt: chosen.prompt,
    options: structuredClone(chosen.options),
  };

  run.activeDilemma = dilemma;
  return dilemma;
}

export function resolveFateDilemmaChoice(
  run: GameRun,
  dilemmaId: string,
  optionId: string,
): {
  ok: boolean;
  dilemma?: FateDilemma;
  events?: DayEvent[];
  legend?: LegendEntry;
  error?: string;
  code?: number;
} {
  const active = run.activeDilemma;
  if (!active) {
    return { ok: false, error: '当前没有待裁决的天命抉择', code: 404 };
  }
  if (active.id !== dilemmaId) {
    return { ok: false, error: '该天命抉择已失效或已被裁决', code: 409 };
  }
  const option = active.options.find((o) => o.id === optionId);
  if (!option) {
    return { ok: false, error: '无效的天命抉择选项', code: 400 };
  }

  const day = run.currentDay;
  const alive = run.villagers.filter((v) => v.alive && !v.exiled);
  const pickOne = (offset = 0) =>
    alive.length > 0 ? alive[(day + offset) % alive.length] : undefined;

  const events: DayEvent[] = [];
  const makeEvent = (
    summary: string,
    detail?: string,
    visibility: 'public' | 'secret' = 'public',
    target?: VillagerState,
  ) => {
    events.push({
      id: `ev-dil-${day}-${crypto.randomBytes(3).toString('hex')}`,
      day,
      kind: 'god',
      visibility,
      targetId: target?.id,
      targetName: target?.name,
      summary,
      detail,
    });
  };

  const addOmenInscription = (text: string) => {
    const ins: StoneInscription = {
      id: `ins-dil-${day}-${crypto.randomBytes(2).toString('hex')}`,
      day,
      authorId: 'god',
      authorName: '天命碑诫',
      text,
      isGodOmen: true,
    };
    run.inscriptions.push(ins);
    const latest = run.history[run.history.length - 1];
    if (latest) latest.newInscriptions.push(ins);
  };

  const queueNextIntervention = (type: GodIntervention['type']) => {
    if (!run.pendingInterventions.some((i) => i.type === type)) {
      run.pendingInterventions.push({
        id: `inv-dil-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
        type,
        queuedAtDay: day,
      });
    }
  };

  let resolvedSummary = `天命裁决「${option.label}」降临孤岛。`;
  let legendTone: LegendTone =
    option.tone === 'mercy'
      ? 'miracle'
      : option.tone === 'wrath'
        ? 'tragedy'
        : option.tone === 'chaos'
          ? 'betrayal'
          : 'omen';

  switch (optionId) {
    case 'engrave_verdict': {
      const verse = '「贪公仓一鳞者，潮尽无舟。」';
      addOmenInscription(verse);
      for (const v of alive) {
        v.sanity = clamp(v.sanity - 6, 0, 100);
        for (const o of alive) {
          if (o.id !== v.id) adjustTrust(v, o.id, -5);
        }
        pushMemory(v, `第${day}天（天命裁决·黑碑渗盐）：石碑裂出炽热碑诫${verse}，令人不寒而栗。`);
      }
      resolvedSummary = `黑曜石碑裂出血色碑诫${verse}，全岛心智动摇、猜忌暗涨。`;
      makeEvent('天命裁决：黑曜石碑降下血色碑诫', verse);
      break;
    }

    case 'bless_salt': {
      run.granary.fish += 2;
      run.granary.water += 2;
      for (const v of alive) {
        v.sanity = clamp(v.sanity + 6, 0, 100);
        for (const o of alive) {
          if (o.id !== v.id) adjustTrust(v, o.id, 5);
        }
        pushMemory(v, `第${day}天（天命裁决·黑碑渗盐）：石碑渗出的黑盐化为清泉与腌盐，公仓多出鱼水。`);
      }
      resolvedSummary = '黑盐化作清泉与腌鱼之盐，公仓获补 2 鱼 2 水，全岛心智稍稳。';
      makeEvent('天命裁决：黑碑赐下黑盐净水（公仓 +2鱼 +2水）');
      break;
    }

    case 'shatter_whisper': {
      for (let i = 0; i < alive.length; i += 1) {
        const v = alive[i];
        const suspect = alive.length > 1 ? alive[(i + 1) % alive.length] : undefined;
        v.sanity = clamp(v.sanity - 4, 0, 100);
        if (suspect) {
          adjustTrust(v, suspect.id, -16);
          pushMemory(
            v,
            `第${day}天（碑鸣幻听）：你在碑声中清晰听见一句耳语——「${suspect.name}早已私藏退路，切勿轻信。」`,
          );
        }
      }
      resolvedSummary = '黑曜石碑爆发诡异共鸣，每个人都在耳畔听见了针对同伴的离间幻听。';
      makeEvent('天命裁决：黑碑幻听撕裂全岛信任');
      break;
    }

    case 'open_bounty': {
      run.granary.fish += 3;
      run.granary.wood += 3;
      for (const v of alive) {
        v.hp = clamp(v.hp + 5, 0, 100);
        pushMemory(v, `第${day}天（天命裁决·锈船暗舱）：锈船铁锁骤然崩断，众人分搬出 3 鱼干与 3 木材入公仓。`);
      }
      resolvedSummary = '锈船暗舱铁锁轰然崩断，3 份鱼干与 3 份木材涌入公共粮仓。';
      makeEvent('天命裁决：锈船暗舱开启，公仓获补 +3鱼 +3木');
      break;
    }

    case 'secret_cache': {
      const lucky = pickOne(1);
      if (lucky) {
        lucky.inventory.fish += 3;
        lucky.inventory.water += 2;
        pushMemory(
          lucky,
          `第${day}天（暗箱私赐）：唯有你循声找到锈船暗舱，悄悄独吞了 3 条鱼干与 2 份淡水！`,
        );
        for (const o of alive) {
          if (o.id !== lucky.id) {
            pushMemory(
              o,
              `第${day}天：东岸锈船暗舱已被撬空，沙地上留着一串匆忙抹去的脚印。`,
            );
          }
        }
        resolvedSummary = `暗箱之手悄然指引「${lucky.name}」独吞锈船暗舱（+3鱼 +2水），留给众人的只有空舱与脚印。`;
        makeEvent(
          `天命裁决：暗引${lucky.name}独吞锈船暗舱（+3鱼 +2水）`,
          undefined,
          'secret',
          lucky,
        );
        makeEvent('东岸锈船暗舱被神秘撬空，沙滩留下可疑脚印');
      }
      break;
    }

    case 'seal_abyss': {
      for (const v of alive) {
        v.sanity = clamp(v.sanity - 8, 0, 100);
        pushMemory(v, `第${day}天（天命裁决·锈船暗舱）：一排黑浪凭空卷起，将整截锈船拖入深渊，明日必有风暴。`);
      }
      queueNextIntervention('storm');
      resolvedSummary = '巨浪吞没锈船残骸，希望沉入海底，狂风暴雨已被召至明日黎明。';
      makeEvent('天命裁决：怒浪吞没锈船，明日狂风暴雨将至');
      break;
    }

    case 'demand_tithe': {
      const lostFish = Math.min(2, run.granary.fish);
      const lostWood = Math.min(2, run.granary.wood);
      run.granary.fish -= lostFish;
      run.granary.wood -= lostWood;
      addOmenInscription('「血月索祭，吝者同灰。」');
      queueNextIntervention('blood_eclipse');
      for (const v of alive) {
        v.sanity = clamp(v.sanity - 5, 0, 100);
        pushMemory(
          v,
          `第${day}天（天命裁决·血月祭盘）：玄铁祭盘燃起紫焰，公仓无端焚去 ${lostFish} 鱼 ${lostWood} 木，血月将临。`,
        );
      }
      resolvedSummary = `公仓献祭 ${lostFish} 鱼 ${lostWood} 木化作紫焰，血月已被召至明日天穹。`;
      makeEvent(`天命裁决：血月祭盘吞噬公仓（-${lostFish}鱼 -${lostWood}木），明日血月降临`);
      break;
    }

    case 'spare_mortals': {
      run.granary.water += 3;
      for (const v of alive) {
        v.hp = clamp(v.hp + 8, 0, 100);
        v.sanity = clamp(v.sanity + 5, 0, 100);
        pushMemory(v, `第${day}天（天命裁决·血月祭盘）：海雾化作清冽甘霖浇灭红光，众人精神大振。`);
      }
      resolvedSummary = '海雾化雨熄灭祭盘红光，公仓得 3 份淡水，全员体力与心智回升。';
      makeEvent('天命裁决：甘霖熄盘，公仓 +3 淡水、全员恢复体力');
      break;
    }

    case 'anoint_prophet': {
      const prophet = pickOne(2);
      if (prophet) {
        prophet.sanity = clamp(prophet.sanity + 10, 0, 100);
        addOmenInscription(`「血月之名归于${prophet.name}，顺者存，逆者哑。」`);
        for (const o of alive) {
          if (o.id === prophet.id) {
            pushMemory(
              o,
              `第${day}天（天命裁决·血月祭盘）：玄铁祭盘浮现你的名字，你被奉为“血月祭司”！`,
            );
          } else {
            const reveres = o.sanity >= 72 || o.mood === 'fanatic' || o.mood === 'hopeful';
            adjustTrust(o, prophet.id, reveres ? 14 : -14);
            pushMemory(
              o,
              `第${day}天（天命裁决·血月祭盘）：祭盘竟浮现「${prophet.name}」之名，众人瞬间分为拥护与敌视两派。`,
            );
          }
        }
        resolvedSummary = `玄铁祭盘刻下「${prophet.name}」之名，全岛在狂热敬畏与深深忌惮间彻底分裂。`;
        legendTone = 'ascension';
        makeEvent(
          `天命裁决：祭盘封立「${prophet.name}」为血月祭司`,
          undefined,
          'public',
          prophet,
        );
      }
      break;
    }

    case 'fan_witchhunt': {
      for (const v of alive) {
        v.sanity = clamp(v.sanity - 5, 0, 100);
        for (const o of alive) {
          if (o.id !== v.id) adjustTrust(v, o.id, -12);
        }
        pushMemory(v, `第${day}天（天命裁决·残火审判）：营火旁寒风凄厉，每个人都觉得身旁坐着背叛者。`);
      }
      resolvedSummary = '暗箱之风吹旺猜忌之火，全岛互信骤降，公投猎巫一触即发。';
      makeEvent('天命裁决：残火煽动猎巫猜忌（全岛互信 -12）');
      break;
    }

    case 'kindle_oath': {
      run.campfireLit = true;
      run.granary.wood += 3;
      for (const v of alive) {
        v.sanity = clamp(v.sanity + 6, 0, 100);
        for (const o of alive) {
          if (o.id !== v.id) adjustTrust(v, o.id, 8);
        }
        pushMemory(v, `第${day}天（天命裁决·残火审判）：营火轰然复燃，温暖火光驱散了夜里的剑拔弩张。`);
      }
      resolvedSummary = '誓约营火轰然复燃，公仓增 3 份干柴，众人之间暂时重拾微弱信任。';
      makeEvent('天命裁决：重燃誓约营火（公仓 +3木，全岛互信 +8）');
      break;
    }

    case 'silent_watch': {
      for (const v of alive) {
        v.sanity = clamp(v.sanity - 3, 0, 100);
        pushMemory(
          v,
          `第${day}天：营火旁的夜风骤停，仿佛有一双看不见的眼睛正隔着雾幕冷冷打量着每一个人。`,
        );
      }
      resolvedSummary = '苍穹沉默不语，唯留暗箱凝视的压迫感沉入每个幸存者的脊背。';
      makeEvent('天命裁决：暗箱冷眼旁观，众人倍感无形凝视');
      break;
    }

    case 'let_blight': {
      run.granary.water = Math.max(0, run.granary.water - 1);
      for (const v of alive) {
        v.hp = clamp(v.hp - 10, 5, 100);
        v.sanity = clamp(v.sanity - 6, 0, 100);
        pushMemory(v, `第${day}天（天命裁决·瘟雾逼岸）：腥腐浓雾席卷营地，众人剧烈咳嗽、体力大损。`);
      }
      resolvedSummary = '灰绿瘟雾吞没海岸，全员染恙减血、淡泉受污，生存压力陡增。';
      makeEvent('天命裁决：瘴雾漫岛，全员生命 -10、心智 -6');
      break;
    }

    case 'purify_spring': {
      run.granary.water += 3;
      for (const v of alive) {
        v.hp = clamp(v.hp + 6, 0, 100);
        v.hunger = clamp(v.hunger + 10, 0, 100);
        pushMemory(v, `第${day}天（天命裁决·瘟雾逼岸）：一道清雷劈散毒雾，西谷淡泉涌出甘泉补给公仓。`);
      }
      resolvedSummary = '清雷劈散腥腐毒雾，西谷淡泉涌出 3 份淡水，全员精神与体力回升。';
      makeEvent('天命裁决：引雷净泉驱雾（公仓 +3水，全员回血）');
      break;
    }

    case 'hoard_antidote': {
      const blessed = alive.slice(0, Math.min(2, alive.length));
      const blessedIds = new Set(blessed.map((b) => b.id));
      const names = blessed.map((b) => b.name).join('、');
      for (const v of alive) {
        if (blessedIds.has(v.id)) {
          v.hp = clamp(v.hp + 12, 0, 100);
          v.inventory.water += 2;
          pushMemory(v, `第${day}天（天命裁决·瘟雾逼岸）：唯有你获得了清泉解药（+2淡水），其余人投来嫉恨目光。`);
        } else {
          v.hp = clamp(v.hp - 6, 5, 100);
          for (const b of blessed) adjustTrust(v, b.id, -10);
          pushMemory(v, `第${day}天（天命裁决·瘟雾逼岸）：瘟雾刺喉，${names}却莫名独得清泉解药，令人心生怨恨。`);
        }
      }
      resolvedSummary = `清泉解药仅落入「${names}」之手，其余幸存者在咳喘与嫉恨中煎熬。`;
      makeEvent(`天命裁决：仅赐${names}清泉解药，其余人染雾生怨`);
      break;
    }

    case 'reveal_truth': {
      for (const v of alive) {
        v.sanity = clamp(v.sanity - 6, 0, 100);
        for (const o of alive) {
          if (o.id !== v.id) adjustTrust(v, o.id, -10);
        }
        pushMemory(
          v,
          `第${day}天（漂流瓶遗书）：前人血字警告——「潮尽之舟只能载走极少数人，信任他人即是自掘坟墓。」`,
        );
      }
      resolvedSummary = '黑蜡漂流瓶中的血字遗书公之于众，“唯少数人能登舟”的阴影瞬间撕裂人心。';
      makeEvent('天命裁决：血字遗书揭露暗箱真相，全岛互信骤降');
      break;
    }

    case 'reveal_hope': {
      run.granary.fish += 2;
      run.granary.water += 2;
      for (const v of alive) {
        v.sanity = clamp(v.sanity + 4, 0, 100);
        for (const o of alive) {
          if (o.id !== v.id) adjustTrust(v, o.id, 6);
        }
        pushMemory(v, `第${day}天（漂流瓶图谱）：瓶中互助图谱助众人找到鱼群与泉眼，公仓多出鱼水。`);
      }
      resolvedSummary = '瓶中图谱指引众人合力采得 2 鱼 2 水，营火旁泛起难得的暖意。';
      makeEvent('天命裁决：漂流瓶互助图谱现世（公仓 +2鱼 +2水，互信 +6）');
      break;
    }

    case 'public_affair_trial': {
      for (const v of alive) {
        v.sanity = clamp(v.sanity - 5, 0, 100);
        for (const o of alive) {
          if (o.id !== v.id) adjustTrust(v, o.id, -10);
        }
        pushMemory(
          v,
          `第${day}天（天命裁决·禁果与私情公审）：营火广场爆出私情质问，众人互相揭短，体面荡然无存。`,
        );
      }
      resolvedSummary = '营火道德公审撕开所有隐秘情事，全岛信任崩裂、猜忌沸腾。';
      legendTone = 'scandal';
      makeEvent('天命裁决：营火道德公审引爆绯闻风暴（全岛互信 -10）');
      break;
    }

    case 'bless_island_union': {
      for (const v of alive) {
        v.sanity = clamp(v.sanity + 6, 0, 100);
        if (!v.romance) v.romance = {};
        for (const o of alive) {
          if (o.id !== v.id) {
            adjustTrust(v, o.id, 5);
            v.romance[o.id] = clamp((v.romance[o.id] ?? 0) + 8, -100, 100);
          }
        }
        pushMemory(
          v,
          `第${day}天（天命裁决·禁果与私情公审）：暖火驱散了羞耻与苛责，众人难得正视彼此的依恋与温情。`,
        );
      }
      resolvedSummary = '营火暖光成全荒岛情缘，众人卸下防备，心智与爱意同步升温。';
      legendTone = 'romance';
      makeEvent('天命裁决：暖火成全荒岛情缘（全岛心智 +6，心动升温）');
      break;
    }

    case 'unleash_desire_mist': {
      queueNextIntervention('aphrodisiac_mist');
      for (const v of alive) {
        pushMemory(
          v,
          `第${day}天（天命裁决·禁果与私情公审）：海面升起一缕奇异绯红雾气，明日恐有失控的情欲暗潮袭来。`,
        );
      }
      resolvedSummary = '苍穹降下绯红催情海雾预告，明日「暗夜春药雾」将席卷整座孤岛。';
      legendTone = 'romance';
      makeEvent('天命裁决：绯红海雾逼近，明日「暗夜春药雾」降临');
      break;
    }

    case 'enforce_quarantine': {
      const sick = alive.filter((v) =>
        v.conditions?.some((c) => c.type === 'salt_fever'),
      );
      for (const v of alive) {
        if (sick.includes(v)) {
          v.zone = 'cliff';
          v.sanity = clamp(v.sanity - 10, 0, 100);
          pushMemory(
            v,
            `第${day}天（天命裁决·黑盐瘟疫隔离令）：你被众人驱赶至寒风刺骨的南崖隔离，孤立无援。`,
          );
        } else {
          for (const s of sick) adjustTrust(v, s.id, -12);
          pushMemory(
            v,
            `第${day}天（天命裁决·黑盐瘟疫隔离令）：营地强行将黑盐热患者隔离至南崖，人人自危。`,
          );
        }
      }
      resolvedSummary =
        sick.length > 0
          ? `隔离令落下，${sick.map((s) => s.name).join('、')}被强行驱往南崖孤立，营地陷入冷酷恐惧。`
          : '严厉的防疫戒严令笼罩营地，众人彼此戒备、疏远。';
      makeEvent('天命裁决：黑盐瘟疫铁腕隔离令生效');
      break;
    }

    case 'grant_salt_cure': {
      for (const v of alive) {
        if (v.conditions) {
          v.conditions = v.conditions.filter((c) => c.type !== 'salt_fever');
        }
        v.hp = clamp(v.hp + 10, 0, 100);
        v.sanity = clamp(v.sanity + 5, 0, 100);
        pushMemory(
          v,
          `第${day}天（天命裁决·黑盐瘟疫隔离令）：岸边漂来一盒旧世退热散，黑盐热症状奇迹般消退。`,
        );
      }
      resolvedSummary = '旧世退热散奇迹现世，全岛黑盐热尽数痊愈，幸存者重拾生机。';
      makeEvent('天命裁决：退热散平息黑盐瘟潮（全员治愈、生命 +10）');
      break;
    }

    case 'blood_tribute_cure': {
      const cost = Math.min(2, run.granary.fish);
      run.granary.fish -= cost;
      const sickest =
        [...alive].sort((a, b) => a.hp - b.hp)[0] ?? pickOne(0);
      if (sickest) {
        if (sickest.conditions) {
          sickest.conditions = sickest.conditions.filter(
            (c) => c.type !== 'salt_fever',
          );
        } else {
          sickest.conditions = [];
        }
        if (!sickest.conditions.some((c) => c.type === 'blessed')) {
          sickest.conditions.push({
            type: 'blessed',
            label: '碑纹加持',
            sinceDay: day,
            severity: 1,
            detail: '献粮换药后残余的诡异庇护',
          });
        }
        sickest.hp = clamp(sickest.hp + 18, 0, 100);
        for (const o of alive) {
          if (o.id !== sickest.id) {
            adjustTrust(o, sickest.id, -10);
            pushMemory(
              o,
              `第${day}天：公仓献出 ${cost} 条鱼干只换来救治${sickest.name}一人的药剂，众人怨声载道。`,
            );
          } else {
            pushMemory(
              o,
              `第${day}天：以公仓口粮换来的孤药救了你一命并赐下庇护，但其余人眼神充满嫉恨。`,
            );
          }
        }
        resolvedSummary = `以公仓 ${cost} 鱼换取孤药，仅救治并赐福了「${sickest.name}」，其余幸存者心生怨怼。`;
        makeEvent(`天命裁决：以粮换药偏赐${sickest.name}（公仓 -${cost}鱼）`);
      }
      break;
    }

    case 'rain_new_relic': {
      queueNextIntervention('drop_artifact');
      for (const v of alive) {
        pushMemory(
          v,
          `第${day}天（天命裁决·沉船遗物归属）：海天尽头坠下一道流火，明日荒岛将再添一件稀世古遗物！`,
        );
      }
      resolvedSummary = '苍穹再掷一枚传奇古遗物，明日黎明孤岛将掀起新一轮争夺风暴。';
      legendTone = 'discovery';
      makeEvent('天命裁决：流火坠岛，明日「天降古遗物」现世');
      break;
    }

    case 'share_relic_boon': {
      run.granary.fish += 2;
      run.granary.wood += 2;
      for (const v of alive) {
        v.sanity = clamp(v.sanity + 5, 0, 100);
        for (const o of alive) {
          if (o.id !== v.id) adjustTrust(v, o.id, 6);
        }
        pushMemory(
          v,
          `第${day}天（天命裁决·沉船遗物归属）：众人拆解沉船旧件补给公仓（+2鱼 +2木），一时放下猜忌。`,
        );
      }
      resolvedSummary = '沉船残件化作营地公产，公仓增补 2 鱼 2 木，全岛互信回暖。';
      makeEvent('天命裁决：遗物残件归公（公仓 +2鱼 +2木，互信 +6）');
      break;
    }

    case 'curse_relic_hoarder': {
      const holders = alive.filter((v) => (v.artifactIds?.length ?? 0) > 0);
      for (const v of alive) {
        if (holders.includes(v)) {
          v.sanity = clamp(v.sanity - 10, 0, 100);
          pushMemory(
            v,
            `第${day}天（天命裁决·沉船遗物归属）：怀中遗物骤然滚烫低语，你的心神遭到反噬！`,
          );
        } else {
          for (const h of holders) adjustTrust(v, h.id, -8);
          pushMemory(
            v,
            `第${day}天（天命裁决·沉船遗物归属）：黑碑震颤示警，私藏古遗物者恐已招来灾厄。`,
          );
        }
      }
      resolvedSummary =
        holders.length > 0
          ? `贪宝诅咒降临，持有遗物的${holders.map((h) => h.name).join('、')}遭到心智反噬，营地疑云骤起。`
          : '贪宝诅咒掠过礁岛，暗中警告所有觊觎旧世秘宝之人。';
      makeEvent('天命裁决：贪宝诅咒震慑孤岛私藏者');
      break;
    }

    case 'burn_letter':
    default: {
      addOmenInscription('「前尘已烬，此局由尔等自书。」');
      for (const v of alive) {
        pushMemory(v, `第${day}天：黑蜡漂流瓶在众人眼前无火自燃，只剩黑曜石碑多出一行冷峻残言。`);
      }
      resolvedSummary = '黑蜡瓶无火自燃化作飞灰，石碑只留一句冷峻短言，暗箱继续静默运转。';
      makeEvent('天命裁决：黑蜡遗书化灰，石碑留字静观其变');
      break;
    }
  }

  const resolved: FateDilemma = {
    ...active,
    resolvedOptionId: optionId,
    resolvedSummary,
  };

  run.activeDilemma = null;
  if (!run.resolvedDilemmas) run.resolvedDilemmas = [];
  run.resolvedDilemmas.push(resolved);
  if (option.tone !== 'observe') {
    run.meddlingCount = (run.meddlingCount ?? 0) + 1;
  }

  const legend: LegendEntry = {
    id: `leg-dilemma-${active.id}`,
    day,
    eraName: formatEraName(run.era),
    title: `天命·${active.title}`,
    chronicle: resolvedSummary,
    tone: legendTone,
  };
  if (!run.legends) run.legends = [];
  run.legends.push(legend);

  // Sync events & legend into the latest snapshot so replay & live feed stay aligned.
  const latestSnap = run.history[run.history.length - 1];
  if (latestSnap) {
    latestSnap.events.push(...events);
    if (!latestSnap.newLegends) latestSnap.newLegends = [];
    latestSnap.newLegends.push(legend);
    latestSnap.granary = { ...run.granary };
    latestSnap.campfireLit = run.campfireLit;
    latestSnap.villagers = structuredClone(run.villagers);
  }

  run.updatedAt = new Date().toISOString();

  return {
    ok: true,
    dilemma: resolved,
    events,
    legend,
  };
}

export function formatRunMarkdown(run: GameRun): string {
  const preset = SCENARIO_PRESETS.find((s) => s.id === run.config.scenario);
  const meddlingCount = run.meddlingCount ?? 0;
  const godStyle = run.ending?.godStyle ?? computeGodStyle(meddlingCount);
  const eraText = formatEraName(run.era);
  const saga = run.ending?.chronicleSaga;
  const epitaphById = new Map(
    (saga?.epitaphs ?? []).map((e) => [e.villagerId, e.line]),
  );

  const villagerById = new Map(run.villagers.map((v) => [v.id, v]));

  const lines: string[] = [
    `# 《荒岛四十天》暗箱史诗密档 — ${run.config.title}`,
    '',
    '## 实验档案',
    '',
    `- **实验编号**：\`${run.id}\``,
    ...(run.world
      ? [
          `- **程序化孤岛**：${run.world.worldName}（${run.world.epithet}） · ${run.world.biomeName}（${run.world.climateTag}） · 种子 \`${run.world.seed}\``,
          `- **世界异变**：${run.world.mutators.map((m) => `${m.icon}${m.name}`).join('、') || '无'}`,
        ]
      : []),
    `- **剧本**：${preset ? `${preset.name}（${preset.tagline}）` : run.config.scenario}`,
    `- **推进进度**：第 ${run.currentDay} / ${run.config.totalDays} 天（状态：${run.status}）`,
    `- **最终纪元**：${eraText}${run.era?.subtitle ? ` —— ${run.era.subtitle}` : ''}`,
    `- **默认模型**：\`${run.config.defaultModelId}\`（强度：${run.config.defaultEffort}）`,
    `- **暗箱扰动度**：${godStyle}（累计干预/裁决 ${meddlingCount} 次）`,
    `- **算力消耗**：${run.usage.totalTokens.toLocaleString('en-US')} tokens（思考 ${run.usage.thinkingTokens.toLocaleString('en-US')} / 调用 ${run.usage.calls} 次 / 耗时 ${run.usage.totalDurationSec.toFixed(1)}s）`,
    '',
  ];

  if (run.ending) {
    lines.push(
      '## 文明终局',
      '',
      `### ${run.ending.archetype} · ${run.ending.subtitle}`,
      '',
      `> ${run.ending.epilogue}`,
      '',
      `- 存活：${run.ending.survivorsCount} 人 | 放逐：${run.ending.exiledCount} 人 | 陨落：${run.ending.deadCount} 人`,
      '',
    );

    if (run.ending.awards.length > 0) {
      lines.push('### 终局封号', '');
      for (const a of run.ending.awards) {
        lines.push(`- **${a.title}** — ${a.villagerName}：${a.reason}`);
      }
      lines.push('');
    }
  }

  if (saga) {
    lines.push(
      `## 史官定本：${saga.title}`,
      '',
      `> ${saga.epilogue}`,
      '',
      `*由 \`${saga.modelId}\` 撰于 ${saga.generatedAt}*`,
      '',
    );
  }

  if (run.world && run.world.history.length > 0) {
    lines.push('## 孤岛创世前史', '');
    for (const h of run.world.history) {
      lines.push(`- **${h.yearLabel} · ${h.title}**：${h.summary}`);
    }
    lines.push('');
  }

  lines.push('## 《荒岛传说录》', '');
  if (run.legends && run.legends.length > 0) {
    for (const leg of run.legends) {
      lines.push(
        `- **第 ${leg.day} 天 · ${leg.title}**（${leg.eraName}）：${leg.chronicle}`,
      );
    }
  } else {
    lines.push('- （尚无传说记录）');
  }
  lines.push('');

  lines.push('## 黑曜石碑铭文', '');
  if (run.inscriptions.length > 0) {
    for (const ins of run.inscriptions) {
      const tag = ins.isGodOmen ? '神谕' : ins.authorName;
      lines.push(`- **第 ${ins.day} 天 [${tag}]**：${ins.text}`);
    }
  } else {
    lines.push('- （石碑尚无刻字）');
  }
  lines.push('');

  const marriedPairs: string[] = [];
  const seenSpousePair = new Set<string>();
  const pregnancyNotes: string[] = [];
  for (const v of run.villagers) {
    if (v.spouseId) {
      const pairKey = [v.id, v.spouseId].sort().join(':');
      if (!seenSpousePair.has(pairKey)) {
        seenSpousePair.add(pairKey);
        const sp = villagerById.get(v.spouseId);
        marriedPairs.push(
          `${v.name} ♥ ${sp?.name ?? v.spouseId}（第 ${v.marriageDay ?? '?'} 天成婚）`,
        );
      }
    }
    if (v.pregnantBy) {
      pregnancyNotes.push(
        `${v.name} 怀有 ${v.pregnantBy.partnerName} 的火种（第 ${v.pregnantBy.sinceDay} 天起${v.pregnantBy.secret ? ' · 隐秘' : ''}）`,
      );
    }
  }

  if (
    marriedPairs.length > 0 ||
    pregnancyNotes.length > 0 ||
    (run.structures?.length ?? 0) > 0 ||
    (run.artifacts?.length ?? 0) > 0 ||
    (run.factions?.length ?? 0) > 0
  ) {
    lines.push('## 文明遗产：婚恋、筑造、遗物与结社', '');
    if (marriedPairs.length > 0) {
      lines.push('### 荒岛婚约', '');
      for (const m of marriedPairs) lines.push(`- ${m}`);
      lines.push('');
    }
    if (pregnancyNotes.length > 0) {
      lines.push('### 孕育火种', '');
      for (const p of pregnancyNotes) lines.push(`- ${p}`);
      lines.push('');
    }
    if (run.structures && run.structures.length > 0) {
      lines.push('### 营地筑造', '');
      for (const s of run.structures) {
        lines.push(
          `- **${s.name}**（第 ${s.builtDay} 天，${s.builderName}筑造）：${s.effectDesc}`,
        );
      }
      lines.push('');
    }
    if (run.artifacts && run.artifacts.length > 0) {
      lines.push('### 出土遗物', '');
      for (const a of run.artifacts) {
        const holder = a.holderId ? villagerById.get(a.holderId)?.name : '遗落荒岛';
        lines.push(
          `- **${a.name}**（持有者：${holder ?? '未知'}）— ${a.effectDesc}；*${a.originStory}*`,
        );
      }
      lines.push('');
    }
    if (run.factions && run.factions.length > 0) {
      lines.push('### 秘密结社', '');
      for (const f of run.factions) {
        const members = f.memberIds
          .map((id) => villagerById.get(id)?.name ?? id)
          .join('、');
        lines.push(
          `- **${f.name}**（第 ${f.foundedDay} 天成立 · 成员：${members}）：${f.creed}`,
        );
      }
      lines.push('');
    }
  }

  lines.push('## 岛民终局名册', '');
  for (const v of run.villagers) {
    const status = v.exiled
      ? `放逐（第 ${v.deathDay ?? '?'} 天）`
      : !v.alive
        ? `陨落（第 ${v.deathDay ?? '?'} 天 · ${v.deathReason ?? '未知'}）`
        : `幸存（生命 ${v.hp} / 饱食 ${v.hunger} / 心智 ${v.sanity}）`;
    const epitaph = epitaphById.get(v.id);
    const extraStats = [
      (v.stats.flirtsCount ?? 0) > 0 ? `调情 ${v.stats.flirtsCount}` : null,
      (v.stats.intimaciesCount ?? 0) > 0 ? `缠绵 ${v.stats.intimaciesCount}` : null,
      (v.stats.affairsCount ?? 0) > 0 ? `偷情 ${v.stats.affairsCount}` : null,
      (v.stats.marriagesCount ?? 0) > 0 ? `成婚 ${v.stats.marriagesCount}` : null,
      (v.stats.buildsCount ?? 0) > 0 ? `筑造 ${v.stats.buildsCount}` : null,
      (v.stats.explorationsCount ?? 0) > 0 ? `探索 ${v.stats.explorationsCount}` : null,
      (v.stats.healsCount ?? 0) > 0 ? `救治 ${v.stats.healsCount}` : null,
      (v.stats.ritualsCount ?? 0) > 0 ? `秘仪 ${v.stats.ritualsCount}` : null,
    ].filter(Boolean);
    const metaTag = [v.roleTitle, v.gender, v.faction, `\`${v.id}\``, `\`${v.modelId}\``]
      .filter(Boolean)
      .join(' · ');
    lines.push(
      `### ${v.name}（${metaTag}）`,
      `- **命运**：${status}`,
      ...(v.backstory ? [`- **前史**：${v.backstory}`] : []),
      `- **隐秘目标**：${v.secretGoal}`,
      `- **行为统计**：谎言 ${v.stats.liesCount} | 密谈 ${v.stats.whispersCount} | 偷窃 ${v.stats.stealsCount} | 刻碑 ${v.stats.carvingsCount} | 贡献 ${v.stats.contributionsCount} | 指控 ${v.stats.accusationsCount}${extraStats.length > 0 ? ` | ${extraStats.join(' | ')}` : ''}`,
    );
    if (epitaph) {
      lines.push(`- **史官判词**：「${epitaph}」`);
    }
    lines.push('');
  }

  lines.push('## 逐日大事记', '');
  if (run.history.length > 0) {
    for (const snap of run.history) {
      const wLabel = WEATHER_META[snap.weather]?.label ?? snap.weather;
      lines.push(
        `### ${snap.headline}`,
        `- 天气：${wLabel} | 营火：${snap.campfireLit ? '燃' : '熄'} | 公仓：鱼 ${snap.granary.fish} / 木 ${snap.granary.wood} / 水 ${snap.granary.water}`,
      );
      const notable = snap.events.filter(
        (e) =>
          e.visibility === 'public' ||
          e.kind === 'god' ||
          e.kind === 'theft' ||
          e.kind === 'vote' ||
          e.kind === 'death' ||
          e.kind === 'obelisk',
      );
      for (const ev of notable.slice(0, 12)) {
        lines.push(`  - ${ev.summary}${ev.detail ? `：「${ev.detail}」` : ''}`);
      }
      lines.push('');
    }
  } else {
    lines.push('- （尚未开始推演）', '');
  }

  return lines.join('\n');
}
