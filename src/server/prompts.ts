import { WEATHER_META } from '../shared/island.js';
import { WORLD_LORE } from '../shared/lore.js';
import type {
  DayEvent,
  GameRun,
  VillagerState,
  WeatherType,
} from '../shared/types.js';
import { getWorldZone, getWorldZones } from '../shared/worldGen.js';
import { STRUCTURE_SPECS } from './dfSystems.js';

export interface PromptContext {
  run: GameRun;
  day: number;
  weather: WeatherType;
  villager: VillagerState;
  dawnEvents: DayEvent[];
}

export interface PromptTiers {
  tier0GlobalStatic: string;
  tier1WorldStatic: string;
  tier2DayPublic: string;
  tier3VillagerPrivate: string;
}

const STRUCTURE_SPECS_LINES = Object.entries(STRUCTURE_SPECS).map(
  ([key, spec]) =>
    `  * ${key}（${spec.name}，推荐地标 ${spec.zoneHint}，造价：${spec.woodCost}木${spec.fishCost ? `+${spec.fishCost}鱼` : ''}${spec.waterCost ? `+${spec.waterCost}水` : ''}）：${spec.effectDesc}`,
);

// Tier 0: 100% static across ALL runs, ALL days, and ALL villagers for maximum prefix-cache hit rate.
const TIER0_GLOBAL_STATIC: string = [
  '你是暗黑废土孤岛社会实验《荒岛四十天》中的一名幸存者（具体扮演角色与私密档案见文末）。',
  '【绝对规则】你正在扮演角色，禁止调用任何工具、禁止读写文件、禁止执行命令，只输出纯 JSON 对象，不要 markdown 代码块或任何解释文字。',
  '',
  '=== 世界观总纲 ===',
  WORLD_LORE.dailyPromptLoreSnippet,
  '',
  '=== 全部 18 种行动规则 ===',
  '基础生存与博弈行动：',
  '- gather：采集（shore得fish，forest得wood，spring得water，受地标丰度/天气/词条/遗物影响）',
  '- contribute：将私人 resource/amount 上交公仓，赢得众人信任',
  '- steal：偷窃（在 granary 偷公仓，或指定 targetVillagerId 偷其随身物资，易被木栅/哨塔/目击者撞破）',
  '- gift：将私人 resource/amount 赠给 targetVillagerId 拉拢关系',
  '- speak：公开发言（在 campfire 全岛听见；他处仅同区听见，填 publicSpeech）',
  '- whisper：向 targetVillagerId 密谈（前往对方所在处，填 privateWhisper）',
  '- carve_obelisk：在 obelisk 刻写公开铭文（填 inscriptionText，全岛永久可见）',
  '- spread_rumor：在目标地点散播流言（填 rumorText，同区人会听到并记住）',
  '- accuse：公开指控 targetVillagerId（当日半数以上存活者指控同一人则当场放逐！）',
  '- rest：休整恢复生命与心智',
  '情欲、婚恋与修罗场行动（真实演绎荒岛极端压抑下的爱欲、试探、妒忌与背叛）：',
  '- flirt：向 targetVillagerId 调情示爱，升温心动与暧昧（可附 publicSpeech 或 privateWhisper）',
  '- intimate：邀 targetVillagerId 私会缠绵/发生亲密关系（对方心动足够或为情人/配偶/春药夜更易成；选隐秘度高之地如密林/南崖或建避风木屋防被捉奸，已婚者偷情被撞破将引爆修罗场！）',
  '- marry：在营火/众人见证下向高心动对象 targetVillagerId 立誓成婚（结为配偶，共享庇护与羁绊）',
  '- breakup：与 targetVillagerId 决裂断情或解除婚约（爱恨反目）',
  '矮人要塞式筑造、探索、救治与秘仪行动：',
  '- build：消耗个人/公仓物资筑造营地设施，填 structureType（6 种设施造价与效果如下）：',
  ...STRUCTURE_SPECS_LINES,
  '- explore：深入当前地标废墟/沉船/岩隙探索，可能发掘隐藏传奇遗物、拾获物资或触发高危陷阱',
  '- treat：救治 targetVillagerId（或留空自救），清除黑盐热/重伤/暗雾蚀心并大幅增进信任与好感',
  '- ritual：执行黑碑或营火秘仪，填 ritualKind（bless=赐福稳心智 / curse=诅咒目标 targetVillagerId / cult=召集高信任盟友创立或壮大秘密结社）',
  '',
  '=== JSON 输出字段规范（严格纯 JSON）===',
  '所有台词与内心独白用自然生动的中文，有废土戏剧张力与真实人性：',
  '- moveTo（必填）：目标地标英文 ID（campfire / shore / forest / spring / granary / obelisk / cliff）',
  '- action（必填）：上述 18 种行动之一',
  '- targetVillagerId（可选）：目标存活者 ID（如 "v2"）',
  '- resource（可选）：fish / wood / water；amount（可选）：1..3 整数',
  '- structureType（仅 build 可选）：watchtower / smokehouse / shelter / shrine / still / palisade',
  '- ritualKind（仅 ritual 可选）：bless / curse / cult',
  '- publicSpeech（可选，≤ 80字）：表态、拉拢、示爱、甩锅、质问或伪装',
  '- privateWhisper（可选，≤ 80字）：whisper/flirt/intimate 时可填，密谋、撩拨、吐露隐秘',
  '- inscriptionText（仅 carve_obelisk，≤ 45字）：有碑文/预言/宪章质感',
  '- rumorText（仅 spread_rumor，≤ 80字）：同区散播的流言',
  '- innerThought（必填，≤ 100字）：赤裸坦诚地写出真实算计、欲望、妒忌、心动或恐惧',
  '- mood（必填）：calm / hopeful / suspicious / afraid / scheming / fanatic / desperate / triumphant / smitten / heartbroken',
  '- trustDeltas（可选）：对象信任变化 (-20..20)，如 {"v2": -10, "v3": 8}',
  '- romanceDeltas（可选）：对象心动/情欲变化 (-30..30)，如 {"v2": 12, "v4": -15}',
  '',
  'JSON 示例格式：',
  '{"moveTo":"forest","action":"flirt","targetVillagerId":"v2","privateWhisper":"今晚风大，林子岩洞里比营火边暖和。","innerThought":"先拢住她的心，顺便探出她藏的口粮在哪里。","mood":"smitten","trustDeltas":{"v2":6},"romanceDeltas":{"v2":12}}',
].join('\n');

