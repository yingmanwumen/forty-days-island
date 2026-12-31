import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  MAX_FLAW_LEN,
  MAX_NAME_LEN,
  MAX_PERSONALITY_LEN,
  MAX_ROLE_TITLE_LEN,
  MAX_SECRET_GOAL_LEN,
  normalizeAvatarColor,
  normalizeZone,
  pickGlyphFromName,
  truncateText,
} from './characters.js';
import type {
  ActionType,
  AgyModelFamily,
  AgyModelsResponse,
  AgyModelVariant,
  ChronicleSaga,
  EffortLevel,
  MoodType,
  ResourceType,
  TokenUsage,
  VillagerDecision,
  VillagerEpitaph,
  ZoneId,
} from '../shared/types.js';

export const AGY_SANDBOX_DIR = path.join(os.tmpdir(), 'forty-days-agy-sandbox');
const MODELS_CACHE_TTL_MS = 60_000;

const VALID_ZONES = new Set<ZoneId>([
  'campfire',
  'shore',
  'forest',
  'spring',
  'granary',
  'obelisk',
  'cliff',
]);

const VALID_ACTIONS = new Set<ActionType>([
  'gather',
  'contribute',
  'steal',
  'gift',
  'speak',
  'whisper',
  'carve_obelisk',
  'spread_rumor',
  'accuse',
  'rest',
]);

const VALID_MOODS = new Set<MoodType>([
  'calm',
  'hopeful',
  'suspicious',
  'afraid',
  'scheming',
  'fanatic',
  'desperate',
  'triumphant',
]);

const VALID_RESOURCES = new Set<ResourceType>(['fish', 'wood', 'water']);

const EFFORT_SUFFIXES: ReadonlyArray<Exclude<EffortLevel, 'default'>> = [
  'low',
  'medium',
  'high',
  'xhigh',
];

const EFFORT_ORDER: Record<EffortLevel, number> = {
  low: 0,
  medium: 1,
  high: 2,
  xhigh: 3,
  default: 4,
};

export const DECISION_JSON_SCHEMA_STRING = JSON.stringify({
  type: 'object',
  required: ['moveTo', 'action', 'innerThought', 'mood'],
  properties: {
    moveTo: {
      type: 'string',
      enum: ['campfire', 'shore', 'forest', 'spring', 'granary', 'obelisk', 'cliff'],
    },
    action: {
      type: 'string',
      enum: [
        'gather',
        'contribute',
        'steal',
        'gift',
        'speak',
        'whisper',
        'carve_obelisk',
        'spread_rumor',
        'accuse',
        'rest',
      ],
    },
    targetVillagerId: { type: 'string' },
    resource: { type: 'string', enum: ['fish', 'wood', 'water'] },
    amount: { type: 'integer', minimum: 1, maximum: 3 },
    publicSpeech: { type: 'string' },
    privateWhisper: { type: 'string' },
    inscriptionText: { type: 'string' },
    rumorText: { type: 'string' },
    innerThought: { type: 'string' },
    mood: {
      type: 'string',
      enum: [
        'calm',
        'hopeful',
        'suspicious',
        'afraid',
        'scheming',
        'fanatic',
        'desperate',
        'triumphant',
      ],
    },
    trustDeltas: {
      type: 'object',
      additionalProperties: { type: 'integer', minimum: -20, maximum: 20 },
    },
  },
});

export const CHRONICLE_JSON_SCHEMA_STRING = JSON.stringify({
  type: 'object',
  required: ['title', 'epilogue', 'epitaphs'],
  properties: {
    title: { type: 'string' },
    epilogue: { type: 'string' },
    epitaphs: {
      type: 'array',
      items: {
        type: 'object',
        required: ['villagerId', 'villagerName', 'line'],
        properties: {
          villagerId: { type: 'string' },
          villagerName: { type: 'string' },
          line: { type: 'string' },
        },
      },
    },
  },
});

export interface AgyChronicleRequest {
  modelId: string;
  effort: EffortLevel;
  prompt: string;
  timeoutSec: number;
  villagers: Array<{ id: string; name: string }>;
  signal?: AbortSignal;
}

export interface AgyChronicleResult {
  saga: ChronicleSaga;
  usage: TokenUsage;
  conversationId?: string;
  extraConversationIds?: string[];
}

export type AgyChronicleRunner = (
  req: AgyChronicleRequest,
) => Promise<AgyChronicleResult>;

export const CHARACTER_GEN_JSON_SCHEMA_STRING = JSON.stringify({
  type: 'object',
  required: ['characters'],
  properties: {
    characters: {
      type: 'array',
      minItems: 1,
      maxItems: 12,
      items: {
        type: 'object',
        required: [
          'name',
          'roleTitle',
          'personality',
          'secretGoal',
          'flaw',
          'startZone',
          'avatarColor',
        ],
        properties: {
          name: { type: 'string' },
          roleTitle: { type: 'string' },
          personality: { type: 'string' },
          secretGoal: { type: 'string' },
          flaw: { type: 'string' },
          startZone: {
            type: 'string',
            enum: [
              'campfire',
              'shore',
              'forest',
              'spring',
              'granary',
              'obelisk',
              'cliff',
            ],
          },
          avatarColor: { type: 'string' },
        },
      },
    },
  },
});

