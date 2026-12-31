import type { DaySnapshot } from '../../shared/types.js';

interface SparklineProps {
  history: DaySnapshot[];
  activeDay: number;
  maxVillagers: number;
}

export function Sparkline({
  history,
  activeDay,
  maxVillagers,
}: SparklineProps) {
  if (history.length === 0) {
    return (
      <div className="sparkline-empty">
        推进至少一天后，这里将记录幸存人数与公仓物资衰减曲线。
      </div>
    );
  }

  const width = 360;
  const height = 118;
  const padX = 14;
  const padY = 14;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const points = history.map((snap) => ({
    day: snap.day,
    alive: snap.villagers.filter((v) => v.alive && !v.exiled).length,
    fish: snap.granary.fish,
    wood: snap.granary.wood,
    water: snap.granary.water,
  }));

  const maxRes = Math.max(
    10,
    ...points.flatMap((p) => [p.fish, p.wood, p.water]),
  );
  const maxPop = Math.max(1, maxVillagers);

  const xAt = (idx: number) =>
    points.length === 1
      ? padX + innerW / 2
      : padX + (idx / (points.length - 1)) * innerW;

  const yRes = (val: number) => padY + innerH - (val / maxRes) * innerH;
  const yPop = (val: number) => padY + innerH - (val / maxPop) * innerH;

  const buildPath = (fn: (p: (typeof points)[number]) => number) =>
    points
      .map(
        (p, idx) =>
          `${idx === 0 ? 'M' : 'L'}${xAt(idx).toFixed(1)},${fn(p).toFixed(1)}`,
      )
      .join(' ');

  const activeIdx = points.findIndex((p) => p.day === activeDay);
  const activeX = activeIdx >= 0 ? xAt(activeIdx) : null;

  return (
    <div className="sparkline-block">
      <div className="sparkline-legend">
        <span className="legend-item">
          <i className="legend-dot" style={{ background: '#ece1c9' }} />
          幸存样本
        </span>
        <span className="legend-item">
          <i className="legend-dot" style={{ background: '#7ea352' }} />
          鱼干
        </span>
        <span className="legend-item">
          <i className="legend-dot" style={{ background: '#d9622b' }} />
          柴木
        </span>
        <span className="legend-item">
          <i className="legend-dot" style={{ background: '#67a69f' }} />
          淡水
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="sparkline-svg"
        role="img"
        aria-label="全岛幸存人数与公仓物资随天数变化曲线"
      >
        {/* Wasteland oscilloscope grid */}
        {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
          const y = padY + innerH * frac;
          return (
            <line
              key={frac}
              x1={padX}
              y1={y}
              x2={width - padX}
              y2={y}
              stroke={
                frac === 1
                  ? 'rgba(236, 225, 201, 0.2)'
                  : 'rgba(126, 163, 82, 0.12)'
              }
              strokeDasharray={frac === 1 ? undefined : '2 4'}
              strokeWidth="1"
            />
          );
        })}

        {activeX !== null && (
          <line
            x1={activeX}
            y1={padY - 5}
            x2={activeX}
            y2={height - padY + 5}
            stroke="rgba(217, 98, 43, 0.75)"
            strokeWidth="1.5"
            strokeDasharray="3 2"
          />
        )}

        <path
          d={buildPath((p) => yRes(p.fish))}
          fill="none"
          stroke="#7ea352"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d={buildPath((p) => yRes(p.wood))}
          fill="none"
          stroke="#d9622b"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d={buildPath((p) => yRes(p.water))}
          fill="none"
          stroke="#67a69f"
          strokeWidth="1.6"
          strokeLinejoin="round"
          opacity="0.9"
        />
        <path
          d={buildPath((p) => yPop(p.alive))}
          fill="none"
          stroke="#ece1c9"
          strokeWidth="2.3"
          strokeLinejoin="round"
        />

        {activeIdx >= 0 && (
          <circle
            cx={xAt(activeIdx)}
            cy={yPop(points[activeIdx].alive)}
            r="4"
            fill="#d9622b"
            stroke="#0d0e0b"
            strokeWidth="1.5"
          />
        )}
      </svg>
      <div className="sparkline-axis num">
        <span>DAY {String(points[0].day).padStart(2, '0')}</span>
        <span>DAY {String(points[points.length - 1].day).padStart(2, '0')}</span>
      </div>
    </div>
  );
}