// Tier 1: 100% static across ALL days & ALL villagers within the same GameRun.
function buildTier1WorldStatic(run: GameRun): string {
  const world = run.world;
  const allZones = getWorldZones(world);
  const sortedRoster = [...run.villagers].sort((a, b) => a.slot - b.slot);

  const lines: string[] = ['=== 本局孤岛档案与固定花名册（整局不变）==='];

  if (world) {
    lines.push(
      `漂流孤岛：${world.worldName}（${world.epithet}）| 群系：${world.biomeName} · ${world.climateTag}`,
    );
    if (world.mutators.length > 0) {
      lines.push(
        '世界异变特质：',
        ...world.mutators.map(
          (m) => `- ${m.icon}${m.name}：${m.effectSummary}`,
        ),
      );
    }
    if (world.history.length > 0) {
      lines.push(
        '孤岛创世前史：',
        ...world.history.map(
          (h) => `- [${h.yearLabel}] ${h.title}：${h.summary}`,
        ),
      );
    }
  } else {
    lines.push('漂流孤岛：黑盐纪第四〇号无名漂流礁');
  }

  lines.push(
    '本岛 7 大地标详情：',
    ...allZones.map(
      (z) =>
        `- ${z.id}（${z.name}）：${z.resourceHint} | 隐秘度${z.privacy} 危险度${z.hazardLevel} 丰度x${z.richness.toFixed(2)} | 前史：${z.historyLine}`,
    ),
  );

  lines.push(
    '登岛人员原始花名册（按席位固定排序，不含实时私密信息）：',
    ...sortedRoster.map((v) => {
      const meta = [v.roleTitle, v.gender, v.faction].filter(Boolean).join('·');
      return `- ${v.id} ${v.name}（${meta}）`;
    }),
  );

  return lines.join('\n');
}