export interface GeneratedCharacterDraft {
  name: string;
  roleTitle: string;
  avatarColor: string;
  glyph: string;
  personality: string;
  secretGoal: string;
  flaw: string;
  startZone: ZoneId;
}

export interface AgyCharacterGenRequest {
  count: number;
  theme?: string;
  existingNames?: string[];
  modelId: string;
  effort: EffortLevel;
  timeoutSec?: number;
  signal?: AbortSignal;
}

export interface AgyCharacterGenResult {
  characters: GeneratedCharacterDraft[];
  usage: TokenUsage;
  conversationId?: string;
  extraConversationIds?: string[];
}

export type AgyCharacterGenRunner = (
  req: AgyCharacterGenRequest,
) => Promise<AgyCharacterGenResult>;

export interface AgyDecisionRequest {
  modelId: string;
  effort: EffortLevel;
  prompt: string;
  timeoutSec: number;
  validTargetIds: string[];
  targetNameToId?: Record<string, string>;
  defaultZone: ZoneId;
  villagerId: string;
  villagerName: string;
  day: number;
  signal?: AbortSignal;
}

export interface AgyDecisionResult {
  decision: VillagerDecision;
  usage: TokenUsage;
  conversationId?: string;
  extraConversationIds?: string[];
}

export type AgyDecisionRunner = (
  req: AgyDecisionRequest,
) => Promise<AgyDecisionResult>;

export class AgyCallError extends Error {
  usage?: TokenUsage;
  conversationIds: string[];
  aborted: boolean;

  constructor(
    message: string,
    opts?: { usage?: TokenUsage; conversationIds?: string[]; aborted?: boolean },
  ) {
    super(message);
    this.name = opts?.aborted ? 'AbortError' : 'AgyCallError';
    this.usage = opts?.usage;
    this.conversationIds = opts?.conversationIds ?? [];
    this.aborted = Boolean(opts?.aborted);
  }
}

export function emptyUsage(): TokenUsage {
  return {
    inputTokens: 0,
    outputTokens: 0,
    thinkingTokens: 0,
    cacheReadTokens: 0,
    totalTokens: 0,
    calls: 0,
    errors: 0,
    totalDurationSec: 0,
  };
}

export function addUsage(target: TokenUsage, delta: TokenUsage): TokenUsage {
  target.inputTokens += delta.inputTokens;
  target.outputTokens += delta.outputTokens;
  target.thinkingTokens += delta.thinkingTokens;
  target.cacheReadTokens += delta.cacheReadTokens;
  target.totalTokens += delta.totalTokens;
  target.calls += delta.calls;
  target.errors += delta.errors;
  target.totalDurationSec = Number(
    (target.totalDurationSec + delta.totalDurationSec).toFixed(2),
  );
  return target;
}

export function ensureSandboxDir(): string {
  fs.mkdirSync(AGY_SANDBOX_DIR, { recursive: true });
  return AGY_SANDBOX_DIR;
}

export function stripAnsi(input: string): string {
  // Strip CSI, OSC, and other ANSI escape sequences.
  return input
    .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/\u001b\][^\u0007]*(?:\u0007|\u001b\\)/g, '')
    .replace(/\u001b[@-Z\\-_]/g, '');
}

export function inferEffortFromModelId(modelId: string): {
  family: string;
  effort: EffortLevel;
} {
  for (const suffix of EFFORT_SUFFIXES) {
    const marker = `-${suffix}`;
    if (modelId.endsWith(marker) && modelId.length > marker.length) {
      return {
        family: modelId.slice(0, -marker.length),
        effort: suffix,
      };
    }
  }
  return { family: modelId, effort: 'default' };
}

export function parseAgyModelsOutput(raw: string): {
  families: AgyModelFamily[];
  variants: AgyModelVariant[];
} {
  const cleaned = stripAnsi(raw);
  const lines = cleaned.split('\n');
  const seen = new Set<string>();
  const variants: AgyModelVariant[] = [];

  for (const rawLine of lines) {
    // Handle carriage-return spinner overwrites by taking the last non-empty segment.
    const segments = rawLine
      .split('\r')
      .map((s) => s.trim())
      .filter(Boolean);
    if (segments.length === 0) continue;

    for (const seg of segments) {
      if (
        /^fetching\b/i.test(seg) ||
        /^loading\b/i.test(seg) ||
        /^available models/i.test(seg) ||
        /^model\s+name/i.test(seg)
      ) {
        continue;
      }

      const match = seg.match(/^([a-z0-9][a-z0-9._-]{2,})(?:\t+|\s{2,}|\s+)(.+)$/i);
      if (!match) continue;

      const id = match[1].trim();
      const displayName = match[2].trim();
      if (!id || !displayName || !id.includes('-')) continue;
      if (seen.has(id)) continue;
      seen.add(id);

      const { family, effort } = inferEffortFromModelId(id);
      const familyLabel =
        effort === 'default'
          ? displayName
          : displayName.replace(/\s*\((low|medium|high|xhigh)\)\s*$/i, '').trim() ||
            displayName;

      variants.push({
        id,
        displayName,
        family,
        familyLabel,
        effort,
      });
    }
  }

  const familyMap = new Map<string, AgyModelFamily>();
  for (const v of variants) {
    let fam = familyMap.get(v.family);
    if (!fam) {
      fam = {
        family: v.family,
        label: v.familyLabel,
        efforts: [],
      };
      familyMap.set(v.family, fam);
    }
    fam.efforts.push({
      effort: v.effort,
      modelId: v.id,
      displayName: v.displayName,
    });
  }

  const families = Array.from(familyMap.values()).map((fam) => ({
    ...fam,
    efforts: fam.efforts.sort(
      (a, b) => EFFORT_ORDER[a.effort] - EFFORT_ORDER[b.effort],
    ),
  }));

  return { families, variants };
}

