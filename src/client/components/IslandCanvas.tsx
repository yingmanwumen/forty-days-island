import { memo, useEffect, useRef, useState } from 'react';
import type {
  CampFaction,
  CampStructure,
  DayEvent,
  GeneratedWorld,
  IslandArtifact,
  StructureType,
  TerrainTile,
  VillagerState,
  WeatherType,
  WorldPalette,
  WorldZone,
  ZoneId,
} from '../../shared/types.js';
import {
  ISLAND_GRID,
  MAP_HEIGHT,
  MAP_WIDTH,
} from '../../shared/island.js';
import { getWorldZone, getWorldZones } from '../../shared/worldGen.js';
import { MOOD_LABELS } from '../utils.js';

export interface IslandCanvasProps {
  villagers: VillagerState[];
  events: DayEvent[];
  weather: WeatherType;
  campfireLit: boolean;
  inscriptionsCount: number;
  selectedVillagerId: string | null;
  thinkingVillagerIds: string[];
  godView: boolean;
  onSelectVillager: (villagerId: string) => void;
  world?: GeneratedWorld;
  structures?: CampStructure[];
  artifacts?: IslandArtifact[];
  factions?: CampFaction[];
  showRomanceLinks?: boolean;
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

type HoverInfo =
  | { kind: 'villager'; id: string }
  | { kind: 'zone'; id: ZoneId };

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

const TARGET_FRAME_MS = 30; // locked ~30fps on 60Hz (avoids 33ms vsync jitter dropping to 20fps)

const DEFAULT_PALETTE: WorldPalette = {
  oceanDeep: '#0b0e0d',
  oceanMid: '#1d2d2e',
  shallow: '#487674',
  beach: '#8b7b5d',
  landLow: '#3d4531',
  landHigh: '#524634',
  forest: '#293424',
  rock: '#353431',
  accent: '#d9622b',
};

const STRUCTURE_SHORT_LABEL: Record<StructureType, string> = {
  watchtower: '哨塔',
  smokehouse: '熏鱼',
  shelter: '木屋',
  shrine: '祭坛',
  still: '蒸馏',
  palisade: '木栅',
};

function hash2d(x: number, y: number, salt: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + salt * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

function truncateLabel(text: string, maxChars: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, maxChars - 1)}…`;
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function tileElevation(tile: TerrainTile): number {
  switch (tile) {
    case 'ocean':
      return 0;
    case 'shallow':
      return 1;
    case 'beach':
    case 'saltflat':
    case 'marsh':
      return 2;
    case 'grass':
    case 'clearing':
    case 'spring':
    case 'ruins':
    case 'ash':
      return 3;
    case 'forest':
      return 4;
    case 'rock':
    case 'basalt':
      return 5;
  }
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

function drawHexagon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 - Math.PI / 6;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function createGlowSprite(
  size: number,
  stops: Array<[number, string]>,
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const gctx = c.getContext('2d');
  if (!gctx) return c;
  const half = size / 2;
  const grad = gctx.createRadialGradient(half, half, 1, half, half, half);
  for (const [offset, color] of stops) {
    grad.addColorStop(offset, color);
  }
  gctx.fillStyle = grad;
  gctx.fillRect(0, 0, size, size);
  return c;
}

function createFogSprite(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const fctx = c.getContext('2d');
  if (!fctx) return c;
  fctx.save();
  fctx.scale(1, 0.5);
  const grad = fctx.createRadialGradient(128, 128, 10, 128, 128, 124);
  grad.addColorStop(0, 'rgba(196, 198, 186, 1)');
  grad.addColorStop(0.55, 'rgba(196, 198, 186, 0.42)');
  grad.addColorStop(1, 'rgba(196, 198, 186, 0)');
  fctx.fillStyle = grad;
  fctx.fillRect(0, 0, 256, 256);
  fctx.restore();
  return c;
}

function drawCompassRose(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  accent: string,
) {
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

  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.72;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 1.12);
  ctx.lineTo(cx + r * 0.18, cy);
  ctx.lineTo(cx - r * 0.18, cy);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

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

  ctx.fillStyle = 'rgba(236, 225, 201, 0.6)';
  ctx.font = '700 10px "Noto Serif SC", serif';
  ctx.textAlign = 'center';
  ctx.fillText('北', cx, cy - r * 1.25);
  ctx.restore();
}

function drawTerrainTileDetail(
  ctx: CanvasRenderingContext2D,
  tile: TerrainTile,
  cx: number,
  cy: number,
  cell: number,
  x: number,
  y: number,
  seed: number,
  palette: WorldPalette,
) {
  const s = cell * 0.44;
  const salt = (seed % 701) * 0.11;

  switch (tile) {
    case 'grass': {
      ctx.fillStyle = palette.landLow;
      drawCraggyPoly(ctx, cx, cy, cell * 0.63, 7, x + salt + 7, y + 5, 0.2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(236, 225, 201, 0.09)';
      ctx.lineWidth = 1;
      const gx = cx + (hash2d(x, y, 13) - 0.5) * s * 0.7;
      const gy = cy + (hash2d(x, y, 17) - 0.5) * s * 0.5;
      ctx.beginPath();
      ctx.moveTo(gx - 2.5, gy + 2.5);
      ctx.lineTo(gx - 3.5, gy - 2.5);
      ctx.moveTo(gx + 0.5, gy + 2.5);
      ctx.lineTo(gx + 2, gy - 3);
      ctx.stroke();
      break;
    }

    case 'clearing': {
      ctx.fillStyle = palette.landHigh;
      drawCraggyPoly(ctx, cx, cy, cell * 0.63, 7, x + salt + 9, y + 3, 0.18);
      ctx.fill();
      break;
    }

    case 'forest': {
      ctx.fillStyle = palette.forest;
      drawCraggyPoly(ctx, cx, cy, cell * 0.64, 7, x + salt + 11, y + 7, 0.2);
      ctx.fill();
      const clusters = [
        { dx: -s * 0.34, dy: s * 0.12, r: s * 0.34 },
        { dx: s * 0.3, dy: s * 0.14, r: s * 0.3 },
        { dx: 0, dy: -s * 0.18, r: s * 0.4 },
      ];
      for (const c of clusters) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
        ctx.beginPath();
        ctx.moveTo(cx + c.dx, cy + c.dy - c.r);
        ctx.lineTo(cx + c.dx - c.r * 0.6, cy + c.dy + c.r * 0.5);
        ctx.lineTo(cx + c.dx + c.r * 0.6, cy + c.dy + c.r * 0.5);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = 'rgba(136, 182, 114, 0.16)';
        ctx.beginPath();
        ctx.moveTo(cx + c.dx, cy + c.dy - c.r);
        ctx.lineTo(cx + c.dx - c.r * 0.42, cy + c.dy + c.r * 0.1);
        ctx.lineTo(cx + c.dx + c.r * 0.42, cy + c.dy + c.r * 0.1);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }

    case 'rock': {
      ctx.fillStyle = palette.rock;
      drawCraggyPoly(ctx, cx, cy, cell * 0.64, 6, x + salt + 13, y + 11, 0.22);
      ctx.fill();
      ctx.strokeStyle = 'rgba(236, 225, 201, 0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.45, cy + s * 0.22);
      ctx.lineTo(cx - s * 0.04, cy - s * 0.36);
      ctx.lineTo(cx + s * 0.44, cy + s * 0.18);
      ctx.stroke();
      break;
    }

    case 'spring': {
      ctx.fillStyle = '#2b4441';
      drawCraggyPoly(ctx, cx, cy, cell * 0.63, 7, x + salt + 5, y + 13, 0.18);
      ctx.fill();
      ctx.fillStyle = 'rgba(72, 178, 168, 0.42)';
      ctx.beginPath();
      ctx.ellipse(cx, cy, s * 0.56, s * 0.36, -0.1, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'marsh': {
      // Toxic bog mire with fluorescent olive-green bubbles
      ctx.fillStyle = '#22311f';
      drawCraggyPoly(ctx, cx, cy, cell * 0.64, 8, x + salt + 17, y + 19, 0.22);
      ctx.fill();
      ctx.fillStyle = 'rgba(116, 174, 48, 0.3)';
      ctx.beginPath();
      ctx.ellipse(cx - s * 0.1, cy + s * 0.08, s * 0.58, s * 0.34, 0.22, 0, Math.PI * 2);
      ctx.fill();

      const bubbles = [
        { dx: -s * 0.28, dy: -s * 0.1, r: Math.max(1.8, cell * 0.068) },
        { dx: s * 0.24, dy: s * 0.14, r: Math.max(1.4, cell * 0.052) },
        { dx: s * 0.05, dy: -s * 0.26, r: Math.max(1.2, cell * 0.044) },
      ];
      for (const b of bubbles) {
        ctx.fillStyle = 'rgba(163, 230, 53, 0.7)';
        ctx.beginPath();
        ctx.arc(cx + b.dx, cy + b.dy, b.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(236, 255, 180, 0.85)';
        ctx.beginPath();
        ctx.arc(cx + b.dx - b.r * 0.25, cy + b.dy - b.r * 0.25, b.r * 0.32, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'basalt': {
      // Hexagonal columnar basalt slabs
      ctx.fillStyle = '#20252c';
      drawCraggyPoly(ctx, cx, cy, cell * 0.64, 6, x + salt + 23, y + 29, 0.18);
      ctx.fill();
      const cols = [
        { dx: -s * 0.3, dy: -s * 0.14, r: s * 0.36 },
        { dx: s * 0.28, dy: -s * 0.18, r: s * 0.32 },
        { dx: 0.02 * s, dy: s * 0.26, r: s * 0.38 },
      ];
      for (const col of cols) {
        drawHexagon(ctx, cx + col.dx, cy + col.dy, col.r);
        ctx.fillStyle = '#2d3540';
        ctx.fill();
        ctx.strokeStyle = 'rgba(176, 206, 228, 0.34)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      break;
    }

    case 'ruins': {
      // Old-world broken concrete slabs & rusted rebar
      ctx.fillStyle = '#3f3d37';
      drawCraggyPoly(ctx, cx, cy, cell * 0.63, 7, x + salt + 31, y + 23, 0.16);
      ctx.fill();

      ctx.fillStyle = 'rgba(15, 14, 12, 0.42)';
      ctx.fillRect(cx - s * 0.44, cy - s * 0.24, s * 0.62, s * 0.52);

      ctx.strokeStyle = '#928a7a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.48, cy - s * 0.26);
      ctx.lineTo(cx + s * 0.18, cy - s * 0.26);
      ctx.lineTo(cx + s * 0.18, cy + s * 0.28);
      ctx.moveTo(cx - s * 0.3, cy + s * 0.4);
      ctx.lineTo(cx + s * 0.42, cy + s * 0.4);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(202, 102, 48, 0.72)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx + s * 0.18, cy - s * 0.26);
      ctx.lineTo(cx + s * 0.46, cy - s * 0.42);
      ctx.moveTo(cx + s * 0.18, cy - s * 0.08);
      ctx.lineTo(cx + s * 0.4, cy - s * 0.14);
      ctx.stroke();
      break;
    }

    case 'saltflat': {
      // Cracked crystalline salt crust
      ctx.fillStyle = '#b9b09a';
      drawCraggyPoly(ctx, cx, cy, cell * 0.64, 7, x + salt + 37, y + 17, 0.18);
      ctx.fill();

      ctx.strokeStyle = 'rgba(66, 58, 46, 0.44)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.5, cy - s * 0.08);
      ctx.lineTo(cx - s * 0.04, cy + s * 0.06);
      ctx.lineTo(cx + s * 0.46, cy - s * 0.22);
      ctx.moveTo(cx - s * 0.04, cy + s * 0.06);
      ctx.lineTo(cx + s * 0.12, cy + s * 0.5);
      ctx.moveTo(cx - s * 0.04, cy + s * 0.06);
      ctx.lineTo(cx - s * 0.32, cy + s * 0.42);
      ctx.stroke();

      ctx.fillStyle = 'rgba(255, 252, 240, 0.78)';
      ctx.fillRect(cx - s * 0.26, cy - s * 0.28, 2, 2);
      ctx.fillRect(cx + s * 0.24, cy + s * 0.14, 2, 2);
      break;
    }

    case 'ash': {
      // Scorched volcanic ash & cinder cracks
      ctx.fillStyle = '#241e1d';
      drawCraggyPoly(ctx, cx, cy, cell * 0.64, 7, x + salt + 41, y + 31, 0.2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(226, 98, 42, 0.52)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.42, cy + s * 0.26);
      ctx.lineTo(cx - s * 0.05, cy - s * 0.02);
      ctx.lineTo(cx + s * 0.38, cy - s * 0.24);
      ctx.moveTo(cx - s * 0.05, cy - s * 0.02);
      ctx.lineTo(cx + s * 0.22, cy + s * 0.32);
      ctx.stroke();

      ctx.fillStyle = 'rgba(220, 210, 198, 0.22)';
      ctx.fillRect(cx - s * 0.24, cy - s * 0.26, 2.2, 1.4);
      ctx.fillRect(cx + s * 0.16, cy + s * 0.24, 2, 1.4);
      break;
    }

    default:
      break;
  }
}

function drawStaticLandmark(
  ctx: CanvasRenderingContext2D,
  zone: WorldZone,
  cx: number,
  cy: number,
  cell: number,
) {
  ctx.save();
  const s = cell * 0.4;

  switch (zone.id) {
    case 'campfire': {
      ctx.fillStyle = 'rgba(13, 12, 10, 0.55)';
      ctx.beginPath();
      ctx.ellipse(cx, cy + s * 0.08, s * 0.9, s * 0.58, 0, 0, Math.PI * 2);
      ctx.fill();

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

      ctx.fillStyle = '#4a2b1d';
      ctx.strokeStyle = '#8b4524';
      ctx.lineWidth = 1.2;
      ctx.fillRect(cx - s * 0.34, cy - s * 0.12, s * 0.68, s * 0.48);
      ctx.strokeRect(cx - s * 0.34, cy - s * 0.12, s * 0.68, s * 0.48);
      ctx.fillStyle = '#241710';
      ctx.beginPath();
      ctx.ellipse(cx, cy - s * 0.12, s * 0.34, s * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'shore': {
      ctx.strokeStyle = '#8b4326';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(
        cx - s * 0.1,
        cy + s * 0.15,
        s * 0.62,
        Math.PI * 1.05,
        Math.PI * 1.92,
      );
      ctx.stroke();
      for (let i = 0; i < 4; i++) {
        const rx = cx - s * 0.55 + i * s * 0.26;
        ctx.strokeStyle = i % 2 === 0 ? '#a34a24' : '#6c3821';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(rx, cy + s * 0.2);
        ctx.quadraticCurveTo(
          rx - s * 0.08,
          cy - s * 0.32,
          rx + s * 0.14,
          cy - s * 0.48,
        );
        ctx.stroke();
      }
      ctx.fillStyle = '#383a34';
      drawCraggyPoly(ctx, cx + s * 0.48, cy + s * 0.22, s * 0.3, 6, 8, 5, 0.3);
      ctx.fill();
      break;
    }

    case 'forest': {
      const trees = [
        { dx: -s * 0.56, dy: s * 0.12, sc: 0.84, dead: false },
        { dx: s * 0.54, dy: s * 0.16, sc: 0.82, dead: true },
        { dx: -s * 0.04, dy: -s * 0.16, sc: 1.06, dead: false },
      ];
      for (const tr of trees) {
        const tx = cx + tr.dx;
        const ty = cy + tr.dy;
        const ts = s * tr.sc;
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath();
        ctx.ellipse(
          tx + 3,
          ty + ts * 0.24,
          ts * 0.4,
          ts * 0.16,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();

        if (tr.dead) {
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
      ctx.fillStyle = '#2b2e2a';
      drawCraggyPoly(ctx, cx, cy, s * 0.92, 9, 2, 3, 0.18);
      ctx.fill();
      ctx.strokeStyle = '#5a6350';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, s * 0.74);
      grad.addColorStop(0, '#8fe3d5');
      grad.addColorStop(0.55, '#2b7a78');
      grad.addColorStop(1, '#143336');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, s * 0.68, s * 0.46, -0.1, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'granary': {
      ctx.fillStyle = '#3e3325';
      ctx.strokeStyle = '#736148';
      ctx.lineWidth = 1.2;
      ctx.fillRect(cx - s * 0.58, cy - s * 0.14, s * 1.16, s * 0.62);
      ctx.strokeRect(cx - s * 0.58, cy - s * 0.14, s * 1.16, s * 0.62);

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

      ctx.fillStyle = 'rgba(236, 225, 201, 0.8)';
      ctx.font = '700 10px "Noto Serif SC", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(zone.symbol || '仓', cx - s * 0.14, cy + s * 0.18);
      break;
    }

    case 'obelisk': {
      ctx.strokeStyle = 'rgba(167, 107, 247, 0.38)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.ellipse(cx, cy + s * 0.36, s * 0.72, s * 0.3, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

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
      break;
    }

    case 'cliff': {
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

      const poleX = cx + s * 0.08;
      const poleTop = cy - s * 0.98;
      ctx.strokeStyle = '#9d8a6c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(poleX, cy - s * 0.25);
      ctx.lineTo(poleX, poleTop);
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}

function getStructureAnchorOffset(index: number, cell: number): { dx: number; dy: number } {
  const slots = [
    { dx: -cell * 0.54, dy: -cell * 0.34 },
    { dx: cell * 0.54, dy: -cell * 0.34 },
    { dx: -cell * 0.58, dy: cell * 0.14 },
    { dx: cell * 0.58, dy: cell * 0.14 },
  ];
  return slots[index % slots.length];
}

function drawCampStructureIcon(
  ctx: CanvasRenderingContext2D,
  structure: CampStructure,
  cx: number,
  cy: number,
  cell: number,
) {
  ctx.save();
  const s = Math.max(8, Math.min(13, cell * 0.24));

  // Ground plaque backdrop
  ctx.fillStyle = 'rgba(13, 14, 11, 0.84)';
  drawChamferRect(ctx, cx - s * 1.05, cy - s * 1.05, s * 2.1, s * 2.0, 3);
  ctx.fill();
  ctx.strokeStyle = 'rgba(214, 161, 39, 0.52)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.strokeStyle = '#e5d4b2';
  ctx.fillStyle = '#d6a127';
  ctx.lineWidth = 1.25;

  switch (structure.type) {
    case 'watchtower': {
      // X-braced timber tower + lookout box
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.55, cy + s * 0.65);
      ctx.lineTo(cx - s * 0.3, cy - s * 0.3);
      ctx.moveTo(cx + s * 0.55, cy + s * 0.65);
      ctx.lineTo(cx + s * 0.3, cy - s * 0.3);
      ctx.moveTo(cx - s * 0.45, cy + s * 0.35);
      ctx.lineTo(cx + s * 0.38, cy - s * 0.05);
      ctx.moveTo(cx + s * 0.45, cy + s * 0.35);
      ctx.lineTo(cx - s * 0.38, cy - s * 0.05);
      ctx.stroke();
      ctx.fillStyle = '#5c462e';
      ctx.fillRect(cx - s * 0.48, cy - s * 0.68, s * 0.96, s * 0.4);
      ctx.strokeRect(cx - s * 0.48, cy - s * 0.68, s * 0.96, s * 0.4);
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(cx - s * 0.14, cy - s * 0.56, s * 0.28, s * 0.16);
      break;
    }

    case 'smokehouse': {
      // Timber shed + tall chimney
      ctx.fillStyle = '#4e3b2b';
      ctx.fillRect(cx - s * 0.58, cy - s * 0.08, s * 0.92, s * 0.72);
      ctx.strokeRect(cx - s * 0.58, cy - s * 0.08, s * 0.92, s * 0.72);
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.7, cy - s * 0.08);
      ctx.lineTo(cx - s * 0.12, cy - s * 0.52);
      ctx.lineTo(cx + s * 0.46, cy - s * 0.08);
      ctx.stroke();
      // Iron chimney stack
      ctx.fillStyle = '#7c482c';
      ctx.fillRect(cx + s * 0.26, cy - s * 0.76, s * 0.28, s * 0.92);
      ctx.strokeRect(cx + s * 0.26, cy - s * 0.76, s * 0.28, s * 0.92);
      break;
    }

    case 'shelter': {
      // Sturdy A-frame cabin + warm window
      ctx.fillStyle = '#52402c';
      ctx.beginPath();
      ctx.moveTo(cx, cy - s * 0.74);
      ctx.lineTo(cx - s * 0.72, cy + s * 0.62);
      ctx.lineTo(cx + s * 0.72, cy + s * 0.62);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(cx - s * 0.16, cy + s * 0.08, s * 0.32, s * 0.32);
      break;
    }

    case 'shrine': {
      // Stepped black-salt altar with twin horns
      ctx.fillStyle = '#2c2238';
      ctx.fillRect(cx - s * 0.65, cy + s * 0.26, s * 1.3, s * 0.36);
      ctx.strokeStyle = '#c084fc';
      ctx.strokeRect(cx - s * 0.65, cy + s * 0.26, s * 1.3, s * 0.36);
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.34, cy + s * 0.26);
      ctx.lineTo(cx - s * 0.44, cy - s * 0.62);
      ctx.lineTo(cx - s * 0.12, cy - s * 0.1);
      ctx.lineTo(cx + s * 0.12, cy - s * 0.1);
      ctx.lineTo(cx + s * 0.44, cy - s * 0.62);
      ctx.lineTo(cx + s * 0.34, cy + s * 0.26);
      ctx.stroke();
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(cx, cy - s * 0.32, 2.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'still': {
      // Copper condenser dome + coil pipe
      ctx.fillStyle = '#8b4f2b';
      ctx.beginPath();
      ctx.arc(cx - s * 0.2, cy + s * 0.12, s * 0.44, Math.PI, 0);
      ctx.lineTo(cx + s * 0.24, cy + s * 0.6);
      ctx.lineTo(cx - s * 0.64, cy + s * 0.6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#67e8f9';
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.2, cy - s * 0.32);
      ctx.lineTo(cx - s * 0.2, cy - s * 0.64);
      ctx.lineTo(cx + s * 0.46, cy - s * 0.64);
      ctx.lineTo(cx + s * 0.46, cy + s * 0.46);
      ctx.stroke();
      break;
    }

    case 'palisade': {
      // Sharpened log stockade fence
      ctx.strokeStyle = '#d8bc8e';
      for (let i = -2; i <= 2; i++) {
        const px = cx + i * s * 0.28;
        ctx.beginPath();
        ctx.moveTo(px, cy + s * 0.62);
        ctx.lineTo(px, cy - s * 0.56);
        ctx.stroke();
      }
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.68, cy - s * 0.12);
      ctx.lineTo(cx + s * 0.68, cy - s * 0.12);
      ctx.moveTo(cx - s * 0.68, cy + s * 0.32);
      ctx.lineTo(cx + s * 0.68, cy + s * 0.32);
      ctx.stroke();
      break;
    }
  }

  // Tiny corner tag below icon
  const tag = STRUCTURE_SHORT_LABEL[structure.type] ?? truncateLabel(structure.name, 2);
  ctx.font = '700 8.5px "PingFang SC", "Noto Sans SC", sans-serif';
  const tw = ctx.measureText(tag).width + 6;
  const ty = cy + s * 0.96;
  ctx.fillStyle = 'rgba(20, 18, 13, 0.94)';
  ctx.fillRect(cx - tw / 2, ty, tw, 11);
  ctx.strokeStyle = 'rgba(214, 161, 39, 0.5)';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(cx - tw / 2, ty, tw, 11);
  ctx.fillStyle = '#f4d98d';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(tag, cx, ty + 6);

  ctx.restore();
}

function renderStaticLayer(
  staticCanvas: HTMLCanvasElement,
  cssWidth: number,
  cssHeight: number,
  dpr: number,
  weather: WeatherType,
  world: GeneratedWorld | undefined,
  structures: CampStructure[],
) {
  staticCanvas.width = Math.round(cssWidth * dpr);
  staticCanvas.height = Math.round(cssHeight * dpr);
  const ctx = staticCanvas.getContext('2d');
  if (!ctx) return;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const grid = world?.grid ?? ISLAND_GRID;
  const gridW = world?.width ?? MAP_WIDTH;
  const gridH = world?.height ?? MAP_HEIGHT;
  const zones = getWorldZones(world);
  const palette = world?.palette ?? DEFAULT_PALETTE;
  const seed = world?.seed ?? 40;

  const padX = 22;
  const padY = 18;
  const cell = Math.min(
    (cssWidth - padX * 2) / gridW,
    (cssHeight - padY * 2) / gridH,
  );
  const mapW = cell * gridW;
  const mapH = cell * gridH;
  const originX = (cssWidth - mapW) / 2;
  const originY = (cssHeight - mapH) / 2;

  const toScreen = (gx: number, gy: number) => ({
    x: originX + gx * cell,
    y: originY + gy * cell,
  });

  // 1. Biome / Weather Ocean Backdrop
  const oceanGrad = ctx.createRadialGradient(
    cssWidth * 0.5,
    cssHeight * 0.48,
    cell * 1.4,
    cssWidth * 0.5,
    cssHeight * 0.5,
    Math.max(cssWidth, cssHeight) * 0.74,
  );
  if (weather === 'blood_moon') {
    oceanGrad.addColorStop(0, '#271418');
    oceanGrad.addColorStop(0.55, '#160f13');
    oceanGrad.addColorStop(1, '#0b080a');
  } else {
    oceanGrad.addColorStop(0, palette.oceanMid);
    oceanGrad.addColorStop(0.62, palette.oceanDeep);
    oceanGrad.addColorStop(1, '#090b0a');
  }
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, 0, cssWidth, cssHeight);

  // Faint weathered naval-chart grid
  ctx.strokeStyle = 'rgba(236, 225, 201, 0.05)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let gx = 0; gx <= gridW; gx++) {
    const px = Math.round(originX + gx * cell) + 0.5;
    ctx.moveTo(px, originY);
    ctx.lineTo(px, originY + mapH);
  }
  for (let gy = 0; gy <= gridH; gy++) {
    const py = Math.round(originY + gy * cell) + 0.5;
    ctx.moveTo(originX, py);
    ctx.lineTo(originX + mapW, py);
  }
  ctx.stroke();

  // Wasteland Cartographic Nameplate & Sector Stencils
  ctx.save();
  if (world) {
    const titleStr = `${world.worldName} · ${world.biomeName}`;
    ctx.font = '700 11px "Noto Serif SC", serif';
    const plateW = Math.min(cssWidth * 0.52, ctx.measureText(titleStr).width + 24);
    ctx.fillStyle = 'rgba(13, 14, 11, 0.74)';
    drawChamferRect(ctx, originX + 6, originY + 6, plateW, 24, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(236, 225, 201, 0.2)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = palette.accent;
    ctx.fillRect(originX + 10, originY + 11, 3, 14);
    ctx.fillStyle = '#ece1c9';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(titleStr, originX + 18, originY + 18.5);

    ctx.fillStyle = 'rgba(236, 225, 201, 0.34)';
    ctx.font = '600 10px "PingFang SC", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(
      `SEED #${world.seed} // ${world.climateTag}`,
      originX + mapW - 8,
      originY + 16,
    );
    ctx.textAlign = 'left';
    ctx.fillText(
      world.epithet || '黑盐纪 · 孤岛沙盘',
      originX + cell * 1.7,
      originY + mapH - 8,
    );
  } else {
    ctx.fillStyle = 'rgba(236, 225, 201, 0.22)';
    ctx.font = '600 10px "PingFang SC", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('SEC-N // 40°N', originX + 8, originY + 14);
    ctx.textAlign = 'right';
    ctx.fillText('SEC-E // 142°E', originX + mapW - 8, originY + 14);
    ctx.textAlign = 'left';
    ctx.fillText('SECTOR-40 孤岛沙盘', originX + 8, originY + mapH - 6);
  }
  ctx.restore();

  // Compass rose in bottom-left ocean corner
  drawCompassRose(
    ctx,
    originX + cell * 0.92,
    originY + mapH - cell * 0.92,
    Math.max(15, cell * 0.34),
    palette.accent,
  );

  // 2. Craggy Layered Procedural Coastline & 13-Tile Terrain (computed ONCE!)
  const seedSalt = (seed % 509) * 0.17;

  // Shallow water shelf
  for (let y = 0; y < gridH; y++) {
    for (let x = 0; x < gridW; x++) {
      const tile = grid[y]?.[x] ?? 'ocean';
      if (tile === 'ocean') continue;
      const p = toScreen(x + 0.5, y + 0.5);
      ctx.save();
      ctx.globalAlpha = tile === 'shallow' ? 0.32 : 0.42;
      ctx.fillStyle = palette.shallow;
      drawCraggyPoly(ctx, p.x, p.y, cell * 0.88, 8, x + seedSalt, y, 0.2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Beach / coastal cliff base
  for (let y = 0; y < gridH; y++) {
    for (let x = 0; x < gridW; x++) {
      const tile = grid[y]?.[x] ?? 'ocean';
      if (tile === 'ocean' || tile === 'shallow') continue;
      const p = toScreen(x + 0.5, y + 0.5);
      ctx.fillStyle = 'rgba(24, 21, 17, 0.65)';
      drawCraggyPoly(ctx, p.x, p.y + 2, cell * 0.75, 7, x + seedSalt + 3, y + 1, 0.24);
      ctx.fill();
      ctx.fillStyle = palette.beach;
      drawCraggyPoly(ctx, p.x, p.y, cell * 0.69, 7, x + seedSalt, y, 0.22);
      ctx.fill();
    }
  }

  // Interior biome terrain tiles
  for (let y = 0; y < gridH; y++) {
    for (let x = 0; x < gridW; x++) {
      const tile = grid[y]?.[x] ?? 'ocean';
      if (tile === 'ocean' || tile === 'shallow' || tile === 'beach') continue;
      const p = toScreen(x + 0.5, y + 0.5);
      drawTerrainTileDetail(ctx, tile, p.x, p.y, cell, x, y, seed, palette);
    }
  }

  // Topographic elevation contour segments
  ctx.save();
  ctx.strokeStyle = 'rgba(236, 225, 201, 0.11)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let y = 0; y < gridH; y++) {
    for (let x = 0; x < gridW; x++) {
      const e = tileElevation(grid[y]?.[x] ?? 'ocean');
      if (e < 2) continue;
      const x0 = originX + x * cell;
      const y0 = originY + y * cell;
      if (x + 1 < gridW && tileElevation(grid[y]?.[x + 1] ?? 'ocean') !== e) {
        ctx.moveTo(x0 + cell, y0 + 2);
        ctx.lineTo(x0 + cell, y0 + cell - 2);
      }
      if (y + 1 < gridH && tileElevation(grid[y + 1]?.[x] ?? 'ocean') !== e) {
        ctx.moveTo(x0 + 2, y0 + cell);
        ctx.lineTo(x0 + cell - 2, y0 + cell);
      }
    }
  }
  ctx.stroke();
  ctx.restore();

  // Footpaths radiating from dynamic campfire
  const campZone = getWorldZone(world, 'campfire');
  const campPos = toScreen(campZone.x + 0.5, campZone.y + 0.5);
  ctx.save();
  ctx.strokeStyle = 'rgba(214, 185, 134, 0.22)';
  ctx.lineWidth = Math.max(1.4, cell * 0.05);
  ctx.setLineDash([4, 5]);
  ctx.beginPath();
  for (const z of zones) {
    if (z.id === 'campfire') continue;
    const zp = toScreen(z.x + 0.5, z.y + 0.5);
    ctx.moveTo(campPos.x, campPos.y);
    ctx.lineTo(zp.x, zp.y);
  }
  ctx.stroke();
  ctx.restore();

  // Static landmarks & dynamic DF zone nameplates
  for (const z of zones) {
    const zp = toScreen(z.x + 0.5, z.y + 0.5);
    drawStaticLandmark(ctx, z, zp.x, zp.y, cell);

    ctx.save();
    ctx.font = '600 11.5px "PingFang SC", "Noto Sans SC", sans-serif';
    const label = truncateLabel(z.name, 9);
    const tw = ctx.measureText(label).width;
    const lx = Math.max(6, Math.min(cssWidth - tw - 20, zp.x - tw / 2 - 7));
    const ly = Math.min(cssHeight - 24, zp.y + cell * 0.36);
    ctx.fillStyle = 'rgba(13, 14, 11, 0.86)';
    drawChamferRect(ctx, lx, ly, tw + 14, 19, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(236, 225, 201, 0.2)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#ddd0b7';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, lx + (tw + 14) / 2, ly + 10);
    ctx.restore();
  }

  // Built Camp Structures baked into static layer!
  if (structures.length > 0) {
    const byZone = new Map<ZoneId, CampStructure[]>();
    for (const st of structures) {
      const arr = byZone.get(st.zone) ?? [];
      arr.push(st);
      byZone.set(st.zone, arr);
    }
    for (const [zId, list] of byZone.entries()) {
      const z = getWorldZone(world, zId);
      const zp = toScreen(z.x + 0.5, z.y + 0.5);
      list.forEach((st, idx) => {
        const off = getStructureAnchorOffset(idx, cell);
        drawCampStructureIcon(ctx, st, zp.x + off.dx, zp.y + off.dy, cell);
      });
    }
  }

  // Static weather backdrops
  if (weather === 'sunny') {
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

  if (weather === 'blood_moon') {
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
    ctx.fillStyle = '#180c0d';
    ctx.beginPath();
    ctx.arc(mx - 3, my - 1, 9.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Dark iron corner vignette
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
}

function drawJaggedLightningArc(
  ctx: CanvasRenderingContext2D,
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  t: number,
  reducedMotion: boolean,
) {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = -dy / dist;
  const ny = dx / dist;
  const segments = 7;
  const arch = Math.min(36, dist * 0.2 + 12);
  const jitterSeed = reducedMotion ? 1 : Math.floor(t * 7);

  const pts: Array<{ x: number; y: number }> = [p1];
  for (let i = 1; i < segments; i++) {
    const u = i / segments;
    const bend = Math.sin(u * Math.PI) * arch;
    const jag =
      (i % 2 === 0 ? 1 : -1) *
      (5 + hash2d(i * 3.1, jitterSeed, 19) * 6);
    pts.push({
      x: p1.x + dx * u + nx * (bend + jag),
      y: p1.y + dy * u + ny * (bend + jag),
    });
  }
  pts.push(p2);

  // Outer crimson warning glow
  ctx.save();
  ctx.strokeStyle = 'rgba(244, 42, 72, 0.34)';
  ctx.lineWidth = 4.6;
  ctx.lineJoin = 'miter';
  ctx.beginPath();
  pts.forEach((pt, idx) => {
    if (idx === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  });
  ctx.stroke();

  // Sharp scarlet core
  ctx.strokeStyle = '#ff3658';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Center alert spark
  const mid = pts[Math.floor(pts.length / 2)];
  ctx.fillStyle = '#ffe4e6';
  ctx.beginPath();
  ctx.arc(mid.x, mid.y, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export const IslandCanvas = memo(function IslandCanvas({
  villagers,
  events,
  weather,
  campfireLit,
  inscriptionsCount,
  selectedVillagerId,
  thinkingVillagerIds,
  godView,
  onSelectVillager,
  world,
  structures,
  artifacts,
  factions,
  showRomanceLinks,
}: IslandCanvasProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [selectedZoneId, setSelectedZoneId] = useState<ZoneId | null>(null);
  const [hoveredZoneTip, setHoveredZoneTip] = useState<{
    id: ZoneId;
    x: number;
    y: number;
  } | null>(null);
  const hoverRef = useRef<HoverInfo | null>(null);
  const rectRef = useRef<DOMRect | null>(null);
  const canvasCssSizeRef = useRef({ width: 680, height: 520 });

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
    world,
    structures: structures ?? [],
    artifacts: artifacts ?? [],
    factions: factions ?? [],
    showRomanceLinks: showRomanceLinks !== false,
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
    world,
    structures: structures ?? [],
    artifacts: artifacts ?? [],
    factions: factions ?? [],
    showRomanceLinks: showRomanceLinks !== false,
  };

  const animPosRef = useRef<Map<string, { x: number; y: number }>>(new Map());
  const hitVillagersRef = useRef<HitVillager[]>([]);
  const hitZonesRef = useRef<HitZone[]>([]);
  const rainRef = useRef<RainDrop[]>([]);
  const ashRef = useRef<AshMote[]>([]);

  if (rainRef.current.length === 0) {
    const drops: RainDrop[] = [];
    for (let i = 0; i < 64; i++) {
      drops.push({
        x: Math.random(),
        y: Math.random(),
        len: 10 + Math.random() * 14,
        speed: 0.48 + Math.random() * 0.52,
      });
    }
    rainRef.current = drops;
  }

  if (ashRef.current.length === 0) {
    const motes: AshMote[] = [];
    for (let i = 0; i < 24; i++) {
      motes.push({
        x: Math.random(),
        y: Math.random(),
        vx: 0.008 + Math.random() * 0.014,
        vy: -0.004 - Math.random() * 0.01,
        size: 1.4 + Math.random() * 1.4,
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

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;

    // Pre-baked tiny sprites so we allocate ZERO gradients per animation frame!
    const staticCanvas = document.createElement('canvas');
    const fogSprite = createFogSprite();
    const fireGlowSprite = createGlowSprite(128, [
      [0, 'rgba(217, 98, 43, 0.46)'],
      [0.45, 'rgba(214, 161, 39, 0.18)'],
      [1, 'rgba(217, 98, 43, 0)'],
    ]);
    const violetAuraSprite = createGlowSprite(128, [
      [0, 'rgba(167, 107, 247, 0.46)'],
      [1, 'rgba(167, 107, 247, 0)'],
    ]);
    const crimsonAuraSprite = createGlowSprite(128, [
      [0, 'rgba(207, 58, 44, 0.54)'],
      [1, 'rgba(207, 58, 44, 0)'],
    ]);
    const roseAuraSprite = createGlowSprite(128, [
      [0, 'rgba(251, 146, 162, 0.52)'],
      [0.5, 'rgba(245, 158, 86, 0.24)'],
      [1, 'rgba(251, 146, 162, 0)'],
    ]);
    const amberStarSprite = createGlowSprite(64, [
      [0, 'rgba(251, 191, 36, 0.62)'],
      [0.5, 'rgba(245, 158, 11, 0.22)'],
      [1, 'rgba(245, 158, 11, 0)'],
    ]);

    const textWidthCache = new Map<string, number>();
    const measureCached = (font: string, text: string): number => {
      const key = `${font}|${text}`;
      const cached = textWidthCache.get(key);
      if (cached !== undefined) return cached;
      ctx.font = font;
      const w = ctx.measureText(text).width;
      if (textWidthCache.size > 400) textWidthCache.clear();
      textWidthCache.set(key, w);
      return w;
    };

    let cssWidth = 680;
    let cssHeight = 520;
    let dpr = 1;
    let cachedStaticKey = '';
    let rafId = 0;
    let lastDrawMs = 0;
    let pausedByHidden = document.hidden;

    const updateRect = () => {
      rectRef.current = canvas.getBoundingClientRect();
    };

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      cssWidth = Math.round(rect.width);
      cssHeight = Math.round(rect.height);
      canvasCssSizeRef.current = { width: cssWidth, height: cssHeight };
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(cssWidth * dpr);
      canvas.height = Math.round(cssHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cachedStaticKey = '';
      updateRect();
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    window.addEventListener('scroll', updateRect, { passive: true });
    window.addEventListener('resize', updateRect, { passive: true });

    const draw = (nowMs: number) => {
      rafId = 0;
      if (pausedByHidden) return;

      if (lastDrawMs && nowMs - lastDrawMs < TARGET_FRAME_MS) {
        rafId = window.requestAnimationFrame(draw);
        return;
      }
      lastDrawMs = nowMs;

      const t = nowMs / 1000;
      const state = propsRef.current;

      const worldKey = state.world
        ? `${state.world.seed}:${state.world.biome}:${state.world.worldName}`
        : 'classic';
      const structKey =
        state.structures.length === 0
          ? ''
          : state.structures.map((st) => `${st.id}:${st.type}:${st.zone}`).join('|');

      // Rebuild static offscreen layer ONLY on resize, weather, world, or structures change!
      const staticKey = `${cssWidth}x${cssHeight}@${dpr}:${state.weather}:${worldKey}:${structKey}`;
      if (cachedStaticKey !== staticKey) {
        renderStaticLayer(
          staticCanvas,
          cssWidth,
          cssHeight,
          dpr,
          state.weather,
          state.world,
          state.structures,
        );
        cachedStaticKey = staticKey;
      }

      // 1. Single ultra-fast blit of static island terrain, structures, landmarks, grid, compass, & plates
      ctx.drawImage(staticCanvas, 0, 0, cssWidth, cssHeight);

      const gridW = state.world?.width ?? MAP_WIDTH;
      const gridH = state.world?.height ?? MAP_HEIGHT;
      const zones = getWorldZones(state.world);

      const padX = 22;
      const padY = 18;
      const cell = Math.min(
        (cssWidth - padX * 2) / gridW,
        (cssHeight - padY * 2) / gridH,
      );
      const mapW = cell * gridW;
      const mapH = cell * gridH;
      const originX = (cssWidth - mapW) / 2;
      const originY = (cssHeight - mapH) / 2;
      const s = cell * 0.4;

      const toScreen = (gx: number, gy: number) => ({
        x: originX + gx * cell,
        y: originY + gy * cell,
      });

      // 2. Lightweight ocean swells (single batched path)
      ctx.strokeStyle = 'rgba(136, 176, 168, 0.12)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const wy = originY + ((i + 0.5) / 6) * mapH;
        const shift = reducedMotion ? 0 : Math.sin(t * 0.8 + i * 1.3) * 14;
        ctx.moveTo(originX + 14 + shift, wy);
        ctx.quadraticCurveTo(originX + 44 + shift, wy - 5, originX + 76 + shift, wy);
        ctx.moveTo(originX + mapW - 84 - shift, wy + 7);
        ctx.quadraticCurveTo(
          originX + mapW - 52 - shift,
          wy + 2,
          originX + mapW - 18 - shift,
          wy + 7,
        );
      }
      ctx.stroke();

      // Precompute uncollected artifacts by zone for amber starlight
      const heldArtifactIds = new Set<string>();
      const discoveredById = new Map<string, IslandArtifact>();
      for (const art of state.artifacts) {
        discoveredById.set(art.id, art);
        if (art.holderId) heldArtifactIds.add(art.id);
      }
      for (const v of state.villagers) {
        if (v.alive && !v.exiled && v.artifactIds) {
          for (const aid of v.artifactIds) heldArtifactIds.add(aid);
        }
      }

      const zoneArtifactVisibility = new Map<ZoneId, 'bright' | 'faint'>();
      const candidateArtifacts: IslandArtifact[] = [
        ...(state.world?.hiddenArtifacts ?? []),
        ...state.artifacts.filter((a) => !a.holderId),
      ];
      for (const art of candidateArtifacts) {
        if (heldArtifactIds.has(art.id)) continue;
        const disc = discoveredById.get(art.id);
        const isKnown = state.godView || disc?.discoveredDay !== undefined || art.discoveredDay !== undefined;
        const prev = zoneArtifactVisibility.get(art.foundZone);
        if (isKnown) {
          zoneArtifactVisibility.set(art.foundZone, 'bright');
        } else if (!prev) {
          zoneArtifactVisibility.set(art.foundZone, 'faint');
        }
      }

      // 3. Dynamic Landmark Animations, Smokehouse Puffs, Artifact Starlight & Zone Hit Areas
      const zoneHits: HitZone[] = [];
      const curHover = hoverRef.current;

      for (const z of zones) {
        const zp = toScreen(z.x + 0.5, z.y + 0.5);
        zoneHits.push({ id: z.id, x: zp.x, y: zp.y, r: cell * 0.68 });

        const isZoneSelected = state.selectedZoneId === z.id;
        const isZoneHovered = curHover?.kind === 'zone' && curHover.id === z.id;
        if (isZoneSelected || isZoneHovered) {
          ctx.save();
          ctx.strokeStyle = isZoneSelected
            ? 'rgba(217, 98, 43, 0.9)'
            : 'rgba(236, 225, 201, 0.48)';
          ctx.lineWidth = isZoneSelected ? 2 : 1.25;
          ctx.setLineDash([5, 3]);
          ctx.beginPath();
          ctx.arc(zp.x, zp.y, cell * 0.66, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Hidden Artifact Amber Starlight
        const artVis = zoneArtifactVisibility.get(z.id);
        if (artVis) {
          const sx = zp.x + cell * 0.36;
          const sy = zp.y - cell * 0.34;
          const twinkle = reducedMotion ? 0.8 : 0.62 + Math.sin(t * 3.1 + z.x) * 0.38;
          ctx.save();
          if (artVis === 'bright') {
            ctx.globalAlpha = twinkle;
            const gr = 14;
            ctx.drawImage(amberStarSprite, sx - gr, sy - gr, gr * 2, gr * 2);
            ctx.fillStyle = '#fde68a';
            drawFourPointStar(ctx, sx, sy, 5.2, 1.9);
            ctx.fill();
            ctx.strokeStyle = '#92400e';
            ctx.lineWidth = 0.8;
            ctx.stroke();
          } else {
            ctx.globalAlpha = 0.28 * twinkle;
            ctx.fillStyle = '#fbbf24';
            drawFourPointStar(ctx, sx, sy, 3.2, 1.2);
            ctx.fill();
          }
          ctx.restore();
        }

        if (z.id === 'campfire') {
          if (state.campfireLit) {
            const flicker = reducedMotion ? 1 : 0.93 + Math.sin(t * 8.2) * 0.07;
            const gr = cell * 1.55 * flicker;
            ctx.drawImage(fireGlowSprite, zp.x - gr, zp.y - gr, gr * 2, gr * 2);

            const sway = reducedMotion ? 0 : Math.sin(t * 10.5) * s * 0.09;
            ctx.fillStyle = '#d9622b';
            ctx.beginPath();
            ctx.moveTo(zp.x - s * 0.32, zp.y - s * 0.06);
            ctx.quadraticCurveTo(zp.x + sway, zp.y - s * 1.12, zp.x + s * 0.32, zp.y - s * 0.06);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = '#d6a127';
            ctx.beginPath();
            ctx.moveTo(zp.x - s * 0.2, zp.y - s * 0.06);
            ctx.quadraticCurveTo(zp.x - sway * 0.7, zp.y - s * 0.82, zp.x + s * 0.2, zp.y - s * 0.06);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = '#f9e3a4';
            ctx.beginPath();
            ctx.moveTo(zp.x - s * 0.1, zp.y - s * 0.06);
            ctx.quadraticCurveTo(zp.x + sway * 0.4, zp.y - s * 0.48, zp.x + s * 0.1, zp.y - s * 0.06);
            ctx.closePath();
            ctx.fill();

            if (!reducedMotion) {
              for (let i = 0; i < 4; i++) {
                const p = (t * 0.9 + i * 0.25) % 1;
                const ex = zp.x + Math.sin(t * 3 + i * 2) * s * 0.35;
                const ey = zp.y - s * 0.3 - p * s * 1.15;
                ctx.fillStyle = `rgba(246, 178, 72, ${(1 - p).toFixed(2)})`;
                ctx.fillRect(ex - 1.2, ey - 1.2, 2.6, 2.6);
              }
            }
          } else {
            ctx.strokeStyle = 'rgba(160, 155, 145, 0.42)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(zp.x, zp.y - s * 0.15);
            ctx.quadraticCurveTo(zp.x + s * 0.18, zp.y - s * 0.55, zp.x - s * 0.05, zp.y - s * 0.85);
            ctx.stroke();
          }
        } else if (z.id === 'shore') {
          const foam = reducedMotion ? 0.5 : (t * 0.6) % 1;
          ctx.strokeStyle = `rgba(218, 224, 214, ${(0.5 * (1 - foam)).toFixed(2)})`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(zp.x + s * 0.52, zp.y + s * 0.2, s * (0.24 + foam * 0.44), -0.6, 1.3);
          ctx.stroke();
        } else if (z.id === 'spring') {
          const ring = reducedMotion ? 0.4 : (t * 0.45) % 1;
          ctx.strokeStyle = `rgba(182, 245, 234, ${(0.65 * (1 - ring)).toFixed(2)})`;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.ellipse(
            zp.x,
            zp.y,
            s * (0.16 + ring * 0.45),
            s * (0.1 + ring * 0.3),
            -0.1,
            0,
            Math.PI * 2,
          );
          ctx.stroke();
        } else if (z.id === 'obelisk') {
          const pulse = reducedMotion
            ? 0.75
            : 0.55 + Math.sin(t * 2.8) * 0.28 + (state.weather === 'blood_moon' ? 0.25 : 0);
          const auraR = cell * (0.95 + Math.min(state.inscriptionsCount, 8) * 0.06);
          ctx.save();
          ctx.globalAlpha = Math.min(1, pulse);
          ctx.drawImage(
            state.weather === 'blood_moon' ? crimsonAuraSprite : violetAuraSprite,
            zp.x - auraR,
            zp.y - auraR,
            auraR * 2,
            auraR * 2,
          );
          ctx.restore();

          ctx.strokeStyle = `rgba(216, 180, 254, ${(0.6 + 0.35 * Math.min(1, pulse)).toFixed(2)})`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(zp.x, zp.y - s * 0.72);
          ctx.lineTo(zp.x - s * 0.08, zp.y - s * 0.32);
          ctx.lineTo(zp.x + s * 0.1, zp.y + s * 0.02);
          ctx.lineTo(zp.x - s * 0.04, zp.y + s * 0.3);
          ctx.stroke();

          if (!reducedMotion) {
            for (let i = 0; i < 3; i++) {
              const p = (t * 0.45 + i * 0.33) % 1;
              const mx = zp.x + Math.cos(t * 2 + i * 2.1) * s * 0.45;
              const my = zp.y + s * 0.2 - p * s * 1.3;
              ctx.fillStyle = `rgba(196, 155, 255, ${(0.85 * (1 - p)).toFixed(2)})`;
              ctx.fillRect(mx - 1.3, my - 1.3, 2.8, 2.8);
            }
          }
        } else if (z.id === 'cliff') {
          const poleX = zp.x + s * 0.08;
          const poleTop = cySafe(zp.y - s * 0.98);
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
        }
      }
      hitZonesRef.current = zoneHits;

      // Subtle drifting smoke wisps for built smokehouses
      if (!reducedMotion && state.structures.length > 0) {
        const zoneCounts = new Map<ZoneId, number>();
        for (const st of state.structures) {
          const idx = zoneCounts.get(st.zone) ?? 0;
          zoneCounts.set(st.zone, idx + 1);
          if (st.type !== 'smokehouse') continue;
          const z = getWorldZone(state.world, st.zone);
          const zp = toScreen(z.x + 0.5, z.y + 0.5);
          const off = getStructureAnchorOffset(idx, cell);
          const sx = zp.x + off.dx + 4;
          const sy = zp.y + off.dy - 9;
          for (let i = 0; i < 2; i++) {
            const p = (t * 0.35 + i * 0.5) % 1;
            ctx.fillStyle = `rgba(210, 206, 196, ${(0.36 * (1 - p)).toFixed(2)})`;
            ctx.beginPath();
            ctx.arc(sx + p * 7, sy - p * 14, 1.8 + p * 1.8, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // 4. Compute Villager Positions around dynamic zone coordinates
      const byZone = new Map<ZoneId, VillagerState[]>();
      for (const v of state.villagers) {
        const list = byZone.get(v.zone) ?? [];
        list.push(v);
        byZone.set(v.zone, list);
      }

      const targetGridPos = new Map<string, { x: number; y: number }>();
      for (const [zId, group] of byZone.entries()) {
        const z = getWorldZone(state.world, zId);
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

      const campFallback = getWorldZone(state.world, 'campfire');
      const screenPos = new Map<string, { x: number; y: number }>();
      const villagerById = new Map<string, VillagerState>();
      for (const v of state.villagers) {
        villagerById.set(v.id, v);
        const target = targetGridPos.get(v.id) ?? {
          x: campFallback.x + 0.5,
          y: campFallback.y + 0.5,
        };
        const prev = animPosRef.current.get(v.id);
        let cur: { x: number; y: number };
        if (!prev || reducedMotion) {
          cur = { ...target };
        } else {
          const lerp = 0.22;
          cur = {
            x: prev.x + (target.x - prev.x) * lerp,
            y: prev.y + (target.y - prev.y) * lerp,
          };
          if (Math.abs(cur.x - target.x) < 0.004) cur.x = target.x;
          if (Math.abs(cur.y - target.y) < 0.004) cur.y = target.y;
        }
        animPosRef.current.set(v.id, cur);
        const sp = toScreen(cur.x, cur.y);
        const idleY =
          !reducedMotion && v.alive && !v.exiled
            ? Math.sin(t * 2.2 + v.slot * 1.4) * 1.3
            : 0;
        screenPos.set(v.id, { x: sp.x, y: sp.y + idleY });
      }

      // 5A. Spouse Gold Ring Arcs (warm gold fine curves when showRomanceLinks !== false)
      const spouseKeys = new Set<string>();
      if (state.showRomanceLinks) {
        const spousePairs: Array<{ a: string; b: string }> = [];
        for (const v of state.villagers) {
          if (!v.alive || v.exiled || !v.spouseId) continue;
          const sp = villagerById.get(v.spouseId);
          if (!sp || !sp.alive || sp.exiled) continue;
          const k = pairKey(v.id, sp.id);
          if (!spouseKeys.has(k)) {
            spouseKeys.add(k);
            spousePairs.push({ a: v.id, b: sp.id });
          }
        }

        if (spousePairs.length > 0) {
          ctx.save();
          for (const pair of spousePairs) {
            const p1 = screenPos.get(pair.a);
            const p2 = screenPos.get(pair.b);
            if (!p1 || !p2) continue;

            const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
            const mx = (p1.x + p2.x) / 2;
            const my = (p1.y + p2.y) / 2 - Math.min(44, dist * 0.22 + 14);

            ctx.strokeStyle = 'rgba(242, 198, 86, 0.78)';
            ctx.lineWidth = 1.9;
            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            ctx.quadraticCurveTo(mx, my, p2.x, p2.y);
            ctx.stroke();

            // Interlocked miniature gold rings at curve midpoint
            const midX = 0.25 * p1.x + 0.5 * mx + 0.25 * p2.x;
            const midY = 0.25 * p1.y + 0.5 * my + 0.25 * p2.y;
            ctx.fillStyle = 'rgba(13, 14, 11, 0.85)';
            ctx.beginPath();
            ctx.arc(midX, midY, 6.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#f5ca5c';
            ctx.lineWidth = 1.3;
            ctx.beginPath();
            ctx.arc(midX - 1.8, midY, 2.7, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(midX + 1.8, midY, 2.7, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // 5B. Romance / Affair Rose-Crimson Arcs + Drifting Crimson Ember Motes
      const romancePairMap = new Map<
        string,
        { a: string; b: string; activeToday: boolean }
      >();

      for (const ev of state.events) {
        if (ev.kind === 'romance' && ev.actorId && ev.targetId) {
          if (!state.godView && ev.visibility === 'secret') continue;
          const k = pairKey(ev.actorId, ev.targetId);
          romancePairMap.set(k, {
            a: ev.actorId,
            b: ev.targetId,
            activeToday: true,
          });
        }
      }

      if (state.showRomanceLinks) {
        const aliveList = state.villagers.filter((v) => v.alive && !v.exiled);
        for (let i = 0; i < aliveList.length; i++) {
          const a = aliveList[i];
          for (let j = i + 1; j < aliveList.length; j++) {
            const b = aliveList[j];
            const k = pairKey(a.id, b.id);
            if (romancePairMap.has(k)) continue;
            const isLover =
              Boolean(a.loverIds?.includes(b.id)) ||
              Boolean(b.loverIds?.includes(a.id));
            const highPassion =
              (a.romance?.[b.id] ?? 0) >= 30 || (b.romance?.[a.id] ?? 0) >= 30;
            if (isLover || highPassion) {
              romancePairMap.set(k, { a: a.id, b: b.id, activeToday: false });
            }
          }
        }
      }

      if (romancePairMap.size > 0) {
        ctx.save();
        for (const [k, pair] of romancePairMap.entries()) {
          const p1 = screenPos.get(pair.a);
          const p2 = screenPos.get(pair.b);
          if (!p1 || !p2) continue;

          const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
          const extraLift = spouseKeys.has(k) ? 14 : 0;
          const mx = (p1.x + p2.x) / 2;
          const my =
            (p1.y + p2.y) / 2 - Math.min(58, dist * 0.28 + 18 + extraLift);

          ctx.strokeStyle = pair.activeToday
            ? 'rgba(251, 96, 138, 0.88)'
            : 'rgba(232, 82, 122, 0.56)';
          ctx.lineWidth = pair.activeToday ? 2.1 : 1.5;
          ctx.setLineDash(pair.activeToday ? [] : [4, 3]);
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.quadraticCurveTo(mx, my, p2.x, p2.y);
          ctx.stroke();
          ctx.setLineDash([]);

          // Slowly drifting crimson ember motes along the Bezier arc
          if (!reducedMotion) {
            const count = pair.activeToday ? 2 : 1;
            for (let m = 0; m < count; m++) {
              const u = (t * 0.22 + m * 0.5 + (k.charCodeAt(0) % 7) * 0.13) % 1;
              const inv = 1 - u;
              const bx = inv * inv * p1.x + 2 * inv * u * mx + u * u * p2.x;
              const by = inv * inv * p1.y + 2 * inv * u * my + u * u * p2.y;
              ctx.fillStyle = 'rgba(255, 130, 162, 0.35)';
              ctx.beginPath();
              ctx.arc(bx, by, 4.6, 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = '#fda4af';
              ctx.beginPath();
              ctx.arc(bx, by, 2.2, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
        ctx.restore();
      }

      // 5C. Scandal / Caught-Cheating Crimson Jagged Alert Arcs
      const scandalSeen = new Set<string>();
      for (const ev of state.events) {
        if (ev.kind !== 'scandal' || !ev.actorId || !ev.targetId) continue;
        if (!state.godView && ev.visibility === 'secret') continue;
        const k = pairKey(ev.actorId, ev.targetId);
        if (scandalSeen.has(k)) continue;
        scandalSeen.add(k);
        const p1 = screenPos.get(ev.actorId);
        const p2 = screenPos.get(ev.targetId);
        if (p1 && p2) {
          drawJaggedLightningArc(ctx, p1, p2, t, reducedMotion);
        }
      }

      // 5D. God-View Secret Whisper Arcs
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

        if (whisperPairs.length > 0) {
          ctx.save();
          ctx.strokeStyle = 'rgba(167, 107, 247, 0.88)';
          ctx.lineWidth = 2.1;
          ctx.setLineDash([6, 4]);
          ctx.lineDashOffset = reducedMotion ? 0 : -t * 22;

          for (const pair of whisperPairs) {
            const p1 = screenPos.get(pair.from);
            const p2 = screenPos.get(pair.to);
            if (!p1 || !p2) continue;

            const mx = (p1.x + p2.x) / 2;
            const my =
              (p1.y + p2.y) / 2 -
              Math.min(52, Math.hypot(p2.x - p1.x, p2.y - p1.y) * 0.28 + 18);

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
              ctx.arc(bx, by, 3, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          ctx.restore();
        }
      }

      // Build quick lookup maps for artifact holders & factions
      const artifactHolderIds = new Set<string>();
      for (const art of state.artifacts) {
        if (art.holderId) artifactHolderIds.add(art.holderId);
      }
      const factionById = new Map<string, CampFaction>();
      for (const f of state.factions) {
        factionById.set(f.id, f);
      }

      // 6. Weathered Metallic Survivor Tokens + Status Auras & Badges
      const thinkingSet = new Set(state.thinkingVillagerIds);
      const tokenRadius = Math.max(14, Math.min(19, cell * 0.28));
      const glyphFont = `700 ${Math.round(tokenRadius * 0.84)}px "Noto Serif SC", serif`;
      const nameFont = '600 12px "PingFang SC", "Noto Sans SC", sans-serif';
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
        const isHovered = curHover?.kind === 'villager' && curHover.id === v.id;
        const hasSaltFever =
          alive && Boolean(v.conditions?.some((c) => c.type === 'salt_fever'));
        const showPregnantGlow =
          alive &&
          Boolean(v.pregnantBy) &&
          (!v.pregnantBy?.secret || state.godView);
        const hasLivingSpouse =
          alive &&
          Boolean(
            v.spouseId &&
              villagerById.get(v.spouseId)?.alive &&
              !villagerById.get(v.spouseId)?.exiled,
          );
        const holdsArtifact =
          alive &&
          ((v.artifactIds && v.artifactIds.length > 0) ||
            artifactHolderIds.has(v.id));
        const faction = v.factionId ? factionById.get(v.factionId) : undefined;

        vHits.push({ id: v.id, x: pos.x, y: pos.y, r: tokenRadius + 6 });

        ctx.save();
        if (!alive) ctx.globalAlpha = 0.5;

        // Warm amber-rose pregnancy halo
        if (showPregnantGlow) {
          const pregPulse = reducedMotion ? 0.85 : 0.72 + Math.sin(t * 2.4) * 0.24;
          const pr = tokenRadius + 15;
          ctx.save();
          ctx.globalAlpha = pregPulse;
          ctx.drawImage(roseAuraSprite, pos.x - pr, pos.y - pr, pr * 2, pr * 2);
          ctx.restore();

          ctx.strokeStyle = 'rgba(251, 166, 178, 0.72)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, tokenRadius + 6.5, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Low HP crimson pulse
        if (isLowHp) {
          const dangerPulse = reducedMotion ? 0.65 : 0.55 + Math.sin(t * 4.5) * 0.35;
          const dr = tokenRadius + 14;
          ctx.save();
          ctx.globalAlpha = dangerPulse;
          ctx.drawImage(crimsonAuraSprite, pos.x - dr, pos.y - dr, dr * 2, dr * 2);
          ctx.restore();
        }

        // Salt fever pulsing toxic-green dashed ring
        if (hasSaltFever) {
          const plagueAlpha = reducedMotion ? 0.85 : 0.58 + Math.sin(t * 5.2) * 0.35;
          ctx.save();
          ctx.strokeStyle = `rgba(132, 204, 22, ${plagueAlpha.toFixed(2)})`;
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 3]);
          ctx.lineDashOffset = reducedMotion ? 0 : -t * 14;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, tokenRadius + 8.5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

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

        if (isSelected || isHovered) {
          ctx.strokeStyle = isSelected ? '#d9622b' : 'rgba(236, 225, 201, 0.65)';
          ctx.lineWidth = isSelected ? 2.6 : 1.5;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, tokenRadius + 4.5, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Drop shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
        ctx.beginPath();
        ctx.arc(pos.x, pos.y + 2.5, tokenRadius + 1, 0, Math.PI * 2);
        ctx.fill();

        // Two-tone metallic medallion
        ctx.fillStyle = alive ? '#1d1f18' : '#181816';
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, tokenRadius, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(236, 225, 201, 0.2)';
        ctx.lineWidth = 3;
        ctx.stroke();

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

        ctx.fillStyle = alive ? '#ece1c9' : '#8a857a';
        ctx.font = glyphFont;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(v.glyph || v.name.slice(-1), pos.x, pos.y + 0.5);

        // Alive corner badges: Spouse Gold Ring (top-left), Artifact Gold Diamond (top-right), Faction Dot (bottom-left)
        if (hasLivingSpouse) {
          const rx = pos.x - tokenRadius * 0.74;
          const ry = pos.y - tokenRadius * 0.74;
          ctx.fillStyle = '#14130e';
          ctx.beginPath();
          ctx.arc(rx, ry, 5.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#f5ca5c';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(rx, ry, 3.2, 0, Math.PI * 2);
          ctx.stroke();
        }

        if (holdsArtifact) {
          const ax = pos.x + tokenRadius * 0.76;
          const ay = pos.y - tokenRadius * 0.76;
          ctx.fillStyle = '#fbbf24';
          ctx.beginPath();
          ctx.moveTo(ax, ay - 5.2);
          ctx.lineTo(ax + 4.4, ay);
          ctx.lineTo(ax, ay + 5.2);
          ctx.lineTo(ax - 4.4, ay);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#17120a';
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        if (alive && faction) {
          const fx = pos.x - tokenRadius * 0.76;
          const fy = pos.y + tokenRadius * 0.68;
          ctx.fillStyle = faction.color;
          ctx.beginPath();
          ctx.arc(fx, fy, 3.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#0d0e0b';
          ctx.lineWidth = 1;
          ctx.stroke();
        }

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

        const nw = measureCached(nameFont, v.name);
        const ny = pos.y + tokenRadius + 3;
        ctx.fillStyle = isSelected ? '#d9622b' : 'rgba(13, 14, 11, 0.88)';
        drawChamferRect(ctx, pos.x - nw / 2 - 6, ny, nw + 12, 18, 3);
        ctx.fill();
        ctx.strokeStyle = isSelected
          ? '#f6b38b'
          : 'rgba(236, 225, 201, 0.22)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.font = nameFont;
        ctx.fillStyle = isSelected ? '#0d0e0b' : '#ece1c9';
        ctx.fillText(v.name, pos.x, ny + 9.5);

        ctx.restore();
      }
      hitVillagersRef.current = vHits;

      // 7. Crisp Stencil Speech Balloons (max 2 per zone, max 4 total, cached widths)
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

      if (speechByActor.size > 0) {
        const speechEntries = [...speechByActor.entries()].sort((a, b) => {
          if (a[0] === state.selectedVillagerId) return -1;
          if (b[0] === state.selectedVillagerId) return 1;
          return 0;
        });

        const placedBoxes: Array<{ x: number; y: number; w: number; h: number }> =
          [];
        const placedByZone = new Map<ZoneId, number>();

        ctx.save();
        ctx.font = nameFont;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        for (const [actorId, rawText] of speechEntries) {
          if (placedBoxes.length >= 4) break;
          const pos = screenPos.get(actorId);
          const actor = villagerById.get(actorId);
          if (!pos || !actor) continue;

          const zoneCount = placedByZone.get(actor.zone) ?? 0;
          if (zoneCount >= 2) continue;

          const zDef = getWorldZone(state.world, actor.zone);
          const zCenter = toScreen(zDef.x + 0.5, zDef.y + 0.5);
          const dx = pos.x - zCenter.x;
          const dy = pos.y - zCenter.y;
          const len = Math.hypot(dx, dy) || 1;
          const nx = dx / len;
          const ny = dy / len;

          const text = truncateLabel(rawText, 14);
          const tw = measureCached(nameFont, text);
          const bw = tw + 16;
          const bh = 23;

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
          ctx.fillText(text, chosen.bx + bw / 2, chosen.by + bh / 2 + 0.5);
        }
        ctx.restore();
      }

      // 8. Ambient Ash / Ember Motes (fast fillRect specks)
      const isBloodMoon = state.weather === 'blood_moon';
      for (const m of ashRef.current) {
        const px = ((m.x + (reducedMotion ? 0 : t * m.vx)) % 1) * cssWidth;
        const py =
          ((((m.y + (reducedMotion ? 0 : t * m.vy)) % 1) + 1) % 1) * cssHeight;
        const alpha = isBloodMoon
          ? 0.42
          : 0.2 + 0.14 * Math.sin(t * 2 + m.phase);
        ctx.fillStyle = isBloodMoon
          ? `rgba(220, 74, 58, ${alpha.toFixed(2)})`
          : m.warm
            ? `rgba(217, 130, 62, ${alpha.toFixed(2)})`
            : `rgba(218, 208, 186, ${(alpha * 0.7).toFixed(2)})`;
        ctx.fillRect(px, py, m.size, m.size);
      }

      // 9. Dynamic Weather FX (pre-baked fog sprite & single-path batched rain)
      if (state.weather === 'cloudy' || state.weather === 'fog') {
        const count = state.weather === 'fog' ? 6 : 3;
        ctx.save();
        ctx.globalAlpha = state.weather === 'fog' ? 0.22 : 0.1;
        for (let i = 0; i < count; i++) {
          const drift = reducedMotion
            ? 0
            : (t * (11 + i * 3)) % (cssWidth + 260);
          const fx = ((i * 185 + drift) % (cssWidth + 260)) - 140;
          const fy = (i / count) * cssHeight + 10;
          ctx.drawImage(fogSprite, fx - 128, fy - 64, 256, 128);
        }
        ctx.restore();
      } else if (state.weather === 'rain' || state.weather === 'storm') {
        const isStorm = state.weather === 'storm';
        const activeDrops = isStorm ? rainRef.current.length : 42;
        const slant = isStorm ? 7 : 3.5;

        ctx.strokeStyle = isStorm
          ? 'rgba(196, 218, 216, 0.36)'
          : 'rgba(168, 198, 196, 0.26)';
        ctx.lineWidth = isStorm ? 1.35 : 1;
        ctx.beginPath();
        for (let i = 0; i < activeDrops; i++) {
          const d = rainRef.current[i];
          const progress = reducedMotion
            ? 0
            : t * d.speed * (isStorm ? 1.65 : 1);
          const rx = ((d.x + progress * 0.24) % 1) * cssWidth;
          const ry = ((d.y + progress) % 1) * cssHeight;
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx - slant, ry + d.len);
        }
        ctx.stroke();

        if (isStorm && !reducedMotion) {
          const phase = (t * 0.38) % 4.9;
          if (phase > 4.78) {
            ctx.fillStyle = 'rgba(236, 234, 224, 0.16)';
            ctx.fillRect(0, 0, cssWidth, cssHeight);
          }
        }
      }

      rafId = window.requestAnimationFrame(draw);
    };

    const onVisibilityChange = () => {
      pausedByHidden = document.hidden;
      if (!pausedByHidden && !rafId) {
        lastDrawMs = 0;
        rafId = window.requestAnimationFrame(draw);
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    if (!pausedByHidden) {
      rafId = window.requestAnimationFrame(draw);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('scroll', updateRect);
      window.removeEventListener('resize', updateRect);
      ro.disconnect();
    };
  }, []);

  const findHit = (clientX: number, clientY: number): HoverInfo | null => {
    const rect = rectRef.current ?? canvasRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    let bestV: { id: string; dist: number } | null = null;
    for (const v of hitVillagersRef.current) {
      const dist = Math.hypot(x - v.x, y - v.y);
      if (dist <= v.r && (!bestV || dist <= bestV.dist)) {
        bestV = { id: v.id, dist };
      }
    }
    if (bestV) return { kind: 'villager', id: bestV.id };

    let bestZ: { id: ZoneId; dist: number } | null = null;
    for (const z of hitZonesRef.current) {
      const dist = Math.hypot(x - z.x, y - z.y);
      if (dist <= z.r && (!bestZ || dist < bestZ.dist)) {
        bestZ = { id: z.id, dist };
      }
    }
    if (bestZ) return { kind: 'zone', id: bestZ.id };
    return null;
  };

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    rectRef.current = canvasRef.current?.getBoundingClientRect() ?? null;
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

  const handlePointerEnter = () => {
    rectRef.current = canvasRef.current?.getBoundingClientRect() ?? null;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const hit = findHit(e.clientX, e.clientY);
    const prev = hoverRef.current;
    if (
      (hit === null && prev === null) ||
      (hit && prev && hit.kind === prev.kind && hit.id === prev.id)
    ) {
      return;
    }
    hoverRef.current = hit;
    if (canvasRef.current) {
      canvasRef.current.style.cursor = hit ? 'pointer' : 'default';
    }
    if (hit && hit.kind === 'zone') {
      const zNode = hitZonesRef.current.find((z) => z.id === hit.id);
      setHoveredZoneTip(
        zNode ? { id: hit.id, x: zNode.x, y: zNode.y } : null,
      );
    } else {
      setHoveredZoneTip(null);
    }
  };

  const handlePointerLeave = () => {
    hoverRef.current = null;
    setHoveredZoneTip(null);
    if (canvasRef.current) {
      canvasRef.current.style.cursor = 'default';
    }
  };

  const allStructures = structures ?? [];
  const allArtifacts = artifacts ?? [];

  const selectedZone = selectedZoneId
    ? getWorldZone(world, selectedZoneId)
    : null;
  const selectedZoneStructures = selectedZoneId
    ? allStructures.filter((st) => st.zone === selectedZoneId)
    : [];
  const zoneOccupants = selectedZoneId
    ? villagers.filter((v) => v.zone === selectedZoneId)
    : [];

  const hoveredZone =
    hoveredZoneTip && hoveredZoneTip.id !== selectedZoneId
      ? getWorldZone(world, hoveredZoneTip.id)
      : null;
  const hoveredZoneStructures = hoveredZone
    ? allStructures.filter((st) => st.zone === hoveredZone.id)
    : [];

  const cssSize = canvasCssSizeRef.current;
  const tipOnRight = hoveredZoneTip
    ? hoveredZoneTip.x < cssSize.width * 0.58
    : true;
  const tipAbove = hoveredZoneTip
    ? hoveredZoneTip.y > cssSize.height * 0.44
    : true;

  return (
    <div className="canvas-stage" ref={wrapRef}>
      <canvas
        ref={canvasRef}
        className="island-canvas"
        onClick={handleClick}
        onPointerEnter={handlePointerEnter}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        aria-label="废土孤岛沙盘地图，点击样本可透视内心，点击地标可查看区域详情"
      />

      {/* Lightweight DF Landmark Hover Tooltip */}
      {hoveredZone && hoveredZoneTip && (
        <div
          role="tooltip"
          style={{
            position: 'absolute',
            left: tipOnRight
              ? `${Math.min(cssSize.width - 252, hoveredZoneTip.x + 24)}px`
              : `${Math.max(10, hoveredZoneTip.x - 252)}px`,
            top: tipAbove
              ? `${Math.max(10, hoveredZoneTip.y - 122)}px`
              : `${Math.min(cssSize.height - 126, hoveredZoneTip.y + 24)}px`,
            width: '242px',
            padding: '9px 11px',
            backgroundColor: 'rgba(14, 15, 11, 0.96)',
            border: `1px solid ${hoveredZone.accent}`,
            borderRadius: '4px',
            boxShadow: '0 10px 26px rgba(0, 0, 0, 0.58)',
            pointerEvents: 'none',
            zIndex: 6,
            display: 'flex',
            flexDirection: 'column',
            gap: '4px',
          }}
        >
          <strong
            style={{
              color: hoveredZone.accent,
              fontFamily: 'var(--font-serif)',
              fontSize: '0.88rem',
            }}
          >
            [{hoveredZone.symbol}] {hoveredZone.name}
          </strong>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '8px',
              fontSize: '0.74rem',
              color: '#ddd0b7',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <span>隐秘 {hoveredZone.privacy}%</span>
            <span>危险 {hoveredZone.hazardLevel}%</span>
            <span>丰度 ×{hoveredZone.richness.toFixed(1)}</span>
          </div>
          {hoveredZoneStructures.length > 0 && (
            <div
              style={{
                fontSize: '0.74rem',
                color: '#f4d98d',
              }}
            >
              已建：{hoveredZoneStructures.map((st) => st.name).join('、')}
            </div>
          )}
          {hoveredZone.historyLine && (
            <p
              style={{
                margin: 0,
                fontSize: '0.75rem',
                lineHeight: 1.4,
                color: '#b7ab93',
              }}
            >
              {hoveredZone.historyLine}
            </p>
          )}
        </div>
      )}

      {selectedZone && (
        <aside
          className="zone-popover wasteland-frame"
          aria-label={`地点详情：${selectedZone.name}`}
        >
          <div className="zone-popover-head">
            <strong style={{ color: selectedZone.accent }}>
              [{selectedZone.symbol}] {selectedZone.name}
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
          <div
            style={{
              display: 'flex',
              gap: '10px',
              fontSize: '0.76rem',
              color: '#ddd0b7',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <span>隐秘 {selectedZone.privacy}%</span>
            <span>危险 {selectedZone.hazardLevel}%</span>
            <span>丰度 ×{selectedZone.richness.toFixed(1)}</span>
          </div>
          <p className="zone-popover-desc">{selectedZone.shortDesc}</p>
          {selectedZone.historyLine && (
            <p
              style={{
                margin: 0,
                fontSize: '0.76rem',
                color: '#b7ab93',
                fontStyle: 'italic',
              }}
            >
              前史：{selectedZone.historyLine}
            </p>
          )}
          <p className="zone-popover-hint">{selectedZone.resourceHint}</p>
          {selectedZoneStructures.length > 0 && (
            <div
              style={{
                fontSize: '0.78rem',
                color: '#f4d98d',
              }}
            >
              已建建筑：
              {selectedZoneStructures
                .map((st) => `${st.name}（第${st.builtDay}天）`)
                .join(' · ')}
            </div>
          )}
          {godView &&
            (() => {
              const heldIds = new Set(
                allArtifacts.filter((a) => a.holderId).map((a) => a.id),
              );
              const hiddenHere = [
                ...(world?.hiddenArtifacts ?? []),
                ...allArtifacts.filter((a) => !a.holderId),
              ].filter(
                (a, idx, arr) =>
                  a.foundZone === selectedZone.id &&
                  !heldIds.has(a.id) &&
                  arr.findIndex((x) => x.id === a.id) === idx,
              );
              if (hiddenHere.length === 0) return null;
              return (
                <div style={{ fontSize: '0.76rem', color: '#fbbf24' }}>
                  ✦ 埋藏遗物：{hiddenHere.map((a) => a.name).join('、')}
                </div>
              );
            })()}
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
});

function cySafe(y: number): number {
  return Math.max(8, y);
}
