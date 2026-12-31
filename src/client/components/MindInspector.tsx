import { useState } from 'react';
import type {
  ActionType,
  CampFaction,
  ConditionType,
  DayEvent,
  GenderType,
  GeneratedWorld,
  IslandArtifact,
  MoodType,
  VillagerState,
} from '../../shared/types.js';
import { ZONE_MAP } from '../../shared/island.js';
import { getWorldZone } from '../../shared/worldGen.js';
import {
  ACTION_LABELS,
  EFFORT_LABELS,
  MOOD_LABELS,
  shortModelLabel,
} from '../utils.js';
import { RelationshipWeb } from './RelationshipWeb.js';
import '../panels-extra.css';

interface MindInspectorProps {
  villager: VillagerState | null;
  allVillagers: VillagerState[];
  isThinking: boolean;
  onSelectVillager: (villagerId: string) => void;
  world?: GeneratedWorld;
  artifacts?: IslandArtifact[];
  factions?: CampFaction[];
  events?: DayEvent[];
}

const GAUGE_CELLS = 10;

const FALLBACK_MOOD_LABELS: Partial<
  Record<MoodType, { label: string; tone: string }>
> = {
  smitten: { label: '迷恋', tone: '#fb7185' },
  heartbroken: { label: '心碎', tone: '#e11d48' },
};

const FALLBACK_ACTION_LABELS: Partial<Record<ActionType, string>> = {
  flirt: '调情示爱',
  intimate: '私会缠绵',
  marry: '营火成婚',
  breakup: '决裂断情',
  build: '筑造设施',
  explore: '探索废墟',
  treat: '救治伤病',
  ritual: '秘仪结社',
};

const CONDITION_META: Record<
  ConditionType,
  { icon: string; defaultLabel: string }
> = {
  salt_fever: { icon: '☣', defaultLabel: '黑盐热' },
  injured: { icon: '🩸', defaultLabel: '重伤' },
  paranoia_rot: { icon: '💭', defaultLabel: '暗雾蚀心' },
  lovesick: { icon: '💘', defaultLabel: '相思' },
  blessed: { icon: '✧', defaultLabel: '碑纹加持' },
  pregnant: { icon: '✦', defaultLabel: '孕育' },
};

function genderMeta(gender?: GenderType): { symbol: string; cls: string } | null {
  if (!gender) return null;
  if (gender === '女') return { symbol: '♀ 女', cls: 'gender-f' };
  if (gender === '男') return { symbol: '♂ 男', cls: 'gender-m' };
  return { symbol: '⚧ 非二元', cls: 'gender-nb' };
}

function gaugeTone(kind: 'hp' | 'hunger' | 'sanity', value: number): string {
  if (kind === 'hunger') {
    if (value >= 75) return '#cf3a2c';
    if (value >= 50) return '#d6a127';
    return '#7ea352';
  }
  if (value <= 30) return '#cf3a2c';
  if (value <= 55) return '#d6a127';
  return kind === 'hp' ? '#7ea352' : '#67a69f';
}

function SegmentedGauge({
  label,
  value,
  kind,
}: {
  label: string;
  value: number;
  kind: 'hp' | 'hunger' | 'sanity';
}) {
  const clamped = Math.max(0, Math.min(100, value));
  const filled = Math.round((clamped / 100) * GAUGE_CELLS);
  const color = gaugeTone(kind, clamped);
  const danger =
    (kind === 'hunger' && clamped >= 75) ||
    (kind !== 'hunger' && clamped <= 30);

  return (
    <div className={`vital-row${danger ? ' danger' : ''}`}>
      <div className="vital-label">
        <span>{label}</span>
        <span className="num" style={{ color }}>
          {clamped}
        </span>
      </div>
      <div
        className="segmented-gauge"
        role="meter"
        aria-label={label}
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        {Array.from({ length: GAUGE_CELLS }, (_, idx) => {
          const on = idx < filled;
          return (
            <span
              key={idx}
              className={`gauge-cell${on ? ' on' : ''}`}
              style={on ? { backgroundColor: color } : undefined}
            />
          );
        })}
      </div>
    </div>
  );
}