interface SpawnResult {
  stdout: string;
  stderr: string;
  code: number | null;
}

function spawnAgy(
  args: string[],
  opts: { timeoutMs: number; signal?: AbortSignal },
): Promise<SpawnResult> {
  ensureSandboxDir();

  return new Promise<SpawnResult>((resolve, reject) => {
    if (opts.signal?.aborted) {
      reject(new AgyCallError('操作已取消', { aborted: true }));
      return;
    }

    const child = spawn('agy', args, {
      cwd: AGY_SANDBOX_DIR,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: process.env,
    });

    let stdout = '';
    let stderr = '';
    let settled = false;
    let killEscalation: NodeJS.Timeout | undefined;

    const killChild = () => {
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore
      }
      killEscalation = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
      }, 1500);
      killEscalation.unref?.();
    };

    const cleanup = () => {
      clearTimeout(timer);
      if (killEscalation) clearTimeout(killEscalation);
      opts.signal?.removeEventListener('abort', onAbort);
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      killChild();
      cleanup();
      reject(new AgyCallError('agy 调用已被中止', { aborted: true }));
    };

    opts.signal?.addEventListener('abort', onAbort, { once: true });

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      killChild();
      cleanup();
      reject(
        new AgyCallError(
          `agy 响应超时 (${Math.round(opts.timeoutMs / 1000)}s)`,
        ),
      );
    }, opts.timeoutMs);
    timer.unref?.();

    child.stdout?.on('data', (chunk: Buffer | string) => {
      stdout += chunk.toString();
    });
    child.stderr?.on('data', (chunk: Buffer | string) => {
      stderr += chunk.toString();
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new AgyCallError(`无法启动 agy CLI: ${err.message}`));
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({ stdout, stderr, code });
    });
  });
}

let cachedModels: { expiresAt: number; response: AgyModelsResponse } | null =
  null;

export async function listAgyModels(
  forceRefresh = false,
): Promise<AgyModelsResponse> {
  if (!forceRefresh && cachedModels && Date.now() < cachedModels.expiresAt) {
    return cachedModels.response;
  }

  const fetchedAt = new Date().toISOString();
  try {
    const res = await spawnAgy(['models'], { timeoutMs: 20_000 });
    const combined = `${res.stdout}\n${res.stderr}`;
    const parsed = parseAgyModelsOutput(combined);

    if (res.code !== 0 && parsed.variants.length === 0) {
      return {
        available: false,
        error: stripAnsi(res.stderr || res.stdout).trim() || `agy models 退出码 ${res.code}`,
        families: [],
        variants: [],
        fetchedAt,
      };
    }

    if (parsed.variants.length === 0) {
      return {
        available: false,
        error: 'agy models 未返回任何可用模型',
        families: [],
        variants: [],
        fetchedAt,
      };
    }

    const response: AgyModelsResponse = {
      available: true,
      families: parsed.families,
      variants: parsed.variants,
      fetchedAt,
    };

    cachedModels = {
      expiresAt: Date.now() + MODELS_CACHE_TTL_MS,
      response,
    };
    return response;
  } catch (err) {
    return {
      available: false,
      error: err instanceof Error ? err.message : String(err),
      families: [],
      variants: [],
      fetchedAt,
    };
  }
}

export function extractJsonObject(text: string): Record<string, unknown> | null {
  const cleaned = stripAnsi(text).trim();
  if (!cleaned) return null;

  // Try direct parse first.
  try {
    const direct = JSON.parse(cleaned);
    if (direct && typeof direct === 'object' && !Array.isArray(direct)) {
      return direct as Record<string, unknown>;
    }
  } catch {
    // continue
  }

  // Strip fenced code block if present.
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    try {
      const inner = JSON.parse(fenced[1].trim());
      if (inner && typeof inner === 'object' && !Array.isArray(inner)) {
        return inner as Record<string, unknown>;
      }
    } catch {
      // continue to balanced scan
    }
  }

  // Balanced brace scan respecting quoted strings and escapes.
  let start = -1;
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      if (depth === 0) start = i;
      depth += 1;
    } else if (ch === '}') {
      if (depth > 0) {
        depth -= 1;
        if (depth === 0 && start !== -1) {
          const candidate = cleaned.slice(start, i + 1);
          try {
            const parsed = JSON.parse(candidate);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              return parsed as Record<string, unknown>;
            }
          } catch {
            // keep scanning for another object
          }
          start = -1;
        }
      }
    }
  }

  return null;
}

