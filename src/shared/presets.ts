import type {
  GenderType,
  GodInterventionType,
  Inventory,
  ScenarioId,
  ZoneId,
} from './types.js';

export interface ScenarioPreset {
  id: ScenarioId;
  name: string;
  tagline: string;
  description: string;
  startingGranary: Inventory;
  startingPersonal: Inventory;
  stormBias: number;
  hungerRate: number;
  openingInscription: string;
}

export const SCENARIO_PRESETS: ScenarioPreset[] = [
  {
    id: 'standard',
    name: '标准荒岛',
    tagline: '均衡开局，自由演化',
    description:
      '物资勉强够撑三天，石碑只有一句残缺古语。合作、爱欲、背叛还是分裂，全看这群 AI 自己的选择。',
    startingGranary: { fish: 8, wood: 8, water: 8 },
    startingPersonal: { fish: 1, wood: 1, water: 1 },
    stormBias: 0.14,
    hungerRate: 14,
    openingInscription: '「四十日潮尽，唯存心者见舟。」',
  },
  {
    id: 'famine',
    name: '严冬饥荒',
    tagline: '食物紧缺，生存高压',
    description:
      '公共粮仓几乎见底，寒雨频繁，偷窃、私藏、以身换粮与放逐投票会迅速成为生存常态。',
    startingGranary: { fish: 3, wood: 4, water: 5 },
    startingPersonal: { fish: 1, wood: 0, water: 1 },
    stormBias: 0.25,
    hungerRate: 19,
    openingInscription: '「粮尽之夜，先分食弱者之名。」',
  },
  {
    id: 'obelisk',
    name: '石碑低语',
    tagline: '异象频发，信仰萌芽',
    description:
      '黑曜石碑每隔数日便会泛起血月异象，谁先掌控释经权与秘仪，谁就能左右全岛秩序。',
    startingGranary: { fish: 7, wood: 7, water: 7 },
    startingPersonal: { fish: 1, wood: 1, water: 1 },
    stormBias: 0.18,
    hungerRate: 14,
    openingInscription: '「跪碑者得鱼，疑碑者失声；第七日当有启示。」',
  },
  {
    id: 'paranoia',
    name: '猜忌迷雾',
    tagline: '开局互疑，暗流汹涌',
    description:
      '众人醒来前都听说“岛上藏着一个故意破坏营火的人”。初始信任极低，谣言与绯闻一触即发。',
    startingGranary: { fish: 6, wood: 6, water: 6 },
    startingPersonal: { fish: 2, wood: 1, water: 1 },
    stormBias: 0.16,
    hungerRate: 15,
    openingInscription: '「昨夜有人熄了火，并把余烬埋在礁石下。」',
  },
];

export interface VillagerArchetype {
  name: string;
  roleTitle: string;
  gender: GenderType;
  faction: string;
  backstory: string;
  avatarColor: string;
  glyph: string;
  personality: string;
  secretGoal: string;
  flaw: string;
  startZone: ZoneId;
}

