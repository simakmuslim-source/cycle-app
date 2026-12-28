import { useEffect, useState } from 'react';
import { addDays, today as todayDay, toISO, type EpochDay } from '../../core/time';
import * as repo from '../../db/repo';
import { getProfile } from '../../db/profile-store';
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

  return (
    <main className="screen" data-testid="pill-screen">
      <h1>{t('pill.title')}</h1>
      {!isCoc && <p className="muted">{t('pill.onlyCoc')}</p>}

      <section className="card">
        <label className="field">
          {t('pill.schemeLabel')}
          <select
            value={scheme}
            onChange={(e) => setScheme(e.target.value as SchemeName)}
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
                setPackStart(addDays(todayDay(), 0) && (Date.UTC(y, m - 1, d) / 86_400_000) as EpochDay);
              }
            }}
          />
        </label>
        <button type="button" className="btn-secondary" onClick={startNewPack}>
          {t('pill.newPack')}
        </button>
        <p className="muted">{t('pill.newPackHint')}</p>
        <p className="muted">{t('pill.scheme', { active: cfg.active, break: cfg.breakDays })}</p>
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
