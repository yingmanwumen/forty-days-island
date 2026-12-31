import { useMemo, useState } from 'react';
import type {
  DayEvent,
  DayEventKind,
  GeneratedWorld,
  GodIntervention,
  WeatherType,
} from '../../shared/types.js';
import { WEATHER_META, ZONE_MAP } from '../../shared/island.js';
import { getWorldZone } from '../../shared/worldGen.js';
import { GOD_INTERVENTIONS } from '../../shared/presets.js';
import { EVENT_KIND_META } from '../utils.js';
import '../panels-extra.css';

interface FeedPanelProps {
  day: number;
  headline: string;
  weather: WeatherType;
  events: DayEvent[];
  appliedInterventions: GodIntervention[];
  godView: boolean;
  onToggleGodView: (godView: boolean) => void;
  onSelectVillager: (villagerId: string) => void;
  world?: GeneratedWorld;
}

type FeedFilterId = 'all' | 'romance' | 'craft' | 'occult' | 'gossip';

const INTERVENTION_NAMES = Object.fromEntries(
  GOD_INTERVENTIONS.map((g) => [g.type, g.name]),
);

const FALLBACK_EVENT_KIND_META: Partial<
  Record<
    DayEventKind,
    { label: string; color: string; bg: string; stamped?: boolean }
  >
> = {
  romance: {
    label: '情欲',
    color: '#fb7185',
    bg: 'rgba(251, 113, 133, 0.16)',
  },
  scandal: {
    label: '修罗场',
    color: '#f43f5e',
    bg: 'rgba(244, 63, 94, 0.24)',
    stamped: true,
  },
  random: {
    label: '奇遇',
    color: '#eab308',
    bg: 'rgba(234, 179, 8, 0.16)',
  },
  structure: {
    label: '筑造',
    color: '#34d399',
    bg: 'rgba(52, 211, 153, 0.16)',
  },
  artifact: {
    label: '遗物',
    color: '#f59e0b',
    bg: 'rgba(245, 158, 11, 0.2)',
    stamped: true,
  },
  disease: {
    label: '疫病',
    color: '#84cc16',
    bg: 'rgba(132, 204, 22, 0.2)',
    stamped: true,
  },
  ritual: {
    label: '秘仪',
    color: '#c084fc',
    bg: 'rgba(192, 132, 252, 0.18)',
  },
};

const KIND_PREFIX_ICON: Partial<Record<DayEventKind, string>> = {
  romance: '❤ ',
  scandal: '⚡ ',
  artifact: '🏺 ',
  structure: '🏗 ',
  disease: '☣ ',
  ritual: '🕯 ',
  random: '✦ ',
};

const FILTER_DEFS: Array<{
  id: FeedFilterId;
  label: string;
  match: (ev: DayEvent) => boolean;
}> = [
  { id: 'all', label: '全部', match: () => true },
  {
    id: 'romance',
    label: '情欲与修罗场',
    match: (ev) => ev.kind === 'romance' || ev.kind === 'scandal',
  },
  {
    id: 'craft',
    label: '筑造遗物与奇遇',
    match: (ev) =>
      ev.kind === 'structure' ||
      ev.kind === 'artifact' ||
      ev.kind === 'random' ||
      ev.kind === 'disease',
  },
  {
    id: 'occult',
    label: '暗箱与异象',
    match: (ev) =>
      ev.kind === 'god' ||
      ev.kind === 'obelisk' ||
      ev.kind === 'ritual' ||
      ev.kind === 'world',
  },
  {
    id: 'gossip',
    label: '密闻流言',
    match: (ev) =>
      ev.kind === 'whisper' ||
      ev.kind === 'rumor' ||
      ev.kind === 'theft' ||
      ev.kind === 'vote',
  },
];

