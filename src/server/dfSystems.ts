import type {
  ArtifactEffectType,
  CampFaction,
  CampStructure,
  ConditionType,
  DayEvent,
  GameRun,
  GodIntervention,
  IslandArtifact,
  LegendEntry,
  StructureType,
  VillagerCondition,
  VillagerDecision,
  VillagerState,
  WeatherType,
  ZoneId,
} from '../shared/types.js';
import {
  getWorldZone,
  hasWorldMutator,
  rollProceduralArtifact,
} from '../shared/worldGen.js';
import { formatEraName } from './mythic.js';
import { adjustRomance, ensureRomanceState } from './romance.js';

const MAX_MEMORIES = 18;

const ALL_ZONES: ZoneId[] = [
  'campfire',
  'shore',
  'forest',
  'spring',
  'granary',
  'obelisk',
  'cliff',
];

export const STRUCTURE_SPECS: Record<
  StructureType,
  {
    name: string;
    zoneHint: ZoneId;
    woodCost: number;
    fishCost: number;
    waterCost: number;
    effectDesc: string;
  }
> = {
  watchtower: {
    name: '崖顶哨塔',
    zoneHint: 'cliff',
    woodCost: 2,
    fishCost: 0,
    waterCost: 0,
    effectDesc: '俯瞰全岛动向，提升行窃与私会暴露风险，并减轻暴风夜崖顶伤亡。',
  },
  smokehouse: {
    name: '熏鱼工坊',
    zoneHint: 'shore',
    woodCost: 2,
    fishCost: 1,
    waterCost: 0,
    effectDesc: '慢火熏制潮汐海产，每 2 日自动为公共粮仓补充 1 份鱼干。',
  },
  shelter: {
    name: '避风木屋',
    zoneHint: 'forest',
    woodCost: 3,
    fishCost: 0,
    waterCost: 0,
    effectDesc: '遮挡黑盐冷雨且隔绝窥探，减轻恶劣天气损耗并降低私会撞破风险。',
  },
  shrine: {
    name: '黑盐祭坛',
    zoneHint: 'obelisk',
    woodCost: 2,
    fishCost: 0,
    waterCost: 1,
    effectDesc: '引流黑曜残柱磁脉，每日抚慰石碑附近与信徒心智，强化秘仪效力。',
  },
  still: {
    name: '淡泉蒸馏棚',
    zoneHint: 'spring',
    woodCost: 2,
    fishCost: 0,
    waterCost: 1,
    effectDesc: '凝结并净化咸雾，每日自动为公共粮仓补充 1 份清洁淡水。',
  },
  palisade: {
    name: '粮仓木栅',
    zoneHint: 'granary',
    woodCost: 3,
    fishCost: 0,
    waterCost: 0,
    effectDesc: '围护铁皮公仓外沿，大幅降低夜间偷粮成功率并威慑窃贼。',
  },
};

const STRUCTURE_ORDER: StructureType[] = [
  'shelter',
  'smokehouse',
  'still',
  'palisade',
  'watchtower',
  'shrine',
];

const FACTION_TEMPLATES: Array<{
  name: string;
  creed: string;
  color: string;
}> = [
  {
    name: '黑碑守望会',
    creed: '敬畏磁碑异象，借神谕与秩序熬过四十日潮窗。',
    color: '#c084fc',
  },
  {
    name: '铁栅守粮团',
    creed: '口粮即性命，宁可铁腕清仓也绝不姑息蛀虫。',
    color: '#f59e0b',
  },
  {
    name: '绯潮誓约社',
    creed: '乱世唯真情可凭，以私约与血脉结成牢不可破之盟。',
    color: '#fb7185',
  },
  {
    name: '断崖密盟',
    creed: '冷眼观火，暗中互通消息与物资，在关键时刻联手控票。',
    color: '#38bdf8',
  },
  {
    name: '灰雾互助社',
    creed: '灾疫横行之时彼此搭手，救治同伴、共享柴水以待归舟。',
    color: '#34d399',
  },
  {
    name: '残火秘仪团',
    creed: '奉营火与旧世遗物为生路，凡违逆火种者皆为公敌。',
    color: '#f97316',
  },
];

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

function removeCondition(v: VillagerState, type: ConditionType): boolean {
  if (!v.conditions) return false;
  const before = v.conditions.length;
  v.conditions = v.conditions.filter((c) => c.type !== type);
  return v.conditions.length < before;
}

function consumeResource(
  run: GameRun,
  actor: VillagerState,
  resource: 'fish' | 'wood' | 'water',
  amount: number,
): void {
  if (amount <= 0) return;
  const fromPersonal = Math.min(actor.inventory[resource], amount);
  actor.inventory[resource] -= fromPersonal;
  const remain = amount - fromPersonal;
  if (remain > 0) {
    run.granary[resource] = Math.max(0, run.granary[resource] - remain);
  }
}

function pickUnusedFactionTemplate(
  run: GameRun,
  rng: () => number,
): { name: string; creed: string; color: string } {
  const used = new Set((run.factions ?? []).map((f) => f.name));
  const avail = FACTION_TEMPLATES.filter((t) => !used.has(t.name));
  const pool = avail.length > 0 ? avail : FACTION_TEMPLATES;
  const idx = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
  const chosen = pool[idx];
  if (used.has(chosen.name)) {
    return {
      ...chosen,
      name: `${chosen.name}·贰`,
    };
  }
  return chosen;
}

export function ensureDfState(run: GameRun): void {
  ensureRomanceState(run);
  run.structures ??= [];
  run.artifacts ??= [];
  run.factions ??= [];
  run.legends ??= [];
}

export function hasStructure(run: GameRun, type: StructureType): boolean {
  return (run.structures ?? []).some(
    (s) => s.type === type && s.durability > 0,
  );
}

export function villagerHasArtifactEffect(
  run: GameRun,
  villagerId: string,
  effect: ArtifactEffectType,
): IslandArtifact | undefined {
  return (run.artifacts ?? []).find(
    (a) => a.holderId === villagerId && a.effectType === effect,
  );
}

