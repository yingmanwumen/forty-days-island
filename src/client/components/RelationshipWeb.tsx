import { useMemo, useState } from 'react';
import type {
  CampFaction,
  DayEvent,
  VillagerState,
} from '../../shared/types.js';
import '../panels-extra.css';

interface RelationshipWebProps {
  villagers: VillagerState[];
  selectedVillagerId: string | null;
  onSelectVillager: (villagerId: string) => void;
  onInspectProfile: (villagerId: string) => void;
  factions?: CampFaction[];
  events?: DayEvent[];
}

interface TrustEdge {
  id: string;
  aId: string;
  bId: string;
  aToB: number;
  bToA: number;
  kind: 'ally' | 'hostile' | 'betrayal';
  strong: boolean;
  strength: number; // 0..1
}

interface RomanceEdge {
  id: string;
  aId: string;
  bId: string;
  aToB: number;
  bToA: number;
  isSpouse: boolean;
  isLover: boolean;
  isAffair: boolean;
  hasScandal: boolean;
  kind: 'spouse' | 'lover' | 'scandal' | 'crush' | 'rift' | 'unrequited';
  strong: boolean;
  strength: number;
}

function canonicalPair(id1: string, id2: string): string {
  return id1 < id2 ? `${id1}--${id2}` : `${id2}--${id1}`;
}