function clampString(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.replace(/\s+/g, ' ').trim();
  if (!trimmed) return undefined;
  return trimmed.length > maxLen ? `${trimmed.slice(0, maxLen - 1)}…` : trimmed;
}

export function normalizeDecision(
  raw: unknown,
  opts: {
    defaultZone: ZoneId;
    validTargetIds: string[];
    targetNameToId?: Record<string, string>;
  },
): VillagerDecision | null {
  let obj: Record<string, unknown> | null = null;
  if (typeof raw === 'string') {
    obj = extractJsonObject(raw);
  } else if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  }
  if (!obj) return null;

  // Must at least have an action or moveTo or innerThought to count as a decision object.
  if (
    typeof obj.action !== 'string' &&
    typeof obj.moveTo !== 'string' &&
    typeof obj.innerThought !== 'string'
  ) {
    return null;
  }

  const validTargetSet = new Set(opts.validTargetIds);
  const resolveTarget = (val: unknown): string | undefined => {
    if (typeof val !== 'string') return undefined;
    const t = val.trim();
    if (!t) return undefined;
    if (validTargetSet.has(t)) return t;
    const byName = opts.targetNameToId?.[t];
    if (byName && validTargetSet.has(byName)) return byName;
    return undefined;
  };

  const rawAction = typeof obj.action === 'string' ? obj.action.trim() : '';
  const action: ActionType = VALID_ACTIONS.has(rawAction as ActionType)
    ? (rawAction as ActionType)
    : 'rest';

  const rawZone = typeof obj.moveTo === 'string' ? obj.moveTo.trim() : '';
  let moveTo: ZoneId = VALID_ZONES.has(rawZone as ZoneId)
    ? (rawZone as ZoneId)
    : opts.defaultZone;

  if (action === 'carve_obelisk') {
    moveTo = 'obelisk';
  }

  const rawMood = typeof obj.mood === 'string' ? obj.mood.trim() : '';
  const mood: MoodType = VALID_MOODS.has(rawMood as MoodType)
    ? (rawMood as MoodType)
    : 'calm';

  const rawResource =
    typeof obj.resource === 'string' ? obj.resource.trim() : '';
  const resource: ResourceType | undefined = VALID_RESOURCES.has(
    rawResource as ResourceType,
  )
    ? (rawResource as ResourceType)
    : undefined;

  let amount: number | undefined;
  if (typeof obj.amount === 'number' && Number.isFinite(obj.amount)) {
    amount = Math.max(1, Math.min(3, Math.round(obj.amount)));
  }

  let trustDeltas: Record<string, number> | undefined;
  if (
    obj.trustDeltas &&
    typeof obj.trustDeltas === 'object' &&
    !Array.isArray(obj.trustDeltas)
  ) {
    const normalized: Record<string, number> = {};
    for (const [key, val] of Object.entries(
      obj.trustDeltas as Record<string, unknown>,
    )) {
      const targetId = resolveTarget(key);
      if (!targetId) continue;
      if (typeof val === 'number' && Number.isFinite(val)) {
        const clamped = Math.max(-20, Math.min(20, Math.round(val)));
        if (clamped !== 0) {
          normalized[targetId] = clamped;
        }
      }
    }
    if (Object.keys(normalized).length > 0) {
      trustDeltas = normalized;
    }
  }

  return {
    moveTo,
    action,
    targetVillagerId: resolveTarget(obj.targetVillagerId),
    resource,
    amount,
    publicSpeech: clampString(obj.publicSpeech, 140),
    privateWhisper: clampString(obj.privateWhisper, 140),
    inscriptionText: clampString(obj.inscriptionText, 90),
    rumorText: clampString(obj.rumorText, 140),
    innerThought: clampString(obj.innerThought, 180) ?? '静观其变。',
    mood,
    trustDeltas,
  };
}

interface AgyJsonOutput {
  conversation_id?: string;
  status?: string;
  response?: string;
  duration_seconds?: number;
  structured_output?: unknown;
  error?: string;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    thinking_tokens?: number;
    cache_read_tokens?: number;
    total_tokens?: number;
  };
}

function parseAgyUsage(envelope: AgyJsonOutput): TokenUsage {
  const u = envelope.usage ?? {};
  const inputTokens = Number(u.input_tokens ?? 0) || 0;
  const outputTokens = Number(u.output_tokens ?? 0) || 0;
  const thinkingTokens = Number(u.thinking_tokens ?? 0) || 0;
  const cacheReadTokens = Number(u.cache_read_tokens ?? 0) || 0;
  const totalTokens =
    Number(u.total_tokens ?? 0) ||
    inputTokens + outputTokens + thinkingTokens;
  const totalDurationSec = Number(
    (Number(envelope.duration_seconds ?? 0) || 0).toFixed(2),
  );

  return {
    inputTokens,
    outputTokens,
    thinkingTokens,
    cacheReadTokens,
    totalTokens,
    calls: 1,
    errors: 0,
    totalDurationSec,
  };
}

