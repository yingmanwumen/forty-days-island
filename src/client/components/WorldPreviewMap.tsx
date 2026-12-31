import { memo, useEffect, useRef, useState, type JSX } from 'react';
import type {
  GeneratedWorld,
  TerrainTile,
  WorldPalette,
  WorldZone,
  ZoneId,
} from '../../shared/types.js';

export interface WorldPreviewMapProps {
  world: GeneratedWorld;
  selectedZoneId?: ZoneId | null;
  onSelectZone?: (zoneId: ZoneId) => void;
}

interface HitZoneNode {
  zone: WorldZone;
  x: number;
  y: number;
  r: number;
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
  jitter = 0.2,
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

function drawTileFeature(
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
  const s = cell * 0.45;
  const seedSalt = (seed % 997) * 0.13;

  switch (tile) {
    case 'grass': {
      ctx.fillStyle = palette.landLow;
      drawCraggyPoly(ctx, cx, cy, cell * 0.62, 7, x + seedSalt, y + 5, 0.18);
      ctx.fill();
      ctx.strokeStyle = 'rgba(236, 225, 201, 0.12)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      const gx = cx + (hash2d(x, y, 31) - 0.5) * s * 0.8;
      const gy = cy + (hash2d(x, y, 37) - 0.5) * s * 0.6;
      ctx.moveTo(gx - 2, gy + 2);
      ctx.lineTo(gx - 3, gy - 2);
      ctx.moveTo(gx, gy + 2);
      ctx.lineTo(gx + 1.5, gy - 2.5);
      ctx.stroke();
      break;
    }

    case 'clearing': {
      ctx.fillStyle = palette.landHigh;
      drawCraggyPoly(ctx, cx, cy, cell * 0.62, 7, x + seedSalt, y + 11, 0.16);
      ctx.fill();
      ctx.fillStyle = 'rgba(236, 225, 201, 0.12)';
      ctx.fillRect(cx - s * 0.25, cy - s * 0.1, 1.5, 1.5);
      ctx.fillRect(cx + s * 0.2, cy + s * 0.18, 1.5, 1.5);
      break;
    }

    case 'forest': {
      ctx.fillStyle = palette.forest;
      drawCraggyPoly(ctx, cx, cy, cell * 0.64, 7, x + seedSalt, y + 13, 0.2);
      ctx.fill();

      const offsets = [
        { dx: -s * 0.34, dy: s * 0.14, r: s * 0.38 },
        { dx: s * 0.32, dy: s * 0.1, r: s * 0.34 },
        { dx: 0, dy: -s * 0.18, r: s * 0.44 },
      ];
      for (const o of offsets) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
        ctx.beginPath();
        ctx.moveTo(cx + o.dx, cy + o.dy - o.r);
        ctx.lineTo(cx + o.dx - o.r * 0.65, cy + o.dy + o.r * 0.52);
        ctx.lineTo(cx + o.dx + o.r * 0.65, cy + o.dy + o.r * 0.52);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = 'rgba(130, 178, 108, 0.22)';
        ctx.beginPath();
        ctx.moveTo(cx + o.dx, cy + o.dy - o.r);
        ctx.lineTo(cx + o.dx - o.r * 0.44, cy + o.dy + o.r * 0.12);
        ctx.lineTo(cx + o.dx + o.r * 0.44, cy + o.dy + o.r * 0.12);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }

    case 'rock': {
      ctx.fillStyle = palette.rock;
      drawCraggyPoly(ctx, cx, cy, cell * 0.64, 6, x + seedSalt, y + 19, 0.24);
      ctx.fill();
      ctx.strokeStyle = 'rgba(236, 225, 201, 0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.42, cy + s * 0.22);
      ctx.lineTo(cx - s * 0.05, cy - s * 0.36);
      ctx.lineTo(cx + s * 0.42, cy + s * 0.16);
      ctx.stroke();
      break;
    }

    case 'spring': {
      ctx.fillStyle = '#25393a';
      drawCraggyPoly(ctx, cx, cy, cell * 0.62, 8, x + seedSalt, y + 23, 0.16);
      ctx.fill();
      ctx.fillStyle = '#3ca8a2';
      ctx.beginPath();
      ctx.ellipse(cx, cy, s * 0.65, s * 0.46, -0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(184, 246, 238, 0.62)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(cx - s * 0.08, cy - s * 0.04, s * 0.34, s * 0.22, -0.15, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case 'marsh': {
      ctx.fillStyle = '#233120';
      drawCraggyPoly(ctx, cx, cy, cell * 0.64, 8, x + seedSalt, y + 29, 0.22);
      ctx.fill();
      ctx.fillStyle = 'rgba(116, 178, 52, 0.32)';
      ctx.beginPath();
      ctx.ellipse(cx - s * 0.12, cy + s * 0.08, s * 0.52, s * 0.32, 0.2, 0, Math.PI * 2);
      ctx.fill();
      const bubbles = [
        { dx: -s * 0.26, dy: -s * 0.1, r: Math.max(1.5, cell * 0.075) },
        { dx: s * 0.22, dy: s * 0.16, r: Math.max(1.2, cell * 0.06) },
        { dx: s * 0.08, dy: -s * 0.24, r: Math.max(1.1, cell * 0.05) },
      ];
      for (const b of bubbles) {
        ctx.fillStyle = 'rgba(163, 230, 53, 0.72)';
        ctx.beginPath();
        ctx.arc(cx + b.dx, cy + b.dy, b.r, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'basalt': {
      ctx.fillStyle = '#21262d';
      drawCraggyPoly(ctx, cx, cy, cell * 0.64, 6, x + seedSalt, y + 31, 0.18);
      ctx.fill();
      const hexes = [
        { dx: -s * 0.28, dy: -s * 0.12, r: s * 0.36 },
        { dx: s * 0.26, dy: -s * 0.18, r: s * 0.32 },
        { dx: 0, dy: s * 0.26, r: s * 0.36 },
      ];
      for (const h of hexes) {
        drawHexagon(ctx, cx + h.dx, cy + h.dy, h.r);
        ctx.fillStyle = '#2f3742';
        ctx.fill();
        ctx.strokeStyle = 'rgba(176, 206, 228, 0.38)';
        ctx.lineWidth = 0.9;
        ctx.stroke();
      }
      break;
    }

    case 'ruins': {
      ctx.fillStyle = '#3f3d38';
      drawCraggyPoly(ctx, cx, cy, cell * 0.63, 7, x + seedSalt, y + 37, 0.16);
      ctx.fill();
      ctx.strokeStyle = '#8b8374';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.48, cy - s * 0.24);
      ctx.lineTo(cx + s * 0.14, cy - s * 0.24);
      ctx.lineTo(cx + s * 0.14, cy + s * 0.26);
      ctx.moveTo(cx - s * 0.24, cy + s * 0.38);
      ctx.lineTo(cx + s * 0.42, cy + s * 0.38);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(196, 98, 48, 0.72)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx + s * 0.14, cy - s * 0.24);
      ctx.lineTo(cx + s * 0.44, cy - s * 0.4);
      ctx.stroke();
      break;
    }

    case 'saltflat': {
      ctx.fillStyle = '#b9b09a';
      drawCraggyPoly(ctx, cx, cy, cell * 0.64, 7, x + seedSalt, y + 41, 0.18);
      ctx.fill();
      ctx.strokeStyle = 'rgba(66, 59, 48, 0.45)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.48, cy - s * 0.08);
      ctx.lineTo(cx - s * 0.04, cy + s * 0.06);
      ctx.lineTo(cx + s * 0.44, cy - s * 0.2);
      ctx.moveTo(cx - s * 0.04, cy + s * 0.06);
      ctx.lineTo(cx + s * 0.1, cy + s * 0.48);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 252, 240, 0.75)';
      ctx.fillRect(cx - s * 0.22, cy - s * 0.28, 1.8, 1.8);
      ctx.fillRect(cx + s * 0.24, cy + s * 0.14, 1.8, 1.8);
      break;
    }

    case 'ash': {
      ctx.fillStyle = '#241e1d';
      drawCraggyPoly(ctx, cx, cy, cell * 0.64, 7, x + seedSalt, y + 43, 0.2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(226, 98, 42, 0.56)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.4, cy + s * 0.24);
      ctx.lineTo(cx - s * 0.04, cy - s * 0.04);
      ctx.lineTo(cx + s * 0.36, cy - s * 0.22);
      ctx.stroke();
      ctx.fillStyle = 'rgba(216, 206, 192, 0.24)';
      ctx.fillRect(cx + s * 0.12, cy + s * 0.2, 2, 1.4);
      break;
    }

    default:
      break;
  }
}

function drawMiniCompass(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  accent: string,
) {
  ctx.save();
  ctx.strokeStyle = 'rgba(236, 225, 201, 0.32)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.setLineDash([2, 2]);
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.64, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 1.12);
  ctx.lineTo(cx + r * 0.2, cy);
  ctx.lineTo(cx - r * 0.2, cy);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(236, 225, 201, 0.34)';
  ctx.beginPath();
  ctx.moveTo(cx, cy + r * 1.02);
  ctx.lineTo(cx + r * 0.17, cy);
  ctx.lineTo(cx - r * 0.17, cy);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(cx - r * 1.02, cy);
  ctx.lineTo(cx, cy - r * 0.17);
  ctx.lineTo(cx, cy + r * 0.17);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(cx + r * 1.02, cy);
  ctx.lineTo(cx, cy - r * 0.17);
  ctx.lineTo(cx, cy + r * 0.17);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(236, 225, 201, 0.72)';
  ctx.font = '700 9px "Noto Serif SC", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText('北', cx, cy - r * 1.18);
  ctx.restore();
}

function renderWorldPreview(
  canvas: HTMLCanvasElement,
  world: GeneratedWorld,
  selectedZoneId: ZoneId | null,
  cssWidth: number,
  cssHeight: number,
  dpr: number,
): HitZoneNode[] {
  canvas.width = Math.round(cssWidth * dpr);
  canvas.height = Math.round(cssHeight * dpr);
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return [];

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const grid = world.grid;
  const gridH = Math.max(1, world.height || grid.length);
  const gridW = Math.max(1, world.width || (grid[0]?.length ?? 13));
  const palette = world.palette;

  const rulerLeft = 20;
  const rulerTop = 18;
  const padRight = 8;
  const padBottom = 8;

  const availW = Math.max(60, cssWidth - rulerLeft - padRight);
  const availH = Math.max(60, cssHeight - rulerTop - padBottom);
  const cell = Math.min(availW / gridW, availH / gridH);
  const mapW = cell * gridW;
  const mapH = cell * gridH;
  const originX = rulerLeft + (availW - mapW) / 2;
  const originY = rulerTop + (availH - mapH) / 2;

  const toScreen = (gx: number, gy: number) => ({
    x: originX + gx * cell,
    y: originY + gy * cell,
  });

  // 1. Ocean backdrop using biome palette
  const oceanGrad = ctx.createRadialGradient(
    originX + mapW * 0.5,
    originY + mapH * 0.48,
    cell * 1.2,
    originX + mapW * 0.5,
    originY + mapH * 0.5,
    Math.max(cssWidth, cssHeight) * 0.72,
  );
  oceanGrad.addColorStop(0, palette.oceanMid);
  oceanGrad.addColorStop(1, palette.oceanDeep);
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, 0, cssWidth, cssHeight);

  // 2. DF Cartographic Ruler Bars & Grid Lines
  ctx.fillStyle = 'rgba(10, 11, 9, 0.78)';
  ctx.fillRect(0, 0, cssWidth, rulerTop);
  ctx.fillRect(0, 0, rulerLeft, cssHeight);

  ctx.strokeStyle = 'rgba(236, 225, 201, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(rulerLeft + 0.5, 0);
  ctx.lineTo(rulerLeft + 0.5, cssHeight);
  ctx.moveTo(0, rulerTop + 0.5);
  ctx.lineTo(cssWidth, rulerTop + 0.5);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(236, 225, 201, 0.055)';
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

  // Coordinate ruler numerals (01..13 / A..J)
  ctx.fillStyle = 'rgba(236, 225, 201, 0.48)';
  ctx.font = '600 9px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let gx = 0; gx < gridW; gx++) {
    const px = originX + (gx + 0.5) * cell;
    ctx.fillText(String(gx + 1).padStart(2, '0'), px, rulerTop / 2 + 0.5);
  }
  for (let gy = 0; gy < gridH; gy++) {
    const py = originY + (gy + 0.5) * cell;
    const rowChar = String.fromCharCode(65 + (gy % 26));
    ctx.fillText(rowChar, rulerLeft / 2, py);
  }

  // 3. Subtle Ocean Wave Texture
  ctx.strokeStyle = 'rgba(236, 225, 201, 0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let y = 0; y < gridH; y++) {
    for (let x = 0; x < gridW; x++) {
      if (grid[y]?.[x] !== 'ocean') continue;
      if (hash2d(x, y, world.seed % 97) > 0.34) continue;
      const p = toScreen(x + 0.5, y + 0.5);
      const w = cell * 0.28;
      ctx.moveTo(p.x - w, p.y);
      ctx.quadraticCurveTo(p.x, p.y - 2.6, p.x + w, p.y);
    }
  }
  ctx.stroke();

