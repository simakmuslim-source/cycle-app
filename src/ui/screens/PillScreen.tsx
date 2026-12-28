import { useEffect, useState } from 'react';
import { addDays, today as todayDay, toISO, type EpochDay } from '../../core/time';
import * as repo from '../../db/repo';
import { getProfile, setProfile } from '../../db/profile-store';
import { summarizePack } from '../../core/pill';
import { t } from '../strings';
import { fullDateRu } from '../format';

type SchemeName = '21+7' | '24+4';
const SCHEMES: Record<SchemeName, { active: number; breakDays: number; labelKey: 'pill.scheme217' | 'pill.scheme244' }> = {
  '21+7': { active: 21, breakDays: 7, labelKey: 'pill.scheme217' },
  '24+4': { active: 24, breakDays: 4, labelKey: 'pill.scheme244' },
};

interface Props {
  refreshKey: number;
  onChanged: () => void;
}

export function PillScreen({ refreshKey, onChanged }: Props) {
  const now = todayDay();
  const [scheme, setScheme] = useState<SchemeName>('21+7');
  const [packStart, setPackStart] = useState<EpochDay>(now);
  const [states, setStates] = useState<Record<string, boolean>>({});
  const [isCoc, setIsCoc] = useState(false);

  const cfg = SCHEMES[scheme];
  const schemeStr = `${cfg.active}+${cfg.breakDays}`;

  useEffect(() => {
    let alive = true;
    void (async () => {
      const prof = await getProfile();
      if (!alive) return;
      setIsCoc(prof.mode === 'coc');
      if (prof.pack) {
        setScheme(prof.pack.scheme === '24+4' ? '24+4' : '21+7');
        const [y, m, d] = prof.pack.start.split('-').map(Number);
        if (Number.isInteger(y) && Number.isInteger(m) && Number.isInteger(d)) {
          setPackStart((Date.UTC(y, m - 1, d) / 86_400_000) as EpochDay);
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [refreshKey]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const next: Record<string, boolean> = {};
      for (let i = 0; i < cfg.active + cfg.breakDays; i++) {
        const day = addDays(packStart, i);
        const p = await repo.getPill(day, schemeStr);
        if (p) next[toISO(day)] = p.taken;
      }
      if (alive) setStates(next);
    })();
    return () => {
      alive = false;
    };
  }, [scheme, packStart, schemeStr, cfg.active, cfg.breakDays, refreshKey]);

  const mark = async (day: EpochDay, taken: boolean) => {
    await repo.putPill({ t: 'pill', v: 1, date: toISO(day) as repo.PillPayload['date'], scheme: schemeStr, taken });
    setStates((s) => ({ ...s, [toISO(day)]: taken }));
    onChanged();
  };

  const startNewPack = () => {
    setPackStart(now);
  };

  const persistPack = async (nextScheme: string, nextStart: EpochDay) => {
    const prof = await getProfile();
    await setProfile({ ...prof, pack: { start: toISO(nextStart) as repo.PillPayload['date'], scheme: nextScheme } });
    onChanged();
  };

  const takenSet = new Set(Object.entries(states).filter(([, v]) => v).map(([k]) => k));
  const missedSet = new Set(Object.entries(states).filter(([, v]) => !v).map(([k]) => k));
  const summary = summarizePack({
    packStart,
    schemeStr,
    taken: takenSet,
    missed: missedSet,
    todayDay: now,
  });

  return (
    <main className="screen" data-testid="pill-screen">
      <h1>{t('pill.title')}</h1>
      {!isCoc && <p className="muted">{t('pill.onlyCoc')}</p>}

      {summary?.missedYesterday && (
        <section className="card card--danger" role="alert">
          <p>{t('pill.missedYesterday')}</p>
          <p className="muted">{t('pill.noMedicalAdvice')}</p>
        </section>
      )}
      {summary && summary.overdueUnmarked.length > 0 && (
        <p className="warn-text">{t('pill.overdue', { n: summary.overdueUnmarked.length })}</p>
      )}

      <section className="card">
        <label className="field">
          {t('pill.schemeLabel')}
          <select
            value={scheme}
            onChange={(e) => {
              const s = e.target.value as SchemeName;
              setScheme(s);
              void persistPack(`${SCHEMES[s].active}+${SCHEMES[s].breakDays}`, packStart);
            }}
          >
            <option value="21+7">{t('pill.scheme217')}</option>
            <option value="24+4">{t('pill.scheme244')}</option>
          </select>
        </label>
        <label className="field">
          {t('pill.packStart')}
          <input
            type="date"
            value={toISO(packStart)}
            onChange={(e) => {
              if (e.target.value) {
                const [y, m, d] = e.target.value.split('-').map(Number);
                const day = (Date.UTC(y, m - 1, d) / 86_400_000) as EpochDay;
                setPackStart(day);
                void persistPack(schemeStr, day);
              }
            }}
          />
        </label>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => {
            startNewPack();
            void persistPack(schemeStr, now);
          }}
        >
          {t('pill.newPack')}
        </button>
        <p className="muted">{t('pill.newPackHint')}</p>
        <p className="muted">{t('pill.scheme', { active: cfg.active, break: cfg.breakDays })}</p>
        {summary && (
          <>
            <p>{t('pill.summary', { taken: summary.takenCount, missed: summary.missedCount })}</p>
            {summary.todayKind === 'active' && summary.todayIndex !== null && (
              <p>{t('pill.todayActive', { n: summary.todayIndex + 1, active: cfg.active })}</p>
            )}
            {summary.todayKind === 'break' && summary.todayIndex !== null && (
              <p>
                {t('pill.todayBreak', { n: summary.todayIndex - cfg.active + 1, break: cfg.breakDays })}
              </p>
            )}
            {summary.daysLeftInPack !== null && (
              <p className="muted">{t('pill.progress', { n: summary.daysLeftInPack })}</p>
            )}
          </>
        )}
      </section>

      <section className="card">
        <ul className="pill-list">
          {Array.from({ length: cfg.active + cfg.breakDays }, (_, i) => {
            const day = addDays(packStart, i);
            const taken = states[toISO(day)];
            const label =
              i < cfg.active
                ? t('pill.activeDay', { n: i + 1 })
                : t('pill.breakDay', { n: i - cfg.active + 1 });
            return (
              <li key={toISO(day)} className="pill-item">
                <div>
                  <strong>{label}</strong>
                  <span className="muted"> · {fullDateRu(day)}</span>
                </div>
                <div className="row-actions">
                  <span className={taken === undefined ? 'muted' : taken ? 'ok-text' : 'warn-text'}>
                    {taken === undefined ? t('pill.stateNone') : taken ? t('pill.taken') : t('pill.missed')}
                  </span>
                  <button
                    type="button"
                    className={taken === true ? 'chip chip--active' : 'chip'}
                    aria-pressed={taken === true}
                    onClick={() => void mark(day, true)}
                  >
                    {t('pill.markTaken')}
                  </button>
                  <button
                    type="button"
                    className={taken === false ? 'chip chip--active-danger' : 'chip'}
                    aria-pressed={taken === false}
                    onClick={() => void mark(day, false)}
                  >
                    {t('pill.markMissed')}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </main>
  );
}