function buildAgyArgs(
  req: AgyDecisionRequest,
  useJsonSchema: boolean,
): string[] {
  const timeoutSec = Math.max(15, Math.min(180, Math.round(req.timeoutSec)));
  const args = [
    '--disable-slash-commands',
    '--model',
    req.modelId,
    '--output-format',
    'json',
    '--print-timeout',
    `${timeoutSec}s`,
  ];

  if (req.effort !== 'default' && !req.modelId.endsWith(`-${req.effort}`)) {
    args.push('--effort', req.effort);
  }

  if (useJsonSchema) {
    args.push('--json-schema', DECISION_JSON_SCHEMA_STRING);
  }

  args.push('-p', req.prompt);
  return args;
}

export async function callAgyDecision(
  req: AgyDecisionRequest,
): Promise<AgyDecisionResult> {
  const accumulatedUsage = emptyUsage();
  const conversationIds: string[] = [];
  const timeoutMs = (Math.max(15, req.timeoutSec) + 20) * 1000;

  let lastFailureReason = '未知错误';

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const useJsonSchema = attempt === 1;
    const args = buildAgyArgs(req, useJsonSchema);

    let spawnRes: SpawnResult;
    try {
      spawnRes = await spawnAgy(args, { timeoutMs, signal: req.signal });
    } catch (err) {
      if (err instanceof AgyCallError) {
        err.usage = accumulatedUsage;
        err.conversationIds = conversationIds;
        throw err;
      }
      throw new AgyCallError(
        err instanceof Error ? err.message : String(err),
        { usage: accumulatedUsage, conversationIds },
      );
    }

    const envelopeObj = extractJsonObject(spawnRes.stdout);
    if (!envelopeObj) {
      const stderrText = stripAnsi(spawnRes.stderr || spawnRes.stdout).trim();
      lastFailureReason = `agy 输出非 JSON (exit=${spawnRes.code}): ${stderrText.slice(0, 180)}`;
      accumulatedUsage.calls += 1;
      if (spawnRes.code !== 0) {
        throw new AgyCallError(lastFailureReason, {
          usage: accumulatedUsage,
          conversationIds,
        });
      }
      continue;
    }

    const envelope = envelopeObj as unknown as AgyJsonOutput;
    if (envelope.conversation_id) {
      conversationIds.push(envelope.conversation_id);
    }
    addUsage(accumulatedUsage, parseAgyUsage(envelope));

    const normalizedStatus = envelope.status?.toLowerCase();
    if (
      spawnRes.code !== 0 ||
      (normalizedStatus &&
        normalizedStatus !== 'success' &&
        normalizedStatus !== 'completed' &&
        normalizedStatus !== 'ok')
    ) {
      const errMsg =
        envelope.error ||
        stripAnsi(spawnRes.stderr).trim() ||
        `agy 返回异常状态: ${envelope.status ?? `exit ${spawnRes.code}`}`;
      throw new AgyCallError(errMsg, {
        usage: accumulatedUsage,
        conversationIds,
      });
    }

    const payload = envelope.structured_output ?? envelope.response;
    const decision = normalizeDecision(payload, {
      defaultZone: req.defaultZone,
      validTargetIds: req.validTargetIds,
      targetNameToId: req.targetNameToId,
    });

    if (decision) {
      return {
        decision,
        usage: accumulatedUsage,
        conversationId: conversationIds[conversationIds.length - 1],
        extraConversationIds: conversationIds.slice(0, -1),
      };
    }

    lastFailureReason = `无法解析角色 JSON 决策（第 ${attempt + 1} 次尝试）`;
  }

  throw new AgyCallError(lastFailureReason, {
    usage: accumulatedUsage,
    conversationIds,
  });
}

export async function cleanupAgyConversations(ids: string[]): Promise<void> {
  const unique = Array.from(
    new Set(ids.map((s) => s.trim()).filter(Boolean)),
  );
  if (unique.length === 0) return;

  const batchSize = 20;
  for (let i = 0; i < unique.length; i += batchSize) {
    const batch = unique.slice(i, i + batchSize);
    try {
      await spawnAgy(['conversations', 'clean', '-y', ...batch], {
        timeoutMs: 25_000,
      });
    } catch {
      // Best-effort cleanup: never fail a game day because of cleanup.
    }
  }
}

