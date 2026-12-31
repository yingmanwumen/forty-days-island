import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AgyModelFamily,
  CharacterProfile,
  EffortLevel,
  GenderType,
  RosterSlotConfig,
  ZoneId,
} from '../../shared/types.js';
import { ISLAND_ZONES, ZONE_MAP } from '../../shared/island.js';
import { WORLD_LORE } from '../../shared/lore.js';
import type { VillagerArchetype } from '../../shared/presets.js';
import {
  createCharacter,
  deleteCharacter,
  fetchCharacters,
  generateCharacters,
  updateCharacter,
} from '../api.js';
import { EFFORT_LABELS, formatTokens, shortModelLabel } from '../utils.js';

const MIN_SQUAD = 4;
const MAX_SQUAD = 12;
const DEFAULT_SQUAD_SIZE = 6;

const AI_THEME_CHIPS = ['废土拾荒', '全员影帝', '狂热邪教', '古风江湖'] as const;
const AI_COUNT_OPTIONS = [1, 3, 6] as const;

const AVATAR_SWATCHES = [
  '#d9622b',
  '#f59e0b',
  '#38bdf8',
  '#c084fc',
  '#34d399',
  '#fb7185',
  '#60a5fa',
  '#4ade80',
  '#ef4444',
  '#14b8a6',
] as const;

const DRAG_MIME = 'application/x-island-roster';

interface SquadMember extends RosterSlotConfig {
  uid: string;
  modelFamily?: string;
}

type DragPayload =
  | { source: 'squad'; index: number; uid: string }
  | { source: 'vault'; characterId: string };

type DropTarget =
  | { kind: 'slot'; index: number }
  | { kind: 'append' };

type VaultFilter = 'all' | 'ai' | 'custom' | 'builtin';

interface CharacterFormDraft {
  editingId: string | null;
  name: string;
  roleTitle: string;
  gender: GenderType;
  faction: string;
  backstory: string;
  startZone: ZoneId;
  personality: string;
  secretGoal: string;
  flaw: string;
  avatarColor: string;
  addToSquad: boolean;
}

const GENDER_OPTIONS: GenderType[] = ['女', '男', '非二元'];

function genderBadge(gender?: GenderType): { symbol: string; cls: string } | null {
  if (gender === '男') return { symbol: '♂', cls: 'gender-m' };
  if (gender === '女') return { symbol: '♀', cls: 'gender-f' };
  if (gender === '非二元') return { symbol: '⚧', cls: 'gender-nb' };
  return null;
}

export interface SquadBuilderProps {
  archetypes: VillagerArchetype[];
  families: AgyModelFamily[];
  defaultFamily: string;
  defaultModelId: string;
  defaultEffort: EffortLevel;
  onRosterChange: (roster: RosterSlotConfig[]) => void;
}

let uidCounter = 1;
function nextUid(): string {
  uidCounter += 1;
  return `slot-${uidCounter}-${Math.random().toString(36).slice(2, 6)}`;
}

function deriveGlyph(name: string, fallback?: string): string {
  const trimmed = name.trim();
  if (!trimmed) return fallback || '岛';
  if (/^[a-zA-Z0-9\s_-]+$/.test(trimmed)) {
    return trimmed[0].toUpperCase();
  }
  return trimmed.slice(-1);
}

function archetypesToBuiltins(archetypes: VillagerArchetype[]): CharacterProfile[] {
  return archetypes.map((arch, i) => ({
    id: `builtin-${String(i + 1).padStart(2, '0')}`,
    name: arch.name,
    roleTitle: arch.roleTitle,
    gender: arch.gender,
    faction: arch.faction,
    backstory: arch.backstory,
    avatarColor: arch.avatarColor,
    glyph: arch.glyph || deriveGlyph(arch.name),
    personality: arch.personality,
    secretGoal: arch.secretGoal,
    flaw: arch.flaw,
    startZone: arch.startZone,
    origin: 'builtin',
  }));
}

function profileToMember(profile: CharacterProfile): SquadMember {
  return {
    uid: nextUid(),
    characterId: profile.id,
    name: profile.name,
    roleTitle: profile.roleTitle,
    gender: profile.gender,
    faction: profile.faction,
    backstory: profile.backstory,
    avatarColor: profile.avatarColor,
    glyph: profile.glyph || deriveGlyph(profile.name),
    personality: profile.personality,
    secretGoal: profile.secretGoal,
    flaw: profile.flaw,
    startZone: ZONE_MAP[profile.startZone] ? profile.startZone : 'campfire',
  };
}

