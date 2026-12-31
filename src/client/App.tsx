import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  DayEvent,
  GameRun,
  GodIntervention,
  GodInterventionType,
  LegendEntry,
  SSEEvent,
} from '../shared/types.js';
import { WEATHER_META } from '../shared/island.js';
import {
  cancelIntervention,
  fetchPresets,
  fetchRun,
  getExportRunUrl,
  pauseRun,
  queueIntervention,
  resolveDilemma,
  startRun,
  stepRun,
  subscribeRunEvents,
  updateRunPace,
  type PresetsResponse,
} from './api.js';
import {
  EFFORT_LABELS,
  MOOD_LABELS,
  RUN_STATUS_META,
  compactRosterModel,
  dedupeById,
  deriveTheaterView,
  formatTokens,
} from './utils.js';
import { wastelandAudio } from './sound.js';
import { Lobby } from './components/Lobby.js';
import { IslandCanvas } from './components/IslandCanvas.js';
import { FeedPanel } from './components/FeedPanel.js';
import { MindInspector } from './components/MindInspector.js';
import { ChroniclePanel } from './components/ChroniclePanel.js';
import { GodHandPanel } from './components/GodHandPanel.js';
import { EndingModal } from './components/EndingModal.js';
import { FateDilemmaBar } from './components/FateDilemmaBar.js';

type RightTabId = 'feed' | 'mind' | 'chronicle' | 'god';

const TABS: Array<{ id: RightTabId; label: string }> = [
  { id: 'feed', label: '动态' },
  { id: 'mind', label: '内心 X 光' },
  { id: 'chronicle', label: '史诗与石碑' },
  { id: 'god', label: '暗箱干预' },
];

const PACE_OPTIONS: Array<{ ms: number; label: string; title: string }> = [
  { ms: 2000, label: '2s', title: '极速：每天结束后停顿 2 秒进入下一天' },
  { ms: 10000, label: '10s', title: '标准：每天结束后留 10 秒阅读与干预（默认）' },
  { ms: 20000, label: '20s', title: '细读：每天结束后留 20 秒细读与布控' },
];

const DEFAULT_DAY_DELAY_MS = 10_000;

function getInitialRunIdFromUrl(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('run');
  } catch {
    return null;
  }
}

function setUrlRunId(runId: string | null) {
  try {
    const url = new URL(window.location.href);
    if (runId) url.searchParams.set('run', runId);
    else url.searchParams.delete('run');
    window.history.replaceState({}, '', url.toString());
  } catch {
    // ignore history errors
  }
}

