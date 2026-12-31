import { useState } from 'react';
import type { FateChoiceOption, FateDilemma } from '../../shared/types.js';

interface FateDilemmaBarProps {
  dilemma: FateDilemma;
  autoPaused?: boolean;
  onResolve: (dilemmaId: string, optionId: string) => Promise<void>;
}

const TONE_LABELS: Record<FateChoiceOption['tone'], string> = {
  wrath: '铁腕',
  mercy: '恩赐',
  chaos: '异变',
  observe: '冷观',
};

export function FateDilemmaBar({
  dilemma,
  autoPaused = false,
  onResolve,
}: FateDilemmaBarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleChoose = async (optionId: string) => {
    setSubmittingId(optionId);
    setError(null);
    try {
      await onResolve(dilemma.id, optionId);
    } catch (err) {
      setError(err instanceof Error ? err.message : '裁决执行失败');
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <section
      className="dilemma-dock hazard-trim-top"
      aria-label={`天命抉择：${dilemma.title}`}
    >
      <div className="dilemma-head">
        <div className="dilemma-title-group">
          <span className="ink-stamp stamp-ochre">天命岔路 · 神明裁决</span>
          <strong className="dilemma-title">{dilemma.title}</strong>
          <span className="dilemma-day num">
            DAY {String(dilemma.day).padStart(2, '0')}
          </span>
          {autoPaused && (
            <span className="dilemma-paused-note">
              已为你暂停演化 · 裁决后可继续
            </span>
          )}
        </div>
        <button
          type="button"
          className="btn-subtle"
          onClick={() => setCollapsed((c) => !c)}
        >
          {collapsed ? '展开裁决' : '收起'}
        </button>
      </div>

      {!collapsed && (
        <div className="dilemma-body">
          <p className="dilemma-prompt">{dilemma.prompt}</p>
          {error && (
            <p className="dilemma-error" role="alert">
              {error}
            </p>
          )}
          <div className="dilemma-options">
            {dilemma.options.map((opt) => {
              const busy = submittingId === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={submittingId !== null}
                  className={`dilemma-choice tone-${opt.tone}`}
                  onClick={() => handleChoose(opt.id)}
                >
                  <span className="choice-top">
                    <span className="choice-tone-tag">
                      {TONE_LABELS[opt.tone]}
                    </span>
                    <strong className="choice-label">
                      {busy ? '裁决落印中…' : opt.label}
                    </strong>
                  </span>
                  <span className="choice-hint">{opt.consequenceHint}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
