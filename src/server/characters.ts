import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ZONE_MAP } from '../shared/island.js';
import { VILLAGER_ARCHETYPES } from '../shared/presets.js';
import type { CharacterProfile, GenderType, ZoneId } from '../shared/types.js';

export const WASTELAND_AVATAR_PALETTE = [
  '#f59e0b',
  '#38bdf8',
  '#c084fc',
  '#34d399',
  '#fb7185',
  '#f97316',
  '#60a5fa',
  '#4ade80',
  '#e879f9',
  '#ef4444',
  '#2dd4bf',
  '#facc15',
] as const;

export const MAX_NAME_LEN = 12;
export const MAX_ROLE_TITLE_LEN = 16;
export const MAX_FACTION_LEN = 24;
export const MAX_BACKSTORY_LEN = 120;
export const MAX_PERSONALITY_LEN = 120;
export const MAX_SECRET_GOAL_LEN = 120;
export const MAX_FLAW_LEN = 100;

const VALID_GENDERS = new Set<GenderType>(['男', '女', '非二元']);

export interface CharacterInput {
  name?: string;
  roleTitle?: string;
  gender?: GenderType | string;
  faction?: string;
  backstory?: string;
  avatarColor?: string;
  glyph?: string;
  personality?: string;
  secretGoal?: string;
  flaw?: string;
  startZone?: ZoneId | string;
}

export function normalizeGender(value: unknown): GenderType | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim() as GenderType;
  return VALID_GENDERS.has(trimmed) ? trimmed : undefined;
}

export class CharacterStoreError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'CharacterStoreError';
    this.status = status;
  }
}

export function truncateText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  const collapsed = value.replace(/\s+/g, ' ').trim();
  if (!collapsed) return '';
  const chars = Array.from(collapsed);
  return chars.length > maxLen ? chars.slice(0, maxLen).join('') : collapsed;
}

export function normalizeZone(
  value: unknown,
  fallback: ZoneId = 'campfire',
): ZoneId {
  if (typeof value === 'string') {
    const trimmed = value.trim() as ZoneId;
    if (Object.prototype.hasOwnProperty.call(ZONE_MAP, trimmed)) {
      return trimmed;
    }
  }
  return fallback;
}

export function normalizeAvatarColor(
  value: unknown,
  fallbackIndex = 0,
): string {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
      return trimmed.toLowerCase();
    }
    if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
      const r = trimmed[1];
      const g = trimmed[2];
      const b = trimmed[3];
      return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
    }
  }
  const idx = Math.abs(Math.floor(fallbackIndex)) % WASTELAND_AVATAR_PALETTE.length;
  return WASTELAND_AVATAR_PALETTE[idx];
}

export function pickGlyphFromName(name: string, fallback = '人'): string {
  const trimmed = name.trim();
  if (!trimmed) return fallback;
  const chars = Array.from(trimmed);
  const last = chars[chars.length - 1];
  return /[a-zA-Z0-9]/.test(last) ? chars[0].toUpperCase() : last;
}

export function normalizeGlyph(
  glyph: unknown,
  name: string,
  fallback = '人',
): string {
  if (typeof glyph === 'string') {
    const trimmed = glyph.trim();
    if (trimmed) {
      const first = Array.from(trimmed)[0];
      return /[a-z]/.test(first) ? first.toUpperCase() : first;
    }
  }
  return pickGlyphFromName(name, fallback);
}

export const BUILTIN_CHARACTERS: ReadonlyArray<CharacterProfile> =
  VILLAGER_ARCHETYPES.map((archetype, idx) => ({
    id: `builtin-${String(idx + 1).padStart(2, '0')}`,
    name: archetype.name,
    roleTitle: archetype.roleTitle,
    gender: archetype.gender,
    faction: archetype.faction,
    backstory: archetype.backstory,
    avatarColor: archetype.avatarColor,
    glyph: archetype.glyph,
    personality: archetype.personality,
    secretGoal: archetype.secretGoal,
    flaw: archetype.flaw,
    startZone: archetype.startZone,
    origin: 'builtin',
  }));

const BUILTIN_MAP = new Map<string, CharacterProfile>(
  BUILTIN_CHARACTERS.map((c) => [c.id, c]),
);

function generateCharacterId(origin: 'custom' | 'ai'): string {
  const prefix = origin === 'ai' ? 'ai' : 'custom';
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
}

interface PersistedCharactersFile {
  version: number;
  characters: CharacterProfile[];
}

export class CharacterStore {
  readonly filePath: string;
  private customCharacters: CharacterProfile[] = [];

  constructor(filePath?: string) {
    this.filePath =
      filePath ?? path.resolve(process.cwd(), 'data', 'characters.json');
    this.loadFromDisk();
  }

  private ensureDir(): void {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
  }