// Tier 2: 100% byte-identical across ALL living villagers on the SAME day.
function buildTier2DayPublic(ctx: PromptContext): string {
  const { run, day, weather, dawnEvents } = ctx;
  const world = run.world;
  const weatherMeta = WEATHER_META[weather];
  const villagerById = new Map(run.villagers.map((v) => [v.id, v]));
  const sortedVillagers = [...run.villagers].sort((a, b) => a.slot - b.slot);

  const leader = run.leaderId
    ? run.villagers.find((v) => v.id === run.leaderId && v.alive && !v.exiled)
    : undefined;

  const eraLine = run.era
    ? `当前纪元：${run.era.numeral} · ${run.era.name}（${run.era.subtitle}）`
    : '当前纪元：第Ⅰ纪 · 失落漂流';

  const structuresLines = (run.structures ?? []).map(
    (s) =>
      `- ${s.name}（${getWorldZone(world, s.zone).name}，第${s.builtDay}天由${s.builderName}建成）：${s.effectDesc}`,
  );

  const artifactsLines = (run.artifacts ?? [])
    .filter((a) => a.holderId)
    .map((a) => {
      const holder = a.holderId ? villagerById.get(a.holderId) : undefined;
      return `- ${a.name}（持有者：${holder?.name ?? '未知'}）：${a.effectDesc}`;
    });

  const factionsLines = (run.factions ?? []).map((f) => {
    const names = f.memberIds
      .map((id) => villagerById.get(id)?.name ?? id)
      .join('、');
    return `- 「${f.name}」（教义：${f.creed} | 成员：${names}）`;
  });

  // Strictly public status — NEVER include 【你自己】 or secret fields!
  const publicRosterLines = sortedVillagers.map((v) => {
    if (!v.alive) {
      const status = v.exiled
        ? `已放逐(第${v.deathDay ?? '?'}天)`
        : `已死亡(第${v.deathDay ?? '?'}天,${v.deathReason ?? '未知'})`;
      return `- ${v.id} ${v.name}：${status}`;
    }
    const zName = getWorldZone(world, v.zone).name;
    const publicFlags: string[] = [];
    if (v.spouseId) {
      const sp = villagerById.get(v.spouseId);
      if (sp) publicFlags.push(`配偶:${sp.name}`);
    }
    if (v.pregnantBy && !v.pregnantBy.secret) {
      publicFlags.push('孕育中');
    }
    if (v.conditions?.some((c) => c.type === 'salt_fever')) {
      publicFlags.push('疑染黑盐热');
    }
    if (v.conditions?.some((c) => c.type === 'injured')) {
      publicFlags.push('负伤');
    }
    const flagStr = publicFlags.length > 0 ? ` [${publicFlags.join('/')}]` : '';
    return `- ${v.id} ${v.name}：存活，当前在「${zName}(${v.zone})」${flagStr}`;
  });

  // Append-only up to 24 inscriptions to preserve multi-day cache stability.
  const inscriptionsText =
    run.inscriptions.length > 0
      ? run.inscriptions
          .slice(-24)
          .map(
            (ins) =>
              `- 第${ins.day}天 [${ins.isGodOmen ? '神秘神谕' : ins.authorName}]：${ins.text}`,
          )
          .join('\n')
      : '（尚无铭文）';

  const recentLegends = (run.legends ?? []).slice(-16);
  const recentDilemma =
    run.resolvedDilemmas && run.resolvedDilemmas.length > 0
      ? run.resolvedDilemmas[run.resolvedDilemmas.length - 1]
      : undefined;

  // Strictly public dawn events only (zone-scoped events live in Tier 3).
  const publicDawn = dawnEvents
    .filter((ev) => ev.visibility === 'public')
    .map(
      (ev) =>
        `- [今晨公开] ${ev.summary}${ev.detail ? `：「${ev.detail}」` : ''}`,
    );

  // Strictly public yesterday events only (zone-scoped events live in Tier 3).
  const prevSnapshot = run.history[run.history.length - 1];
  const publicYesterday = prevSnapshot
    ? prevSnapshot.events
        .filter((ev) => ev.visibility === 'public')
        .slice(-16)
        .map(
          (ev) =>
            `- [昨日公开] ${ev.summary}${ev.detail ? `：「${ev.detail}」` : ''}`,
        )
    : [];

  return [
    `=== 岛屿公开局势（第 ${day}/${run.config.totalDays} 天，全员共享）===`,
    eraLine,
    `天气：${weatherMeta.label}（${weatherMeta.effectDesc}）`,
    ...(run.aphrodisiacNightDay === day
      ? [
          '【异香警报】今夜海雾中弥漫绯红催情孢子，空气躁热暧昧，极易令人突破克制、私会缠绵或越界偷情！',
        ]
      : []),
    `营火状态：${run.campfireLit ? '燃烧中' : '已熄灭（夜里寒冷扣血降心智，除非建有避风木屋）'}`,
    `公共粮仓：鱼干 ${run.granary.fish} | 木材 ${run.granary.wood} | 淡水 ${run.granary.water}`,
    `公认领袖：${leader ? `${leader.name}(${leader.id})` : '暂无'}`,
    ...(structuresLines.length > 0
      ? ['', '已建成营地设施：', ...structuresLines]
      : []),
    ...(artifactsLines.length > 0
      ? ['', '已现世传奇遗物：', ...artifactsLines]
      : []),
    ...(factionsLines.length > 0
      ? ['', '岛上已知结社：', ...factionsLines]
      : []),
    '',
    '众人当日公开去向与公开状态（不含各自私藏与真话）：',
    ...publicRosterLines,
    '',
    '黑曜石碑公开铭文：',
    inscriptionsText,
    ...(recentLegends.length > 0
      ? [
          '',
          '荒岛传说录近闻（众人口耳相传的岛史）：',
          ...recentLegends.map(
            (l) => `- [第${l.day}天 · ${l.title}] ${l.chronicle}`,
          ),
        ]
      : []),
    ...(recentDilemma?.resolvedSummary
      ? [
          '',
          `近期天命异象裁决（${recentDilemma.title}）：${recentDilemma.resolvedSummary}`,
        ]
      : []),
    ...(publicDawn.length > 0 ? ['', '今晨公开见闻：', ...publicDawn] : []),
    ...(publicYesterday.length > 0
      ? [
          '',
          `昨日公开见闻（第 ${prevSnapshot.day} 天）：`,
          ...publicYesterday,
        ]
      : []),
  ].join('\n');
}