  // 4. Layered Craggy Terrain (13 tile types)
  const seedSalt = (world.seed % 509) * 0.17;

  // Shallow water shelf halo
  for (let y = 0; y < gridH; y++) {
    for (let x = 0; x < gridW; x++) {
      const tile = grid[y]?.[x] ?? 'ocean';
      if (tile === 'ocean') continue;
      const p = toScreen(x + 0.5, y + 0.5);
      ctx.save();
      ctx.globalAlpha = tile === 'shallow' ? 0.38 : 0.48;
      ctx.fillStyle = palette.shallow;
      drawCraggyPoly(ctx, p.x, p.y, cell * 0.86, 8, x + seedSalt, y, 0.18);
      ctx.fill();
      ctx.restore();
    }
  }

  // Land base & beach apron
  for (let y = 0; y < gridH; y++) {
    for (let x = 0; x < gridW; x++) {
      const tile = grid[y]?.[x] ?? 'ocean';
      if (tile === 'ocean' || tile === 'shallow') continue;
      const p = toScreen(x + 0.5, y + 0.5);
      ctx.fillStyle = 'rgba(18, 16, 13, 0.62)';
      drawCraggyPoly(ctx, p.x, p.y + 1.8, cell * 0.74, 7, x + seedSalt + 3, y + 1, 0.2);
      ctx.fill();
      ctx.fillStyle = palette.beach;
      drawCraggyPoly(ctx, p.x, p.y, cell * 0.68, 7, x + seedSalt, y, 0.19);
      ctx.fill();
    }
  }