export function FeedPanel({
  day,
  headline,
  weather,
  events,
  appliedInterventions,
  godView,
  onToggleGodView,
  onSelectVillager,
  world,
}: FeedPanelProps) {
  const [activeFilter, setActiveFilter] = useState<FeedFilterId>('all');

  const weatherInfo = WEATHER_META[weather];
  const visibleEvents = useMemo(
    () => (godView ? events : events.filter((e) => e.visibility !== 'secret')),
    [events, godView],
  );

  const filterCounts = useMemo(() => {
    const counts: Record<FeedFilterId, number> = {
      all: visibleEvents.length,
      romance: 0,
      craft: 0,
      occult: 0,
      gossip: 0,
    };
    for (const ev of visibleEvents) {
      for (const f of FILTER_DEFS) {
        if (f.id !== 'all' && f.match(ev)) {
          counts[f.id]++;
        }
      }
    }
    return counts;
  }, [visibleEvents]);

  const activeDef =
    FILTER_DEFS.find((f) => f.id === activeFilter) ?? FILTER_DEFS[0];
  const filteredEvents = useMemo(
    () =>
      activeFilter === 'all'
        ? visibleEvents
        : visibleEvents.filter(activeDef.match),
    [visibleEvents, activeFilter, activeDef],
  );

  return (
    <div className="panel-body">
      <div className="feed-toolbar">
        <div
          className="segmented-control"
          role="radiogroup"
          aria-label="观察视角"
        >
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
        <span className="feed-count num">
          {filteredEvents.length} 条截获记录
        </span>
      </div>

      {/* Category Filter Capsules */}
      <div
        className="pe-feed-filters"
        role="group"
        aria-label="事件频道筛选"
      >
        {FILTER_DEFS.map((f) => {
          const isActive = activeFilter === f.id;
          const cnt = filterCounts[f.id];
          return (
            <button
              key={f.id}
              type="button"
              aria-pressed={isActive}
              className={`pe-filter-pill filter-${f.id}${isActive ? ' active' : ''}`}
              onClick={() => setActiveFilter(f.id)}
            >
              <span>{f.label}</span>
              <span className="pe-filter-count num">{cnt}</span>
            </button>
          );
        })}
      </div>

      <section className="headline-banner wasteland-inset" aria-label="当日简报">
        <div className="headline-meta num">
          <span className="headline-day-code">
            DAY {String(day).padStart(2, '0')}
          </span>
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

      {filteredEvents.length === 0 ? (
        <div className="empty-state">
          <p className="empty-title">
            {day === 0
              ? '荒礁尚在破晓静默中'
              : activeFilter !== 'all'
                ? `「${activeDef.label}」频道今日暂无记录`
                : '公开频道暂无可听记录'}
          </p>
          <p className="empty-desc">
            {day === 0
              ? '点击顶部「推进一天」或「自动演化」，观察这批 AI 样本如何在盐蚀荒岛上结盟、相爱、筑造、背叛与求生。'
              : activeFilter !== 'all'
                ? '点击「全部」可查看当日全部动态。'
                : '切换至「上帝全视角」可截获暗中窃粮、私下密谈、隐秘欢爱与真实内心独白。'}
          </p>
        </div>
      ) : (
        <ol className="event-list">
          {filteredEvents.map((ev) => {
            const meta =
              EVENT_KIND_META[ev.kind] ??
              FALLBACK_EVENT_KIND_META[ev.kind] ??
              EVENT_KIND_META.action;
            const zoneName = ev.zone
              ? (getWorldZone(world, ev.zone)?.name ??
                ZONE_MAP[ev.zone]?.name ??
                ev.zone)
              : undefined;
            const iconPrefix = KIND_PREFIX_ICON[ev.kind] ?? '';

            return (
              <li
                key={ev.id}
                className={`event-item event-kind-${ev.kind}`}
                style={{ '--ev-accent': meta.color } as React.CSSProperties}
              >
                <div className="event-head">
                  {ev.kind === 'scandal' ? (
                    <span className="pe-scandal-burst">
                      ⚡ {meta.label}
                    </span>
                  ) : (
                    <span
                      className={`event-kind-tag${meta.stamped ? ' stamped' : ''}`}
                      style={{
                        color: meta.color,
                        backgroundColor: meta.bg,
                        borderColor: `${meta.color}66`,
                      }}
                    >
                      {iconPrefix}
                      {meta.label}
                    </span>
                  )}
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
