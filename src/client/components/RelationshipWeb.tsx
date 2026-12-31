import { useMemo, useState } from 'react';
import type { VillagerState } from '../../shared/types.js';

interface RelationshipWebProps {
  villagers: VillagerState[];
  selectedVillagerId: string | null;
  onSelectVillager: (villagerId: string) => void;
  onInspectProfile: (villagerId: string) => void;
}

interface ChordEdge {
  id: string;
  aId: string;
  bId: string;
  aToB: number;
  bToA: number;
  kind: 'ally' | 'hostile' | 'betrayal';
  strong: boolean;
  strength: number; // 0..1
}

export function RelationshipWeb({
  villagers,
  selectedVillagerId,
  onSelectVillager,
  onInspectProfile,
}: RelationshipWebProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const cx = 190;
  const cy = 166;
  const ringR = 114;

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

  const edges = useMemo(() => {
    const out: ChordEdge[] = [];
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

        let kind: ChordEdge['kind'];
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

  const focusId = hoveredId ?? selectedVillagerId ?? villagers[0]?.id ?? null;
  const focusVillager = villagers.find((v) => v.id === focusId) ?? null;

  const focusBonds = useMemo(() => {
    if (!focusVillager) return [];
    return villagers
      .filter((other) => other.id !== focusVillager.id)
      .map((other) => ({
        other,
        outScore: focusVillager.trust[other.id] ?? 0,
        inScore: other.trust[focusVillager.id] ?? 0,
      }))
      .filter(
        (b) =>
          Math.abs(b.outScore) >= 10 ||
          Math.abs(b.inScore) >= 10,
      )
      .sort(
        (a, b) =>
          Math.max(Math.abs(b.outScore), Math.abs(b.inScore)) -
          Math.max(Math.abs(a.outScore), Math.abs(a.inScore)),
      )
      .slice(0, 5);
  }, [focusVillager, villagers]);

  return (
    <div className="rel-web-wrap">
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
      </div>

      <svg
        viewBox="0 0 380 332"
        className="rel-web-svg"
        role="img"
        aria-label="全岛村民信任与敌意关系蛛网图"
      >
        {/* Weathered compass-ring backdrop */}
        <circle
          cx={cx}
          cy={cy}
          r={ringR}
          fill="rgba(16, 17, 13, 0.72)"
          stroke="rgba(214, 161, 39, 0.34)"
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

        {/* Chords / Curves */}
        {edges.map((edge) => {
          const na = nodeById.get(edge.aId);
          const nb = nodeById.get(edge.bId);
          if (!na || !nb) return null;

          const connected =
            !focusId || edge.aId === focusId || edge.bId === focusId;
          const opacity = connected
            ? (edge.strong ? 0.62 : 0.42) + edge.strength * 0.34
            : 0.16;
          const strokeWidth = (edge.strong ? 1.8 : 1.2) + edge.strength * 2.2;

          // Pull control point slightly toward ring center for elegant chords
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
        })}

        {/* Villager Nodes */}
        {nodes.map(({ v, x, y, labelX, labelY }) => {
          const alive = v.alive && !v.exiled;
          const isFocused = v.id === focusId;
          const isSelected = v.id === selectedVillagerId;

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
              {isFocused && (
                <circle
                  cx={x}
                  cy={y}
                  r={20}
                  fill="rgba(217, 98, 43, 0.16)"
                  stroke="#d9622b"
                  strokeWidth="1.5"
                />
              )}
              <circle
                cx={x}
                cy={y}
                r={15}
                fill={alive ? '#1b1d16' : '#181816'}
                stroke={isSelected ? '#ece1c9' : alive ? v.avatarColor : '#666056'}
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
                  x={x + 11}
                  y={y - 10}
                  textAnchor="middle"
                  fill={v.exiled ? '#d6a127' : '#cf3a2c'}
                  fontSize="10"
                  fontWeight="700"
                >
                  {v.exiled ? '逐' : '亡'}
                </text>
              )}
              <text
                x={labelX}
                y={labelY}
                textAnchor="middle"
                dominantBaseline="middle"
                fill={isFocused ? '#f2c95e' : '#b7ab93'}
                fontSize="12"
                fontWeight={isFocused ? '700' : '500'}
              >
                {v.name}
              </text>
            </g>
          );
        })}

        {edges.length === 0 && (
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
      </svg>

      {/* Crisp focused villager bond readout */}
      {focusVillager && (
        <div className="rel-focus-card">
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
          {focusBonds.length === 0 ? (
            <p className="muted-line">与其他岛民目前态度尚属平淡。</p>
          ) : (
            <ul className="rel-bond-list num">
              {focusBonds.map(({ other, outScore, inScore }) => (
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
          )}
        </div>
      )}
    </div>
  );
}
