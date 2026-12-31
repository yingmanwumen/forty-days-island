import { ZONE_MAP } from '../shared/island.js';
import type {
  DayEvent,
  GameRun,
  VillagerState,
  WeatherType,
  ZoneId,
} from '../shared/types.js';

export interface RomanceShift {
  aId: string;
  bId: string;
  delta: number;
  reason: string;
}

export interface RandomEventOutcome {
  templateId: string;
  title: string;
  category: 'scavenge' | 'omen' | 'hazard' | 'bond';
  events: DayEvent[];
  romanceShifts: RomanceShift[];
}

export interface DailyRandomEventContext {
  day: number;
  weather: WeatherType;
  rng: () => number;
  nextEventId: () => string;
  recentTemplateIds?: string[];
}

interface RandomEventTemplate {
  id: string;
  title: string;
  category: RandomEventOutcome['category'];
  canTrigger?: (
    run: GameRun,
    living: VillagerState[],
    ctx: DailyRandomEventContext,
  ) => boolean;
  weight: (
    run: GameRun,
    living: VillagerState[],
    ctx: DailyRandomEventContext,
  ) => number;
  apply: (
    run: GameRun,
    living: VillagerState[],
    ctx: DailyRandomEventContext,
  ) => RandomEventOutcome;
}

const MAX_MEMORIES = 18;

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function pushMemory(v: VillagerState, text: string): void {
  v.memories.push(text);
  if (v.memories.length > MAX_MEMORIES) {
    v.memories = v.memories.slice(-MAX_MEMORIES);
  }
}

function adjustStat(
  v: VillagerState,
  field: 'hp' | 'hunger' | 'sanity',
  delta: number,
  preventInstantDeath = true,
): void {
  const next = Math.round(v[field] + delta);
  if (field === 'hp' && preventInstantDeath && v.hp > 0 && delta < 0) {
    v.hp = clamp(next, 1, 100);
    return;
  }
  v[field] = clamp(next, 0, 100);
}

function adjustTrust(v: VillagerState, targetId: string, delta: number): void {
  if (v.id === targetId || delta === 0) return;
  const current = v.trust[targetId] ?? 0;
  v.trust[targetId] = clamp(Math.round(current + delta), -100, 100);
}

function adjustMutualTrust(a: VillagerState, b: VillagerState, delta: number): void {
  adjustTrust(a, b.id, delta);
  adjustTrust(b, a.id, delta);
}

function adjustGranary(
  run: GameRun,
  resource: 'fish' | 'wood' | 'water',
  delta: number,
): number {
  const prev = run.granary[resource];
  const next = Math.max(0, Math.round(prev + delta));
  run.granary[resource] = next;
  return next - prev;
}

function adjustInventory(
  v: VillagerState,
  resource: 'fish' | 'wood' | 'water',
  delta: number,
): number {
  const prev = v.inventory[resource];
  const next = Math.max(0, Math.round(prev + delta));
  v.inventory[resource] = next;
  return next - prev;
}

function pickOne<T>(items: T[], rng: () => number): T {
  const idx = Math.min(items.length - 1, Math.floor(rng() * items.length));
  return items[idx];
}

function pickPreferZones(
  living: VillagerState[],
  preferredZones: ZoneId[],
  rng: () => number,
): VillagerState {
  const inPreferred = living.filter((v) => preferredZones.includes(v.zone));
  if (inPreferred.length > 0) {
    return pickOne(inPreferred, rng);
  }
  return pickOne(living, rng);
}

function pairTrustScore(a: VillagerState, b: VillagerState): number {
  return ((a.trust[b.id] ?? 0) + (b.trust[a.id] ?? 0)) / 2;
}

function pickPair(
  living: VillagerState[],
  rng: () => number,
  options?: {
    preferSameZone?: boolean;
    preferredZones?: ZoneId[];
    preferWarm?: boolean;
    preferTense?: boolean;
  },
): [VillagerState, VillagerState] {
  const pairs: Array<{ pair: [VillagerState, VillagerState]; weight: number }> = [];
  for (let i = 0; i < living.length; i += 1) {
    for (let j = i + 1; j < living.length; j += 1) {
      const a = living[i];
      const b = living[j];
      let w = 1;
      const sameZone = a.zone === b.zone;
      const avgTrust = pairTrustScore(a, b);

      if (options?.preferSameZone && sameZone) {
        w += 3.5;
      }
      if (options?.preferredZones && options.preferredZones.length > 0) {
        const aIn = options.preferredZones.includes(a.zone);
        const bIn = options.preferredZones.includes(b.zone);
        if (aIn && bIn) w += 3;
        else if (aIn || bIn) w += 1;
      }
      if (options?.preferWarm) {
        if (avgTrust >= 15) w += 2.5;
        else if (avgTrust >= -10) w += 1.2;
        else w *= 0.45;
      }
      if (options?.preferTense) {
        if (avgTrust <= -10) w += 2.5;
        else if (avgTrust <= 10) w += 1.2;
      }

      pairs.push({ pair: [a, b], weight: Math.max(0.1, w) });
    }
  }

  const total = pairs.reduce((sum, item) => sum + item.weight, 0);
  let roll = rng() * total;
  for (const item of pairs) {
    roll -= item.weight;
    if (roll <= 0) {
      return rng() < 0.5 ? item.pair : [item.pair[1], item.pair[0]];
    }
  }
  return pairs[pairs.length - 1].pair;
}

function isHarshWeather(weather: WeatherType): boolean {
  return (
    weather === 'rain' ||
    weather === 'storm' ||
    weather === 'fog' ||
    weather === 'blood_moon'
  );
}

function hasFoodScarcity(run: GameRun, living: VillagerState[]): boolean {
  return run.granary.fish <= Math.max(3, Math.ceil(living.length * 0.6));
}

function hasWaterScarcity(run: GameRun, living: VillagerState[]): boolean {
  return run.granary.water <= Math.max(3, Math.ceil(living.length * 0.6));
}

function hasSameZonePair(living: VillagerState[]): boolean {
  const seen = new Set<ZoneId>();
  for (const v of living) {
    if (seen.has(v.zone)) return true;
    seen.add(v.zone);
  }
  return false;
}