export function resolveDfAction(ctx: {
  run: GameRun;
  day: number;
  weather: WeatherType;
  actor: VillagerState;
  decision: VillagerDecision;
  rng: () => number;
  nextEventId: () => string;
  nextLegendId: () => string;
}): { handled: boolean; events: DayEvent[]; legends: LegendEntry[] } {
  const { run, day, actor, decision, rng, nextEventId, nextLegendId } = ctx;

  if (
    decision.action !== 'build' &&
    decision.action !== 'explore' &&
    decision.action !== 'treat' &&
    decision.action !== 'ritual'
  ) {
    return { handled: false, events: [], legends: [] };
  }

  ensureDfState(run);
  const events: DayEvent[] = [];
  const legends: LegendEntry[] = [];
  const living = run.villagers.filter((v) => v.alive && !v.exiled);

  // =========================================================================
  // 1. BUILD (营地筑造)
  // =========================================================================
  if (decision.action === 'build') {
    let chosenType: StructureType | undefined;

    if (
      decision.structureType &&
      decision.structureType in STRUCTURE_SPECS &&
      !hasStructure(run, decision.structureType)
    ) {
      chosenType = decision.structureType;
    }

    if (!chosenType) {
      chosenType = STRUCTURE_ORDER.find(
        (t) =>
          !hasStructure(run, t) && STRUCTURE_SPECS[t].zoneHint === actor.zone,
      );
    }

    if (!chosenType) {
      chosenType = STRUCTURE_ORDER.find((t) => !hasStructure(run, t));
    }

    // All 6 structures already built -> perform maintenance & reinforcement.
    if (!chosenType) {
      for (const s of run.structures ?? []) {
        s.durability = clamp(s.durability + 20, 0, 100);
      }
      adjustStat(actor, 'sanity', 5);
      actor.stats.buildsCount = (actor.stats.buildsCount ?? 0) + 1;
      actor.lastActionSummary = '巡检并加固全岛既有营地设施';
      pushMemory(
        actor,
        `第${day}天：全岛六大设施俱已落成，你逐一修补钉榫加固，营地防线更稳。`,
      );
      events.push({
        id: nextEventId(),
        day,
        kind: 'structure',
        visibility: 'public',
        zone: actor.zone,
        actorId: actor.id,
        actorName: actor.name,
        summary: `【营地修缮】${actor.name}巡检加固了岛上既有设施，全岛防御与耐久回升`,
        innerThought: decision.innerThought,
      });
      return { handled: true, events, legends };
    }

    const spec = STRUCTURE_SPECS[chosenType];
    const woodCost = hasWorldMutator(run.world, 'abundant_timber')
      ? Math.max(1, Math.ceil(spec.woodCost / 2))
      : spec.woodCost;
    const fishCost = spec.fishCost;
    const waterCost = spec.waterCost;

    const totalWood = actor.inventory.wood + run.granary.wood;
    const totalFish = actor.inventory.fish + run.granary.fish;
    const totalWater = actor.inventory.water + run.granary.water;

    if (
      totalWood < woodCost ||
      totalFish < fishCost ||
      totalWater < waterCost
    ) {
      actor.inventory.wood += 1;
      actor.lastActionSummary = `筹备建造「${spec.name}」但建材不足，改备料木材 +1`;
      pushMemory(
        actor,
        `第${day}天：你想动工筑造「${spec.name}」，但木柴/物资尚缺（需木${woodCost}${fishCost ? ` 鱼${fishCost}` : ''}${waterCost ? ` 水${waterCost}` : ''}），只得先备了 1 捆木材。`,
      );
      events.push({
        id: nextEventId(),
        day,
        kind: 'structure',
        visibility: 'zone',
        zone: actor.zone,
        actorId: actor.id,
        actorName: actor.name,
        summary: `${actor.name}原欲动工筑造「${spec.name}」，因建材不足改为先行备料（木材 +1）`,
        innerThought: decision.innerThought,
      });
      return { handled: true, events, legends };
    }

    consumeResource(run, actor, 'wood', woodCost);
    consumeResource(run, actor, 'fish', fishCost);
    consumeResource(run, actor, 'water', waterCost);

    actor.zone = spec.zoneHint;
    const zName = getWorldZone(run.world, spec.zoneHint).name;
    const structure: CampStructure = {
      id: `struct_${chosenType}_${day}`,
      type: chosenType,
      name: spec.name,
      zone: spec.zoneHint,
      builtDay: day,
      builderId: actor.id,
      builderName: actor.name,
      durability: 100,
      effectDesc: spec.effectDesc,
    };

    run.structures!.push(structure);
    actor.stats.buildsCount = (actor.stats.buildsCount ?? 0) + 1;
    adjustStat(actor, 'sanity', 8);
    actor.lastActionSummary = `在${zName}筑成营地设施「${spec.name}」`;

    for (const peer of living) {
      if (peer.id !== actor.id) {
        adjustTrust(peer, actor.id, 7);
        pushMemory(
          peer,
          `第${day}天：${actor.name}在${zName}建成了「${spec.name}」（${spec.effectDesc}），众人对其刮目相看。`,
        );
      }
    }
    pushMemory(
      actor,
      `第${day}天：你亲手在${zName}筑起「${spec.name}」，在荒岛上刻下了属于文明的桩基。`,
    );

    events.push({
      id: nextEventId(),
      day,
      kind: 'structure',
      visibility: 'public',
      zone: spec.zoneHint,
      actorId: actor.id,
      actorName: actor.name,
      summary: `【营地筑造】${actor.name}在${zName}建成了「${spec.name}」！`,
      detail: `${spec.effectDesc}（耗材：木 ${woodCost}${fishCost ? ` / 鱼 ${fishCost}` : ''}${waterCost ? ` / 水 ${waterCost}` : ''}）`,
      innerThought: decision.innerThought,
    });

    legends.push({
      id: nextLegendId(),
      day,
      eraName: formatEraName(run.era),
      title: `荒礁筑基 · ${spec.name}`,
      chronicle: `第 ${day} 日，${actor.name}以浮木锈铁在${zName}筑成「${spec.name}」，让漂流礁第一次有了超越兽群的营地雏形。`,
      tone: 'ascension',
    });

    return { handled: true, events, legends };
  }

  // =========================================================================
  // 2. EXPLORE (废墟探索 / 遗物发掘)
  // =========================================================================
  if (decision.action === 'explore') {
    actor.stats.explorationsCount = (actor.stats.explorationsCount ?? 0) + 1;
    const zDef = getWorldZone(run.world, actor.zone);
    const zName = zDef.name;

    // Priority A: Reclaim any dropped unheld artifact already lying in this zone.
    const droppedHere = (run.artifacts ?? []).find(
      (a) => !a.holderId && a.foundZone === actor.zone,
    );
    if (droppedHere && rng() < 0.78) {
      droppedHere.holderId = actor.id;
      droppedHere.discoveredDay ??= day;
      actor.artifactIds ??= [];
      if (!actor.artifactIds.includes(droppedHere.id)) {
        actor.artifactIds.push(droppedHere.id);
      }
      adjustStat(actor, 'sanity', 7);
      actor.lastActionSummary = `在${zName}拾获遗落传奇遗物「${droppedHere.name}」`;

      pushMemory(
        actor,
        `第${day}天：你在${zName}碎砾间重新寻获传奇遗物「${droppedHere.name}」（${droppedHere.effectDesc}）！`,
      );
      for (const peer of living) {
        if (peer.id !== actor.id) {
          pushMemory(
            peer,
            `第${day}天：${actor.name}在${zName}拾获了无主遗物「${droppedHere.name}」。`,
          );
        }
      }

      events.push({
        id: nextEventId(),
        day,
        kind: 'artifact',
        visibility: 'public',
        zone: actor.zone,
        actorId: actor.id,
        actorName: actor.name,
        summary: `【遗物易主】${actor.name}在${zName}寻获了无主传奇遗物「${droppedHere.name}」！`,
        detail: `${droppedHere.originStory}（效果：${droppedHere.effectDesc}）`,
        innerThought: decision.innerThought,
      });
      return { handled: true, events, legends };
    }

    // Priority B: Excavate hidden procedural artifacts from run.world.hiddenArtifacts.
    const foundIds = new Set((run.artifacts ?? []).map((a) => a.id));
    const undiscovered = (run.world?.hiddenArtifacts ?? []).filter(
      (a) => !foundIds.has(a.id),
    );
    const localHidden = undiscovered.filter((a) => a.foundZone === actor.zone);
    const candidateArtifact =
      localHidden.length > 0
        ? localHidden[Math.floor(rng() * localHidden.length)]
        : undiscovered.length > 0
          ? undiscovered[Math.floor(rng() * undiscovered.length)]
          : undefined;

    const discoveryChance = hasWorldMutator(run.world, 'cursed_wreckage')
      ? 0.65
      : 0.45;

    if (candidateArtifact && rng() < discoveryChance) {
      const claimed: IslandArtifact = {
        ...candidateArtifact,
        foundZone: actor.zone,
        discoveredDay: day,
        holderId: actor.id,
      };
      run.artifacts!.push(claimed);
      actor.artifactIds ??= [];
      if (!actor.artifactIds.includes(claimed.id)) {
        actor.artifactIds.push(claimed.id);
      }
      adjustStat(actor, 'sanity', 9);
      actor.lastActionSummary = `在${zName}掘出传奇遗物「${claimed.name}」`;

      pushMemory(
        actor,
        `第${day}天：【传奇出土】你在${zName}深处掘出旧世遗物「${claimed.name}」——${claimed.effectDesc}。`,
      );
      for (const peer of living) {
        if (peer.id !== actor.id) {
          pushMemory(
            peer,
            `第${day}天：${actor.name}在${zName}发掘出传说遗物「${claimed.name}」（${claimed.effectDesc}），全岛为之侧目。`,
          );
        }
      }

      events.push({
        id: nextEventId(),
        day,
        kind: 'artifact',
        visibility: 'public',
        zone: actor.zone,
        actorId: actor.id,
        actorName: actor.name,
        summary: `【遗物出土】${actor.name}探索${zName}，竟掘出传奇遗物「${claimed.name}」！`,
        detail: `${claimed.originStory}（效果：${claimed.effectDesc}）`,
        innerThought: decision.innerThought,
      });

      legends.push({
        id: nextLegendId(),
        day,
        eraName: formatEraName(run.era),
        title: `遗物出土 · ${claimed.name}`,
        chronicle: `第 ${day} 日，${actor.name}深入${zName}残骸，令沉睡已久的传奇遗物「${claimed.name}」重见天日，彻底改写了岛上筹码。`,
        tone: 'discovery',
      });
      return { handled: true, events, legends };
    }

    // Priority C: Non-artifact exploration outcome (trap vs cache vs lore clue).
    const trapChance = clamp(zDef.hazardLevel / 250, 0.14, 0.38);
    const roll = rng();

    if (roll < trapChance) {
      adjustStat(actor, 'hp', -12);
      adjustStat(actor, 'sanity', -6);
      const getFever =
        !hasCondition(actor, 'salt_fever') &&
        (hasWorldMutator(run.world, 'bitter_tide') ||
          actor.zone === 'shore' ||
          actor.zone === 'spring') &&
        rng() < 0.45;

      if (getFever) {
        addOrUpdateCondition(actor, {
          type: 'salt_fever',
          label: '黑盐热',
          sinceDay: day,
          severity: 1,
          detail: `探索${zName}时吸入腐潮毒雾所致`,
        });
        actor.lastActionSummary = `探索${zName}触及毒潮残骸，染上「黑盐热」`;
        pushMemory(
          actor,
          `第${day}天：你在${zName}翻动腐锈暗舱时吸入黑盐毒雾，高热咳盐、体力大损！`,
        );
        events.push({
          id: nextEventId(),
          day,
          kind: 'disease',
          visibility: 'public',
          zone: actor.zone,
          actorId: actor.id,
          actorName: actor.name,
          summary: `【探索遇险】${actor.name}深入${zName}废墟误触黑盐腐雾，染上「黑盐热」（生命 -12）！`,
          innerThought: decision.innerThought,
        });
      } else {
        addOrUpdateCondition(actor, {
          type: 'injured',
          label: '探索重伤',
          sinceDay: day,
          severity: 1,
          detail: `在${zName}被锈铁与落石划伤`,
        });
        actor.lastActionSummary = `探索${zName}时踩塌碎岩负伤`;
        pushMemory(
          actor,
          `第${day}天：你在${zName}探查岩隙时脚下塌陷，被锈铁划开深口（生命 -12，负伤），急需救治或休整。`,
        );
        events.push({
          id: nextEventId(),
          day,
          kind: 'disease',
          visibility: 'public',
          zone: actor.zone,
          actorId: actor.id,
          actorName: actor.name,
          summary: `【探索遇险】${actor.name}在${zName}翻找暗隙时踩塌碎岩重伤（生命 -12）！`,
          innerThought: decision.innerThought,
        });
      }
      return { handled: true, events, legends };
    }

    if (roll < trapChance + 0.48) {
      const resource: 'fish' | 'wood' | 'water' =
        actor.zone === 'shore'
          ? 'fish'
          : actor.zone === 'forest'
            ? 'wood'
            : actor.zone === 'spring'
              ? 'water'
              : (['fish', 'wood', 'water'] as const)[
                  Math.floor(rng() * 3)
                ];
      const gain = villagerHasArtifactEffect(run, actor.id, 'harvest_boost')
        ? 3
        : 2;
      actor.inventory[resource] += gain;
      adjustStat(actor, 'sanity', 4);
      const rLabel =
        resource === 'fish' ? '鱼干' : resource === 'wood' ? '木材' : '淡水';
      actor.lastActionSummary = `在${zName}暗隙搜出隐秘物资 ${rLabel} +${gain}`;
      pushMemory(
        actor,
        `第${day}天：你仔细搜查${zName}角落，意外翻出前人藏匿的 ${rLabel} ${gain} 份。`,
      );
      events.push({
        id: nextEventId(),
        day,
        kind: 'action',
        visibility: 'zone',
        zone: actor.zone,
        actorId: actor.id,
        actorName: actor.name,
        summary: `【废墟搜寻】${actor.name}探索${zName}隐秘角落，收获私藏物资 ${rLabel} +${gain}`,
        innerThought: decision.innerThought,
      });
      return { handled: true, events, legends };
    }

    // Old-world clue / history fragment.
    adjustStat(actor, 'sanity', 5);
    actor.lastActionSummary = `在${zName}发现一段旧世前史刻痕`;
    const historyHint =
      zDef.historyLine || '旧世铁牌上残留着第39号渡盐船失事前的潦草警句。';
    pushMemory(
      actor,
      `第${day}天：你在${zName}石缝里发现一段尘封残页与刻痕：「${historyHint}」。`,
    );
    events.push({
      id: nextEventId(),
      day,
      kind: 'action',
      visibility: 'zone',
      zone: actor.zone,
      actorId: actor.id,
      actorName: actor.name,
      summary: `【废墟探秘】${actor.name}在${zName}辨识出一则旧世秘闻线索`,
      detail: historyHint,
      innerThought: decision.innerThought,
    });
    return { handled: true, events, legends };
  }

  // =========================================================================
  // 3. TREAT (医疗救治)
  // =========================================================================
  if (decision.action === 'treat') {
    const curableTypes: ConditionType[] = [
      'salt_fever',
      'injured',
      'paranoia_rot',
    ];
    const hasCurable = (v: VillagerState): boolean =>
      curableTypes.some((t) => hasCondition(v, t));

    let patient = decision.targetVillagerId
      ? living.find((v) => v.id === decision.targetVillagerId)
      : undefined;

    if (!patient || (!hasCurable(patient) && patient.hp >= 95)) {
      const sameZoneCandidates = living
        .filter((v) => v.zone === actor.zone)
        .sort((a, b) => {
          const aSick = hasCurable(a) ? 0 : 1;
          const bSick = hasCurable(b) ? 0 : 1;
          if (aSick !== bSick) return aSick - bSick;
          return a.hp - b.hp;
        });
      const needyInZone = sameZoneCandidates.find(
        (v) => hasCurable(v) || v.hp < 95,
      );
      if (needyInZone) {
        patient = needyInZone;
      } else if (!patient) {
        const needyAnywhere = [...living]
          .filter((v) => hasCurable(v) || v.hp < 90)
          .sort((a, b) => a.hp - b.hp)[0];
        patient = needyAnywhere ?? actor;
      }
    }

    actor.zone = patient.zone;
    const zName = getWorldZone(run.world, patient.zone).name;
    const medArtifact = villagerHasArtifactEffect(run, actor.id, 'medical');
    const hpGain = medArtifact ? 28 : 18;
    const sanityGain = medArtifact ? 12 : 7;

    adjustStat(patient, 'hp', hpGain);
    adjustStat(patient, 'sanity', sanityGain);

    const curedLabels: string[] = [];
    if (removeCondition(patient, 'salt_fever')) curedLabels.push('黑盐热');
    if (removeCondition(patient, 'injured')) curedLabels.push('重伤');
    if (removeCondition(patient, 'paranoia_rot')) curedLabels.push('猜忌蚀心');

    actor.stats.healsCount = (actor.stats.healsCount ?? 0) + 1;
    const isSelf = patient.id === actor.id;

    if (!isSelf) {
      adjustTrust(patient, actor.id, 16);
      adjustTrust(actor, patient.id, 4);
      adjustRomance(patient, actor, 8, 5);
      actor.lastActionSummary = `在${zName}悉心救治了${patient.name}${curedLabels.length > 0 ? `（治愈${curedLabels.join('、')}）` : ''}`;

      pushMemory(
        actor,
        `第${day}天：你在${zName}替${patient.name}敷药清创${medArtifact ? `（借助遗物「${medArtifact.name}」）` : ''}，挽回了对方元气。`,
      );
      pushMemory(
        patient,
        `第${day}天：${actor.name}在${zName}悉心救治了你（生命 +${hpGain}${curedLabels.length > 0 ? `，痊愈：${curedLabels.join('、')}` : ''}），这份救命恩情令你既感激又心动。`,
      );
    } else {
      actor.lastActionSummary = `在${zName}自行敷药疗伤${curedLabels.length > 0 ? `（治愈${curedLabels.join('、')}）` : ''}`;
      pushMemory(
        actor,
        `第${day}天：你在${zName}用草药盐水自行清创调息（生命 +${hpGain}${curedLabels.length > 0 ? `，清除${curedLabels.join('、')}` : ''}）。`,
      );
    }

    events.push({
      id: nextEventId(),
      day,
      kind: curedLabels.length > 0 ? 'disease' : 'action',
      visibility: 'public',
      zone: patient.zone,
      actorId: actor.id,
      actorName: actor.name,
      targetId: isSelf ? undefined : patient.id,
      targetName: isSelf ? undefined : patient.name,
      summary: isSelf
        ? `【自我疗伤】${actor.name}在${zName}自行敷药疗伤（生命 +${hpGain}${curedLabels.length > 0 ? `，治愈${curedLabels.join('、')}` : ''}）`
        : `【悬壶救治】${actor.name}在${zName}悉心救治${patient.name}（生命 +${hpGain}${curedLabels.length > 0 ? `，治愈${curedLabels.join('、')}` : ''}）`,
      detail: medArtifact
        ? `传奇遗物「${medArtifact.name}」发挥奇效，药到病除。`
        : undefined,
      innerThought: decision.innerThought,
    });
    return { handled: true, events, legends };
  }

  // =========================================================================
  // 4. RITUAL (秘仪：bless / curse / cult)
  // =========================================================================
  actor.stats.ritualsCount = (actor.stats.ritualsCount ?? 0) + 1;
  const zName = getWorldZone(run.world, actor.zone).name;
  const ritualKind: 'bless' | 'curse' | 'cult' =
    decision.ritualKind ??
    (decision.targetVillagerId ? 'curse' : 'bless');

  const hasShrine = hasStructure(run, 'shrine');
  const obeliskArt = villagerHasArtifactEffect(run, actor.id, 'obelisk_power');
  const cultMutator = hasWorldMutator(run.world, 'blood_cult_ruins');
  const powerTier =
    (hasShrine ? 1 : 0) + (obeliskArt ? 1 : 0) + (cultMutator ? 1 : 0);

  if (ritualKind === 'bless') {
    const blessedTarget =
      (decision.targetVillagerId
        ? living.find((v) => v.id === decision.targetVillagerId)
        : undefined) ?? actor;

    const sanityGain = 12 + powerTier * 4;
    adjustStat(blessedTarget, 'sanity', sanityGain);
    adjustStat(blessedTarget, 'hp', 4);
    addOrUpdateCondition(blessedTarget, {
      type: 'blessed',
      label: '黑盐祝圣',
      sinceDay: day,
      severity: 1 + powerTier,
      sourceId: actor.id,
      detail: `受${actor.name}秘仪赐福，神智澄明`,
    });

    if (blessedTarget.id !== actor.id) {
      adjustTrust(blessedTarget, actor.id, 10);
      adjustRomance(blessedTarget, actor, 4, 2);
      pushMemory(
        blessedTarget,
        `第${day}天：${actor.name}在${zName}为你主持黑盐赐福秘仪，低吟声令你焦虑顿消（心智 +${sanityGain}）。`,
      );
    }
    pushMemory(
      actor,
      `第${day}天：你在${zName}借黑盐与火灰完成赐福秘仪，为${blessedTarget.id === actor.id ? '自己' : blessedTarget.name}稳住心神。`,
    );
    actor.lastActionSummary = `在${zName}为${blessedTarget.id === actor.id ? '自己' : blessedTarget.name}主持赐福秘仪`;

    events.push({
      id: nextEventId(),
      day,
      kind: 'ritual',
      visibility: 'public',
      zone: actor.zone,
      actorId: actor.id,
      actorName: actor.name,
      targetId: blessedTarget.id === actor.id ? undefined : blessedTarget.id,
      targetName:
        blessedTarget.id === actor.id ? undefined : blessedTarget.name,
      summary: `【秘仪·赐福】${actor.name}在${zName}点燃盐灰为${blessedTarget.id === actor.id ? '自身' : blessedTarget.name}祝圣祈福（心智 +${sanityGain}）`,
      detail: decision.publicSpeech || decision.inscriptionText,
      innerThought: decision.innerThought,
    });
    return { handled: true, events, legends };
  }

  if (ritualKind === 'curse') {
    const others = living.filter((v) => v.id !== actor.id);
    const victim =
      (decision.targetVillagerId
        ? others.find((v) => v.id === decision.targetVillagerId)
        : undefined) ??
      [...others].sort(
        (a, b) => (actor.trust[a.id] ?? 0) - (actor.trust[b.id] ?? 0),
      )[0];

    if (!victim) {
      adjustStat(actor, 'sanity', -4);
      actor.lastActionSummary = `在${zName}对着空海诵念咒辞`;
      events.push({
        id: nextEventId(),
        day,
        kind: 'ritual',
        visibility: 'zone',
        zone: actor.zone,
        actorId: actor.id,
        actorName: actor.name,
        summary: `${actor.name}在${zName}低声诵念诡异咒辞，海风骤寒`,
        innerThought: decision.innerThought,
      });
      return { handled: true, events, legends };
    }

    const shielded = Boolean(
      villagerHasArtifactEffect(run, victim.id, 'sanity_shield'),
    );
    const sanityLoss = shielded ? 6 : 14 + powerTier * 4;
    adjustStat(victim, 'sanity', -sanityLoss);
    adjustTrust(victim, actor.id, -18);

    const rotChance = shielded
      ? 0.15
      : clamp(0.45 + powerTier * 0.15, 0.45, 0.9);
    const afflicted = rng() < rotChance;
    if (afflicted) {
      addOrUpdateCondition(victim, {
        type: 'paranoia_rot',
        label: '猜忌蚀心',
        sinceDay: day,
        severity: 1 + powerTier,
        sourceId: actor.id,
        detail: `遭${actor.name}黑盐诅咒侵扰，夜不能寐`,
      });
    }

    actor.lastActionSummary = `在${zName}以黑盐秘仪诅咒${victim.name}`;
    pushMemory(
      actor,
      `第${day}天：你在${zName}刻画${victim.name}之名施下黑盐诅咒，看着晦暗恐惧慢慢渗入岛民心底。`,
    );
    pushMemory(
      victim,
      `第${day}天：${actor.name}竟在${zName}当众对你施展黑盐恶咒，寒意顺脊背爬升（心智 -${sanityLoss}${afflicted ? '，染上「猜忌蚀心」' : ''}）！`,
    );

    events.push({
      id: nextEventId(),
      day,
      kind: 'ritual',
      visibility: 'public',
      zone: actor.zone,
      actorId: actor.id,
      actorName: actor.name,
      targetId: victim.id,
      targetName: victim.name,
      summary: `【秘仪·诅咒】${actor.name}在${zName}以黑盐涂名诅咒${victim.name}（心智 -${sanityLoss}${afflicted ? '，染上「猜忌蚀心」' : ''}）！`,
      detail:
        decision.publicSpeech ||
        '「黑潮记名，石碑追影——违逆此岛者必先失心！」',
      innerThought: decision.innerThought,
    });
    return { handled: true, events, legends };
  }

  // ritualKind === 'cult' (创立或壮大秘密结社)
  const minAllyTrust = cultMutator ? 4 : 14;
  const existingFaction = actor.factionId
    ? (run.factions ?? []).find((f) => f.id === actor.factionId)
    : undefined;

  const sameZoneAllies = living.filter(
    (v) =>
      v.id !== actor.id &&
      !v.factionId &&
      v.zone === actor.zone &&
      (v.trust[actor.id] ?? 0) >= minAllyTrust,
  );
  const fallbackAllies =
    sameZoneAllies.length > 0
      ? sameZoneAllies
      : living
          .filter(
            (v) =>
              v.id !== actor.id &&
              !v.factionId &&
              (v.trust[actor.id] ?? 0) >= minAllyTrust + 6,
          )
          .sort((a, b) => (b.trust[actor.id] ?? 0) - (a.trust[actor.id] ?? 0))
          .slice(0, 2);

  if (existingFaction) {
    const recruit = fallbackAllies[0];
    if (recruit) {
      recruit.factionId = existingFaction.id;
      if (!existingFaction.memberIds.includes(recruit.id)) {
        existingFaction.memberIds.push(recruit.id);
      }
      adjustTrust(actor, recruit.id, 10);
      adjustTrust(recruit, actor.id, 12);
      adjustStat(actor, 'sanity', 5);
      adjustStat(recruit, 'sanity', 6);
      actor.lastActionSummary = `纳${recruit.name}加入结社「${existingFaction.name}」`;

      pushMemory(
        recruit,
        `第${day}天：你响应${actor.name}的秘仪召唤，宣誓加入秘密结社「${existingFaction.name}」。`,
      );
      pushMemory(
        actor,
        `第${day}天：你在${zName}主持入会秘仪，成功将${recruit.name}吸纳入「${existingFaction.name}」。`,
      );

      events.push({
        id: nextEventId(),
        day,
        kind: 'ritual',
        visibility: 'zone',
        zone: actor.zone,
        actorId: actor.id,
        actorName: actor.name,
        targetId: recruit.id,
        targetName: recruit.name,
        summary: `【密会纳新】${actor.name}在${zName}主持仪式，吸纳${recruit.name}加入「${existingFaction.name}」`,
        detail: existingFaction.creed,
        innerThought: decision.innerThought,
      });
      return { handled: true, events, legends };
    }

    // No recruit available: strengthen existing faction morale.
    for (const memberId of existingFaction.memberIds) {
      const m = living.find((v) => v.id === memberId);
      if (m) adjustStat(m, 'sanity', 6);
    }
    actor.lastActionSummary = `主持「${existingFaction.name}」秘仪凝聚教众`;
    events.push({
      id: nextEventId(),
      day,
      kind: 'ritual',
      visibility: 'zone',
      zone: actor.zone,
      actorId: actor.id,
      actorName: actor.name,
      summary: `【结社密仪】${actor.name}在${zName}主持「${existingFaction.name}」秘仪，稳固成员心志`,
      innerThought: decision.innerThought,
    });
    return { handled: true, events, legends };
  }

  // Found a brand new secret faction!
  if (fallbackAllies.length > 0) {
    const template = pickUnusedFactionTemplate(run, rng);
    const members = [actor, ...fallbackAllies.slice(0, 2)];
    const faction: CampFaction = {
      id: `faction_${day}_${(run.factions?.length ?? 0) + 1}`,
      name: template.name,
      creed: decision.publicSpeech?.trim() || template.creed,
      color: template.color,
      foundedDay: day,
      founderId: actor.id,
      memberIds: members.map((m) => m.id),
    };
    run.factions!.push(faction);

    for (const m of members) {
      m.factionId = faction.id;
      adjustStat(m, 'sanity', 8);
      for (const o of members) {
        if (o.id !== m.id) adjustTrust(m, o.id, 10);
      }
      pushMemory(
        m,
        `第${day}天：【结社誓盟】你与${members
          .filter((x) => x.id !== m.id)
          .map((x) => x.name)
          .join('、')}在${zName}结成秘密结社「${faction.name}」——${faction.creed}`,
      );
    }

    const memberNames = members.map((m) => m.name).join('、');
    actor.lastActionSummary = `在${zName}创立秘密结社「${faction.name}」`;

    events.push({
      id: nextEventId(),
      day,
      kind: 'ritual',
      visibility: 'public',
      zone: actor.zone,
      actorId: actor.id,
      actorName: actor.name,
      summary: `【结社成立】${actor.name}在${zName}借黑盐秘仪创立结社「${faction.name}」（成员：${memberNames}）！`,
      detail: faction.creed,
      innerThought: decision.innerThought,
    });

    legends.push({
      id: nextLegendId(),
      day,
      eraName: formatEraName(run.era),
      title: `暗礁立会 · ${faction.name}`,
      chronicle: `第 ${day} 日，${memberNames}在${zName}以盐灰滴血立誓，创立「${faction.name}」，孤岛自此有了秘密派系之争。`,
      tone: 'omen',
    });
    return { handled: true, events, legends };
  }

  // Alone & no willing ally: solitary omen ritual.
  adjustStat(actor, 'sanity', 6);
  actor.lastActionSummary = `在${zName}独自举行黑盐秘仪祈祷`;
  pushMemory(
    actor,
    `第${day}天：你在${zName}独自以黑盐画阵低诵，虽暂无人响应结社，却感到了奇异的冷静。`,
  );
  events.push({
    id: nextEventId(),
    day,
    kind: 'ritual',
    visibility: 'zone',
    zone: actor.zone,
    actorId: actor.id,
    actorName: actor.name,
    summary: `【孤身秘仪】${actor.name}在${zName}独自设坛诵念，暗中酝酿结社之念`,
    innerThought: decision.innerThought,
  });
  return { handled: true, events, legends };
}