  // Interior biome features
  for (let y = 0; y < gridH; y++) {
    for (let x = 0; x < gridW; x++) {
      const tile = grid[y]?.[x] ?? 'ocean';
      if (tile === 'ocean' || tile === 'shallow' || tile === 'beach') continue;
      const p = toScreen(x + 0.5, y + 0.5);
      drawTileFeature(ctx, tile, p.x, p.y, cell, x, y, world.seed, palette);
    }
  }

  // 5. Topographic Elevation Contour Lines
  ctx.save();
  ctx.strokeStyle = 'rgba(236, 225, 201, 0.17)';
  ctx.lineWidth = 0.9;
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

  // 6. Survey Footpaths radiating from campfire
  const campZone = world.zones.find((z) => z.id === 'campfire') ?? world.zones[0];
  if (campZone) {
    const cp = toScreen(campZone.x + 0.5, campZone.y + 0.5);
    ctx.save();
    ctx.strokeStyle = 'rgba(236, 212, 162, 0.25)';
    ctx.lineWidth = 1.25;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    for (const z of world.zones) {
      if (z.id === campZone.id) continue;
      const zp = toScreen(z.x + 0.5, z.y + 0.5);
      ctx.moveTo(cp.x, cp.y);
      ctx.lineTo(zp.x, zp.y);
    }
    ctx.stroke();
    ctx.restore();
  }

