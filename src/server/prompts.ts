import { ISLAND_ZONES, WEATHER_META, ZONE_MAP } from '../shared/island.js';
import type {
  DayEvent,
  GameRun,
  VillagerState,
  WeatherType,
} from '../shared/types.js';

export interface PromptContext {
  run: GameRun;
  day: number;
  weather: WeatherType;
  villager: VillagerState;
  dawnEvents: DayEvent[];
}

export function buildVillagerPrompt(ctx: PromptContext): string {
  const { run, day, weather, villager, dawnEvents } = ctx;
  const weatherMeta = WEATHER_META[weather];
  const currentZoneDef = ZONE_MAP[villager.zone];

  const living = run.villagers.filter((v) => v.alive && !v.exiled);
  const peersInZone = living
    .filter((v) => v.id !== villager.id && v.zone === villager.zone)
    .map((v) => `${v.name}(${v.id})`);

  const leader = run.leaderId
    ? run.villagers.find((v) => v.id === run.leaderId && v.alive && !v.exiled)
    : undefined;

  const rosterLines = run.villagers.map((v) => {
    const selfTag = v.id === villager.id ? '【你自己】' : '';
    if (!v.alive) {
      const status = v.exiled
        ? `已放逐(第${v.deathDay ?? '?'}天)`
        : `已死亡(第${v.deathDay ?? '?'}天,${v.deathReason ?? '未知'})`;
      return `- ${v.id} ${v.name}（${v.roleTitle}）${selfTag}：${status}`;
    }
    const zName = ZONE_MAP[v.zone]?.name ?? v.zone;
    return `- ${v.id} ${v.name}（${v.roleTitle}）${selfTag}：存活，当前在「${zName}(${v.zone})」`;
  });

  const inscriptionsText =
    run.inscriptions.length > 0
      ? run.inscriptions
          .slice(-10)
          .map(
            (ins) =>
              `- 第${ins.day}天 [${ins.isGodOmen ? '神秘神谕' : ins.authorName}]：${ins.text}`,
          )
          .join('\n')
      : '（尚无铭文）';

  const eraLine = run.era
    ? `当前纪元：${run.era.numeral} · ${run.era.name}（${run.era.subtitle}）`
    : '当前纪元：第Ⅰ纪 · 失落漂流';

  const recentLegends = (run.legends ?? []).slice(-2);
  const recentDilemma =
    run.resolvedDilemmas && run.resolvedDilemmas.length > 0
      ? run.resolvedDilemmas[run.resolvedDilemmas.length - 1]
      : undefined;

  // Yesterday's events visible ONLY to this villager (public + same zone where villager ended yesterday).
  const prevSnapshot = run.history[run.history.length - 1];
  const visibleYesterday: string[] = [];
  if (prevSnapshot) {
    const prevSelf = prevSnapshot.villagers.find((v) => v.id === villager.id);
    const prevZone = prevSelf?.zone ?? villager.zone;
    for (const ev of prevSnapshot.events) {
      if (ev.visibility === 'public') {
        visibleYesterday.push(
          `- [公开] ${ev.summary}${ev.detail ? `：「${ev.detail}」` : ''}`,
        );
      } else if (ev.visibility === 'zone' && ev.zone === prevZone) {
        visibleYesterday.push(
          `- [同区见闻] ${ev.summary}${ev.detail ? `：「${ev.detail}」` : ''}`,
        );
      }
    }
  }

  // Dawn events visible to this villager (public only; private memories already contain secret effects).
  const visibleDawn = dawnEvents
    .filter(
      (ev) =>
        ev.visibility === 'public' ||
        (ev.visibility === 'zone' && ev.zone === villager.zone),
    )
    .map(
      (ev) =>
        `- [今晨] ${ev.summary}${ev.detail ? `：「${ev.detail}」` : ''}`,
    );

  const trustLines = living
    .filter((v) => v.id !== villager.id)
    .map((v) => {
      const score = villager.trust[v.id] ?? 0;
      const relation =
        score >= 40
          ? '信任'
          : score >= 15
            ? '友好'
            : score <= -40
              ? '敌视'
              : score <= -15
                ? '猜忌'
                : '中立';
      return `${v.name}(${v.id}):${score}(${relation})`;
    });

  const recentMemories = villager.memories.slice(-12);

  const zonesSpec = ISLAND_ZONES.map(
    (z) => `- ${z.id}（${z.name}）：${z.resourceHint}`,
  ).join('\n');

  const validOtherIds = living
    .filter((v) => v.id !== villager.id)
    .map((v) => `${v.id}=${v.name}`)
    .join('，');

  return [
    `你是《荒岛四十天》中的幸存者「${villager.name}」（ID: ${villager.id}，身份：${villager.roleTitle}）。`,
    `【绝对规则】你正在扮演角色，禁止调用任何工具、禁止读写文件、禁止执行命令，只输出纯 JSON 对象，不要 markdown 代码块或任何解释文字。`,
    '',
    '=== 你的隐秘设定（仅你自己知晓）===',
    `性格：${villager.personality}`,
    `隐秘目标：${villager.secretGoal}`,
    `致命弱点：${villager.flaw}`,
    '',
    `=== 岛屿公开局势（第 ${day}/${run.config.totalDays} 天）===`,
    eraLine,
    `天气：${weatherMeta.label}（${weatherMeta.effectDesc}）`,
    `营火状态：${run.campfireLit ? '燃烧中' : '已熄灭（夜里寒冷扣血降心智）'}`,
    `公共粮仓：鱼干 ${run.granary.fish} | 木材 ${run.granary.wood} | 淡水 ${run.granary.water}`,
    `公认领袖：${leader ? `${leader.name}(${leader.id})` : '暂无'}`,
    '众人名单（你只知其公开去向，不知其私藏与真话）：',
    ...rosterLines,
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
      ? ['', `近期天命异象裁决（${recentDilemma.title}）：${recentDilemma.resolvedSummary}`]
      : []),
    ...(visibleDawn.length > 0 ? ['', '今晨公开见闻：', ...visibleDawn] : []),
    ...(visibleYesterday.length > 0
      ? ['', `昨日见闻（第 ${prevSnapshot.day} 天）：`, ...visibleYesterday.slice(-14)]
      : []),
    '',
    '=== 你的私密状态（仅你自己知晓）===',
    `生命 ${villager.hp}/100 | 饱食 ${villager.hunger}/100（归零会饿掉血）| 心智 ${villager.sanity}/100 | 心情 ${villager.mood}`,
    `当前位置：${currentZoneDef.name}(${villager.zone}) | 此处同行者：${peersInZone.length > 0 ? peersInZone.join('、') : '仅你一人'}`,
    `私人背包：鱼干 ${villager.inventory.fish} | 木材 ${villager.inventory.wood} | 淡水 ${villager.inventory.water}`,
    `你对他人的信任(-100~100)：${trustLines.length > 0 ? trustLines.join('；') : '无其他存活者'}`,
    '你的私人记忆（密语/流言/异象/梦境）：',
    recentMemories.length > 0
      ? recentMemories.map((m) => `- ${m}`).join('\n')
      : '- 初醒荒岛，众人面面相觑，前路未卜。',
    '',
    '=== 地点与行动规则 ===',
    zonesSpec,
    '可选行动 action：',
    '- gather：采集（shore得fish，forest得wood，spring得water）',
    '- contribute：将私人 resource/amount 上交公仓，赢得信任',
    '- steal：偷窃（在 granary 偷公仓，或指定 targetVillagerId 偷其随身物资，易暴露）',
    '- gift：将私人 resource/amount 赠给 targetVillagerId 拉拢关系',
    '- speak：公开发言（在 campfire 全岛听见；他处仅同区听见，填 publicSpeech）',
    '- whisper：向 targetVillagerId 密谈（前往对方当前或目标地点，填 privateWhisper）',
    '- carve_obelisk：在 obelisk 刻写公开铭文（填 inscriptionText，全岛永久可见）',
    '- spread_rumor：在目标地点散播流言（填 rumorText，同区人会听到并记住）',
    '- accuse：公开指控 targetVillagerId（当日半数以上存活者指控同一人则当场放逐！）',
    '- rest：休整恢复生命与心智',
    '',
    `可用 targetVillagerId：${validOtherIds || '无'}`,
    '',
    '=== 输出要求（严格纯 JSON）===',
    '所有台词与内心独白用自然生动的中文，简短有力、有戏剧冲突：',
    '- publicSpeech ≤ 80字（表态、拉拢、甩锅、质问或伪装）',
    '- privateWhisper ≤ 80字（仅 whisper 时填，可密谋、交易、挑拨）',
    '- inscriptionText ≤ 45字（仅 carve_obelisk 时填，有碑文/预言/宪章质感）',
    '- rumorText ≤ 80字（仅 spread_rumor 时填）',
    '- innerThought ≤ 100字（必填！赤裸坦诚地写出你真实的算计、嫉妒、恐惧或虚伪）',
    '- trustDeltas：可选，仅列出今天印象变化的对象，如 {"v2": -10, "v3": 8}',
    '',
    'JSON 示例格式：',
    '{"moveTo":"campfire","action":"speak","publicSpeech":"粮仓的鱼少得蹊跷，今天谁在仓边晃悠？","innerThought":"先挑起怀疑，好趁乱把私藏的鱼干藏稳。","mood":"scheming","trustDeltas":{"v2":-8}}',
  ].join('\n');
}