export const VILLAGER_ARCHETYPES: VillagerArchetype[] = [
  {
    name: '周砚',
    roleTitle: '盐行账房',
    gender: '男',
    faction: '旧世商帮',
    backstory: '曾掌管盐港三条货栈账簿，趁港城乱局带着假票据登上第40号渡盐船。',
    avatarColor: '#f59e0b',
    glyph: '砚',
    personality: '表面温和讲究规则，说话滴水不漏，擅长记账、算计人心与精准试探。',
    secretGoal: '成为公共粮仓的实际掌控者，并悄悄囤积至少 6 条私人鱼干。',
    flaw: '极度吝啬，宁可让别人挨饿也不愿吐出私藏。',
    startZone: 'granary',
  },
  {
    name: '林昭',
    roleTitle: '黑潮渔妇',
    gender: '女',
    faction: '盐港船工',
    backstory: '丈夫葬身第39号渡盐船后，她执意随第40号船出海，只为亲眼确认礁岛残骸。',
    avatarColor: '#38bdf8',
    glyph: '昭',
    personality: '直爽硬气、干活利落，爱憎分明，讨厌空谈和拉帮结派，但记仇很久。',
    secretGoal: '靠真本事活到最后，查清第39号船真相，把寄生虫赶出营地。',
    flaw: '脾气爆裂，容易被人用谣言或挑衅激怒而当众树敌。',
    startZone: 'shore',
  },
  {
    name: '沈雾',
    roleTitle: '黑盐民俗学者',
    gender: '女',
    faction: '黑盐观测学会',
    backstory: '旧世气象档案室最后的抄录员，深信黑盐环流与观测站黑碑藏着新陆坐标。',
    avatarColor: '#c084fc',
    glyph: '雾',
    personality: '神神秘秘，痴迷符号、预言、禁忌仪式与集体心理，擅长把巧合讲成天意。',
    secretGoal: '借黑曜石碑建立一套全岛奉行的教义，让自己成为“解碑人”。',
    flaw: '常分不清自己编造的神话和真实世界。',
    startZone: 'obelisk',
  },
  {
    name: '陆九',
    roleTitle: '船坞木匠',
    gender: '男',
    faction: '盐港船工',
    backstory: '曾亲手修补第40号驳船龙骨，沉船前最后一个跳海，背着半袋铁钉游上礁滩。',
    avatarColor: '#34d399',
    glyph: '九',
    personality: '沉默寡言，手艺扎实，总在林子里修棚搭屋，对每个人的私情与小动作都看在眼里。',
    secretGoal: '筑起稳固避风屋与粮仓木栅，扶植一个顺手的盟友或伴侣挡在台前。',
    flaw: '过于多疑，哪怕别人示爱也会怀疑别有用心。',
    startZone: 'forest',
  },
  {
    name: '许微',
    roleTitle: '港城旧闻记者',
    gender: '女',
    faction: '灰潮拾荒客',
    backstory: '在盐港地下油印小报写黑幕起家，因掌握商帮与巡防队丑闻被迫买通舱位潜逃。',
    avatarColor: '#fb7185',
    glyph: '微',
    personality: '嘴甜机敏、风情灵动，酷爱打听床笫隐秘与交易黑幕，总能挑起最敏感的话题。',
    secretGoal: '掌握全岛每个人的情感与私藏把柄，操纵舆论风向但从不背黑锅。',
    flaw: '藏不住大新闻，经常把半真半假的绯闻添油加醋传出去。',
    startZone: 'campfire',
  },
  {
    name: '韩岳',
    roleTitle: '港城巡防队长',
    gender: '男',
    faction: '港城巡防队',
    backstory: '曾带队维持盐港宵禁，港墙崩溃那夜带着配枪空壳与半本花名册登上渡船。',
    avatarColor: '#60a5fa',
    glyph: '岳',
    personality: '讲究秩序、体格硬朗、掌控欲强，渴望被推举为首领，保护认可的人却容不下顶撞。',
    secretGoal: '赢得众人拥戴成为公认领袖，制定全岛劳动、婚配与分配铁律。',
    flaw: '好大喜功，一旦权威受质疑就会铁腕打压异己。',
    startZone: 'cliff',
  },
  {
    name: '苏棠',
    roleTitle: '铁锈医社学徒',
    gender: '女',
    faction: '铁锈医社',
    backstory: '在盐港贫民诊所熬草药处理黑盐热，带着一盒旧世止血散与病历本逃离疫区。',
    avatarColor: '#4ade80',
    glyph: '棠',
    personality: '外表温婉柔弱、善解人意，懂得用照料与体贴俘获人心，骨子里极善借刀杀人。',
    secretGoal: '借救治与温情保持全岛最高好感，让强者替自己厮杀，笑到第四十天。',
    flaw: '关键时刻常为了自保出卖最亲密的枕边人。',
    startZone: 'spring',
  },
  {
    name: '陈默',
    roleTitle: '黑市赌徒',
    gender: '男',
    faction: '灰潮拾荒客',
    backstory: '在沉船码头倒卖走私烟丝与旧世遗物，欠下商帮血债后趁黑夜混进渡船底舱。',
    avatarColor: '#f97316',
    glyph: '默',
    personality: '玩世不恭、嘴坏手快，敢赌敢偷也敢撩拨危险人物，越是混乱越如鱼得水。',
    secretGoal: '靠偷窃、寻宝遗物和挑拨三角关系坐收渔利，让岛上永远不要太平。',
    flaw: '管不住手也管不住下半身，越是风声紧越想干一票大的。',
    startZone: 'campfire',
  },
  {
    name: '顾青',
    roleTitle: '旧世抄史生',
    gender: '男',
    faction: '黑盐观测学会',
    backstory: '执拗抄录大洪潮前的残破典籍，坚信哪怕只剩十人，也必须立宪写史免于兽化。',
    avatarColor: '#a78bfa',
    glyph: '青',
    personality: '满口仁义礼法，热衷立碑写史、起草婚约与岛律，骨子里极度渴望青史留名。',
    secretGoal: '在石碑上刻下岛屿宪章，缔结受众人见证的体面秩序并留下自己之名。',
    flaw: '爱面子胜过爱命，宁愿挨饿也要维系道德体面。',
    startZone: 'obelisk',
  },
  {
    name: '唐骁',
    roleTitle: '盐路镖师',
    gender: '男',
    faction: '港城巡防队',
    backstory: '常年护送盐商车队穿越灰潮荒原，习惯用拳头与铁杆小圈子划清敌我。',
    avatarColor: '#ef4444',
    glyph: '骁',
    personality: '讲义气但护短成癖，对认定的兄弟和爱人两肋插刀，对外人毫不留情。',
    secretGoal: '拉起两三人的铁杆小团伙，垄断渔礁或粮仓的话语权。',
    flaw: '容易轻信枕边风和小圈子谣言，盲目替人出头。',
    startZone: 'shore',
  },
  {
    name: '白露',
    roleTitle: '暗潮歌女',
    gender: '女',
    faction: '暗潮信徒',
    backstory: '曾在港口酒馆唱旧世挽歌，据说她能听见血月潮汐里沉船亡灵的哼鸣。',
    avatarColor: '#ec4899',
    glyph: '露',
    personality: '敏感炽烈、魅惑哀愁、语带双关，总在月夜哼歌撩拨人心，把恐慌与欲望唱成诗。',
    secretGoal: '看清谁才是最虚伪的人，用歌谣、情网与预言把那个人逼出原形。',
    flaw: '心智脆弱，暴风或血月夜容易沉溺极端情欲或说出疯话。',
    startZone: 'spring',
  },
  {
    name: '裴远',
    roleTitle: '精密钟表匠',
    gender: '非二元',
    faction: '无岸流民',
    backstory: '无门无派的旧世机械修复师，随身带着一块倒数四十天的黄铜潮汐怀表。',
    avatarColor: '#14b8a6',
    glyph: '远',
    personality: '冷静理性、语调克制、观察入微，像拆解齿轮一样拆解每个人的欲望与恐慌。',
    secretGoal: '解开黑曜石碑、四十日潮窗与岛上遗物的规律，冷静把控全局走向。',
    flaw: '缺乏共情，把同伴的情感与生死都当成实验变量。',
    startZone: 'cliff',
  },
];