  private loadFromDisk(): void {
    if (!fs.existsSync(this.filePath)) {
      this.customCharacters = [];
      return;
    }
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : parsed &&
            typeof parsed === 'object' &&
            Array.isArray((parsed as PersistedCharactersFile).characters)
          ? (parsed as PersistedCharactersFile).characters
          : [];

      const loaded: CharacterProfile[] = [];
      const seenIds = new Set<string>(BUILTIN_MAP.keys());

      for (let i = 0; i < list.length; i += 1) {
        const item = list[i];
        if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
        const rec = item as Record<string, unknown>;
        const id = typeof rec.id === 'string' ? rec.id.trim() : '';
        if (!id || seenIds.has(id)) continue;

        const name = truncateText(rec.name, MAX_NAME_LEN);
        if (!name) continue;

        const origin: 'custom' | 'ai' = rec.origin === 'ai' ? 'ai' : 'custom';
        const createdAt =
          typeof rec.createdAt === 'string' && rec.createdAt.trim()
            ? rec.createdAt.trim()
            : new Date(0).toISOString();

        const gender = normalizeGender(rec.gender);
        const faction = truncateText(rec.faction, MAX_FACTION_LEN) || undefined;
        const backstory =
          truncateText(rec.backstory, MAX_BACKSTORY_LEN) || undefined;

        loaded.push({
          id,
          name,
          roleTitle:
            truncateText(rec.roleTitle, MAX_ROLE_TITLE_LEN) || '荒岛流浪者',
          ...(gender ? { gender } : {}),
          ...(faction ? { faction } : {}),
          ...(backstory ? { backstory } : {}),
          avatarColor: normalizeAvatarColor(rec.avatarColor, i),
          glyph: normalizeGlyph(rec.glyph, name),
          personality:
            truncateText(rec.personality, MAX_PERSONALITY_LEN) ||
            '沉默寡言，深藏不露。',
          secretGoal:
            truncateText(rec.secretGoal, MAX_SECRET_GOAL_LEN) ||
            '在四十天的孤岛暗箱中活到最后。',
          flaw:
            truncateText(rec.flaw, MAX_FLAW_LEN) || '多疑且难以真正信任同伴。',
          startZone: normalizeZone(rec.startZone, 'campfire'),
          origin,
          createdAt,
        });
        seenIds.add(id);
      }

      this.customCharacters = loaded;
    } catch {
      this.customCharacters = [];
    }
  }

  private saveToDisk(): void {
    this.ensureDir();
    const tmp = `${this.filePath}.${process.pid}.${Date.now()}.${Math.random()
      .toString(36)
      .slice(2, 8)}.tmp`;

    const payload: PersistedCharactersFile = {
      version: 1,
      characters: this.customCharacters,
    };
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmp, this.filePath);
  }

  private buildProfile(
    input: CharacterInput,
    origin: 'custom' | 'ai',
    colorFallbackIndex: number,
    createdAt: string,
  ): CharacterProfile {
    const name = truncateText(input.name, MAX_NAME_LEN);
    if (!name) {
      throw new CharacterStoreError('人物姓名不能为空', 400);
    }

    const roleTitle =
      truncateText(input.roleTitle, MAX_ROLE_TITLE_LEN) || '荒岛流浪者';
    const gender = normalizeGender(input.gender);
    const faction = truncateText(input.faction, MAX_FACTION_LEN) || undefined;
    const backstory =
      truncateText(input.backstory, MAX_BACKSTORY_LEN) || undefined;
    const personality =
      truncateText(input.personality, MAX_PERSONALITY_LEN) ||
      '沉默寡言，深藏不露。';
    const secretGoal =
      truncateText(input.secretGoal, MAX_SECRET_GOAL_LEN) ||
      '在四十天的孤岛暗箱中活到最后。';
    const flaw =
      truncateText(input.flaw, MAX_FLAW_LEN) || '多疑且难以真正信任同伴。';
    const startZone = normalizeZone(input.startZone, 'campfire');
    const avatarColor = normalizeAvatarColor(
      input.avatarColor,
      colorFallbackIndex,
    );
    const glyph = normalizeGlyph(input.glyph, name);

    return {
      id: generateCharacterId(origin),
      name,
      roleTitle,
      ...(gender ? { gender } : {}),
      ...(faction ? { faction } : {}),
      ...(backstory ? { backstory } : {}),
      avatarColor,
      glyph,
      personality,
      secretGoal,
      flaw,
      startZone,
      origin,
      createdAt,
    };
  }

  listCharacters(): CharacterProfile[] {
    const sortedCustom = [...this.customCharacters]
      .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
      .map((c) => ({ ...c }));
    const builtins = BUILTIN_CHARACTERS.map((c) => ({ ...c }));
    return [...sortedCustom, ...builtins];
  }

  getCharacter(id: string): CharacterProfile | null {
    const builtin = BUILTIN_MAP.get(id);
    if (builtin) return { ...builtin };
    const found = this.customCharacters.find((c) => c.id === id);
    return found ? { ...found } : null;
  }

  createCharacter(
    input: CharacterInput,
    origin: 'custom' | 'ai' = 'custom',
  ): CharacterProfile {
    const profile = this.buildProfile(
      input,
      origin,
      this.customCharacters.length,
      new Date().toISOString(),
    );
    this.customCharacters.unshift(profile);
    this.saveToDisk();
    return { ...profile };
  }

  addMany(
    inputs: CharacterInput[],
    origin: 'custom' | 'ai' = 'ai',
  ): CharacterProfile[] {
    if (!Array.isArray(inputs) || inputs.length === 0) return [];
    const baseMs = Date.now();
    const baseIdx = this.customCharacters.length;
    const created: CharacterProfile[] = [];

    for (let i = 0; i < inputs.length; i += 1) {
      // Preserve batch order when sorted newest-first by giving earlier items slightly newer timestamps.
      const createdAt = new Date(baseMs + (inputs.length - 1 - i)).toISOString();
      const profile = this.buildProfile(
        inputs[i],
        origin,
        baseIdx + i,
        createdAt,
      );
      created.push(profile);
    }

    this.customCharacters = [...created, ...this.customCharacters];
    this.saveToDisk();
    return created.map((c) => ({ ...c }));
  }

  updateCharacter(
    id: string,
    patch: Partial<CharacterInput>,
  ): CharacterProfile {
    if (BUILTIN_MAP.has(id)) {
      throw new CharacterStoreError('内置角色不可修改', 400);
    }

    const idx = this.customCharacters.findIndex((c) => c.id === id);
    if (idx === -1) {
      throw new CharacterStoreError('人物不存在', 404);
    }

    const current = this.customCharacters[idx];

    let nextName = current.name;
    if (patch.name !== undefined) {
      const cleaned = truncateText(patch.name, MAX_NAME_LEN);
      if (!cleaned) {
        throw new CharacterStoreError('人物姓名不能为空', 400);
      }
      nextName = cleaned;
    }

    const nextRoleTitle =
      patch.roleTitle !== undefined
        ? truncateText(patch.roleTitle, MAX_ROLE_TITLE_LEN) || current.roleTitle
        : current.roleTitle;
    const nextGender =
      patch.gender !== undefined ? normalizeGender(patch.gender) : current.gender;
    const nextFaction =
      patch.faction !== undefined
        ? truncateText(patch.faction, MAX_FACTION_LEN) || undefined
        : current.faction;
    const nextBackstory =
      patch.backstory !== undefined
        ? truncateText(patch.backstory, MAX_BACKSTORY_LEN) || undefined
        : current.backstory;
    const nextPersonality =
      patch.personality !== undefined
        ? truncateText(patch.personality, MAX_PERSONALITY_LEN) ||
          current.personality
        : current.personality;
    const nextSecretGoal =
      patch.secretGoal !== undefined
        ? truncateText(patch.secretGoal, MAX_SECRET_GOAL_LEN) ||
          current.secretGoal
        : current.secretGoal;
    const nextFlaw =
      patch.flaw !== undefined
        ? truncateText(patch.flaw, MAX_FLAW_LEN) || current.flaw
        : current.flaw;
    const nextStartZone =
      patch.startZone !== undefined
        ? normalizeZone(patch.startZone, current.startZone)
        : current.startZone;
    const nextAvatarColor =
      patch.avatarColor !== undefined
        ? normalizeAvatarColor(patch.avatarColor, idx)
        : current.avatarColor;

    let nextGlyph = current.glyph;
    if (patch.glyph !== undefined && patch.glyph.trim()) {
      nextGlyph = normalizeGlyph(patch.glyph, nextName);
    } else if (patch.name !== undefined) {
      nextGlyph = pickGlyphFromName(nextName);
    }

    const updated: CharacterProfile = {
      ...current,
      name: nextName,
      roleTitle: nextRoleTitle,
      gender: nextGender,
      faction: nextFaction,
      backstory: nextBackstory,
      avatarColor: nextAvatarColor,
      glyph: nextGlyph,
      personality: nextPersonality,
      secretGoal: nextSecretGoal,
      flaw: nextFlaw,
      startZone: nextStartZone,
    };

    this.customCharacters[idx] = updated;
    this.saveToDisk();
    return { ...updated };
  }

  deleteCharacter(id: string): boolean {
    if (BUILTIN_MAP.has(id)) {
      throw new CharacterStoreError('内置角色不可删除', 400);
    }

    const idx = this.customCharacters.findIndex((c) => c.id === id);
    if (idx === -1) {
      throw new CharacterStoreError('人物不存在', 404);
    }

    this.customCharacters.splice(idx, 1);
    this.saveToDisk();
    return true;
  }
}