const RANDOM_EVENT_TEMPLATES: RandomEventTemplate[] = [
  // =========================================================================
  // 1. SCAVENGE (拾荒与补给 — 5)
  // =========================================================================
  {
    id: 'scavenge_ship39_ration_crate',
    title: '39号船密封军粮箱',
    category: 'scavenge',
    weight: (run, living) => (hasFoodScarcity(run, living) ? 2.4 : 1.3),
    apply: (run, living, ctx) => {
      const finder = pickPreferZones(living, ['shore', 'granary'], ctx.rng);
      adjustGranary(run, 'fish', 3);
      adjustInventory(finder, 'fish', 1);
      adjustStat(finder, 'hp', 4);
      adjustStat(finder, 'sanity', 6);

      pushMemory(
        finder,
        `第${ctx.day}天：你在东岸锈船泥沙下撬出一只「渡盐39号」密封军粮箱，上交 3 份咸肉罐头入仓，自己悄悄留了 1 份。`,
      );
      for (const peer of living) {
        if (peer.id !== finder.id) {
          adjustTrust(peer, finder.id, 4);
          pushMemory(
            peer,
            `第${ctx.day}天：${finder.name}从东岸 39 号船残骸里掘出一箱旧世军粮，公仓多出 3 份口粮。`,
          );
        }
      }

      return {
        templateId: 'scavenge_ship39_ration_crate',
        title: '39号船密封军粮箱',
        category: 'scavenge',
        events: [
          {
            id: ctx.nextEventId(),
            day: ctx.day,
            kind: 'world',
            visibility: 'public',
            zone: 'shore',
            actorId: finder.id,
            actorName: finder.name,
            summary: `【奇遇·拾荒】${finder.name}在东岸撬出一只「39号渡盐船」密封军粮箱，公仓增鱼干 +3`,
            detail:
              '锡焊铁箱虽布满黑盐锈斑，里头的油封咸肉罐头仍未变质，暂时稳住了营地口粮。',
          },
        ],
        romanceShifts: [],
      };
    },
  },

  {
    id: 'scavenge_black_reef_oysters',
    title: '退潮黑礁生蚝群',
    category: 'scavenge',
    weight: (run, living, ctx) => {
      let w = hasFoodScarcity(run, living) ? 2.1 : 1.2;
      if (ctx.weather === 'sunny' || ctx.weather === 'cloudy') w += 0.6;
      if (ctx.weather === 'storm') w *= 0.35;
      return w;
    },
    apply: (run, living, ctx) => {
      const romanceShifts: RomanceShift[] = [];
      adjustGranary(run, 'fish', 2);

      if (living.length >= 2) {
        const [a, b] = pickPair(living, ctx.rng, {
          preferredZones: ['shore', 'cliff'],
          preferSameZone: true,
        });
        for (const p of [a, b]) {
          adjustStat(p, 'hunger', 22);
          adjustStat(p, 'hp', 4);
          adjustStat(p, 'sanity', 5);
          adjustInventory(p, 'fish', 1);
        }
        adjustMutualTrust(a, b, 6);
        romanceShifts.push({
          aId: a.id,
          bId: b.id,
          delta: 4,
          reason: '趁黑盐大退潮并肩涉礁撬食生蚝，默契升温',
        });
        pushMemory(
          a,
          `第${ctx.day}天：你与${b.name}趁黑盐退潮在东岸黑礁撬到肥厚盐蚝，饱餐一顿并带回 2 份鱼干入公仓。`,
        );
        pushMemory(
          b,
          `第${ctx.day}天：你与${a.name}并肩在东岸黑礁采蚝，两人配合默契，并把余货交进了公仓。`,
        );

        return {
          templateId: 'scavenge_black_reef_oysters',
          title: '退潮黑礁生蚝群',
          category: 'scavenge',
          events: [
            {
              id: ctx.nextEventId(),
              day: ctx.day,
              kind: 'world',
              visibility: 'public',
              zone: 'shore',
              actorId: a.id,
              actorName: a.name,
              targetId: b.id,
              targetName: b.name,
              summary: `【奇遇·丰收】黑盐退潮露出外礁生蚝群，${a.name}与${b.name}结伴采撬满载而归（公仓鱼干 +2）`,
              detail:
                '肥厚盐蚝让二人饱腹回神，各余一份鲜货随身，其余晒干存入公仓。',
            },
          ],
          romanceShifts,
        };
      }

      const solo = living[0];
      adjustStat(solo, 'hunger', 24);
      adjustStat(solo, 'hp', 5);
      adjustInventory(solo, 'fish', 1);
      pushMemory(
        solo,
        `第${ctx.day}天：趁黑盐退潮在东岸黑礁撬到大批盐蚝，饱餐一顿并往公仓存下 2 份口粮。`,
      );

      return {
        templateId: 'scavenge_black_reef_oysters',
        title: '退潮黑礁生蚝群',
        category: 'scavenge',
        events: [
          {
            id: ctx.nextEventId(),
            day: ctx.day,
            kind: 'world',
            visibility: 'public',
            zone: 'shore',
            actorId: solo.id,
            actorName: solo.name,
            summary: `【奇遇·丰收】黑盐退潮露出外礁生蚝群，${solo.name}饱餐并补回公仓鱼干 +2`,
          },
        ],
        romanceShifts,
      };
    },
  },

  {
    id: 'scavenge_old_ceramic_filter',
    title: '旧世滤水陶芯',
    category: 'scavenge',
    weight: (run, living) => (hasWaterScarcity(run, living) ? 2.5 : 1.15),
    apply: (run, living, ctx) => {
      const finder = pickPreferZones(living, ['spring', 'shore'], ctx.rng);
      adjustGranary(run, 'water', 4);
      adjustInventory(finder, 'water', 1);
      adjustStat(finder, 'hp', 4);
      adjustStat(finder, 'sanity', 8);

      pushMemory(
        finder,
        `第${ctx.day}天：你在西谷淡泉泥槽下清出一枚完好的旧世烧结滤水陶芯，修整后泉流清冽倍增。`,
      );
      for (const peer of living) {
        if (peer.id !== finder.id) {
          adjustStat(peer, 'sanity', 3);
          adjustTrust(peer, finder.id, 5);
          pushMemory(
            peer,
            `第${ctx.day}天：${finder.name}用旧世滤水陶芯疏通了西谷淡泉，公仓淡水猛增 4 份。`,
          );
        }
      }

      return {
        templateId: 'scavenge_old_ceramic_filter',
        title: '旧世滤水陶芯',
        category: 'scavenge',
        events: [
          {
            id: ctx.nextEventId(),
            day: ctx.day,
            kind: 'world',
            visibility: 'public',
            zone: 'spring',
            actorId: finder.id,
            actorName: finder.name,
            summary: `【奇遇·遗物】${finder.name}在西谷掘出旧世滤水陶芯并修缮泉眼，公仓淡水 +4`,
            detail:
              '滤去黑盐涩味后的山泉甘冽澄澈，全岛紧绷的神经稍稍缓和。',
          },
        ],
        romanceShifts: [],
      };
    },
  },

  {
    id: 'scavenge_hollow_wild_honey',
    title: '腐木蜂巢与野蜜',
    category: 'scavenge',
    weight: (run, living, ctx) => {
      let w = hasFoodScarcity(run, living) ? 1.8 : 1.15;
      if (ctx.weather === 'storm') w *= 0.4;
      return w;
    },
    apply: (run, living, ctx) => {
      const finder = pickPreferZones(living, ['forest'], ctx.rng);
      adjustStat(finder, 'hp', -4);
      adjustStat(finder, 'hunger', 24);
      adjustStat(finder, 'sanity', 10);
      adjustInventory(finder, 'wood', 2);

      const romanceShifts: RomanceShift[] = [];
      const others = living.filter((v) => v.id !== finder.id);

      if (others.length > 0) {
        // Share honey with highest-trust or same-zone companion.
        const sorted = [...others].sort((x, y) => {
          const xScore =
            (finder.trust[x.id] ?? 0) + (x.zone === finder.zone ? 18 : 0);
          const yScore =
            (finder.trust[y.id] ?? 0) + (y.zone === finder.zone ? 18 : 0);
          return yScore - xScore;
        });
        const recipient = sorted[0];
        adjustStat(recipient, 'hunger', 14);
        adjustStat(recipient, 'sanity', 8);
        adjustMutualTrust(finder, recipient, 6);
        romanceShifts.push({
          aId: finder.id,
          bId: recipient.id,
          delta: 5,
          reason: '顶着蜂蛰从密林采来稀罕野蜜，第一时间掰给对方分尝',
        });

        pushMemory(
          finder,
          `第${ctx.day}天：你在北坡雷劈铁桦树洞里熏烟取到野蜜，虽被蛰肿手背，但把最甜的一块悄悄分给了${recipient.name}。`,
        );
        pushMemory(
          recipient,
          `第${ctx.day}天：${finder.name}顶着蜂蛰从密林采来稀罕野蜜，特意留了一大块塞进你手里，甜味让你久违地松了口气。`,
        );

        return {
          templateId: 'scavenge_hollow_wild_honey',
          title: '腐木蜂巢与野蜜',
          category: 'scavenge',
          events: [
            {
              id: ctx.nextEventId(),
              day: ctx.day,
              kind: 'world',
              visibility: 'zone',
              zone: 'forest',
              actorId: finder.id,
              actorName: finder.name,
              targetId: recipient.id,
              targetName: recipient.name,
              summary: `【奇遇·林间】${finder.name}在北坡腐木洞熏取野蜜（虽被蛰伤）并顺手拾得干柴 +2，悄悄分了一块给${recipient.name}`,
              detail:
                '在这座只有咸风与腥鱼的孤岛上，一勺野蜜比盐票还金贵。',
            },
          ],
          romanceShifts,
        };
      }

      pushMemory(
        finder,
        `第${ctx.day}天：你在北坡腐木洞熏烟取出野蜜并捡回 2 捆干柴，虽被蜂蛰了一下，久违的甜味仍让你振作不少。`,
      );
      return {
        templateId: 'scavenge_hollow_wild_honey',
        title: '腐木蜂巢与野蜜',
        category: 'scavenge',
        events: [
          {
            id: ctx.nextEventId(),
            day: ctx.day,
            kind: 'world',
            visibility: 'zone',
            zone: 'forest',
            actorId: finder.id,
            actorName: finder.name,
            summary: `【奇遇·林间】${finder.name}在北坡腐木蜂巢取到野蜜并拾得干柴 +2`,
          },
        ],
        romanceShifts,
      };
    },
  },

  {
    id: 'scavenge_rust_first_aid_tin',
    title: '锈船急救铁盒',
    category: 'scavenge',
    weight: (_run, living) => {
      const lowestHp = Math.min(...living.map((v) => v.hp));
      return lowestHp <= 70 ? 2.4 : 1.1;
    },
    apply: (_run, living, ctx) => {
      const injured = [...living].sort((a, b) => a.hp - b.hp)[0];
      const helpers = living.filter((v) => v.id !== injured.id);
      const romanceShifts: RomanceShift[] = [];

      if (helpers.length > 0) {
        const medic = pickPreferZones(helpers, ['shore', injured.zone], ctx.rng);
        adjustStat(injured, 'hp', 18);
        adjustStat(injured, 'sanity', 8);
        adjustStat(medic, 'sanity', 5);
        adjustTrust(injured, medic.id, 12);
        adjustTrust(medic, injured.id, 5);
        romanceShifts.push({
          aId: medic.id,
          bId: injured.id,
          delta: 7,
          reason: '用39号船急救铁盒亲手消毒包扎，在痛楚与低语间生出依赖',
        });

        pushMemory(
          medic,
          `第${ctx.day}天：你从东岸 39 号船医务舱缝隙里摸出铁锈医社急救盒，亲手替状态最差的${injured.name}清创包扎。`,
        );
        pushMemory(
          injured,
          `第${ctx.day}天：${medic.name}在锈船里翻出旧世急救铁盒，耐心替你上了碘盐药膏和绷带，伤势与心神大为好转。`,
        );

        return {
          templateId: 'scavenge_rust_first_aid_tin',
          title: '锈船急救铁盒',
          category: 'scavenge',
          events: [
            {
              id: ctx.nextEventId(),
              day: ctx.day,
              kind: 'world',
              visibility: 'public',
              zone: 'shore',
              actorId: medic.id,
              actorName: medic.name,
              targetId: injured.id,
              targetName: injured.name,
              summary: `【奇遇·急救】${medic.name}在 39 号锈船翻出铁锈医社急救盒，替${injured.name}清创包扎（生命 +18）`,
              detail:
                '碘盐片、干净纱布与半瓶镇静酊剂把人从虚弱边缘拉了回来。',
            },
          ],
          romanceShifts,
        };
      }

      adjustStat(injured, 'hp', 20);
      adjustStat(injured, 'sanity', 10);
      pushMemory(
        injured,
        `第${ctx.day}天：你在东岸 39 号船舱找到一只完好的急救铁盒，自行清理包扎后体力恢复不少。`,
      );
      return {
        templateId: 'scavenge_rust_first_aid_tin',
        title: '锈船急救铁盒',
        category: 'scavenge',
        events: [
          {
            id: ctx.nextEventId(),
            day: ctx.day,
            kind: 'world',
            visibility: 'public',
            zone: 'shore',
            actorId: injured.id,
            actorName: injured.name,
            summary: `【奇遇·急救】${injured.name}在 39 号锈船找到旧世急救铁盒，自行敷药恢复（生命 +20）`,
          },
        ],
        romanceShifts,
      };
    },
  },

  // =========================================================================
  // 2. OMEN (废土遗迹与神秘 — 4)
  // =========================================================================
  {
    id: 'omen_shortwave_static',
    title: '短波电台残响',
    category: 'omen',
    weight: (_run, _living, ctx) =>
      ctx.weather === 'fog' || ctx.weather === 'blood_moon' ? 2.1 : 1.15,
    apply: (_run, living, ctx) => {
      const witness = pickPreferZones(living, ['cliff', 'obelisk'], ctx.rng);
      const remainingDays = Math.max(0, 40 - ctx.day);

      for (const v of living) {
        adjustStat(v, 'sanity', v.id === witness.id ? -9 : -5);
        pushMemory(
          v,
          `第${ctx.day}天：南崖报废的短波信号盒突然滋啦作响，冰冷女声播报「第40号样本体征正常，潮窗尚余${remainingDays}日」后归于死寂——有人在监视这座岛！`,
        );
      }

      if (living.length >= 2) {
        const [a, b] = pickPair(living, ctx.rng, { preferTense: true });
        adjustMutualTrust(a, b, -6);
      }

      return {
        templateId: 'omen_shortwave_static',
        title: '短波电台残响',
        category: 'omen',
        events: [
          {
            id: ctx.nextEventId(),
            day: ctx.day,
            kind: 'obelisk',
            visibility: 'public',
            zone: 'cliff',
            actorId: witness.id,
            actorName: witness.name,
            summary: `【异象·暗箱】南崖废弃短波盒突响冷冽广播，${witness.name}听清了令人毛骨悚然的“样本记录”`,
            detail: `电流杂音里断续传来女声：“……第四〇号样本体征正常……潮窗尚余 ${remainingDays} 日……维持观察。”全岛心智动摇。`,
          },
        ],
        romanceShifts: [],
      };
    },
  },

  {
    id: 'omen_ship39_logbook',
    title: '39号船泛黄航海日志',
    category: 'omen',
    weight: (_run, _living, ctx) => (ctx.day >= 2 ? 1.5 : 1.0),
    apply: (_run, living, ctx) => {
      const reader = pickPreferZones(living, ['granary', 'shore'], ctx.rng);
      const others = living.filter((v) => v.id !== reader.id);
      const wealthiest =
        others.length > 0
          ? [...others].sort(
              (a, b) =>
                b.inventory.fish +
                b.inventory.water -
                (a.inventory.fish + a.inventory.water),
            )[0]
          : undefined;

      for (const v of living) {
        adjustStat(v, 'sanity', -5);
        pushMemory(
          v,
          `第${ctx.day}天：粮仓夹层掉出《渡盐39号末日日志》，末页警告“别信公仓账，我们撑到了第38天却死在自己人手里”。`,
        );
      }

      if (wealthiest) {
        adjustTrust(reader, wealthiest.id, -10);
        pushMemory(
          reader,
          `第${ctx.day}天：读完 39 号船血字日志后，你越发怀疑物资充裕的${wealthiest.name}暗中藏了私心。`,
        );
      }
      if (living.length >= 2) {
        const [a, b] = pickPair(living, ctx.rng, { preferTense: true });
        adjustMutualTrust(a, b, -5);
      }

      return {
        templateId: 'omen_ship39_logbook',
        title: '39号船泛黄航海日志',
        category: 'omen',
        events: [
          {
            id: ctx.nextEventId(),
            day: ctx.day,
            kind: 'world',
            visibility: 'public',
            zone: 'granary',
            actorId: reader.id,
            actorName: reader.name,
            summary: `【异象·旧档】${reader.name}在粮仓铁皮夹层翻出《39号渡盐船末日日志》，全岛戒心陡升`,
            detail:
              '泛黄纸页沾满黑盐渍，最后一行潦草写着：“别信粮仓账，别在血月下背对同伴——我们熬过了黑潮，却没熬过自己人。”',
          },
        ],
        romanceShifts: [],
      };
    },
  },

  {
    id: 'omen_obelisk_warmth',
    title: '黑曜石碑夜间回温',
    category: 'omen',
    weight: (_run, _living, ctx) =>
      ctx.weather === 'blood_moon' ? 2.8 : ctx.weather === 'fog' ? 1.8 : 1.1,
    apply: (_run, living, ctx) => {
      const primary = pickPreferZones(living, ['obelisk'], ctx.rng);
      adjustStat(primary, 'sanity', -8);
      pushMemory(
        primary,
        `第${ctx.day}天：深夜黑曜石碑骤然发烫嗡鸣，暗紫电光扫过碑面，你脑中仿佛响起低沉回音，既恐惧又难以移开视线。`,
      );

      const others = living.filter((v) => v.id !== primary.id);
      let believer: VillagerState | undefined;
      if (others.length > 0) {
        believer = [...others].sort((a, b) => a.sanity - b.sanity)[0];
        adjustStat(believer, 'sanity', 7);
        adjustMutualTrust(primary, believer, -6);
        pushMemory(
          believer,
          `第${ctx.day}天：黑曜石碑发烫放电时你反而感到奇异平静，但${primary.name}斥之为旧世仪器故障，两人不欢而散。`,
        );
      }

      for (const v of living) {
        if (v.id !== primary.id && v.id !== believer?.id) {
          adjustStat(v, 'sanity', -3);
          pushMemory(
            v,
            `第${ctx.day}天：东北角黑曜石碑入夜后莫名回温发亮，空气里弥漫臭氧味，众人对神迹还是机关争论不休。`,
          );
        }
      }

      return {
        templateId: 'omen_obelisk_warmth',
        title: '黑曜石碑夜间回温',
        category: 'omen',
        events: [
          {
            id: ctx.nextEventId(),
            day: ctx.day,
            kind: 'obelisk',
            visibility: 'public',
            zone: 'obelisk',
            actorId: primary.id,
            actorName: primary.name,
            targetId: believer?.id,
            targetName: believer?.name,
            summary: `【异象·石碑】黑曜石碑午夜骤然回温低鸣，${primary.name}心神受震${believer ? `，${believer.name}却从中感到奇异启示` : ''}`,
            detail:
              '磁化残柱的纹路泛起微弱紫芒，空气满是雷雨前的臭氧味——是旧世潮汐观测塔残电，还是暗箱之眼睁开？',
          },
        ],
        romanceShifts: [],
      };
    },
  },

  {
    id: 'omen_black_fog_ghost_sail',
    title: '黑雾幽灵帆影',
    category: 'omen',
    weight: (_run, _living, ctx) =>
      ctx.weather === 'fog' || ctx.weather === 'cloudy' ? 2.2 : 1.0,
    apply: (run, living, ctx) => {
      const lookout = pickPreferZones(living, ['cliff', 'shore'], ctx.rng);

      if (run.campfireLit) {
        for (const v of living) {
          adjustStat(v, 'sanity', v.id === lookout.id ? 6 : -4);
          pushMemory(
            v,
            `第${ctx.day}天：外海黑雾短暂裂开，一艘挂着破旧盐港蓝旗的帆影掠过环流却未靠岸；幸好营火未熄，大家更加确信必须熬到第40天潮窗。`,
          );
        }
      } else {
        const blameTarget =
          (run.leaderId
            ? living.find((v) => v.id === run.leaderId)
            : undefined) ?? pickOne(living, ctx.rng);
        for (const v of living) {
          adjustStat(v, 'sanity', -8);
          if (v.id !== blameTarget.id) {
            adjustTrust(v, blameTarget.id, -5);
          }
          pushMemory(
            v,
            `第${ctx.day}天：外海浓雾中掠过一艘双桅帆影，因岛上营火已灭根本没被看见！绝望与埋怨迅速蔓延。`,
          );
        }
      }

      return {
        templateId: 'omen_black_fog_ghost_sail',
        title: '黑雾幽灵帆影',
        category: 'omen',
        events: [
          {
            id: ctx.nextEventId(),
            day: ctx.day,
            kind: 'world',
            visibility: 'public',
            zone: 'cliff',
            actorId: lookout.id,
            actorName: lookout.name,
            summary: run.campfireLit
              ? `【异象·远海】${lookout.name}在黑雾裂隙中望见一艘盐港幽灵帆影掠过环流，转瞬隐没`
              : `【异象·错失】黑雾外掠过一艘幽灵帆影，却因岛上营火已灭毫无回应，众人陷入恐慌！`,
            detail: run.campfireLit
              ? '黑盐环流尚未退潮，远船无法靠岸；那抹破旧蓝旗证明外海仍有活船，却也透着说不出的诡异。'
              : '没有高烟信号指引，帆影连减速都未曾，冰冷地吞没在铅灰海雾里。',
          },
        ],
        romanceShifts: [],
      };
    },
  },

  // =========================================================================
  // 3. HAZARD (环境与生存危机 — 4)
  // =========================================================================
  {
    id: 'hazard_salt_tide_spring',
    title: '咸潮漫灌淡泉',
    category: 'hazard',
    canTrigger: (run) => run.granary.water >= 1,
    weight: (_run, _living, ctx) =>
      ctx.weather === 'storm' || ctx.weather === 'blood_moon' ? 2.1 : 1.1,
    apply: (run, living, ctx) => {
      const lost = Math.abs(adjustGranary(run, 'water', -3));
      const victim = pickPreferZones(living, ['spring'], ctx.rng);
      adjustStat(victim, 'hp', -6);
      adjustStat(victim, 'sanity', -5);

      pushMemory(
        victim,
        `第${ctx.day}天：异常咸潮倒灌进西谷淡泉，你误饮半口发苦卤水，胃里翻涌难受，公仓淡水也损毁了 ${lost} 份。`,
      );
      for (const peer of living) {
        if (peer.id !== victim.id) {
          adjustStat(peer, 'sanity', -3);
          pushMemory(
            peer,
            `第${ctx.day}天：咸潮漫过西谷滤石层污染了蓄水桶，公仓损失淡水 ${lost} 份，饮水骤紧。`,
          );
        }
      }

      return {
        templateId: 'hazard_salt_tide_spring',
        title: '咸潮漫灌淡泉',
        category: 'hazard',
        events: [
          {
            id: ctx.nextEventId(),
            day: ctx.day,
            kind: 'world',
            visibility: 'public',
            zone: 'spring',
            actorId: victim.id,
            actorName: victim.name,
            summary: `【危机·水源】异常黑盐咸潮漫灌西谷淡泉，公仓损失淡水 ${lost} 份，${victim.name}误饮苦水不适`,
            detail:
              '滤石层一时来不及净化倒灌的卤水，蓄水木桶混入灰白盐沫，全岛需尽快补水。',
          },
        ],
        romanceShifts: [],
      };
    },
  },

  {
    id: 'hazard_venom_jellyfish_shore',
    title: '毒水母封锁东岸',
    category: 'hazard',
    weight: (_run, living, ctx) => {
      let w = isHarshWeather(ctx.weather) ? 1.8 : 1.15;
      if (living.some((v) => v.zone === 'shore')) w += 0.9;
      return w;
    },
    apply: (run, living, ctx) => {
      const victim = pickPreferZones(living, ['shore', 'cliff'], ctx.rng);
      adjustStat(victim, 'hp', -10);
      adjustStat(victim, 'sanity', -5);
      let droppedNote = '';
      if (victim.inventory.fish > 0) {
        adjustInventory(victim, 'fish', -1);
        droppedNote = '，慌乱中还打翻了 1 份随身鱼干';
      } else if (run.granary.fish > 0) {
        adjustGranary(run, 'fish', -1);
        droppedNote = '，岸边晾晒的 1 份公仓鱼干被毒潮卷走';
      }

      pushMemory(
        victim,
        `第${ctx.day}天：成片紫斑毒水母涌上东岸渔礁，你小腿被触须灼出火辣血痕（生命 -10）${droppedNote}。`,
      );
      for (const peer of living) {
        if (peer.id !== victim.id) {
          pushMemory(
            peer,
            `第${ctx.day}天：大批毒水母封锁东岸礁石，${victim.name}涉水时被灼伤，渔礁一时凶险难近。`,
          );
        }
      }

      return {
        templateId: 'hazard_venom_jellyfish_shore',
        title: '毒水母封锁东岸',
        category: 'hazard',
        events: [
          {
            id: ctx.nextEventId(),
            day: ctx.day,
            kind: 'world',
            visibility: 'public',
            zone: 'shore',
            actorId: victim.id,
            actorName: victim.name,
            summary: `【危机·礁岸】紫斑毒水母随灰潮封锁东岸渔礁，${victim.name}被触须灼伤（生命 -10）${droppedNote}`,
            detail:
              '半透明毒伞铺满礁缝，退潮前涉水捕鱼极易皮开肉绽。',
          },
        ],
        romanceShifts: [],
      };
    },
  },

  {
    id: 'hazard_cold_snap_fire_crisis',
    title: '寒流突袭熄火危机',
    category: 'hazard',
    weight: (run, _living, ctx) => {
      let w =
        ctx.weather === 'rain' || ctx.weather === 'storm' ? 2.4 : 1.05;
      if (run.granary.wood <= 3) w += 0.6;
      return w;
    },
    apply: (run, living, ctx) => {
      if (run.campfireLit && run.granary.wood >= 2) {
        adjustGranary(run, 'wood', -2);
        for (const v of living) {
          adjustStat(v, 'hp', -4);
          adjustStat(v, 'sanity', -4);
          pushMemory(
            v,
            `第${ctx.day}天：黑盐寒流突袭营火广场，众人急忙压进 2 捆公仓木柴才勉强保住火种，人人冻得发抖。`,
          );
        }
        return {
          templateId: 'hazard_cold_snap_fire_crisis',
          title: '寒流突袭熄火危机',
          category: 'hazard',
          events: [
            {
              id: ctx.nextEventId(),
              day: ctx.day,
              kind: 'world',
              visibility: 'public',
              zone: 'campfire',
              summary:
                '【危机·寒流】黑盐冻风突袭营火广场，紧急耗柴 2 捆才护住火种，全岛微受冻伤',
              detail:
                '湿冷盐风几乎压灭炉心，若柴薪再告急，营火与求救烟柱都将不保。',
            },
          ],
          romanceShifts: [],
        };
      }

      run.granary.wood = 0;
      run.campfireLit = false;
      for (const v of living) {
        adjustStat(v, 'hp', -7);
        adjustStat(v, 'sanity', -8);
        pushMemory(
          v,
          `第${ctx.day}天：刺骨寒流扑灭了营火！公仓柴薪告罄，黑暗与湿寒吞没全岛。`,
        );
      }
      return {
        templateId: 'hazard_cold_snap_fire_crisis',
        title: '寒流突袭熄火危机',
        category: 'hazard',
        events: [
          {
            id: ctx.nextEventId(),
            day: ctx.day,
            kind: 'world',
            visibility: 'public',
            zone: 'campfire',
            summary:
              '【危机·熄火】黑盐寒流卷走最后余烬，营火彻底熄灭！全岛受寒掉血、人心惶惶',
            detail:
              '无柴可续，广场只剩冒着冷烟的焦黑木炭，必须在夜幕再临前重燃火种。',
          },
        ],
        romanceShifts: [],
      };
    },
  },

  {
    id: 'hazard_granary_damp_mold',
    title: '公仓木板受潮发霉',
    category: 'hazard',
    canTrigger: (run) => run.granary.fish >= 2 || run.granary.wood >= 2,
    weight: (_run, _living, ctx) =>
      ctx.weather === 'rain' || ctx.weather === 'fog' ? 2.2 : 1.05,
    apply: (run, living, ctx) => {
      const fishLost = Math.abs(adjustGranary(run, 'fish', -2));
      const woodLost = Math.abs(adjustGranary(run, 'wood', -1));
      const scapegoat = pickPreferZones(living, ['granary'], ctx.rng);

      for (const v of living) {
        adjustStat(v, 'sanity', v.id === scapegoat.id ? -7 : -4);
        if (v.id !== scapegoat.id) {
          adjustTrust(v, scapegoat.id, -5);
          pushMemory(
            v,
            `第${ctx.day}天：公仓铁皮棚漏湿，烂了鱼干 ${fishLost} 份、木柴 ${woodLost} 捆；有人嘀咕油布是${scapegoat.name}没盖牢。`,
          );
        }
      }
      pushMemory(
        scapegoat,
        `第${ctx.day}天：公仓受潮损毁鱼干 ${fishLost} 份与木柴 ${woodLost} 捆，众人明里暗里把失责怪到你头上。`,
      );

      return {
        templateId: 'hazard_granary_damp_mold',
        title: '公仓木板受潮发霉',
        category: 'hazard',
        events: [
          {
            id: ctx.nextEventId(),
            day: ctx.day,
            kind: 'world',
            visibility: 'public',
            zone: 'granary',
            targetId: scapegoat.id,
            targetName: scapegoat.name,
            summary: `【危机·霉变】咸雾渗入公共粮仓，毁损鱼干 ${fishLost}、木材 ${woodLost}，众人暗怪${scapegoat.name}看护不周`,
            detail:
              '铁皮棚接缝滴下的黑盐冷凝水浸烂了底层鱼干，掀开的油布边角更引发了“有人偷掀”的猜疑。',
          },
        ],
        romanceShifts: [],
      };
    },
  },

  // =========================================================================
  // 4. BOND (人性与情感催化 — 5)
  // =========================================================================
  {
    id: 'bond_storm_cave_huddle',
    title: '暴雨夜同挤避风岩洞',
    category: 'bond',
    canTrigger: (_run, living) => living.length >= 2,
    weight: (_run, living, ctx) => {
      let w = ctx.weather === 'storm' || ctx.weather === 'rain' ? 2.8 : 1.15;
      if (hasSameZonePair(living)) w += 0.8;
      return w;
    },
    apply: (_run, living, ctx) => {
      const [a, b] = pickPair(living, ctx.rng, {
        preferSameZone: true,
        preferredZones: ['forest', 'cliff'],
        preferWarm: true,
      });
      const caveZone: ZoneId =
        a.zone === 'cliff' || b.zone === 'cliff' ? 'cliff' : 'forest';
      const zoneName = ZONE_MAP[caveZone].name;

      for (const p of [a, b]) {
        adjustStat(p, 'hp', 4);
        adjustStat(p, 'sanity', 10);
      }
      adjustMutualTrust(a, b, 12);

      pushMemory(
        a,
        `第${ctx.day}天：急雨封路，你与${b.name}被迫同挤在${zoneName}的窄小避风岩洞里共披一件外套，隔着雨声能听见彼此的心跳，心里泛起难以言说的悸动。`,
      );
      pushMemory(
        b,
        `第${ctx.day}天：暴雨中你与${a.name}挤在${zoneName}的避风岩洞里相依取暖，对方的体温与克制的低语让你卸下防备、心跳加速。`,
      );

      return {
        templateId: 'bond_storm_cave_huddle',
        title: '暴雨夜同挤避风岩洞',
        category: 'bond',
        events: [
          {
            id: ctx.nextEventId(),
            day: ctx.day,
            kind: 'world',
            visibility: 'zone',
            zone: caveZone,
            actorId: a.id,
            actorName: a.name,
            targetId: b.id,
            targetName: b.name,
            summary: `【羁绊·避雨】骤雨困住归路，${a.name}与${b.name}在${zoneName}避风岩洞里并肩取暖许久，归来时眉眼间多了几分默契`,
            detail:
              '狭小岩洞外黑雨倾盆，洞内呼吸与体温近在咫尺，寒夜成了情绪最易失守的温床。',
          },
        ],
        romanceShifts: [
          {
            aId: a.id,
            bId: b.id,
            delta: 16,
            reason: '暴雨夜同挤避风岩洞，依偎取暖间心跳与体温悄然贴近',
          },
        ],
      };
    },
  },

  {
    id: 'bond_last_half_dark_chocolate',
    title: '分食最后半块旧世黑巧',
    category: 'bond',
    canTrigger: (_run, living) => living.length >= 2,
    weight: (run, living) => (hasFoodScarcity(run, living) ? 2.2 : 1.3),
    apply: (_run, living, ctx) => {
      const [giver, receiver] = pickPair(living, ctx.rng, {
        preferWarm: true,
        preferSameZone: true,
      });
      const eventZone: ZoneId = giver.zone;

      adjustStat(giver, 'hunger', 12);
      adjustStat(giver, 'sanity', 10);
      adjustStat(receiver, 'hunger', 16);
      adjustStat(receiver, 'sanity', 12);
      adjustTrust(giver, receiver.id, 8);
      adjustTrust(receiver, giver.id, 14);

      pushMemory(
        giver,
        `第${ctx.day}天：你把贴身藏了许久的最后半块旧世锡纸黑巧掰了一半递给${receiver.name}，看着对方微微发红的眼眶，你觉得这份珍藏值了。`,
      );
      pushMemory(
        receiver,
        `第${ctx.day}天：饥肠辘辘之际，${giver.name}悄悄把珍藏的最后半块旧世黑巧掰给了你；苦甜在舌尖化开，你对${giver.name}动了真情。`,
      );

      return {
        templateId: 'bond_last_half_dark_chocolate',
        title: '分食最后半块旧世黑巧',
        category: 'bond',
        events: [
          {
            id: ctx.nextEventId(),
            day: ctx.day,
            kind: 'world',
            visibility: 'zone',
            zone: eventZone,
            actorId: giver.id,
            actorName: giver.name,
            targetId: receiver.id,
            targetName: receiver.name,
            summary: `【羁绊·私赠】${giver.name}在${ZONE_MAP[eventZone].name}悄悄掰开珍藏的最后半块旧世黑巧，与${receiver.name}分食`,
            detail:
              '锡纸里早已微微发软的旧世可可香，在饥荒孤岛上胜过千言万语。',
          },
        ],
        romanceShifts: [
          {
            aId: giver.id,
            bId: receiver.id,
            delta: 13,
            reason: '在饥荒孤岛上悄悄分食珍藏的最后半块旧世黑巧',
          },
        ],
      };
    },
  },

  {
    id: 'bond_moonlit_reef_confession',
    title: '月下礁石互诉旧事',
    category: 'bond',
    canTrigger: (_run, living) => living.length >= 2,
    weight: (_run, _living, ctx) =>
      ctx.weather === 'sunny' ||
      ctx.weather === 'cloudy' ||
      ctx.weather === 'blood_moon'
        ? 1.7
        : 1.0,
    apply: (_run, living, ctx) => {
      const [a, b] = pickPair(living, ctx.rng, {
        preferredZones: ['shore', 'cliff'],
        preferWarm: true,
      });

      for (const p of [a, b]) {
        adjustStat(p, 'sanity', 14);
      }
      adjustMutualTrust(a, b, 10);

      pushMemory(
        a,
        `第${ctx.day}天：失眠的深夜你与${b.name}在东岸月下黑礁偶遇，彼此卸下白日的防备，聊起灰潮前的旧人与登上40号船的隐秘理由，心意骤然拉近。`,
      );
      pushMemory(
        b,
        `第${ctx.day}天：月色照在东岸黑礁上，你向${a.name}吐露了灰潮前的遗憾与心事，也第一次看清对方冷硬外壳下的温柔。`,
      );

      return {
        templateId: 'bond_moonlit_reef_confession',
        title: '月下礁石互诉旧事',
        category: 'bond',
        events: [
          {
            id: ctx.nextEventId(),
            day: ctx.day,
            kind: 'world',
            visibility: 'zone',
            zone: 'shore',
            actorId: a.id,
            actorName: a.name,
            targetId: b.id,
            targetName: b.name,
            summary: `【羁绊·夜话】月下退潮的东岸礁石旁，${a.name}与${b.name}彻夜长谈灰潮旧事，彼此心防悄然融化`,
            detail:
              '海风微咸，两人少见地没有谈粮仓与公投，只谈起如果熬过第四十天想去往哪里。',
          },
        ],
        romanceShifts: [
          {
            aId: a.id,
            bId: b.id,
            delta: 11,
            reason: '月下黑礁卸下心防，互诉灰潮前的旧事与秘密',
          },
        ],
        };
    },
  },

  {
    id: 'bond_campfire_lost_keepsake',
    title: '营火边遗落的贴身信物',
    category: 'bond',
    canTrigger: (_run, living) => living.length >= 2,
    weight: () => 1.45,
    apply: (_run, living, ctx) => {
      const [owner, finder] = pickPair(living, ctx.rng, { preferWarm: true });
      const bystanders = living.filter(
        (v) => v.id !== owner.id && v.id !== finder.id,
      );
      const jealousWitness =
        bystanders.length > 0
          ? [...bystanders].sort(
              (x, y) =>
                Math.max(x.trust[owner.id] ?? 0, x.trust[finder.id] ?? 0) -
                Math.max(y.trust[owner.id] ?? 0, y.trust[finder.id] ?? 0),
            )[bystanders.length - 1]
          : undefined;

      adjustStat(owner, 'sanity', 7);
      adjustStat(finder, 'sanity', 7);
      adjustMutualTrust(owner, finder, 9);

      const romanceShifts: RomanceShift[] = [
        {
          aId: owner.id,
          bId: finder.id,
          delta: 10,
          reason: '营火边归还贴身旧世信物，指尖相触间暗生暧昧',
        },
      ];

      pushMemory(
        owner,
        `第${ctx.day}天：你遗落在营火灰堆旁的红绳盐晶信物被${finder.name}小心擦净归还，交还时对方指尖停留了一瞬，气氛莫名发烫。`,
      );
      pushMemory(
        finder,
        `第${ctx.day}天：你在营火边拾起${owner.name}的贴身信物并悄悄物归原主，四目相对时能察觉对方眼里藏不住的悸动。`,
      );

      let witnessClause = '';
      if (jealousWitness) {
        adjustStat(jealousWitness, 'sanity', -5);
        adjustTrust(jealousWitness, finder.id, -7);
        witnessClause = `；这一幕恰被不远处的${jealousWitness.name}撞见，平添几分醋意与波澜`;
        pushMemory(
          jealousWitness,
          `第${ctx.day}天：你亲眼撞见${finder.name}在营火边把贴身信物亲手戴回/递还给${owner.name}，两人眉眼暧昧，让你心里莫名堵得发酸。`,
        );
        if ((jealousWitness.trust[owner.id] ?? 0) >= 10) {
          romanceShifts.push({
            aId: jealousWitness.id,
            bId: owner.id,
            delta: -4,
            reason: '撞见贴身信物暧昧归还而心生醋意与疏离',
          });
        }
      }

      return {
        templateId: 'bond_campfire_lost_keepsake',
        title: '营火边遗落的贴身信物',
        category: 'bond',
        events: [
          {
            id: ctx.nextEventId(),
            day: ctx.day,
            kind: 'world',
            visibility: 'public',
            zone: 'campfire',
            actorId: finder.id,
            actorName: finder.name,
            targetId: owner.id,
            targetName: owner.name,
            summary: `【羁绊·信物】${finder.name}在营火边拾起并归还了${owner.name}的贴身信物，两人神色暧昧${witnessClause}`,
            detail:
              '半枚系着褪色红绳的旧世船票徽章失而复得，营火边的眼神交错很快成了暗涌的话题。',
          },
        ],
        romanceShifts,
      };
    },
  },

  {
    id: 'bond_fermented_brew_truth',
    title: '醉酒残醪吐真言',
    category: 'bond',
    canTrigger: (_run, living) => living.length >= 2,
    weight: (_run, _living, ctx) => (ctx.day >= 2 ? 1.55 : 1.05),
    apply: (_run, living, ctx) => {
      const [speaker, crush] = pickPair(living, ctx.rng, { preferWarm: true });
      const crushTrust = crush.trust[speaker.id] ?? 0;
      const mutualWarm = crushTrust >= -10;

      adjustStat(speaker, 'sanity', 6);
      adjustStat(crush, 'sanity', mutualWarm ? 8 : 3);

      const romanceDelta = mutualWarm ? 14 : 7;
      if (mutualWarm) {
        adjustMutualTrust(speaker, crush, 9);
      } else {
        adjustTrust(speaker, crush.id, 4);
        adjustTrust(crush, speaker.id, 5);
      }

      pushMemory(
        speaker,
        `第${ctx.day}天：你喝了几口从 39 号船摸出的发酵果醪，借着醉意竟对着${crush.name}吐露了暗藏已久的好感与心事，醒来耳根发烫。`,
      );
      pushMemory(
        crush,
        mutualWarm
          ? `第${ctx.day}天：微醺的${speaker.name}借着营火红光红着眼向你吐露了藏在心底的倾慕与秘密，令你心头剧烈一震。`
          : `第${ctx.day}天：平日防备极重的${speaker.name}竟在醉酒后脱口承认暗中在意你，虽让你措手不及，却也动摇了原有的敌意。`,
      );

      const listeners = living.filter(
        (v) => v.id !== speaker.id && v.id !== crush.id,
      );
      for (const l of listeners) {
        if (l.zone === 'campfire' || ctx.rng() < 0.45) {
          pushMemory(
            l,
            `第${ctx.day}天：你隐约听见醉酒的${speaker.name}在营火边向${crush.name}吐露了暗藏的情意与旧秘，这岛上看来藏着不少儿女私情。`,
          );
        }
      }

      return {
        templateId: 'bond_fermented_brew_truth',
        title: '醉酒残醪吐真言',
        category: 'bond',
        events: [
          {
            id: ctx.nextEventId(),
            day: ctx.day,
            kind: 'world',
            visibility: 'public',
            zone: 'campfire',
            actorId: speaker.id,
            actorName: speaker.name,
            targetId: crush.id,
            targetName: crush.name,
            summary: `【羁绊·醉语】${speaker.name}饮下半壶 39 号船发酵残醪，微醺之下向${crush.name}吐露了暗藏的心意与旧秘`,
            detail: mutualWarm
              ? '酸涩劣酒冲破了平日的冷静伪装，营火噼啪作响间，两人之间的关系彻底不再只是普通同伴。'
              : '一句意料之外的醉后真言让原本紧张的气氛骤然凝固，却也撕开了一道微妙的缝隙。',
          },
        ],
        romanceShifts: [
          {
            aId: speaker.id,
            bId: crush.id,
            delta: romanceDelta,
            reason: mutualWarm
              ? '借着39号船残醪微醺吐真言，挑破暗藏已久的倾慕与秘密'
              : '微醺之下脱口道出克制已久的暗中好感，令关系骤起波澜',
          },
        ],
      };
    },
  },
];

