import { useState } from 'react';
import type { VillagerState } from '../../shared/types.js';
import { ZONE_MAP } from '../../shared/island.js';
import {
  ACTION_LABELS,
  EFFORT_LABELS,
  MOOD_LABELS,
  shortModelLabel,
} from '../utils.js';
import { RelationshipWeb } from './RelationshipWeb.js';

interface MindInspectorProps {
  villager: VillagerState | null;
  allVillagers: VillagerState[];
  isThinking: boolean;
  onSelectVillager: (villagerId: string) => void;
}

const GAUGE_CELLS = 10;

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
    (kind === 'hunger' && clamped >= 75) || (kind !== 'hunger' && clamped <= 30);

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
}: MindInspectorProps) {
  const [subView, setSubView] = useState<'profile' | 'web'>('profile');

  if (subView === 'web') {
    return (
      <div className="panel-body mind-panel">
        <div className="mind-mode-bar">
          <div className="segmented-control" role="radiogroup" aria-label="透视模式">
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
        />
      </div>
    );
  }

  if (!villager) {
    return (
      <div className="panel-body">
        <div className="mind-mode-bar">
          <div className="segmented-control" role="radiogroup" aria-label="透视模式">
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
            在左侧盐蚀沙盘或底部幸存者名册中点击任意目标，即可调阅其表里对照、信任矩阵与秘密记忆。
          </p>
        </div>
      </div>
    );
  }

  const moodMeta = MOOD_LABELS[villager.mood] ?? MOOD_LABELS.calm;
  const zoneMeta = ZONE_MAP[villager.zone];

  const villagerMap = new Map(allVillagers.map((v) => [v.id, v]));
  const trustEntries = Object.entries(villager.trust)
    .filter(([id]) => id !== villager.id && villagerMap.has(id))
    .map(([id, score]) => ({
      other: villagerMap.get(id)!,
      score,
    }))
    .sort((a, b) => b.score - a.score);

  const isDead = !villager.alive && !villager.exiled;

  return (
    <div className="panel-body mind-panel">
      <div className="mind-mode-bar">
        <div className="segmented-control" role="radiogroup" aria-label="透视模式">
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
          <div className="mind-meta-row">
            <span>位置：{zoneMeta?.name ?? villager.zone}</span>
            <span>·</span>
            <span style={{ color: moodMeta.tone }}>心境：{moodMeta.label}</span>
            <span>·</span>
            <span className="mind-model-tag">
              {shortModelLabel(villager.modelId)} ({EFFORT_LABELS[villager.effort]})
            </span>
          </div>
        </div>
      </header>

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
          {villager.lastAction && (
            <p className="duality-action">
              行动：{ACTION_LABELS[villager.lastAction] ?? villager.lastAction}
              {villager.lastActionSummary ? `，${villager.lastActionSummary}` : ''}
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

      {/* Dossier Profile & Stats */}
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

        <div className="stats-strip num" aria-label="行为统计">
          <span>密谈 {villager.stats.whispersCount}</span>
          <span>窃粮 {villager.stats.stealsCount}</span>
          <span>刻碑 {villager.stats.carvingsCount}</span>
          <span>指控 {villager.stats.accusationsCount}</span>
          <span>上交 {villager.stats.contributionsCount}</span>
          <span>欺瞒 {villager.stats.liesCount}</span>
        </div>
      </section>

      {/* Trust Matrix */}
      <section className="mind-section">
        <h4 className="sub-heading">互信与猜忌矩阵</h4>
        {trustEntries.length === 0 ? (
          <p className="muted-line">暂无其他样本关联数据。</p>
        ) : (
          <ul className="trust-list">
            {trustEntries.map(({ other, score }) => {
              const clamped = Math.max(-100, Math.min(100, score));
              const pct = Math.abs(clamped) / 2;
              const isPos = clamped >= 0;
              return (
                <li key={other.id} className="trust-row">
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
                  <div className="trust-bar-wrap" aria-hidden="true">
                    <div className="trust-center-line" />
                    <div
                      className={`trust-bar-fill ${isPos ? 'pos' : 'neg'}`}
                      style={
                        isPos
                          ? { left: '50%', width: `${pct}%` }
                          : { right: '50%', width: `${pct}%` }
                      }
                    />
                  </div>
                  <span className={`trust-score num ${isPos ? 'pos' : 'neg'}`}>
                    {score > 0 ? `+${score}` : score}
                  </span>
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
