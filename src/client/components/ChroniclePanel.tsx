import { useState } from 'react';
import type {
  CampFaction,
  CampStructure,
  DaySnapshot,
  GeneratedWorld,
  IslandArtifact,
  IslandEra,
  LegendEntry,
  LegendTone,
  RumorRecord,
  StoneInscription,
  VillagerState,
  WorldHistoryEvent,
} from '../../shared/types.js';
import { ZONE_MAP } from '../../shared/island.js';
import { getWorldZone } from '../../shared/worldGen.js';
import { Sparkline } from './Sparkline.js';
import '../panels-extra.css';

interface ChroniclePanelProps {
  era?: IslandEra;
  legends: LegendEntry[];
  history: DaySnapshot[];
  activeDay: number;
  maxVillagers: number;
  inscriptions: StoneInscription[];
  rumors: RumorRecord[];
  villagers: VillagerState[];
  onSelectVillager: (villagerId: string) => void;
  world?: GeneratedWorld;
  structures?: CampStructure[];
  artifacts?: IslandArtifact[];
  factions?: CampFaction[];
}

type ChronicleTab = 'legends' | 'world' | 'civilization';

const LEGEND_TONE_META: Record<LegendTone, { label: string; color: string }> = {
  omen: { label: '异象', color: '#a76bf7' },
  betrayal: { label: '背叛', color: '#cf3a2c' },
  ascension: { label: '立威', color: '#d6a127' },
  tragedy: { label: '悲歌', color: '#d9622b' },
  miracle: { label: '神迹', color: '#7ea352' },
  romance: { label: '情缘', color: '#fb7185' },
  scandal: { label: '修罗场', color: '#f43f5e' },
  discovery: { label: '出土', color: '#f59e0b' },
};

const HISTORY_TONE_META: Record<
  WorldHistoryEvent['tone'],
  { label: string; color: string }
> = {
  founding: { label: '肇始', color: '#d6a127' },
  cataclysm: { label: '灾变', color: '#cf3a2c' },
  wreck: { label: '沉船', color: '#38bdf8' },
  cult: { label: '秘教', color: '#c084fc' },
  omen: { label: '异兆', color: '#f59e0b' },
};