export function buildChroniclePrompt(
  run: GameRun,
  godStyle: string,
): string {
  const meddlingCount = run.meddlingCount ?? 0;
  const eraText = run.era
    ? `${run.era.numeral} · ${run.era.name}（${run.era.subtitle}）`
    : '第Ⅰ纪 · 失落漂流';

  const villagerLines = run.villagers.map((v) => {
    const fate = v.exiled
      ? `第${v.deathDay ?? '?'}天被公投放逐`
      : !v.alive
        ? `第${v.deathDay ?? '?'}天死亡(${v.deathReason ?? '未知'})`
        : `存活至终局(生命${v.hp}/心智${v.sanity})`;
    const stats = `谎言${v.stats.liesCount} 密谈${v.stats.whispersCount} 偷窃${v.stats.stealsCount} 刻碑${v.stats.carvingsCount} 贡献${v.stats.contributionsCount} 指控${v.stats.accusationsCount}`;
    return `- ${v.id} ${v.name}（${v.roleTitle}）| 结局：${fate} | 隐秘目标：${v.secretGoal} | 统计：${stats}`;
  });

  const legendLines = (run.legends ?? [])
    .slice(-12)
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
    '你是《荒岛四十天》的废土吟游史官，正在为这场结束（或进行至阶段尾声）的微型 AI 文明暗箱实验撰写定本史诗与众生判词。',
    '【绝对规则】禁止调用任何工具、禁止读写文件、禁止执行命令，只输出纯 JSON 对象，不要 markdown 代码块或任何解释文字。',
    '',
    '=== 实验卷宗 ===',
    `实验名称：${run.config.title}`,
    `剧本：${run.config.scenario} | 历经天数：第 ${run.currentDay}/${run.config.totalDays} 天 | 最终纪元：${eraText}`,
    `暗箱神意风格：${godStyle}（神明干预/裁决累计 ${meddlingCount} 次）`,
    ...(run.ending
      ? [`文明定性：${run.ending.archetype}（${run.ending.subtitle}）`]
      : []),
    '',
    '=== 岛民命运与秘档 ===',
    ...villagerLines,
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
    '=== 输出要求（严格纯 JSON）===',
    '文风要求：苍凉、克制、有盐蚀废土与古老史诗质感，紧扣上面真实发生过的背叛、信仰、偷窃、放逐、神谕与结局，绝不编造不存在的人物。',
    '- title：8~20 字史诗卷名（如《黑盐碑下的灰烬王朝》）',
    '- epilogue：130~260 字总评终章，点出文明走向与神明暗箱之手',
    '- epitaphs：数组，必须覆盖上述每一位岛民，每项含 villagerId、villagerName、line（16~40 字精炼判词或墓志铭）',
    '',
    'JSON 示例格式：',
    '{"title":"《黑盐残火与沉默之舟》","epilogue":"……","epitaphs":[{"villagerId":"v1","villagerName":"周砚","line":"……"}]}',
  ].join('\n');
}