export function processNightlyDfSystems(
  run: GameRun,
  day: number,
  _weather: WeatherType,
  rng: () => number,
  nextEventId: () => string,
  nextLegendId: () => string,
): { events: DayEvent[]; legends: LegendEntry[] } {
  ensureDfState(run);
  const events: DayEvent[] = [];
  const legends: LegendEntry[] = [];
  const living = run.villagers.filter((v) => v.alive && !v.exiled);
  const livingMap = new Map(living.map((v) => [v.id, v]));

  // 1. Structure passive production & morale buffs.
  if (hasStructure(run, 'smokehouse') && day % 2 === 0) {
    run.granary.fish += 1;
    events.push({
      id: nextEventId(),
      day,
      kind: 'structure',
      visibility: 'public',
      zone: 'shore',
      summary: '【设施产出】熏鱼工坊慢火熏成海货，公共粮仓鱼干 +1',
    });
  }

  if (hasStructure(run, 'still')) {
    run.granary.water += 1;
    events.push({
      id: nextEventId(),
      day,
      kind: 'structure',
      visibility: 'public',
      zone: 'spring',
      summary: '【设施产出】淡泉蒸馏棚一夜凝水，公共粮仓淡水 +1',
    });
  }

  if (hasStructure(run, 'shrine')) {
    for (const v of living) {
      if (
        v.zone === 'obelisk' ||
        hasCondition(v, 'blessed') ||
        Boolean(v.factionId)
      ) {
        adjustStat(v, 'sanity', 3);
      }
    }
  }

  // 2. Condition evolution & contagion.
  for (const v of living) {
    const conds = [...(v.conditions ?? [])];
    for (const cond of conds) {
      if (cond.type === 'salt_fever') {
        adjustStat(v, 'hp', -7);
        adjustStat(v, 'sanity', -4);

        // 28% contagion to another healthy villager in the same zone.
        const zoneTargets = living.filter(
          (peer) =>
            peer.id !== v.id &&
            peer.zone === v.zone &&
            !hasCondition(peer, 'salt_fever'),
        );
        if (zoneTargets.length > 0 && rng() < 0.28) {
          const infected =
            zoneTargets[Math.floor(rng() * zoneTargets.length)];
          addOrUpdateCondition(infected, {
            type: 'salt_fever',
            label: '黑盐热',
            sinceDay: day,
            severity: 1,
            sourceId: v.id,
            detail: `与${v.name}同处一区时被传染`,
          });
          pushMemory(
            infected,
            `第${day}天：同处一区的${v.name}咳出的咸雾传染了你——你染上了「黑盐热」，急需救治！`,
          );
          events.push({
            id: nextEventId(),
            day,
            kind: 'disease',
            visibility: 'public',
            zone: v.zone,
            actorId: infected.id,
            actorName: infected.name,
            summary: `【瘟疫扩散】${infected.name}在${getWorldZone(run.world, v.zone).name}被${v.name}传染了「黑盐热」！`,
          });
        }

        // Natural recovery chance after 4 days.
        if (day - cond.sinceDay >= 4 && rng() < 0.42) {
          removeCondition(v, 'salt_fever');
          adjustStat(v, 'sanity', 5);
          pushMemory(
            v,
            `第${day}天：熬过连日高热后，你的「黑盐热」竟奇迹般退烧自愈了。`,
          );
          events.push({
            id: nextEventId(),
            day,
            kind: 'disease',
            visibility: 'public',
            zone: v.zone,
            actorId: v.id,
            actorName: v.name,
            summary: `【病愈】${v.name}硬扛过连日高烧，「黑盐热」终于自然退去`,
          });
        }
      } else if (cond.type === 'paranoia_rot') {
        const shielded = Boolean(
          villagerHasArtifactEffect(run, v.id, 'sanity_shield'),
        );
        if (shielded) {
          removeCondition(v, 'paranoia_rot');
          pushMemory(
            v,
            `第${day}天：随身遗物的清冷微光驱散了缠绕心头的「猜忌蚀心」。`,
          );
        } else {
          adjustStat(v, 'sanity', -6);
          const peers = living.filter((p) => p.id !== v.id);
          if (peers.length > 0) {
            const suspect = peers[Math.floor(rng() * peers.length)];
            adjustTrust(v, suspect.id, -5);
            pushMemory(
              v,
              `第${day}天：【猜忌蚀心】幻听与多疑折磨着你，你总觉得${suspect.name}深夜在背后磨刀谋算你。`,
            );
          }
          if (day - cond.sinceDay >= 5 && rng() < 0.35) {
            removeCondition(v, 'paranoia_rot');
          }
        }
      } else if (cond.type === 'injured') {
        if (v.lastAction === 'rest' || day - cond.sinceDay >= 4) {
          removeCondition(v, 'injured');
          adjustStat(v, 'hp', 6);
          pushMemory(
            v,
            `第${day}天：经过静养，你的外伤已结痂愈合，行动恢复如常。`,
          );
        } else {
          adjustStat(v, 'hp', -3);
        }
      } else if (cond.type === 'blessed') {
        adjustStat(v, 'sanity', 4);
        if (day - cond.sinceDay >= 5) {
          removeCondition(v, 'blessed');
        }
      }
    }
  }

  // 3. Spontaneous secret faction emergence (up to 3 total factions).
  if ((run.factions ?? []).length < 3) {
    const unaffiliated = living.filter((v) => !v.factionId);
    let formedGroup: VillagerState[] | undefined;

    for (let i = 0; i < unaffiliated.length && !formedGroup; i += 1) {
      const a = unaffiliated[i];
      const candidates = unaffiliated.filter((b) => {
        if (b.id === a.id) return false;
        const ab = a.trust[b.id] ?? 0;
        const ba = b.trust[a.id] ?? 0;
        const isLoverPair =
          a.spouseId === b.id || (a.loverIds ?? []).includes(b.id);
        return (
          (ab >= 28 && ba >= 28) ||
          (isLoverPair && ab >= 18 && ba >= 18)
        );
      });
      if (candidates.length > 0) {
        formedGroup = [a, ...candidates.slice(0, 2)];
      }
    }

    if (formedGroup && formedGroup.length >= 2) {
      const template = pickUnusedFactionTemplate(run, rng);
      const founder = formedGroup[0];
      const faction: CampFaction = {
        id: `faction_${day}_${(run.factions?.length ?? 0) + 1}`,
        name: template.name,
        creed: template.creed,
        color: template.color,
        foundedDay: day,
        founderId: founder.id,
        memberIds: formedGroup.map((m) => m.id),
      };
      run.factions!.push(faction);

      const names = formedGroup.map((m) => m.name).join('、');
      for (const m of formedGroup) {
        m.factionId = faction.id;
        adjustStat(m, 'sanity', 6);
        pushMemory(
          m,
          `第${day}天：【秘密结社】你与高度互信的同伴（${names}）暗中结成「${faction.name}」——${faction.creed}`,
        );
      }

      events.push({
        id: nextEventId(),
        day,
        kind: 'ritual',
        visibility: 'public',
        zone: founder.zone,
        actorId: founder.id,
        actorName: founder.name,
        summary: `【秘密结社涌现】${names}因深厚默契自发结成「${faction.name}」！`,
        detail: faction.creed,
      });

      legends.push({
        id: nextLegendId(),
        day,
        eraName: formatEraName(run.era),
        title: `同盟初立 · ${faction.name}`,
        chronicle: `第 ${day} 日夜，${names}在荒岛暗流中彼此托付，自发结成「${faction.name}」，成为左右营地风向的新势力。`,
        tone: 'omen',
      });
    }
  }

  // 4. Artifact inheritance or drop when holder dies / is exiled.
  for (const artifact of run.artifacts ?? []) {
    if (!artifact.holderId) continue;
    const holder = run.villagers.find((v) => v.id === artifact.holderId);
    if (!holder || (holder.alive && !holder.exiled)) continue;

    holder.artifactIds = (holder.artifactIds ?? []).filter(
      (id) => id !== artifact.id,
    );

    const heir = holder.spouseId ? livingMap.get(holder.spouseId) : undefined;
    if (heir) {
      artifact.holderId = heir.id;
      heir.artifactIds ??= [];
      if (!heir.artifactIds.includes(artifact.id)) {
        heir.artifactIds.push(artifact.id);
      }
      pushMemory(
        heir,
        `第${day}天：【遗物承继】伴侣${holder.name}离世/远去后，传奇遗物「${artifact.name}」留在了你的掌心（${artifact.effectDesc}）。`,
      );
      events.push({
        id: nextEventId(),
        day,
        kind: 'artifact',
        visibility: 'public',
        zone: heir.zone,
        actorId: heir.id,
        actorName: heir.name,
        summary: `【遗物继承】${holder.name}的传奇遗物「${artifact.name}」已由伴侣${heir.name}承继`,
      });
    } else {
      artifact.holderId = undefined;
      artifact.foundZone = holder.zone;
      const dropZoneName = getWorldZone(run.world, holder.zone).name;
      for (const peer of living) {
        pushMemory(
          peer,
          `第${day}天：${holder.name}持有的传奇遗物「${artifact.name}」遗落在了${dropZoneName}，谁先探索便可能占为己有。`,
        );
      }
      events.push({
        id: nextEventId(),
        day,
        kind: 'artifact',
        visibility: 'public',
        zone: holder.zone,
        summary: `【遗物遗落】随${holder.name}陨落，传奇遗物「${artifact.name}」散落于${dropZoneName}待人重寻！`,
      });
    }
  }

  return { events, legends };
}

