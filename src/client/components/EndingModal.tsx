import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  CampFaction,
  CampStructure,
  EffortLevel,
  EndingSummary,
  GameRun,
  GeneratedWorld,
  IslandArtifact,
  LegendEntry,
  TokenUsage,
  VillagerState,
} from '../../shared/types.js';
import { generateChronicle, getExportRunUrl } from '../api.js';
import { wastelandAudio } from '../sound.js';
import { formatDuration, formatTokens, shortModelLabel } from '../utils.js';
import '../panels-extra.css';

interface EndingModalProps {
  open: boolean;
  runId: string;
  runTitle: string;
  defaultModelId: string;
  defaultEffort: EffortLevel;
  ending: EndingSummary | undefined;
  usage: TokenUsage;
  onClose: () => void;
  onReplayFromDayOne: () => void;
  onNewExperiment: () => void;
  onSelectVillager: (villagerId: string) => void;
  onChronicleGenerated: (run: GameRun) => void;
  world?: GeneratedWorld;
  structures?: CampStructure[];
  artifacts?: IslandArtifact[];
  factions?: CampFaction[];
  villagers?: VillagerState[];
  legends?: LegendEntry[];
}

export function EndingModal({
  open,
  runId,
  runTitle,
  defaultModelId,
  defaultEffort,
  ending,
  usage,
  onClose,
  onReplayFromDayOne,
  onNewExperiment,
  onSelectVillager,
  onChronicleGenerated,
  world,
  structures,
  artifacts,
  factions,
  villagers,
  legends,
}: EndingModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [chronicleLoading, setChronicleLoading] = useState(false);
  const [chronicleError, setChronicleError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && ending) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, ending]);

  // Light-dismiss fallback when <dialog closedby="any"> is unsupported
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if ('closedBy' in HTMLDialogElement.prototype) return;

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  const handleClose = () => {
    if (dialogRef.current) {
      dialogRef.current.returnValue = '';
    }
    onClose();
  };

  const handleSummonHistorian = async () => {
    setChronicleLoading(true);
    setChronicleError(null);
    wastelandAudio.playStoneThud();
    try {
      const res = await generateChronicle(runId, {
        modelId: defaultModelId,
        effort: defaultEffort,
      });
      onChronicleGenerated(res.run);
      wastelandAudio.playChime();
    } catch (err) {
      setChronicleError(
        err instanceof Error ? err.message : '史官撰史失败，请稍后重试',
      );
    } finally {
      setChronicleLoading(false);
    }
  };

  const legacyStats = useMemo(() => {
    const structureList = structures ?? [];
    const artifactList = artifacts ?? [];
    const factionList = factions ?? [];

    let marriedPairs = 0;
    let affairsOrScandals = 0;

    if (villagers && villagers.length > 0) {
      const spouseKeys = new Set<string>();
      const loverKeys = new Set<string>();
      let affairSum = 0;
      for (const v of villagers) {
        if (v.spouseId) {
          const k =
            v.id < v.spouseId
              ? `${v.id}--${v.spouseId}`
              : `${v.spouseId}--${v.id}`;
          spouseKeys.add(k);
        }
        for (const lid of v.loverIds ?? []) {
          if (lid !== v.spouseId) {
            const k = v.id < lid ? `${v.id}--${lid}` : `${lid}--${v.id}`;
            loverKeys.add(k);
          }
        }
        affairSum += v.stats.affairsCount ?? 0;
      }
      marriedPairs = spouseKeys.size;
      const scandalLegends = (legends ?? []).filter(
        (l) => l.tone === 'scandal',
      ).length;
      affairsOrScandals = Math.max(
        Math.ceil(affairSum / 2),
        loverKeys.size,
        scandalLegends,
      );
    } else if (legends && legends.length > 0) {
      marriedPairs = legends.filter(
        (l) => l.tone === 'romance' && /婚|誓|夫妻|伴侣/.test(`${l.title}${l.chronicle}`),
      ).length;
      affairsOrScandals = legends.filter((l) => l.tone === 'scandal').length;
    } else if (ending) {
      marriedPairs = ending.awards.filter((a) =>
        /婚|侣|夫妻/.test(`${a.title}${a.reason}`),
      ).length;
      affairsOrScandals = ending.awards.filter((a) =>
        /偷情|红颜|多情|修罗|私情|风流/.test(`${a.title}${a.reason}`),
      ).length;
    }

    const hasLegacySection =
      Boolean(world) ||
      structureList.length > 0 ||
      artifactList.length > 0 ||
      factionList.length > 0 ||
      marriedPairs > 0 ||
      affairsOrScandals > 0;

    return {
      hasLegacySection,
      marriedPairs,
      affairsOrScandals,
      structureList,
      artifactList,
      factionList,
    };
  }, [world, structures, artifacts, factions, villagers, legends, ending]);

  const saga = ending?.chronicleSaga;

  return (
    <dialog
      ref={dialogRef}
      className="ending-dialog"
      aria-labelledby="ending-dialog-title"
      onClose={handleClose}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      {ending && (
        <div className="ending-shell">
          <div className="ending-sticky-head">
            <div className="ending-hazard-bar hazard-trim-bottom">
              <span className="ending-dossier-code">
                SECTOR-40 · 实验终结封存报告
              </span>
              <div className="ending-bar-right">
                <span className="ink-stamp stamp-crimson">已封存</span>
                <button
                  type="button"
                  className="btn-icon-close"
                  aria-label="关闭终局报告"
                  onClick={onClose}
                >
                  ×
                </button>
              </div>
            </div>

            <header className="ending-header">
              <div className="ending-crest-row">
                <svg
                  className="ending-crest-svg"
                  viewBox="0 0 88 88"
                  width="58"
                  height="58"
                  aria-hidden="true"
                >
                  <circle
                    cx="44"
                    cy="44"
                    r="40"
                    fill="none"
                    stroke="#d9622b"
                    strokeWidth="2"
                    strokeDasharray="6 3"
                  />
                  <circle
                    cx="44"
                    cy="44"
                    r="33"
                    fill="rgba(217, 98, 43, 0.1)"
                    stroke="#d6a127"
                    strokeWidth="1.2"
                  />
                  <polygon
                    points="44,15 51,37 73,44 51,51 44,73 37,51 15,44 37,37"
                    fill="none"
                    stroke="#ece1c9"
                    strokeWidth="1.5"
                  />
                  <circle cx="44" cy="44" r="5" fill="#d9622b" />
                </svg>
                <div className="ending-stamp-seal" aria-hidden="true">
                  文明定性
                </div>
              </div>

              <p className="ending-run-name">{runTitle}</p>
              <h1 id="ending-dialog-title" className="ending-archetype">
                {ending.archetype}
              </h1>
              <p className="ending-subtitle">{ending.subtitle}</p>

              {/* Procedural World Crest Banner */}
              {world && (
                <div className="pe-ending-world-banner">
                  <div className="pe-ending-world-line">
                    <span className="pe-ending-world-name">
                      {world.worldName}
                    </span>
                    <span className="pe-ending-world-epithet">
                      「{world.epithet}」
                    </span>
                    <span className="pe-biome-tag">{world.biomeName}</span>
                    <span className="pe-world-seed num">
                      SEED #{world.seed}
                    </span>
                  </div>
                  {world.mutators.length > 0 && (
                    <div className="pe-ending-mutators">
                      {world.mutators.map((m) => (
                        <span
                          key={m.id}
                          className="pe-mutator-chip"
                          title={m.effectSummary}
                        >
                          <span>{m.icon}</span>
                          <span>{m.name}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {(ending.godStyle || ending.meddlingCount !== undefined) && (
                <div className="ending-godstyle-row num">
                  {ending.godStyle && (
                    <span className="ink-stamp stamp-violet">
                      暗箱风格：{ending.godStyle}
                    </span>
                  )}
                  {ending.meddlingCount !== undefined && (
                    <span className="ending-meddling-meta">
                      神明扰动 {ending.meddlingCount} 次
                    </span>
                  )}
                </div>
              )}
            </header>
          </div>

          <div className="ending-scroll-body">
            <p className="ending-epilogue">{ending.epilogue}</p>

            {/* AI Wasteland Historian Saga */}
            <section
              className="historian-section"
              aria-label="废土吟游史官定本"
            >
              <div className="historian-toolbar">
                <h2 className="sub-heading">废土史官定本</h2>
                <button
                  type="button"
                  className={`btn-accent-outline${chronicleLoading ? ' pulse-loading' : ''}`}
                  disabled={chronicleLoading}
                  onClick={handleSummonHistorian}
                >
                  {chronicleLoading
                    ? '史官研墨撰史中…'
                    : saga
                      ? '重新召请 agy 史官撰史'
                      : '召请 agy 史官撰史'}
                </button>
              </div>

              {chronicleError && (
                <p className="form-error" role="alert">
                  {chronicleError}
                </p>
              )}

              {saga && (
                <div className="saga-card">
                  <div className="saga-head">
                    <strong className="saga-title">{saga.title}</strong>
                    <span className="saga-model">
                      史官：{shortModelLabel(saga.modelId)}
                    </span>
                  </div>
                  <p className="saga-epilogue">{saga.epilogue}</p>

                  {saga.epitaphs.length > 0 && (
                    <div className="epitaphs-block">
                      <h3 className="epitaphs-heading">众生判词 · 墓志铭</h3>
                      <div className="epitaphs-grid">
                        {saga.epitaphs.map((ep) => (
                          <div key={ep.villagerId} className="epitaph-item">
                            <button
                              type="button"
                              className="actor-link"
                              onClick={() => {
                                onSelectVillager(ep.villagerId);
                                onClose();
                              }}
                            >
                              {ep.villagerName}
                            </button>
                            <p className="epitaph-line">「{ep.line}」</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Core Survival & Compute Metrics */}
            <div className="ending-metrics">
              <div className="metric-cell">
                <span className="metric-label">幸存者</span>
                <strong className="metric-val num">
                  {ending.survivorsCount}
                </strong>
              </div>
              <div className="metric-cell">
                <span className="metric-label">放逐</span>
                <strong className="metric-val num">{ending.exiledCount}</strong>
              </div>
              <div className="metric-cell">
                <span className="metric-label">陨落</span>
                <strong className="metric-val num">{ending.deadCount}</strong>
              </div>
              <div className="metric-cell">
                <span className="metric-label">总 Token</span>
                <strong className="metric-val num">
                  {formatTokens(usage.totalTokens)}
                </strong>
              </div>
              <div className="metric-cell">
                <span className="metric-label">决策耗时</span>
                <strong className="metric-val num">
                  {formatDuration(usage.totalDurationSec)}
                </strong>
              </div>
            </div>

            {/* Romance & Civilization Legacy Summary */}
            {legacyStats.hasLegacySection && (
              <section
                className="pe-legacy-section"
                aria-label="情感与文明遗产"
              >
                <h2 className="sub-heading">情感与文明遗产</h2>
                <div className="pe-legacy-grid">
                  <div className="pe-legacy-cell love">
                    <span className="metric-label">💍 成婚对数</span>
                    <strong className="metric-val num">
                      {legacyStats.marriedPairs}
                    </strong>
                  </div>
                  <div className="pe-legacy-cell scandal">
                    <span className="metric-label">⚡ 私情/丑闻</span>
                    <strong className="metric-val num">
                      {legacyStats.affairsOrScandals}
                    </strong>
                  </div>
                  <div className="pe-legacy-cell craft">
                    <span className="metric-label">🏗 营地设施</span>
                    <strong className="metric-val num">
                      {legacyStats.structureList.length}
                    </strong>
                  </div>
                  <div className="pe-legacy-cell relic">
                    <span className="metric-label">🏺 出土遗物</span>
                    <strong className="metric-val num">
                      {legacyStats.artifactList.length}
                    </strong>
                  </div>
                  <div className="pe-legacy-cell cult">
                    <span className="metric-label">🕯 秘密结社</span>
                    <strong className="metric-val num">
                      {legacyStats.factionList.length}
                    </strong>
                  </div>
                </div>

                {(legacyStats.structureList.length > 0 ||
                  legacyStats.artifactList.length > 0 ||
                  legacyStats.factionList.length > 0) && (
                  <div className="pe-legacy-highlights">
                    {legacyStats.structureList.map((st) => (
                      <span key={st.id} className="pe-legacy-pill craft">
                        🏗 {st.name}
                      </span>
                    ))}
                    {legacyStats.artifactList.map((art) => (
                      <span key={art.id} className="pe-legacy-pill relic">
                        {art.glyph || '🏺'} {art.name}
                      </span>
                    ))}
                    {legacyStats.factionList.map((fac) => (
                      <span key={fac.id} className="pe-legacy-pill cult">
                        🕯 {fac.name} ({fac.memberIds.length}人)
                      </span>
                    ))}
                  </div>
                )}
              </section>
            )}

            {ending.awards.length > 0 && (
              <section className="ending-awards">
                <h2 className="sub-heading">盐蚀文明授勋铭牌</h2>
                <div className="awards-grid">
                  {ending.awards.map((award) => (
                    <article
                      key={`${award.title}-${award.villagerId}`}
                      className="award-item"
                    >
                      <div className="award-top">
                        <span className="award-title">{award.title}</span>
                        <button
                          type="button"
                          className="actor-link"
                          onClick={() => {
                            onSelectVillager(award.villagerId);
                            onClose();
                          }}
                        >
                          {award.villagerName}
                        </button>
                      </div>
                      <p className="award-reason">{award.reason}</p>
                    </article>
                  ))}
                </div>
              </section>
            )}
          </div>

          <footer className="ending-actions">
            <a
              href={getExportRunUrl(runId)}
              download
              className="btn-secondary btn-export-link"
            >
              导出史诗密档 (.md)
            </a>
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                onReplayFromDayOne();
                onClose();
              }}
            >
              从第 1 天回放
            </button>
            <button
              type="button"
              className="btn-secondary"
              autoFocus
              onClick={onClose}
            >
              继续查看档案
            </button>
            <button
              type="button"
              className="btn-subtle"
              onClick={() => {
                onClose();
                onNewExperiment();
              }}
            >
              开启新实验
            </button>
          </footer>
        </div>
      )}
    </dialog>
  );
}
