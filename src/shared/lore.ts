import type { ZoneId } from './types.js';

export interface LoreFaction {
  id: string;
  name: string;
  summary: string;
  typicalSkills: string[];
  commonTension: string;
}

export interface ZoneLoreEntry {
  zoneId: ZoneId;
  name: string;
  oldWorldOrigin: string;
  currentRole: string;
}

export interface LobbyBriefingCard {
  code: string;
  title: string;
  body: string;
}

export interface WorldLore {
  title: string;
  eraTag: string;
  premise: string;
  islandHistory: Record<ZoneId, ZoneLoreEntry>;
  blackBoxMystery: string;
  factions: LoreFaction[];
  characterGenPromptBlock: string;
  dailyPromptLoreSnippet: string;
  lobbyBriefing: LobbyBriefingCard[];
}

export const WORLD_LORE: WorldLore = {
  title: '黑盐纪 · 第四〇号漂流礁',
  eraTag: '灰潮后第 17 年 · 渡盐航线残骸',
  premise:
    '十七年前，“灰潮”裹挟黑盐风暴吞没了旧陆最后的港口群，海面从此被含铁黑盐与有毒雾流切割。港城遗民凑出残存钢板与旧锅炉，编成“渡盐驳船”向东寻找传说中的新陆。第 40 号渡盐驳船在黑盐环流深处触礁倾覆，幸存者被暗流冲上这座无名火山礁岛。根据旧世潮历，黑盐海每四十天才会迎来一次短暂大退潮，撕开环流露出“潮尽航道”；唯有熬过四十昼夜，并在营火广场守住不熄的高烟信号，才可能被外海巡航的搜救铁船发现接走。',
  islandHistory: {
    campfire: {
      zoneId: 'campfire',
      name: '营火广场',
      oldWorldOrigin:
        '旧世海岸灯塔的六角石基与盐工晒卤旧灶，底部仍嵌着防风铸铁火槽。',
      currentRole:
        '全岛唯一能向高空送出稳定烟柱的求救火塘，也是众人分粮、演说、结盟与公投放逐的权力心脏。',
    },
    shore: {
      zoneId: 'shore',
      name: '东岸渔礁',
      oldWorldOrigin:
        '三年前失事的“第 39 号渡盐船”半沉锈壳斜插在黑玄武礁间，船舱被潮汐反复掏洗。',
      currentRole:
        '退潮时产出海鱼、黑壳盐蚝与漂流旧物，但也暗藏割脚锈铁、毒水母与 39 号船未解的死因残骸。',
    },
    forest: {
      zoneId: 'forest',
      name: '北坡密林',
      oldWorldOrigin:
        '灰潮后耐盐铁桦与扭曲海松疯长成林，林底留有前人伐木桩与几处仅容两人避雨的风蚀岩洞。',
      currentRole:
        '柴薪与野果的来源地，枝影稠密、隔绝视线，最常发生私下交易、密谋背叛与避人耳目的私会。',
    },
    spring: {
      zoneId: 'spring',
      name: '西谷淡泉',
      oldWorldOrigin:
        '裂谷岩床下埋着一层旧世烧结滤石与陶管残段，能把渗透地表的黑盐卤水滤成清冽淡泉。',
      currentRole:
        '全岛赖以维系神智与体力的命脉水源；一旦咸潮倒灌或遭人垄断，全岛秩序会立刻崩塌。',
    },
    granary: {
      zoneId: 'granary',
      name: '公共粮仓',
      oldWorldOrigin:
        '第 39 号船遇难者拆下船壳铁皮与浮木搭成的补给棚，梁柱上还留着刀刻的旧日分粮账痕。',
      currentRole:
        '存放全岛公共鱼干、柴火与淡水的铁皮棚；门闩早已锈烂，守得住的是口粮，守不住的是贪欲。',
    },
    obelisk: {
      zoneId: 'obelisk',
      name: '黑曜石碑',
      oldWorldOrigin:
        '东北角矗立的磁化玄武残柱，原是旧世“黑盐气象观测站”的潮汐感应塔心，内部仍残留微弱压电晶芯。',
      currentRole:
        '每逢血月或气压骤降便会回温低鸣，表面新旧刻痕交错；有人视它为气象遗物，更多人已把它奉作神谕与立誓之碑。',
    },
    cliff: {
      zoneId: 'cliff',
      name: '南崖瞭望台',
      oldWorldOrigin:
        '悬海三十丈的断崖旧信号台，残存一台锈死的老式风标与短波接线盒，可远眺黑盐环流缺口。',
      currentRole:
        '风急人稀的孤高之地，适合独处、瞭望外海帆影或隐秘密约，但在暴风夜极易失足重伤。',
    },
  },
  blackBoxMystery:
    '随着日子推移，敏锐的幸存者越发觉得这场海难并不单纯：39 号船遗留的补给棚仿佛早已备好，飘上东岸的漂流箱总在饥荒临界点精准出现，黑曜石碑更会在人心动摇时凭空浮现冷冽神谕，连南崖报废的短波盒偶尔都会传出“样本正常”的杂音。岛民隐约怀疑，在铅灰天穹与黑雾之外，存在着沉默的“暗箱观测者”——他们不救人也不杀人，只把四十天当作熔炉，冷眼丈量饥饿、权力、信仰与爱欲会将这群漂流者塑造成怎样的文明。',
  factions: [
    {
      id: 'salt_crew',
      name: '盐港船工',
      summary:
        '常年在渡盐驳船与黑盐航道上讨生活的舵手、水手与补网工，熟悉潮汐、绳结与海上生死规矩。',
      typicalSkills: ['辨识潮窗与天气', '涉礁捕鱼与抢修', '高强度体力劳作'],
      commonTension:
        '极度厌恶不干实事却指手画脚的旧账房与上层客，认为谁流汗谁就该先吃饱。',
    },
    {
      id: 'old_guild',
      name: '旧世账房与商帮',
      summary:
        '灰潮前掌管盐票、仓单与船位分配的文书、掌柜与债务掮客，随身习惯藏账本与筹码。',
      typicalSkills: ['管仓记账', '契约谈判与利益交换', '读懂人心弱点'],
      commonTension:
        '惯于用配给权和人情债控制他人，一旦粮仓短缺最容易被底层岛民当成众矢之的。',
    },
    {
      id: 'black_salt_scholars',
      name: '黑盐观测学者',
      summary:
        '出自旧世海岸观测所与气象档案馆的技术员、测绘师与民俗考据者，试图用理性或符号拆解岛上异象。',
      typicalSkills: ['解读石碑与旧仪表', '潮汐推算', '辨识遗迹线索'],
      commonTension:
        '在群体恐慌时显得过于冷静甚至冷血，常与暗潮信徒争夺对黑曜石碑的解释权。',
    },
    {
      id: 'ash_scavengers',
      name: '灰潮拾荒客',
      summary:
        '在沉船带与废港间翻找旧世零件、罐头与医药的独行客，信奉“装进自己口袋的才算数”。',
      typicalSkills: ['拆解锈船搜刮', '撬锁藏匿与潜行', '辨认旧世违禁物'],
      commonTension:
        '对公共粮仓天然不信任，频繁的私藏与夜间摸黑行动总让他们深陷窃案嫌疑。',
    },
    {
      id: 'port_watch',
      name: '港城巡防队',
      summary:
        '原渡盐港与驳船上的武装押运员、狱卒或治安官，习惯以铁腕、宵禁与公开审判维持秩序。',
      typicalSkills: ['危机镇压与巡逻', '审讯盘问', '鼓动公投建立权威'],
      commonTension:
        '失去正式徽章与弹药后仍执迷服从与等级，极易与追求自由或暗中反叛者正面冲突。',
    },
    {
      id: 'rust_medics',
      name: '铁锈医社',
      summary:
        '灰潮后靠草药、粗盐消毒与旧世残方维生的赤脚医者、药徒与接生婆，深知肉体与精神的脆弱。',
      typicalSkills: ['外伤包扎与解毒', '辨识净水与毒物', '安抚崩溃情绪'],
      commonTension:
        '手握救人筹码却也最易被索取与绑架，常在仁慈济世与优先保全亲近之人间撕裂。',
    },
    {
      id: 'shoreless_drifters',
      name: '无岸流民',
      summary:
        '没有船票的偷渡客、赌徒、歌女、小报写手与跑腿杂役，靠机灵、察言观色和编织人情网活下来。',
      typicalSkills: ['刺探隐私与造势', '借势依附强者', '在夹缝中反水自保'],
      commonTension:
        '被各阵营轻视却最懂煽动舆论，既可能因一点温情死心塌地，也可能为活命瞬间出卖旧主。',
    },
    {
      id: 'dark_tide_cult',
      name: '暗潮信徒',
      summary:
        '将灰潮视作世界清洗的末世教徒与守碑狂热者，坚信黑曜石碑与血月背后有更高意志在筛选“存心者”。',
      typicalSkills: ['布道释经', '借异象凝聚狂热', '承受饥寒与精神压迫'],
      commonTension:
        '把苦难神圣化并试图清洗“不洁者”，既能迅速收拢绝望灵魂，也会把营地推向宗教猎巫。',
    },
  ],
  characterGenPromptBlock: [
    '【世界观：黑盐纪 · 第四〇号漂流礁】',
    '灰潮吞没旧陆海岸第 17 年，港城遗民乘第 40 号渡盐驳船寻陆时触礁沉没，流落至留有 39 号前船锈壳、黑曜气象残碑与滤石淡泉的礁岛。黑盐海每 40 天退潮现出“潮尽航道”，须活满 40 天并守住营火信号才有望获救；天穹似有“暗箱观测者”暗中注视。',
    '造人要求：1) 性别与年龄自然多元，拒绝脸谱化，赋予真实欲望、软肋与爱恨可能；2) 出身归入盐港船工、旧世账房/商帮、黑盐观测学者、灰潮拾荒客、港城巡防队、铁锈医社、无岸流民或暗潮信徒；3) 写清登上第 40 号船的隐秘动机（逃债、偷渡、寻亲、押运或朝圣），让角色间自带阶层、利益与情感张力。',
  ].join('\n'),
  dailyPromptLoreSnippet:
    '背景《黑盐纪·第四〇号漂流礁》：灰潮第17年，40号渡盐船触礁，众人流落于留有39号船锈壳与磁化黑曜石碑的礁岛。黑盐海每40天退潮现航道，须活过40天并守住营火信号才有望获救；天穹似有“暗箱观测者”静观你们的猜忌、誓约与爱恨。',
  lobbyBriefing: [
    {
      code: 'DOC-01 // 灰潮纪元',
      title: '第四〇号渡盐船残骸',
      body: '灰潮吞没旧陆海岸的第 17 年，第 40 号渡盐驳船在黑盐环流中触礁解体。不同阶层的幸存者漂上这座荒礁——东岸还插着三年前失事的 39 号船锈壳，旧世账债与新仇在潮声里同时苏醒。',
    },
    {
      code: 'DOC-02 // 四十日潮窗',
      title: '潮尽航道与营火信号',
      body: '黑盐环流每四十天退潮一次，短暂敞开可供外海搜救船逼近的“潮尽航道”。只有活到第四十天并保持营火广场烟火不熄的人，才有机会离开；断柴、断水或被公投放逐，都意味着彻底留在礁岛。',
    },
    {
      code: 'DOC-03 // 暗箱与人间律',
      title: '黑曜石碑与观测者疑云',
      body: '东北角的磁化黑曜石碑每逢异象便会回温浮现神谕，补给箱也总在绝境时准点靠岸。没有旧世律法的四十天里，合作、窃粮、信仰、暗恋、妒忌与背叛都在某双沉默之眼下自由发酵。',
    },
  ],
};

export const WORLD_FACTIONS: readonly LoreFaction[] = WORLD_LORE.factions;