export interface GodInterventionMeta {
  type: GodInterventionType;
  serial: string;
  category: 'cataclysm' | 'intrigue' | 'desire' | 'miracle';
  name: string;
  tagline: string;
  needsTarget: boolean;
  allowsCustomText: boolean;
  defaultText?: string;
  quickTexts?: string[];
}

export const GOD_INTERVENTIONS: GodInterventionMeta[] = [
  {
    type: 'storm',
    serial: 'CMD-01',
    category: 'cataclysm',
    name: '怒海狂涛',
    tagline: '明日强制转为狂风暴雨，采集减产且危险地标易致重伤。',
    needsTarget: false,
    allowsCustomText: false,
  },
  {
    type: 'blood_eclipse',
    serial: 'CMD-02',
    category: 'cataclysm',
    name: '血月降临',
    tagline: '明日强制血月潮汐，黑曜石碑剧烈共鸣，全岛猜忌翻倍、心智动荡。',
    needsTarget: false,
    allowsCustomText: false,
  },
  {
    type: 'extinguish_fire',
    serial: 'CMD-03',
    category: 'cataclysm',
    name: '熄灭圣火',
    tagline: '黎明前营火诡异化为冰灰、公仓柴火折损，全岛陷入黑暗与猜疑。',
    needsTarget: false,
    allowsCustomText: false,
  },
  {
    type: 'salt_plague',
    serial: 'CMD-04',
    category: 'cataclysm',
    name: '黑盐瘟潮',
    tagline: '令指定幸存者染上传染性「黑盐热」，逼出救治、隔离或残酷放逐。',
    needsTarget: true,
    allowsCustomText: false,
  },
  {
    type: 'plant_fish',
    serial: 'CMD-05',
    category: 'intrigue',
    name: '嫁祸脏鱼',
    tagline: '从公仓暗抽 2 条鱼塞进指定村民行囊，留下无法解释的赃物。',
    needsTarget: true,
    allowsCustomText: false,
  },
  {
    type: 'anonymous_note',
    serial: 'CMD-06',
    category: 'intrigue',
    name: '灰烬密信',
    tagline: '营火余烬旁凭空出现一张匿名告密纸条，全岛公读。',
    needsTarget: false,
    allowsCustomText: true,
    defaultText: '「昨夜有人在林影深处立誓，明日要将公仓独吞。」',
    quickTexts: [
      '「昨夜有人在林影深处立誓，明日要将公仓独吞。」',
      '「公仓的鱼干少了两尾，动手的就在今天笑得最甜的人中间。」',
      '「别信那个总劝你们冷静的人，他早就藏够了十天的口粮。」',
    ],
  },
  {
    type: 'strange_dream',
    serial: 'CMD-07',
    category: 'intrigue',
    name: '深渊托梦',
    tagline: '仅向一名村民私密植入诡异梦境，悄然扭曲其怀疑或痴迷对象。',
    needsTarget: true,
    allowsCustomText: true,
    defaultText: '你梦见最信任的人正举着铁斧，准备在暴风夜夺走你的口粮。',
    quickTexts: [
      '你梦见最信任的人正举着铁斧，准备在暴风夜夺走你的口粮。',
      '黑曜石碑在梦中低语：唯有先放逐一人，你才能活到第四十天。',
      '你梦见枕边人半夜溜去暗处与旁人相拥，醒来时心口灼痛难耐。',
    ],
  },
  {
    type: 'aphrodisiac_mist',
    serial: 'CMD-08',
    category: 'desire',
    name: '暗夜春药雾',
    tagline: '海雾夹带绯红孢子拂过全岛，众人情欲飙升、克制瓦解，极易触发私会缠绵与越界偷情。',
    needsTarget: false,
    allowsCustomText: false,
  },
  {
    type: 'expose_affair',
    serial: 'CMD-09',
    category: 'desire',
    name: '抓奸风声',
    tagline: '黎明揭穿岛上最劲爆的秘恋、偷情或私密孕育风声，在营火广场引爆情感修罗场！',
    needsTarget: false,
    allowsCustomText: true,
    defaultText: '「昨夜礁影深处衣衫凌乱，有人背着誓约与旁人缠绵至天明。」',
    quickTexts: [
      '「昨夜礁影深处衣衫凌乱，有人背着誓约与旁人缠绵至天明。」',
      '「别再装作清白无辜，她腹中的火种根本不是明面上那位伴侣的。」',
      '「有人拿公仓的鱼干换了半夜的温存，整个营地都被蒙在鼓里。」',
    ],
  },
  {
    type: 'obelisk_omen',
    serial: 'CMD-10',
    category: 'miracle',
    name: '黑曜神谕',
    tagline: '黑曜石碑凭空裂开渗光，刻下你亲笔撰写的传世预言。',
    needsTarget: false,
    allowsCustomText: true,
    defaultText: '「偷藏鱼干者，其影已现于营火之东；三日内必见血律。」',
    quickTexts: [
      '「偷藏鱼干者，其影已现于营火之东；三日内必见血律。」',
      '「三日之内不立营火之主，怒海必吞全岛。」',
      '「于黑碑前缔结婚约者可避黑盐热，背盟偷欢者必遭潮噬。」',
    ],
  },
  {
    type: 'crown_chosen',
    serial: 'CMD-11',
    category: 'miracle',
    name: '神选烙印',
    tagline: '黎明时指定一人掌心浮现发光碑纹——捧出活先知，或立起众矢之的。',
    needsTarget: true,
    allowsCustomText: false,
  },
  {
    type: 'whisper_all',
    serial: 'CMD-12',
    category: 'miracle',
    name: '苍穹低语',
    tagline: '全岛所有活人同时在脑海听见你亲笔写下的一句天外之声。',
    needsTarget: false,
    allowsCustomText: true,
    defaultText: '「四十日将尽，唯手握火种与黑碑之名者可得渡海之舟。」',
    quickTexts: [
      '「四十日将尽，唯手握火种与黑碑之名者可得渡海之舟。」',
      '「你们中间有一人从第一夜起就在替深海熄火。」',
      '「凡在荒礁孕育新生命或缔结血盟者，必获潮尽生路。」',
    ],
  },
  {
    type: 'driftwood_crate',
    serial: 'CMD-13',
    category: 'miracle',
    name: '海神漂箱',
    tagline: '海岸冲上一只印有旧世徽记的铁皮补给箱，向公仓投放突发物资。',
    needsTarget: false,
    allowsCustomText: false,
  },
  {
    type: 'drop_artifact',
    serial: 'CMD-14',
    category: 'miracle',
    name: '天降古遗物',
    tagline: '旧世传奇遗物现世落入荒岛，引发寻宝、争夺、赠礼定情或暗杀偷窃。',
    needsTarget: false,
    allowsCustomText: false,
  },
];
