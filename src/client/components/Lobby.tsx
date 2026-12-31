import { useEffect, useMemo, useState } from 'react';
import type {
  AgyModelFamily,
  AgyModelsResponse,
  EffortLevel,
  GameConfig,
  GameRun,
  RosterSlotConfig,
  RunSummary,
  ScenarioId,
  WorldBiomeId,
  ZoneId,
} from '../../shared/types.js';
import {
  SCENARIO_PRESETS,
  VILLAGER_ARCHETYPES,
  type ScenarioPreset,
  type VillagerArchetype,
} from '../../shared/presets.js';
import { WORLD_LORE } from '../../shared/lore.js';
import {
  WORLD_BIOMES,
  generateIslandWorld,
  getWorldZone,
} from '../../shared/worldGen.js';
import { createRun, deleteRun, fetchModels, fetchRuns } from '../api.js';
import {
  EFFORT_LABELS,
  RUN_STATUS_META,
  formatRelativeDate,
  formatTokens,
  makeDefaultTitle,
  pickDefaultModelSelection,
  shortModelLabel,
} from '../utils.js';
import { SquadBuilder } from './SquadBuilder.js';
import { WorldPreviewMap } from './WorldPreviewMap.js';

function randomWorldSeed(): number {
  return Math.floor(100000 + Math.random() * 899999);
}

interface LobbyProps {
  scenarios?: ScenarioPreset[];
  archetypes?: VillagerArchetype[];
  onEnterRun: (run: GameRun) => void;
  onOpenRunById: (runId: string) => void;
}

function scarcityLevel(sc: ScenarioPreset): number {
  const total =
    sc.startingGranary.fish +
    sc.startingGranary.wood +
    sc.startingGranary.water;
  if (total <= 12) return 5;
  if (total <= 18) return 4;
  if (total <= 21) return 3;
  return 2;
}

function ThreatMeter({ level, label }: { level: number; label: string }) {
  return (
    <span className="threat-meter" title={`${label} ${level}/5`}>
      <span className="threat-label">{label}</span>
      <span className="threat-pips" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((i) => (
          <i
            key={i}
            className={`threat-pip${i <= level ? ' on' : ''}${
              level >= 4 && i <= level ? ' high' : ''
            }`}
          />
        ))}
      </span>
    </span>
  );
}

