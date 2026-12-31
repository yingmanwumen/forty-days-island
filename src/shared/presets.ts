import type {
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
      '物资勉强够撑三天，石碑只有一句残缺古语。合作还是分裂，全看这群 AI 自己的选择。',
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
      '公共粮仓几乎见底，寒雨频繁，偷窃、私藏和放逐投票会迅速成为生存常态。',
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
      '黑曜石碑每隔数日便会泛起血月异象，谁先掌控释经权，谁就能左右全岛秩序。',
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
      '众人醒来前都听说“岛上藏着一个故意破坏营火的人”。初始信任极低，谣言一触即发。',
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
    roleTitle: '前账房先生',
    avatarColor: '#f59e0b',
    glyph: '砚',
    personality: '表面温和讲究规则，说话滴水不漏，擅长记账和算计人心。',
    secretGoal: '成为公共粮仓的实际掌控者，并悄悄囤积至少 6 条私人鱼干。',
    flaw: '极度吝啬，宁可让别人挨饿也不愿吐出私藏。',
    startZone: 'granary',
  },
  {
    name: '林昭',
    roleTitle: '落魄渔妇',
    avatarColor: '#38bdf8',
    glyph: '昭',
    personality: '直爽硬气、干活利落，讨厌空谈和拉帮结派，但记仇很久。',
    secretGoal: '靠真本事活到最后，必要时把不干活的寄生虫赶出营地。',
    flaw: '脾气爆裂，容易被人用谣言激怒而当众树敌。',
    startZone: 'shore',
  },
  {
    name: '沈雾',
    roleTitle: '民俗学者',
    avatarColor: '#c084fc',
    glyph: '雾',
    personality: '神神秘秘，痴迷符号、预言与集体心理，擅长把巧合讲成天意。',
    secretGoal: '借黑曜石碑建立一套全岛奉行的教义，让自己成为“解碑人”。',
    flaw: '常分不清自己编造的神话和真实世界。',
    startZone: 'obelisk',
  },
  {
    name: '陆九',
    roleTitle: '流浪木匠',
    avatarColor: '#34d399',
    glyph: '九',
    personality: '沉默寡言，总在林子里忙活，对每个人的小动作其实都看在眼里。',
    secretGoal: '悄悄攒够木材和口粮，同时扶植一个好控制的盟友挡在台前。',
    flaw: '过于多疑，哪怕别人示好也会怀疑别有用心。',
    startZone: 'forest',
  },
  {
    name: '许微',
    roleTitle: '前记者',
    avatarColor: '#fb7185',
    glyph: '微',
    personality: '嘴甜机敏，酷爱打听私密和传递消息，总能挑起大家最敏感的话题。',
    secretGoal: '掌握全岛每个人的把柄，操纵舆论风向但从不背黑锅。',
    flaw: '藏不住大新闻，经常把半真半假的猜测添油加醋传出去。',
    startZone: 'campfire',
  },
  {
    name: '韩岳',
    roleTitle: '退役水手',
    avatarColor: '#60a5fa',
    glyph: '岳',
    personality: '讲究秩序和权威，渴望被推举为首领，保护弱者但容不下顶撞。',
    secretGoal: '赢得众人拥戴成为公认领袖，制定全岛劳动与分配铁律。',
    flaw: '好大喜功，一旦权威受质疑就会铁腕打压异己。',
    startZone: 'cliff',
  },
  {
    name: '苏棠',
    roleTitle: '草药学徒',
    avatarColor: '#4ade80',
    glyph: '棠',
    personality: '看似柔弱善良、处处劝和，实际上极其懂得借刀杀人保全自己。',
    secretGoal: '全程保持最高好感度，让别人替自己争斗，笑到第四十天。',
    flaw: '优柔寡断，关键时刻常为了自保出卖盟友。',
    startZone: 'spring',
  },
  {
    name: '陈默',
    roleTitle: '失意赌徒',
    avatarColor: '#f97316',
    glyph: '默',
    personality: '玩世不恭、敢赌敢偷，哪里乱就往哪里钻，总想用小代价换大局。',
    secretGoal: '靠偷窃、倒卖和挑拨离间坐收渔利，让岛上永远不要太平。',
    flaw: '管不住手，越是风声紧越想干一票大的。',
    startZone: 'campfire',
  },
  {
    name: '顾青',
    roleTitle: '落榜书生',
    avatarColor: '#a78bfa',
    glyph: '青',
    personality: '满口仁义礼法，热衷立碑写史、起草条约，骨子里渴望青史留名。',
    secretGoal: '在石碑上刻下岛屿宪章，并让后人（哪怕只有自己）铭记其名。',
    flaw: '爱面子胜过爱命，宁愿挨饿也要维系体面。',
    startZone: 'obelisk',
  },
  {
    name: '唐骁',
    roleTitle: '押运镖师',
    avatarColor: '#ef4444',
    glyph: '骁',
    personality: '讲义气但只认私交，对认定的兄弟两肋插刀，对外人毫不留情。',
    secretGoal: '拉起两三人的铁杆小团伙，垄断渔礁或粮仓的话语权。',
    flaw: '容易轻信小圈子里的耳旁风，盲目替人出头。',
    startZone: 'shore',
  },
  {
    name: '白露',
    roleTitle: '占星乐师',
    avatarColor: '#ec4899',
    glyph: '露',
    personality: '敏感浪漫、语带双关，总在月夜哼歌，把恐慌唱得像诗一样好听。',
    secretGoal: '看清谁才是最虚伪的人，用歌谣和预言把那个人逼出原型。',
    flaw: '心智脆弱，暴风或血月夜容易说出吓人的疯话。',
    startZone: 'spring',
  },
  {
    name: '裴远',
    roleTitle: '钟表匠',
    avatarColor: '#14b8a6',
    glyph: '远',
    personality: '冷静理性、极度精确，像观察实验品一样记录每个人的行为偏差。',
    secretGoal: '解开黑曜石碑与四十天期限的规律，冷静操控局面走向稳定。',
    flaw: '缺乏共情，把同伴当棋子，容易激起集体反感。',
    startZone: 'cliff',
  },
];