  // 7. Compass Rose & Biome Cartographic Stamp
  drawMiniCompass(
    ctx,
    originX + Math.max(20, cell * 0.85),
    originY + mapH - Math.max(20, cell * 0.85),
    Math.max(12, Math.min(18, cell * 0.42)),
    palette.accent,
  );

  // Biome Stamp Seal (top-right inside map frame)
  ctx.save();
  const stampText = world.biomeName;
  const subText = `SEED #${world.seed}`;
  ctx.font = '700 10px "Noto Serif SC", serif';
  const sw = Math.max(ctx.measureText(stampText).width, 64) + 16;
  const sh = 30;
  const sx = cssWidth - padRight - sw - 4;
  const sy = rulerTop + 6;
  ctx.translate(sx + sw / 2, sy + sh / 2);
  ctx.rotate(-0.04);
  ctx.fillStyle = 'rgba(13, 14, 11, 0.82)';
  drawChamferRect(ctx, -sw / 2, -sh / 2, sw, sh, 3);
  ctx.fill();
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(236, 225, 201, 0.24)';
  ctx.lineWidth = 0.7;
  ctx.strokeRect(-sw / 2 + 2.5, -sh / 2 + 2.5, sw - 5, sh - 5);
  ctx.fillStyle = '#ece1c9';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(stampText, 0, -4);
  ctx.fillStyle = 'rgba(236, 225, 201, 0.62)';
  ctx.font = '600 8px monospace';
  ctx.fillText(subText, 0, 8);
  ctx.restore();

