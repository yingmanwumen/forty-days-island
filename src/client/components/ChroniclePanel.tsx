import type {
  DaySnapshot,
  IslandEra,
  LegendEntry,
  LegendTone,
  RumorRecord,
  StoneInscription,
  VillagerState,
} from '../../shared/types.js';
import { ZONE_MAP } from '../../shared/island.js';
import { Sparkline } from './Sparkline.js';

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
}

const LEGEND_TONE_META: Record<LegendTone, { label: string; color: string }> = {
  omen: { label: '异象', color: '#a76bf7' },
  betrayal: { label: '背叛', color: '#cf3a2c' },
  ascension: { label: '立威', color: '#d6a127' },
  tragedy: { label: '悲歌', color: '#d9622b' },
  miracle: { label: '神迹', color: '#7ea352' },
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
}: ChroniclePanelProps) {
  const nameById = new Map(villagers.map((v) => [v.id, v.name]));

  return (
    <div className="panel-body chronicle-panel">
      {/* Mythic Chronicle: 《荒岛传说录》 */}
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
            荒岛尚处于静默纪元，重大背叛、放逐、神迹与立碑将在此铭刻史诗。
          </p>
        ) : (
          <ol className="legend-timeline">
            {[...legends].reverse().map((entry) => {
              const tone = LEGEND_TONE_META[entry.tone] ?? LEGEND_TONE_META.omen;
              return (
                <li
                  key={entry.id}
                  className={`legend-entry tone-${entry.tone}`}
                  style={{ '--legend-accent': tone.color } as React.CSSProperties}
                >
                  <div className="legend-meta num">
                    <span className="legend-day">
                      DAY {String(entry.day).padStart(2, '0')}
                    </span>
                    <span className="legend-era">{entry.eraName}</span>
                    <span
                      className="legend-tone-tag"
                      style={{ color: tone.color, borderColor: `${tone.color}66` }}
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
                      <span className="ink-stamp stamp-violet">天启神谕</span>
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
              const zoneName = ZONE_MAP[rumor.zone]?.name ?? rumor.zone;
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
                    {heardNames.length > 0 ? `：${heardNames.join('、')}` : ''}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