export function RelationshipWeb({
  villagers,
  selectedVillagerId,
  onSelectVillager,
  onInspectProfile,
  factions,
  events,
}: RelationshipWebProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [webMode, setWebMode] = useState<'trust' | 'romance'>('trust');

  const cx = 190;
  const cy = 166;
  const ringR = 114;

  const villagerById = useMemo(
    () => new Map(villagers.map((v) => [v.id, v])),
    [villagers],
  );

  const factionByVillagerId = useMemo(() => {
    const map = new Map<string, CampFaction>();
    if (!factions || factions.length === 0) return map;
    for (const fac of factions) {
      for (const mid of fac.memberIds) {
        map.set(mid, fac);
      }
    }
    for (const v of villagers) {
      if (v.factionId && !map.has(v.id)) {
        const found = factions.find((f) => f.id === v.factionId);
        if (found) map.set(v.id, found);
      }
    }
    return map;
  }, [factions, villagers]);

  const nodes = useMemo(() => {
    const count = Math.max(1, villagers.length);
    return villagers.map((v, idx) => {
      const angle = -Math.PI / 2 + (idx / count) * Math.PI * 2;
      return {
        v,
        x: cx + Math.cos(angle) * ringR,
        y: cy + Math.sin(angle) * ringR,
        labelX: cx + Math.cos(angle) * (ringR + 30),
        labelY: cy + Math.sin(angle) * (ringR + 26),
      };
    });
  }, [villagers]);

  const nodeById = useMemo(
    () => new Map(nodes.map((n) => [n.v.id, n])),
    [nodes],
  );

  const scandalEvents = useMemo(
    () => (events ?? []).filter((e) => e.kind === 'scandal'),
    [events],
  );

  const scandalPairKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const ev of scandalEvents) {
      if (ev.actorId && ev.targetId && ev.actorId !== ev.targetId) {
        keys.add(canonicalPair(ev.actorId, ev.targetId));
      } else {
        const text = `${ev.summary} ${ev.detail ?? ''}`;
        const matched = villagers.filter((v) => text.includes(v.name));
        if (matched.length >= 2) {
          keys.add(canonicalPair(matched[0].id, matched[1].id));
        }
      }
    }
    return keys;
  }, [scandalEvents, villagers]);

  const trustEdges = useMemo(() => {
    const out: TrustEdge[] = [];
    for (let i = 0; i < villagers.length; i++) {
      for (let j = i + 1; j < villagers.length; j++) {
        const a = villagers[i];
        const b = villagers[j];
        const aToB = a.trust[b.id] ?? 0;
        const bToA = b.trust[a.id] ?? 0;

        const hasAlly = aToB >= 12 || bToA >= 12;
        const hasStrongAlly = aToB >= 25 || bToA >= 25;
        const hasHostile = aToB <= -10 || bToA <= -10;
        const hasStrongHostile = aToB <= -20 || bToA <= -20;

        if (!hasAlly && !hasHostile) continue;

        let kind: TrustEdge['kind'];
        let strong: boolean;
        let mag: number;
        if (hasAlly && hasHostile) {
          kind = 'betrayal';
          strong = hasStrongAlly || hasStrongHostile;
          mag = Math.max(Math.abs(aToB), Math.abs(bToA));
        } else if (hasHostile) {
          kind = 'hostile';
          strong = hasStrongHostile;
          mag = Math.max(-aToB, -bToA);
        } else {
          kind = 'ally';
          strong = hasStrongAlly;
          mag = Math.max(aToB, bToA);
        }

        out.push({
          id: `${a.id}--${b.id}`,
          aId: a.id,
          bId: b.id,
          aToB,
          bToA,
          kind,
          strong,
          strength: Math.min(1, Math.max(0.28, mag / 65)),
        });
      }
    }
    return out;
  }, [villagers]);

  const romanceEdges = useMemo(() => {
    const out: RomanceEdge[] = [];
    for (let i = 0; i < villagers.length; i++) {
      for (let j = i + 1; j < villagers.length; j++) {
        const a = villagers[i];
        const b = villagers[j];
        const aToB = a.romance?.[b.id] ?? 0;
        const bToA = b.romance?.[a.id] ?? 0;
        const pairKey = canonicalPair(a.id, b.id);

        const isSpouse = a.spouseId === b.id || b.spouseId === a.id;
        const isLover =
          !isSpouse &&
          (Boolean(a.loverIds?.includes(b.id)) ||
            Boolean(b.loverIds?.includes(a.id)));
        const isAffair =
          isLover &&
          ((Boolean(a.spouseId) && a.spouseId !== b.id) ||
            (Boolean(b.spouseId) && b.spouseId !== a.id));
        const hasScandal = scandalPairKeys.has(pairKey) || isAffair;

        const hasCrush = aToB >= 12 || bToA >= 12;
        const hasRift = aToB <= -12 || bToA <= -12;

        if (!isSpouse && !isLover && !hasScandal && !hasCrush && !hasRift) {
          continue;
        }

        let kind: RomanceEdge['kind'];
        if (isSpouse) {
          kind = 'spouse';
        } else if (isLover) {
          kind = 'lover';
        } else if (hasScandal) {
          kind = 'scandal';
        } else if (hasCrush && hasRift) {
          kind = 'unrequited';
        } else if (hasRift) {
          kind = 'rift';
        } else {
          kind = 'crush';
        }

        const mag = Math.max(
          Math.abs(aToB),
          Math.abs(bToA),
          isSpouse ? 75 : isLover ? 58 : hasScandal ? 64 : 0,
        );
        const strong =
          isSpouse || isLover || hasScandal || mag >= 34;

        out.push({
          id: `rom-${a.id}--${b.id}`,
          aId: a.id,
          bId: b.id,
          aToB,
          bToA,
          isSpouse,
          isLover,
          isAffair,
          hasScandal,
          kind,
          strong,
          strength: Math.min(1, Math.max(0.32, mag / 75)),
        });
      }
    }
    return out;
  }, [villagers, scandalPairKeys]);

  // Romance Dossier summary data
  const romanceArchive = useMemo(() => {
    const seenSpouses = new Set<string>();
    const spouses: Array<{ a: VillagerState; b: VillagerState; day?: number }> =
      [];
    const seenLovers = new Set<string>();
    const lovers: Array<{ a: VillagerState; b: VillagerState; affair: boolean }> =
      [];
    const triangles: Array<{ id: string; summary: string; actors: VillagerState[] }> =
      [];
    const pregnancies: Array<{ carrier: VillagerState }> = [];

    for (const v of villagers) {
      if (v.spouseId) {
        const sp = villagerById.get(v.spouseId);
        if (sp) {
          const key = canonicalPair(v.id, sp.id);
          if (!seenSpouses.has(key)) {
            seenSpouses.add(key);
            spouses.push({
              a: v,
              b: sp,
              day: v.marriageDay ?? sp.marriageDay,
            });
          }
        }
      }

      const loverList = (v.loverIds ?? [])
        .map((id) => villagerById.get(id))
        .filter((x): x is VillagerState => Boolean(x) && x!.id !== v.spouseId);

      for (const lv of loverList) {
        const key = canonicalPair(v.id, lv.id);
        if (!seenLovers.has(key)) {
          seenLovers.add(key);
          const affair =
            (Boolean(v.spouseId) && v.spouseId !== lv.id) ||
            (Boolean(lv.spouseId) && lv.spouseId !== v.id);
          lovers.push({ a: v, b: lv, affair });
        }
      }

      // Detect personal love triangle: married + side lover, or >= 2 lovers
      if (v.spouseId && loverList.length > 0) {
        const sp = villagerById.get(v.spouseId);
        if (sp) {
          triangles.push({
            id: `tri-affair-${v.id}`,
            summary: `已婚与 ${sp.name} 结契，却与 ${loverList.map((x) => x.name).join('、')} 暗通款曲`,
            actors: [v, sp, ...loverList],
          });
        }
      } else if (loverList.length >= 2) {
        triangles.push({
          id: `tri-multi-${v.id}`,
          summary: `同时周旋于 ${loverList.map((x) => x.name).join('、')} 之间`,
          actors: [v, ...loverList],
        });
      }

      if (v.pregnantBy) {
        pregnancies.push({ carrier: v });
      }
    }

    return { spouses, lovers, triangles, pregnancies };
  }, [villagers, villagerById]);

  const romanceHeadlineCount =
    romanceArchive.spouses.length +
    romanceArchive.lovers.length +
    romanceArchive.pregnancies.length +
    scandalEvents.length;

  const focusId = hoveredId ?? selectedVillagerId ?? villagers[0]?.id ?? null;
  const focusVillager = villagers.find((v) => v.id === focusId) ?? null;
  const focusFaction = focusVillager
    ? factionByVillagerId.get(focusVillager.id)
    : undefined;

  const focusTrustBonds = useMemo(() => {
    if (!focusVillager) return [];
    return villagers
      .filter((other) => other.id !== focusVillager.id)
      .map((other) => ({
        other,
        outScore: focusVillager.trust[other.id] ?? 0,
        inScore: other.trust[focusVillager.id] ?? 0,
      }))
      .filter((b) => Math.abs(b.outScore) >= 10 || Math.abs(b.inScore) >= 10)
      .sort(
        (a, b) =>
          Math.max(Math.abs(b.outScore), Math.abs(b.inScore)) -
          Math.max(Math.abs(a.outScore), Math.abs(a.inScore)),
      )
      .slice(0, 5);
  }, [focusVillager, villagers]);

  const focusRomanceBonds = useMemo(() => {
    if (!focusVillager) return [];
    return villagers
      .filter((other) => other.id !== focusVillager.id)
      .map((other) => ({
        other,
        outScore: focusVillager.romance?.[other.id] ?? 0,
        inScore: other.romance?.[focusVillager.id] ?? 0,
        isSpouse:
          focusVillager.spouseId === other.id ||
          other.spouseId === focusVillager.id,
        isLover:
          Boolean(focusVillager.loverIds?.includes(other.id)) ||
          Boolean(other.loverIds?.includes(focusVillager.id)),
      }))
      .filter(
        (b) =>
          b.isSpouse ||
          b.isLover ||
          Math.abs(b.outScore) >= 10 ||
          Math.abs(b.inScore) >= 10,
      )
      .sort((a, b) => {
        const aPrio = (a.isSpouse ? 200 : a.isLover ? 120 : 0) + Math.max(Math.abs(a.outScore), Math.abs(a.inScore));
        const bPrio = (b.isSpouse ? 200 : b.isLover ? 120 : 0) + Math.max(Math.abs(b.outScore), Math.abs(b.inScore));
        return bPrio - aPrio;
      })
      .slice(0, 5);
  }, [focusVillager, villagers]);

  return (
    <div className="rel-web-wrap">
      {/* Dual-View Mode Switcher */}
      <div className="pe-rel-toolbar">
        <div
          className="segmented-control pe-rel-mode-switch"
          role="radiogroup"
          aria-label="关系网视角切换"
        >
          <button
            type="button"
            role="radio"
            aria-checked={webMode === 'trust'}
            className={`seg-option${webMode === 'trust' ? ' active' : ''}`}
            onClick={() => setWebMode('trust')}
          >
            信任与结社网
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={webMode === 'romance'}
            className={`seg-option${webMode === 'romance' ? ' active romance-mode' : ''}`}
            onClick={() => setWebMode('romance')}
          >
            ❤ 情欲·婚姻·修罗场网
            {romanceHeadlineCount > 0 && (
              <span className="pe-rel-mini-count num">{romanceHeadlineCount}</span>
            )}
          </button>
        </div>
      </div>

      {/* Mode-Specific Legend */}
      {webMode === 'trust' ? (
        <div className="rel-web-legend">
          <span className="legend-item">
            <i className="rel-line-swatch ally" />
            结盟互信 (≥+12)
          </span>
          <span className="legend-item">
            <i className="rel-line-swatch hostile" />
            敌意猜忌 (≤-10)
          </span>
          <span className="legend-item">
            <i className="rel-line-swatch betrayal" />
            单向暗算
          </span>
          {factions && factions.length > 0 && (
            <span className="legend-item">
              <i className="pe-rel-ring-swatch" />
              结社外环
            </span>
          )}
        </div>
      ) : (
        <div className="rel-web-legend">
          <span className="legend-item">
            <i className="pe-rel-line-swatch spouse" />
            已婚配偶
          </span>
          <span className="legend-item">
            <i className="pe-rel-line-swatch lover" />
            秘密情人
          </span>
          <span className="legend-item">
            <i className="pe-rel-line-swatch crush" />
            心动爱慕
          </span>
          <span className="legend-item">
            <i className="pe-rel-line-swatch rift" />
            嫉恨决裂
          </span>
          <span className="legend-item">
            <i className="pe-rel-line-swatch scandal" />
            ⚡ 偷情修罗场
          </span>
        </div>
      )}

      {/* Main SVG Web */}
      <svg
        viewBox="0 0 380 332"
        className={`rel-web-svg${webMode === 'romance' ? ' pe-rel-web-svg romance-bg' : ''}`}
        role="img"
        aria-label={
          webMode === 'trust'
            ? '全岛村民信任与结社关系蛛网图'
            : '全岛村民情欲、婚姻与修罗场关系蛛网图'
        }
      >
        {/* Weathered compass-ring backdrop */}
        <circle
          cx={cx}
          cy={cy}
          r={ringR}
          fill={
            webMode === 'romance'
              ? 'rgba(26, 12, 18, 0.72)'
              : 'rgba(16, 17, 13, 0.72)'
          }
          stroke={
            webMode === 'romance'
              ? 'rgba(251, 113, 133, 0.34)'
              : 'rgba(214, 161, 39, 0.34)'
          }
          strokeWidth="1.2"
          strokeDasharray="5 4"
        />
        <circle
          cx={cx}
          cy={cy}
          r={ringR * 0.56}
          fill="none"
          stroke="rgba(236, 225, 201, 0.08)"
          strokeWidth="1"
        />
        <line
          x1={cx - ringR - 10}
          y1={cy}
          x2={cx + ringR + 10}
          y2={cy}
          stroke="rgba(236, 225, 201, 0.06)"
          strokeWidth="1"
        />
        <line
          x1={cx}
          y1={cy - ringR - 10}
          x2={cx}
          y2={cy + ringR + 10}
          stroke="rgba(236, 225, 201, 0.06)"
          strokeWidth="1"
        />

        {/* Edges */}
        {webMode === 'trust'
          ? trustEdges.map((edge) => {
              const na = nodeById.get(edge.aId);
              const nb = nodeById.get(edge.bId);
              if (!na || !nb) return null;

              const connected =
                !focusId || edge.aId === focusId || edge.bId === focusId;
              const opacity = connected
                ? (edge.strong ? 0.62 : 0.42) + edge.strength * 0.34
                : 0.16;
              const strokeWidth =
                (edge.strong ? 1.8 : 1.2) + edge.strength * 2.2;

              const qx = cx + ((na.x + nb.x) / 2 - cx) * 0.35;
              const qy = cy + ((na.y + nb.y) / 2 - cy) * 0.35;

              const stroke =
                edge.kind === 'ally'
                  ? edge.strong
                    ? '#95c65b'
                    : '#7ea352'
                  : edge.kind === 'hostile'
                    ? edge.strong
                      ? '#e34839'
                      : '#d9622b'
                    : '#e2ae32';

              return (
                <path
                  key={edge.id}
                  d={`M ${na.x.toFixed(1)} ${na.y.toFixed(1)} Q ${qx.toFixed(1)} ${qy.toFixed(1)} ${nb.x.toFixed(1)} ${nb.y.toFixed(1)}`}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={strokeWidth}
                  strokeOpacity={opacity}
                  strokeDasharray={
                    edge.kind === 'hostile'
                      ? '5 3'
                      : edge.kind === 'betrayal'
                        ? '2 3'
                        : undefined
                  }
                />
              );
            })
          : romanceEdges.map((edge) => {
              const na = nodeById.get(edge.aId);
              const nb = nodeById.get(edge.bId);
              if (!na || !nb) return null;

              const connected =
                !focusId || edge.aId === focusId || edge.bId === focusId;
              const opacity = connected
                ? (edge.strong ? 0.72 : 0.48) + edge.strength * 0.25
                : 0.2;

              const qx = cx + ((na.x + nb.x) / 2 - cx) * 0.35;
              const qy = cy + ((na.y + nb.y) / 2 - cy) * 0.35;
              // Quadratic midpoint at t=0.5
              const midX = 0.25 * na.x + 0.5 * qx + 0.25 * nb.x;
              const midY = 0.25 * na.y + 0.5 * qy + 0.25 * nb.y;

              const dx = nb.x - na.x;
              const dy = nb.y - na.y;
              const len = Math.max(1, Math.hypot(dx, dy));
              const nx = -dy / len;
              const ny = dx / len;

              if (edge.isSpouse) {
                const off = 2.4;
                return (
                  <g key={edge.id} opacity={opacity}>
                    <path
                      d={`M ${(na.x + nx * off).toFixed(1)} ${(na.y + ny * off).toFixed(1)} Q ${(qx + nx * off).toFixed(1)} ${(qy + ny * off).toFixed(1)} ${(nb.x + nx * off).toFixed(1)} ${(nb.y + ny * off).toFixed(1)}`}
                      fill="none"
                      stroke="#f5c542"
                      strokeWidth="1.9"
                    />
                    <path
                      d={`M ${(na.x - nx * off).toFixed(1)} ${(na.y - ny * off).toFixed(1)} Q ${(qx - nx * off).toFixed(1)} ${(qy - ny * off).toFixed(1)} ${(nb.x - nx * off).toFixed(1)} ${(nb.y - ny * off).toFixed(1)}`}
                      fill="none"
                      stroke="#fde68a"
                      strokeWidth="1.4"
                    />
                    <circle
                      cx={midX}
                      cy={midY}
                      r={5.5}
                      fill="#1b160c"
                      stroke="#f5c542"
                      strokeWidth="1.2"
                    />
                    <text
                      x={midX}
                      y={midY + 0.8}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill="#fde68a"
                      fontSize="7"
                    >
                      婚
                    </text>
                  </g>
                );
              }

              const strokeWidth =
                (edge.isLover ? 2.4 : edge.strong ? 1.9 : 1.25) +
                edge.strength * 1.8;

              const stroke =
                edge.isLover
                  ? '#e11d48'
                  : edge.kind === 'scandal'
                    ? '#f43f5e'
                    : edge.kind === 'rift'
                      ? '#6366f1'
                      : edge.kind === 'unrequited'
                        ? '#c084fc'
                        : Math.max(edge.aToB, edge.bToA) >= 35
                          ? '#e11d48'
                          : '#fb7185';

              return (
                <g key={edge.id}>
                  <path
                    d={`M ${na.x.toFixed(1)} ${na.y.toFixed(1)} Q ${qx.toFixed(1)} ${qy.toFixed(1)} ${nb.x.toFixed(1)} ${nb.y.toFixed(1)}`}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={strokeWidth}
                    strokeOpacity={opacity}
                    strokeDasharray={
                      edge.kind === 'rift'
                        ? '5 3'
                        : edge.kind === 'unrequited'
                          ? '2 3'
                          : edge.kind === 'scandal'
                            ? '6 3'
                            : undefined
                    }
                  />
                  {edge.hasScandal && (
                    <g opacity={connected ? 0.96 : 0.32}>
                      <path
                        d={`M ${na.x.toFixed(1)} ${na.y.toFixed(1)} Q ${(qx + nx * 6).toFixed(1)} ${(qy + ny * 6).toFixed(1)} ${nb.x.toFixed(1)} ${nb.y.toFixed(1)}`}
                        fill="none"
                        stroke="#f43f5e"
                        strokeWidth="1.7"
                        strokeDasharray="4 3"
                      />
                      <circle
                        cx={midX}
                        cy={midY}
                        r={7}
                        fill="#2a0b12"
                        stroke="#f43f5e"
                        strokeWidth="1.3"
                      />
                      <text
                        x={midX}
                        y={midY + 0.8}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill="#ffe4e6"
                        fontSize="8.5"
                      >
                        ⚡
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

        {/* Villager Nodes */}
        {nodes.map(({ v, x, y, labelX, labelY }) => {
          const alive = v.alive && !v.exiled;
          const isFocused = v.id === focusId;
          const isSelected = v.id === selectedVillagerId;
          const fac = factionByVillagerId.get(v.id);
          const isMarried = Boolean(v.spouseId);
          const isPregnant = Boolean(v.pregnantBy);

          return (
            <g
              key={v.id}
              className="rel-node"
              tabIndex={0}
              role="button"
              aria-label={`选择 ${v.name}${!alive ? (v.exiled ? '（已放逐）' : '（已陨落）') : ''}`}
              onMouseEnter={() => setHoveredId(v.id)}
              onMouseLeave={() => setHoveredId(null)}
              onFocus={() => setHoveredId(v.id)}
              onBlur={() => setHoveredId(null)}
              onClick={() => onSelectVillager(v.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectVillager(v.id);
                }
              }}
            >
              {/* Faction colored outer ring in Trust mode */}
              {webMode === 'trust' && fac && (
                <circle
                  cx={x}
                  cy={y}
                  r={19}
                  fill="none"
                  stroke={fac.color}
                  strokeWidth="2.2"
                  strokeDasharray="6 2.5"
                  opacity={alive ? 0.92 : 0.4}
                />
              )}

              {/* Spouse / mood outer accent in Romance mode */}
              {webMode === 'romance' && (isMarried || v.mood === 'smitten') && (
                <circle
                  cx={x}
                  cy={y}
                  r={19}
                  fill="none"
                  stroke={isMarried ? '#f5c542' : '#fb7185'}
                  strokeWidth="1.8"
                  strokeDasharray={isMarried ? undefined : '4 2.5'}
                  opacity={alive ? 0.9 : 0.35}
                />
              )}

              {isFocused && (
                <circle
                  cx={x}
                  cy={y}
                  r={22.5}
                  fill={
                    webMode === 'romance'
                      ? 'rgba(225, 29, 72, 0.16)'
                      : 'rgba(217, 98, 43, 0.16)'
                  }
                  stroke={webMode === 'romance' ? '#fb7185' : '#d9622b'}
                  strokeWidth="1.5"
                />
              )}

              <circle
                cx={x}
                cy={y}
                r={15}
                fill={alive ? '#1b1d16' : '#181816'}
                stroke={
                  isSelected
                    ? '#ece1c9'
                    : alive
                      ? v.avatarColor
                      : '#666056'
                }
                strokeWidth={isSelected ? 2.4 : 1.8}
                opacity={alive ? 1 : 0.55}
              />
              <text
                x={x}
                y={y + 1}
                textAnchor="middle"
                dominantBaseline="middle"
                fill={alive ? '#ece1c9' : '#8a8275'}
                fontSize="12"
                fontWeight="700"
                fontFamily="'Noto Serif SC', serif"
              >
                {v.glyph || v.name.slice(-1)}
              </text>

              {!alive && (
                <text
                  x={x + 12}
                  y={y - 10}
                  textAnchor="middle"
                  fill={v.exiled ? '#d6a127' : '#cf3a2c'}
                  fontSize="10"
                  fontWeight="700"
                >
                  {v.exiled ? '逐' : '亡'}
                </text>
              )}

              {webMode === 'romance' && alive && isMarried && (
                <text
                  x={x - 13}
                  y={y - 11}
                  textAnchor="middle"
                  fontSize="9"
                >
                  💍
                </text>
              )}

              {webMode === 'romance' && alive && isPregnant && (
                <text
                  x={x + 13}
                  y={y + 12}
                  textAnchor="middle"
                  fill="#fde68a"
                  fontSize="10"
                  fontWeight="700"
                >
                  ✦
                </text>
              )}

              <text
                x={labelX}
                y={labelY}
                textAnchor="middle"
                dominantBaseline="middle"
                fill={
                  isFocused
                    ? webMode === 'romance'
                      ? '#fecdd3'
                      : '#f2c95e'
                    : '#b7ab93'
                }
                fontSize="12"
                fontWeight={isFocused ? '700' : '500'}
              >
                {v.name}
              </text>
            </g>
          );
        })}

        {webMode === 'trust' && trustEdges.length === 0 && (
          <text
            x={cx}
            y={cy}
            textAnchor="middle"
            dominantBaseline="middle"
            fill="#9a8f79"
            fontSize="13"
          >
            尚未形成显著结盟或敌对关系
          </text>
        )}

        {webMode === 'romance' && romanceEdges.length === 0 && (
          <text
            x={cx}
            y={cy}
            textAnchor="middle"
            dominantBaseline="middle"
            fill="#b08b93"
            fontSize="13"
          >
            荒岛情潮尚在暗涌，未见显著情愫或修罗场
          </text>
        )}
      </svg>

      {/* Focused Villager Readout */}
      {focusVillager && (
        <div
          className={`rel-focus-card${webMode === 'romance' ? ' pe-rel-focus-card romance-focus' : ''}`}
        >
          <div className="rel-focus-head">
            <div>
              <strong>{focusVillager.name}</strong>
              <span className="rel-focus-role"> · {focusVillager.roleTitle}</span>
            </div>
            <button
              type="button"
              className="btn-link"
              onClick={() => onInspectProfile(focusVillager.id)}
            >
              打开内心 X 光 →
            </button>
          </div>

          {webMode === 'trust' && focusFaction && (
            <div className="pe-rel-focus-badges">
              <span
                className="pe-faction-chip"
                style={{ '--fac-color': focusFaction.color } as React.CSSProperties}
              >
                <span className="pe-faction-chip-name">{focusFaction.name}</span>
                <span className="pe-faction-chip-creed">{focusFaction.creed}</span>
              </span>
            </div>
          )}

          {webMode === 'trust' ? (
            focusTrustBonds.length === 0 ? (
              <p className="muted-line">与其他岛民目前态度尚属平淡。</p>
            ) : (
              <ul className="rel-bond-list num">
                {focusTrustBonds.map(({ other, outScore, inScore }) => (
                  <li key={other.id} className="rel-bond-item">
                    <button
                      type="button"
                      className="actor-link"
                      onClick={() => onSelectVillager(other.id)}
                    >
                      {other.name}
                    </button>
                    <span className={outScore >= 0 ? 'pos' : 'neg'}>
                      对其 {outScore > 0 ? `+${outScore}` : outScore}
                    </span>
                    <span className={inScore >= 0 ? 'pos' : 'neg'}>
                      对方 {inScore > 0 ? `+${inScore}` : inScore}
                    </span>
                  </li>
                ))}
              </ul>
            )
          ) : focusRomanceBonds.length === 0 ? (
            <p className="muted-line">暂无明显情欲纠葛或心动对象。</p>
          ) : (
            <ul className="rel-bond-list num">
              {focusRomanceBonds.map(
                ({ other, outScore, inScore, isSpouse, isLover }) => (
                  <li key={other.id} className="rel-bond-item">
                    <button
                      type="button"
                      className="actor-link"
                      onClick={() => onSelectVillager(other.id)}
                    >
                      {isSpouse ? '💍 ' : isLover ? '❤ ' : ''}
                      {other.name}
                    </button>
                    <span
                      className={
                        outScore >= 0
                          ? 'pe-rel-bond-pos-love'
                          : 'pe-rel-bond-neg-love'
                      }
                    >
                      对其 {outScore > 0 ? `+${outScore}` : outScore}
                    </span>
                    <span
                      className={
                        inScore >= 0
                          ? 'pe-rel-bond-pos-love'
                          : 'pe-rel-bond-neg-love'
                      }
                    >
                      对方 {inScore > 0 ? `+${inScore}` : inScore}
                    </span>
                  </li>
                ),
              )}
            </ul>
          )}
        </div>
      )}

      {/* Trust Mode: Faction Legend */}
      {webMode === 'trust' && factions && factions.length > 0 && (
        <section className="pe-faction-legend" aria-label="岛上秘密结社图例">
          <h4 className="pe-faction-legend-title">
            秘密结社图例 ({factions.length})
          </h4>
          <div className="pe-faction-chips">
            {factions.map((fac) => (
              <div
                key={fac.id}
                className="pe-faction-chip"
                style={{ '--fac-color': fac.color } as React.CSSProperties}
                title={fac.creed}
              >
                <span className="pe-faction-chip-name">{fac.name}</span>
                <span className="pe-faction-chip-creed">{fac.creed}</span>
                <span className="pe-faction-chip-count num">
                  {fac.memberIds.length} 人
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Romance Mode: Island Romance Dossier Card */}
      {webMode === 'romance' && (
        <section className="pe-romance-dossier" aria-label="岛上情感档案卡">
          <div className="pe-romance-dossier-head">
            <h4 className="pe-romance-dossier-title">岛上情感档案卡</h4>
            <span className="ink-stamp pe-stamp-rose">暗潮秘录</span>
          </div>

          {romanceArchive.spouses.length === 0 &&
          romanceArchive.lovers.length === 0 &&
          romanceArchive.triangles.length === 0 &&
          scandalEvents.length === 0 &&
          romanceArchive.pregnancies.length === 0 ? (
            <p className="muted-line">
              荒岛尚无成婚誓约、隐秘情人、出轨风波或孕育火种记录。
            </p>
          ) : (
            <>
              {/* Married Couples */}
              {romanceArchive.spouses.length > 0 && (
                <div className="pe-dossier-group">
                  <span className="pe-dossier-subhead">
                    💍 已婚伴侣 ({romanceArchive.spouses.length})
                  </span>
                  <ul className="pe-couple-list">
                    {romanceArchive.spouses.map(({ a, b, day }) => (
                      <li
                        key={`${a.id}-${b.id}`}
                        className="pe-couple-row spouse-row"
                      >
                        <button
                          type="button"
                          className="actor-link"
                          onClick={() => onSelectVillager(a.id)}
                        >
                          {a.name}
                        </button>
                        <span>💍</span>
                        <button
                          type="button"
                          className="actor-link"
                          onClick={() => onSelectVillager(b.id)}
                        >
                          {b.name}
                        </button>
                        {day !== undefined && (
                          <span className="pe-couple-meta num">
                            第 {day} 天成婚
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Secret Lovers */}
              {romanceArchive.lovers.length > 0 && (
                <div className="pe-dossier-group">
                  <span className="pe-dossier-subhead">
                    ❤ 隐秘情人 ({romanceArchive.lovers.length})
                  </span>
                  <ul className="pe-couple-list">
                    {romanceArchive.lovers.map(({ a, b, affair }) => (
                      <li
                        key={`${a.id}-${b.id}`}
                        className="pe-couple-row lover-row"
                      >
                        <button
                          type="button"
                          className="actor-link"
                          onClick={() => onSelectVillager(a.id)}
                        >
                          {a.name}
                        </button>
                        <span>❤</span>
                        <button
                          type="button"
                          className="actor-link"
                          onClick={() => onSelectVillager(b.id)}
                        >
                          {b.name}
                        </button>
                        {affair && (
                          <span className="pe-affair-pill">婚外私情</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Triangles & Scandals */}
              {(romanceArchive.triangles.length > 0 ||
                scandalEvents.length > 0) && (
                <div className="pe-dossier-group">
                  <span className="pe-dossier-subhead">
                    ⚡ 三角恋与出轨风波 (
                    {romanceArchive.triangles.length + scandalEvents.length})
                  </span>
                  <ul className="pe-couple-list">
                    {romanceArchive.triangles.map((tri) => (
                      <li
                        key={tri.id}
                        className="pe-couple-row scandal-row"
                      >
                        <button
                          type="button"
                          className="actor-link"
                          onClick={() => onSelectVillager(tri.actors[0].id)}
                        >
                          {tri.actors[0].name}
                        </button>
                        <span>{tri.summary}</span>
                      </li>
                    ))}
                    {scandalEvents.slice(-4).map((ev) => (
                      <li key={ev.id} className="pe-couple-row scandal-row">
                        <span className="pe-affair-pill">修罗场</span>
                        <span>{ev.summary}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Pregnancies */}
              {romanceArchive.pregnancies.length > 0 && (
                <div className="pe-dossier-group">
                  <span className="pe-dossier-subhead">
                    ✦ 孕育火种 ({romanceArchive.pregnancies.length})
                  </span>
                  <ul className="pe-couple-list">
                    {romanceArchive.pregnancies.map(({ carrier }) => {
                      const preg = carrier.pregnantBy!;
                      return (
                        <li
                          key={carrier.id}
                          className="pe-couple-row pregnancy-row"
                        >
                          <button
                            type="button"
                            className="actor-link"
                            onClick={() => onSelectVillager(carrier.id)}
                          >
                            {carrier.name}
                          </button>
                          <span>身怀</span>
                          <button
                            type="button"
                            className="actor-link"
                            onClick={() => onSelectVillager(preg.partnerId)}
                          >
                            {preg.partnerName}
                          </button>
                          <span>的火种</span>
                          {preg.secret && (
                            <span className="pe-secret-tag">[仅暗箱可见]</span>
                          )}
                          <span className="pe-couple-meta num">
                            D{preg.sinceDay}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}