  // 8. Landmark Nodes + Hidden Artifact Stars
  const artifactZones = new Set(
    (world.hiddenArtifacts ?? []).map((a) => a.foundZone),
  );
  const hits: HitZoneNode[] = [];
  const nodeR = Math.max(10.5, Math.min(14, cell * 0.36));

  for (const z of world.zones) {
    const zp = toScreen(z.x + 0.5, z.y + 0.5);
    const isSelected = selectedZoneId === z.id;
    hits.push({ zone: z, x: zp.x, y: zp.y, r: nodeR + 8 });

    ctx.save();
    // Selected highlight halo
    if (isSelected) {
      ctx.strokeStyle = z.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(zp.x, zp.y, nodeR + 5.5, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(236, 225, 201, 0.55)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 2]);
      ctx.beginPath();
      ctx.arc(zp.x, zp.y, nodeR + 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
    ctx.beginPath();
    ctx.arc(zp.x, zp.y + 2, nodeR + 0.5, 0, Math.PI * 2);
    ctx.fill();

    // Medallion disc
    ctx.fillStyle = isSelected ? '#231f18' : '#131510';
    ctx.beginPath();
    ctx.arc(zp.x, zp.y, nodeR, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = z.accent;
    ctx.lineWidth = isSelected ? 2.2 : 1.6;
    ctx.stroke();

    // Symbol glyph
    ctx.fillStyle = isSelected ? '#fff3d6' : '#ece1c9';
    ctx.font = `700 ${Math.round(nodeR * 0.92)}px "Noto Serif SC", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(z.symbol, zp.x, zp.y + 0.5);

    // Subtle golden relic star on corner if zone holds a hidden artifact
    if (artifactZones.has(z.id)) {
      const starX = zp.x + nodeR * 0.86;
      const starY = zp.y - nodeR * 0.86;
      ctx.fillStyle = 'rgba(245, 188, 66, 0.28)';
      ctx.beginPath();
      ctx.arc(starX, starY, 6.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fbbf24';
      drawFourPointStar(ctx, starX, starY, 4.8, 1.8);
      ctx.fill();
      ctx.strokeStyle = '#18140d';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }

    // Compact DF Landmark Nameplate
    const shortName = truncateLabel(z.name, 7);
    ctx.font = '600 10px "PingFang SC", "Noto Sans SC", sans-serif';
    const tw = ctx.measureText(shortName).width;
    const pw = tw + 10;
    const ph = 15;
    const px = Math.max(
      rulerLeft + 4,
      Math.min(cssWidth - padRight - pw - 2, zp.x - pw / 2),
    );
    const py = Math.min(cssHeight - padBottom - ph - 2, zp.y + nodeR + 3);

    ctx.fillStyle = isSelected
      ? 'rgba(34, 27, 19, 0.95)'
      : 'rgba(13, 14, 11, 0.86)';
    drawChamferRect(ctx, px, py, pw, ph, 2.5);
    ctx.fill();
    ctx.strokeStyle = isSelected
      ? z.accent
      : 'rgba(236, 225, 201, 0.22)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = isSelected ? '#fff2d2' : '#ddd0b7';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(shortName, px + pw / 2, py + ph / 2 + 0.5);

    ctx.restore();
  }

  // Subtle corner vignette
  const vig = ctx.createRadialGradient(
    cssWidth * 0.5,
    cssHeight * 0.5,
    Math.min(cssWidth, cssHeight) * 0.35,
    cssWidth * 0.5,
    cssHeight * 0.5,
    Math.max(cssWidth, cssHeight) * 0.76,
  );
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(6, 7, 5, 0.36)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, cssWidth, cssHeight);

  return hits;
}

export const WorldPreviewMap = memo(function WorldPreviewMap({
  world,
  selectedZoneId = null,
  onSelectZone,
}: WorldPreviewMapProps): JSX.Element {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hitZonesRef = useRef<HitZoneNode[]>([]);
  const lastRenderKeyRef = useRef<string>('');

  const [size, setSize] = useState({ width: 0, height: 0 });
  const [hoveredHit, setHoveredHit] = useState<HitZoneNode | null>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;

    const update = () => {
      const rect = wrap.getBoundingClientRect();
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      if (w < 20 || h < 20) return;
      setSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    };

    update();
    const ro = new ResizeObserver(update);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || size.width < 20 || size.height < 20) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const renderKey = `${world.seed}:${world.biome}:${world.worldName}:${selectedZoneId ?? ''}:${size.width}x${size.height}@${dpr}`;
    if (lastRenderKeyRef.current === renderKey) return;

    hitZonesRef.current = renderWorldPreview(
      canvas,
      world,
      selectedZoneId ?? null,
      size.width,
      size.height,
      dpr,
    );
    lastRenderKeyRef.current = renderKey;
  }, [world, selectedZoneId, size.width, size.height]);

  // Clear hover if world seed changes
  useEffect(() => {
    setHoveredHit(null);
  }, [world.seed, world.biome]);

  const findHit = (clientX: number, clientY: number): HitZoneNode | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    let best: { node: HitZoneNode; dist: number } | null = null;
    for (const node of hitZonesRef.current) {
      const d = Math.hypot(x - node.x, y - node.y);
      if (d <= node.r && (!best || d < best.dist)) {
        best = { node, dist: d };
      }
    }
    return best ? best.node : null;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const hit = findHit(e.clientX, e.clientY);
    if (canvasRef.current) {
      canvasRef.current.style.cursor = hit ? 'pointer' : 'default';
    }
    setHoveredHit((prev) => {
      if (!hit && !prev) return prev;
      if (hit && prev && hit.zone.id === prev.zone.id) return prev;
      return hit;
    });
  };

  const handlePointerLeave = () => {
    if (canvasRef.current) {
      canvasRef.current.style.cursor = 'default';
    }
    setHoveredHit(null);
  };

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const hit = findHit(e.clientX, e.clientY);
    if (hit && onSelectZone) {
      onSelectZone(hit.zone.id);
    }
  };

  const hoveredHasArtifact = hoveredHit
    ? (world.hiddenArtifacts ?? []).some(
        (a) => a.foundZone === hoveredHit.zone.id,
      )
    : false;

  // Smart tooltip anchoring so it stays inside preview frame
  const tooltipOnRight = hoveredHit ? hoveredHit.x < size.width * 0.56 : true;
  const tooltipAbove = hoveredHit ? hoveredHit.y > size.height * 0.45 : true;

  return (
    <div
      ref={wrapRef}
      className="world-preview-map"
      style={{
        position: 'relative',
        width: '100%',
        aspectRatio: '13 / 10',
        minHeight: '230px',
        backgroundColor: '#0b0e0d',
        border: '1px solid rgba(236, 225, 201, 0.22)',
        borderRadius: '4px',
        overflow: 'hidden',
        userSelect: 'none',
      }}
    >
      <canvas
        ref={canvasRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onClick={handleClick}
        style={{
          display: 'block',
          width: '100%',
          height: '100%',
        }}
        aria-label={`${world.worldName}（${world.biomeName}）矮人要塞程序化世界预览图`}
      />

      {/* Lightweight DOM hover ring (zero canvas repaint on hover) */}
      {hoveredHit && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: `${hoveredHit.x}px`,
            top: `${hoveredHit.y}px`,
            width: `${hoveredHit.r * 1.9}px`,
            height: `${hoveredHit.r * 1.9}px`,
            transform: 'translate(-50%, -50%)',
            borderRadius: '50%',
            border: `1.5px dashed ${hoveredHit.zone.accent}`,
            pointerEvents: 'none',
          }}
        />
      )}

      {/* Cartographic Hover Tooltip */}
      {hoveredHit && (
        <div
          role="tooltip"
          style={{
            position: 'absolute',
            left: tooltipOnRight
              ? `${Math.min(size.width - 236, hoveredHit.x + 18)}px`
              : `${Math.max(8, hoveredHit.x - 236)}px`,
            top: tooltipAbove
              ? `${Math.max(22, hoveredHit.y - 108)}px`
              : `${Math.min(size.height - 108, hoveredHit.y + 18)}px`,
            width: '226px',
            padding: '8px 10px',
            backgroundColor: 'rgba(14, 15, 11, 0.96)',
            border: `1px solid ${hoveredHit.zone.accent}`,
            borderRadius: '3px',
            boxShadow: '0 8px 20px rgba(0, 0, 0, 0.55)',
            pointerEvents: 'none',
            zIndex: 5,
            display: 'flex',
            flexDirection: 'column',
            gap: '4px',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '6px',
            }}
          >
            <strong
              style={{
                color: hoveredHit.zone.accent,
                fontFamily: 'var(--font-serif)',
                fontSize: '0.84rem',
                lineHeight: 1.25,
              }}
            >
              [{hoveredHit.zone.symbol}] {hoveredHit.zone.name}
            </strong>
            {hoveredHasArtifact && (
              <span
                style={{
                  fontSize: '0.7rem',
                  color: '#fbbf24',
                  whiteSpace: 'nowrap',
                }}
              >
                ✦ 遗物传闻
              </span>
            )}
          </div>

          <div
            style={{
              display: 'flex',
              gap: '8px',
              fontSize: '0.72rem',
              color: '#d8ccb2',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <span>隐秘 {hoveredHit.zone.privacy}%</span>
            <span>危险 {hoveredHit.zone.hazardLevel}%</span>
            <span>产出 ×{hoveredHit.zone.richness.toFixed(1)}</span>
          </div>

          <p
            style={{
              margin: 0,
              fontSize: '0.74rem',
              lineHeight: 1.4,
              color: '#b7ab93',
            }}
          >
            {hoveredHit.zone.historyLine}
          </p>
        </div>
      )}
    </div>
  );
});