export function ChroniclePanel({
  era,
  legends,
  history,
  activeDay,
  maxVillagers,
  inscriptions,
  rumors,
  villagers,
  onSelectVillager,
  world,
  structures,
  artifacts,
  factions,
}: ChroniclePanelProps) {
  const [subTab, setSubTab] = useState<ChronicleTab>('legends');

  const nameById = new Map(villagers.map((v) => [v.id, v.name]));
  const structureList = structures ?? [];
  const artifactList = artifacts ?? [];
  const factionList = factions ?? [];
  const civCount = structureList.length + artifactList.length + factionList.length;

  return (
    <div className="panel-body chronicle-panel">
      {/* 3-Tab Sub-Navigation */}
      <div
        className="segmented-control pe-chron-tabs"
        role="tablist"
        aria-label="史诗与世界档案分栏"
      >
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'legends'}
          className={`seg-option${subTab === 'legends' ? ' active' : ''}`}
          onClick={() => setSubTab('legends')}
        >
          纪元与传说
          {legends.length > 0 && (
            <span className="pe-chron-tab-badge num">{legends.length}</span>
          )}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'world'}
          className={`seg-option${subTab === 'world' ? ' active' : ''}`}
          onClick={() => setSubTab('world')}
        >
          创世前史
          {world && world.history.length > 0 && (
            <span className="pe-chron-tab-badge num">{world.history.length}</span>
          )}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'civilization'}
          className={`seg-option${subTab === 'civilization' ? ' active' : ''}`}
          onClick={() => setSubTab('civilization')}
        >
          筑造·遗物·结社
          {civCount > 0 && (
            <span className="pe-chron-tab-badge num">{civCount}</span>
          )}
        </button>
      </div>

      {/* TAB 1: Era, Legends, Sparkline, Inscriptions, Rumors */}
      {subTab === 'legends' && (
        <>
          <section className="chronicle-section">
            <div className="chronicle-legend-head">
              <h3 className="sub-heading">荒岛传说录 ({legends.length})</h3>
              {era && (
                <span className="era-mini-tag" title={era.subtitle}>
                  {era.numeral} · {era.name}
                </span>
              )}
            </div>

            {legends.length === 0 ? (
              <p className="muted-line">
                荒岛尚处于静默纪元，重大背叛、婚恋、修罗场、遗物出土与立碑将在此铭刻史诗。
              </p>
            ) : (
              <ol className="legend-timeline">
                {[...legends].reverse().map((entry) => {
                  const tone =
                    LEGEND_TONE_META[entry.tone] ?? LEGEND_TONE_META.omen;
                  return (
                    <li
                      key={entry.id}
                      className={`legend-entry tone-${entry.tone}`}
                      style={
                        { '--legend-accent': tone.color } as React.CSSProperties
                      }
                    >
                      <div className="legend-meta num">
                        <span className="legend-day">
                          DAY {String(entry.day).padStart(2, '0')}
                        </span>
                        <span className="legend-era">{entry.eraName}</span>
                        <span
                          className="legend-tone-tag"
                          style={{
                            color: tone.color,
                            borderColor: `${tone.color}66`,
                          }}
                        >
                          {tone.label}
                        </span>
                      </div>
                      <h4 className="legend-title">{entry.title}</h4>
                      <p className="legend-verse">{entry.chronicle}</p>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>

          <section className="chronicle-section">
            <h3 className="sub-heading">生存与公仓衰减曲线</h3>
            <Sparkline
              history={history}
              activeDay={activeDay}
              maxVillagers={maxVillagers}
            />
          </section>

          <section className="chronicle-section">
            <h3 className="sub-heading">
              黑曜石碑拓片 ({inscriptions.length})
            </h3>
            {inscriptions.length === 0 ? (
              <p className="muted-line">黑曜石碑表面尚未发现新凿刻的铭文。</p>
            ) : (
              <div className="tablet-gallery">
                {[...inscriptions].reverse().map((ins) => {
                  const isAuthorVillager = nameById.has(ins.authorId);
                  return (
                    <article
                      key={ins.id}
                      className={`stone-tablet${ins.isGodOmen ? ' god-omen' : ''}`}
                    >
                      <svg
                        className="tablet-cracks"
                        viewBox="0 0 320 90"
                        preserveAspectRatio="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M0 18 L42 26 L68 12 L94 34"
                          fill="none"
                          stroke={
                            ins.isGodOmen
                              ? 'rgba(167,107,247,0.55)'
                              : 'rgba(236,225,201,0.12)'
                          }
                          strokeWidth="1.2"
                        />
                        <path
                          d="M320 62 L276 54 L248 74 L214 58"
                          fill="none"
                          stroke={
                            ins.isGodOmen
                              ? 'rgba(167,107,247,0.45)'
                              : 'rgba(236,225,201,0.1)'
                          }
                          strokeWidth="1.1"
                        />
                      </svg>

                      <p className="tablet-text">{ins.text}</p>
                      <footer className="tablet-meta num">
                        <span>DAY {String(ins.day).padStart(2, '0')}</span>
                        {ins.isGodOmen ? (
                          <span className="ink-stamp stamp-violet">
                            天启神谕
                          </span>
                        ) : isAuthorVillager ? (
                          <button
                            type="button"
                            className="actor-link"
                            onClick={() => onSelectVillager(ins.authorId)}
                          >
                            刻碑人：{ins.authorName}
                          </button>
                        ) : (
                          <span>{ins.authorName}</span>
                        )}
                      </footer>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className="chronicle-section">
            <h3 className="sub-heading">盐蚀流言纸条 ({rumors.length})</h3>
            {rumors.length === 0 ? (
              <p className="muted-line">岛上尚未截获扩散中的流言。</p>
            ) : (
              <ul className="rumor-list">
                {[...rumors].reverse().map((rumor) => {
                  const zoneName =
                    getWorldZone(world, rumor.zone)?.name ??
                    ZONE_MAP[rumor.zone]?.name ??
                    rumor.zone;
                  const heardNames = rumor.heardBy
                    .map((id) => nameById.get(id) ?? id)
                    .filter(Boolean);
                  return (
                    <li key={rumor.id} className="rumor-item">
                      <div className="rumor-head num">
                        <span className="rumor-day">
                          DAY {String(rumor.day).padStart(2, '0')}
                        </span>
                        <span className="rumor-zone">@{zoneName}</span>
                        <button
                          type="button"
                          className="actor-link"
                          onClick={() => onSelectVillager(rumor.originId)}
                        >
                          源头：{rumor.originName}
                        </button>
                      </div>
                      <p className="rumor-text">「{rumor.text}」</p>
                      <p className="rumor-heard">
                        传播范围（{heardNames.length} 人）
                        {heardNames.length > 0
                          ? `：${heardNames.join('、')}`
                          : ''}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}

      {/* TAB 2: Dwarf Fortress World Genesis & Pre-History */}
      {subTab === 'world' &&
        (!world ? (
          <div className="empty-state">
            <p className="empty-title">暂无程序化创世档案</p>
            <p className="empty-desc">
              该实验为早期经典盐蚀存档，未包含矮人要塞式随机地形与创世前史。
            </p>
          </div>
        ) : (
          <>
            <section className="chronicle-section">
              <div className="pe-world-card">
                <div className="pe-world-title-row">
                  <h3 className="pe-world-name">{world.worldName}</h3>
                  <span className="pe-world-seed num">
                    SEED #{world.seed}
                  </span>
                </div>
                <p className="pe-world-epithet">「{world.epithet}」</p>
                <div className="pe-world-meta-tags">
                  <span className="pe-biome-tag">{world.biomeName}</span>
                  <span className="pe-biome-tag">{world.climateTag}</span>
                  <span className="pe-biome-tag num">
                    埋藏遗物 {world.hiddenArtifacts.length} 件
                  </span>
                </div>
              </div>
            </section>

            {world.mutators.length > 0 && (
              <section className="chronicle-section">
                <h3 className="sub-heading">
                  世界异变词条 ({world.mutators.length})
                </h3>
                <div className="pe-mutator-list">
                  {world.mutators.map((m) => (
                    <article key={m.id} className="pe-mutator-card">
                      <div className="pe-mutator-card-head">
                        <span>{m.icon}</span>
                        <span>{m.name}</span>
                      </div>
                      <p className="pe-mutator-card-desc">{m.effectSummary}</p>
                    </article>
                  ))}
                </div>
              </section>
            )}

            <section className="chronicle-section">
              <h3 className="sub-heading">
                矮人要塞 · 创世前史年表 ({world.history.length})
              </h3>
              {world.history.length === 0 ? (
                <p className="muted-line">该海域暂无残存旧纪年表。</p>
              ) : (
                <ol className="pe-history-timeline">
                  {world.history.map((ev) => {
                    const tMeta =
                      HISTORY_TONE_META[ev.tone] ?? HISTORY_TONE_META.omen;
                    const zName = ev.zoneId
                      ? (getWorldZone(world, ev.zoneId)?.name ??
                        ZONE_MAP[ev.zoneId]?.name)
                      : undefined;
                    return (
                      <li
                        key={ev.id}
                        className="pe-history-item"
                        style={
                          { '--hist-accent': tMeta.color } as React.CSSProperties
                        }
                      >
                        <div className="pe-history-head num">
                          <span className="pe-history-year">{ev.yearLabel}</span>
                          {zName && <span>@{zName}</span>}
                          <span
                            className="pe-history-tone"
                            style={{ color: tMeta.color }}
                          >
                            {tMeta.label}
                          </span>
                        </div>
                        <h4 className="pe-history-title">{ev.title}</h4>
                        <p className="pe-history-summary">{ev.summary}</p>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>
          </>
        ))}

      {/* TAB 3: Camp Structures, Artifacts & Secret Factions */}
      {subTab === 'civilization' && (
        <>
          <section className="chronicle-section">
            <h3 className="sub-heading">
              营地筑造设施 ({structureList.length})
            </h3>
            {structureList.length === 0 ? (
              <p className="muted-line">
                岛民尚未建成哨塔、避风木屋、熏鱼工坊、黑盐祭坛或粮仓木栅。
              </p>
            ) : (
              <div className="pe-civ-list">
                {structureList.map((st) => {
                  const zName =
                    getWorldZone(world, st.zone)?.name ??
                    ZONE_MAP[st.zone]?.name ??
                    st.zone;
                  const canSelectBuilder = nameById.has(st.builderId);
                  return (
                    <article key={st.id} className="pe-structure-card">
                      <div className="pe-structure-head">
                        <strong className="pe-structure-name">
                          🏗 {st.name}
                        </strong>
                        <span className="ink-stamp pe-stamp-verdigris num">
                          耐久 {st.durability}%
                        </span>
                      </div>
                      <div className="pe-structure-meta num">
                        <span>@{zName}</span>
                        <span>·</span>
                        <span>DAY {String(st.builtDay).padStart(2, '0')}</span>
                        <span>·</span>
                        {canSelectBuilder ? (
                          <button
                            type="button"
                            className="actor-link"
                            onClick={() => onSelectVillager(st.builderId)}
                          >
                            建造者：{st.builderName}
                          </button>
                        ) : (
                          <span>建造者：{st.builderName}</span>
                        )}
                      </div>
                      <p className="pe-structure-effect">{st.effectDesc}</p>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className="chronicle-section">
            <h3 className="sub-heading">
              出土与传奇遗物 ({artifactList.length})
            </h3>
            {artifactList.length === 0 ? (
              <p className="muted-line">
                荒岛废墟与沉船带中尚未发掘出传奇遗物。
              </p>
            ) : (
              <div className="pe-civ-list">
                {artifactList.map((art) => {
                  const zName =
                    getWorldZone(world, art.foundZone)?.name ??
                    ZONE_MAP[art.foundZone]?.name ??
                    art.foundZone;
                  const holderName = art.holderId
                    ? nameById.get(art.holderId)
                    : undefined;
                  return (
                    <article key={art.id} className="pe-artifact-card">
                      <div className="pe-artifact-head">
                        <span className="pe-artifact-glyph">
                          {art.glyph || '🏺'}
                        </span>
                        <strong className="pe-artifact-name">{art.name}</strong>
                        <span className="pe-couple-meta num">
                          {art.discoveredDay !== undefined
                            ? `D${art.discoveredDay} · `
                            : ''}
                          @{zName}
                        </span>
                      </div>
                      <div className="pe-structure-meta">
                        <span>持有者：</span>
                        {art.holderId && holderName ? (
                          <button
                            type="button"
                            className="actor-link"
                            onClick={() => onSelectVillager(art.holderId!)}
                          >
                            {holderName}
                          </button>
                        ) : (
                          <span>遗落岛上，待人拾取</span>
                        )}
                      </div>
                      <p className="pe-artifact-effect">{art.effectDesc}</p>
                      <p className="pe-artifact-story">{art.originStory}</p>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className="chronicle-section">
            <h3 className="sub-heading">
              秘密结社与派系 ({factionList.length})
            </h3>
            {factionList.length === 0 ? (
              <p className="muted-line">
                岛上尚未涌现秘密结社或秘仪教团。
              </p>
            ) : (
              <div className="pe-civ-list">
                {factionList.map((fac) => (
                  <article
                    key={fac.id}
                    className="pe-cult-card"
                    style={{ '--fac-color': fac.color } as React.CSSProperties}
                  >
                    <div className="pe-cult-head">
                      <strong className="pe-cult-name">
                        <span
                          className="pe-faction-dot"
                          style={{ backgroundColor: fac.color }}
                        />
                        {fac.name}
                      </strong>
                      <span className="muted-line num">
                        D{fac.foundedDay} 创立 · {fac.memberIds.length} 人
                      </span>
                    </div>
                    <p className="pe-cult-creed">{fac.creed}</p>
                    <div className="pe-member-chips">
                      {fac.memberIds.map((mid) => {
                        const mName = nameById.get(mid) ?? mid;
                        const isFounder = mid === fac.founderId;
                        return (
                          <button
                            key={mid}
                            type="button"
                            className="pe-member-chip"
                            onClick={() => onSelectVillager(mid)}
                          >
                            {isFounder ? '★ ' : ''}
                            {mName}
                          </button>
                        );
                      })}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
