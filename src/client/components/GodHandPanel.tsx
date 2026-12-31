import { useState } from 'react';
import type {
  GodIntervention,
  GodInterventionType,
  RunStatus,
  VillagerState,
} from '../../shared/types.js';
import {
  GOD_INTERVENTIONS,
  type GodInterventionMeta,
} from '../../shared/presets.js';
import { wastelandAudio } from '../sound.js';

interface GodHandPanelProps {
  interventionsMeta?: GodInterventionMeta[];
  pendingInterventions: GodIntervention[];
  villagers: VillagerState[];
  meddlingCount: number;
  runStatus: RunStatus;
  isReplay: boolean;
  intermissionActive?: boolean;
  onReturnLive: () => void;
  onPauseForDrafting?: () => void;
  onLaunchTomorrow?: () => void;
  onQueueIntervention: (payload: {
    type: GodInterventionType;
    targetVillagerId?: string;
    customText?: string;
  }) => Promise<void>;
  onCancelIntervention: (interventionId: string) => Promise<void>;
}

function getMeddlingBadge(count: number): { label: string; stampClass: string } {
  if (count <= 0) return { label: '冷眼暗箱', stampClass: 'stamp-olive' };
  if (count <= 2) return { label: '微风神意', stampClass: 'stamp-ochre' };
  if (count <= 5) return { label: '降神戏弄', stampClass: 'stamp-rust' };
  return { label: '创世狂澜', stampClass: 'stamp-crimson' };
}

const CATEGORIES: Array<{
  id: GodInterventionMeta['category'];
  title: string;
  accent: string;
  desc: string;
}> = [
  {
    id: 'cataclysm',
    title: '天灾瘟疫',
    accent: '#cf3a2c',
    desc: '降下暴风、血月、熄灭圣火或黑盐瘟潮，逼迫秩序在绝境中撕裂。',
  },
  {
    id: 'desire',
    title: '情欲暗潮',
    accent: '#fb7185',
    desc: '释放暗夜春药雾或引爆抓奸风声，让压抑的爱欲、偷情与修罗场席卷全岛。',
  },
  {
    id: 'intrigue',
    title: '权谋暗算',
    accent: '#d9622b',
    desc: '嫁祸脏鱼、散播密信或托梦栽赃，让猜忌与背叛自行发酵。',
  },
  {
    id: 'miracle',
    title: '神迹遗物',
    accent: '#a76bf7',
    desc: '降下碑文天启、神选烙印、苍穹低语、海神漂箱或天降古遗物。',
  },
];

