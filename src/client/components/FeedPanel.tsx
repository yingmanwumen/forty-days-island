import type { DayEvent, GodIntervention, WeatherType } from '../../shared/types.js';
import { WEATHER_META, ZONE_MAP } from '../../shared/island.js';
import { GOD_INTERVENTIONS } from '../../shared/presets.js';
import { EVENT_KIND_META } from '../utils.js';

interface FeedPanelProps {
  day: number;
  headline: string;
  weather: WeatherType;
  events: DayEvent[];
  appliedInterventions: GodIntervention[];
  godView: boolean;
  onToggleGodView: (godView: boolean) => void;
  onSelectVillager: (villagerId: string) => void;
}

const INTERVENTION_NAMES = Object.fromEntries(
  GOD_INTERVENTIONS.map((g) => [g.type, g.name]),
);

export function FeedPanel({
  day,
  headline,
  weather,
  events,
  appliedInterventions,
  godView,
  onToggleGodView,
  onSelectVillager,
}: FeedPanelProps) {
  const weatherInfo = WEATHER_META[weather];
  const visibleEvents = godView
    ? events
    : events.filter((e) => e.visibility !== 'secret');

  return (
    <div className="panel-body">
      <div className="feed-toolbar">
        <div className="segmented-control" role="radiogroup" aria-label="观察视角">
          <button
            type="button"
            role="radio"
            aria-checked={godView}
            className={`seg-option${godView ? ' active' : ''}`}
            onClick={() => onToggleGodView(true)}
          >
            上帝全视角
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={!godView}
            className={`seg-option${!godView ? ' active' : ''}`}
            onClick={() => onToggleGodView(false)}
          >
            全岛公开
          </button>
        </div>
        <span className="feed-count num">{visibleEvents.length} 条截获记录</span>
      </div>

      <section className="headline-banner wasteland-inset" aria-label="当日简报">
        <div className="headline-meta num">
          <span className="headline-day-code">DAY {String(day).padStart(2, '0')}</span>
          <span>·</span>
          <span>
            {weatherInfo.icon} {weatherInfo.label}
          </span>
          <span className="headline-effect">{weatherInfo.effectDesc}</span>
        </div>
        <p className="headline-text">{headline}</p>
        {appliedInterventions.length > 0 && (
          <div className="applied-god-list">
            <span className="ink-stamp stamp-violet">暗箱已介入</span>
            {appliedInterventions.map((item) => (
              <span key={item.id} className="applied-god-item">
                {INTERVENTION_NAMES[item.type] ?? item.type}
              </span>
            ))}
          </div>
        )}
      </section>

      {visibleEvents.length === 0 ? (
        <div className="empty-state">
          <p className="empty-title">
            {day === 0 ? '荒礁尚在破晓静默中' : '公开频道暂无可听记录'}
          </p>
          <p className="empty-desc">
            {day === 0
              ? '点击顶部「推进一天」或「自动演化」，观察这批 AI 样本如何在盐蚀荒岛上结盟、欺骗与求生。'
              : '切换至「上帝全视角」可截获暗中窃粮、私下密谈与真实内心独白。'}
          </p>
        </div>
      ) : (
        <ol className="event-list">
          {visibleEvents.map((ev) => {
            const meta = EVENT_KIND_META[ev.kind] ?? EVENT_KIND_META.action;
            const zoneName = ev.zone ? ZONE_MAP[ev.zone]?.name : undefined;

            return (
              <li
                key={ev.id}
                className={`event-item event-kind-${ev.kind}`}
                style={{ '--ev-accent': meta.color } as React.CSSProperties}
              >
                <div className="event-head">
                  <span
                    className={`event-kind-tag${meta.stamped ? ' stamped' : ''}`}
                    style={{
                      color: meta.color,
                      backgroundColor: meta.bg,
                      borderColor: `${meta.color}66`,
                    }}
                  >
                    {meta.label}
                  </span>
                  {ev.visibility === 'secret' && (
                    <span className="ink-stamp stamp-crimson">机密</span>
                  )}
                  {zoneName && <span className="event-zone">@{zoneName}</span>}
                  <div className="event-actors">
                    {ev.actorId && ev.actorName && (
                      <button
                        type="button"
                        className="actor-link"
                        onClick={() => onSelectVillager(ev.actorId!)}
                      >
                        {ev.actorName}
                      </button>
                    )}
                    {ev.targetId && ev.targetName && (
                      <>
                        <span className="actor-arrow" aria-hidden="true">
                          →
                        </span>
                        <button
                          type="button"
                          className="actor-link"
                          onClick={() => onSelectVillager(ev.targetId!)}
                        >
                          {ev.targetName}
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <p className="event-summary">{ev.summary}</p>
                {ev.detail && <p className="event-detail">{ev.detail}</p>}

                {godView && ev.innerThought && (
                  <blockquote className="event-thought">
                    <span className="thought-label">截获暗念</span>
                    <span>{ev.innerThought}</span>
                  </blockquote>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