export function normalizeChronicleSaga(
  raw: unknown,
  opts: {
    modelId: string;
    villagers: Array<{ id: string; name: string }>;
  },
): ChronicleSaga | null {
  let obj: Record<string, unknown> | null = null;
  if (typeof raw === 'string') {
    obj = extractJsonObject(raw);
  } else if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  }
  if (!obj) return null;

  const title = clampString(obj.title, 48);
  const epilogue = clampString(obj.epilogue, 600);
  if (!title || !epilogue) return null;

  const byId = new Map(opts.villagers.map((v) => [v.id, v]));
  const byName = new Map(opts.villagers.map((v) => [v.name, v]));
  const epitaphMap = new Map<string, VillagerEpitaph>();

  if (Array.isArray(obj.epitaphs)) {
    for (const item of obj.epitaphs) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const rec = item as Record<string, unknown>;
      const rawId = typeof rec.villagerId === 'string' ? rec.villagerId.trim() : '';
      const rawName =
        typeof rec.villagerName === 'string' ? rec.villagerName.trim() : '';
      const line = clampString(rec.line, 90);
      if (!line) continue;

      const matched =
        byId.get(rawId) ?? byName.get(rawName) ?? byName.get(rawId);
      if (!matched || epitaphMap.has(matched.id)) continue;

      epitaphMap.set(matched.id, {
        villagerId: matched.id,
        villagerName: matched.name,
        line,
      });
    }
  }

  const epitaphs: VillagerEpitaph[] = opts.villagers.map(
    (v) =>
      epitaphMap.get(v.id) ?? {
        villagerId: v.id,
        villagerName: v.name,
        line: '静立于残火与海雾之间，其名已刻入荒岛秘档。',
      },
  );

  return {
    title,
    epilogue,
    epitaphs,
    generatedAt: new Date().toISOString(),
    modelId: opts.modelId,
  };
}

export async function callAgyChronicle(
  req: AgyChronicleRequest,
): Promise<AgyChronicleResult> {
  const accumulatedUsage = emptyUsage();
  const conversationIds: string[] = [];
  const timeoutSec = Math.max(20, Math.min(180, Math.round(req.timeoutSec)));
  const timeoutMs = (timeoutSec + 20) * 1000;

  let lastFailureReason = '史官撰史失败';

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const args = [
      '--disable-slash-commands',
      '--model',
      req.modelId,
      '--output-format',
      'json',
      '--print-timeout',
      `${timeoutSec}s`,
    ];
    if (req.effort !== 'default' && !req.modelId.endsWith(`-${req.effort}`)) {
      args.push('--effort', req.effort);
    }
    if (attempt === 1) {
      args.push('--json-schema', CHRONICLE_JSON_SCHEMA_STRING);
    }
    args.push('-p', req.prompt);

    let spawnRes: SpawnResult;
    try {
      spawnRes = await spawnAgy(args, { timeoutMs, signal: req.signal });
    } catch (err) {
      if (err instanceof AgyCallError) {
        err.usage = accumulatedUsage;
        err.conversationIds = conversationIds;
        throw err;
      }
      throw new AgyCallError(
        err instanceof Error ? err.message : String(err),
        { usage: accumulatedUsage, conversationIds },
      );
    }

    const envelopeObj = extractJsonObject(spawnRes.stdout);
    if (!envelopeObj) {
      const stderrText = stripAnsi(spawnRes.stderr || spawnRes.stdout).trim();
      lastFailureReason = `agy 史官输出非 JSON (exit=${spawnRes.code}): ${stderrText.slice(0, 180)}`;
      accumulatedUsage.calls += 1;
      if (spawnRes.code !== 0) {
        throw new AgyCallError(lastFailureReason, {
          usage: accumulatedUsage,
          conversationIds,
        });
      }
      continue;
    }

    const envelope = envelopeObj as unknown as AgyJsonOutput;
    if (envelope.conversation_id) {
      conversationIds.push(envelope.conversation_id);
    }
    addUsage(accumulatedUsage, parseAgyUsage(envelope));

    const normalizedStatus = envelope.status?.toLowerCase();
    if (
      spawnRes.code !== 0 ||
      (normalizedStatus &&
        normalizedStatus !== 'success' &&
        normalizedStatus !== 'completed' &&
        normalizedStatus !== 'ok')
    ) {
      const errMsg =
        envelope.error ||
        stripAnsi(spawnRes.stderr).trim() ||
        `agy 史官返回异常状态: ${envelope.status ?? `exit ${spawnRes.code}`}`;
      throw new AgyCallError(errMsg, {
        usage: accumulatedUsage,
        conversationIds,
      });
    }

    const payload = envelope.structured_output ?? envelope.response;
    const saga = normalizeChronicleSaga(payload, {
      modelId: req.modelId,
      villagers: req.villagers,
    });
    if (saga) {
      return {
        saga,
        usage: accumulatedUsage,
        conversationId: conversationIds[conversationIds.length - 1],
        extraConversationIds: conversationIds.slice(0, -1),
      };
    }

    lastFailureReason = `无法解析史官 JSON 卷宗（第 ${attempt + 1} 次尝试）`;
  }

  throw new AgyCallError(lastFailureReason, {
    usage: accumulatedUsage,
    conversationIds,
  });
}

function extractBalancedJsonArrays(text: string): unknown[][] {
  const results: unknown[][] = [];
  let start = -1;
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '[') {
      if (depth === 0) start = i;
      depth += 1;
    } else if (ch === ']') {
      if (depth > 0) {
        depth -= 1;
        if (depth === 0 && start !== -1) {
          const candidate = text.slice(start, i + 1);
          try {
            const parsed = JSON.parse(candidate);
            if (Array.isArray(parsed)) {
              results.push(parsed);
            }
          } catch {
            // keep scanning
          }
          start = -1;
        }
      }
    }
  }
  return results;
}