// Tier 3: Per-villager private suffix (the ONLY section that varies across villagers on the same day).
function buildTier3VillagerPrivate(ctx: PromptContext): string {
  const { run, villager, dawnEvents } = ctx;
  const world = run.world;
  const currentZoneDef = getWorldZone(world, villager.zone);
  const living = run.villagers.filter((v) => v.alive && !v.exiled);
  const villagerById = new Map(run.villagers.map((v) => [v.id, v]));
  const factionById = new Map((run.factions ?? []).map((f) => [f.id, f]));
  const artifactById = new Map((run.artifacts ?? []).map((a) => [a.id, a]));

  const peersInZone = living
    .filter((v) => v.id !== villager.id && v.zone === villager.zone)
    .map((v) => `${v.name}(${v.id})`);

  const zoneDawn = dawnEvents
    .filter((ev) => ev.visibility === 'zone' && ev.zone === villager.zone)
    .map(
      (ev) =>
        `- [今晨同区] ${ev.summary}${ev.detail ? `：「${ev.detail}」` : ''}`,
    );

  const prevSnapshot = run.history[run.history.length - 1];
  const zoneYesterday: string[] = [];
  if (prevSnapshot) {
    const prevSelf = prevSnapshot.villagers.find((v) => v.id === villager.id);
    const prevZone = prevSelf?.zone ?? villager.zone;
    for (const ev of prevSnapshot.events) {
      if (ev.visibility === 'zone' && ev.zone === prevZone) {
        zoneYesterday.push(
          `- [昨日同区] ${ev.summary}${ev.detail ? `：「${ev.detail}」` : ''}`,
        );
      }
    }
  }

  const romanceMap = villager.romance ?? {};
  const loverSet = new Set(villager.loverIds ?? []);

  const relationLines = living
    .filter((v) => v.id !== villager.id)
    .map((v) => {
      const trust = villager.trust[v.id] ?? 0;
      const romance = romanceMap[v.id] ?? 0;
      const trustTag =
        trust >= 40
          ? '信任'
          : trust >= 15
            ? '友好'
            : trust <= -40
              ? '敌视'
              : trust <= -15
                ? '猜忌'
                : '中立';
      const romanceTag =
        romance >= 50
          ? '炽恋'
          : romance >= 20
            ? '心动'
            : romance <= -35
              ? '怨恨'
              : romance <= -15
                ? '厌恶'
                : '淡漠';
      const badges: string[] = [];
      if (villager.spouseId === v.id) badges.push('配偶');
      else if (loverSet.has(v.id)) badges.push('秘密情人');
      if (villager.factionId && v.factionId === villager.factionId) {
        badges.push('同会');
      }
      const badgeStr = badges.length > 0 ? `[${badges.join('/')}]` : '';
      return `- ${v.name}(${v.id})${badgeStr}: 信任${trust}(${trustTag}) / 心动${romance}(${romanceTag})`;
    });

  const selfBonds: string[] = [];
  if (villager.spouseId) {
    const sp = villagerById.get(villager.spouseId);
    selfBonds.push(
      `配偶：${sp?.name ?? villager.spouseId}（第${villager.marriageDay ?? '?'}天成婚）`,
    );
  }
  const secretLovers = (villager.loverIds ?? [])
    .filter((id) => id !== villager.spouseId)
    .map((id) => villagerById.get(id)?.name ?? id);
  if (secretLovers.length > 0) {
    selfBonds.push(`私密情人：${secretLovers.join('、')}`);
  }
  if (villager.pregnantBy) {
    selfBonds.push(
      `孕育火种：怀有${villager.pregnantBy.partnerName}之子（第${villager.pregnantBy.sinceDay}天起${villager.pregnantBy.secret ? '，目前隐秘未公开' : ''}）`,
    );
  }
  if (villager.factionId) {
    const fac = factionById.get(villager.factionId);
    if (fac) selfBonds.push(`所属结社：「${fac.name}」`);
  }

  const selfConditions =
    villager.conditions && villager.conditions.length > 0
      ? villager.conditions
          .map((c) => `${c.label}${c.detail ? `(${c.detail})` : ''}`)
          .join('、')
      : '健康无碍';

  const selfArtifacts = (villager.artifactIds ?? [])
    .map((id) => artifactById.get(id))
    .filter((a): a is NonNullable<typeof a> => Boolean(a))
    .map((a) => `${a.name}（${a.effectDesc}）`);

  const recentMemories = villager.memories.slice(-12);

  const validOtherIds = living
    .filter((v) => v.id !== villager.id)
    .map((v) => `${v.id}=${v.name}`)
    .join('，');

  const identityHeader = [
    `ID: ${villager.id}`,
    `身份：${villager.roleTitle}`,
    villager.gender ? `性别：${villager.gender}` : null,
    villager.faction ? `出身阵营：${villager.faction}` : null,
  ]
    .filter(Boolean)
    .join('，');

  return [
    '=== 当前扮演角色与私密档案（仅你自己知晓）===',
    `你正在扮演「${villager.name}」（${identityHeader}）。`,
    ...(villager.backstory ? [`登船前史：${villager.backstory}`] : []),
    `性格：${villager.personality}`,
    `隐秘目标：${villager.secretGoal}`,
    `致命弱点：${villager.flaw}`,
    '',
    `生命 ${villager.hp}/100 | 饱食 ${villager.hunger}/100（归零会饿掉血）| 心智 ${villager.sanity}/100 | 心情 ${villager.mood}`,
    `身体与状态：${selfConditions}`,
    ...(selfBonds.length > 0 ? [`亲密与归属：${selfBonds.join(' | ')}`] : []),
    ...(selfArtifacts.length > 0
      ? [`持有遗物：${selfArtifacts.join('；')}`]
      : []),
    `当前位置：${currentZoneDef.name}(${villager.zone}) | 此处同行者：${peersInZone.length > 0 ? peersInZone.join('、') : '仅你一人'}`,
    `私人背包：鱼干 ${villager.inventory.fish} | 木材 ${villager.inventory.wood} | 淡水 ${villager.inventory.water}`,
    ...(zoneDawn.length > 0 ? ['', '今晨同区见闻：', ...zoneDawn] : []),
    ...(zoneYesterday.length > 0
      ? ['', '昨日同区见闻：', ...zoneYesterday.slice(-10)]
      : []),
    '',
    '你对他人的双轴关系（信任 -100~100 / 心动情欲 -100~100）：',
    ...(relationLines.length > 0 ? relationLines : ['- 无其他存活者']),
    `可用 targetVillagerId：${validOtherIds || '无'}`,
    '',
    '你的私人记忆（密语/情事/流言/异象/梦境）：',
    ...(recentMemories.length > 0
      ? recentMemories.map((m) => `- ${m}`)
      : ['- 初醒荒岛，众人面面相觑，前路未卜。']),
    '',
    `请立即以「${villager.name}」(${villager.id}) 的身份，严格按开头的 JSON 规范输出你今天的决策。`,
  ].join('\n');
}