export function applyDfGodIntervention(
  run: GameRun,
  day: number,
  intervention: GodIntervention,
  rng: () => number,
  nextEventId: () => string,
  nextLegendId: () => string,
): { handled: boolean; events: DayEvent[]; legends: LegendEntry[] } {
  if (
    intervention.type !== 'salt_plague' &&
    intervention.type !== 'drop_artifact'
  ) {
    return { handled: false, events: [], legends: [] };
  }

  ensureDfState(run);
  const events: DayEvent[] = [];
  const legends: LegendEntry[] = [];
  const living = run.villagers.filter((v) => v.alive && !v.exiled);
  if (living.length === 0) {
    return { handled: true, events, legends };
  }

  // =========================================================================
  // 1. SALT_PLAGUE (黑盐瘟潮)
  // =========================================================================
  if (intervention.type === 'salt_plague') {
    const healthy = living.filter((v) => !hasCondition(v, 'salt_fever'));
    const target =
      (intervention.targetVillagerId
        ? living.find((v) => v.id === intervention.targetVillagerId)
        : undefined) ??
      (healthy.length > 0
        ? healthy[Math.floor(rng() * healthy.length)]
        : living[Math.floor(rng() * living.length)]);

    addOrUpdateCondition(target, {
      type: 'salt_fever',
      label: '黑盐热',
      sinceDay: day,
      severity: 2,
      detail: '黑盐瘟潮降临所致，高热咳盐且易传染同区之人',
    });
    adjustStat(target, 'hp', -8);
    adjustStat(target, 'sanity', -8);

    pushMemory(
      target,
      `第${day}天：【黑盐瘟潮】黎明咸雾钻入肺腑，你突发高热、唇边泛起细碎盐霜——你染上了具传染性的「黑盐热」！`,
    );
    for (const peer of living) {
      if (peer.id !== target.id) {
        pushMemory(
          peer,
          `第${day}天：【瘟疫警报】${target.name}突发高热咳盐，疑似染上会传染的「黑盐热」，全岛陷入恐慌！`,
        );
      }
    }

    events.push({
      id: nextEventId(),
      day,
      kind: 'god',
      visibility: 'public',
      zone: target.zone,
      targetId: target.id,
      targetName: target.name,
      summary: `【神谕干预·黑盐瘟潮】一缕毒咸冷雾笼罩${target.name}，瘟疫降临孤岛！`,
    });
    events.push({
      id: nextEventId(),
      day,
      kind: 'disease',
      visibility: 'public',
      zone: target.zone,
      actorId: target.id,
      actorName: target.name,
      summary: `【疫病爆发】${target.name}染上高传染性「黑盐热」（生命 -8），救治还是隔离放逐成为难题！`,
      detail:
        '患者每夜将损耗体力与心智，并与同区接触者存在高传染风险。',
    });
    return { handled: true, events, legends };
  }

  // =========================================================================
  // 2. DROP_ARTIFACT (天降古遗物)
  // =========================================================================
  const chosenTarget = intervention.targetVillagerId
    ? living.find((v) => v.id === intervention.targetVillagerId)
    : undefined;
  const dropZone: ZoneId = chosenTarget
    ? chosenTarget.zone
    : ALL_ZONES[Math.floor(rng() * ALL_ZONES.length)];
  const zName = getWorldZone(run.world, dropZone).name;

  const artifact = rollProceduralArtifact(
    rng,
    dropZone,
    run.world,
    `god_${day}_${Math.floor(rng() * 10000)}`,
  );
  artifact.discoveredDay = day;

  if (chosenTarget) {
    artifact.holderId = chosenTarget.id;
    chosenTarget.artifactIds ??= [];
    if (!chosenTarget.artifactIds.includes(artifact.id)) {
      chosenTarget.artifactIds.push(artifact.id);
    }
    run.artifacts!.push(artifact);
    adjustStat(chosenTarget, 'sanity', 10);

    pushMemory(
      chosenTarget,
      `第${day}天：【天降神物】一道冷光坠入你怀中——你获得了传奇遗物「${artifact.name}」（${artifact.effectDesc}）！`,
    );
    for (const peer of living) {
      if (peer.id !== chosenTarget.id) {
        pushMemory(
          peer,
          `第${day}天：【天降神物】苍穹降下异光，传奇遗物「${artifact.name}」竟落入${chosenTarget.name}手中（${artifact.effectDesc}）！`,
        );
      }
    }

    events.push({
      id: nextEventId(),
      day,
      kind: 'god',
      visibility: 'public',
      zone: dropZone,
      targetId: chosenTarget.id,
      targetName: chosenTarget.name,
      summary: `【神谕干预·天降古遗物】传奇遗物「${artifact.name}」破雾而降，落入${chosenTarget.name}怀中！`,
    });
    events.push({
      id: nextEventId(),
      day,
      kind: 'artifact',
      visibility: 'public',
      zone: dropZone,
      actorId: chosenTarget.id,
      actorName: chosenTarget.name,
      summary: `【神物择主】${chosenTarget.name}获得传奇遗物「${artifact.name}」（${artifact.effectDesc}）`,
      detail: artifact.originStory,
    });
    legends.push({
      id: nextLegendId(),
      day,
      eraName: formatEraName(run.era),
      title: `天降神物 · ${artifact.name}`,
      chronicle: `第 ${day} 日，暗箱苍穹投下传奇遗物「${artifact.name}」，直落${chosenTarget.name}掌中，令全岛觊觎与敬畏交织。`,
      tone: 'discovery',
    });
  } else {
    artifact.holderId = undefined;
    run.artifacts!.push(artifact);

    for (const peer of living) {
      pushMemory(
        peer,
        `第${day}天：【天降神物】一道陨光砸落${zName}，传奇遗物「${artifact.name}」（${artifact.effectDesc}）正静待探索者夺取！`,
      );
    }

    events.push({
      id: nextEventId(),
      day,
      kind: 'god',
      visibility: 'public',
      zone: dropZone,
      summary: `【神谕干预·天降古遗物】一道冷光坠落${zName}，传奇遗物「${artifact.name}」现世引发疯抢！`,
    });
    events.push({
      id: nextEventId(),
      day,
      kind: 'artifact',
      visibility: 'public',
      zone: dropZone,
      summary: `【无主神物】传奇遗物「${artifact.name}」坠落于${zName}（${artifact.effectDesc}），先到探索者得之！`,
      detail: artifact.originStory,
    });
    legends.push({
      id: nextLegendId(),
      day,
      eraName: formatEraName(run.era),
      title: `陨光遗物 · ${artifact.name}`,
      chronicle: `第 ${day} 日，不知名的观测者将传奇遗物「${artifact.name}」抛入${zName}，为孤岛投下新的争夺火种。`,
      tone: 'discovery',
    });
  }

  return { handled: true, events, legends };
}