function memberToRosterSlot(m: SquadMember): RosterSlotConfig {
  const name = m.name.trim() || '无名幸存者';
  return {
    characterId: m.characterId,
    name,
    roleTitle: m.roleTitle.trim() || '孤岛漂流者',
    gender: m.gender,
    faction: m.faction?.trim() || undefined,
    backstory: m.backstory?.trim() || undefined,
    avatarColor: m.avatarColor || '#d9622b',
    glyph: deriveGlyph(name, m.glyph),
    personality: m.personality.trim() || '沉默谨慎，在废土边缘艰难求生。',
    secretGoal: m.secretGoal.trim() || '不惜代价活到第四十天。',
    flaw: m.flaw.trim() || '在绝境中容易猜疑同伴。',
    startZone: ZONE_MAP[m.startZone] ? m.startZone : 'campfire',
    modelId: m.modelId || undefined,
    effort: m.modelId ? m.effort : undefined,
  };
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildInitialSquad(
  characters: CharacterProfile[],
  size = DEFAULT_SQUAD_SIZE,
): SquadMember[] {
  const target = Math.max(MIN_SQUAD, Math.min(MAX_SQUAD, size, characters.length));
  const customOrAi = characters.filter((c) => c.origin !== 'builtin');
  const builtins = shuffleArray(characters.filter((c) => c.origin === 'builtin'));

  const picked: CharacterProfile[] = [];
  for (const c of customOrAi) {
    if (picked.length >= target) break;
    picked.push(c);
  }
  for (const b of builtins) {
    if (picked.length >= target) break;
    picked.push(b);
  }
  return picked.map(profileToMember);
}

function emptyCharacterDraft(colorIndex = 0): CharacterFormDraft {
  return {
    editingId: null,
    name: '',
    roleTitle: '',
    gender: colorIndex % 2 === 0 ? '女' : '男',
    faction: WORLD_LORE.factions[colorIndex % WORLD_LORE.factions.length]?.name ?? '',
    backstory: '',
    startZone: 'campfire',
    personality: '',
    secretGoal: '',
    flaw: '',
    avatarColor: AVATAR_SWATCHES[colorIndex % AVATAR_SWATCHES.length],
    addToSquad: true,
  };
}

function originMeta(origin: CharacterProfile['origin']): {
  label: string;
  className: string;
} {
  switch (origin) {
    case 'ai':
      return { label: 'AI 造人', className: 'origin-stamp-ai' };
    case 'custom':
      return { label: '自建', className: 'origin-stamp-custom' };
    default:
      return { label: '内置', className: 'origin-stamp-builtin' };
  }
}

export function SquadBuilder({
  archetypes,
  families,
  defaultFamily,
  defaultModelId,
  defaultEffort,
  onRosterChange,
}: SquadBuilderProps) {
  const fallbackBuiltins = useMemo(
    () => archetypesToBuiltins(archetypes),
    [archetypes],
  );

  const [vault, setVault] = useState<CharacterProfile[]>(() => fallbackBuiltins);
  const [vaultLoading, setVaultLoading] = useState<boolean>(true);
  const [vaultNotice, setVaultNotice] = useState<string | null>(null);

  const [squad, setSquad] = useState<SquadMember[]>(() =>
    buildInitialSquad(fallbackBuiltins, DEFAULT_SQUAD_SIZE),
  );
  const userTouchedSquadRef = useRef(false);

  // Expanded inline editor in Active Squad
  const [expandedUid, setExpandedUid] = useState<string | null>(null);

  // Drag & Drop state
  const dragRef = useRef<DragPayload | null>(null);
  const [dragging, setDragging] = useState<DragPayload | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);

  // AI Forge state
  const [aiOpen, setAiOpen] = useState<boolean>(true);
  const [aiCount, setAiCount] = useState<number>(3);
  const [aiTheme, setAiTheme] = useState<string>('');
  const [aiAutoFill, setAiAutoFill] = useState<boolean>(true);
  const [aiGenerating, setAiGenerating] = useState<boolean>(false);
  const [aiFeedback, setAiFeedback] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  // Vault filter & manual create/edit form
  const [vaultFilter, setVaultFilter] = useState<VaultFilter>('all');
  const [formOpen, setFormOpen] = useState<boolean>(false);
  const [formDraft, setFormDraft] = useState<CharacterFormDraft>(() =>
    emptyCharacterDraft(0),
  );
  const [formSaving, setFormSaving] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Vault delete confirmation
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingCharId, setDeletingCharId] = useState<string | null>(null);

  // Emit RosterSlotConfig[] to Lobby whenever squad changes
  useEffect(() => {
    onRosterChange(squad.map(memberToRosterSlot));
  }, [squad, onRosterChange]);

  // Load persisted character vault from backend
  useEffect(() => {
    let cancelled = false;
    setVaultLoading(true);
    setVaultNotice(null);

    fetchCharacters()
      .then((characters) => {
        if (cancelled) return;
        if (characters.length > 0) {
          setVault(characters);
          if (!userTouchedSquadRef.current) {
            setSquad(buildInitialSquad(characters, DEFAULT_SQUAD_SIZE));
          }
        }
      })
      .catch(() => {
        if (cancelled) return;
        setVault(fallbackBuiltins);
        setVaultNotice('人物仓库接口暂未连通，已自动降级为内置 12 名档案。');
      })
      .finally(() => {
        if (!cancelled) setVaultLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [fallbackBuiltins]);

  const mutateSquad = useCallback(
    (updater: (prev: SquadMember[]) => SquadMember[]) => {
      userTouchedSquadRef.current = true;
      setSquad(updater);
    },
    [],
  );

  // Map characterId -> 0-based index in squad
  const squadIndexByCharId = useMemo(() => {
    const map = new Map<string, number>();
    squad.forEach((m, idx) => {
      if (m.characterId) map.set(m.characterId, idx);
    });
    return map;
  }, [squad]);

  const unusedVaultChars = useMemo(
    () => vault.filter((c) => !squadIndexByCharId.has(c.id)),
    [vault, squadIndexByCharId],
  );

  const vaultById = useMemo(() => {
    const map = new Map<string, CharacterProfile>();
    vault.forEach((c) => map.set(c.id, c));
    return map;
  }, [vault]);

  const originCounts = useMemo(() => {
    const counts = { all: vault.length, ai: 0, custom: 0, builtin: 0 };
    for (const c of vault) {
      counts[c.origin] += 1;
    }
    return counts;
  }, [vault]);

  const filteredVault = useMemo(() => {
    if (vaultFilter === 'all') return vault;
    return vault.filter((c) => c.origin === vaultFilter);
  }, [vault, vaultFilter]);

  // --- Squad Toolbar Actions ---
  const handleAddSeat = () => {
    if (squad.length >= MAX_SQUAD || unusedVaultChars.length === 0) return;
    const pick =
      unusedVaultChars[Math.floor(Math.random() * unusedVaultChars.length)];
    mutateSquad((prev) =>
      prev.length >= MAX_SQUAD ? prev : [...prev, profileToMember(pick)],
    );
  };

  const handleRemoveLastSeat = () => {
    if (squad.length <= MIN_SQUAD) return;
    mutateSquad((prev) => {
      if (prev.length <= MIN_SQUAD) return prev;
      const removed = prev[prev.length - 1];
      if (removed && expandedUid === removed.uid) {
        setExpandedUid(null);
      }
      return prev.slice(0, -1);
    });
  };

  const handleRandomDraw = () => {
    if (vault.length === 0) return;
    const target = Math.max(MIN_SQUAD, Math.min(MAX_SQUAD, squad.length, vault.length));
    const shuffled = shuffleArray(vault).slice(0, target);
    setExpandedUid(null);
    mutateSquad(() => shuffled.map(profileToMember));
  };

  const handleShuffleOrder = () => {
    if (squad.length < 2) return;
    mutateSquad((prev) => {
      const prevIds = prev.map((m) => m.uid).join(',');
      let candidate = shuffleArray(prev);
      for (let attempt = 0; attempt < 3; attempt++) {
        if (candidate.map((m) => m.uid).join(',') !== prevIds) break;
        candidate = shuffleArray(prev);
      }
      return candidate;
    });
  };

  // --- Squad Card Quick Actions ---
  const handleMoveSlot = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= squad.length) return;
    mutateSquad((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(nextIdx, 0, moved);
      return next;
    });
  };

  const handleRandomReplaceSlot = (index: number) => {
    if (unusedVaultChars.length === 0) return;
    const pick =
      unusedVaultChars[Math.floor(Math.random() * unusedVaultChars.length)];
    mutateSquad((prev) => {
      const next = [...prev];
      const old = next[index];
      if (old && expandedUid === old.uid) setExpandedUid(null);
      next[index] = profileToMember(pick);
      return next;
    });
  };

  const handleRemoveSlot = (index: number) => {
    if (squad.length <= MIN_SQUAD) return;
    mutateSquad((prev) => {
      if (prev.length <= MIN_SQUAD) return prev;
      const removed = prev[index];
      if (removed && expandedUid === removed.uid) setExpandedUid(null);
      return prev.filter((_, i) => i !== index);
    });
  };

  const handleUpdateSlot = (uid: string, patch: Partial<SquadMember>) => {
    mutateSquad((prev) =>
      prev.map((m) => {
        if (m.uid !== uid) return m;
        const merged = { ...m, ...patch };
        if (patch.name !== undefined) {
          merged.glyph = deriveGlyph(patch.name, m.glyph);
        }
        return merged;
      }),
    );
  };

  const handleResetSlot = (member: SquadMember) => {
    const orig = member.characterId ? vaultById.get(member.characterId) : undefined;
    mutateSquad((prev) =>
      prev.map((m) => {
        if (m.uid !== member.uid) return m;
        if (orig) {
          return {
            ...m,
            name: orig.name,
            roleTitle: orig.roleTitle,
            gender: orig.gender,
            faction: orig.faction,
            backstory: orig.backstory,
            avatarColor: orig.avatarColor,
            glyph: orig.glyph || deriveGlyph(orig.name),
            personality: orig.personality,
            secretGoal: orig.secretGoal,
            flaw: orig.flaw,
            startZone: orig.startZone,
            modelFamily: undefined,
            modelId: undefined,
            effort: undefined,
          };
        }
        return {
          ...m,
          modelFamily: undefined,
          modelId: undefined,
          effort: undefined,
        };
      }),
    );
  };

  const handleAddFromVault = (profile: CharacterProfile) => {
    if (squadIndexByCharId.has(profile.id)) return;
    if (squad.length >= MAX_SQUAD) return;
    mutateSquad((prev) => {
      if (prev.length >= MAX_SQUAD) return prev;
      if (prev.some((m) => m.characterId === profile.id)) return prev;
      return [...prev, profileToMember(profile)];
    });
  };

  // --- HTML5 Drag & Drop ---
  const clearDragState = () => {
    dragRef.current = null;
    setDragging(null);
    setDropTarget(null);
  };

  const parseDragPayload = (e: React.DragEvent): DragPayload | null => {
    if (dragRef.current) return dragRef.current;
    try {
      const raw =
        e.dataTransfer.getData(DRAG_MIME) ||
        e.dataTransfer.getData('text/plain');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as DragPayload;
      if (parsed && (parsed.source === 'squad' || parsed.source === 'vault')) {
        return parsed;
      }
    } catch {
      // ignore invalid drag data
    }
    return null;
  };

  const handleSquadDragStart = (
    e: React.DragEvent,
    index: number,
    uid: string,
  ) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, button')) {
      e.preventDefault();
      return;
    }
    const payload: DragPayload = { source: 'squad', index, uid };
    dragRef.current = payload;
    setDragging(payload);
    e.dataTransfer.effectAllowed = 'move';
    const serialized = JSON.stringify(payload);
    e.dataTransfer.setData(DRAG_MIME, serialized);
    e.dataTransfer.setData('text/plain', serialized);
  };

  const handleVaultDragStart = (e: React.DragEvent, characterId: string) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, textarea, select')) {
      e.preventDefault();
      return;
    }
    const payload: DragPayload = { source: 'vault', characterId };
    dragRef.current = payload;
    setDragging(payload);
    e.dataTransfer.effectAllowed = 'copyMove';
    const serialized = JSON.stringify(payload);
    e.dataTransfer.setData(DRAG_MIME, serialized);
    e.dataTransfer.setData('text/plain', serialized);
  };

  const handleSlotDragOver = (e: React.DragEvent, targetIndex: number) => {
    e.preventDefault();
    const payload = dragRef.current;
    e.dataTransfer.dropEffect = payload?.source === 'vault' ? 'copy' : 'move';
    if (dropTarget?.kind !== 'slot' || dropTarget.index !== targetIndex) {
      setDropTarget({ kind: 'slot', index: targetIndex });
    }
  };

  const handleSlotDragLeave = (e: React.DragEvent, targetIndex: number) => {
    const related = e.relatedTarget as Node | null;
    if (related && e.currentTarget.contains(related)) return;
    setDropTarget((cur) =>
      cur?.kind === 'slot' && cur.index === targetIndex ? null : cur,
    );
  };

  const handleSlotDrop = (e: React.DragEvent, targetIndex: number) => {
    e.preventDefault();
    const payload = parseDragPayload(e);
    clearDragState();
    if (!payload) return;

    if (payload.source === 'squad') {
      const fromIndex = payload.index;
      if (fromIndex === targetIndex) return;
      mutateSquad((prev) => {
        if (fromIndex < 0 || fromIndex >= prev.length) return prev;
        if (targetIndex < 0 || targetIndex >= prev.length) return prev;
        const next = [...prev];
        const [moved] = next.splice(fromIndex, 1);
        next.splice(targetIndex, 0, moved);
        return next;
      });
      return;
    }

    if (payload.source === 'vault') {
      const profile = vaultById.get(payload.characterId);
      if (!profile) return;
      mutateSquad((prev) => {
        if (targetIndex < 0 || targetIndex >= prev.length) return prev;
        const existingIdx = prev.findIndex(
          (m) => m.characterId === profile.id,
        );
        const next = [...prev];
        if (existingIdx !== -1) {
          if (existingIdx === targetIndex) return prev;
          const temp = next[existingIdx];
          next[existingIdx] = next[targetIndex];
          next[targetIndex] = temp;
          return next;
        }
        const replaced = next[targetIndex];
        if (replaced && expandedUid === replaced.uid) {
          setExpandedUid(null);
        }
        next[targetIndex] = profileToMember(profile);
        return next;
      });
    }
  };

  const handleAppendDragOver = (e: React.DragEvent) => {
    if (squad.length >= MAX_SQUAD) return;
    e.preventDefault();
    const payload = dragRef.current;
    e.dataTransfer.dropEffect = payload?.source === 'vault' ? 'copy' : 'move';
    if (dropTarget?.kind !== 'append') {
      setDropTarget({ kind: 'append' });
    }
  };

  const handleAppendDragLeave = (e: React.DragEvent) => {
    const related = e.relatedTarget as Node | null;
    if (related && e.currentTarget.contains(related)) return;
    setDropTarget((cur) => (cur?.kind === 'append' ? null : cur));
  };

  const handleAppendDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const payload = parseDragPayload(e);
    clearDragState();
    if (!payload) return;

    if (payload.source === 'squad') {
      mutateSquad((prev) => {
        if (payload.index < 0 || payload.index >= prev.length - 1) return prev;
        const next = [...prev];
        const [moved] = next.splice(payload.index, 1);
        next.push(moved);
        return next;
      });
      return;
    }

    if (payload.source === 'vault') {
      const profile = vaultById.get(payload.characterId);
      if (!profile) return;
      mutateSquad((prev) => {
        const existingIdx = prev.findIndex(
          (m) => m.characterId === profile.id,
        );
        if (existingIdx !== -1) {
          const next = [...prev];
          const [moved] = next.splice(existingIdx, 1);
          next.push(moved);
          return next;
        }
        if (prev.length >= MAX_SQUAD) return prev;
        return [...prev, profileToMember(profile)];
      });
    }
  };

  // --- AI Random Character Generation ---
  const handleAiGenerate = async () => {
    if (aiGenerating || !defaultModelId) return;
    setAiGenerating(true);
    setAiError(null);
    setAiFeedback(null);

    try {
      const resp = await generateCharacters({
        count: aiCount,
        theme: aiTheme.trim() || undefined,
        modelId: defaultModelId,
        effort: defaultEffort,
        saveToVault: true,
      });

      if (resp.vault && resp.vault.length > 0) {
        setVault(resp.vault);
      } else if (resp.characters.length > 0) {
        setVault((prev) => [...resp.characters, ...prev]);
      }

      if (aiAutoFill && resp.characters.length > 0) {
        mutateSquad((prev) => {
          const newMembers = resp.characters
            .slice(0, MAX_SQUAD)
            .map(profileToMember);
          const newIds = new Set(
            newMembers.map((m) => m.characterId).filter(Boolean),
          );
          const targetLen = Math.min(
            MAX_SQUAD,
            Math.max(MIN_SQUAD, prev.length, newMembers.length),
          );
          const keepTail = prev
            .filter((m) => !m.characterId || !newIds.has(m.characterId))
            .slice(0, Math.max(0, targetLen - newMembers.length));
          return [...newMembers, ...keepTail];
        });
      }

      const tokenText = resp.usage?.totalTokens
        ? ` · 消耗 ${formatTokens(resp.usage.totalTokens)} Token`
        : '';
      setAiFeedback(
        `已生成 ${resp.characters.length} 名荒岛角色并存入人物仓库${
          aiAutoFill ? '（已填入当前编队）' : ''
        }${tokenText}`,
      );
      setVaultNotice(null);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI 造人调用失败');
    } finally {
      setAiGenerating(false);
    }
  };

  // --- Vault Manual Create / Edit / Delete ---
  const openCreateForm = () => {
    setFormError(null);
    setFormDraft(emptyCharacterDraft(vault.length));
    setFormOpen((v) => (formDraft.editingId ? true : !v));
  };

  const openEditForm = (profile: CharacterProfile) => {
    setFormError(null);
    setFormDraft({
      editingId: profile.id,
      name: profile.name,
      roleTitle: profile.roleTitle,
      gender: profile.gender ?? '女',
      faction: profile.faction ?? '',
      backstory: profile.backstory ?? '',
      startZone: profile.startZone,
      personality: profile.personality,
      secretGoal: profile.secretGoal,
      flaw: profile.flaw,
      avatarColor: profile.avatarColor,
      addToSquad: false,
    });
    setFormOpen(true);
  };

  const handleSaveCharacterForm = async () => {
    const name = formDraft.name.trim();
    const roleTitle = formDraft.roleTitle.trim();
    const personality = formDraft.personality.trim();
    const secretGoal = formDraft.secretGoal.trim();
    const flaw = formDraft.flaw.trim();

    if (!name) {
      setFormError('请填写人物姓名（最多 12 字）。');
      return;
    }
    if (!roleTitle) {
      setFormError('请填写身份头衔（如：前焊工、落魄医生）。');
      return;
    }
    if (!personality || !secretGoal) {
      setFormError('请填写性格特征与暗中执念，帮助 AI 演活该角色。');
      return;
    }

    setFormSaving(true);
    setFormError(null);

    try {
      const payload = {
        name,
        roleTitle,
        gender: formDraft.gender,
        faction: formDraft.faction.trim() || undefined,
        backstory: formDraft.backstory.trim() || undefined,
        startZone: formDraft.startZone,
        personality,
        secretGoal,
        flaw: flaw || '在绝境中容易怀疑身边最亲近的人。',
        avatarColor: formDraft.avatarColor,
      };

      if (formDraft.editingId) {
        const resp = await updateCharacter(formDraft.editingId, payload);
        setVault(resp.characters);
        // Sync updated vault fields into squad if present
        setSquad((prev) =>
          prev.map((m) =>
            m.characterId === resp.character.id
              ? {
                  ...m,
                  name: resp.character.name,
                  roleTitle: resp.character.roleTitle,
                  gender: resp.character.gender,
                  faction: resp.character.faction,
                  backstory: resp.character.backstory,
                  startZone: resp.character.startZone,
                  personality: resp.character.personality,
                  secretGoal: resp.character.secretGoal,
                  flaw: resp.character.flaw,
                  avatarColor: resp.character.avatarColor,
                  glyph: resp.character.glyph,
                }
              : m,
          ),
        );
      } else {
        const resp = await createCharacter(payload);
        setVault(resp.characters);
        if (formDraft.addToSquad && squad.length < MAX_SQUAD) {
          mutateSquad((prev) =>
            prev.length >= MAX_SQUAD
              ? prev
              : [...prev, profileToMember(resp.character)],
          );
        }
      }

      setFormOpen(false);
      setFormDraft(emptyCharacterDraft(vault.length + 1));
      setVaultNotice(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : '保存角色失败');
    } finally {
      setFormSaving(false);
    }
  };

  const handleDeleteVaultChar = async (id: string) => {
    setDeletingCharId(id);
    try {
      const resp = await deleteCharacter(id);
      setVault(resp.characters);
      setConfirmDeleteId(null);
      // Detach characterId from squad if currently deployed so squad stays valid (>=4)
      setSquad((prev) =>
        prev.map((m) =>
          m.characterId === id ? { ...m, characterId: undefined } : m,
        ),
      );
    } catch (err) {
      setVaultNotice(err instanceof Error ? err.message : '删除人物失败');
    } finally {
      setDeletingCharId(null);
    }
  };

  const isSlotCustomized = (m: SquadMember): boolean => {
    if (m.modelId) return true;
    const orig = m.characterId ? vaultById.get(m.characterId) : undefined;
    if (!orig) return false;
    return (
      m.name !== orig.name ||
      m.roleTitle !== orig.roleTitle ||
      m.gender !== orig.gender ||
      (m.faction ?? '') !== (orig.faction ?? '') ||
      (m.backstory ?? '') !== (orig.backstory ?? '') ||
      m.startZone !== orig.startZone ||
      m.personality !== orig.personality ||
      m.secretGoal !== orig.secretGoal ||
      m.flaw !== orig.flaw
    );
  };

  return (
    <div className="squad-builder">
      {/* =======================================================
          UPPER HALF: ACTIVE SQUAD (4–12 SLOTS)
          ======================================================= */}
      <div className="squad-section">
        <div className="squad-head">
          <div className="squad-title-group">
            <span className="squad-kicker">ACTIVE SQUAD</span>
            <h3 className="squad-heading">本次投放编队</h3>
            <span className="squad-count-pill num">
              {squad.length} / {MAX_SQUAD} 人
            </span>
          </div>

          <div className="squad-toolbar">
            <div className="squad-stepper-group" aria-label="编队人数增减">
              <button
                type="button"
                className="btn-stepper squad-step-btn"
                aria-label="减少末尾席位"
                title="移除末尾席位（最少 4 人）"
                disabled={squad.length <= MIN_SQUAD}
                onClick={handleRemoveLastSeat}
              >
                −
              </button>
              <button
                type="button"
                className="btn-stepper squad-step-btn"
                aria-label="增加席位"
                title="从人物仓库随机补位 1 人（最多 12 人）"
                disabled={
                  squad.length >= MAX_SQUAD || unusedVaultChars.length === 0
                }
                onClick={handleAddSeat}
              >
                +
              </button>
            </div>

            <button
              type="button"
              className="btn-secondary btn-compact"
              onClick={handleRandomDraw}
              title="从当前人物仓库随机洗牌抽满编队"
            >
              🎲 随机抽队
            </button>

            <button
              type="button"
              className="btn-secondary btn-compact"
              onClick={handleShuffleOrder}
              title="随机打乱当前编队顺序"
            >
              🔀 洗牌排序
            </button>

            <button
              type="button"
              className={`btn-accent-outline btn-compact${aiOpen ? ' active' : ''}`}
              onClick={() => setAiOpen((v) => !v)}
              aria-expanded={aiOpen}
            >
              ✨ AI 随机造人
            </button>
          </div>
        </div>

        {/* AI Random Character Generator Strip */}
        {aiOpen && (
          <div className="ai-forge-bar">
            <div className="ai-forge-top">
              <div className="ai-forge-counts">
                <span className="ai-forge-label">造人数量</span>
                <div
                  className="segmented-control"
                  role="radiogroup"
                  aria-label="AI 造人数量"
                >
                  {AI_COUNT_OPTIONS.map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      role="radio"
                      aria-checked={aiCount === cnt}
                      className={`seg-option${aiCount === cnt ? ' active' : ''}`}
                      disabled={aiGenerating}
                      onClick={() => setAiCount(cnt)}
                    >
                      {cnt}人
                    </button>
                  ))}
                </div>
              </div>

              <div className="ai-forge-theme-input">
                <input
                  type="text"
                  className="input-text compact"
                  value={aiTheme}
                  disabled={aiGenerating}
                  onChange={(e) => setAiTheme(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleAiGenerate();
                    }
                  }}
                  placeholder="风格主题（可选）：赛博拾荒者、全员影帝、末日邪教…"
                  maxLength={60}
                />
              </div>

              <button
                type="button"
                className="btn-forge"
                disabled={aiGenerating || !defaultModelId}
                onClick={handleAiGenerate}
                title={
                  defaultModelId
                    ? `使用 ${shortModelLabel(defaultModelId)} (${EFFORT_LABELS[defaultEffort] ?? defaultEffort}) 生成`
                    : '请先等待本地 agy 模型就绪'
                }
              >
                {aiGenerating
                  ? `锻造 ${aiCount} 人中…`
                  : '⚡ 召唤 agy 造人'}
              </button>
            </div>

            <div className="ai-forge-bottom">
              <div className="ai-theme-chips" aria-label="快捷风格芯片">
                {AI_THEME_CHIPS.map((chip) => {
                  const active = aiTheme.trim() === chip;
                  return (
                    <button
                      key={chip}
                      type="button"
                      className={`quick-text-chip${active ? ' active' : ''}`}
                      disabled={aiGenerating}
                      onClick={() =>
                        setAiTheme((cur) => (cur.trim() === chip ? '' : chip))
                      }
                    >
                      {chip}
                    </button>
                  );
                })}
              </div>

              <label className="checkbox-row ai-autofill-check">
                <input
                  type="checkbox"
                  checked={aiAutoFill}
                  disabled={aiGenerating}
                  onChange={(e) => setAiAutoFill(e.target.checked)}
                />
                <span>生成后直接填入当前编队</span>
              </label>
            </div>

            <p className="ai-forge-lore-note">
              世界观约束：AI 将严格依据《{WORLD_LORE.title}》自动生成带多元性别、出身阵营与登船前史的立体人物。
            </p>

            {aiGenerating && (
              <p className="ai-forge-status">
                正在通过 {shortModelLabel(defaultModelId)}（
                {EFFORT_LABELS[defaultEffort] ?? defaultEffort}）锻造 {aiCount}{' '}
                名孤岛角色并归档至仓库…
              </p>
            )}
            {aiFeedback && !aiGenerating && (
              <p className="ai-forge-success">{aiFeedback}</p>
            )}
            {aiError && !aiGenerating && (
              <p className="ai-forge-error" role="alert">
                {aiError}
              </p>
            )}
          </div>
        )}

        <p className="squad-drag-hint">
          拖拽任意席位可自由插队换位（独立模型与性格微调随人走）；从下方仓库拖入槽位直接替换或互换。
        </p>

        {/* Active Squad Cards Grid */}
        <div className="squad-grid" role="list" aria-label="本次投放编队">
          {squad.map((member, index) => {
            const isExpanded = expandedUid === member.uid;
            const isDraggingThis =
              dragging?.source === 'squad' && dragging.uid === member.uid;
            const isDropOver =
              dropTarget?.kind === 'slot' && dropTarget.index === index;
            const zoneMeta = ZONE_MAP[member.startZone];
            const customized = isSlotCustomized(member);
            const activeFamKey = member.modelFamily ?? '';
            const activeFamObj = families.find((f) => f.family === activeFamKey);
            const slotEffort = member.effort ?? defaultEffort;
            const gBadge = genderBadge(member.gender);

            return (
              <div
                key={member.uid}
                role="listitem"
                draggable={!isExpanded}
                onDragStart={(e) => handleSquadDragStart(e, index, member.uid)}
                onDragEnd={clearDragState}
                onDragOver={(e) => handleSlotDragOver(e, index)}
                onDragLeave={(e) => handleSlotDragLeave(e, index)}
                onDrop={(e) => handleSlotDrop(e, index)}
                className={`squad-card${isDraggingThis ? ' is-dragging' : ''}${
                  isDropOver ? ' drop-over' : ''
                }${isExpanded ? ' is-expanded' : ''}${
                  index === 0 ? ' is-lead' : ''
                }`}
              >
                <div
                  className="squad-card-head"
                  draggable={isExpanded}
                  onDragStart={
                    isExpanded
                      ? (e) => handleSquadDragStart(e, index, member.uid)
                      : undefined
                  }
                >
                  <span
                    className="squad-drag-handle"
                    title="按住拖拽调整顺位"
                    aria-hidden="true"
                  >
                    ⋮⋮
                  </span>

                  <span className="squad-slot-badge num">#{index + 1}</span>

                  <span
                    className="squad-glyph"
                    style={{
                      borderColor: member.avatarColor,
                      color: member.avatarColor,
                    }}
                  >
                    {deriveGlyph(member.name, member.glyph)}
                  </span>

                  <div className="squad-identity">
                    <div className="squad-name-row">
                      <strong className="squad-name">{member.name}</strong>
                      {gBadge && (
                        <span
                          className={`gender-pip ${gBadge.cls}`}
                          title={`性别：${member.gender}`}
                        >
                          {gBadge.symbol}
                        </span>
                      )}
                      <span className="squad-role">{member.roleTitle}</span>
                    </div>
                    <div className="squad-meta-row">
                      {member.faction && (
                        <span className="squad-faction-tag">{member.faction}</span>
                      )}
                      <span className="squad-zone-tag">
                        {zoneMeta?.symbol ?? '岛'} {zoneMeta?.name ?? member.startZone}
                      </span>
                      <span
                        className={`squad-model-tag${
                          member.modelId ? ' custom' : ''
                        }`}
                      >
                        {member.modelId
                          ? `${shortModelLabel(member.modelId)}·${
                              EFFORT_LABELS[slotEffort] ?? slotEffort
                            }`
                          : '跟随全局'}
                      </span>
                    </div>
                  </div>

                  <div className="squad-card-actions">
                    <button
                      type="button"
                      className="btn-slot-icon"
                      title="上移一位"
                      aria-label={`上移 ${member.name}`}
                      disabled={index === 0}
                      onClick={() => handleMoveSlot(index, -1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="btn-slot-icon"
                      title="下移一位"
                      aria-label={`下移 ${member.name}`}
                      disabled={index === squad.length - 1}
                      onClick={() => handleMoveSlot(index, 1)}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="btn-slot-icon"
                      title="从仓库随机换人"
                      aria-label={`随机替换 ${member.name}`}
                      disabled={unusedVaultChars.length === 0}
                      onClick={() => handleRandomReplaceSlot(index)}
                    >
                      ↻
                    </button>
                    <button
                      type="button"
                      className={`btn-slot-icon${
                        isExpanded || customized ? ' active' : ''
                      }`}
                      title="展开席位定制（模型/性格/执念/出身地）"
                      aria-label={`定制 ${member.name}`}
                      aria-expanded={isExpanded}
                      onClick={() =>
                        setExpandedUid((cur) =>
                          cur === member.uid ? null : member.uid,
                        )
                      }
                    >
                      ⚙
                    </button>
                    <button
                      type="button"
                      className="btn-slot-icon danger"
                      title={
                        squad.length <= MIN_SQUAD
                          ? '编队至少保留 4 人'
                          : '移出当前编队'
                      }
                      aria-label={`移出 ${member.name}`}
                      disabled={squad.length <= MIN_SQUAD}
                      onClick={() => handleRemoveSlot(index)}
                    >
                      ×
                    </button>
                  </div>
                </div>

                {!isExpanded && (
                  <div className="squad-blurb-stack">
                    {member.backstory && (
                      <p className="squad-card-blurb" title={member.backstory}>
                        <span className="blurb-key lore">前史</span>
                        {member.backstory}
                      </p>
                    )}
                    <p className="squad-card-blurb" title={member.secretGoal}>
                      <span className="blurb-key">执念</span>
                      {member.secretGoal}
                    </p>
                  </div>
                )}

                {isExpanded && (
                  <div
                    className="squad-editor"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                      }
                    }}
                  >
                    <div className="squad-editor-grid-4">
                      <label className="mini-field">
                        <span>姓名</span>
                        <input
                          type="text"
                          className="input-text compact"
                          maxLength={12}
                          value={member.name}
                          onChange={(e) =>
                            handleUpdateSlot(member.uid, {
                              name: e.target.value,
                            })
                          }
                        />
                      </label>

                      <label className="mini-field">
                        <span>身份头衔</span>
                        <input
                          type="text"
                          className="input-text compact"
                          maxLength={16}
                          value={member.roleTitle}
                          onChange={(e) =>
                            handleUpdateSlot(member.uid, {
                              roleTitle: e.target.value,
                            })
                          }
                        />
                      </label>

                      <label className="mini-field">
                        <span>性别</span>
                        <select
                          className="input-select compact"
                          value={member.gender ?? ''}
                          onChange={(e) =>
                            handleUpdateSlot(member.uid, {
                              gender: (e.target.value || undefined) as
                                | GenderType
                                | undefined,
                            })
                          }
                        >
                          <option value="">未指定</option>
                          {GENDER_OPTIONS.map((g) => (
                            <option key={g} value={g}>
                              {g}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="mini-field">
                        <span>出身区域</span>
                        <select
                          className="input-select compact"
                          value={member.startZone}
                          onChange={(e) =>
                            handleUpdateSlot(member.uid, {
                              startZone: e.target.value as ZoneId,
                            })
                          }
                        >
                          {ISLAND_ZONES.map((z) => (
                            <option key={z.id} value={z.id}>
                              {z.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="squad-editor-models">
                      <label className="mini-field">
                        <span>出身阵营</span>
                        <input
                          type="text"
                          className="input-text compact"
                          maxLength={24}
                          placeholder="如：盐港船工 / 暗潮信徒"
                          value={member.faction ?? ''}
                          onChange={(e) =>
                            handleUpdateSlot(member.uid, {
                              faction: e.target.value,
                            })
                          }
                        />
                      </label>

                      <label className="mini-field">
                        <span>登船前史</span>
                        <input
                          type="text"
                          className="input-text compact"
                          maxLength={120}
                          placeholder="为何登上第 40 号渡盐船…"
                          value={member.backstory ?? ''}
                          onChange={(e) =>
                            handleUpdateSlot(member.uid, {
                              backstory: e.target.value,
                            })
                          }
                        />
                      </label>
                    </div>

                    <div className="faction-chips-bar" aria-label="快捷阵营选择">
                      {WORLD_LORE.factions.map((fac) => (
                        <button
                          key={fac.id}
                          type="button"
                          className={`quick-text-chip${
                            member.faction === fac.name ? ' active' : ''
                          }`}
                          title={fac.summary}
                          onClick={() =>
                            handleUpdateSlot(member.uid, { faction: fac.name })
                          }
                        >
                          {fac.name}
                        </button>
                      ))}
                    </div>

                    <div className="squad-editor-models">
                      <label className="mini-field">
                        <span>独立 agy 模型族</span>
                        <select
                          className="input-select compact"
                          value={activeFamKey}
                          onChange={(e) => {
                            const fKey = e.target.value;
                            if (!fKey) {
                              handleUpdateSlot(member.uid, {
                                modelFamily: undefined,
                                modelId: undefined,
                                effort: undefined,
                              });
                              return;
                            }
                            const fam = families.find((f) => f.family === fKey);
                            const ef =
                              fam?.efforts.find(
                                (x) => x.effort === slotEffort,
                              ) ?? fam?.efforts[0];
                            handleUpdateSlot(member.uid, {
                              modelFamily: fKey,
                              effort: ef?.effort ?? defaultEffort,
                              modelId: ef?.modelId,
                            });
                          }}
                        >
                          <option value="">
                            跟随全局模型（
                            {shortModelLabel(defaultModelId) || defaultFamily || '默认'}）
                          </option>
                          {families.map((f) => (
                            <option key={f.family} value={f.family}>
                              {f.label}
                            </option>
                          ))}
                        </select>
                      </label>

                      {activeFamObj && (
                        <label className="mini-field">
                          <span>独立思维强度</span>
                          <select
                            className="input-select compact"
                            value={slotEffort}
                            onChange={(e) => {
                              const nextEff = e.target.value as EffortLevel;
                              const match = activeFamObj.efforts.find(
                                (x) => x.effort === nextEff,
                              );
                              if (match) {
                                handleUpdateSlot(member.uid, {
                                  effort: match.effort,
                                  modelId: match.modelId,
                                });
                              }
                            }}
                          >
                            {activeFamObj.efforts.map((ef) => (
                              <option key={ef.effort} value={ef.effort}>
                                {EFFORT_LABELS[ef.effort] ?? ef.effort}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                    </div>

                    <div className="squad-editor-texts">
                      <label className="mini-field">
                        <span>性格特征</span>
                        <input
                          type="text"
                          className="input-text compact"
                          maxLength={120}
                          value={member.personality}
                          onChange={(e) =>
                            handleUpdateSlot(member.uid, {
                              personality: e.target.value,
                            })
                          }
                        />
                      </label>

                      <label className="mini-field">
                        <span>暗中执念</span>
                        <input
                          type="text"
                          className="input-text compact"
                          maxLength={120}
                          value={member.secretGoal}
                          onChange={(e) =>
                            handleUpdateSlot(member.uid, {
                              secretGoal: e.target.value,
                            })
                          }
                        />
                      </label>

                      <label className="mini-field">
                        <span>性格缺陷</span>
                        <input
                          type="text"
                          className="input-text compact"
                          maxLength={100}
                          value={member.flaw}
                          onChange={(e) =>
                            handleUpdateSlot(member.uid, {
                              flaw: e.target.value,
                            })
                          }
                        />
                      </label>
                    </div>

                    <div className="squad-editor-foot">
                      {customized && (
                        <button
                          type="button"
                          className="btn-link"
                          onClick={() => handleResetSlot(member)}
                        >
                          恢复角色默认档案
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn-subtle"
                        onClick={() => setExpandedUid(null)}
                      >
                        收起
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {/* Append Drop Zone (when < 12) */}
          {squad.length < MAX_SQUAD && (
            <div
              className={`squad-append-zone${
                dropTarget?.kind === 'append' ? ' drop-over' : ''
              }${dragging ? ' drag-active' : ''}`}
              onDragOver={handleAppendDragOver}
              onDragLeave={handleAppendDragLeave}
              onDrop={handleAppendDrop}
            >
              <span className="append-plus">+</span>
              <span className="append-label">拖入仓库人物加入编队</span>
              <span className="append-sub num">
                还可追加 {MAX_SQUAD - squad.length} 席
              </span>
            </div>
          )}
        </div>
      </div>

      {/* =======================================================
          LOWER HALF: CHARACTER VAULT
          ======================================================= */}
      <div className="vault-section">
        <div className="vault-head">
          <div className="squad-title-group">
            <span className="squad-kicker">CHARACTER VAULT</span>
            <h3 className="squad-heading">人物仓库</h3>
            <span className="vault-count-meta num">
              {vaultLoading ? '读取中…' : `${vault.length} 份档案`}
            </span>
          </div>

          <div className="vault-toolbar">
            <div
              className="segmented-control vault-filter-group"
              role="tablist"
              aria-label="人物来源筛选"
            >
              {(
                [
                  ['all', `全部 ${originCounts.all}`],
                  ['ai', `AI 生成 ${originCounts.ai}`],
                  ['custom', `自建 ${originCounts.custom}`],
                  ['builtin', `内置 ${originCounts.builtin}`],
                ] as Array<[VaultFilter, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={vaultFilter === key}
                  className={`seg-option${vaultFilter === key ? ' active' : ''}`}
                  onClick={() => setVaultFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="btn-secondary btn-compact"
              onClick={openCreateForm}
              aria-expanded={formOpen}
            >
              {formOpen && !formDraft.editingId ? '收起新建表单' : '+ 手动新建人物'}
            </button>
          </div>
        </div>

        {vaultNotice && <p className="vault-notice">{vaultNotice}</p>}

        {/* Manual Character Creation / Edit Panel */}
        {formOpen && (
          <div
            className="vault-form"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleSaveCharacterForm();
              }
            }}
          >
            <div className="vault-form-head">
              <strong>
                {formDraft.editingId ? '编辑仓库人物档案' : '新建荒岛人物档案'}
              </strong>
              <span className="field-hint">将持久化保存至人物仓库，随时拖拽编队</span>
            </div>

            <div className="vault-form-row-4">
              <label className="mini-field">
                <span>姓名 *</span>
                <input
                  type="text"
                  className="input-text compact"
                  placeholder="如：秦烬"
                  maxLength={12}
                  value={formDraft.name}
                  onChange={(e) =>
                    setFormDraft((d) => ({ ...d, name: e.target.value }))
                  }
                />
              </label>

              <label className="mini-field">
                <span>身份头衔 *</span>
                <input
                  type="text"
                  className="input-text compact"
                  placeholder="如：废船焊工"
                  maxLength={16}
                  value={formDraft.roleTitle}
                  onChange={(e) =>
                    setFormDraft((d) => ({ ...d, roleTitle: e.target.value }))
                  }
                />
              </label>

              <label className="mini-field">
                <span>性别</span>
                <select
                  className="input-select compact"
                  value={formDraft.gender}
                  onChange={(e) =>
                    setFormDraft((d) => ({
                      ...d,
                      gender: e.target.value as GenderType,
                    }))
                  }
                >
                  {GENDER_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </label>

              <label className="mini-field">
                <span>出身区域</span>
                <select
                  className="input-select compact"
                  value={formDraft.startZone}
                  onChange={(e) =>
                    setFormDraft((d) => ({
                      ...d,
                      startZone: e.target.value as ZoneId,
                    }))
                  }
                >
                  {ISLAND_ZONES.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="vault-form-row-2">
              <label className="mini-field">
                <span>出身阵营</span>
                <input
                  type="text"
                  className="input-text compact"
                  placeholder="如：盐港船工 / 旧世账房与商帮"
                  maxLength={24}
                  value={formDraft.faction}
                  onChange={(e) =>
                    setFormDraft((d) => ({ ...d, faction: e.target.value }))
                  }
                />
              </label>

              <label className="mini-field">
                <span>登船前史</span>
                <input
                  type="text"
                  className="input-text compact"
                  placeholder="为何冒死登上第 40 号渡盐船…"
                  maxLength={120}
                  value={formDraft.backstory}
                  onChange={(e) =>
                    setFormDraft((d) => ({ ...d, backstory: e.target.value }))
                  }
                />
              </label>
            </div>

            <div className="faction-chips-bar" aria-label="快捷阵营选择">
              {WORLD_LORE.factions.map((fac) => (
                <button
                  key={fac.id}
                  type="button"
                  className={`quick-text-chip${
                    formDraft.faction === fac.name ? ' active' : ''
                  }`}
                  title={fac.summary}
                  onClick={() =>
                    setFormDraft((d) => ({ ...d, faction: fac.name }))
                  }
                >
                  {fac.name}
                </button>
              ))}
            </div>

            <div className="vault-form-row-2">
              <label className="mini-field">
                <span>性格特征 *</span>
                <input
                  type="text"
                  className="input-text compact"
                  placeholder="表面豪爽爱讲义气，暗地极度计较得失…"
                  maxLength={120}
                  value={formDraft.personality}
                  onChange={(e) =>
                    setFormDraft((d) => ({ ...d, personality: e.target.value }))
                  }
                />
              </label>

              <label className="mini-field">
                <span>暗中执念 *</span>
                <input
                  type="text"
                  className="input-text compact"
                  placeholder="秘密收集柴火与鱼干，逼迫全岛尊自己为首领…"
                  maxLength={120}
                  value={formDraft.secretGoal}
                  onChange={(e) =>
                    setFormDraft((d) => ({ ...d, secretGoal: e.target.value }))
                  }
                />
              </label>
            </div>

            <div className="vault-form-row-2">
              <label className="mini-field">
                <span>性格缺陷</span>
                <input
                  type="text"
                  className="input-text compact"
                  placeholder="听不得质疑，一被拆穿就会恼羞成怒…"
                  maxLength={100}
                  value={formDraft.flaw}
                  onChange={(e) =>
                    setFormDraft((d) => ({ ...d, flaw: e.target.value }))
                  }
                />
              </label>

              <div className="mini-field">
                <span>头像印记色板</span>
                <div className="color-swatch-row" role="radiogroup" aria-label="头像颜色">
                  {AVATAR_SWATCHES.map((hex) => {
                    const active = formDraft.avatarColor === hex;
                    return (
                      <button
                        key={hex}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        aria-label={`颜色 ${hex}`}
                        className={`color-swatch${active ? ' active' : ''}`}
                        style={{ backgroundColor: hex }}
                        onClick={() =>
                          setFormDraft((d) => ({ ...d, avatarColor: hex }))
                        }
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            {formError && (
              <p className="ai-forge-error" role="alert">
                {formError}
              </p>
            )}

            <div className="vault-form-actions">
              {!formDraft.editingId && squad.length < MAX_SQUAD && (
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={formDraft.addToSquad}
                    onChange={(e) =>
                      setFormDraft((d) => ({
                        ...d,
                        addToSquad: e.target.checked,
                      }))
                    }
                  />
                  <span>保存后立即加入当前编队</span>
                </label>
              )}

              <div className="vault-form-btns">
                <button
                  type="button"
                  className="btn-subtle"
                  disabled={formSaving}
                  onClick={() => {
                    setFormOpen(false);
                    setFormError(null);
                  }}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="btn-primary btn-compact"
                  disabled={formSaving}
                  onClick={handleSaveCharacterForm}
                >
                  {formSaving
                    ? '保存中…'
                    : formDraft.editingId
                      ? '更新人物档案'
                      : '存入人物仓库'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Vault Character Cards Grid */}
        {filteredVault.length === 0 ? (
          <div className="vault-empty">
            当前筛选分类下暂无人物档案。可点击上方「⚡ 召唤 agy 造人」或「+ 手动新建人物」。
          </div>
        ) : (
          <div className="vault-grid" role="list" aria-label="人物仓库列表">
            {filteredVault.map((char) => {
              const squadIdx = squadIndexByCharId.get(char.id);
              const inSquad = squadIdx !== undefined;
              const isDraggingThis =
                dragging?.source === 'vault' && dragging.characterId === char.id;
              const badge = originMeta(char.origin);
              const zoneMeta = ZONE_MAP[char.startZone];
              const isConfirming = confirmDeleteId === char.id;
              const gBadge = genderBadge(char.gender);

              return (
                <div
                  key={char.id}
                  role="listitem"
                  draggable
                  onDragStart={(e) => handleVaultDragStart(e, char.id)}
                  onDragEnd={clearDragState}
                  className={`vault-card${inSquad ? ' in-squad' : ''}${
                    isDraggingThis ? ' is-dragging' : ''
                  }`}
                >
                  <div className="vault-card-top">
                    <span
                      className="squad-glyph small"
                      style={{
                        borderColor: char.avatarColor,
                        color: char.avatarColor,
                      }}
                    >
                      {char.glyph || deriveGlyph(char.name)}
                    </span>

                    <div className="vault-card-title">
                      <div className="vault-name-line">
                        <span className="vault-name-pair">
                          <strong>{char.name}</strong>
                          {gBadge && (
                            <span
                              className={`gender-pip ${gBadge.cls}`}
                              title={`性别：${char.gender}`}
                            >
                              {gBadge.symbol}
                            </span>
                          )}
                        </span>
                        <span className={`origin-stamp ${badge.className}`}>
                          {badge.label}
                        </span>
                      </div>
                      <span className="vault-role-line">
                        {char.roleTitle}
                        {char.faction ? ` · ${char.faction}` : ''} ·{' '}
                        {zoneMeta?.name ?? char.startZone}
                      </span>
                    </div>
                  </div>

                  {char.backstory && (
                    <p className="vault-card-lore" title={char.backstory}>
                      <span className="blurb-key lore">前史</span>
                      {char.backstory}
                    </p>
                  )}
                  <p className="vault-card-desc" title={char.personality}>
                    {char.personality}
                  </p>
                  <p className="vault-card-goal" title={char.secretGoal}>
                    <span className="blurb-key">暗念</span>
                    {char.secretGoal}
                  </p>

                  <div className="vault-card-foot">
                    {inSquad ? (
                      <span
                        className="vault-in-squad-pill num"
                        title="拖到上方其他席位可直接互换位置"
                      >
                        编队 #{squadIdx + 1}
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="btn-deploy-mini"
                        disabled={squad.length >= MAX_SQUAD}
                        title={
                          squad.length >= MAX_SQUAD
                            ? '编队已满 12 人，请直接拖拽替换上方槽位'
                            : '一键加入编队末尾'
                        }
                        onClick={() => handleAddFromVault(char)}
                      >
                        + 上场
                      </button>
                    )}

                    {char.origin !== 'builtin' && (
                      <div className="vault-card-manage">
                        {isConfirming ? (
                          <>
                            <button
                              type="button"
                              className="btn-vault-danger-confirm"
                              disabled={deletingCharId === char.id}
                              onClick={() => handleDeleteVaultChar(char.id)}
                            >
                              {deletingCharId === char.id ? '删除中…' : '确认'}
                            </button>
                            <button
                              type="button"
                              className="btn-vault-text"
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              取消
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="btn-vault-text"
                              onClick={() => openEditForm(char)}
                            >
                              编辑
                            </button>
                            <button
                              type="button"
                              className="btn-vault-text danger"
                              onClick={() => setConfirmDeleteId(char.id)}
                            >
                              删除
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