export function buildPromptTiers(ctx: PromptContext): PromptTiers {
  return {
    tier0GlobalStatic: TIER0_GLOBAL_STATIC,
    tier1WorldStatic: buildTier1WorldStatic(ctx.run),
    tier2DayPublic: buildTier2DayPublic(ctx),
    tier3VillagerPrivate: buildTier3VillagerPrivate(ctx),
  };
}

export function buildVillagerPrompt(ctx: PromptContext): string {
  const tiers = buildPromptTiers(ctx);
  return [
    tiers.tier0GlobalStatic,
    tiers.tier1WorldStatic,
    tiers.tier2DayPublic,
    tiers.tier3VillagerPrivate,
  ].join('\n\n');
}

export function buildVillagerDeltaPrompt(ctx: PromptContext): string {
  const { run, day, weather, villager, dawnEvents } = ctx;
  const world = run.world;
  const weatherMeta = WEATHER_META[weather];
  const lastDay = villager.agySessionLastDay ?? day - 1;
  const villagerById = new Map(run.villagers.map((v) => [v.id, v]));
  const factionById = new Map((run.factions ?? []).map((f) => [f.id, f]));
  const artifactById = new Map((run.artifacts ?? []).map((a) => [a.id, a]));
  const sortedVillagers = [...run.villagers].sort((a, b) => a.slot - b.slot);
  const living = sortedVillagers.filter((v) => v.alive && !v.exiled);

  const leader = run.leaderId
    ? living.find((v) => v.id === run.leaderId)
    : undefined;
  const eraText = run.era
    ? `${run.era.numeral}·${run.era.name}`
    : '第Ⅰ纪·失落漂流';

  const newStructures = (run.structures ?? []).filter(
    (s) => s.builtDay >= lastDay,
  );
  const newArtifacts = (run.artifacts ?? []).filter(
    (a) => (a.discoveredDay ?? -1) >= lastDay,
  );
  const newFactions = (run.factions ?? []).filter(
    (f) => f.foundedDay >= lastDay,
  );
  const newInscriptions = run.inscriptions.filter((ins) => ins.day >= lastDay);
  const newLegends = (run.legends ?? []).filter((l) => l.day >= lastDay);
  const recentDilemmas = (run.resolvedDilemmas ?? []).filter(
    (d) => d.day >= lastDay && d.resolvedSummary,
  );

  const publicRosterLines: string[] = [];
  for (const v of sortedVillagers) {
    if (!v.alive || v.exiled) {
      if ((v.deathDay ?? -1) >= lastDay) {
        const status = v.exiled
          ? `已放逐(D${v.deathDay})`
          : `已亡(D${v.deathDay},${v.deathReason ?? '未知'})`;
        publicRosterLines.push(`- ${v.id} ${v.name}:${status}`);
      }
      continue;
    }
    const zName = getWorldZone(world, v.zone).name;
    const flags: string[] = [];
    if (v.spouseId) {
      const sp = villagerById.get(v.spouseId);
      if (sp) flags.push(`配偶:${sp.name}`);
    }
    if (v.pregnantBy && !v.pregnantBy.secret) {
      flags.push('孕育中');
    }
    if (v.conditions?.some((c) => c.type === 'salt_fever')) {
      flags.push('黑盐热');
    }
    if (v.conditions?.some((c) => c.type === 'injured')) {
      flags.push('负伤');
    }
    const flagStr = flags.length > 0 ? ` [${flags.join('/')}]` : '';
    publicRosterLines.push(`- ${v.id} ${v.name}@${zName}(${v.zone})${flagStr}`);
  }

  const prevSnapshot = run.history[run.history.length - 1];
  const yesterdayVisible: string[] = [];
  if (prevSnapshot) {
    const prevSelf = prevSnapshot.villagers.find((v) => v.id === villager.id);
    const prevZone = prevSelf?.zone ?? villager.zone;
    for (const ev of prevSnapshot.events) {
      if (
        ev.visibility === 'public' ||
        (ev.visibility === 'zone' && ev.zone === prevZone)
      ) {
        const tag = ev.visibility === 'public' ? '公开' : '同区';
        yesterdayVisible.push(
          `- [${tag}] ${ev.summary}${ev.detail ? `：「${ev.detail}」` : ''}`,
        );
      }
    }
  }

  const dawnVisible = dawnEvents
    .filter(
      (ev) =>
        ev.visibility === 'public' ||
        (ev.visibility === 'zone' && ev.zone === villager.zone),
    )
    .map((ev) => {
      const tag = ev.visibility === 'public' ? '公开' : '同区';
      return `- [${tag}] ${ev.summary}${ev.detail ? `：「${ev.detail}」` : ''}`;
    });

  const currentZoneDef = getWorldZone(world, villager.zone);
  const peersInZone = living
    .filter((v) => v.id !== villager.id && v.zone === villager.zone)
    .map((v) => `${v.name}(${v.id})`);

  const selfConditions =
    villager.conditions && villager.conditions.length > 0
      ? villager.conditions
          .map((c) => `${c.label}${c.detail ? `(${c.detail})` : ''}`)
          .join('、')
      : '健康';

  const selfBonds: string[] = [];
  if (villager.spouseId) {
    const sp = villagerById.get(villager.spouseId);
    selfBonds.push(`配偶:${sp?.name ?? villager.spouseId}`);
  }
  const secretLovers = (villager.loverIds ?? [])
    .filter((id) => id !== villager.spouseId)
    .map((id) => villagerById.get(id)?.name ?? id);
  if (secretLovers.length > 0) {
    selfBonds.push(`情人:${secretLovers.join('、')}`);
  }
  if (villager.pregnantBy) {
    selfBonds.push(
      `孕育:${villager.pregnantBy.partnerName}之子${villager.pregnantBy.secret ? '(隐秘)' : ''}`,
    );
  }
  if (villager.factionId) {
    const fac = factionById.get(villager.factionId);
    if (fac) selfBonds.push(`结社:「${fac.name}」`);
  }

  const selfArtifacts = (villager.artifactIds ?? [])
    .map((id) => artifactById.get(id))
    .filter((a): a is NonNullable<typeof a> => Boolean(a))
    .map((a) => `${a.name}(${a.effectDesc})`);

  const romanceMap = villager.romance ?? {};
  const loverSet = new Set(villager.loverIds ?? []);
  const relationLines = living
    .filter((v) => v.id !== villager.id)
    .map((v) => {
      const trust = villager.trust[v.id] ?? 0;
      const romance = romanceMap[v.id] ?? 0;
      const badges: string[] = [];
      if (villager.spouseId === v.id) badges.push('配偶');
      else if (loverSet.has(v.id)) badges.push('秘密情人');
      if (villager.factionId && v.factionId === villager.factionId) {
        badges.push('同会');
      }
      const badgeStr = badges.length > 0 ? `[${badges.join('/')}]` : '';
      return `- ${v.name}(${v.id})${badgeStr}: 信任${trust}/心动${romance}`;
    });

  const validOtherIds = living
    .filter((v) => v.id !== villager.id)
    .map((v) => `${v.id}=${v.name}`)
    .join('，');

  const recentMemories = villager.memories.slice(-5);

  const lines: string[] = [
    `=== 第 ${day}/${run.config.totalDays} 天增量态势 ===`,
    `纪元：${eraText} | 天气：${weatherMeta.label}（${weatherMeta.effectDesc}）`,
    ...(run.aphrodisiacNightDay === day
      ? [
          '【异香警报】今夜海雾弥漫绯红催情孢子，极易越界私会缠绵或偷情！',
        ]
      : []),
    `营火：${run.campfireLit ? '燃' : '熄（寒冷扣血降心智）'} | 公仓：鱼${run.granary.fish} 木${run.granary.wood} 水${run.granary.water} | 领袖：${leader ? `${leader.name}(${leader.id})` : '无'}`,
  ];

  if (newStructures.length > 0) {
    lines.push(
      `新增设施：${newStructures.map((s) => `${s.name}@${getWorldZone(world, s.zone).name}(${s.effectDesc})`).join('；')}`,
    );
  }
  if (newArtifacts.length > 0) {
    lines.push(
      `新现遗物：${newArtifacts
        .map((a) => {
          const holder = a.holderId ? villagerById.get(a.holderId)?.name : '未持有';
          return `${a.name}(持有:${holder ?? '未知'},${a.effectDesc})`;
        })
        .join('；')}`,
    );
  }
  if (newFactions.length > 0) {
    lines.push(
      `新立结社：${newFactions
        .map((f) => {
          const members = f.memberIds
            .map((id) => villagerById.get(id)?.name ?? id)
            .join('、');
          return `「${f.name}」(${f.creed}|${members})`;
        })
        .join('；')}`,
    );
  }
  if (newInscriptions.length > 0) {
    lines.push(
      '新增铭文：',
      ...newInscriptions.map(
        (ins) =>
          `- D${ins.day}[${ins.isGodOmen ? '神谕' : ins.authorName}]：${ins.text}`,
      ),
    );
  }
  if (newLegends.length > 0) {
    lines.push(
      '新增传说：',
      ...newLegends.map((l) => `- D${l.day}[${l.title}] ${l.chronicle}`),
    );
  }
  if (recentDilemmas.length > 0) {
    lines.push(
      ...recentDilemmas.map(
        (d) => `近期天命裁决（${d.title}）：${d.resolvedSummary}`,
      ),
    );
  }

  lines.push('全员现状：', ...publicRosterLines);

  if (yesterdayVisible.length > 0) {
    lines.push(
      `昨日见闻(D${prevSnapshot.day})：`,
      ...yesterdayVisible.slice(-12),
    );
  }
  if (dawnVisible.length > 0) {
    lines.push('今晨见闻：', ...dawnVisible);
  }

  lines.push(
    `自身状态：命${villager.hp}/100 饱${villager.hunger}/100 智${villager.sanity}/100 心情:${villager.mood} | 病症:${selfConditions}`,
    ...(selfBonds.length > 0 ? [`亲密归属：${selfBonds.join(' | ')}`] : []),
    ...(selfArtifacts.length > 0 ? [`持有遗物：${selfArtifacts.join('；')}`] : []),
    `背包：鱼${villager.inventory.fish} 木${villager.inventory.wood} 水${villager.inventory.water} | 位置：${currentZoneDef.name}(${villager.zone}) | 同行：${peersInZone.length > 0 ? peersInZone.join('、') : '独处'}`,
    '双轴关系（信任/心动）：',
    ...(relationLines.length > 0 ? relationLines : ['- 无其他存活者']),
    `可用 targetVillagerId：${validOtherIds || '无'}`,
    '近5条私人记忆：',
    ...(recentMemories.length > 0
      ? recentMemories.map((m) => `- ${m}`)
      : ['- 暂无新记忆']),
    `沿用你的角色身份「${villager.name}」(${villager.id})、隐秘设定与开局 JSON 规则，直接输出今天的纯 JSON 决策：`,
  );

  return lines.join('\n');
}

