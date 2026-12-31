import type {
  AgyModelsResponse,
  CharacterProfile,
  ChronicleSaga,
  DayEvent,
  EffortLevel,
  FateDilemma,
  GameConfig,
  GameRun,
  GenderType,
  GodIntervention,
  GodInterventionType,
  LegendEntry,
  RunStatus,
  RunSummary,
  SSEEvent,
  TokenUsage,
  ZoneId,
} from '../shared/types.js';
import type { IslandZoneDef } from '../shared/island.js';
import type {
  GodInterventionMeta,
  ScenarioPreset,
  VillagerArchetype,
} from '../shared/presets.js';

export interface PresetsResponse {
  scenarios: ScenarioPreset[];
  archetypes: VillagerArchetype[];
  interventions: GodInterventionMeta[];
  zones: IslandZoneDef[];
}

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (!res.ok) {
    let msg = `请求失败 (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string; message?: string };
      if (body.error) msg = body.error;
      else if (body.message) msg = body.message;
    } catch {
      // ignore parse failure
    }
    throw new ApiError(msg, res.status);
  }

  return (await res.json()) as T;
}

export function fetchModels(refresh = false): Promise<AgyModelsResponse> {
  const suffix = refresh ? '?refresh=1' : '';
  return requestJson<AgyModelsResponse>(`/api/models${suffix}`);
}

export function fetchPresets(): Promise<PresetsResponse> {
  return requestJson<PresetsResponse>('/api/presets');
}

export interface CharacterCreateInput {
  name: string;
  roleTitle: string;
  gender?: GenderType;
  faction?: string;
  backstory?: string;
  personality: string;
  secretGoal: string;
  flaw: string;
  startZone: ZoneId;
  avatarColor?: string;
}

export type CharacterUpdateInput = Partial<CharacterCreateInput>;

export interface GenerateCharactersInput {
  count?: number;
  theme?: string;
  modelId?: string;
  effort?: EffortLevel;
  saveToVault?: boolean;
}

export interface GenerateCharactersResponse {
  characters: CharacterProfile[];
  vault: CharacterProfile[];
  usage: TokenUsage;
}

export async function fetchCharacters(): Promise<CharacterProfile[]> {
  const data = await requestJson<{ characters: CharacterProfile[] }>(
    '/api/characters',
  );
  return data.characters;
}

export function createCharacter(
  input: CharacterCreateInput,
): Promise<{ character: CharacterProfile; characters: CharacterProfile[] }> {
  return requestJson<{
    character: CharacterProfile;
    characters: CharacterProfile[];
  }>('/api/characters', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateCharacter(
  id: string,
  patch: CharacterUpdateInput,
): Promise<{ character: CharacterProfile; characters: CharacterProfile[] }> {
  return requestJson<{
    character: CharacterProfile;
    characters: CharacterProfile[];
  }>(`/api/characters/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
}