export function GodHandPanel({
  interventionsMeta = GOD_INTERVENTIONS,
  pendingInterventions,
  villagers,
  meddlingCount,
  runStatus,
  isReplay,
  intermissionActive = false,
  onReturnLive,
  onPauseForDrafting,
  onLaunchTomorrow,
  onQueueIntervention,
  onCancelIntervention,
}: GodHandPanelProps) {
  const meddlingInfo = getMeddlingBadge(meddlingCount);
  const aliveVillagers = villagers.filter((v) => v.alive && !v.exiled);
  const nameById = new Map(villagers.map((v) => [v.id, v.name]));
  const metaByType = new Map(interventionsMeta.map((m) => [m.type, m]));

  const [targets, setTargets] = useState<Record<string, string>>({});
  const [texts, setTexts] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      interventionsMeta
        .filter((m) => m.allowsCustomText && m.defaultText)
        .map((m) => [m.type, m.defaultText!]),
    ),
  );
  const [busyType, setBusyType] = useState<string | null>(null);
  const [busyCancel, setBusyCancel] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const disabled = runStatus === 'completed' || runStatus === 'failed';
  const canLaunchTomorrow =
    !disabled &&
    Boolean(onLaunchTomorrow) &&
    (runStatus === 'paused' || runStatus === 'idle' || intermissionActive);

  const handleDraftFocus = () => {
    if (intermissionActive && onPauseForDrafting) {
      onPauseForDrafting();
      setFeedback('你正在起草明日指令，已自动暂停幕间倒计时；完成后点击下方推进即可。');
    }
  };

  const handleQueue = async (meta: GodInterventionMeta) => {
    setFeedback(null);
    const targetId = meta.needsTarget
      ? targets[meta.type] || aliveVillagers[0]?.id
      : undefined;
    if (meta.needsTarget && !targetId) {
      setFeedback('当前没有存活样本可作为干预目标。');
      return;
    }
    const customText = meta.allowsCustomText
      ? (texts[meta.type] ?? meta.defaultText ?? '').trim()
      : undefined;

    setBusyType(meta.type);
    try {
      await onQueueIntervention({
        type: meta.type,
        targetVillagerId: targetId,
        customText: customText || undefined,
      });
      wastelandAudio.playStoneThud();
      setFeedback(`指令 ${meta.serial}「${meta.name}」已排程，将在明日黎明落岛。`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : '投放暗箱指令失败');
    } finally {
      setBusyType(null);
    }
  };

  const handleCancel = async (id: string) => {
    setBusyCancel(id);
    setFeedback(null);
    try {
      await onCancelIntervention(id);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : '撤回指令失败');
    } finally {
      setBusyCancel(null);
    }
  };

  return (
    <div className="panel-body god-panel">
      <div className="god-hazard-header hazard-trim-top">
        <div className="god-hazard-row">
          <strong className="god-hazard-title">暗箱操盘终端 · 十四神明权柄</strong>
          <span className="ink-stamp stamp-crimson">禁止向样本泄露</span>
        </div>
        <p className="god-hazard-sub">
          投放天灾瘟疫、情欲暗潮、权谋暗算或神迹古遗物；所有指令在下一天黎明前无声落岛。
        </p>
        <div className="meddling-readout num">
          <span className="meddling-label">暗箱扰动度</span>
          <span className={`ink-stamp ${meddlingInfo.stampClass}`}>
            {meddlingInfo.label}
          </span>
          <span className="meddling-count">已介入 {meddlingCount} 次</span>
        </div>
      </div>

      {isReplay && (
        <div className="god-notice">
          <span>当前处于历史回放视图。暗箱干预会排入实时进度的明日黎明。</span>
          <button type="button" className="btn-link" onClick={onReturnLive}>
            返回实时
          </button>
        </div>
      )}

      {disabled && (
        <div className="god-notice">
          <span>本次实验已封存终止，无法继续下达新的暗箱指令。</span>
        </div>
      )}

      {feedback && (
        <p className="god-feedback" role="status">
          {feedback}
        </p>
      )}

      <section className="god-section">
        <div className="pending-head-row">
          <h3 className="sub-heading">
            明日黎明待生效队列 ({pendingInterventions.length})
          </h3>
          {pendingInterventions.length > 0 && canLaunchTomorrow && (
            <button
              type="button"
              className="btn-primary btn-compact"
              onClick={onLaunchTomorrow}
            >
              ⏭ 立刻落岛推进明日
            </button>
          )}
        </div>
        {pendingInterventions.length === 0 ? (
          <p className="muted-line">
            队列为空。下方按类别选择禁忌神权即可暗中拨动孤岛命运。
          </p>
        ) : (
          <ul className="pending-queue">
            {pendingInterventions.map((item) => {
              const meta = metaByType.get(item.type);
              const targetName = item.targetVillagerId
                ? nameById.get(item.targetVillagerId) ?? item.targetVillagerId
                : null;
              return (
                <li key={item.id} className="pending-item">
                  <div className="pending-info">
                    <div className="pending-title-row">
                      {meta?.serial && (
                        <span className="cmd-code num">{meta.serial}</span>
                      )}
                      <strong className="pending-name">
                        {meta?.name ?? item.type}
                      </strong>
                      <span className="ink-stamp stamp-ochre">已排程</span>
                    </div>
                    {targetName && (
                      <span className="pending-target">锁定目标：{targetName}</span>
                    )}
                    {item.customText && (
                      <p className="pending-text">{item.customText}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn-subtle btn-danger-text"
                    disabled={busyCancel === item.id || disabled}
                    onClick={() => handleCancel(item.id)}
                  >
                    {busyCancel === item.id ? '撤回中' : '撤回'}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {CATEGORIES.map((cat) => {
        const items = interventionsMeta.filter((m) => m.category === cat.id);
        if (items.length === 0) return null;

        return (
          <section key={cat.id} className="god-section">
            <div className="god-cat-head">
              <h3 className="sub-heading" style={{ color: cat.accent }}>
                {cat.title}
              </h3>
              <p className="god-cat-desc">{cat.desc}</p>
            </div>
            <div className="intervention-list">
              {items.map((meta) => {
                const selectedTarget =
                  targets[meta.type] ?? aliveVillagers[0]?.id ?? '';
                const textVal = texts[meta.type] ?? meta.defaultText ?? '';
                const queuedCount = pendingInterventions.filter(
                  (p) => p.type === meta.type,
                ).length;

                return (
                  <div
                    key={meta.type}
                    className={`intervention-row cat-${cat.id}`}
                    style={{ '--cat-accent': cat.accent } as React.CSSProperties}
                  >
                    <div className="intervention-top">
                      <div>
                        <div className="intervention-code-line">
                          <span className="cmd-code num">{meta.serial}</span>
                          <h4 className="intervention-name">{meta.name}</h4>
                          {queuedCount > 0 && (
                            <span className="ink-stamp stamp-ochre">
                              已排程 ×{queuedCount}
                            </span>
                          )}
                        </div>
                        <p className="intervention-desc">{meta.tagline}</p>
                      </div>
                      <button
                        type="button"
                        className="btn-accent-outline"
                        disabled={
                          disabled ||
                          busyType === meta.type ||
                          (meta.needsTarget && aliveVillagers.length === 0)
                        }
                        onClick={() => handleQueue(meta)}
                      >
                        {busyType === meta.type ? '排程中…' : '排入明日'}
                      </button>
                    </div>

                    {meta.needsTarget && (
                      <label className="field-inline">
                        <span>指定目标</span>
                        <select
                          className="input-select"
                          disabled={disabled || aliveVillagers.length === 0}
                          value={selectedTarget}
                          onFocus={handleDraftFocus}
                          onChange={(e) =>
                            setTargets((prev) => ({
                              ...prev,
                              [meta.type]: e.target.value,
                            }))
                          }
                        >
                          {aliveVillagers.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.name}（{v.roleTitle}）
                            </option>
                          ))}
                        </select>
                      </label>
                    )}

                    {meta.allowsCustomText && (
                      <div className="field-stack">
                        <label className="field-stack">
                          <span>密文内容</span>
                          <textarea
                            className="input-textarea"
                            rows={2}
                            disabled={disabled}
                            value={textVal}
                            onFocus={handleDraftFocus}
                            onChange={(e) =>
                              setTexts((prev) => ({
                                ...prev,
                                [meta.type]: e.target.value,
                              }))
                            }
                          />
                        </label>
                        {meta.quickTexts && meta.quickTexts.length > 0 && (
                          <div
                            className="quick-text-chips"
                            aria-label="快捷神谕预设"
                          >
                            {meta.quickTexts.map((qt, qIdx) => (
                              <button
                                key={qIdx}
                                type="button"
                                disabled={disabled}
                                className={`quick-text-chip${
                                  textVal.trim() === qt.trim() ? ' active' : ''
                                }`}
                                onClick={() =>
                                  setTexts((prev) => ({
                                    ...prev,
                                    [meta.type]: qt,
                                  }))
                                }
                              >
                                预设 {qIdx + 1}：{qt.slice(0, 18)}
                                {qt.length > 18 ? '…' : ''}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