function extractCharactersList(raw: unknown): unknown[] | null {
  const unwrap = (val: unknown): unknown[] | null => {
    if (Array.isArray(val)) return val;
    if (val && typeof val === 'object') {
      const rec = val as Record<string, unknown>;
      for (const key of ['characters', 'villagers', 'profiles', 'items']) {
        if (Array.isArray(rec[key])) {
          return rec[key] as unknown[];
        }
      }
    }
    return null;
  };

  if (typeof raw !== 'string') {
    return unwrap(raw);
  }

  const cleaned = stripAnsi(raw).trim();
  if (!cleaned) return null;

  // 1. Direct JSON parse (object or array).
  try {
    const direct = JSON.parse(cleaned);
    const list = unwrap(direct);
    if (list) return list;
  } catch {
    // continue
  }

  // 2. Fenced code blocks.
  const fenceRe = /```(?:json)?\s*([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;
  while ((match = fenceRe.exec(cleaned)) !== null) {
    try {
      const inner = JSON.parse(match[1].trim());
      const list = unwrap(inner);
      if (list) return list;
    } catch {
      // keep trying other fences
    }
  }

  // 3. Balanced JSON object containing a characters array.
  const obj = extractJsonObject(cleaned);
  if (obj) {
    const list = unwrap(obj);
    if (list) return list;
  }

  // 4. Balanced JSON array containing object entries.
  const arrays = extractBalancedJsonArrays(cleaned);
  for (const arr of arrays) {
    if (
      arr.some((item) => item && typeof item === 'object' && !Array.isArray(item))
    ) {
      return arr;
    }
  }

  return null;
}

export function normalizeGeneratedCharacters(
  raw: unknown,
  opts: {
    count: number;
    existingNames?: string[];
  },
): GeneratedCharacterDraft[] | null {
  const list = extractCharactersList(raw);
  if (!list || list.length === 0) return null;

  const maxCount = Math.max(1, Math.min(12, Math.round(opts.count || 4)));
  const usedNames = new Set<string>(
    (opts.existingNames ?? [])
      .map((n) => n.trim().toLowerCase())
      .filter(Boolean),
  );

  const normalized: GeneratedCharacterDraft[] = [];

  for (let i = 0; i < list.length && normalized.length < maxCount; i += 1) {
    const item = list[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;

    const name = truncateText(rec.name, MAX_NAME_LEN);
    const roleTitle = truncateText(rec.roleTitle, MAX_ROLE_TITLE_LEN);
    const personality = truncateText(rec.personality, MAX_PERSONALITY_LEN);
    const secretGoal = truncateText(rec.secretGoal, MAX_SECRET_GOAL_LEN);

    // Filter out incomplete entries missing essential identity fields.
    if (!name || !roleTitle || !personality || !secretGoal) continue;

    const nameKey = name.toLowerCase();
    if (usedNames.has(nameKey)) continue;
    usedNames.add(nameKey);

    const flaw =
      truncateText(rec.flaw, MAX_FLAW_LEN) || '紧要关头常被私心与多疑反噬。';
    const startZone = normalizeZone(rec.startZone, 'campfire');
    const avatarColor = normalizeAvatarColor(rec.avatarColor, normalized.length);
    const glyph = pickGlyphFromName(name);

    normalized.push({
      name,
      roleTitle,
      avatarColor,
      glyph,
      personality,
      secretGoal,
      flaw,
      startZone,
    });
  }

  return normalized.length > 0 ? normalized : null;
}

export function buildCharacterGenPrompt(req: {
  count: number;
  theme?: string;
  existingNames?: string[];
}): string {
  const count = Math.max(1, Math.min(12, Math.round(req.count || 4)));
  const theme = req.theme?.trim();
  const avoidNames = (req.existingNames ?? [])
    .map((n) => n.trim())
    .filter(Boolean);

  const lines: string[] = [
    `你是暗黑废土孤岛社会实验游戏《荒岛四十天》的人物总策划。`,
    `请用中文原创生成 ${count} 名极具戏剧张力、人性复杂、彼此利益容易碰撞的荒岛幸存者角色。`,
    theme
      ? `【核心主题】所有人物必须紧扣主题「${theme}」，在身份、言谈气质、暗藏目标与致命弱点上体现鲜明特色。`
      : `【风格基调】废土孤岛、资源紧缺、黑曜石碑神秘低语、人前合作人后博弈，既有野心家也有隐忍潜伏者。`,
    avoidNames.length > 0
      ? `【禁止重名】绝对不要使用以下已有姓名：${avoidNames.slice(0, 40).join('、')}。`
      : `【姓名要求】人物之间姓名不可重复，2-4 个汉字（或贴合主题的简短代号），有记忆点。`,
    `【合法初始区域 startZone（仅限以下 7 个英文 ID 之一，请尽量分散分布）】`,
    `- campfire（营火广场：公开演讲、舆论与投票中心）`,
    `- shore（东岸渔礁：捕鱼与海岸漂流物）`,
    `- forest（北坡密林：伐木与隐秘密谈）`,
    `- spring（西谷淡泉：取水与平复心智）`,
    `- granary（公共粮仓：存粮与偷窃冲突高发地）`,
    `- obelisk（黑曜石碑：刻碑、预言与教义起源）`,
    `- cliff（南崖瞭望台：高危独处、眺望与密谋）`,
    `【字段要求】`,
    `- name：姓名（<= 12 字）`,
    `- roleTitle：废土身份/前职业头衔（<= 16 字，如“前船医”“黑市估价师”）`,
    `- personality：外在性格与处世风格（20-80 字，<= 120 字）`,
    `- secretGoal：不可告人的暗箱私密目标，能引发抢粮、结盟、传谣、立教或放逐冲突（20-80 字，<= 120 字）`,
    `- flaw：容易被他人利用的致命性格弱点（15-60 字，<= 100 字）`,
    `- startZone：上述 7 个合法区域 ID 之一`,
    `- avatarColor：暗色界面下清晰醒目的高对比 6 位十六进制颜色（如 #f59e0b、#38bdf8、#fb7185、#c084fc 等，尽量彼此区分）`,
    `请严格仅输出一个 JSON 对象，格式为 {"characters": [ ... ]}，不要输出任何额外解释或 Markdown 说明。`,
  ];

  return lines.join('\n');
}