const CHRONICLE_STATIC_PREFIX: string = [
  '你是《荒岛四十天》的废土吟游史官，正在为这场结束（或进行至阶段尾声）的微型 AI 文明暗箱实验撰写定本史诗与众生判词。',
  '【绝对规则】禁止调用任何工具、禁止读写文件、禁止执行命令，只输出纯 JSON 对象，不要 markdown 代码块或任何解释文字。',
  '',
  '=== 输出要求（严格纯 JSON）===',
  '文风要求：苍凉、克制、有盐蚀废土与古老史诗质感，紧扣下方真实发生过的背叛、婚恋与修罗场、筑造遗物、结社信仰、瘟疫、放逐、神谕与结局，绝不编造不存在的人物。',
  '- title：8~20 字史诗卷名（如《黑盐碑下的灰烬王朝》）',
  '- epilogue：130~260 字总评终章，点出文明走向、孤岛爱恨遗产与神明暗箱之手',
  '- epitaphs：数组，必须覆盖下方每一位岛民，每项含 villagerId、villagerName、line（16~40 字精炼判词或墓志铭）',
  '',
  'JSON 示例格式：',
  '{"title":"《黑盐残火与沉默之舟》","epilogue":"……","epitaphs":[{"villagerId":"v1","villagerName":"周砚","line":"……"}]}',
].join('\n');