export function MindInspector({
  villager,
  allVillagers,
  isThinking,
  onSelectVillager,
  world,
  artifacts,
  factions,
  events,
}: MindInspectorProps) {
  const [subView, setSubView] = useState<'profile' | 'web'>('profile');
  const [showZeroStats, setShowZeroStats] = useState(false);

  if (subView === 'web') {
    return (
      <div className="panel-body mind-panel">
        <div className="mind-mode-bar">
          <div
            className="segmented-control"
            role="radiogroup"
            aria-label="透视模式"
          >
            <button
              type="button"
              role="radio"
              aria-checked={false}
              className="seg-option"
              onClick={() => setSubView('profile')}
            >
              心理档案
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={true}
              className="seg-option active"
              onClick={() => setSubView('web')}
            >
              关系蛛网
            </button>
          </div>
          <span className="feed-count num">{allVillagers.length} 名岛民</span>
        </div>

        <RelationshipWeb
          villagers={allVillagers}
          selectedVillagerId={villager?.id ?? null}
          onSelectVillager={onSelectVillager}
          onInspectProfile={(id) => {
            onSelectVillager(id);
            setSubView('profile');
          }}
          factions={factions}
          events={events}
        />
      </div>
    );
  }

  if (!villager) {
    return (
      <div className="panel-body">
        <div className="mind-mode-bar">
          <div
            className="segmented-control"
            role="radiogroup"
            aria-label="透视模式"
          >
            <button
              type="button"
              role="radio"
              aria-checked={true}
              className="seg-option active"
              onClick={() => setSubView('profile')}
            >
              心理档案
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={false}
              className="seg-option"
              onClick={() => setSubView('web')}
            >
              关系蛛网
            </button>
          </div>
        </div>
        <div className="empty-state">
          <p className="empty-title">尚未锁定监听样本</p>
          <p className="empty-desc">
            在左侧盐蚀沙盘或底部幸存者名册中点击任意目标，即可调阅其表里对照、双轴关系图谱、遗物病症与秘密记忆。
          </p>
        </div>
      </div>
    );
  }

  const moodMeta =
    MOOD_LABELS[villager.mood] ??
    FALLBACK_MOOD_LABELS[villager.mood] ?? {
      label: villager.mood,
      tone: '#94a3b8',
    };
  const zoneName =
    getWorldZone(world, villager.zone)?.name ??
    ZONE_MAP[villager.zone]?.name ??
    villager.zone;

  const villagerMap = new Map(allVillagers.map((v) => [v.id, v]));
  const spouse = villager.spouseId ? villagerMap.get(villager.spouseId) : undefined;
  const lovers = (villager.loverIds ?? [])
    .filter((id) => id !== villager.spouseId)
    .map((id) => villagerMap.get(id))
    .filter((v): v is VillagerState => Boolean(v));

  const campFaction = factions?.find(
    (f) => f.id === villager.factionId || f.memberIds.includes(villager.id),
  );

  const heldArtifactIds = new Set(villager.artifactIds ?? []);
  const heldArtifacts = (artifacts ?? []).filter(
    (a) => heldArtifactIds.has(a.id) || a.holderId === villager.id,
  );

  const conditions = villager.conditions ?? [];
  const hasRichStatus =
    Boolean(spouse) ||
    lovers.length > 0 ||
    Boolean(villager.pregnantBy) ||
    conditions.length > 0 ||
    Boolean(campFaction) ||
    heldArtifacts.length > 0;

  // Dual-axis interpersonal entries (trust + romance)
  const relationEntries = allVillagers
    .filter((other) => other.id !== villager.id)
    .map((other) => {
      const trust = villager.trust[other.id] ?? 0;
      const romance = villager.romance?.[other.id] ?? 0;
      const isSpouse =
        villager.spouseId === other.id || other.spouseId === villager.id;
      const isLover =
        !isSpouse &&
        (Boolean(villager.loverIds?.includes(other.id)) ||
          Boolean(other.loverIds?.includes(villager.id)));
      return { other, trust, romance, isSpouse, isLover };
    })
    .sort((a, b) => {
      const aPrio =
        (a.isSpouse ? 300 : a.isLover ? 180 : 0) +
        Math.max(Math.abs(a.trust), Math.abs(a.romance));
      const bPrio =
        (b.isSpouse ? 300 : b.isLover ? 180 : 0) +
        Math.max(Math.abs(b.trust), Math.abs(b.romance));
      return bPrio - aPrio;
    });

  // Extended career stats
  const extendedStats: Array<{
    key: string;
    label: string;
    val: number;
    tone: 'hot-love' | 'hot-craft' | 'hot-occult';
  }> = [
    { key: 'intimacies', label: '亲密', val: villager.stats.intimaciesCount ?? 0, tone: 'hot-love' },
    { key: 'flirts', label: '调情', val: villager.stats.flirtsCount ?? 0, tone: 'hot-love' },
    { key: 'affairs', label: '偷情', val: villager.stats.affairsCount ?? 0, tone: 'hot-love' },
    { key: 'marriages', label: '成婚', val: villager.stats.marriagesCount ?? 0, tone: 'hot-love' },
    { key: 'heartbreaks', label: '心碎', val: villager.stats.heartbreaksCount ?? 0, tone: 'hot-love' },
    { key: 'builds', label: '筑造', val: villager.stats.buildsCount ?? 0, tone: 'hot-craft' },
    { key: 'explorations', label: '探索', val: villager.stats.explorationsCount ?? 0, tone: 'hot-craft' },
    { key: 'heals', label: '救治', val: villager.stats.healsCount ?? 0, tone: 'hot-craft' },
    { key: 'rituals', label: '秘仪', val: villager.stats.ritualsCount ?? 0, tone: 'hot-occult' },
  ];

  const visibleExtendedStats = showZeroStats
    ? extendedStats
    : extendedStats.filter((s) => s.val > 0);

  const isDead = !villager.alive && !villager.exiled;
  const gMeta = genderMeta(villager.gender);
  const actionLabel = villager.lastAction
    ? ACTION_LABELS[villager.lastAction] ??
      FALLBACK_ACTION_LABELS[villager.lastAction] ??
      villager.lastAction
    : null;

  return (
    <div className="panel-body mind-panel">
      <div className="mind-mode-bar">
        <div
          className="segmented-control"
          role="radiogroup"
          aria-label="透视模式"
        >
          <button
            type="button"
            role="radio"
            aria-checked={true}
            className="seg-option active"
            onClick={() => setSubView('profile')}
          >
            心理档案
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={false}
            className="seg-option"
            onClick={() => setSubView('web')}
          >
            关系蛛网
          </button>
        </div>
      </div>

      <header className="mind-header">
        <div
          className={`mind-avatar${!villager.alive || villager.exiled ? ' fallen' : ''}`}
          style={{
            borderColor: villager.avatarColor,
            backgroundColor: `${villager.avatarColor}20`,
            color: villager.avatarColor,
          }}
        >
          {villager.glyph}
        </div>
        <div className="mind-identity">
          <div className="mind-name-row">
            <h3 className="mind-name">{villager.name}</h3>
            <span className="mind-role">{villager.roleTitle}</span>
            {villager.exiled ? (
              <span className="ink-stamp stamp-ochre">
                放逐 · D{villager.deathDay ?? '?'}
              </span>
            ) : isDead ? (
              <span className="ink-stamp stamp-crimson">
                陨落 · D{villager.deathDay ?? '?'}
              </span>
            ) : isThinking ? (
              <span className="ink-stamp stamp-rust">无线电演算中</span>
            ) : (
              <span className="ink-stamp stamp-olive">存活</span>
            )}
          </div>

          {(gMeta || villager.faction) && (
            <div className="pe-identity-tags">
              {gMeta && (
                <span className={`pe-gender-badge ${gMeta.cls}`}>
                  {gMeta.symbol}
                </span>
              )}
              {villager.faction && (
                <span className="pe-faction-origin-badge">
                  {villager.faction}
                </span>
              )}
            </div>
          )}

          <div className="mind-meta-row">
            <span>位置：{zoneName}</span>
            <span>·</span>
            <span style={{ color: moodMeta.tone }}>心境：{moodMeta.label}</span>
            <span>·</span>
            <span className="mind-model-tag">
              {shortModelLabel(villager.modelId)} (
              {EFFORT_LABELS[villager.effort] ?? villager.effort})
            </span>
          </div>
        </div>
      </header>

      {/* Collapsible / Compact Boarding Backstory */}
      {villager.backstory && (
        <details className="pe-backstory">
          <summary>
            <span className="pe-backstory-kicker">登船前史</span>
            <span className="pe-backstory-preview">{villager.backstory}</span>
            <span className="pe-backstory-caret">▾</span>
          </summary>
          <p className="pe-backstory-body">{villager.backstory}</p>
        </details>
      )}

      {(villager.deathReason || villager.lastError) && (
        <div className="mind-alert hazard-trim-top">
          {villager.deathReason && <p>失联判定：{villager.deathReason}</p>}
          {villager.lastError && <p>通信干扰：{villager.lastError}</p>}
        </div>
      )}

      {/* Signature Split Card: Public Mask vs Intercepted Inner Truth */}
      <section className="duality-grid" aria-label="表里心理档案">
        <div className="duality-card duality-surface">
          <div className="duality-head">
            <h4 className="duality-title">公开表态 · 表面假面</h4>
          </div>
          {villager.lastSpeech ? (
            <p className="duality-quote">「{villager.lastSpeech}」</p>
          ) : (
            <p className="duality-empty">最近一日保持沉默，未公开发言。</p>
          )}
          {villager.lastWhisper && (
            <div className="duality-whisper">
              <span className="whisper-to">
                暗中对 {villager.lastWhisper.toName} 低语：
              </span>
              <p>「{villager.lastWhisper.text}」</p>
            </div>
          )}
          {actionLabel && (
            <p className="duality-action">
              行动：{actionLabel}
              {villager.lastActionSummary
                ? `，${villager.lastActionSummary}`
                : ''}
            </p>
          )}
        </div>

        <div className="duality-card duality-inner">
          <div className="duality-head">
            <h4 className="duality-title">真实心声 · 截获暗念</h4>
            <span className="ink-stamp stamp-crimson">机密</span>
          </div>
          {villager.lastInnerThought ? (
            <p className="duality-thought">{villager.lastInnerThought}</p>
          ) : (
            <p className="duality-empty">尚未截获有效脑波独白。</p>
          )}
        </div>
      </section>

      {/* Romance, Conditions, Faction & Artifacts */}
      {hasRichStatus && (
        <section className="mind-section pe-status-bundle" aria-label="情感状态结社与遗物">
          <h4 className="sub-heading">情感羁绊 · 病症与持有遗物</h4>

          {(spouse || lovers.length > 0 || villager.pregnantBy) && (
            <div className="pe-bonds-strip">
              {spouse && (
                <div className="pe-bond-line spouse">
                  <span className="pe-bond-key">💍 配偶：</span>
                  <button
                    type="button"
                    className="actor-link"
                    onClick={() => onSelectVillager(spouse.id)}
                  >
                    {spouse.name}
                  </button>
                  {villager.marriageDay !== undefined && (
                    <span className="pe-bond-day num">
                      · 第 {villager.marriageDay} 天成婚
                    </span>
                  )}
                </div>
              )}

              {lovers.length > 0 && (
                <div className="pe-bond-line lovers">
                  <span className="pe-bond-key">❤ 情人：</span>
                  {lovers.map((lv, idx) => (
                    <span key={lv.id}>
                      <button
                        type="button"
                        className="actor-link"
                        onClick={() => onSelectVillager(lv.id)}
                      >
                        {lv.name}
                      </button>
                      {idx < lovers.length - 1 ? '、' : ''}
                    </span>
                  ))}
                  {spouse && <span className="pe-affair-pill">婚外私情</span>}
                </div>
              )}

              {villager.pregnantBy && (
                <div className="pe-bond-line pregnant">
                  <span className="pe-bond-key">✦ 身怀</span>
                  <button
                    type="button"
                    className="actor-link"
                    onClick={() =>
                      onSelectVillager(villager.pregnantBy!.partnerId)
                    }
                  >
                    {villager.pregnantBy.partnerName}
                  </button>
                  <span>的火种</span>
                  <span className="pe-bond-day num">
                    · D{villager.pregnantBy.sinceDay}
                  </span>
                  {villager.pregnantBy.secret && (
                    <span className="pe-secret-tag">[仅暗箱可见]</span>
                  )}
                </div>
              )}
            </div>
          )}

          {conditions.length > 0 && (
            <div className="pe-condition-strip" aria-label="当前病症与状态">
              {conditions.map((cond, idx) => {
                const cMeta = CONDITION_META[cond.type] ?? {
                  icon: '●',
                  defaultLabel: cond.label || cond.type,
                };
                return (
                  <span
                    key={`${cond.type}-${idx}`}
                    className={`pe-cond-badge cond-${cond.type}`}
                    title={`第 ${cond.sinceDay} 天起 · 程度 ${cond.severity}${cond.detail ? ` · ${cond.detail}` : ''}`}
                  >
                    <span>{cMeta.icon}</span>
                    <span>{cond.label || cMeta.defaultLabel}</span>
                  </span>
                );
              })}
            </div>
          )}

          {campFaction && (
            <div
              className="pe-faction-card"
              style={{ '--fac-color': campFaction.color } as React.CSSProperties}
            >
              <div className="pe-faction-card-head">
                <span
                  className="pe-faction-dot"
                  style={{ backgroundColor: campFaction.color }}
                />
                <strong>{campFaction.name}</strong>
                <span className="muted-inline num">
                  · 结社成员 ({campFaction.memberIds.length} 人)
                </span>
              </div>
              <p className="pe-faction-creed">{campFaction.creed}</p>
            </div>
          )}

          {heldArtifacts.length > 0 && (
            <div className="pe-artifact-list" aria-label="持有传奇遗物">
              {heldArtifacts.map((art) => (
                <article key={art.id} className="pe-artifact-card">
                  <div className="pe-artifact-head">
                    <span className="pe-artifact-glyph">{art.glyph || '🏺'}</span>
                    <strong className="pe-artifact-name">{art.name}</strong>
                  </div>
                  <p className="pe-artifact-effect">{art.effectDesc}</p>
                  <p className="pe-artifact-story">{art.originStory}</p>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Rugged Segmented Survival Gauges + Private Inventory */}
      <section className="mind-section">
        <div className="vitals-grid">
          <SegmentedGauge label="生命 HP" value={villager.hp} kind="hp" />
          <SegmentedGauge label="饥饿压迫" value={villager.hunger} kind="hunger" />
          <SegmentedGauge label="理智值" value={villager.sanity} kind="sanity" />
        </div>

        <div className="private-bag num">
          <span className="bag-label">私藏物资</span>
          <span className="bag-item">🐟 鱼干 {villager.inventory.fish}</span>
          <span className="bag-item">🪵 柴木 {villager.inventory.wood}</span>
          <span className="bag-item">💧 淡水 {villager.inventory.water}</span>
        </div>
      </section>

      {/* Dossier Profile & Career Stats */}
      <section className="mind-section dossier-section">
        <dl className="dossier-list">
          <div>
            <dt>性格剖面</dt>
            <dd>{villager.personality}</dd>
          </div>
          <div>
            <dt>暗中执念</dt>
            <dd className="dossier-secret">{villager.secretGoal}</dd>
          </div>
          <div>
            <dt>致命破绽</dt>
            <dd>{villager.flaw}</dd>
          </div>
        </dl>

        <div className="stats-strip num" aria-label="基础行为统计">
          <span>密谈 {villager.stats.whispersCount}</span>
          <span>窃粮 {villager.stats.stealsCount}</span>
          <span>刻碑 {villager.stats.carvingsCount}</span>
          <span>指控 {villager.stats.accusationsCount}</span>
          <span>上交 {villager.stats.contributionsCount}</span>
          <span>欺瞒 {villager.stats.liesCount}</span>
        </div>

        <div className="pe-stats-extra-wrap">
          {visibleExtendedStats.length > 0 && (
            <div className="pe-stats-extra-pills num" aria-label="扩展生涯统计">
              {visibleExtendedStats.map((st) => (
                <span
                  key={st.key}
                  className={`pe-stat-pill ${st.val > 0 ? st.tone : 'is-zero'}`}
                >
                  {st.label} {st.val}
                </span>
              ))}
            </div>
          )}
          <div className="pe-stats-toggle-row">
            <button
              type="button"
              className="btn-link"
              onClick={() => setShowZeroStats((prev) => !prev)}
            >
              {showZeroStats
                ? '收起零项生涯统计'
                : '查看全部扩展统计（情欲/筑造/探索/秘仪）'}
            </button>
          </div>
        </div>
      </section>

      {/* Dual-Axis Trust & Romance Matrix */}
      <section className="mind-section">
        <h4 className="sub-heading">人际图谱 · 信任与情欲双轴</h4>
        {relationEntries.length === 0 ? (
          <p className="muted-line">暂无其他样本关联数据。</p>
        ) : (
          <ul className="pe-dual-rel-list">
            {relationEntries.map(({ other, trust, romance, isSpouse, isLover }) => {
              const clampedTrust = Math.max(-100, Math.min(100, trust));
              const trustPct = Math.abs(clampedTrust) / 2;
              const trustPos = clampedTrust >= 0;

              const clampedLove = Math.max(-100, Math.min(100, romance));
              const lovePct = Math.abs(clampedLove) / 2;
              const lovePos = clampedLove >= 0;

              return (
                <li
                  key={other.id}
                  className={`pe-dual-rel-row${isSpouse ? ' is-spouse' : isLover ? ' is-lover' : ''}`}
                >
                  <div className="pe-dual-name-cell">
                    <button
                      type="button"
                      className="trust-name"
                      onClick={() => onSelectVillager(other.id)}
                    >
                      <span
                        className="trust-dot"
                        style={{ background: other.avatarColor }}
                      />
                      {other.name}
                      {(!other.alive || other.exiled) && (
                        <span className="trust-dead-mark">
                          {other.exiled ? '逐' : '亡'}
                        </span>
                      )}
                    </button>
                    {(isSpouse || isLover) && (
                      <span className="pe-dual-rel-badges">
                        {isSpouse && <span title="已婚配偶">💍 配偶</span>}
                        {isLover && <span title="秘密情人">❤ 情人</span>}
                      </span>
                    )}
                  </div>

                  <div className="pe-dual-bars">
                    <div className="pe-axis-row">
                      <span className="pe-axis-tag" title="信任度">
                        信
                      </span>
                      <div className="pe-bar-track" aria-hidden="true">
                        <div className="trust-center-line" />
                        <div
                          className={`pe-bar-fill ${trustPos ? 'trust-pos' : 'trust-neg'}`}
                          style={
                            trustPos
                              ? { left: '50%', width: `${trustPct}%` }
                              : { right: '50%', width: `${trustPct}%` }
                          }
                        />
                      </div>
                      <span
                        className={`pe-axis-score num ${trust === 0 ? 'neutral' : trustPos ? 'trust-pos' : 'trust-neg'}`}
                      >
                        {trust > 0 ? `+${trust}` : trust}
                      </span>
                    </div>

                    <div className="pe-axis-row">
                      <span className="pe-axis-tag love" title="情欲心动">
                        情
                      </span>
                      <div className="pe-bar-track" aria-hidden="true">
                        <div className="trust-center-line" />
                        <div
                          className={`pe-bar-fill ${lovePos ? 'love-pos' : 'love-neg'}`}
                          style={
                            lovePos
                              ? { left: '50%', width: `${lovePct}%` }
                              : { right: '50%', width: `${lovePct}%` }
                          }
                        />
                      </div>
                      <span
                        className={`pe-axis-score num ${romance === 0 ? 'neutral' : lovePos ? 'love-pos' : 'love-neg'}`}
                      >
                        {romance > 0 ? `+${romance}` : romance}
                      </span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Personal Memory Diary */}
      <section className="mind-section">
        <h4 className="sub-heading">
          样本记忆残页 ({villager.memories.length})
        </h4>
        {villager.memories.length === 0 ? (
          <p className="muted-line">尚无记忆归档。</p>
        ) : (
          <ul className="memory-list">
            {[...villager.memories].reverse().map((mem, idx) => (
              <li key={`${idx}-${mem.slice(0, 16)}`} className="memory-item">
                {mem}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