export function App() {
  const [presets, setPresets] = useState<PresetsResponse | null>(null);
  const [run, setRun] = useState<GameRun | null>(null);
  const [loadingRun, setLoadingRun] = useState<boolean>(
    () => getInitialRunIdFromUrl() !== null,
  );
  const [toastError, setToastError] = useState<string | null>(null);
  const [streamState, setStreamState] = useState<
    'connecting' | 'open' | 'reconnecting'
  >('connecting');

  // Theater UI states
  const [activeTab, setActiveTab] = useState<RightTabId>('feed');
  const [godView, setGodView] = useState<boolean>(true);
  const [showRomanceLinks, setShowRomanceLinks] = useState<boolean>(true);
  const [selectedVillagerId, setSelectedVillagerId] = useState<string | null>(
    null,
  );
  const [replayDay, setReplayDay] = useState<number | null>(null);
  const [endingOpen, setEndingOpen] = useState<boolean>(false);
  const [controlBusy, setControlBusy] = useState<boolean>(false);
  const [softPausing, setSoftPausing] = useState<boolean>(false);
  const [nextDayAt, setNextDayAt] = useState<number | null>(null);
  const [nextDayTotalMs, setNextDayTotalMs] = useState<number>(DEFAULT_DAY_DELAY_MS);
  const [countdownNow, setCountdownNow] = useState<number>(() => Date.now());
  const [dilemmaAutoPaused, setDilemmaAutoPaused] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() =>
    wastelandAudio.isEnabled(),
  );
  const [epicBanner, setEpicBanner] = useState<LegendEntry | null>(null);

  // Mid-day live streaming buffers
  const [liveDay, setLiveDay] = useState<number | null>(null);
  const [liveEvents, setLiveEvents] = useState<DayEvent[]>([]);
  const [liveAppliedInterventions, setLiveAppliedInterventions] = useState<
    GodIntervention[]
  >([]);

  const shownEndingForRunRef = useRef<string | null>(null);
  const lastBannerLegendIdRef = useRef<string | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const triggerEpicBanner = useCallback((legend: LegendEntry) => {
    if (lastBannerLegendIdRef.current === legend.id) return;
    lastBannerLegendIdRef.current = legend.id;
    setEpicBanner(legend);
    wastelandAudio.playChime();
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
    }
    bannerTimerRef.current = window.setTimeout(() => {
      setEpicBanner((cur) => (cur?.id === legend.id ? null : cur));
      bannerTimerRef.current = null;
    }, 8500);
  }, []);

  useEffect(() => {
    return () => {
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    fetchPresets()
      .then((data) => setPresets(data))
      .catch(() => {
        // shared presets fallback automatically used
      });
  }, []);

  useEffect(() => {
    const initialId = getInitialRunIdFromUrl();
    if (!initialId) return;
    setLoadingRun(true);
    fetchRun(initialId)
      .then((loaded) => {
        setRun(loaded);
        setSelectedVillagerId(loaded.villagers[0]?.id ?? null);
        if (loaded.status === 'completed') {
          shownEndingForRunRef.current = loaded.id;
        }
      })
      .catch((err) => {
        setToastError(err instanceof Error ? err.message : '无法加载指定实验');
        setUrlRunId(null);
      })
      .finally(() => setLoadingRun(false));
  }, []);

  const enterRun = useCallback((loaded: GameRun) => {
    setRun(loaded);
    setUrlRunId(loaded.id);
    setSelectedVillagerId(loaded.villagers[0]?.id ?? null);
    setReplayDay(null);
    setLiveDay(null);
    setLiveEvents([]);
    setLiveAppliedInterventions([]);
    setSoftPausing(false);
    setNextDayAt(null);
    setDilemmaAutoPaused(false);
    setEpicBanner(null);
    lastBannerLegendIdRef.current = null;
    setActiveTab('feed');
    setToastError(null);
    setEndingOpen(false);
    shownEndingForRunRef.current =
      loaded.status === 'completed' ? loaded.id : null;
  }, []);

  const handleOpenRunById = useCallback(
    async (runId: string) => {
      setLoadingRun(true);
      setToastError(null);
      try {
        const loaded = await fetchRun(runId);
        enterRun(loaded);
      } catch (err) {
        setToastError(err instanceof Error ? err.message : '读取实验档案失败');
      } finally {
        setLoadingRun(false);
      }
    },
    [enterRun],
  );

  const handleBackToLobby = () => {
    setRun(null);
    setUrlRunId(null);
    setReplayDay(null);
    setLiveDay(null);
    setLiveEvents([]);
    setSoftPausing(false);
    setNextDayAt(null);
    setDilemmaAutoPaused(false);
    setEpicBanner(null);
    setEndingOpen(false);
    setToastError(null);
  };

  // Subscribe to SSE when inside a run
  const runId = run?.id ?? null;
  useEffect(() => {
    if (!runId) return;

    const handleEvent = (ev: SSEEvent) => {
      switch (ev.type) {
        case 'snapshot': {
          setRun(ev.run);
          setSelectedVillagerId((prev) =>
            prev && ev.run.villagers.some((v) => v.id === prev)
              ? prev
              : ev.run.villagers[0]?.id ?? null,
          );
          const snapNext = ev.nextDayAt ?? null;
          setNextDayAt(snapNext);
          if (snapNext) {
            setNextDayTotalMs(
              Math.max(500, ev.run.config.dayDelayMs ?? DEFAULT_DAY_DELAY_MS),
            );
            setCountdownNow(Date.now());
          }
          if (ev.run.status !== 'running') {
            setLiveDay(null);
            setLiveEvents([]);
            setLiveAppliedInterventions([]);
            setSoftPausing(false);
          }
          break;
        }
        case 'day_start': {
          setLiveDay(ev.day);
          setLiveEvents([]);
          setLiveAppliedInterventions(ev.appliedInterventions);
          setNextDayAt(null);
          setDilemmaAutoPaused(false);
          if (ev.weather === 'storm' || ev.weather === 'blood_moon') {
            wastelandAudio.playThunder();
          }
          setRun((prev) => {
            if (!prev) return prev;
            const appliedIds = new Set(ev.appliedInterventions.map((x) => x.id));
            return {
              ...prev,
              status: 'running',
              weather: ev.weather,
              pendingInterventions: prev.pendingInterventions.filter(
                (item) => !appliedIds.has(item.id),
              ),
              thinkingVillagerIds: [],
            };
          });
          break;
        }
        case 'villager_thinking': {
          setRun((prev) => {
            if (!prev) return prev;
            if (prev.thinkingVillagerIds.includes(ev.villagerId)) return prev;
            return {
              ...prev,
              thinkingVillagerIds: [...prev.thinkingVillagerIds, ev.villagerId],
            };
          });
          break;
        }
        case 'villager_acted': {
          setLiveEvents((prev) => dedupeById([...prev, ...ev.events]));
          setRun((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              villagers: prev.villagers.map((v) =>
                v.id === ev.villager.id ? ev.villager : v,
              ),
              thinkingVillagerIds: prev.thinkingVillagerIds.filter(
                (id) => id !== ev.villager.id,
              ),
              usage: {
                inputTokens: prev.usage.inputTokens + ev.usageDelta.inputTokens,
                outputTokens:
                  prev.usage.outputTokens + ev.usageDelta.outputTokens,
                thinkingTokens:
                  prev.usage.thinkingTokens + ev.usageDelta.thinkingTokens,
                cacheReadTokens:
                  prev.usage.cacheReadTokens + ev.usageDelta.cacheReadTokens,
                totalTokens: prev.usage.totalTokens + ev.usageDelta.totalTokens,
                calls: prev.usage.calls + ev.usageDelta.calls,
                errors: prev.usage.errors + ev.usageDelta.errors,
                totalDurationSec:
                  prev.usage.totalDurationSec + ev.usageDelta.totalDurationSec,
              },
            };
          });
          break;
        }
        case 'day_complete': {
          setLiveDay(null);
          setLiveEvents([]);
          setLiveAppliedInterventions([]);
          setSoftPausing(false);
          const nextAt = ev.nextDayAt ?? null;
          setNextDayAt(nextAt);
          if (nextAt) {
            const now = Date.now();
            setCountdownNow(now);
            setNextDayTotalMs(Math.max(500, nextAt - now));
          }
          setDilemmaAutoPaused(ev.pauseReason === 'dilemma');

          const incomingLegends =
            ev.newLegends ?? ev.snapshot.newLegends ?? [];
          if (incomingLegends.length > 0) {
            triggerEpicBanner(incomingLegends[incomingLegends.length - 1]);
          }
          const hasTragedy = ev.snapshot.events.some(
            (e) => e.kind === 'death' || e.kind === 'vote',
          );
          if (hasTragedy) {
            wastelandAudio.playToll();
          }

          setRun((prev) => {
            if (!prev) return prev;
            const filteredHistory = prev.history.filter(
              (h) => h.day !== ev.snapshot.day,
            );
            const nextHistory = [...filteredHistory, ev.snapshot].sort(
              (a, b) => a.day - b.day,
            );
            const appliedIds = new Set(
              ev.snapshot.appliedInterventions.map((x) => x.id),
            );
            const nextRun: GameRun = {
              ...prev,
              status: ev.runStatus,
              currentDay: ev.snapshot.day,
              weather: ev.snapshot.weather,
              granary: ev.snapshot.granary,
              campfireLit: ev.snapshot.campfireLit,
              leaderId: ev.snapshot.leaderId,
              era: ev.era ?? ev.snapshot.era ?? prev.era,
              villagers: ev.snapshot.villagers,
              structures: ev.snapshot.structures ?? prev.structures,
              artifacts: ev.snapshot.artifacts ?? prev.artifacts,
              factions: ev.snapshot.factions ?? prev.factions,
              inscriptions: dedupeById([
                ...prev.inscriptions,
                ...ev.snapshot.newInscriptions,
              ]),
              rumors: dedupeById([...prev.rumors, ...ev.snapshot.newRumors]),
              legends: dedupeById([
                ...(prev.legends ?? []),
                ...incomingLegends,
              ]),
              activeDilemma:
                ev.activeDilemma !== undefined
                  ? ev.activeDilemma
                  : (ev.snapshot.triggeredDilemma ?? prev.activeDilemma ?? null),
              pendingInterventions: prev.pendingInterventions.filter(
                (item) => !appliedIds.has(item.id),
              ),
              history: nextHistory,
              usage: ev.totalUsage,
              ending: ev.ending ?? prev.ending,
              thinkingVillagerIds: [],
            };
            if (
              ev.runStatus === 'completed' &&
              ev.ending &&
              shownEndingForRunRef.current !== prev.id
            ) {
              shownEndingForRunRef.current = prev.id;
              setEndingOpen(true);
            }
            return nextRun;
          });
          break;
        }
        case 'dilemma_resolved': {
          setRun(ev.run);
          setDilemmaAutoPaused(false);
          if (ev.legend) {
            triggerEpicBanner(ev.legend);
          }
          break;
        }
        case 'run_status': {
          if (ev.nextDayAt !== undefined) {
            setNextDayAt(ev.nextDayAt);
            if (ev.nextDayAt) {
              const now = Date.now();
              setCountdownNow(now);
              setNextDayTotalMs(Math.max(500, ev.nextDayAt - now));
            }
          }
          if (ev.status === 'running') {
            setDilemmaAutoPaused(false);
          } else if (ev.pauseReason === 'dilemma') {
            setDilemmaAutoPaused(true);
          }
          setRun((prev) =>
            prev
              ? {
                  ...prev,
                  status: ev.status,
                  pendingInterventions: ev.pendingInterventions,
                  config:
                    ev.dayDelayMs !== undefined ||
                    ev.pauseOnDilemma !== undefined
                      ? {
                          ...prev.config,
                          ...(ev.dayDelayMs !== undefined
                            ? { dayDelayMs: ev.dayDelayMs }
                            : {}),
                          ...(ev.pauseOnDilemma !== undefined
                            ? { pauseOnDilemma: ev.pauseOnDilemma }
                            : {}),
                        }
                      : prev.config,
                  thinkingVillagerIds:
                    ev.status === 'running' ? prev.thinkingVillagerIds : [],
                }
              : prev,
          );
          if (ev.status !== 'running') {
            setLiveDay(null);
            setLiveEvents([]);
            setSoftPausing(false);
          }
          break;
        }
        case 'error': {
          setToastError(ev.message);
          break;
        }
      }
    };

    return subscribeRunEvents(runId, {
      onEvent: handleEvent,
      onConnectionChange: setStreamState,
    });
  }, [runId, triggerEpicBanner]);

  const historyDays = useMemo(
    () => (run ? run.history.map((h) => h.day) : []),
    [run],
  );

  const stepTimeline = useCallback(
    (delta: -1 | 1) => {
      if (historyDays.length === 0) return;
      setReplayDay((prev) => {
        if (prev === null) {
          if (delta === -1) {
            return historyDays.length >= 2
              ? historyDays[historyDays.length - 2]
              : historyDays[0];
          }
          return null;
        }
        const idx = historyDays.indexOf(prev);
        if (idx < 0) return historyDays[historyDays.length - 1];
        const nextIdx = idx + delta;
        if (nextIdx < 0) return historyDays[0];
        if (nextIdx >= historyDays.length) return null;
        return historyDays[nextIdx];
      });
    },
    [historyDays],
  );

  useEffect(() => {
    if (nextDayAt === null) return;
    setCountdownNow(Date.now());
    const timer = window.setInterval(() => {
      setCountdownNow(Date.now());
    }, 200);
    return () => window.clearInterval(timer);
  }, [nextDayAt]);

  const runControl = useCallback(
    async (
      fn: () => Promise<{ status: GameRun['status'] }>,
      opts?: { softPause?: boolean },
    ) => {
      setControlBusy(true);
      setToastError(null);
      try {
        const res = await fn();
        setRun((prev) => (prev ? { ...prev, status: res.status } : prev));
        if (opts?.softPause && res.status === 'running') {
          setSoftPausing(true);
        } else if (res.status !== 'running') {
          setSoftPausing(false);
          setNextDayAt(null);
        }
      } catch (err) {
        setToastError(err instanceof Error ? err.message : '操作执行失败');
      } finally {
        setControlBusy(false);
      }
    },
    [],
  );

  const handleUpdatePace = useCallback(
    async (patch: { dayDelayMs?: number; pauseOnDilemma?: boolean }) => {
      if (!run) return;
      setToastError(null);
      try {
        const res = await updateRunPace(run.id, patch);
        setRun((prev) =>
          prev
            ? {
                ...prev,
                config: {
                  ...prev.config,
                  dayDelayMs: res.dayDelayMs,
                  pauseOnDilemma: res.pauseOnDilemma,
                },
              }
            : prev,
        );
        setNextDayAt(res.nextDayAt);
        if (res.nextDayAt) {
          const now = Date.now();
          setCountdownNow(now);
          setNextDayTotalMs(Math.max(500, res.nextDayAt - now));
        }
      } catch (err) {
        setToastError(err instanceof Error ? err.message : '更新节奏设置失败');
      }
    },
    [run],
  );

  useEffect(() => {
    if (!run) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (endingOpen) return;
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepTimeline(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepTimeline(1);
      } else if (
        e.code === 'Space' &&
        tag !== 'BUTTON' &&
        tag !== 'A' &&
        !controlBusy &&
        run.status !== 'completed' &&
        run.status !== 'failed'
      ) {
        e.preventDefault();
        if (run.status === 'running') {
          void runControl(() => pauseRun(run.id, false), {
            softPause: nextDayAt === null,
          });
        } else {
          void runControl(() => startRun(run.id));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [run, endingOpen, stepTimeline, controlBusy, nextDayAt, runControl]);

  const handleResolveDilemma = async (dilemmaId: string, optionId: string) => {
    if (!run) return;
    wastelandAudio.playStoneThud();
    const res = await resolveDilemma(run.id, dilemmaId, optionId);
    setRun(res.run);
    if (res.legend) {
      triggerEpicBanner(res.legend);
    }
  };

  const handleSelectVillager = useCallback((villagerId: string) => {
    setSelectedVillagerId(villagerId);
    setActiveTab('mind');
  }, []);

  const handleTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    let next = idx;
    if (e.key === 'ArrowRight') next = (idx + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = TABS.length - 1;
    else return;

    e.preventDefault();
    setActiveTab(TABS[next].id);
    tabRefs.current[next]?.focus();
  };

  const view = useMemo(
    () =>
      run
        ? deriveTheaterView(
            run,
            replayDay,
            liveDay,
            liveEvents,
            liveAppliedInterventions,
          )
        : null,
    [run, replayDay, liveDay, liveEvents, liveAppliedInterventions],
  );

  if (loadingRun) {
    return (
      <div className="loading-screen">
        <p>正在拆封盐蚀孤岛密档…</p>
      </div>
    );
  }

  if (!run || !view) {
    return (
      <Lobby
        scenarios={presets?.scenarios}
        archetypes={presets?.archetypes}
        onEnterRun={enterRun}
        onOpenRunById={handleOpenRunById}
      />
    );
  }
  const weatherMeta = WEATHER_META[view.weather];
  const statusMeta = RUN_STATUS_META[run.status] ?? RUN_STATUS_META.idle;
  const selectedVillager =
    view.villagers.find((v) => v.id === selectedVillagerId) ??
    view.villagers[0] ??
    null;

  const thinkingNames = view.thinkingVillagerIds
    .map((id) => view.villagers.find((v) => v.id === id)?.name)
    .filter(Boolean) as string[];

  const marriedPairsCount = (() => {
    const seen = new Set<string>();
    for (const v of view.villagers) {
      if (!v.alive || v.exiled || !v.spouseId) continue;
      const partner = view.villagers.find((x) => x.id === v.spouseId);
      if (partner && partner.alive && !partner.exiled) {
        const key = [v.id, v.spouseId].sort().join(':');
        seen.add(key);
      }
    }
    return seen.size;
  })();
  const discoveredArtifactsCount = view.artifacts.length;
  const structuresCount = view.structures.length;
  const factionsCount = view.factions.length;
  const promptTotalTokens = run.usage.inputTokens + run.usage.cacheReadTokens;
  const cacheHitRate =
    promptTotalTokens > 0
      ? Number(((run.usage.cacheReadTokens / promptTotalTokens) * 100).toFixed(1))
      : null;

  const isFinished = run.status === 'completed' || run.status === 'failed';
  const isRunning = run.status === 'running';
  const isIntermission = isRunning && nextDayAt !== null && !isFinished;
  const remainMs = isIntermission ? Math.max(0, nextDayAt - countdownNow) : 0;
  const remainSec = Math.ceil(remainMs / 1000);
  const remainRatio =
    isIntermission && nextDayTotalMs > 0
      ? Math.max(0, Math.min(1, remainMs / nextDayTotalMs))
      : 0;
  const currentDayDelayMs = run.config.dayDelayMs ?? DEFAULT_DAY_DELAY_MS;
  const pauseOnDilemma = run.config.pauseOnDilemma ?? true;

  return (
    <div className="theater-page">
      {/* Top Wasteland Command Bar */}
      <header className="top-bar">
        <div className="top-bar-left">
          <button
            type="button"
            className="btn-subtle btn-back"
            onClick={handleBackToLobby}
          >
            ← 终端
          </button>
          <div className="run-title-block">
            <h1 className="top-run-title">{run.config.title}</h1>
            <span className={`run-status-pill ${statusMeta.className}`}>
              {statusMeta.label}
            </span>
          </div>
          {view.era && (
            <div className="era-crest-pill" title={view.era.subtitle}>
              <span className="era-numeral">{view.era.numeral}</span>
              <span className="era-sep">·</span>
              <strong className="era-name">{view.era.name}</strong>
            </div>
          )}
          <div className="day-readout num">
            <strong>第 {view.day}</strong>
            <span>/ {run.config.totalDays} 天</span>
          </div>
          <div className="weather-pill" title={weatherMeta.effectDesc}>
            <span>{weatherMeta.icon}</span>
            <span>{weatherMeta.label}</span>
          </div>
          <div className="granary-readout num" aria-label="公共粮仓与营火">
            <span title="公仓鱼干">🐟 {view.granary.fish}</span>
            <span title="公仓木材">🪵 {view.granary.wood}</span>
            <span title="公仓淡水">💧 {view.granary.water}</span>
            <span
              className={`campfire-state ${view.campfireLit ? 'lit' : 'out'}`}
            >
              {view.campfireLit ? '营火燃' : '营火熄'}
            </span>
          </div>
        </div>

        <div className="top-bar-right">
          <div className="playback-controls">
            <button
              type="button"
              className={`btn-sound${soundEnabled ? ' active' : ''}`}
              aria-pressed={soundEnabled}
              title={
                soundEnabled
                  ? '关闭废土环境声景与仪式音效'
                  : '开启废土风声、篝火与史诗钟鸣'
              }
              onClick={() => setSoundEnabled(wastelandAudio.toggle())}
            >
              {soundEnabled ? '🔊 废土声景' : '🔇 静默'}
            </button>

            {!isRunning ? (
              <>
                <button
                  type="button"
                  className="btn-primary btn-compact"
                  disabled={controlBusy || isFinished}
                  title="自动逐日演化（按空格键可随时暂停/继续）"
                  onClick={() => runControl(() => startRun(run.id))}
                >
                  ▶ 自动演化
                </button>
                <button
                  type="button"
                  className="btn-secondary btn-compact"
                  disabled={controlBusy || isFinished}
                  onClick={() => runControl(() => stepRun(run.id))}
                >
                  ⏭ 推进一天
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="btn-secondary btn-compact"
                  disabled={controlBusy || (!isIntermission && softPausing)}
                  title="暂停自动演化（按空格键也可切换）"
                  onClick={() =>
                    runControl(() => pauseRun(run.id, false), {
                      softPause: !isIntermission,
                    })
                  }
                >
                  {!isIntermission && softPausing ? '本天结束暂停' : '⏸ 暂停'}
                </button>
                {isIntermission ? (
                  <button
                    type="button"
                    className="btn-primary btn-compact"
                    disabled={controlBusy}
                    onClick={() => runControl(() => startRun(run.id))}
                  >
                    ⏭ 立刻下一天
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn-danger-outline btn-compact"
                    disabled={controlBusy}
                    onClick={() => runControl(() => pauseRun(run.id, true))}
                  >
                    ⏹ 中止本日
                  </button>
                )}
              </>
            )}

            {!isFinished && (
              <div
                className="pace-control-group"
                role="group"
                aria-label="自动演化幕间停顿设置"
              >
                <span className="pace-label">幕间</span>
                {PACE_OPTIONS.map((opt) => {
                  const active = currentDayDelayMs === opt.ms;
                  return (
                    <button
                      key={opt.ms}
                      type="button"
                      className={`pace-pill num${active ? ' active' : ''}`}
                      aria-pressed={active}
                      title={opt.title}
                      onClick={() => handleUpdatePace({ dayDelayMs: opt.ms })}
                    >
                      {opt.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  className={`pace-pill pace-toggle${pauseOnDilemma ? ' active' : ''}`}
                  aria-pressed={pauseOnDilemma}
                  title="触发「天命抉择」时自动暂停自动演化，方便从容裁决"
                  onClick={() =>
                    handleUpdatePace({ pauseOnDilemma: !pauseOnDilemma })
                  }
                >
                  抉择停
                </button>
              </div>
            )}

            {run.currentDay >= 1 && (
              <a
                href={getExportRunUrl(run.id)}
                download
                className="btn-secondary btn-compact btn-export-link"
                title="导出完整史诗密档 Markdown 文件"
              >
                导出 .md
              </a>
            )}

            {run.ending && (
              <button
                type="button"
                className="btn-accent-outline btn-compact"
                onClick={() => setEndingOpen(true)}
              >
                封存报告
              </button>
            )}
          </div>

          <div className="telemetry-strip num">
            {thinkingNames.length > 0 ? (
              <span className="thinking-indicator">
                演算中：{thinkingNames.slice(0, 3).join('、')}
                {thinkingNames.length > 3 ? ` 等${thinkingNames.length}人` : ''}
              </span>
            ) : streamState === 'reconnecting' ? (
              <span className="stream-warn">电台重连中…</span>
            ) : null}
            <span
              className="token-counter"
              title={`输入 ${formatTokens(run.usage.inputTokens)} · 输出 ${formatTokens(run.usage.outputTokens)} · 思考 ${formatTokens(run.usage.thinkingTokens)} · 调用 ${run.usage.calls} 次`}
            >
              Token {formatTokens(run.usage.totalTokens)}
              {run.usage.thinkingTokens > 0
                ? ` (思 ${formatTokens(run.usage.thinkingTokens)})`
                : ''}
              · {run.usage.calls}次
            </span>
            {cacheHitRate !== null && (
              <span
                className={`cache-hit-badge${cacheHitRate >= 80 ? ' high' : ''}`}
                title={`缓存命中：${formatTokens(run.usage.cacheReadTokens)} / 总提示输入 ${formatTokens(promptTotalTokens)}（新增未缓存 ${formatTokens(run.usage.inputTokens)}） · 隔离角色会话(不加载个人 GEMINI.md/Skills) + --resume 增量复用 + 结束自动清理`}
              >
                ⚡ 缓存命中 {cacheHitRate.toFixed(1)}%
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Error Toast */}
      {toastError && (
        <div className="toast-banner hazard-trim-bottom" role="alert">
          <span>{toastError}</span>
          <button
            type="button"
            className="btn-icon-close"
            aria-label="关闭错误提示"
            onClick={() => setToastError(null)}
          >
            ×
          </button>
        </div>
      )}

      {/* Timeline Scrubber Bar */}
      <nav className="timeline-bar" aria-label="演化时间轴">
        <div className="timeline-step-btns">
          <button
            type="button"
            className="btn-step-nav"
            disabled={historyDays.length === 0 || replayDay === historyDays[0]}
            onClick={() => stepTimeline(-1)}
            title="上一天 (←)"
          >
            ◀ 上一天
          </button>
          <button
            type="button"
            className="btn-step-nav"
            disabled={replayDay === null}
            onClick={() => stepTimeline(1)}
            title="下一天 (→)"
          >
            下一天 ▶
          </button>
        </div>

        <div className="timeline-track">
          <button
            type="button"
            className={`day-chip live-chip${replayDay === null ? ' active' : ''}`}
            onClick={() => setReplayDay(null)}
          >
            实时
          </button>
          {historyDays.map((d) => (
            <button
              key={d}
              type="button"
              className={`day-chip num${replayDay === d ? ' active' : ''}`}
              onClick={() => setReplayDay(d)}
            >
              D{d}
            </button>
          ))}
          {historyDays.length === 0 && (
            <span className="timeline-placeholder">
              DAY 00 · 尚未生成历史快照
            </span>
          )}
        </div>
      </nav>

      {/* Inter-Day Reading & Intervention Countdown Bar */}
      {isIntermission && (
        <div className="intermission-banner" role="status" aria-live="polite">
          <div className="intermission-text num">
            <span className="ink-stamp stamp-ochre">幕间干预窗</span>
            <span>
              第 {run.currentDay} 天已结，距第 {run.currentDay + 1} 天黎明还有{' '}
              <strong>{remainSec}s</strong>
            </span>
            {run.pendingInterventions.length > 0 && (
              <span className="intermission-queued">
                已排程 {run.pendingInterventions.length} 项暗箱干预
              </span>
            )}
          </div>
          <div className="intermission-actions">
            {activeTab !== 'god' && (
              <button
                type="button"
                className="btn-intermission-god"
                disabled={controlBusy}
                onClick={() => {
                  setActiveTab('god');
                  void runControl(() => pauseRun(run.id, false));
                }}
              >
                ⚡ 停住并暗箱干预
              </button>
            )}
            <button
              type="button"
              className="btn-intermission-hold"
              disabled={controlBusy}
              onClick={() => runControl(() => pauseRun(run.id, false))}
            >
              ⏸ 停住慢慢看
            </button>
            <button
              type="button"
              className="btn-intermission-next"
              disabled={controlBusy}
              onClick={() => runControl(() => startRun(run.id))}
            >
              ⏭ 立刻进入第 {run.currentDay + 1} 天
            </button>
          </div>
          <div
            className="intermission-progress"
            style={{ transform: `scaleX(${remainRatio.toFixed(4)})` }}
            aria-hidden="true"
          />
        </div>
      )}

      {/* Replay Mode Banner with Hazard Trim */}
      {view.isReplay && (
        <div className="replay-banner">
          <span>
            正在回放第 {view.day} 天封存快照（键盘 ← / → 可逐日调阅）
          </span>
          <button
            type="button"
            className="btn-replay-exit"
            onClick={() => setReplayDay(null)}
          >
            返回实时监控
          </button>
        </div>
      )}

      {/* Main Theater Split */}
      <main className="theater-main">
        {/* Left: Wasteland Island Canvas + Epic Banner + Fate Dilemma + Roster */}
        <section className="stage-column" aria-label="孤岛沙盘">
          <div className="theater-world-strip">
            <div className="world-strip-left">
              {run.world ? (
                <>
                  <strong className="world-strip-name" title={run.world.epithet}>
                    🗺 {run.world.worldName}
                  </strong>
                  <span className="world-strip-biome">
                    {run.world.biomeName}
                  </span>
                  {run.world.mutators.length > 0 && (
                    <div className="world-strip-mutators">
                      {run.world.mutators.map((m) => (
                        <span
                          key={m.id}
                          className="world-strip-mutator"
                          title={m.effectSummary}
                        >
                          {m.icon} {m.name}
                        </span>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <span className="world-strip-biome">第四〇号漂流礁</span>
              )}
            </div>

            <div className="world-strip-right num">
              <span className="world-stat-pill" title="营地已建废土设施数">
                🏗 设施 {structuresCount}
              </span>
              <span className="world-stat-pill" title="已出土传奇遗物数">
                ✦ 遗物 {discoveredArtifactsCount}
              </span>
              <span className="world-stat-pill rose" title="当前存活已婚配偶对数">
                💍 配偶 {marriedPairsCount}对
              </span>
              <span className="world-stat-pill" title="岛上已形成秘密结社数">
                ⚑ 结社 {factionsCount}
              </span>
              <button
                type="button"
                className={`btn-romance-layer${showRomanceLinks ? ' active' : ''}`}
                aria-pressed={showRomanceLinks}
                title="在孤岛地图上显示/隐藏情欲心动、配偶金环与私会连线"
                onClick={() => setShowRomanceLinks((v) => !v)}
              >
                ❤ 情欲图层
              </button>
            </div>
          </div>

          <div className="stage-canvas-wrap">
            <IslandCanvas
              villagers={view.villagers}
              events={view.events}
              weather={view.weather}
              campfireLit={view.campfireLit}
              inscriptionsCount={view.inscriptions.length}
              selectedVillagerId={selectedVillager?.id ?? null}
              thinkingVillagerIds={view.thinkingVillagerIds}
              godView={godView}
              world={run.world}
              structures={view.structures}
              artifacts={view.artifacts}
              factions={view.factions}
              showRomanceLinks={showRomanceLinks}
              onSelectVillager={handleSelectVillager}
            />

            {epicBanner && (
              <aside
                className="epic-chronicle-banner"
                role="status"
                aria-label="史诗纪元转折"
              >
                <div className="epic-banner-body">
                  <div className="epic-banner-meta num">
                    <span className="epic-banner-era">
                      {epicBanner.eraName}
                    </span>
                    <span>·</span>
                    <span>DAY {String(epicBanner.day).padStart(2, '0')}</span>
                  </div>
                  <strong className="epic-banner-title">
                    {epicBanner.title}
                  </strong>
                  <p className="epic-banner-verse">{epicBanner.chronicle}</p>
                </div>
                <button
                  type="button"
                  className="btn-icon-close"
                  aria-label="关闭史诗播报"
                  onClick={() => setEpicBanner(null)}
                >
                  ×
                </button>
              </aside>
            )}
          </div>

          {/* Non-blocking Interactive Fate Dilemma Bar (hidden once run finishes) */}
          {run.activeDilemma && !view.isReplay && !isFinished && (
            <FateDilemmaBar
              dilemma={run.activeDilemma}
              autoPaused={dilemmaAutoPaused && run.status === 'paused'}
              onResolve={handleResolveDilemma}
            />
          )}

          <div className="roster-strip" aria-label="幸存者名册">
            {view.villagers.map((v) => {
              const alive = v.alive && !v.exiled;
              const selected = selectedVillager?.id === v.id;
              const thinking = view.thinkingVillagerIds.includes(v.id);
              const moodInfo = MOOD_LABELS[v.mood] ?? MOOD_LABELS.calm;
              const compactModel = compactRosterModel(v.modelId, v.effort);

              return (
                <button
                  key={v.id}
                  type="button"
                  className={`roster-chip${selected ? ' selected' : ''}${
                    !alive ? ' fallen' : ''
                  }${thinking ? ' thinking' : ''}`}
                  title={`${v.name} · ${v.roleTitle} · ${v.modelId} (${EFFORT_LABELS[v.effort]})`}
                  onClick={() => handleSelectVillager(v.id)}
                >
                  <span
                    className="roster-avatar"
                    style={{
                      borderColor: v.avatarColor,
                      color: v.avatarColor,
                    }}
                  >
                    {v.glyph}
                  </span>
                  <span className="roster-info">
                    <span className="roster-name-line">
                      <strong>{v.name}</strong>
                      <span
                        className="roster-mood"
                        style={{
                          color: alive ? moodInfo.tone : '#9a8f79',
                        }}
                      >
                        {v.exiled ? '放逐' : !v.alive ? '陨落' : moodInfo.label}
                      </span>
                    </span>
                    <span className="roster-sub num">
                      HP {v.hp} · {compactModel}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Right: 4-Tab Inspector */}
        <aside className="inspector-column" aria-label="观测与暗箱面板">
          <div
            className="inspector-tablist"
            role="tablist"
            aria-label="暗箱观测视图"
          >
            {TABS.map((tab, idx) => {
              const selected = activeTab === tab.id;
              const badgeCount =
                tab.id === 'god' && run.pendingInterventions.length > 0
                  ? run.pendingInterventions.length
                  : tab.id === 'chronicle' && view.legends.length > 0
                    ? view.legends.length
                    : null;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`tab-${tab.id}`}
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  className="inspector-tab"
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                >
                  <span>{tab.label}</span>
                  {badgeCount !== null && (
                    <span className="tab-count num">{badgeCount}</span>
                  )}
                </button>
              );
            })}
          </div>

          <div
            className="inspector-scroll"
            role="tabpanel"
            aria-labelledby={`tab-${activeTab}`}
          >
            {activeTab === 'feed' && (
              <FeedPanel
                day={view.day}
                headline={view.headline}
                weather={view.weather}
                events={view.events}
                appliedInterventions={view.appliedInterventions}
                godView={godView}
                world={run.world}
                onToggleGodView={setGodView}
                onSelectVillager={handleSelectVillager}
              />
            )}

            {activeTab === 'mind' && (
              <MindInspector
                villager={selectedVillager}
                allVillagers={view.villagers}
                isThinking={
                  selectedVillager
                    ? view.thinkingVillagerIds.includes(selectedVillager.id)
                    : false
                }
                world={run.world}
                artifacts={view.artifacts}
                factions={view.factions}
                events={view.events}
                onSelectVillager={handleSelectVillager}
              />
            )}

            {activeTab === 'chronicle' && (
              <ChroniclePanel
                era={view.era}
                legends={view.legends}
                history={run.history}
                activeDay={view.day}
                maxVillagers={run.config.villagerCount}
                inscriptions={view.inscriptions}
                rumors={view.rumors}
                villagers={view.villagers}
                world={run.world}
                structures={view.structures}
                artifacts={view.artifacts}
                factions={view.factions}
                onSelectVillager={handleSelectVillager}
              />
            )}

            {activeTab === 'god' && (
              <GodHandPanel
                interventionsMeta={presets?.interventions}
                pendingInterventions={run.pendingInterventions}
                villagers={run.villagers}
                meddlingCount={run.meddlingCount ?? 0}
                runStatus={run.status}
                isReplay={view.isReplay}
                intermissionActive={isIntermission}
                onReturnLive={() => setReplayDay(null)}
                onPauseForDrafting={() => {
                  if (isIntermission) {
                    void runControl(() => pauseRun(run.id, false));
                  }
                }}
                onLaunchTomorrow={() => {
                  if (isIntermission) {
                    void runControl(() => startRun(run.id));
                  } else if (!isRunning && !isFinished) {
                    void runControl(() => stepRun(run.id));
                  }
                }}
                onQueueIntervention={async (payload: {
                  type: GodInterventionType;
                  targetVillagerId?: string;
                  customText?: string;
                }) => {
                  const res = await queueIntervention(run.id, payload);
                  setRun((prev) =>
                    prev
                      ? { ...prev, pendingInterventions: res.pendingInterventions }
                      : prev,
                  );
                }}
                onCancelIntervention={async (interventionId) => {
                  const res = await cancelIntervention(run.id, interventionId);
                  setRun((prev) =>
                    prev
                      ? { ...prev, pendingInterventions: res.pendingInterventions }
                      : prev,
                  );
                }}
              />
            )}
          </div>
        </aside>
      </main>

      <EndingModal
        open={endingOpen}
        runId={run.id}
        runTitle={run.config.title}
        defaultModelId={run.config.defaultModelId}
        defaultEffort={run.config.defaultEffort}
        ending={run.ending}
        usage={run.usage}
        world={run.world}
        structures={view.structures}
        artifacts={view.artifacts}
        factions={view.factions}
        villagers={run.villagers}
        legends={run.legends}
        onClose={() => setEndingOpen(false)}
        onReplayFromDayOne={() => {
          if (historyDays.length > 0) {
            setReplayDay(historyDays[0]);
          }
        }}
        onNewExperiment={handleBackToLobby}
        onSelectVillager={handleSelectVillager}
        onChronicleGenerated={(updatedRun) => setRun(updatedRun)}
      />
    </div>
  );
}