export function deleteCharacter(
  id: string,
): Promise<{ ok: boolean; characters: CharacterProfile[] }> {
  return requestJson<{ ok: boolean; characters: CharacterProfile[] }>(
    `/api/characters/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  );
}

export function generateCharacters(
  input: GenerateCharactersInput,
): Promise<GenerateCharactersResponse> {
  return requestJson<GenerateCharactersResponse>('/api/characters/generate', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function fetchRuns(): Promise<RunSummary[]> {
  const data = await requestJson<{ runs: RunSummary[] }>('/api/runs');
  return data.runs;
}

export async function createRun(config: Partial<GameConfig>): Promise<GameRun> {
  const data = await requestJson<{ run: GameRun }>('/api/runs', {
    method: 'POST',
    body: JSON.stringify(config),
  });
  return data.run;
}

export async function fetchRun(id: string): Promise<GameRun> {
  const data = await requestJson<{ run: GameRun }>(
    `/api/runs/${encodeURIComponent(id)}`,
  );
  return data.run;
}

export function deleteRun(id: string): Promise<{ ok: boolean }> {
  return requestJson<{ ok: boolean }>(`/api/runs/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function stepRun(id: string): Promise<{ ok: boolean; status: RunStatus }> {
  return requestJson<{ ok: boolean; status: RunStatus }>(
    `/api/runs/${encodeURIComponent(id)}/step`,
    { method: 'POST' },
  );
}

export function startRun(id: string): Promise<{ ok: boolean; status: RunStatus }> {
  return requestJson<{ ok: boolean; status: RunStatus }>(
    `/api/runs/${encodeURIComponent(id)}/start`,
    { method: 'POST' },
  );
}

export function pauseRun(
  id: string,
  abort = false,
): Promise<{ ok: boolean; status: RunStatus }> {
  const suffix = abort ? '?abort=1' : '';
  return requestJson<{ ok: boolean; status: RunStatus }>(
    `/api/runs/${encodeURIComponent(id)}/pause${suffix}`,
    { method: 'POST' },
  );
}

export function updateRunPace(
  id: string,
  payload: { dayDelayMs?: number; pauseOnDilemma?: boolean },
): Promise<{
  ok: boolean;
  dayDelayMs: number;
  pauseOnDilemma: boolean;
  nextDayAt: number | null;
}> {
  return requestJson(`/api/runs/${encodeURIComponent(id)}/pace`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function queueIntervention(
  id: string,
  payload: {
    type: GodInterventionType;
    targetVillagerId?: string;
    customText?: string;
  },
): Promise<{
  ok: boolean;
  intervention: GodIntervention;
  pendingInterventions: GodIntervention[];
}> {
  return requestJson(
    `/api/runs/${encodeURIComponent(id)}/intervene`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

export function cancelIntervention(
  id: string,
  interventionId: string,
): Promise<{ ok: boolean; pendingInterventions: GodIntervention[] }> {
  return requestJson(
    `/api/runs/${encodeURIComponent(id)}/intervene/${encodeURIComponent(interventionId)}`,
    { method: 'DELETE' },
  );
}

export function resolveDilemma(
  id: string,
  dilemmaId: string,
  optionId: string,
): Promise<{
  ok: boolean;
  dilemma: FateDilemma;
  events: DayEvent[];
  legend?: LegendEntry;
  run: GameRun;
}> {
  return requestJson(`/api/runs/${encodeURIComponent(id)}/dilemma`, {
    method: 'POST',
    body: JSON.stringify({ dilemmaId, optionId }),
  });
}

export function generateChronicle(
  id: string,
  opts?: { modelId?: string; effort?: EffortLevel },
): Promise<{
  ok: boolean;
  saga: ChronicleSaga;
  usage: TokenUsage;
  run: GameRun;
}> {
  return requestJson(`/api/runs/${encodeURIComponent(id)}/chronicle`, {
    method: 'POST',
    body: JSON.stringify(opts ?? {}),
  });
}

export function getExportRunUrl(id: string): string {
  return `/api/runs/${encodeURIComponent(id)}/export`;
}

export interface RunStreamHandlers {
  onEvent: (event: SSEEvent) => void;
  onConnectionChange?: (state: 'connecting' | 'open' | 'reconnecting') => void;
}

export function subscribeRunEvents(
  runId: string,
  handlers: RunStreamHandlers,
): () => void {
  let closed = false;
  let source: EventSource | null = null;
  let reconnectTimer: number | null = null;
  let retryDelay = 1000;

  const connect = () => {
    if (closed) return;
    handlers.onConnectionChange?.(source ? 'reconnecting' : 'connecting');

    const es = new EventSource(`/api/runs/${encodeURIComponent(runId)}/events`);
    source = es;

    es.onopen = () => {
      retryDelay = 1000;
      handlers.onConnectionChange?.('open');
    };

    es.onmessage = (msg) => {
      if (!msg.data) return;
      try {
        const parsed = JSON.parse(msg.data) as SSEEvent;
        handlers.onEvent(parsed);
      } catch {
        // ignore malformed heartbeat or frame
      }
    };

    es.onerror = () => {
      es.close();
      if (closed) return;
      handlers.onConnectionChange?.('reconnecting');
      const delay = retryDelay;
      retryDelay = Math.min(retryDelay * 1.8, 10000);
      reconnectTimer = window.setTimeout(connect, delay);
    };
  };

  connect();

  return () => {
    closed = true;
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (source) {
      source.close();
      source = null;
    }
  };
}