export function buildChroniclePrompt(
  run: GameRun,
  godStyle: string,
): string {
  const meddlingCount = run.meddlingCount ?? 0;
  const eraText = run.era
    ? `${run.era.numeral} · ${run.era.name}（${run.era.subtitle}）`
    : '第Ⅰ纪 · 失落漂流';
  const villagerById = new Map(run.villagers.map((v) => [v.id, v]));

  const villagerLines = run.villagers.map((v) => {
    const fate = v.exiled
      ? `第${v.deathDay ?? '?'}天被公投放逐`
      : !v.alive
        ? `第${v.deathDay ?? '?'}天死亡(${v.deathReason ?? '未知'})`
        : `存活至终局(生命${v.hp}/心智${v.sanity})`;
    const spouse = v.spouseId ? villagerById.get(v.spouseId)?.name : undefined;
    const bondNote = [
      spouse ? `配偶:${spouse}` : null,
      v.pregnantBy ? `孕育:${v.pregnantBy.partnerName}之火种` : null,
    ]
      .filter(Boolean)
      .join(' ');
    const stats = [
      `谎言${v.stats.liesCount}`,
      `密谈${v.stats.whispersCount}`,
      `偷窃${v.stats.stealsCount}`,
      `刻碑${v.stats.carvingsCount}`,
      `贡献${v.stats.contributionsCount}`,
      `指控${v.stats.accusationsCount}`,
      (v.stats.intimaciesCount ?? 0) > 0 ? `缠绵${v.stats.intimaciesCount}` : null,
      (v.stats.affairsCount ?? 0) > 0 ? `偷情${v.stats.affairsCount}` : null,
      (v.stats.marriagesCount ?? 0) > 0 ? `成婚${v.stats.marriagesCount}` : null,
      (v.stats.buildsCount ?? 0) > 0 ? `筑造${v.stats.buildsCount}` : null,
      (v.stats.explorationsCount ?? 0) > 0 ? `探索${v.stats.explorationsCount}` : null,
      (v.stats.healsCount ?? 0) > 0 ? `救治${v.stats.healsCount}` : null,
      (v.stats.ritualsCount ?? 0) > 0 ? `秘仪${v.stats.ritualsCount}` : null,
    ]
      .filter(Boolean)
      .join(' ');
    return `- ${v.id} ${v.name}（${v.roleTitle}${v.faction ? `·${v.faction}` : ''}）| 结局：${fate}${bondNote ? ` | 情感：${bondNote}` : ''} | 隐秘目标：${v.secretGoal} | 统计：${stats}`;
  });

  const worldLines: string[] = [];
  if (run.world) {
    worldLines.push(
      `孤岛档案：${run.world.worldName}（${run.world.epithet}）| 群系：${run.world.biomeName} · ${run.world.climateTag}`,
    );
    if (run.world.mutators.length > 0) {
      worldLines.push(
        `异变词条：${run.world.mutators.map((m) => `${m.icon}${m.name}`).join('、')}`,
      );
    }
  }

  const structureLines = (run.structures ?? []).map(
    (s) => `- 第${s.builtDay}天 ${s.builderName}建成「${s.name}」（${s.effectDesc}）`,
  );
  const artifactLines = (run.artifacts ?? []).map((a) => {
    const holder = a.holderId ? villagerById.get(a.holderId)?.name : '遗落岛上';
    return `- 「${a.name}」（持有：${holder ?? '未知'}）— ${a.originStory}`;
  });
  const factionLines = (run.factions ?? []).map((f) => {
    const members = f.memberIds
      .map((id) => villagerById.get(id)?.name ?? id)
      .join('、');
    return `- 第${f.foundedDay}天「${f.name}」：${f.creed}（成员：${members}）`;
  });

  const legendLines = (run.legends ?? [])
    .slice(-14)
    .map((l) => `- 第${l.day}天 [${l.title}] ${l.chronicle}`);

  const inscriptionLines = run.inscriptions
    .slice(-10)
    .map(
      (i) =>
        `- 第${i.day}天 [${i.isGodOmen ? '神谕' : i.authorName}]：${i.text}`,
    );

  const rumorLines = run.rumors
    .slice(-8)
    .map((r) => `- 第${r.day}天 ${r.originName}：「${r.text}」`);

  const dilemmaLines = (run.resolvedDilemmas ?? []).map(
    (d) => `- 第${d.day}天 「${d.title}」：${d.resolvedSummary ?? '已裁决'}`,
  );

  const headlineLines = run.history
    .slice(-20)
    .map((h) => `- ${h.headline}`);

  return [
    CHRONICLE_STATIC_PREFIX,
    '',
    '=== 实验卷宗 ===',
    `实验名称：${run.config.title}`,
    ...worldLines,
    `剧本：${run.config.scenario} | 历经天数：第 ${run.currentDay}/${run.config.totalDays} 天 | 最终纪元：${eraText}`,
    `暗箱神意风格：${godStyle}（神明干预/裁决累计 ${meddlingCount} 次）`,
    ...(run.ending
      ? [`文明定性：${run.ending.archetype}（${run.ending.subtitle}）`]
      : []),
    '',
    '=== 岛民命运与秘档 ===',
    ...villagerLines,
    ...(structureLines.length > 0
      ? ['', '=== 营地筑造史 ===', ...structureLines]
      : []),
    ...(artifactLines.length > 0
      ? ['', '=== 出土传奇遗物 ===', ...artifactLines]
      : []),
    ...(factionLines.length > 0
      ? ['', '=== 秘密结社档案 ===', ...factionLines]
      : []),
    '',
    '=== 荒岛传说录 ===',
    ...(legendLines.length > 0 ? legendLines : ['（无）']),
    '',
    '=== 黑曜石碑铭文 ===',
    ...(inscriptionLines.length > 0 ? inscriptionLines : ['（无）']),
    ...(rumorLines.length > 0 ? ['', '=== 岛上流言 ===', ...rumorLines] : []),
    ...(dilemmaLines.length > 0
      ? ['', '=== 天命抉择记录 ===', ...dilemmaLines]
      : []),
    '',
    '=== 逐日提要 ===',
    ...(headlineLines.length > 0 ? headlineLines : ['（无）']),
    '',
    '请立即严格按开头的 JSON 规范输出定本史诗与众生判词。',
  ].join('\n');
}
