import { useEffect, useState } from 'react';
import { today as todayDay, toEpochDay, toISO, type EpochDay } from '../../core/time';
import * as repo from '../../db/repo';
import { t, tStatic } from '../strings';
import { shortDateRu, fullDateRu } from '../format';

interface Props {
  refreshKey: number;
  onOpenCalendar: () => void;
  onChanged: () => void;
}

export function DiaryScreen({ refreshKey, onOpenCalendar, onChanged }: Props) {
  const [days, setDays] = useState<repo.DayPayload[]>([]);
  const [picked, setPicked] = useState<EpochDay>(todayDay());

  useEffect(() => {
    let alive = true;
    void repo.listDays().then((d) => {
      if (alive) setDays(d);
    });
    return () => {
      alive = false;
    };
  }, [refreshKey]);

  const removeDay = async (day: EpochDay) => {
    await repo.removeDay(day);
    setDays(await repo.listDays());
    onChanged();
  };

  return (
    <main className="screen" data-testid="diary-screen">
      <h1>{t('sym.title')}</h1>
      <section className="card">
        <label className="field">
          {t('sym.pickDate')}
          <input
            type="date"
            value={toISO(picked)}
            max={toISO(todayDay())}
            onChange={(e) => {
              if (e.target.value) setPicked(toEpochDay(e.target.value));
            }}
          />
        </label>
        <p className="muted">{fullDateRu(picked)}</p>
        <button type="button" className="btn-primary" onClick={onOpenCalendar}>
          {t('today.openCalendar')}
        </button>
        <p className="muted">
          {t('sym.dayTitle', { date: fullDateRu(picked) })}
        </p>
      </section>

      <h2>{t('sym.recentTitle')}</h2>
      {days.length === 0 ? (
        <p className="muted">{t('sym.emptyDiary')}</p>
      ) : (
        <ul className="diary-list">
          {days.map((d) => {
            const day = toEpochDay(d.date);
            return (
              <li key={d.date} className="card diary-item">
                <div className="diary-item-head">
                  <strong>{shortDateRu(day)}</strong>
                  <span className="muted">{fullDateRu(day)}</span>
                </div>
                {d.symptoms.length > 0 && (
                  <div className="chip-row">
                    {d.symptoms.map((s) => (
                      <span key={s} className="chip chip--static">
                        {s}
                      </span>
                    ))}
                  </div>
                )}
                <p className="muted">
                  {d.flow !== undefined ? tStatic(`cal.flow${d.flow}` as Parameters<typeof tStatic>[0]) : t('sym.flowNone')}
                </p>
                {d.note && <p>{d.note}</p>}
                <button
                  type="button"
                  className="btn-danger-ghost"
                  onClick={() => void removeDay(day)}
                >
                  {t('sym.removeDay')}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
