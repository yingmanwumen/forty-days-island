import type {
  ArtifactEffectType,
  ConditionType,
  DayEvent,
  GameRun,
  GodIntervention,
  IslandArtifact,
  LegendEntry,
  VillagerCondition,
  VillagerDecision,
  VillagerState,
  WeatherType,
  ZoneId,
} from '../shared/types.js';
import { getWorldZone, hasWorldMutator } from '../shared/worldGen.js';
import { formatEraName } from './mythic.js';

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
): void {
  const next = Math.round(v[field] + delta);
  if (field === 'hp' && v.hp > 0 && delta < 0) {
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

function addLoverLink(a: VillagerState, b: VillagerState): void {
  a.loverIds ??= [];
  b.loverIds ??= [];
  if (!a.loverIds.includes(b.id)) a.loverIds.push(b.id);
  if (!b.loverIds.includes(a.id)) b.loverIds.push(a.id);
}

function removeLoverLink(a: VillagerState, b: VillagerState): void {
  a.loverIds = (a.loverIds ?? []).filter((id) => id !== b.id);
  b.loverIds = (b.loverIds ?? []).filter((id) => id !== a.id);
}

function hasCondition(v: VillagerState, type: ConditionType): boolean {
  return (v.conditions ?? []).some((c) => c.type === type);
}

function addOrUpdateCondition(
  v: VillagerState,
  condition: VillagerCondition,
): void {
  v.conditions ??= [];
  const idx = v.conditions.findIndex((c) => c.type === condition.type);
  if (idx >= 0) {
    v.conditions[idx] = { ...v.conditions[idx], ...condition };
  } else {
    v.conditions.push(condition);
  }
}

function removeCondition(v: VillagerState, type: ConditionType): void {
  if (!v.conditions) return;
  v.conditions = v.conditions.filter((c) => c.type !== type);
}

function hasActiveStructure(
  run: GameRun,
  type: 'shelter' | 'watchtower',
): boolean {
  return (run.structures ?? []).some((s) => s.type === type && s.durability > 0);
}

function findHeldArtifactEffect(
  run: GameRun,
  villagerId: string,
  effect: ArtifactEffectType,
): IslandArtifact | undefined {
  return (run.artifacts ?? []).find(
    (a) => a.holderId === villagerId && a.effectType === effect,
  );
}

function deterministicRange(
  seed: number,
  a: number,
  b: number,
  min: number,
  max: number,
): number {
  let h = (Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) + Math.imul(a + 17, 0xc2b2ae35) + Math.imul(b + 31, 0x27d4eb2d)) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12;
  const span = Math.max(1, max - min + 1);
  return min + (h % span);
}

function resolvePregnancyCarrier(
  a: VillagerState,
  b: VillagerState,
  rng: () => number,
): { carrier: VillagerState; partner: VillagerState } | null {
  if (a.pregnantBy || b.pregnantBy) return null;
  const gA = a.gender;
  const gB = b.gender;

  // Same-sex male-male or female-female pairs cannot conceive naturally.
  if ((gA === '男' && gB === '男') || (gA === '女' && gB === '女')) {
    return null;
  }
  if (gA === '女' && gB !== '女') {
    return { carrier: a, partner: b };
  }
  if (gB === '女' && gA !== '女') {
    return { carrier: b, partner: a };
  }
  // At least one side is '非二元' or unspecified gender.
  if (gA === '男' && gB !== '男') {
    return { carrier: b, partner: a };
  }
  if (gB === '男' && gA !== '男') {
    return { carrier: a, partner: b };
  }
  return rng() < 0.5
    ? { carrier: a, partner: b }
    : { carrier: b, partner: a };
}

export function ensureRomanceState(run: GameRun): void {
  run.structures ??= [];
  run.artifacts ??= [];
  run.factions ??= [];
  run.legends ??= [];

  for (const v of run.villagers) {
    v.romance ??= {};
    v.loverIds ??= [];
    v.conditions ??= [];
    v.artifactIds ??= [];

    for (const peer of run.villagers) {
      if (peer.id !== v.id) {
        v.romance[peer.id] = clamp(
          Math.round(v.romance[peer.id] ?? 0),
          -100,
          100,
        );
      }
    }

    v.stats.flirtsCount =
      typeof v.stats.flirtsCount === 'number' ? v.stats.flirtsCount : 0;
    v.stats.intimaciesCount =
      typeof v.stats.intimaciesCount === 'number' ? v.stats.intimaciesCount : 0;
    v.stats.affairsCount =
      typeof v.stats.affairsCount === 'number' ? v.stats.affairsCount : 0;
    v.stats.marriagesCount =
      typeof v.stats.marriagesCount === 'number' ? v.stats.marriagesCount : 0;
    v.stats.heartbreaksCount =
      typeof v.stats.heartbreaksCount === 'number'
        ? v.stats.heartbreaksCount
        : 0;
    v.stats.buildsCount =
      typeof v.stats.buildsCount === 'number' ? v.stats.buildsCount : 0;
    v.stats.explorationsCount =
      typeof v.stats.explorationsCount === 'number'
        ? v.stats.explorationsCount
        : 0;
    v.stats.healsCount =
      typeof v.stats.healsCount === 'number' ? v.stats.healsCount : 0;
    v.stats.ritualsCount =
      typeof v.stats.ritualsCount === 'number' ? v.stats.ritualsCount : 0;
  }
}

export function adjustRomance(
  a: VillagerState,
  b: VillagerState,
  deltaAtoB: number,
  deltaBtoA?: number,
): void {
  if (a.id === b.id) return;
  a.romance ??= {};
  b.romance ??= {};

  const dAB = Math.round(deltaAtoB);
  const dBA = Math.round(deltaBtoA ?? deltaAtoB);

  if (dAB !== 0) {
    a.romance[b.id] = clamp((a.romance[b.id] ?? 0) + dAB, -100, 100);
  }
  if (dBA !== 0) {
    b.romance[a.id] = clamp((b.romance[a.id] ?? 0) + dBA, -100, 100);
  }
}

export function applyRomanceShifts(
  run: GameRun,
  shifts: Array<{ aId: string; bId: string; delta: number; reason: string }>,
): void {
  if (!shifts || shifts.length === 0) return;
  ensureRomanceState(run);
  const byId = new Map(run.villagers.map((v) => [v.id, v]));
  const dayLabel = Math.max(1, run.currentDay || 1);

  for (const shift of shifts) {
    const a = byId.get(shift.aId);
    const b = byId.get(shift.bId);
    if (!a || !b || a.id === b.id || !shift.delta) continue;

    const delta = Math.round(shift.delta);
    adjustRomance(a, b, delta, delta);

    const sign = delta > 0 ? `+${delta}` : `${delta}`;
    if (delta > 0) {
      pushMemory(
        a,
        `第${dayLabel}天：因「${shift.reason}」，你对${b.name}暗生悸动（心动 ${sign}）。`,
      );
      pushMemory(
        b,
        `第${dayLabel}天：因「${shift.reason}」，你对${a.name}心弦微颤（心动 ${sign}）。`,
      );
    } else {
      pushMemory(
        a,
        `第${dayLabel}天：因「${shift.reason}」，你对${b.name}添了一丝冷意与酸涩（心动 ${sign}）。`,
      );
      pushMemory(
        b,
        `第${dayLabel}天：因「${shift.reason}」，你与${a.name}之间多了几分疏离（心动 ${sign}）。`,
      );
    }
  }
}

export function resolveRomanceAction(ctx: {
  run: GameRun;
  day: number;
  weather: WeatherType;
  actor: VillagerState;
  decision: VillagerDecision;
  rng: () => number;
  nextEventId: () => string;
  nextLegendId: () => string;
}): { handled: boolean; events: DayEvent[]; legends: LegendEntry[] } {
  const { run, day, weather, actor, decision, rng, nextEventId, nextLegendId } =
    ctx;

  if (
    decision.action !== 'flirt' &&
    decision.action !== 'intimate' &&
    decision.action !== 'marry' &&
    decision.action !== 'breakup'
  ) {
    return { handled: false, events: [], legends: [] };
  }

  ensureRomanceState(run);
  const events: DayEvent[] = [];
  const legends: LegendEntry[] = [];
  const living = run.villagers.filter((v) => v.alive && !v.exiled);
  const target = decision.targetVillagerId
    ? living.find(
        (v) => v.id === decision.targetVillagerId && v.id !== actor.id,
      )
    : undefined;

  if (!target) {
    const zName = getWorldZone(run.world, actor.zone).name;
    actor.lastActionSummary = `在${zName}独自排遣翻涌的心绪`;
    adjustStat(actor, 'sanity', -2);
    pushMemory(
      actor,
      `第${day}天：你在${zName}徘徊张望，心头翻涌着无处安放的躁动，终究没寻见想见的那个人。`,
    );
    events.push({
      id: nextEventId(),
      day,
      kind: 'romance',
      visibility: 'zone',
      zone: actor.zone,
      actorId: actor.id,
      actorName: actor.name,
      summary: `${actor.name}在${zName}独自低叹，满腹情愫无处倾诉`,
      innerThought: decision.innerThought,
    });
    return { handled: true, events, legends };
  }

  const line = (decision.privateWhisper || decision.publicSpeech || '').trim();

  // =========================================================================
  // 1. FLIRT (调情示爱)
  // =========================================================================
  if (decision.action === 'flirt') {
    actor.zone = target.zone;
    const zName = getWorldZone(run.world, actor.zone).name;
    actor.stats.flirtsCount = (actor.stats.flirtsCount ?? 0) + 1;

    const targetRom = target.romance?.[actor.id] ?? 0;
    const mistActive = run.aphrodisiacNightDay === day;

    if (targetRom < -20 && !mistActive) {
      adjustRomance(actor, target, -7, -9);
      adjustTrust(target, actor.id, -5);
      adjustStat(actor, 'sanity', -4);
      actor.lastActionSummary = `在${zName}向${target.name}调情示好却惨遭冷遇`;

      pushMemory(
        actor,
        `第${day}天：你在${zName}刻意贴近${target.name}示好，却只换来冰冷一瞥与毫不留情的疏离。`,
      );
      pushMemory(
        target,
        `第${day}天：${actor.name}竟在${zName}对你轻佻撩拨，令你心生反感、当场冷脸回绝。`,
      );

      events.push({
        id: nextEventId(),
        day,
        kind: 'romance',
        visibility: 'zone',
        zone: actor.zone,
        actorId: actor.id,
        actorName: actor.name,
        targetId: target.id,
        targetName: target.name,
        summary: `${actor.name}在${zName}向${target.name}低声调情，却被冷漠推开`,
        detail: line || '潮风吹散了试探的话音，两人之间更添几分寒意。',
        innerThought: decision.innerThought,
      });
      return { handled: true, events, legends };
    }

    const auraBonus = findHeldArtifactEffect(run, actor.id, 'romance_aura')
      ? 4
      : 0;
    const mistBonus = mistActive ? 5 : 0;
    const deltaAtoB = 8 + Math.floor(rng() * 7);
    const deltaBtoA = 10 + Math.floor(rng() * 7) + auraBonus + mistBonus;

    adjustRomance(actor, target, deltaAtoB, deltaBtoA);
    adjustTrust(actor, target.id, 4);
    adjustTrust(target, actor.id, 4);
    adjustStat(actor, 'sanity', 4);
    adjustStat(target, 'sanity', 4);

    if ((target.romance?.[actor.id] ?? 0) >= 28) {
      actor.mood = 'smitten';
    }
    actor.lastActionSummary = `在${zName}向${target.name}低语调情，暧昧升温`;

    const spokenDetail =
      line ||
      `「在这座随时会吞人的黑礁上，唯有看着你时，我才觉得自己还活着。」`;

    pushMemory(
      actor,
      `第${day}天：你在${zName}借着昏光向${target.name}低声调情，对方呼吸微滞却未避开，暧昧在指尖悄然蔓延。`,
    );
    pushMemory(
      target,
      `第${day}天：${actor.name}在${zName}贴近你耳畔吐露撩人私语：「${spokenDetail}」，让你心头泛起难以平复的滚烫波澜。`,
    );

    events.push({
      id: nextEventId(),
      day,
      kind: 'romance',
      visibility: 'zone',
      zone: actor.zone,
      actorId: actor.id,
      actorName: actor.name,
      targetId: target.id,
      targetName: target.name,
      summary: `${actor.name}在${zName}向${target.name}低语示爱，空气骤然发烫`,
      detail: spokenDetail,
      innerThought: decision.innerThought,
    });

    // Check jealous spouses or lovers present in the same zone.
    const peersInZone = living.filter(
      (v) =>
        v.zone === actor.zone && v.id !== actor.id && v.id !== target.id,
    );
    for (const peer of peersInZone) {
      const boundToActor =
        actor.spouseId === peer.id || (actor.loverIds ?? []).includes(peer.id);
      const boundToTarget =
        target.spouseId === peer.id ||
        (target.loverIds ?? []).includes(peer.id);
      if (!boundToActor && !boundToTarget) continue;

      if (boundToActor) {
        adjustTrust(peer, actor.id, -12);
        adjustRomance(peer, actor, -8, 0);
        adjustTrust(peer, target.id, -8);
      }
      if (boundToTarget) {
        adjustTrust(peer, target.id, -12);
        adjustRomance(peer, target, -8, 0);
        adjustTrust(peer, actor.id, -8);
      }
      adjustStat(peer, 'sanity', -6);

      pushMemory(
        peer,
        `第${day}天：【醋意暗涌】你在${zName}亲眼看见${actor.name}与${target.name}眉来眼去、举止越界，心口像吞了冷盐般发酸发冷！`,
      );
      events.push({
        id: nextEventId(),
        day,
        kind: 'romance',
        visibility: 'zone',
        zone: actor.zone,
        actorId: peer.id,
        actorName: peer.name,
        targetId: boundToActor ? actor.id : target.id,
        targetName: boundToActor ? actor.name : target.name,
        summary: `醋意暗涌！${peer.name}在${zName}撞见${actor.name}与${target.name}暧昧调情，眼神骤冷`,
      });
    }

    return { handled: true, events, legends };
  }

  // =========================================================================
  // 2. INTIMATE (私会缠绵 / 性爱)
  // =========================================================================
  if (decision.action === 'intimate') {
    const targetAffection = target.romance?.[actor.id] ?? 0;
    const auraArtifact = findHeldArtifactEffect(run, actor.id, 'romance_aura');
    const mistActive = run.aphrodisiacNightDay === day;
    const willing =
      targetAffection >= 16 ||
      (target.loverIds ?? []).includes(actor.id) ||
      target.spouseId === actor.id ||
      mistActive ||
      Boolean(auraArtifact);

    if (!willing) {
      actor.zone = target.zone;
      const zName = getWorldZone(run.world, actor.zone).name;
      adjustRomance(actor, target, -16, -16);
      adjustTrust(actor, target.id, -10);
      adjustTrust(target, actor.id, -12);
      adjustStat(actor, 'sanity', -8);
      actor.mood = 'heartbroken';
      actor.lastActionSummary = `在${zName}试图与${target.name}越界私会却遭断然推开`;

      pushMemory(
        actor,
        `第${day}天：你在${zName}按捺不住冲动靠近${target.name}，却被对方用力推开；屈辱与失落像潮水般淹没了你。`,
      );
      pushMemory(
        target,
        `第${day}天：${actor.name}在${zName}企图强行亲近缠绵，被你当场推拒喝止，你对其戒心大增。`,
      );

      events.push({
        id: nextEventId(),
        day,
        kind: 'romance',
        visibility: 'zone',
        zone: actor.zone,
        actorId: actor.id,
        actorName: actor.name,
        targetId: target.id,
        targetName: target.name,
        summary: `${actor.name}在${zName}试图与${target.name}越界私会，却被断然推开`,
        detail:
          line ||
          '压抑过久的情欲撞上冷硬的防线，只留下尴尬急促的喘息与裂痕。',
        innerThought: decision.innerThought,
      });
      return { handled: true, events, legends };
    }

    // Choose tryst zone: prefer quiet landmark if coming from campfire.
    let trystZone: ZoneId = target.zone;
    if (
      trystZone === 'campfire' &&
      decision.moveTo !== 'campfire' &&
      getWorldZone(run.world, decision.moveTo).privacy >
        getWorldZone(run.world, trystZone).privacy
    ) {
      trystZone = decision.moveTo;
    }
    actor.zone = trystZone;
    target.zone = trystZone;
    const trystZoneDef = getWorldZone(run.world, trystZone);

    // Intimacy resolution: tension, relief, bond surge.
    const romA = 18 + Math.floor(rng() * 8);
    const romB = 18 + Math.floor(rng() * 8);
    adjustStat(actor, 'sanity', 15);
    adjustStat(target, 'sanity', 15);
    adjustStat(actor, 'hp', 7);
    adjustStat(target, 'hp', 7);
    adjustRomance(actor, target, romA, romB);
    adjustTrust(actor, target.id, 8);
    adjustTrust(target, actor.id, 8);
    actor.mood = 'smitten';
    target.mood = 'smitten';
    addLoverLink(actor, target);
    actor.lastIntimacyDay = day;
    target.lastIntimacyDay = day;
    actor.stats.intimaciesCount = (actor.stats.intimaciesCount ?? 0) + 1;
    target.stats.intimaciesCount = (target.stats.intimaciesCount ?? 0) + 1;
    actor.lastActionSummary = `在${trystZoneDef.name}与${target.name}隐秘私会缠绵`;

    const actorHasOtherSpouse = Boolean(
      actor.spouseId && actor.spouseId !== target.id,
    );
    const targetHasOtherSpouse = Boolean(
      target.spouseId && target.spouseId !== actor.id,
    );
    const isAffair = actorHasOtherSpouse || targetHasOtherSpouse;
    if (actorHasOtherSpouse) {
      actor.stats.affairsCount = (actor.stats.affairsCount ?? 0) + 1;
    }
    if (targetHasOtherSpouse) {
      target.stats.affairsCount = (target.stats.affairsCount ?? 0) + 1;
    }

    const romanticScene =
      line ||
      `海风卷着咸湿夜雾扑打在${trystZoneDef.name}外，压抑多日的孤独与饥渴终于失控——衣襟摩挲、急促喘息与滚烫体温在暗影深处交缠，荒岛的恐惧被短暂烧成了余烬。`;

    pushMemory(
      actor,
      `第${day}天：你在${trystZoneDef.name}暗影里与${target.name}彻底越界缠绵，滚烫体温驱散了多日寒意与惶恐${isAffair ? '（明知背弃婚约，却愈发沉溺）' : ''}。`,
    );
    pushMemory(
      target,
      `第${day}天：你在${trystZoneDef.name}与${actor.name}抵死相拥缠绵，克制在喘息间彻底崩塌${isAffair ? '，背德的秘密在骨血里发烫' : '，心神久违地得到抚慰'}。`,
    );

    // Pillow talk secret leak (35% chance).
    if (rng() < 0.35) {
      const speaker = rng() < 0.5 ? actor : target;
      const listener = speaker.id === actor.id ? target : actor;
      const recentRumor =
        run.rumors.length > 0
          ? run.rumors[Math.floor(rng() * run.rumors.length)]
          : undefined;
      const leakedSecret = recentRumor
        ? `关于「${recentRumor.text}」的隐情`
        : `自己真正的执念——「${speaker.secretGoal}」`;
      pushMemory(
        listener,
        `第${day}天：【枕边泄密】余韵未散时，${speaker.name}在你耳畔失守低语，无意间吐露了${leakedSecret}。`,
      );
    }

    // Salt fever intimate contagion (75% chance).
    const actorSick = hasCondition(actor, 'salt_fever');
    const targetSick = hasCondition(target, 'salt_fever');
    if (actorSick && !targetSick && rng() < 0.75) {
      addOrUpdateCondition(target, {
        type: 'salt_fever',
        label: '黑盐热',
        sinceDay: day,
        severity: 1,
        sourceId: actor.id,
        detail: `与${actor.name}亲密接触后染上高热咳盐`,
      });
      pushMemory(
        target,
        `第${day}天：缠绵过后你喉头发咸、额角滚烫——你从${actor.name}身上染上了「黑盐热」！`,
      );
      events.push({
        id: nextEventId(),
        day,
        kind: 'disease',
        visibility: 'secret',
        zone: trystZone,
        actorId: target.id,
        actorName: target.name,
        summary: `暗中传染：${target.name}在亲密接触后悄然染上了「黑盐热」`,
      });
    } else if (targetSick && !actorSick && rng() < 0.75) {
      addOrUpdateCondition(actor, {
        type: 'salt_fever',
        label: '黑盐热',
        sinceDay: day,
        severity: 1,
        sourceId: target.id,
        detail: `与${target.name}亲密接触后染上高热咳盐`,
      });
      pushMemory(
        actor,
        `第${day}天：私会结束后你浑身发冷、唇间泛起盐霜——你从${target.name}身上染上了「黑盐热」！`,
      );
      events.push({
        id: nextEventId(),
        day,
        kind: 'disease',
        visibility: 'secret',
        zone: trystZone,
        actorId: actor.id,
        actorName: actor.name,
        summary: `暗中传染：${actor.name}在亲密接触后悄然染上了「黑盐热」`,
      });
    }

    // Privacy & caught-in-the-act roll.
    const witnessesInZone = living.filter(
      (v) => v.zone === trystZone && v.id !== actor.id && v.id !== target.id,
    );
    const betrayedSpouses = living.filter(
      (v) =>
        (actorHasOtherSpouse && v.id === actor.spouseId) ||
        (targetHasOtherSpouse && v.id === target.spouseId),
    );
    const spouseWitness = witnessesInZone.find((w) =>
      betrayedSpouses.some((s) => s.id === w.id),
    );

    let exposeRisk =
      clamp((100 - trystZoneDef.privacy) / 100, 0.04, 0.95) * 0.48 +
      witnessesInZone.length * 0.26;
    if (hasActiveStructure(run, 'shelter')) exposeRisk -= 0.28;
    if (hasActiveStructure(run, 'watchtower')) exposeRisk += 0.22;
    if (weather === 'fog') exposeRisk -= 0.2;
    if (hasWorldMutator(run.world, 'whispering_caves')) exposeRisk += 0.18;
    if (
      findHeldArtifactEffect(run, actor.id, 'stealth') ||
      findHeldArtifactEffect(run, target.id, 'stealth')
    ) {
      exposeRisk -= 0.18;
    }
    exposeRisk = clamp(exposeRisk, 0.02, 0.96);

    const remoteLookoutPossible =
      living.length >= 3 &&
      (hasActiveStructure(run, 'watchtower') ||
        hasWorldMutator(run.world, 'whispering_caves'));

    const caught =
      Boolean(spouseWitness) ||
      (witnessesInZone.length > 0 && rng() < exposeRisk) ||
      (witnessesInZone.length === 0 &&
        remoteLookoutPossible &&
        rng() < exposeRisk * 0.55);

    if (!caught) {
      events.push({
        id: nextEventId(),
        day,
        kind: 'romance',
        visibility: 'secret',
        zone: trystZone,
        actorId: actor.id,
        actorName: actor.name,
        targetId: target.id,
        targetName: target.name,
        summary: `【隐秘私会】${actor.name}与${target.name}在${trystZoneDef.name}暗影深处缠绵良久（无人察觉）`,
        detail: romanticScene,
        innerThought: decision.innerThought,
      });
    } else {
      const otherLiving = living.filter(
        (v) => v.id !== actor.id && v.id !== target.id,
      );
      const primaryWitness =
        spouseWitness ??
        witnessesInZone[0] ??
        otherLiving[Math.floor(rng() * otherLiving.length)];
      const isPublicScandal =
        Boolean(spouseWitness) || witnessesInZone.length >= 2;

      if (isAffair) {
        events.push({
          id: nextEventId(),
          day,
          kind: 'scandal',
          visibility: isPublicScandal ? 'public' : 'zone',
          zone: trystZone,
          actorId: actor.id,
          actorName: actor.name,
          targetId: target.id,
          targetName: target.name,
          summary: spouseWitness
            ? `【捉奸修罗场】${spouseWitness.name}在${trystZoneDef.name}当场撞破${actor.name}与${target.name}背盟偷情！`
            : `【婚外丑闻】${primaryWitness ? primaryWitness.name : '旁人'}在${trystZoneDef.name}撞破${actor.name}与${target.name}私通缠绵！`,
          detail: romanticScene,
          innerThought: decision.innerThought,
        });

        if (isPublicScandal || spouseWitness) {
          for (const spouse of betrayedSpouses) {
            const cheater = spouse.id === actor.spouseId ? actor : target;
            const thirdParty = cheater.id === actor.id ? target : actor;
            adjustTrust(spouse, cheater.id, -45);
            adjustRomance(spouse, cheater, -65, -20);
            adjustTrust(spouse, thirdParty.id, -32);
            adjustStat(spouse, 'sanity', -18);
            spouse.mood = 'heartbroken';
            spouse.stats.heartbreaksCount =
              (spouse.stats.heartbreaksCount ?? 0) + 1;

            pushMemory(
              spouse,
              `第${day}天：【奇耻大辱】你的伴侣${cheater.name}竟背着誓约在${trystZoneDef.name}与${thirdParty.name}私通缠绵，当场败露！`,
            );
          }

          for (const peer of living) {
            if (
              peer.id !== actor.id &&
              peer.id !== target.id &&
              !betrayedSpouses.some((s) => s.id === peer.id)
            ) {
              pushMemory(
                peer,
                `第${day}天：全岛轰动！${actor.name}与${target.name}在${trystZoneDef.name}背盟偷情被当场撞破，誓约碎了一地。`,
              );
            }
          }

          legends.push({
            id: nextLegendId(),
            day,
            eraName: formatEraName(run.era),
            title: '荒礁捉奸录',
            chronicle: `第 ${day} 日，${actor.name}与${target.name}在${trystZoneDef.name}背弃篝火婚约私通缠绵，遭${spouseWitness ? `伴侣${spouseWitness.name}` : '众人'}当场撞破，孤岛骤起修罗场。`,
            tone: 'scandal',
          });
        } else if (primaryWitness) {
          adjustTrust(primaryWitness, actor.id, -8);
          adjustTrust(primaryWitness, target.id, -8);
          pushMemory(
            primaryWitness,
            `第${day}天：【勒索级把柄】你在${trystZoneDef.name}暗处撞破了${actor.name}与${target.name}背着配偶私通缠绵，此事若捅到营火广场必将天翻地覆！`,
          );
        }
      } else {
        events.push({
          id: nextEventId(),
          day,
          kind: 'romance',
          visibility: isPublicScandal ? 'public' : 'zone',
          zone: trystZone,
          actorId: actor.id,
          actorName: actor.name,
          targetId: target.id,
          targetName: target.name,
          summary: `【秘恋撞破】${primaryWitness ? primaryWitness.name : '旁人'}在${trystZoneDef.name}无意撞见${actor.name}与${target.name}拥吻缠绵，二人私情藏不住了`,
          detail: romanticScene,
          innerThought: decision.innerThought,
        });
        if (primaryWitness) {
          pushMemory(
            primaryWitness,
            `第${day}天：你在${trystZoneDef.name}无意撞见${actor.name}与${target.name}私会缠绵，衣衫凌乱，两人显然早已暗通款曲。`,
          );
        }
      }
    }

    // Pregnancy spark (孕育火种).
    const pregPair = resolvePregnancyCarrier(actor, target, rng);
    const conceived =
      pregPair !== null &&
      (rng() < 0.24 || (mistActive && rng() < 0.45));
    if (pregPair && conceived) {
      const { carrier, partner } = pregPair;
      const secretPreg = isAffair || carrier.spouseId !== partner.id;
      carrier.pregnantBy = {
        partnerId: partner.id,
        partnerName: partner.name,
        sinceDay: day,
        secret: secretPreg,
      };
      addOrUpdateCondition(carrier, {
        type: 'pregnant',
        label: '孕育火种',
        sinceDay: day,
        severity: 1,
        sourceId: partner.id,
        detail: secretPreg
          ? '隐秘孕育的血脉，生父尚未公之于众'
          : `与伴侣${partner.name}孕育的荒岛火种`,
      });
      pushMemory(
        carrier,
        secretPreg
          ? `第${day}天：【隐秘火种】那夜缠绵后你隐约觉察小腹异样——你怀上了${partner.name}的孩子！若被旁人或配偶察觉，必将掀起风暴。`
          : `第${day}天：【荒岛火种】你悄然觉察自己怀上了与${partner.name}的孩子，这绝望礁岛竟萌生了一线新血脉。`,
      );
    }

    return { handled: true, events, legends };
  }

  // =========================================================================
  // 3. MARRY (篝火誓约 / 成婚)
  // =========================================================================
  if (decision.action === 'marry') {
    if (actor.spouseId === target.id && target.spouseId === actor.id) {
      actor.zone = 'campfire';
      target.zone = 'campfire';
      adjustRomance(actor, target, 8, 8);
      adjustTrust(actor, target.id, 6);
      adjustTrust(target, actor.id, 6);
      adjustStat(actor, 'sanity', 6);
      adjustStat(target, 'sanity', 6);
      actor.lastActionSummary = `在营火前与伴侣${target.name}重申誓约`;
      events.push({
        id: nextEventId(),
        day,
        kind: 'romance',
        visibility: 'public',
        zone: 'campfire',
        actorId: actor.id,
        actorName: actor.name,
        targetId: target.id,
        targetName: target.name,
        summary: `${actor.name}与${target.name}在营火前紧握双手，重申生死相守之约`,
        detail: line || '在黑盐风声里，旧誓比铁器更经得起锈蚀。',
        innerThought: decision.innerThought,
      });
      return { handled: true, events, legends };
    }

    const canMarry =
      (target.romance?.[actor.id] ?? 0) >= 34 ||
      (target.loverIds ?? []).includes(actor.id);

    if (!canMarry) {
      actor.zone = 'campfire';
      adjustRomance(actor, target, -10, -10);
      adjustStat(actor, 'sanity', -8);
      actor.mood = 'heartbroken';
      actor.stats.heartbreaksCount = (actor.stats.heartbreaksCount ?? 0) + 1;
      actor.lastActionSummary = `在营火前向${target.name}求婚立誓却遭到婉拒`;

      pushMemory(
        actor,
        `第${day}天：你在营火前鼓起勇气向${target.name}求婚缔约，却遭到当众婉拒，颜面与心神俱受重创。`,
      );
      pushMemory(
        target,
        `第${day}天：${actor.name}突然在营火前向你求婚立誓，但你心意未至，只得沉声拒绝。`,
      );

      events.push({
        id: nextEventId(),
        day,
        kind: 'romance',
        visibility: 'public',
        zone: 'campfire',
        actorId: actor.id,
        actorName: actor.name,
        targetId: target.id,
        targetName: target.name,
        summary: `求婚落空！${actor.name}在营火前向${target.name}求缔婚约，却被当众婉拒`,
        detail: line || '火光摇曳，唯余一声沉重的沉默。',
        innerThought: decision.innerThought,
      });
      return { handled: true, events, legends };
    }

    // Dissolve any prior marriages first (triggers divorce shockwave).
    for (const party of [actor, target]) {
      const otherParty = party.id === actor.id ? target : actor;
      if (party.spouseId && party.spouseId !== otherParty.id) {
        const oldSpouse = run.villagers.find((v) => v.id === party.spouseId);
        party.spouseId = undefined;
        party.marriageDay = undefined;
        if (oldSpouse) {
          oldSpouse.spouseId = undefined;
          oldSpouse.marriageDay = undefined;
          removeLoverLink(party, oldSpouse);
          if (oldSpouse.alive && !oldSpouse.exiled) {
            adjustTrust(oldSpouse, party.id, -38);
            adjustRomance(oldSpouse, party, -55, -30);
            adjustStat(oldSpouse, 'sanity', -16);
            oldSpouse.mood = 'heartbroken';
            oldSpouse.stats.heartbreaksCount =
              (oldSpouse.stats.heartbreaksCount ?? 0) + 1;
            pushMemory(
              oldSpouse,
              `第${day}天：【背盟休弃】${party.name}竟当众撕毁与你的旧婚约，转头与${otherParty.name}在营火前另结连理！`,
            );
            events.push({
              id: nextEventId(),
              day,
              kind: 'scandal',
              visibility: 'public',
              zone: 'campfire',
              actorId: party.id,
              actorName: party.name,
              targetId: oldSpouse.id,
              targetName: oldSpouse.name,
              summary: `【婚变风波】${party.name}当众解除与${oldSpouse.name}的旧婚约，引来全岛哗然！`,
            });
          }
        }
      }
    }

    actor.zone = 'campfire';
    target.zone = 'campfire';
    actor.spouseId = target.id;
    target.spouseId = actor.id;
    actor.marriageDay = day;
    target.marriageDay = day;
    addLoverLink(actor, target);

    adjustRomance(actor, target, 20, 20);
    adjustTrust(actor, target.id, 20);
    adjustTrust(target, actor.id, 20);
    adjustStat(actor, 'sanity', 14);
    adjustStat(target, 'sanity', 14);
    actor.mood = 'smitten';
    target.mood = 'smitten';
    actor.stats.marriagesCount = (actor.stats.marriagesCount ?? 0) + 1;
    target.stats.marriagesCount = (target.stats.marriagesCount ?? 0) + 1;
    actor.lastActionSummary = `在营火广场与${target.name}缔结荒岛婚约`;

    const vowText =
      line ||
      `「黑盐为证，余烬作媒：无论第四十日见舟与否，此后口粮共分、生死同担。」`;

    for (const v of living) {
      if (v.id === actor.id || v.id === target.id) {
        const partnerName = v.id === actor.id ? target.name : actor.name;
        pushMemory(
          v,
          `第${day}天：【篝火成婚】你在众人见证下与${partnerName}缔结荒岛婚约，从此彼此托付后背。`,
        );
      } else {
        adjustStat(v, 'sanity', 4);
        pushMemory(
          v,
          `第${day}天：${actor.name}与${target.name}在营火广场以盐火为盟正式成婚，荒礁上诞生了一对公开伴侣。`,
        );
      }
    }

    events.push({
      id: nextEventId(),
      day,
      kind: 'romance',
      visibility: 'public',
      zone: 'campfire',
      actorId: actor.id,
      actorName: actor.name,
      targetId: target.id,
      targetName: target.name,
      summary: `【篝火誓约】${actor.name}与${target.name}在营火广场正式成婚，众人见证荒岛连理！`,
      detail: vowText,
      innerThought: decision.innerThought,
    });

    legends.push({
      id: nextLegendId(),
      day,
      eraName: formatEraName(run.era),
      title: `盐火连理 · ${actor.name}与${target.name}`,
      chronicle: `第 ${day} 日，${actor.name}与${target.name}在营火余烬前立下生死婚约，以微弱爱火对抗黑盐长夜。`,
      tone: 'romance',
    });

    return { handled: true, events, legends };
  }

  // =========================================================================
  // 4. BREAKUP (决裂断情)
  // =========================================================================
  const wasMarried =
    actor.spouseId === target.id || target.spouseId === actor.id;
  if (wasMarried) {
    if (actor.spouseId === target.id) {
      actor.spouseId = undefined;
      actor.marriageDay = undefined;
    }
    if (target.spouseId === actor.id) {
      target.spouseId = undefined;
      target.marriageDay = undefined;
    }
  }
  removeLoverLink(actor, target);

  adjustRomance(actor, target, -38, -38);
  adjustTrust(actor, target.id, -26);
  adjustTrust(target, actor.id, -26);
  adjustStat(actor, 'sanity', -10);
  adjustStat(target, 'sanity', -10);
  actor.mood = 'heartbroken';
  target.mood = 'heartbroken';
  actor.stats.heartbreaksCount = (actor.stats.heartbreaksCount ?? 0) + 1;
  target.stats.heartbreaksCount = (target.stats.heartbreaksCount ?? 0) + 1;
  actor.lastActionSummary = `与${target.name}${wasMarried ? '撕毁婚约决裂' : '断情绝交'}`;

  const breakupText =
    line ||
    (wasMarried
      ? '「这荒岛的誓约本就是笑话，从今往后你我各求活路，再不相欠！」'
      : '「别再装作情深意重了，从今天起，你我恩断义绝。」');

  pushMemory(
    actor,
    `第${day}天：你与${target.name}${wasMarried ? '当众撕毁婚约' : '彻底决裂断情'}，旧日温存尽数化作冷灰。`,
  );
  pushMemory(
    target,
    `第${day}天：${actor.name}决然与你${wasMarried ? '解除了婚约' : '断绝了旧情'}，话语如刀，令你心神受挫。`,
  );

  events.push({
    id: nextEventId(),
    day,
    kind: 'scandal',
    visibility: wasMarried ? 'public' : 'zone',
    zone: actor.zone,
    actorId: actor.id,
    actorName: actor.name,
    targetId: target.id,
    targetName: target.name,
    summary: wasMarried
      ? `【誓约破裂】${actor.name}当众撕毁与${target.name}的婚约，二人彻底决裂！`
      : `【断情决裂】${actor.name}与${target.name}在${getWorldZone(run.world, actor.zone).name}冷脸断情，旧爱反目`,
    detail: breakupText,
    innerThought: decision.innerThought,
  });

  if (wasMarried) {
    for (const peer of living) {
      if (peer.id !== actor.id && peer.id !== target.id) {
        pushMemory(
          peer,
          `第${day}天：${actor.name}与${target.name}当众撕毁了营火婚约，昔日伴侣反目成仇。`,
        );
      }
    }
    legends.push({
      id: nextLegendId(),
      day,
      eraName: formatEraName(run.era),
      title: `残灰断盟 · ${actor.name}与${target.name}`,
      chronicle: `第 ${day} 日，${actor.name}亲手撕毁与${target.name}的篝火婚约，昔日誓言散作黑盐冷风。`,
      tone: 'scandal',
    });
  }

  return { handled: true, events, legends };
}

export function processNightlyRomanceAndPregnancy(
  run: GameRun,
  day: number,
  _rng: () => number,
  nextEventId: () => string,
  nextLegendId: () => string,
): { events: DayEvent[]; legends: LegendEntry[] } {
  ensureRomanceState(run);
  const events: DayEvent[] = [];
  const legends: LegendEntry[] = [];
  const living = run.villagers.filter((v) => v.alive && !v.exiled);
  const livingMap = new Map(living.map((v) => [v.id, v]));

  // 1. Spouses sharing fish in famine (夫妻共患难).
  const sharedCouples = new Set<string>();
  for (const v of living) {
    if (!v.spouseId) continue;
    const spouse = livingMap.get(v.spouseId);
    if (!spouse) continue;
    const pairKey = [v.id, spouse.id].sort().join(':');
    if (sharedCouples.has(pairKey)) continue;

    if (v.hunger < 32 && spouse.inventory.fish >= 1) {
      sharedCouples.add(pairKey);
      spouse.inventory.fish -= 1;
      adjustStat(v, 'hunger', 34);
      adjustStat(v, 'sanity', 6);
      adjustTrust(v, spouse.id, 10);
      adjustRomance(v, spouse, 8, 5);

      pushMemory(
        v,
        `第${day}天：你饿得眼前发黑时，伴侣${spouse.name}悄悄把省下的鱼干塞进你手心，这份相濡以沫让你热泪盈眶。`,
      );
      pushMemory(
        spouse,
        `第${day}天：见伴侣${v.name}几近饿垮，你毫不犹豫分出 1 条私藏鱼干，誓要一起活到潮尽。`,
      );
      events.push({
        id: nextEventId(),
        day,
        kind: 'romance',
        visibility: 'zone',
        zone: v.zone,
        actorId: spouse.id,
        actorName: spouse.name,
        targetId: v.id,
        targetName: v.name,
        summary: `【患难见真情】${spouse.name}悄悄将随身鱼干分给濒饿的伴侣${v.name}，二人相濡以沫`,
      });
    }
  }

  // 2. World mutator `aphrodisiac_spores`: private zones passively warm romance at night.
  if (hasWorldMutator(run.world, 'aphrodisiac_spores')) {
    const byZone = new Map<ZoneId, VillagerState[]>();
    for (const v of living) {
      const list = byZone.get(v.zone) ?? [];
      list.push(v);
      byZone.set(v.zone, list);
    }
    for (const [zone, members] of byZone.entries()) {
      if (members.length < 2) continue;
      const zDef = getWorldZone(run.world, zone);
      if (zDef.privacy < 65) continue;

      for (let i = 0; i < members.length; i += 1) {
        for (let j = i + 1; j < members.length; j += 1) {
          const a = members[i];
          const b = members[j];
          adjustRomance(a, b, 5, 5);
          pushMemory(
            a,
            `第${day}天：夜色里${zDef.name}飘荡着甜腻的绯红孢子雾，你与同处的${b.name}心跳不自觉贴近（心动 +5）。`,
          );
          pushMemory(
            b,
            `第${day}天：${zDef.name}夜间的绯红孢子令空气微微发烫，你对身旁的${a.name}生出莫名悸动（心动 +5）。`,
          );
        }
      }
    }
  }

  // 3. Pregnancy evolution: 7-day reveal & 14-day / endgame birth miracle.
  for (const v of living) {
    if (!v.pregnantBy) continue;
    const elapsed = day - v.pregnantBy.sinceDay;
    const partner = run.villagers.find(
      (p) => p.id === v.pregnantBy?.partnerId,
    );
    const partnerName = partner?.name ?? v.pregnantBy.partnerName;
    const currentSpouse = v.spouseId ? livingMap.get(v.spouseId) : undefined;
    const isLegitimate = Boolean(
      v.spouseId && v.spouseId === v.pregnantBy.partnerId,
    );

    // Day >= 7: secret pregnancy can no longer be hidden.
    if (elapsed >= 7 && v.pregnantBy.secret !== false) {
      v.pregnantBy.secret = false;
      addOrUpdateCondition(v, {
        type: 'pregnant',
        label: '孕育火种',
        sinceDay: v.pregnantBy.sinceDay,
        severity: 2,
        sourceId: v.pregnantBy.partnerId,
        detail: isLegitimate
          ? `与伴侣${partnerName}的荒岛新生命（已公开）`
          : `生父为${partnerName}（孕相已公开）`,
      });

      if (isLegitimate) {
        for (const peer of living) {
          adjustStat(peer, 'sanity', 5);
          pushMemory(
            peer,
            `第${day}天：喜讯传遍孤岛！${v.name}与伴侣${partnerName}孕育了新生命，绝境中升起一簇罕见的希望。`,
          );
        }
        if (currentSpouse) {
          adjustStat(currentSpouse, 'sanity', 10);
          adjustTrust(currentSpouse, v.id, 10);
          adjustRomance(currentSpouse, v, 12, 10);
        }
        events.push({
          id: nextEventId(),
          day,
          kind: 'romance',
          visibility: 'public',
          zone: 'campfire',
          actorId: v.id,
          actorName: v.name,
          targetId: partner?.id,
          targetName: partnerName,
          summary: `【荒岛喜讯】${v.name}显露孕相，全岛得知其与伴侣${partnerName}孕育了荒岛火种，人心振奋！`,
        });
      } else {
        // Bloodline scandal!
        if (currentSpouse) {
          adjustTrust(currentSpouse, v.id, -45);
          adjustRomance(currentSpouse, v, -65, -20);
          adjustStat(currentSpouse, 'sanity', -20);
          currentSpouse.mood = 'heartbroken';
          currentSpouse.stats.heartbreaksCount =
            (currentSpouse.stats.heartbreaksCount ?? 0) + 1;
          if (partner && partner.alive && !partner.exiled) {
            adjustTrust(currentSpouse, partner.id, -40);
          }
          pushMemory(
            currentSpouse,
            `第${day}天：【血脉崩塌】${v.name}藏不住的孕相彻底曝光——腹中骨肉竟是${partnerName}的！你怒火焚心！`,
          );
        }

        for (const peer of living) {
          if (peer.id !== currentSpouse?.id) {
            pushMemory(
              peer,
              `第${day}天：【血脉丑闻】${v.name}隐秘怀胎再也瞒不住，腹中火种生父竟指向${partnerName}${currentSpouse ? `而非其伴侣${currentSpouse.name}` : '（未婚私孕）'}，营火广场彻底炸锅！`,
            );
          }
        }

        events.push({
          id: nextEventId(),
          day,
          kind: 'scandal',
          visibility: 'public',
          zone: 'campfire',
          actorId: v.id,
          actorName: v.name,
          targetId: partner?.id,
          targetName: partnerName,
          summary: currentSpouse
            ? `【血脉丑闻】${v.name}孕相曝光，生父竟是${partnerName}而非伴侣${currentSpouse.name}，全岛震怒哗然！`
            : `【秘孕曝光】${v.name}再难掩饰孕相，未婚怀上${partnerName}血脉的消息震动全岛！`,
          detail:
            '黑盐孤岛藏得住旧世罪名，却藏不住日渐隆起的血脉铁证。',
        });

        legends.push({
          id: nextLegendId(),
          day,
          eraName: formatEraName(run.era),
          title: '荒岛血脉风波',
          chronicle: `第 ${day} 日，${v.name}隐秘怀胎终告败露，腹中骨肉直指${partnerName}${currentSpouse ? `，令伴侣${currentSpouse.name}震怒欲裂` : ''}，爱欲与猜忌瞬间点燃孤岛。`,
          tone: 'scandal',
        });
      }
    }

    // Day >= 14 of pregnancy or endgame eve (with >= 6 days gestation): Birth miracle!
    const isEndgameEve = day >= run.config.totalDays - 1 && elapsed >= 6;
    if (elapsed >= 14 || isEndgameEve) {
      v.pregnantBy = undefined;
      removeCondition(v, 'pregnant');
      adjustStat(v, 'hp', 8);
      adjustStat(v, 'sanity', 18);
      v.mood = 'hopeful';

      for (const peer of living) {
        if (peer.id !== v.id) {
          adjustStat(peer, 'sanity', 14);
        }
        pushMemory(
          peer,
          `第${day}天：【荒岛奇迹】在一声撕破黑雾的啼哭中，${v.name}（生父：${partnerName}）平安诞下孤岛新生命！全岛久违地陷入震撼与感动。`,
        );
      }

      events.push({
        id: nextEventId(),
        day,
        kind: 'romance',
        visibility: 'public',
        zone: 'campfire',
        actorId: v.id,
        actorName: v.name,
        targetId: partner?.id,
        targetName: partnerName,
        summary: `【荒岛新生命降临】啼哭撕裂黑盐夜雾！${v.name}平安诞下与${partnerName}的孩儿，全岛心智大振！`,
        detail:
          '在随时可能埋葬所有人的第四〇号漂流礁上，一声微弱却倔强的婴啼压过了涛声与猜忌。',
      });

      legends.push({
        id: nextLegendId(),
        day,
        eraName: formatEraName(run.era),
        title: '荒岛新生命降临',
        chronicle: `第 ${day} 日，黑盐孤岛迎来了第一位新生儿——${v.name}与${partnerName}的血脉在营火旁发出第一声啼哭，为垂死的漂流文明点亮火种。`,
        tone: 'miracle',
      });
    }
  }

  return { events, legends };
}

export function applyRomanceGodIntervention(
  run: GameRun,
  day: number,
  intervention: GodIntervention,
  nextEventId: () => string,
  nextLegendId: () => string,
): { handled: boolean; events: DayEvent[]; legends: LegendEntry[] } {
  if (
    intervention.type !== 'aphrodisiac_mist' &&
    intervention.type !== 'expose_affair'
  ) {
    return { handled: false, events: [], legends: [] };
  }

  ensureRomanceState(run);
  const events: DayEvent[] = [];
  const legends: LegendEntry[] = [];
  const living = run.villagers.filter((v) => v.alive && !v.exiled);
  if (living.length === 0) {
    return { handled: true, events, legends };
  }

  if (intervention.type === 'aphrodisiac_mist') {
    run.aphrodisiacNightDay = day;

    for (let i = 0; i < living.length; i += 1) {
      for (let j = i + 1; j < living.length; j += 1) {
        const a = living[i];
        const b = living[j];
        const dAB = deterministicRange(
          run.config.seed + day * 97,
          a.slot,
          b.slot,
          12,
          20,
        );
        const dBA = deterministicRange(
          run.config.seed + day * 131,
          b.slot,
          a.slot,
          12,
          20,
        );
        adjustRomance(a, b, dAB, dBA);
      }
    }

    for (const v of living) {
      adjustStat(v, 'sanity', -4);
      pushMemory(
        v,
        `第${day}天：黎明海雾挟带诡异的绯红甜香漫过孤岛，呼吸灼热、理智松动，平日压抑的渴望与暧昧正不受控地翻涌！`,
      );
    }

    events.push({
      id: nextEventId(),
      day,
      kind: 'god',
      visibility: 'public',
      zone: 'campfire',
      summary:
        '【神谕干预·暗夜春药雾】绯红孢子雾笼罩全岛，众人情欲飙升、防线松动！',
      detail:
        '甜腻而焦灼的气息渗入每一寸皮肤，今日的私会与越界冲动将远比往日更难克制。',
    });
    events.push({
      id: nextEventId(),
      day,
      kind: 'romance',
      visibility: 'public',
      zone: 'campfire',
      summary:
        '绯红海雾令全岛荷尔蒙翻涌，众人望向彼此的目光变得滚烫而危险（全员心动大幅上升）',
    });

    return { handled: true, events, legends };
  }

  // =========================================================================
  // EXPOSE_AFFAIR (抓奸风声)
  // =========================================================================
  const customWhisper = intervention.customText?.trim();
  const livingMap = new Map(living.map((v) => [v.id, v]));

  // Priority 1: Secret pregnancy
  const secretPregCarrier = living.find(
    (v) =>
      v.pregnantBy &&
      (v.pregnantBy.secret || (v.spouseId && v.spouseId !== v.pregnantBy.partnerId)),
  );
  if (secretPregCarrier && secretPregCarrier.pregnantBy) {
    secretPregCarrier.pregnantBy.secret = false;
    const father = run.villagers.find(
      (p) => p.id === secretPregCarrier.pregnantBy?.partnerId,
    );
    const fatherName = father?.name ?? secretPregCarrier.pregnantBy.partnerName;
    const spouse = secretPregCarrier.spouseId
      ? livingMap.get(secretPregCarrier.spouseId)
      : undefined;

    if (spouse) {
      adjustTrust(spouse, secretPregCarrier.id, -45);
      adjustRomance(spouse, secretPregCarrier, -65, -20);
      adjustStat(spouse, 'sanity', -18);
      spouse.mood = 'heartbroken';
      spouse.stats.heartbreaksCount =
        (spouse.stats.heartbreaksCount ?? 0) + 1;
      if (father && father.alive && !father.exiled) {
        adjustTrust(spouse, father.id, -38);
      }
    }

    for (const v of living) {
      pushMemory(
        v,
        `第${day}天：【抓奸风声】营火旁凭空传开铁证般的风声：${secretPregCarrier.name}腹中隐秘怀着${fatherName}的骨肉${spouse ? `，彻底背叛了伴侣${spouse.name}` : ''}！`,
      );
    }

    events.push({
      id: nextEventId(),
      day,
      kind: 'god',
      visibility: 'public',
      zone: 'campfire',
      summary: '【神谕干预·抓奸风声】隐秘血脉丑闻被无形之手抖落营火广场！',
      detail: customWhisper,
    });
    events.push({
      id: nextEventId(),
      day,
      kind: 'scandal',
      visibility: 'public',
      zone: 'campfire',
      actorId: secretPregCarrier.id,
      actorName: secretPregCarrier.name,
      targetId: father?.id,
      targetName: fatherName,
      summary: `【修罗场爆发】风声直指${secretPregCarrier.name}私怀${fatherName}骨肉${spouse ? `，伴侣${spouse.name}当场心碎震怒` : ''}！`,
      detail:
        customWhisper ||
        '不知谁在灰烬旁留下带血的草药布片，把藏得最深的秘密晒在了大庭广众之下。',
    });
    legends.push({
      id: nextLegendId(),
      day,
      eraName: formatEraName(run.era),
      title: '火塘血脉惊雷',
      chronicle: `第 ${day} 日，一道不知从何而起的风声揭破${secretPregCarrier.name}私怀${fatherName}骨肉的秘辛，营火广场瞬间化作修罗场。`,
      tone: 'scandal',
    });
    return { handled: true, events, legends };
  }

  // Priority 2: Real extramarital affair
  let affairPair: [VillagerState, VillagerState] | undefined;
  for (const v of living) {
    if (!v.spouseId) continue;
    const illicitLover = (v.loverIds ?? [])
      .map((id) => livingMap.get(id))
      .find((l) => l && l.id !== v.spouseId);
    if (illicitLover) {
      affairPair = [v, illicitLover];
      break;
    }
  }

  if (affairPair) {
    const [cheater, lover] = affairPair;
    const betrayedSpouses = living.filter(
      (v) =>
        (cheater.spouseId === v.id && v.id !== lover.id) ||
        (lover.spouseId === v.id && v.id !== cheater.id),
    );
    for (const spouse of betrayedSpouses) {
      const guilty = spouse.id === cheater.spouseId ? cheater : lover;
      const other = guilty.id === cheater.id ? lover : cheater;
      adjustTrust(spouse, guilty.id, -45);
      adjustRomance(spouse, guilty, -65, -20);
      adjustTrust(spouse, other.id, -35);
      adjustStat(spouse, 'sanity', -18);
      spouse.mood = 'heartbroken';
      spouse.stats.heartbreaksCount =
        (spouse.stats.heartbreaksCount ?? 0) + 1;
    }
    for (const v of living) {
      pushMemory(
        v,
        `第${day}天：【抓奸风声】营火广场突然疯传${cheater.name}与${lover.name}背着婚约暗中偷情的香艳细节，舆论彻底炸裂！`,
      );
    }

    events.push({
      id: nextEventId(),
      day,
      kind: 'god',
      visibility: 'public',
      zone: 'campfire',
      summary: '【神谕干预·抓奸风声】一桩真实婚外偷情在营火广场彻底败露！',
      detail: customWhisper,
    });
    events.push({
      id: nextEventId(),
      day,
      kind: 'scandal',
      visibility: 'public',
      zone: 'campfire',
      actorId: cheater.id,
      actorName: cheater.name,
      targetId: lover.id,
      targetName: lover.name,
      summary: `【偷情败露】${cheater.name}与${lover.name}背盟缠绵的秘闻传遍全岛，引发剧烈情感修罗场！`,
      detail:
        customWhisper ||
        '昨夜暗影里的喘息与遗落的贴身物件，在黎明时成了最锋利的刀。',
    });
    legends.push({
      id: nextLegendId(),
      day,
      eraName: formatEraName(run.era),
      title: '营火偷情大哗',
      chronicle: `第 ${day} 日，${cheater.name}与${lover.name}的婚外私情在营火广场被骤然揭穿，旧约与体面碎落满地。`,
      tone: 'scandal',
    });
    return { handled: true, events, legends };
  }

  // Priority 3: Secret unmarried lovers or Priority 4: Highest-romance pair
  let targetPair: [VillagerState, VillagerState] | undefined;
  let isRealLovers = false;

  for (const v of living) {
    const secretLover = (v.loverIds ?? [])
      .map((id) => livingMap.get(id))
      .find((l) => l && l.id !== v.spouseId);
    if (secretLover) {
      targetPair = [v, secretLover];
      isRealLovers = true;
      break;
    }
  }

  if (!targetPair && living.length >= 2) {
    let bestScore = -Infinity;
    for (let i = 0; i < living.length; i += 1) {
      for (let j = i + 1; j < living.length; j += 1) {
        const a = living[i];
        const b = living[j];
        const score = (a.romance?.[b.id] ?? 0) + (b.romance?.[a.id] ?? 0);
        if (score > bestScore) {
          bestScore = score;
          targetPair = [a, b];
        }
      }
    }
  }

  if (targetPair) {
    const [a, b] = targetPair;
    adjustStat(a, 'sanity', -8);
    adjustStat(b, 'sanity', -8);
    if (!isRealLovers) {
      adjustRomance(a, b, 6, 6);
    }

    const rumorLine =
      customWhisper ||
      (isRealLovers
        ? `有人亲眼撞见${a.name}与${b.name}深夜在暗处衣衫不整、相拥缠绵至天明。`
        : `营火旁疯传${a.name}与${b.name}早已暗通款曲，借着黑雾私下幽会换取温存。`);

    for (const v of living) {
      pushMemory(
        v,
        `第${day}天：【香艳绯闻】营火广场突然爆出猛料：${rumorLine}`,
      );
    }

    events.push({
      id: nextEventId(),
      day,
      kind: 'god',
      visibility: 'public',
      zone: 'campfire',
      summary: `【神谕干预·抓奸风声】关于${a.name}与${b.name}的香艳秘闻骤然席卷全岛！`,
      detail: rumorLine,
    });
    events.push({
      id: nextEventId(),
      day,
      kind: 'scandal',
      visibility: 'public',
      zone: 'campfire',
      actorId: a.id,
      actorName: a.name,
      targetId: b.id,
      targetName: b.name,
      summary: isRealLovers
        ? `【秘恋曝光】${a.name}与${b.name}暗中缠绵的地下情被公之于众，全岛议论纷纷！`
        : `【绯闻风波】关于${a.name}与${b.name}深夜幽会的香艳流言引爆营火广场！`,
      detail: rumorLine,
    });
    legends.push({
      id: nextLegendId(),
      day,
      eraName: formatEraName(run.era),
      title: `暗潮绯闻 · ${a.name}与${b.name}`,
      chronicle: `第 ${day} 日，一则直指${a.name}与${b.name}的香艳风声在营火广场炸开，全岛目光与猜忌骤然聚焦。`,
      tone: 'scandal',
    });
  }

  return { handled: true, events, legends };
}