export function Lobby({
  scenarios = SCENARIO_PRESETS,
  archetypes = VILLAGER_ARCHETYPES,
  onEnterRun,
  onOpenRunById,
}: LobbyProps) {
  const [modelsResp, setModelsResp] = useState<AgyModelsResponse | null>(null);
  const [modelsLoading, setModelsLoading] = useState(true);
  const [modelsError, setModelsError] = useState<string | null>(null);

  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [runsLoading, setRunsLoading] = useState(true);
  const [runsError, setRunsError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Config form state
  const [title, setTitle] = useState<string>(() => makeDefaultTitle());
  const [selectedFamily, setSelectedFamily] = useState<string>('');
  const [selectedEffort, setSelectedEffort] = useState<EffortLevel>('low');
  const [selectedModelId, setSelectedModelId] = useState<string>('');
  const [worldBiome, setWorldBiome] = useState<WorldBiomeId | 'random'>('random');
  const [seed, setSeed] = useState<number>(() => randomWorldSeed());
  const [selectedPreviewZone, setSelectedPreviewZone] = useState<ZoneId | null>('campfire');
  const [loreOpen, setLoreOpen] = useState<boolean>(true);
  const [roster, setRoster] = useState<RosterSlotConfig[]>([]);
  const [totalDays, setTotalDays] = useState<number>(40);
  const [concurrency, setConcurrency] = useState<number>(4);
  const [cleanupAgySessions, setCleanupAgySessions] = useState<boolean>(true);
  const [scenario, setScenario] = useState<ScenarioId>('standard');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const previewWorld = useMemo(
    () => generateIslandWorld(seed, worldBiome),
    [seed, worldBiome],
  );

  const activePreviewZone = useMemo(
    () =>
      selectedPreviewZone
        ? getWorldZone(previewWorld, selectedPreviewZone)
        : previewWorld.zones[0],
    [previewWorld, selectedPreviewZone],
  );

  const loadModels = async (refresh = false) => {
    setModelsLoading(true);
    setModelsError(null);
    try {
      const resp = await fetchModels(refresh);
      setModelsResp(resp);
      if (resp.families.length > 0) {
        const currentFam = resp.families.find((f) => f.family === selectedFamily);
        if (!currentFam) {
          const picked = pickDefaultModelSelection(resp.families);
          setSelectedFamily(picked.family);
          setSelectedEffort(picked.effort);
          setSelectedModelId(picked.modelId);
        } else {
          const eff =
            currentFam.efforts.find((e) => e.effort === selectedEffort) ??
            currentFam.efforts[0];
          setSelectedEffort(eff.effort);
          setSelectedModelId(eff.modelId);
        }
      }
    } catch (err) {
      setModelsError(
        err instanceof Error ? err.message : '无法读取本地 agy 模型列表',
      );
    } finally {
      setModelsLoading(false);
    }
  };

  const loadRuns = async () => {
    setRunsLoading(true);
    setRunsError(null);
    try {
      const list = await fetchRuns();
      setRuns(list);
    } catch (err) {
      setRunsError(err instanceof Error ? err.message : '无法加载历史实验档案');
    } finally {
      setRunsLoading(false);
    }
  };

  useEffect(() => {
    void loadModels(false);
    void loadRuns();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const families: AgyModelFamily[] = modelsResp?.families ?? [];
  const activeFamilyObj = useMemo(
    () => families.find((f) => f.family === selectedFamily) ?? families[0],
    [families, selectedFamily],
  );

  const handleFamilyChange = (familyKey: string) => {
    setSelectedFamily(familyKey);
    const fam = families.find((f) => f.family === familyKey);
    if (!fam || fam.efforts.length === 0) return;
    const match =
      fam.efforts.find((e) => e.effort === selectedEffort) ?? fam.efforts[0];
    setSelectedEffort(match.effort);
    setSelectedModelId(match.modelId);
  };

  const handleEffortChange = (effort: EffortLevel) => {
    if (!activeFamilyObj) return;
    const match = activeFamilyObj.efforts.find((e) => e.effort === effort);
    if (!match) return;
    setSelectedEffort(match.effort);
    setSelectedModelId(match.modelId);
  };

  const handleStartExperiment = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!selectedModelId) {
      setSubmitError('请先选择可用的 agy AI 模型后再投放孤岛。');
      return;
    }

    if (roster.length < 4 || roster.length > 12) {
      setSubmitError('投放编队人数须在 4 至 12 人之间。');
      return;
    }

    const clampedDays = Math.max(3, Math.min(100, Math.round(totalDays || 40)));
    const clampedConc = Math.max(1, Math.min(8, concurrency));

    const payload: Partial<GameConfig> = {
      title: title.trim() || makeDefaultTitle(),
      scenario,
      worldBiome,
      seed: Number.isFinite(seed) ? Math.floor(Math.abs(seed)) : randomWorldSeed(),
      totalDays: clampedDays,
      villagerCount: roster.length,
      defaultModelId: selectedModelId,
      defaultEffort: selectedEffort,
      concurrency: clampedConc,
      cleanupAgySessions,
      roster,
    };

    setSubmitting(true);
    try {
      const run = await createRun(payload);
      onEnterRun(run);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : '创建实验失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteRun = async (id: string) => {
    setDeletingId(id);
    try {
      await deleteRun(id);
      setRuns((prev) => prev.filter((r) => r.id !== id));
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="lobby-page">
      <header className="lobby-masthead">
        <div className="masthead-inner">
          <div className="masthead-brand">
            <svg
              className="masthead-emblem"
              viewBox="0 0 64 64"
              width="58"
              height="58"
              aria-hidden="true"
            >
              {/* Weathered radar & wasteland compass seal */}
              <circle
                cx="32"
                cy="32"
                r="29"
                fill="#11120e"
                stroke="#d9622b"
                strokeWidth="1.6"
                strokeDasharray="6 3"
              />
              <circle
                cx="32"
                cy="32"
                r="21"
                fill="none"
                stroke="rgba(126, 163, 82, 0.45)"
                strokeWidth="1"
              />
              <circle
                cx="32"
                cy="32"
                r="11"
                fill="none"
                stroke="rgba(236, 225, 201, 0.25)"
                strokeWidth="1"
              />
              <line x1="32" y1="3" x2="32" y2="61" stroke="rgba(236, 225, 201, 0.18)" strokeWidth="1" />
              <line x1="3" y1="32" x2="61" y2="32" stroke="rgba(236, 225, 201, 0.18)" strokeWidth="1" />
              {/* Radar wedge */}
              <path
                d="M32 32 L50 18 A23 23 0 0 1 55 32 Z"
                fill="rgba(126, 163, 82, 0.22)"
              />
              {/* Craggy island & obelisk */}
              <path
                d="M15 41 L24 30 L32 34 L41 27 L49 41 Z"
                fill="#29261d"
                stroke="#ece1c9"
                strokeWidth="1.3"
              />
              <polygon points="32,12 35,28 32,32 29,28" fill="#a76bf7" />
              <circle cx="32" cy="32" r="2.6" fill="#d9622b" />
            </svg>

            <div>
              <div className="masthead-title-row">
                <h1 className="lobby-title">荒岛四十天</h1>
                <span className="sector-stamp">SECTOR-40 // 暗箱投放终端</span>
              </div>
              <p className="lobby-subtitle">
                盐蚀孤岛多 AI 文明暗箱实验 · agy 本地引擎驱动
              </p>
            </div>
          </div>

          <div className="masthead-status">
            {modelsLoading ? (
              <span className="agy-status loading">正在扫描本地 agy 电台频道…</span>
            ) : modelsResp?.available ? (
              <span className="agy-status ok">
                agy 信号已锁定 · {modelsResp.families.length} 个模型族
              </span>
            ) : (
              <span className="agy-status warn">
                agy 离线：{modelsResp?.error ?? modelsError ?? '请检查 CLI 登录状态'}
              </span>
            )}
          </div>
        </div>
      </header>

      <main className="lobby-grid">
        {/* Left: New Experiment Configuration */}
        <section
          className="lobby-workbench wasteland-frame"
          aria-labelledby="config-heading"
        >
          <div className="section-head">
            <h2 id="config-heading" className="section-title">
              孤岛实验投放参数
            </h2>
            <span className="ink-stamp stamp-rust">暗箱封控</span>
          </div>

          <form className="config-form" onSubmit={handleStartExperiment}>
            {/* Title */}
            <div className="form-row">
              <label className="field-label" htmlFor="exp-title">
                实验档案编号
              </label>
              <input
                id="exp-title"
                type="text"
                className="input-text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="例如：盐蚀档案 #1231-1100"
                maxLength={60}
              />
            </div>

            {/* Model + Effort */}
            <div className="form-split">
              <div className="form-row">
                <div className="field-label-row">
                  <label className="field-label" htmlFor="model-family">
                    AI 模型族
                  </label>
                  <button
                    type="button"
                    className="btn-link"
                    disabled={modelsLoading}
                    onClick={() => loadModels(true)}
                  >
                    {modelsLoading ? '扫描中…' : '刷新模型'}
                  </button>
                </div>
                {families.length > 0 ? (
                  <select
                    id="model-family"
                    className="input-select"
                    value={activeFamilyObj?.family ?? ''}
                    onChange={(e) => handleFamilyChange(e.target.value)}
                  >
                    {families.map((fam) => (
                      <option key={fam.family} value={fam.family}>
                        {fam.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="field-warning">
                    {modelsLoading
                      ? '正在扫描可用 agy 模型…'
                      : modelsResp?.error ||
                        modelsError ||
                        '未检测到可用 agy 模型，请确认 agy CLI 可正常运行后点击刷新。'}
                  </div>
                )}
                {selectedModelId && (
                  <span className="field-hint">
                    实际调用 ID：{selectedModelId}
                  </span>
                )}
              </div>

              <div className="form-row">
                <span className="field-label">思维强度</span>
                {activeFamilyObj && activeFamilyObj.efforts.length > 0 ? (
                  <div
                    className="segmented-control effort-group"
                    role="radiogroup"
                    aria-label="思维强度"
                  >
                    {activeFamilyObj.efforts.map((eff) => {
                      const active = selectedEffort === eff.effort;
                      return (
                        <button
                          key={eff.effort}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={`seg-option${active ? ' active' : ''}`}
                          onClick={() => handleEffortChange(eff.effort)}
                        >
                          {EFFORT_LABELS[eff.effort] ?? eff.effort}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="field-hint">选择模型后显示可用思维档位</div>
                )}
              </div>
            </div>

            {/* World Lore Dossier (Collapsible) */}
            <div className="lore-briefing-panel">
              <div className="lore-briefing-head">
                <div className="squad-title-group">
                  <span className="squad-kicker">WORLD LORE</span>
                  <h3 className="squad-heading">{WORLD_LORE.title}</h3>
                  <span className="lore-era-tag">{WORLD_LORE.eraTag}</span>
                </div>
                <button
                  type="button"
                  className="btn-link"
                  aria-expanded={loreOpen}
                  onClick={() => setLoreOpen((v) => !v)}
                >
                  {loreOpen ? '收起档案' : '展开世界观档案'}
                </button>
              </div>
              {loreOpen && (
                <div className="lore-briefing-grid">
                  {WORLD_LORE.lobbyBriefing.map((card) => (
                    <article key={card.code} className="lore-card">
                      <span className="lore-card-code num">{card.code}</span>
                      <strong className="lore-card-title">{card.title}</strong>
                      <p className="lore-card-body">{card.body}</p>
                    </article>
                  ))}
                </div>
              )}
            </div>

            {/* Dwarf Fortress Style Procedural World Forge */}
            <div className="world-forge-panel">
              <div className="world-forge-head">
                <div className="squad-title-group">
                  <span className="squad-kicker">WORLD FORGE</span>
                  <h3 className="squad-heading">矮人要塞 · 随机世界锻造台</h3>
                  <span className="world-forge-name-pill">
                    {previewWorld.worldName} · {previewWorld.biomeName}
                  </span>
                </div>

                <div className="world-seed-controls">
                  <label className="seed-input-wrap">
                    <span>种子</span>
                    <input
                      type="number"
                      className="input-number compact seed-input num"
                      value={seed}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val)) setSeed(Math.floor(Math.abs(val)));
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                        }
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn-secondary btn-compact"
                    onClick={() => setSeed(randomWorldSeed())}
                  >
                    🎲 重铸新世界
                  </button>
                </div>
              </div>

              {/* Biome Picker */}
              <div
                className="biome-picker-row"
                role="radiogroup"
                aria-label="生物群系选择"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={worldBiome === 'random'}
                  className={`biome-chip${worldBiome === 'random' ? ' active' : ''}`}
                  onClick={() => setWorldBiome('random')}
                >
                  <span className="biome-chip-top">
                    <strong>🎲 完全随机</strong>
                  </span>
                  <span className="biome-chip-sub">按种子自动演化群系</span>
                </button>
                {WORLD_BIOMES.map((b) => {
                  const active = worldBiome === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={`biome-chip${active ? ' active' : ''}`}
                      title={b.tagline}
                      onClick={() => setWorldBiome(b.id)}
                    >
                      <span className="biome-chip-top">
                        <i
                          className="biome-swatch"
                          style={{ backgroundColor: b.palette.accent }}
                        />
                        <strong>{b.name}</strong>
                      </span>
                      <span className="biome-chip-sub">{b.climateTag}</span>
                    </button>
                  );
                })}
              </div>

              {/* Live Canvas Preview + DF World Dossier */}
              <div className="world-forge-body">
                <div className="world-forge-map-col">
                  <WorldPreviewMap
                    world={previewWorld}
                    selectedZoneId={selectedPreviewZone}
                    onSelectZone={setSelectedPreviewZone}
                  />
                </div>

                <div className="world-forge-info-col">
                  <div className="world-title-banner">
                    <div className="world-title-main">
                      <strong>{previewWorld.worldName}</strong>
                      <span className="world-epithet">{previewWorld.epithet}</span>
                    </div>
                    <div className="world-title-badges">
                      <span className="world-biome-tag">{previewWorld.biomeName}</span>
                      <span className="world-climate-tag">{previewWorld.climateTag}</span>
                      <span className="world-artifact-hint num">
                        ✦ 埋藏 {previewWorld.hiddenArtifacts.length} 件传奇遗物
                      </span>
                    </div>
                  </div>

                  {/* Selected Procedural Landmark Detail */}
                  {activePreviewZone && (
                    <div className="world-zone-card">
                      <div className="world-zone-top">
                        <span
                          className="world-zone-sym"
                          style={{
                            borderColor: activePreviewZone.accent,
                            color: activePreviewZone.accent,
                          }}
                        >
                          {activePreviewZone.symbol}
                        </span>
                        <strong>{activePreviewZone.name}</strong>
                        <span className="world-zone-metrics num">
                          隐秘 {activePreviewZone.privacy}% · 危险{' '}
                          {activePreviewZone.hazardLevel}% · 丰度 ×
                          {activePreviewZone.richness.toFixed(2)}
                        </span>
                      </div>
                      <p className="world-zone-history">
                        {activePreviewZone.historyLine}
                      </p>
                    </div>
                  )}

                  {/* World Mutators */}
                  {previewWorld.mutators.length > 0 && (
                    <div className="world-mutator-list">
                      {previewWorld.mutators.map((m) => (
                        <div key={m.id} className="world-mutator-chip">
                          <strong>
                            {m.icon} {m.name}
                          </strong>
                          <span>{m.effectSummary}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Dwarf Fortress Pre-History Scroll */}
                  <div className="world-history-box">
                    <div className="world-history-label">创世前史年表</div>
                    <ul className="world-history-list">
                      {previewWorld.history.map((ev) => (
                        <li key={ev.id} className={`world-history-item tone-${ev.tone}`}>
                          <span className="wh-year num">{ev.yearLabel}</span>
                          <strong className="wh-title">{ev.title}</strong>
                          <p className="wh-summary">{ev.summary}</p>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </div>

            {/* Active Squad + AI Forge + Character Vault */}
            <SquadBuilder
              archetypes={archetypes}
              families={families}
              defaultFamily={activeFamilyObj?.family ?? selectedFamily}
              defaultModelId={selectedModelId}
              defaultEffort={selectedEffort}
              onRosterChange={setRoster}
            />

            {/* Total days + concurrency + cleanup toggle */}
            <div className="form-split">
              <div className="form-row">
                <label className="field-label" htmlFor="total-days">
                  观测周期（天）
                </label>
                <div className="days-control-row">
                  <div
                    className="segmented-control"
                    role="radiogroup"
                    aria-label="快捷天数"
                  >
                    {[10, 20, 40].map((d) => (
                      <button
                        key={d}
                        type="button"
                        role="radio"
                        aria-checked={totalDays === d}
                        className={`seg-option${totalDays === d ? ' active' : ''}`}
                        onClick={() => setTotalDays(d)}
                      >
                        {d}天
                      </button>
                    ))}
                  </div>
                  <input
                    id="total-days"
                    type="number"
                    className="input-number"
                    min={3}
                    max={100}
                    value={totalDays}
                    onChange={(e) => setTotalDays(Number(e.target.value))}
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="field-label-row">
                  <label className="field-label" htmlFor="concurrency-input">
                    每日并发思考数
                  </label>
                  <span className="field-value-strong num">
                    {concurrency} 并发
                  </span>
                </div>
                <input
                  id="concurrency-input"
                  type="range"
                  className="input-range"
                  min={1}
                  max={8}
                  value={concurrency}
                  onChange={(e) => setConcurrency(Number(e.target.value))}
                />
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={cleanupAgySessions}
                    onChange={(e) => setCleanupAgySessions(e.target.checked)}
                  />
                  <span>自动清理 agy 临时会话（保持本地记录整洁）</span>
                </label>
              </div>
            </div>

            {/* Scenario Presets */}
            <div className="form-row">
              <span className="field-label">孤岛剧本卷宗</span>
              <div
                className="scenario-grid"
                role="radiogroup"
                aria-label="岛屿剧本"
              >
                {scenarios.map((sc) => {
                  const active = scenario === sc.id;
                  const scarcity = scarcityLevel(sc);
                  const stormThreat = Math.min(5, Math.max(1, Math.round(sc.stormBias * 20)));

                  return (
                    <button
                      key={sc.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={`scenario-card${active ? ' active' : ''}`}
                      onClick={() => setScenario(sc.id)}
                    >
                      <div className="scenario-top">
                        <strong className="scenario-name">{sc.name}</strong>
                        <span className="scenario-tagline">{sc.tagline}</span>
                      </div>
                      <p className="scenario-desc">{sc.description}</p>
                      <div className="scenario-meters">
                        <ThreatMeter label="匮乏" level={scarcity} />
                        <ThreatMeter label="风暴" level={stormThreat} />
                      </div>
                      <div className="scenario-stats num">
                        <span>公仓 🐟{sc.startingGranary.fish}</span>
                        <span>🪵{sc.startingGranary.wood}</span>
                        <span>💧{sc.startingGranary.water}</span>
                        <span>饥饿+{sc.hungerRate}/日</span>
                      </div>
                      <p className="scenario-quote">{sc.openingInscription}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {submitError && (
              <p className="form-error" role="alert">
                {submitError}
              </p>
            )}

            <div className="submit-bar">
              <button
                type="submit"
                className="btn-primary btn-launch"
                disabled={submitting || !selectedModelId || roster.length < 4}
              >
                {submitting
                  ? '正在投放荒岛…'
                  : `投放孤岛 · ${roster.length}人开局`}
              </button>
            </div>
          </form>
        </section>

        {/* Right: Saved Experiments Archive */}
        <aside
          className="lobby-archive wasteland-frame"
          aria-labelledby="archive-heading"
        >
          <div className="section-head">
            <h2 id="archive-heading" className="section-title">
              封存实验卷宗 ({runs.length})
            </h2>
            <button
              type="button"
              className="btn-link"
              onClick={() => loadRuns()}
            >
              刷新
            </button>
          </div>

          {runsLoading ? (
            <p className="muted-line">正在调取历史实验卷宗…</p>
          ) : runsError ? (
            <div className="field-warning">{runsError}</div>
          ) : runs.length === 0 ? (
            <div className="empty-state">
              <p className="empty-title">卷宗柜空置</p>
              <p className="empty-desc">
                在左侧设定模型与荒岛剧本，投放首批 AI 样本后，所有演化日志与每日快照将自动归档于此。
              </p>
            </div>
          ) : (
            <ul className="archive-list">
              {runs.map((r) => {
                const statusInfo = RUN_STATUS_META[r.status] ?? RUN_STATUS_META.idle;
                const scenarioName =
                  scenarios.find((s) => s.id === r.scenario)?.name ?? r.scenario;
                const isConfirming = confirmDeleteId === r.id;

                return (
                  <li key={r.id} className="archive-item">
                    <div className="archive-top">
                      <strong className="archive-title">{r.title}</strong>
                      <span className={`run-status-pill ${statusInfo.className}`}>
                        {statusInfo.label}
                      </span>
                    </div>

                    {(r.worldName || r.biomeName) && (
                      <div className="archive-world-row">
                        {r.worldName && (
                          <span className="archive-world-badge">
                            🗺 {r.worldName}
                          </span>
                        )}
                        {r.biomeName && (
                          <span className="archive-biome-badge">
                            {r.biomeName}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="archive-meta num">
                      <span>
                        第 {r.currentDay} / {r.totalDays} 天
                      </span>
                      <span>·</span>
                      <span>
                        幸存 {r.aliveCount} / {r.villagerCount}
                      </span>
                      <span>·</span>
                      <span>{scenarioName}</span>
                    </div>

                    <div className="archive-sub num">
                      <span>
                        {shortModelLabel(r.defaultModelId)} (
                        {EFFORT_LABELS[r.defaultEffort] ?? r.defaultEffort})
                      </span>
                      <span>·</span>
                      <span>Token {formatTokens(r.totalTokens)}</span>
                      <span>·</span>
                      <span>{formatRelativeDate(r.updatedAt)}</span>
                    </div>

                    {r.endingArchetype && (
                      <p className="archive-ending">
                        文明定性：{r.endingArchetype}
                      </p>
                    )}

                    <div className="archive-actions">
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => onOpenRunById(r.id)}
                      >
                        {r.status === 'completed' ? '进入回放' : '进入观察'}
                      </button>

                      {isConfirming ? (
                        <div className="confirm-delete-row">
                          <button
                            type="button"
                            className="btn-danger-solid"
                            disabled={deletingId === r.id}
                            onClick={() => handleDeleteRun(r.id)}
                          >
                            {deletingId === r.id ? '销毁中…' : '确认销毁'}
                          </button>
                          <button
                            type="button"
                            className="btn-subtle"
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            取消
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="btn-subtle btn-danger-text"
                          onClick={() => setConfirmDeleteId(r.id)}
                        >
                          删除
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>
      </main>
    </div>
  );
}