export const RANDOM_EVENT_CATALOG: ReadonlyArray<{
  id: string;
  title: string;
  category: RandomEventOutcome['category'];
}> = RANDOM_EVENT_TEMPLATES.map((t) => ({
  id: t.id,
  title: t.title,
  category: t.category,
}));

export function rollDailyRandomEvent(
  run: GameRun,
  ctx: DailyRandomEventContext,
): RandomEventOutcome | null {
  const living = run.villagers.filter((v) => v.alive && !v.exiled);
  if (living.length === 0) return null;

  // Base 56% daily trigger probability; nudged up to 65% under harsh weather or scarcity.
  let triggerChance = 0.56;
  if (isHarshWeather(ctx.weather)) {
    triggerChance += 0.05;
  }
  if (hasFoodScarcity(run, living) || hasWaterScarcity(run, living)) {
    triggerChance += 0.04;
  }
  triggerChance = clamp(triggerChance, 0.5, 0.65);

  if (ctx.rng() > triggerChance) {
    return null;
  }

  const recentSet = new Set((ctx.recentTemplateIds ?? []).slice(-5));
  const eligible = RANDOM_EVENT_TEMPLATES.filter(
    (t) => !t.canTrigger || t.canTrigger(run, living, ctx),
  );
  if (eligible.length === 0) return null;

  const nonRecent = eligible.filter((t) => !recentSet.has(t.id));
  const pool = nonRecent.length > 0 ? nonRecent : eligible;

  const weighted = pool.map((template) => ({
    template,
    weight: Math.max(0.05, template.weight(run, living, ctx)),
  }));
  const totalWeight = weighted.reduce((sum, item) => sum + item.weight, 0);

  let roll = ctx.rng() * totalWeight;
  let chosen = weighted[weighted.length - 1].template;
  for (const item of weighted) {
    roll -= item.weight;
    if (roll <= 0) {
      chosen = item.template;
      break;
    }
  }

  return chosen.apply(run, living, ctx);
}