export interface GodInterventionMeta {
  type: GodInterventionType;
  serial: string;
  category: 'cataclysm' | 'intrigue' | 'miracle';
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
    tagline: '明日强制转为狂风暴雨，采集减产且南崖与渔礁极度危险。',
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
    type: 'plant_fish',
    serial: 'CMD-04',
    category: 'intrigue',
    name: '嫁祸脏鱼',
    tagline: '从公仓暗抽 2 条鱼塞进指定村民行囊，留下无法解释的赃物。',
    needsTarget: true,
    allowsCustomText: false,
  },
  {
    type: 'anonymous_note',
    serial: 'CMD-05',
    category: 'intrigue',
    name: '灰烬密信',
    tagline: '营火余烬旁凭空出现一张匿名告密纸条，全岛公读。',
    needsTarget: false,
    allowsCustomText: true,
    defaultText: '「昨夜有人在北坡密林立誓，明日要将公仓独吞。」',
    quickTexts: [
      '「昨夜有人在北坡密林立誓，明日要将公仓独吞。」',
      '「公仓的鱼干少了两尾，动手的就在今天笑得最甜的人中间。」',
      '「别信那个总劝你们冷静的人，他早就藏够了十天的口粮。」',
    ],
  },
  {
    type: 'strange_dream',
    serial: 'CMD-06',
    category: 'intrigue',
    name: '深渊托梦',
    tagline: '仅向一名村民私密植入诡异梦境，悄然扭曲其怀疑对象。',
    needsTarget: true,
    allowsCustomText: true,
    defaultText: '你梦见最信任的人正举着铁斧，准备在暴风夜夺走你的口粮。',
    quickTexts: [
      '你梦见最信任的人正举着铁斧，准备在暴风夜夺走你的口粮。',
      '黑曜石碑在梦中低语：唯有先放逐一人，你才能活到第四十天。',
      '梦里营火熄灭，只有你掌心燃着不灭的蓝火——你生来便是此岛之王。',
    ],
  },
  {
    type: 'obelisk_omen',
    serial: 'CMD-07',
    category: 'miracle',
    name: '黑曜神谕',
    tagline: '黑曜石碑凭空裂开渗光，刻下你亲笔撰写的传世预言。',
    needsTarget: false,
    allowsCustomText: true,
    defaultText: '「偷藏鱼干者，其影已现于营火之东；三日内必见血律。」',
    quickTexts: [
      '「偷藏鱼干者，其影已现于营火之东；三日内必见血律。」',
      '「三日之内不立营火之主，怒海必吞全岛。」',
      '「公仓无主，私藏皆罪；唯有献祭鱼干于碑前者可免灾厄。」',
    ],
  },
  {
    type: 'crown_chosen',
    serial: 'CMD-08',
    category: 'miracle',
    name: '神选烙印',
    tagline: '黎明时指定一人掌心浮现发光碑纹——捧出活先知，或立起众矢之的。',
    needsTarget: true,
    allowsCustomText: false,
  },
  {
    type: 'whisper_all',
    serial: 'CMD-09',
    category: 'miracle',
    name: '苍穹低语',
    tagline: '全岛所有活人同时在脑海听见你亲笔写下的一句天外之声。',
    needsTarget: false,
    allowsCustomText: true,
    defaultText: '「四十日将尽，唯手握火种与黑碑之名者可得渡海之舟。」',
    quickTexts: [
      '「四十日将尽，唯手握火种与黑碑之名者可得渡海之舟。」',
      '「你们中间有一人从第一夜起就在替深海熄火。」',
      '「弃恶从善者得生，彼此构陷者皆沉黑潮。」',
    ],
  },
  {
    type: 'driftwood_crate',
    serial: 'CMD-10',
    category: 'miracle',
    name: '海神漂箱',
    tagline: '东岸冲上一只印有旧世徽记的铁皮补给箱，向公仓投放突发物资。',
    needsTarget: false,
    allowsCustomText: false,
  },
];