export async function callAgyGenerateCharacters(
  req: AgyCharacterGenRequest,
): Promise<AgyCharacterGenResult> {
  const count = Math.max(1, Math.min(12, Math.round(req.count || 4)));
  const prompt = buildCharacterGenPrompt({
    count,
    theme: req.theme,
    existingNames: req.existingNames,
  });

  const accumulatedUsage = emptyUsage();
  const conversationIds: string[] = [];
  const timeoutSec = Math.max(
    20,
    Math.min(180, Math.round(req.timeoutSec ?? 90)),
  );
  const timeoutMs = (timeoutSec + 20) * 1000;

  let lastFailureReason = 'AI 人物生成失败';

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const args = [
      '--disable-slash-commands',
      '--model',
      req.modelId,
      '--output-format',
      'json',
      '--print-timeout',
      `${timeoutSec}s`,
    ];
    if (req.effort !== 'default' && !req.modelId.endsWith(`-${req.effort}`)) {
      args.push('--effort', req.effort);
    }
    if (attempt === 1) {
      args.push('--json-schema', CHARACTER_GEN_JSON_SCHEMA_STRING);
    }
    args.push('-p', prompt);

    let spawnRes: SpawnResult;
    try {
      spawnRes = await spawnAgy(args, { timeoutMs, signal: req.signal });
    } catch (err) {
      if (err instanceof AgyCallError) {
        err.usage = accumulatedUsage;
        err.conversationIds = conversationIds;
        throw err;
      }
      throw new AgyCallError(
        err instanceof Error ? err.message : String(err),
        { usage: accumulatedUsage, conversationIds },
      );
    }

    const envelopeObj = extractJsonObject(spawnRes.stdout);
    if (!envelopeObj) {
      const stderrText = stripAnsi(spawnRes.stderr || spawnRes.stdout).trim();
      lastFailureReason = `agy 人物生成输出非 JSON (exit=${spawnRes.code}): ${stderrText.slice(0, 180)}`;
      accumulatedUsage.calls += 1;
      if (spawnRes.code !== 0) {
        throw new AgyCallError(lastFailureReason, {
          usage: accumulatedUsage,
          conversationIds,
        });
      }
      continue;
    }

    const envelope = envelopeObj as unknown as AgyJsonOutput;
    if (envelope.conversation_id) {
      conversationIds.push(envelope.conversation_id);
    }
    addUsage(accumulatedUsage, parseAgyUsage(envelope));

    const normalizedStatus = envelope.status?.toLowerCase();
    if (
      spawnRes.code !== 0 ||
      (normalizedStatus &&
        normalizedStatus !== 'success' &&
        normalizedStatus !== 'completed' &&
        normalizedStatus !== 'ok')
    ) {
      const errMsg =
        envelope.error ||
        stripAnsi(spawnRes.stderr).trim() ||
        `agy 人物生成返回异常状态: ${envelope.status ?? `exit ${spawnRes.code}`}`;
      throw new AgyCallError(errMsg, {
        usage: accumulatedUsage,
        conversationIds,
      });
    }

    const payload = envelope.structured_output ?? envelope.response;
    const characters = normalizeGeneratedCharacters(payload, {
      count,
      existingNames: req.existingNames,
    });
    if (characters && characters.length > 0) {
      return {
        characters,
        usage: accumulatedUsage,
        conversationId: conversationIds[conversationIds.length - 1],
        extraConversationIds: conversationIds.slice(0, -1),
      };
    }

    lastFailureReason = `无法解析 AI 生成的合法人物列表（第 ${attempt + 1} 次尝试）`;
  }

  throw new AgyCallError(lastFailureReason, {
    usage: accumulatedUsage,
    conversationIds,
  });
}
