import { useEffect, useRef, useState } from 'react';
import type {
  DayEvent,
  VillagerState,
  WeatherType,
  ZoneId,
} from '../../shared/types.js';
import {
  ISLAND_GRID,
  ISLAND_ZONES,
  MAP_HEIGHT,
  MAP_WIDTH,
  ZONE_MAP,
  type IslandZoneDef,
} from '../../shared/island.js';
import { MOOD_LABELS } from '../utils.js';

interface IslandCanvasProps {
  villagers: VillagerState[];
  events: DayEvent[];
  weather: WeatherType;
  campfireLit: boolean;
  inscriptionsCount: number;
  selectedVillagerId: string | null;
  thinkingVillagerIds: string[];
  godView: boolean;
  onSelectVillager: (villagerId: string) => void;
}

interface HitVillager {
  id: string;
  x: number;
  y: number;
  r: number;
}

interface HitZone {
  id: ZoneId;
  x: number;
  y: number;
  r: number;
}

interface RainDrop {
  x: number;
  y: number;
  len: number;
  speed: number;
}

interface AshMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
  warm: boolean;
}

function hash2d(x: number, y: number, salt: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + salt * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

function truncateLabel(text: string, maxChars: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, maxChars - 1)}…`;
}

function drawChamferRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  cut: number,
) {
  const c = Math.min(cut, w / 3, h / 3);
  ctx.beginPath();
  ctx.moveTo(x + c, y);
  ctx.lineTo(x + w - c, y);
  ctx.lineTo(x + w, y + c);
  ctx.lineTo(x + w, y + h - c);
  ctx.lineTo(x + w - c, y + h);
  ctx.lineTo(x + c, y + h);
  ctx.lineTo(x, y + h - c);
  ctx.lineTo(x, y + c);
  ctx.closePath();
}

function drawCraggyPoly(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  sides: number,
  seedX: number,
  seedY: number,
  jitter = 0.22,
) {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const n = hash2d(seedX + i * 1.7, seedY + i * 2.3, sides);
    const r = radius * (1 - jitter * 0.5 + n * jitter);
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export function IslandCanvas({
  villagers,
  events,
  weather,
  campfireLit,
  inscriptionsCount,
  selectedVillagerId,
  thinkingVillagerIds,
  godView,
  onSelectVillager,
}: IslandCanvasProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [selectedZoneId, setSelectedZoneId] = useState<ZoneId | null>(null);
  const [hoverInfo, setHoverInfo] = useState<{
    kind: 'villager' | 'zone';
    id: string;
  } | null>(null);

  const propsRef = useRef({
    villagers,
    events,
    weather,
    campfireLit,
    inscriptionsCount,
    selectedVillagerId,
    thinkingVillagerIds,
    godView,
    selectedZoneId,
    hoverInfo,
  });
  propsRef.current = {
    villagers,
    events,
    weather,
    campfireLit,
    inscriptionsCount,
    selectedVillagerId,
    thinkingVillagerIds,
    godView,
    selectedZoneId,
    hoverInfo,
  };

  const animPosRef = useRef<Map<string, { x: number; y: number }>>(new Map());
  const hitVillagersRef = useRef<HitVillager[]>([]);
  const hitZonesRef = useRef<HitZone[]>([]);
  const rainRef = useRef<RainDrop[]>([]);
  const ashRef = useRef<AshMote[]>([]);

  if (rainRef.current.length === 0) {
    const drops: RainDrop[] = [];
    for (let i = 0; i < 96; i++) {
      drops.push({
        x: Math.random(),
        y: Math.random(),
        len: 10 + Math.random() * 15,
        speed: 0.48 + Math.random() * 0.55,
      });
    }
    rainRef.current = drops;
  }

  if (ashRef.current.length === 0) {
    const motes: AshMote[] = [];
    for (let i = 0; i < 42; i++) {
      motes.push({
        x: Math.random(),
        y: Math.random(),
        vx: 0.008 + Math.random() * 0.015,
        vy: -0.004 - Math.random() * 0.01,
        size: 1 + Math.random() * 1.8,
        phase: Math.random() * Math.PI * 2,
        warm: i % 3 === 0,
      });
    }
    ashRef.current = motes;
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;

    let cssWidth = 680;
    let cssHeight = 520;
    let rafId = 0;

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      cssWidth = rect.width;
      cssHeight = rect.height;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(cssWidth * dpr);
      canvas.height = Math.round(cssHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    const drawCompassRose = (cx: number, cy: number, r: number) => {
      ctx.save();
      ctx.strokeStyle = 'rgba(236, 225, 201, 0.24)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.68, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // 4-point compass star
      ctx.fillStyle = 'rgba(217, 98, 43, 0.55)';
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 1.12);
      ctx.lineTo(cx + r * 0.18, cy);
      ctx.lineTo(cx - r * 0.18, cy);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(236, 225, 201, 0.24)';
      ctx.beginPath();
      ctx.moveTo(cx, cy + r * 1.05);
      ctx.lineTo(cx + r * 0.16, cy);
      ctx.lineTo(cx - r * 0.16, cy);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(cx - r * 1.05, cy);
      ctx.lineTo(cx, cy - r * 0.16);
      ctx.lineTo(cx, cy + r * 0.16);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(cx + r * 1.05, cy);
      ctx.lineTo(cx, cy - r * 0.16);
      ctx.lineTo(cx, cy + r * 0.16);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(236, 225, 201, 0.55)';
      ctx.font = '700 10px "Noto Serif SC", serif';
      ctx.textAlign = 'center';
      ctx.fillText('北', cx, cy - r * 1.25);
      ctx.restore();
    };

    const drawLandmark = (
      zone: IslandZoneDef,
      cx: number,
      cy: number,
      cell: number,
      t: number,
      lit: boolean,
      insCount: number,
      wth: WeatherType,
    ) => {
      ctx.save();
      const s = cell * 0.4;

      switch (zone.id) {
        case 'campfire': {
          // Scorched earth ring
          ctx.fillStyle = 'rgba(13, 12, 10, 0.55)';
          ctx.beginPath();
          ctx.ellipse(cx, cy + s * 0.08, s * 0.9, s * 0.58, 0, 0, Math.PI * 2);
          ctx.fill();

          if (lit) {
            const flicker = reducedMotion ? 1 : 0.92 + Math.sin(t * 8.2) * 0.08;
            const glow = ctx.createRadialGradient(
              cx,
              cy,
              2,
              cx,
              cy,
              cell * 1.55 * flicker,
            );
            glow.addColorStop(0, 'rgba(217, 98, 43, 0.46)');
            glow.addColorStop(0.45, 'rgba(214, 161, 39, 0.18)');
            glow.addColorStop(1, 'rgba(217, 98, 43, 0)');
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(cx, cy, cell * 1.55 * flicker, 0, Math.PI * 2);
            ctx.fill();
          }

          // Charred stone circle
          ctx.fillStyle = '#3b372f';
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2;
            ctx.beginPath();
            ctx.arc(
              cx + Math.cos(a) * s * 0.68,
              cy + Math.sin(a) * s * 0.46,
              s * 0.17,
              0,
              Math.PI * 2,
            );
            ctx.fill();
          }

          // Rusted oil-drum firepit
          ctx.fillStyle = '#4a2b1d';
          ctx.strokeStyle = '#8b4524';
          ctx.lineWidth = 1.2;
          ctx.fillRect(cx - s * 0.34, cy - s * 0.12, s * 0.68, s * 0.48);
          ctx.strokeRect(cx - s * 0.34, cy - s * 0.12, s * 0.68, s * 0.48);
          ctx.fillStyle = '#241710';
          ctx.beginPath();
          ctx.ellipse(cx, cy - s * 0.12, s * 0.34, s * 0.13, 0, 0, Math.PI * 2);
          ctx.fill();

          if (lit) {
            const sway = reducedMotion ? 0 : Math.sin(t * 10.5) * s * 0.09;
            // Outer flame
            ctx.fillStyle = '#d9622b';
            ctx.beginPath();
            ctx.moveTo(cx - s * 0.32, cy - s * 0.06);
            ctx.quadraticCurveTo(cx + sway, cy - s * 1.12, cx + s * 0.32, cy - s * 0.06);
            ctx.closePath();
            ctx.fill();
            // Mid flame
            ctx.fillStyle = '#d6a127';
            ctx.beginPath();
            ctx.moveTo(cx - s * 0.2, cy - s * 0.06);
            ctx.quadraticCurveTo(cx - sway * 0.7, cy - s * 0.82, cx + s * 0.2, cy - s * 0.06);
            ctx.closePath();
            ctx.fill();
            // Core flame
            ctx.fillStyle = '#f9e3a4';
            ctx.beginPath();
            ctx.moveTo(cx - s * 0.1, cy - s * 0.06);
            ctx.quadraticCurveTo(cx + sway * 0.4, cy - s * 0.48, cx + s * 0.1, cy - s * 0.06);
            ctx.closePath();
            ctx.fill();

            // Rising ember sparks
            if (!reducedMotion) {
              for (let i = 0; i < 4; i++) {
                const p = (t * 0.9 + i * 0.25) % 1;
                const ex = cx + Math.sin(t * 3 + i * 2) * s * 0.35;
                const ey = cy - s * 0.3 - p * s * 1.15;
                ctx.fillStyle = `rgba(246, 178, 72, ${1 - p})`;
                ctx.beginPath();
                ctx.arc(ex, ey, 1.5, 0, Math.PI * 2);
                ctx.fill();
              }
            }
          } else {
            // Cold grey ash wisp
            ctx.strokeStyle = 'rgba(160, 155, 145, 0.42)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(cx, cy - s * 0.15);
            ctx.quadraticCurveTo(cx + s * 0.18, cy - s * 0.55, cx - s * 0.05, cy - s * 0.85);
            ctx.stroke();
          }
          break;
        }

        case 'shore': {
          // Rusted shipwreck hull ribs half-buried in salt sand
          ctx.strokeStyle = '#8b4326';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(cx - s * 0.1, cy + s * 0.15, s * 0.62, Math.PI * 1.05, Math.PI * 1.92);
          ctx.stroke();
          for (let i = 0; i < 4; i++) {
            const rx = cx - s * 0.55 + i * s * 0.26;
            ctx.strokeStyle = i % 2 === 0 ? '#a34a24' : '#6c3821';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(rx, cy + s * 0.2);
            ctx.quadraticCurveTo(rx - s * 0.08, cy - s * 0.32, rx + s * 0.14, cy - s * 0.48);
            ctx.stroke();
          }
          // Jagged dark tide rocks
          ctx.fillStyle = '#383a34';
          drawCraggyPoly(ctx, cx + s * 0.48, cy + s * 0.22, s * 0.3, 6, 8, 5, 0.3);
          ctx.fill();

          // Animated foam crest
          const foam = reducedMotion ? 0.5 : (t * 0.6) % 1;
          ctx.strokeStyle = `rgba(218, 224, 214, ${0.5 * (1 - foam)})`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(cx + s * 0.52, cy + s * 0.2, s * (0.24 + foam * 0.44), -0.6, 1.3);
          ctx.stroke();
          break;
        }

        case 'forest': {
          // Gnarled deadwood & dark coastal pines
          const trees = [
            { dx: -s * 0.56, dy: s * 0.12, sc: 0.84, dead: false },
            { dx: s * 0.54, dy: s * 0.16, sc: 0.82, dead: true },
            { dx: -s * 0.04, dy: -s * 0.16, sc: 1.06, dead: false },
          ];
          for (const tr of trees) {
            const tx = cx + tr.dx;
            const ty = cy + tr.dy;
            const ts = s * tr.sc;
            // Ground shadow
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.beginPath();
            ctx.ellipse(tx + 3, ty + ts * 0.24, ts * 0.4, ts * 0.16, 0, 0, Math.PI * 2);
            ctx.fill();

            if (tr.dead) {
              // Gnarled bleached deadwood
              ctx.strokeStyle = '#7c705c';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.moveTo(tx, ty + ts * 0.22);
              ctx.lineTo(tx - ts * 0.05, ty - ts * 0.62);
              ctx.moveTo(tx - ts * 0.02, ty - ts * 0.22);
              ctx.lineTo(tx + ts * 0.3, ty - ts * 0.46);
              ctx.moveTo(tx - ts * 0.03, ty - ts * 0.36);
              ctx.lineTo(tx - ts * 0.28, ty - ts * 0.58);
              ctx.stroke();
            } else {
              // Coastal dark olive pine
              ctx.fillStyle = '#243522';
              ctx.beginPath();
              ctx.moveTo(tx, ty - ts * 0.72);
              ctx.lineTo(tx - ts * 0.48, ty + ts * 0.18);
              ctx.lineTo(tx + ts * 0.48, ty + ts * 0.18);
              ctx.closePath();
              ctx.fill();

              ctx.fillStyle = '#364f2f';
              ctx.beginPath();
              ctx.moveTo(tx, ty - ts * 0.96);
              ctx.lineTo(tx - ts * 0.34, ty - ts * 0.14);
              ctx.lineTo(tx + ts * 0.34, ty - ts * 0.14);
              ctx.closePath();
              ctx.fill();
            }
          }
          break;
        }

        case 'spring': {
          // Sunken basalt crater rim
          ctx.fillStyle = '#2b2e2a';
          drawCraggyPoly(ctx, cx, cy, s * 0.92, 9, 2, 3, 0.18);
          ctx.fill();
          ctx.strokeStyle = '#5a6350';
          ctx.lineWidth = 1.4;
          ctx.stroke();

          // Glowing mineral-teal water basin
          const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, s * 0.74);
          grad.addColorStop(0, '#8fe3d5');
          grad.addColorStop(0.55, '#2b7a78');
          grad.addColorStop(1, '#143336');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.ellipse(cx, cy, s * 0.68, s * 0.46, -0.1, 0, Math.PI * 2);
          ctx.fill();

          const ring = reducedMotion ? 0.4 : (t * 0.45) % 1;
          ctx.strokeStyle = `rgba(182, 245, 234, ${0.65 * (1 - ring)})`;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.ellipse(
            cx,
            cy,
            s * (0.16 + ring * 0.45),
            s * (0.1 + ring * 0.3),
            -0.1,
            0,
            Math.PI * 2,
          );
          ctx.stroke();
          break;
        }

        case 'granary': {
          // Corrugated-iron & nailed-plank shanty
          ctx.fillStyle = '#3e3325';
          ctx.strokeStyle = '#736148';
          ctx.lineWidth = 1.2;
          ctx.fillRect(cx - s * 0.58, cy - s * 0.14, s * 1.16, s * 0.62);
          ctx.strokeRect(cx - s * 0.58, cy - s * 0.14, s * 1.16, s * 0.62);

          // Corrugated iron pitched roof
          ctx.fillStyle = '#7a4528';
          ctx.beginPath();
          ctx.moveTo(cx, cy - s * 0.72);
          ctx.lineTo(cx - s * 0.74, cy - s * 0.12);
          ctx.lineTo(cx + s * 0.74, cy - s * 0.12);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#a8643a';
          ctx.lineWidth = 1;
          for (let i = -2; i <= 2; i++) {
            ctx.beginPath();
            ctx.moveTo(cx + i * s * 0.12, cy - s * 0.58 + Math.abs(i) * s * 0.1);
            ctx.lineTo(cx + i * s * 0.25, cy - s * 0.12);
            ctx.stroke();
          }

          // Hanging lantern glow
          const glow = ctx.createRadialGradient(
            cx + s * 0.32,
            cy + s * 0.05,
            1,
            cx + s * 0.32,
            cy + s * 0.05,
            s * 0.55,
          );
          glow.addColorStop(0, 'rgba(235, 180, 68, 0.75)');
          glow.addColorStop(1, 'rgba(235, 180, 68, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(cx + s * 0.32, cy + s * 0.05, s * 0.55, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#f8d278';
          ctx.beginPath();
          ctx.arc(cx + s * 0.32, cy + s * 0.05, 2.4, 0, Math.PI * 2);
          ctx.fill();

          // Stencil mark
          ctx.fillStyle = 'rgba(236, 225, 201, 0.8)';
          ctx.font = '700 10px "Noto Serif SC", serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('仓', cx - s * 0.14, cy + s * 0.18);
          break;
        }

        case 'obelisk': {
          const pulse = reducedMotion
            ? 0.75
            : 0.55 + Math.sin(t * 2.8) * 0.28 + (wth === 'blood_moon' ? 0.3 : 0);
          const auraR = cell * (0.95 + Math.min(insCount, 8) * 0.07);
          const aura = ctx.createRadialGradient(cx, cy, 2, cx, cy, auraR);
          aura.addColorStop(
            0,
            wth === 'blood_moon'
              ? `rgba(207, 58, 44, ${0.42 * pulse})`
              : `rgba(167, 107, 247, ${0.42 * pulse})`,
          );
          aura.addColorStop(1, 'rgba(167, 107, 247, 0)');
          ctx.fillStyle = aura;
          ctx.beginPath();
          ctx.arc(cx, cy, auraR, 0, Math.PI * 2);
          ctx.fill();

          // Sunken stone ring
          ctx.strokeStyle = 'rgba(167, 107, 247, 0.38)';
          ctx.lineWidth = 1.4;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.ellipse(cx, cy + s * 0.36, s * 0.72, s * 0.3, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);

          // Fractured obsidian monolith
          ctx.fillStyle = '#171322';
          ctx.strokeStyle = '#9260df';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(cx, cy - s * 1.15);
          ctx.lineTo(cx + s * 0.28, cy - s * 0.75);
          ctx.lineTo(cx + s * 0.22, cy - s * 0.2);
          ctx.lineTo(cx + s * 0.35, cy + s * 0.48);
          ctx.lineTo(cx - s * 0.34, cy + s * 0.48);
          ctx.lineTo(cx - s * 0.26, cy - s * 0.72);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Glowing violet cracks
          ctx.strokeStyle = `rgba(216, 180, 254, ${0.65 + 0.35 * pulse})`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(cx, cy - s * 0.72);
          ctx.lineTo(cx - s * 0.08, cy - s * 0.32);
          ctx.lineTo(cx + s * 0.1, cy + s * 0.02);
          ctx.lineTo(cx - s * 0.04, cy + s * 0.3);
          ctx.stroke();

          // Drifting violet ash motes
          if (!reducedMotion) {
            for (let i = 0; i < 3; i++) {
              const p = (t * 0.45 + i * 0.33) % 1;
              const mx = cx + Math.cos(t * 2 + i * 2.1) * s * 0.45;
              const my = cy + s * 0.2 - p * s * 1.3;
              ctx.fillStyle = `rgba(196, 155, 255, ${0.85 * (1 - p)})`;
              ctx.beginPath();
              ctx.arc(mx, my, 1.6, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          break;
        }

        case 'cliff': {
          // Jagged multi-tier precipice
          ctx.fillStyle = '#3b3932';
          ctx.beginPath();
          ctx.moveTo(cx - s * 0.8, cy + s * 0.44);
          ctx.lineTo(cx - s * 0.46, cy - s * 0.32);
          ctx.lineTo(cx + s * 0.38, cy - s * 0.44);
          ctx.lineTo(cx + s * 0.82, cy + s * 0.38);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = '#534f44';
          ctx.beginPath();
          ctx.moveTo(cx - s * 0.38, cy - s * 0.32);
          ctx.lineTo(cx + s * 0.32, cy - s * 0.42);
          ctx.lineTo(cx + s * 0.44, cy - s * 0.06);
          ctx.lineTo(cx - s * 0.28, cy - s * 0.02);
          ctx.closePath();
          ctx.fill();

          // Weathered lookout post & wind-whipped tattered flag
          const poleX = cx + s * 0.08;
          const poleTop = cy - s * 0.98;
          ctx.strokeStyle = '#9d8a6c';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(poleX, cy - s * 0.25);
          ctx.lineTo(poleX, poleTop);
          ctx.stroke();

          const wave = reducedMotion ? 0 : Math.sin(t * 7.5) * s * 0.1;
          ctx.fillStyle = '#c84b28';
          ctx.beginPath();
          ctx.moveTo(poleX, poleTop);
          ctx.quadraticCurveTo(
            poleX + s * 0.34,
            poleTop + s * 0.06 + wave,
            poleX + s * 0.62,
            poleTop + s * 0.12 - wave * 0.6,
          );
          ctx.lineTo(poleX + s * 0.44, poleTop + s * 0.22);
          ctx.lineTo(poleX + s * 0.56, poleTop + s * 0.3 + wave * 0.5);
          ctx.lineTo(poleX, poleTop + s * 0.32);
          ctx.closePath();
          ctx.fill();
          break;
        }
      }

      ctx.restore();
    };

    const draw = (nowMs: number) => {
      const t = nowMs / 1000;
      const state = propsRef.current;

      const padX = 22;
      const padY = 18;
      const cell = Math.min(
        (cssWidth - padX * 2) / MAP_WIDTH,
        (cssHeight - padY * 2) / MAP_HEIGHT,
      );
      const mapW = cell * MAP_WIDTH;
      const mapH = cell * MAP_HEIGHT;
      const originX = (cssWidth - mapW) / 2;
      const originY = (cssHeight - mapH) / 2;

      const toScreen = (gx: number, gy: number) => ({
        x: originX + gx * cell,
        y: originY + gy * cell,
      });

      // 1. Stormy Wasteland Ocean Backdrop
      const oceanGrad = ctx.createRadialGradient(
        cssWidth * 0.5,
        cssHeight * 0.48,
        cell * 1.4,
        cssWidth * 0.5,
        cssHeight * 0.5,
        Math.max(cssWidth, cssHeight) * 0.74,
      );
      if (state.weather === 'blood_moon') {
        oceanGrad.addColorStop(0, '#241417');
        oceanGrad.addColorStop(0.55, '#151014');
        oceanGrad.addColorStop(1, '#0b090b');
      } else {
        oceanGrad.addColorStop(0, '#1d2d2e');
        oceanGrad.addColorStop(0.55, '#131d1e');
        oceanGrad.addColorStop(1, '#0b0e0d');
      }
      ctx.fillStyle = oceanGrad;
      ctx.fillRect(0, 0, cssWidth, cssHeight);

      // Faint weathered naval-chart grid + sector labels
      ctx.strokeStyle = 'rgba(236, 225, 201, 0.05)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx <= MAP_WIDTH; gx++) {
        const px = Math.round(originX + gx * cell) + 0.5;
        ctx.beginPath();
        ctx.moveTo(px, originY);
        ctx.lineTo(px, originY + mapH);
        ctx.stroke();
      }
      for (let gy = 0; gy <= MAP_HEIGHT; gy++) {
        const py = Math.round(originY + gy * cell) + 0.5;
        ctx.beginPath();
        ctx.moveTo(originX, py);
        ctx.lineTo(originX + mapW, py);
        ctx.stroke();
      }

      // Sector stencil labels in ocean margins
      ctx.save();
      ctx.fillStyle = 'rgba(236, 225, 201, 0.22)';
      ctx.font = '600 10px "PingFang SC", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('SEC-N // 40°N', originX + 8, originY + 14);
      ctx.textAlign = 'right';
      ctx.fillText('SEC-E // 142°E', originX + mapW - 8, originY + 14);
      ctx.textAlign = 'left';
      ctx.fillText('SECTOR-40 孤岛沙盘', originX + 8, originY + mapH - 6);
      ctx.restore();

      // Stormy slate-teal swells
      ctx.strokeStyle = 'rgba(136, 176, 168, 0.12)';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 7; i++) {
        const wy = originY + ((i + 0.5) / 7) * mapH;
        const shift = reducedMotion ? 0 : Math.sin(t * 0.8 + i * 1.3) * 16;
        ctx.beginPath();
        ctx.moveTo(originX + 14 + shift, wy);
        ctx.quadraticCurveTo(originX + 44 + shift, wy - 5, originX + 78 + shift, wy);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(originX + mapW - 86 - shift, wy + 7);
        ctx.quadraticCurveTo(originX + mapW - 52 - shift, wy + 2, originX + mapW - 18 - shift, wy + 7);
        ctx.stroke();
      }

      // Compass rose in bottom-left ocean corner
      drawCompassRose(
        originX + cell * 0.95,
        originY + mapH - cell * 0.95,
        Math.max(16, cell * 0.36),
      );

      // 2. Craggy Layered Wasteland Coastline & Terrain
      // Pass A: Animated tide foam & shallow shoals
      const foamPulse = reducedMotion ? 0 : Math.sin(t * 1.9) * 2.5;
      for (let y = 0; y < MAP_HEIGHT; y++) {
        for (let x = 0; x < MAP_WIDTH; x++) {
          const tile = ISLAND_GRID[y][x];
          if (tile === 'ocean') continue;
          const p = toScreen(x + 0.5, y + 0.5);
          ctx.fillStyle =
            tile === 'shallow'
              ? 'rgba(72, 118, 116, 0.32)'
              : 'rgba(84, 134, 128, 0.42)';
          drawCraggyPoly(ctx, p.x, p.y, cell * 0.88 + foamPulse, 8, x, y, 0.2);
          ctx.fill();
        }
      }

      // Pass B: Salt-bleached sandbars & dark basalt shoreline ledge
      for (let y = 0; y < MAP_HEIGHT; y++) {
        for (let x = 0; x < MAP_WIDTH; x++) {
          const tile = ISLAND_GRID[y][x];
          if (tile === 'ocean' || tile === 'shallow') continue;
          const p = toScreen(x + 0.5, y + 0.5);
          // Outer rocky ledge
          ctx.fillStyle = '#474237';
          drawCraggyPoly(ctx, p.x, p.y + 2, cell * 0.75, 7, x + 3, y + 1, 0.24);
          ctx.fill();
          // Salt-bleached sandbar
          ctx.fillStyle = '#8b7b5d';
          drawCraggyPoly(ctx, p.x, p.y, cell * 0.69, 7, x, y, 0.22);
          ctx.fill();
        }
      }

      // Pass C: Weathered wasteland interior (ash-moss, dry scrub, basalt, clearing)
      for (let y = 0; y < MAP_HEIGHT; y++) {
        for (let x = 0; x < MAP_WIDTH; x++) {
          const tile = ISLAND_GRID[y][x];
          if (tile === 'ocean' || tile === 'shallow' || tile === 'beach') {
            continue;
          }
          const p = toScreen(x + 0.5, y + 0.5);
          let fill = '#3d4531'; // parched moss olive
          if (tile === 'forest') fill = '#293424';
          else if (tile === 'rock') fill = '#353431';
          else if (tile === 'clearing') fill = '#524634';
          else if (tile === 'spring') fill = '#2b4441';
          ctx.fillStyle = fill;
          drawCraggyPoly(ctx, p.x, p.y, cell * 0.63, 7, x + 7, y + 5, 0.2);
          ctx.fill();
        }
      }

      // Topographic contour rings around island center
      const centerP = toScreen(5.2, 4.1);
      ctx.save();
      ctx.strokeStyle = 'rgba(236, 225, 201, 0.08)';
      ctx.lineWidth = 1;
      for (let r = 1; r <= 3; r++) {
        drawCraggyPoly(ctx, centerP.x, centerP.y, cell * (r * 0.92), 14, r, 11, 0.16);
        ctx.stroke();
      }
      ctx.restore();

      // Footpaths radiating from campfire
      const campPos = toScreen(
        ZONE_MAP.campfire.x + 0.5,
        ZONE_MAP.campfire.y + 0.5,
      );
      ctx.save();
      ctx.strokeStyle = 'rgba(214, 185, 134, 0.22)';
      ctx.lineWidth = Math.max(1.5, cell * 0.055);
      ctx.setLineDash([4, 5]);
      for (const z of ISLAND_ZONES) {
        if (z.id === 'campfire') continue;
        const zp = toScreen(z.x + 0.5, z.y + 0.5);
        ctx.beginPath();
        ctx.moveTo(campPos.x, campPos.y);
        ctx.lineTo(zp.x, zp.y);
        ctx.stroke();
      }
      ctx.restore();

      // 3. Draw Landmarks + Zone Plates + Hit Areas
      const zoneHits: HitZone[] = [];
      for (const z of ISLAND_ZONES) {
        const zp = toScreen(z.x + 0.5, z.y + 0.5);
        zoneHits.push({ id: z.id, x: zp.x, y: zp.y, r: cell * 0.68 });

        const isZoneSelected = state.selectedZoneId === z.id;
        const isZoneHovered =
          state.hoverInfo?.kind === 'zone' && state.hoverInfo.id === z.id;

        if (isZoneSelected || isZoneHovered) {
          ctx.save();
          ctx.strokeStyle = isZoneSelected
            ? 'rgba(217, 98, 43, 0.9)'
            : 'rgba(236, 225, 201, 0.42)';
          ctx.lineWidth = isZoneSelected ? 2 : 1.2;
          ctx.setLineDash([5, 3]);
          ctx.beginPath();
          ctx.arc(zp.x, zp.y, cell * 0.66, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        drawLandmark(
          z,
          zp.x,
          zp.y,
          cell,
          t,
          state.campfireLit,
          state.inscriptionsCount,
          state.weather,
        );

        // Weathered stencil zone plate
        ctx.save();
        ctx.font = '600 12px "PingFang SC", "Noto Sans SC", sans-serif';
        const label = z.name;
        const tw = ctx.measureText(label).width;
        const lx = zp.x - tw / 2 - 7;
        const ly = zp.y + cell * 0.36;
        ctx.fillStyle = 'rgba(13, 14, 11, 0.84)';
        drawChamferRect(ctx, lx, ly, tw + 14, 19, 3);
        ctx.fill();
        ctx.strokeStyle = 'rgba(236, 225, 201, 0.18)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#ddd0b7';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, zp.x, ly + 10);
        ctx.restore();
      }
      hitZonesRef.current = zoneHits;

      // 4. Compute Villager Positions (non-overlapping circle per zone)
      const byZone = new Map<ZoneId, VillagerState[]>();
      for (const v of state.villagers) {
        const list = byZone.get(v.zone) ?? [];
        list.push(v);
        byZone.set(v.zone, list);
      }

      const targetGridPos = new Map<string, { x: number; y: number }>();
      for (const [zId, group] of byZone.entries()) {
        const z = ZONE_MAP[zId] ?? ZONE_MAP.campfire;
        const baseX = z.x + 0.5;
        const baseY = z.y + 0.5;
        const count = group.length;
        const radius =
          count === 1 ? 0.38 : count === 2 ? 0.54 : count <= 4 ? 0.66 : 0.76;

        group.forEach((v, idx) => {
          const angle =
            count === 1
              ? -Math.PI * 0.25
              : -Math.PI / 2 + (idx / count) * Math.PI * 2;
          targetGridPos.set(v.id, {
            x: baseX + Math.cos(angle) * radius,
            y: baseY + Math.sin(angle) * radius,
          });
        });
      }

      const screenPos = new Map<string, { x: number; y: number }>();
      for (const v of state.villagers) {
        const target = targetGridPos.get(v.id) ?? { x: 5.5, y: 4.5 };
        const prev = animPosRef.current.get(v.id);
        let cur: { x: number; y: number };
        if (!prev || reducedMotion) {
          cur = { ...target };
        } else {
          const lerp = 0.14;
          cur = {
            x: prev.x + (target.x - prev.x) * lerp,
            y: prev.y + (target.y - prev.y) * lerp,
          };
        }
        animPosRef.current.set(v.id, cur);
        const sp = toScreen(cur.x, cur.y);
        // Subtle idle breath for living tokens
        const idleY =
          !reducedMotion && v.alive && !v.exiled
            ? Math.sin(t * 2.2 + v.slot * 1.4) * 1.4
            : 0;
        screenPos.set(v.id, { x: sp.x, y: sp.y + idleY });
      }

      // 5. God-View Secret Whisper Arcs
      if (state.godView) {
        const whisperPairs: Array<{ from: string; to: string }> = [];
        const seenPair = new Set<string>();

        for (const ev of state.events) {
          if (ev.kind === 'whisper' && ev.actorId && ev.targetId) {
            const key = `${ev.actorId}->${ev.targetId}`;
            if (!seenPair.has(key)) {
              seenPair.add(key);
              whisperPairs.push({ from: ev.actorId, to: ev.targetId });
            }
          }
        }

        ctx.save();
        for (const pair of whisperPairs) {
          const p1 = screenPos.get(pair.from);
          const p2 = screenPos.get(pair.to);
          if (!p1 || !p2) continue;

          const mx = (p1.x + p2.x) / 2;
          const my =
            (p1.y + p2.y) / 2 -
            Math.min(52, Math.hypot(p2.x - p1.x, p2.y - p1.y) * 0.28 + 18);

          ctx.strokeStyle = 'rgba(167, 107, 247, 0.88)';
          ctx.lineWidth = 2.1;
          ctx.setLineDash([6, 4]);
          ctx.lineDashOffset = reducedMotion ? 0 : -t * 22;
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.quadraticCurveTo(mx, my, p2.x, p2.y);
          ctx.stroke();

          if (!reducedMotion) {
            const u = (t * 0.6) % 1;
            const bx =
              (1 - u) * (1 - u) * p1.x + 2 * (1 - u) * u * mx + u * u * p2.x;
            const by =
              (1 - u) * (1 - u) * p1.y + 2 * (1 - u) * u * my + u * u * p2.y;
            ctx.fillStyle = '#e9d5ff';
            ctx.beginPath();
            ctx.arc(bx, by, 3.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // 6. Weathered Metallic Survivor Tokens
      const thinkingSet = new Set(state.thinkingVillagerIds);
      const tokenRadius = Math.max(14, Math.min(19, cell * 0.28));
      const vHits: HitVillager[] = [];

      const sortedVillagers = [...state.villagers].sort((a, b) => {
        if (a.id === state.selectedVillagerId) return 1;
        if (b.id === state.selectedVillagerId) return -1;
        const aAlive = a.alive && !a.exiled ? 1 : 0;
        const bAlive = b.alive && !b.exiled ? 1 : 0;
        return aAlive - bAlive;
      });

      for (const v of sortedVillagers) {
        const pos = screenPos.get(v.id);
        if (!pos) continue;
        const alive = v.alive && !v.exiled;
        const isSelected = state.selectedVillagerId === v.id;
        const isThinking = thinkingSet.has(v.id);
        const isLowHp = alive && v.hp <= 35;
        const isHovered =
          state.hoverInfo?.kind === 'villager' && state.hoverInfo.id === v.id;

        vHits.push({ id: v.id, x: pos.x, y: pos.y, r: tokenRadius + 6 });

        ctx.save();
        if (!alive) ctx.globalAlpha = 0.5;

        // Pulsing crimson danger aura when low HP
        if (isLowHp) {
          const dangerPulse = reducedMotion ? 0.6 : (Math.sin(t * 4.5) + 1) / 2;
          const aura = ctx.createRadialGradient(
            pos.x,
            pos.y,
            tokenRadius * 0.6,
            pos.x,
            pos.y,
            tokenRadius + 10 + dangerPulse * 5,
          );
          aura.addColorStop(0, `rgba(207, 58, 44, ${0.42 + dangerPulse * 0.28})`);
          aura.addColorStop(1, 'rgba(207, 58, 44, 0)');
          ctx.fillStyle = aura;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, tokenRadius + 10 + dangerPulse * 5, 0, Math.PI * 2);
          ctx.fill();
        }

        // Radar-sweep thinking halo
        if (isThinking && alive) {
          const sweepAngle = reducedMotion ? 0 : (t * 2.8) % (Math.PI * 2);
          const haloR = tokenRadius + 8;
          ctx.strokeStyle = 'rgba(126, 163, 82, 0.72)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, haloR, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = 'rgba(214, 161, 39, 0.32)';
          ctx.beginPath();
          ctx.moveTo(pos.x, pos.y);
          ctx.arc(pos.x, pos.y, haloR, sweepAngle, sweepAngle + Math.PI * 0.55);
          ctx.closePath();
          ctx.fill();
        }

        // Selection bracket ring
        if (isSelected || isHovered) {
          ctx.strokeStyle = isSelected ? '#d9622b' : 'rgba(236, 225, 201, 0.65)';
          ctx.lineWidth = isSelected ? 2.6 : 1.5;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, tokenRadius + 4.5, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Drop shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
        ctx.beginPath();
        ctx.arc(pos.x, pos.y + 2.5, tokenRadius + 1, 0, Math.PI * 2);
        ctx.fill();

        // Weathered metallic medallion base
        const metalGrad = ctx.createLinearGradient(
          pos.x - tokenRadius,
          pos.y - tokenRadius,
          pos.x + tokenRadius,
          pos.y + tokenRadius,
        );
        metalGrad.addColorStop(0, alive ? '#2b2d24' : '#232320');
        metalGrad.addColorStop(1, '#12130f');
        ctx.fillStyle = metalGrad;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, tokenRadius, 0, Math.PI * 2);
        ctx.fill();

        // Outer iron bevel track
        ctx.strokeStyle = 'rgba(236, 225, 201, 0.2)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, tokenRadius, 0, Math.PI * 2);
        ctx.stroke();

        // Circular HP gauge arc
        if (alive) {
          const hpFrac = Math.max(0, Math.min(1, v.hp / 100));
          ctx.strokeStyle =
            v.hp <= 35 ? '#cf3a2c' : v.hp <= 60 ? '#d6a127' : v.avatarColor;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(
            pos.x,
            pos.y,
            tokenRadius,
            -Math.PI / 2,
            -Math.PI / 2 + Math.PI * 2 * hpFrac,
          );
          ctx.stroke();
        }

        // Glyph
        ctx.fillStyle = alive ? '#ece1c9' : '#8a857a';
        ctx.font = `700 ${Math.round(tokenRadius * 0.84)}px "Noto Serif SC", serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(v.glyph || v.name.slice(-1), pos.x, pos.y + 0.5);

        // Fallen / Exiled stencil stamp
        if (!alive) {
          const bx = pos.x + tokenRadius * 0.72;
          const by = pos.y - tokenRadius * 0.72;
          ctx.fillStyle = v.exiled ? '#d6a127' : '#cf3a2c';
          ctx.beginPath();
          ctx.arc(bx, by, 7, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#0d0e0b';
          ctx.font = '700 9px sans-serif';
          ctx.fillText(v.exiled ? '逐' : '亡', bx, by + 0.5);
        }

        // Stencil name plate
        ctx.font = '600 12px "PingFang SC", "Noto Sans SC", sans-serif';
        const nw = ctx.measureText(v.name).width;
        const ny = pos.y + tokenRadius + 3;
        ctx.fillStyle = isSelected ? '#d9622b' : 'rgba(13, 14, 11, 0.88)';
        drawChamferRect(ctx, pos.x - nw / 2 - 6, ny, nw + 12, 18, 3);
        ctx.fill();
        ctx.strokeStyle = isSelected
          ? '#f6b38b'
          : 'rgba(236, 225, 201, 0.22)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = isSelected ? '#0d0e0b' : '#ece1c9';
        ctx.fillText(v.name, pos.x, ny + 9.5);

        ctx.restore();
      }
      hitVillagersRef.current = vHits;

      // 7. Crisp Stencil Speech Balloons (max 2 per zone, max 4 total, radial outward offset)
      const speechByActor = new Map<string, string>();
      for (const ev of state.events) {
        if (ev.kind === 'speech' && ev.actorId) {
          const text = ev.detail || ev.summary;
          if (text) speechByActor.set(ev.actorId, text);
        }
      }
      if (speechByActor.size === 0) {
        for (const v of state.villagers) {
          if (v.alive && !v.exiled && v.lastSpeech) {
            speechByActor.set(v.id, v.lastSpeech);
          }
        }
      }

      const villagerById = new Map(state.villagers.map((v) => [v.id, v]));
      const speechEntries = [...speechByActor.entries()].sort((a, b) => {
        if (a[0] === state.selectedVillagerId) return -1;
        if (b[0] === state.selectedVillagerId) return 1;
        return 0;
      });

      const placedBoxes: Array<{ x: number; y: number; w: number; h: number }> =
        [];
      const placedByZone = new Map<ZoneId, number>();

      ctx.save();
      ctx.font = '600 12px "PingFang SC", "Noto Sans SC", sans-serif';
      for (const [actorId, rawText] of speechEntries) {
        if (placedBoxes.length >= 4) break;
        const pos = screenPos.get(actorId);
        const actor = villagerById.get(actorId);
        if (!pos || !actor) continue;

        const zoneCount = placedByZone.get(actor.zone) ?? 0;
        if (zoneCount >= 2) continue;

        const zDef = ZONE_MAP[actor.zone] ?? ZONE_MAP.campfire;
        const zCenter = toScreen(zDef.x + 0.5, zDef.y + 0.5);
        const dx = pos.x - zCenter.x;
        const dy = pos.y - zCenter.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = dx / len;
        const ny = dy / len;

        const text = truncateLabel(rawText, 14);
        const tw = ctx.measureText(text).width;
        const bw = tw + 16;
        const bh = 23;

        // Try radially outward placement first, then upper/lower staggered fallbacks
        const candidates = [
          {
            bx: pos.x + nx * (tokenRadius + bw * 0.42) - bw / 2,
            by:
              ny > 0.45
                ? pos.y + tokenRadius + 24
                : pos.y - tokenRadius - bh - 12,
            below: ny > 0.45,
          },
          {
            bx: pos.x - bw / 2 + (dx >= 0 ? 18 : -18),
            by: pos.y - tokenRadius - bh - 12,
            below: false,
          },
          {
            bx: pos.x - bw / 2 + (dx >= 0 ? -24 : 24),
            by: pos.y + tokenRadius + 24,
            below: true,
          },
        ];

        let chosen: { bx: number; by: number; below: boolean } | null = null;
        for (const cand of candidates) {
          const bx = Math.max(8, Math.min(cssWidth - bw - 8, cand.bx));
          const by = Math.max(8, Math.min(cssHeight - bh - 8, cand.by));

          const hitsOtherBox = placedBoxes.some(
            (b) =>
              bx < b.x + b.w + 8 &&
              bx + bw + 8 > b.x &&
              by < b.y + b.h + 6 &&
              by + bh + 6 > b.y,
          );
          if (hitsOtherBox) continue;

          const hitsOtherToken = state.villagers.some((other) => {
            if (other.id === actorId) return false;
            const op = screenPos.get(other.id);
            if (!op) return false;
            const pad = tokenRadius + 4;
            return (
              op.x + pad > bx &&
              op.x - pad < bx + bw &&
              op.y + pad > by &&
              op.y - pad < by + bh
            );
          });
          if (hitsOtherToken) continue;

          chosen = { bx, by, below: cand.below };
          break;
        }

        if (!chosen) continue;
        placedBoxes.push({ x: chosen.bx, y: chosen.by, w: bw, h: bh });
        placedByZone.set(actor.zone, zoneCount + 1);

        ctx.fillStyle = '#ece1c9';
        drawChamferRect(ctx, chosen.bx, chosen.by, bw, bh, 4);
        ctx.fill();
        ctx.strokeStyle = '#332d22';
        ctx.lineWidth = 1.4;
        ctx.stroke();

        // Pointer triangle anchored cleanly toward speaker
        const tailX = Math.max(
          chosen.bx + 10,
          Math.min(chosen.bx + bw - 10, pos.x),
        );
        ctx.beginPath();
        if (chosen.below) {
          ctx.moveTo(tailX - 4, chosen.by);
          ctx.lineTo(tailX + 4, chosen.by);
          ctx.lineTo(tailX, chosen.by - 5);
        } else {
          ctx.moveTo(tailX - 4, chosen.by + bh);
          ctx.lineTo(tailX + 4, chosen.by + bh);
          ctx.lineTo(tailX, chosen.by + bh + 5);
        }
        ctx.closePath();
        ctx.fillStyle = '#ece1c9';
        ctx.fill();

        ctx.fillStyle = '#151611';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, chosen.bx + bw / 2, chosen.by + bh / 2 + 0.5);
      }
      ctx.restore();

      // 8. Continuous Ambient Ash / Ember / Dust Particles
      ctx.save();
      for (const m of ashRef.current) {
        const px =
          ((m.x + (reducedMotion ? 0 : t * m.vx)) % 1) * cssWidth;
        const py =
          (((m.y + (reducedMotion ? 0 : t * m.vy)) % 1) + 1) % 1 * cssHeight;
        const alpha =
          state.weather === 'blood_moon'
            ? 0.45
            : 0.22 + 0.15 * Math.sin(t * 2 + m.phase);
        if (state.weather === 'blood_moon') {
          ctx.fillStyle = `rgba(220, 74, 58, ${alpha})`;
        } else if (m.warm) {
          ctx.fillStyle = `rgba(217, 130, 62, ${alpha})`;
        } else {
          ctx.fillStyle = `rgba(218, 208, 186, ${alpha * 0.7})`;
        }
        ctx.beginPath();
        ctx.arc(px, py, m.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 9. Dramatic Weather FX
      ctx.save();
      if (state.weather === 'sunny') {
        // Subtle warm salt-dust haze
        const haze = ctx.createRadialGradient(
          cssWidth * 0.82,
          cssHeight * 0.15,
          10,
          cssWidth * 0.82,
          cssHeight * 0.15,
          cssWidth * 0.55,
        );
        haze.addColorStop(0, 'rgba(214, 161, 39, 0.1)');
        haze.addColorStop(1, 'rgba(214, 161, 39, 0)');
        ctx.fillStyle = haze;
        ctx.fillRect(0, 0, cssWidth, cssHeight);
      }

      if (state.weather === 'cloudy' || state.weather === 'fog') {
        const count = state.weather === 'fog' ? 8 : 4;
        const alpha = state.weather === 'fog' ? 0.2 : 0.09;
        for (let i = 0; i < count; i++) {
          const drift = reducedMotion
            ? 0
            : (t * (11 + i * 3)) % (cssWidth + 260);
          const fx = ((i * 165 + drift) % (cssWidth + 260)) - 130;
          const fy = (i / count) * cssHeight + 25;
          const grad = ctx.createRadialGradient(fx, fy, 12, fx, fy, 145);
          grad.addColorStop(0, `rgba(196, 198, 186, ${alpha})`);
          grad.addColorStop(1, 'rgba(196, 198, 186, 0)');
          ctx.fillStyle = grad;
          ctx.fillRect(fx - 145, fy - 75, 290, 150);
        }
      }

      if (state.weather === 'rain' || state.weather === 'storm') {
        const isStorm = state.weather === 'storm';
        const activeDrops = isStorm ? rainRef.current.length : 54;
        ctx.strokeStyle = isStorm
          ? 'rgba(196, 218, 216, 0.36)'
          : 'rgba(168, 198, 196, 0.26)';
        ctx.lineWidth = isStorm ? 1.4 : 1;

        for (let i = 0; i < activeDrops; i++) {
          const d = rainRef.current[i];
          const progress = reducedMotion
            ? 0
            : t * d.speed * (isStorm ? 1.65 : 1);
          const rx = ((d.x + progress * 0.24) % 1) * cssWidth;
          const ry = ((d.y + progress) % 1) * cssHeight;
          ctx.beginPath();
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx - (isStorm ? 7 : 3.5), ry + d.len);
          ctx.stroke();

          // Ground splash ripple for every 9th drop
          if (i % 9 === 0 && !reducedMotion) {
            const sp = (t * 1.4 + i * 0.37) % 1;
            ctx.strokeStyle = `rgba(196, 218, 216, ${0.26 * (1 - sp)})`;
            ctx.beginPath();
            ctx.ellipse(
              ((d.x * 1.37) % 1) * cssWidth,
              ((d.y * 1.13) % 1) * cssHeight,
              3 + sp * 9,
              1.5 + sp * 4,
              0,
              0,
              Math.PI * 2,
            );
            ctx.stroke();
            ctx.strokeStyle = isStorm
              ? 'rgba(196, 218, 216, 0.36)'
              : 'rgba(168, 198, 196, 0.26)';
          }
        }

        // Occasional storm lightning illuminating island
        if (isStorm && !reducedMotion) {
          const phase = (t * 0.38) % 4.9;
          if (phase > 4.78) {
            ctx.fillStyle = 'rgba(236, 234, 224, 0.18)';
            ctx.fillRect(0, 0, cssWidth, cssHeight);
          }
        }
      }

      if (state.weather === 'blood_moon') {
        const vig = ctx.createRadialGradient(
          cssWidth * 0.5,
          cssHeight * 0.5,
          Math.min(cssWidth, cssHeight) * 0.25,
          cssWidth * 0.5,
          cssHeight * 0.5,
          Math.max(cssWidth, cssHeight) * 0.72,
        );
        vig.addColorStop(0, 'rgba(120, 20, 18, 0)');
        vig.addColorStop(1, 'rgba(150, 26, 20, 0.42)');
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, cssWidth, cssHeight);

        // Crimson eclipse in upper-right sea
        const mx = cssWidth - 54;
        const my = 46;
        const moonGlow = ctx.createRadialGradient(mx, my, 4, mx, my, 42);
        moonGlow.addColorStop(0, 'rgba(232, 82, 66, 0.88)');
        moonGlow.addColorStop(0.45, 'rgba(185, 38, 28, 0.32)');
        moonGlow.addColorStop(1, 'rgba(185, 38, 28, 0)');
        ctx.fillStyle = moonGlow;
        ctx.beginPath();
        ctx.arc(mx, my, 42, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#cf3a2c';
        ctx.beginPath();
        ctx.arc(mx, my, 12, 0, Math.PI * 2);
        ctx.fill();
        // Eclipse shadow core
        ctx.fillStyle = '#180c0d';
        ctx.beginPath();
        ctx.arc(mx - 3, my - 1, 9.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Subtle dark iron corner vignette around the whole map
      const edgeVig = ctx.createRadialGradient(
        cssWidth * 0.5,
        cssHeight * 0.5,
        Math.min(cssWidth, cssHeight) * 0.38,
        cssWidth * 0.5,
        cssHeight * 0.5,
        Math.max(cssWidth, cssHeight) * 0.76,
      );
      edgeVig.addColorStop(0, 'rgba(0,0,0,0)');
      edgeVig.addColorStop(1, 'rgba(7, 8, 6, 0.42)');
      ctx.fillStyle = edgeVig;
      ctx.fillRect(0, 0, cssWidth, cssHeight);
      ctx.restore();

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  const findHit = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    let bestV: { id: string; dist: number } | null = null;
    for (const v of hitVillagersRef.current) {
      const dist = Math.hypot(x - v.x, y - v.y);
      if (dist <= v.r && (!bestV || dist <= bestV.dist)) {
        bestV = { id: v.id, dist };
      }
    }
    if (bestV) return { kind: 'villager' as const, id: bestV.id };

    let bestZ: { id: ZoneId; dist: number } | null = null;
    for (const z of hitZonesRef.current) {
      const dist = Math.hypot(x - z.x, y - z.y);
      if (dist <= z.r && (!bestZ || dist < bestZ.dist)) {
        bestZ = { id: z.id, dist };
      }
    }
    if (bestZ) return { kind: 'zone' as const, id: bestZ.id };
    return null;
  };

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const hit = findHit(e.clientX, e.clientY);
    if (!hit) {
      setSelectedZoneId(null);
      return;
    }
    if (hit.kind === 'villager') {
      onSelectVillager(hit.id);
    } else {
      setSelectedZoneId((prev) => (prev === hit.id ? null : hit.id));
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const hit = findHit(e.clientX, e.clientY);
    setHoverInfo((prev) => {
      if (!hit && !prev) return prev;
      if (hit && prev && hit.kind === prev.kind && hit.id === prev.id) {
        return prev;
      }
      return hit;
    });
  };

  const selectedZone = selectedZoneId ? ZONE_MAP[selectedZoneId] : null;
  const zoneOccupants = selectedZoneId
    ? villagers.filter((v) => v.zone === selectedZoneId)
    : [];

  return (
    <div className="canvas-stage" ref={wrapRef}>
      <canvas
        ref={canvasRef}
        className="island-canvas"
        style={{ cursor: hoverInfo ? 'pointer' : 'default' }}
        onClick={handleClick}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setHoverInfo(null)}
        aria-label="废土孤岛沙盘地图，点击样本可透视内心，点击地标可查看区域详情"
      />

      {selectedZone && (
        <aside
          className="zone-popover wasteland-frame"
          aria-label={`地点详情：${selectedZone.name}`}
        >
          <div className="zone-popover-head">
            <strong style={{ color: selectedZone.accent }}>
              {selectedZone.name}
            </strong>
            <button
              type="button"
              className="btn-icon-close"
              aria-label="关闭地点详情"
              onClick={() => setSelectedZoneId(null)}
            >
              ×
            </button>
          </div>
          <p className="zone-popover-desc">{selectedZone.shortDesc}</p>
          <p className="zone-popover-hint">{selectedZone.resourceHint}</p>
          <div className="zone-occupants">
            <span>当前驻留：</span>
            {zoneOccupants.length === 0 ? (
              <span className="muted-inline">空无一人</span>
            ) : (
              zoneOccupants.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  className="zone-occ-btn"
                  onClick={() => onSelectVillager(v.id)}
                >
                  {v.name}
                  <span className="zone-occ-mood">
                    ({MOOD_LABELS[v.mood]?.label ?? v.mood})
                  </span>
                </button>
              ))
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
