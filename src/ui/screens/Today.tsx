import { useEffect, useMemo, useState } from 'react';
import { predict, type Forecast } from '../../core/cycle/predict';
import { today as todayDay, toEpochDay } from '../../core/time';
import * as repo from '../../db/repo';
import { getProfile, type Profile } from '../../db/profile-store';
import { t, tStatic, FORECAST_KEY } from '../strings';
import { rangeRu, days, cycles, fullDateRu } from '../format';
import { phaseForDay, PHASE_KEY, cycleDayNumber } from '../calendar';
import { analyzeBbt, formatTempCenti, windowSinceCycle, type TempPoint } from '../../core/bbt';

interface Props {
  onOpenCalendar: () => void;
  onOpenDiary: () => void;
  refreshKey: number;
}

export function Today({ onOpenCalendar, onOpenDiary, refreshKey }: Props) {
  const [forecast, setForecast] = useState<Forecast | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [periods, setPeriods] = useState<repo.PeriodRange[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [showExplain, setShowExplain] = useState(false);
  const [bbtPoints, setBbtPoints] = useState<TempPoint[]>([]);
  const [todayTemp, setTodayTemp] = useState<number | undefined>(undefined);
  const now = todayDay();

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [ps, prof, daysList, todayRec] = await Promise.all([
        repo.periods(),
        getProfile(),
        repo.listDays(),
        repo.getDay(now),
      ]);
      if (!alive) return;
      setPeriods(ps);
      setProfile(prof);
      setTodayTemp(todayRec?.tempCenti);
      setBbtPoints(
        daysList
          .filter((d) => d.tempCenti !== undefined)
          .map((d) => ({ day: toEpochDay(d.date), tempCenti: d.tempCenti as TempPoint['tempCenti'] }))
          .sort((a, b) => a.day - b.day),
      );
      const starts = ps.map((p) => p.start);
      setForecast(
        predict({
          starts,
          today: now,
          mode: prof.mode,
          luteal: prof.luteal,
          fallbackLength: prof.fallbackLength,
        }),
      );
    })();
    return () => {
      alive = false;
    };
    // refreshKey меняется после каждой записи — экран перечитывает данные.
    // Намеренно только refreshKey: now вычисляется при рендере.
  }, [refreshKey]);

  const reload = async () => {
    const ps = await repo.periods();
    setPeriods(ps);
    if (profile) {
      setForecast(
        predict({
          starts: ps.map((p) => p.start),
          today: now,
          mode: profile.mode,
          luteal: profile.luteal,
          fallbackLength: profile.fallbackLength,
        }),
      );
    }
  };

  const markStart = async () => {
    await repo.markStart(now);
    setNotice(t('today.markedStart'));
    await reload();
  };

  const markEnd = async () => {
    const ok = await repo.markEnd(now);
    setNotice(ok ? t('today.markedEnd') : t('today.noStartToEnd'));
    if (ok) await reload();
  };

  const starts = useMemo(() => periods.map((p) => p.start), [periods]);
  // Анализ БТТ мемоизируем по входным данным: пересчёт на каждый рендер
  // (например, при открытии «Как я считаю») не нужен.
  const bbtAnalysis = useMemo(
    () => analyzeBbt(windowSinceCycle(bbtPoints, starts)),
    [bbtPoints, starts],
  );
  const isPregnancy = profile?.goal === 'pregnancy';
  const cycleDay = cycleDayNumber(now, starts);
  const phase = phaseForDay(now, periods, forecast);

  // Кольцо цикла: день внутри типичной длины из объяснения прогноза.
  // Это визуализация пройденной доли, а НЕ дата: окно начала по-прежнему
  // показываем только текстом-интервалом ниже. При беременности, КОК и
  // пустых данных кольцо не рисуем вовсе.
  const ring =
    !isPregnancy &&
    cycleDay !== null &&
    forecast &&
    forecast.status !== 'no-forecast' &&
    forecast.explain.n > 0 &&
    forecast.explain.center > 0
      ? {
          fraction: Math.min(1, Math.max(0, (cycleDay - 1) / forecast.explain.center)),
          day: cycleDay,
        }
      : null;
  const RING_R = 34;
  const RING_C = 2 * Math.PI * RING_R;

  // Данные ещё не загружены: показываем скелетон, а не пустой экран и не
  // «0 записей». Скелетон не содержит данных — в запасной сессии он
  // выглядит так же, как в основной.
  if (!profile) {
    return (
      <main className="screen" data-testid="today-screen" aria-busy="true">
        <div className="skeleton skeleton--head" aria-hidden="true" />
        <div className="skeleton skeleton--hero" aria-hidden="true" />
        <div className="skeleton skeleton--card" aria-hidden="true" />
      </main>
    );
  }

  const forecastText = (): string => {
    if (!forecast) return t('forecast.cold0');
    if (forecast.status === 'no-forecast') {
      if (profile?.mode === 'coc') return t('forecast.coc');
      if (profile?.mode === 'postpartum') return t('forecast.postpartum');
      return t('forecast.none');
    }
    if (forecast.status === 'delayed') {
      return t('forecast.delayed', { delay: days(forecast.delayDays ?? 0) });
    }
    if (forecast.from && forecast.to) {
      return t(FORECAST_KEY[forecast.status], {
        range: rangeRu(forecast.from, forecast.to),
        sigma: days(Math.round(forecast.explain.sigma)),
      } as never);
    }
    return t('forecast.cold0');
  };

  return (
    <main className="screen" data-testid="today-screen">
      <header className="screen-head">
        <p className="brand">{t('app.name')}</p>
        <p className="tagline">{t('app.tagline')}</p>
      </header>

      {isPregnancy ? (
        <section className="card hero">
          <h1>{t('goal.pregnancy')}</h1>
          <p className="muted">{t('goal.pregnancyHint')}</p>
        </section>
      ) : periods.length === 0 ? (
        <section className="card empty-hero">
          <h1>{t('today.empty')}</h1>
          <p>{t('onboard.promise')}</p>
          <button type="button" className="btn-primary" onClick={() => void markStart()}>
            {t('today.markStart')}
          </button>
        </section>
      ) : (
        <section className="card hero">
          {ring ? (
            <div className="hero-ring">
              <svg
                className="cycle-ring"
                viewBox="0 0 84 84"
                width="84"
                height="84"
                role="img"
                aria-label={t('today.day', { n: ring.day })}
              >
                <circle className="cycle-ring-track" cx="42" cy="42" r={RING_R} />
                <circle
                  className="cycle-ring-progress"
                  cx="42"
                  cy="42"
                  r={RING_R}
                  strokeDasharray={RING_C}
                  strokeDashoffset={RING_C * (1 - ring.fraction)}
                />
                <text className="cycle-ring-text" x="42" y="47">
                  {ring.day}
                </text>
              </svg>
              <div>
                <h1>{t('today.day', { n: cycleDay as number })}</h1>
                {phase !== 'none' && <p className="phase">{tStatic(PHASE_KEY[phase])}</p>}
              </div>
            </div>
          ) : (
            <>
              {cycleDay !== null && <h1>{t('today.day', { n: cycleDay })}</h1>}
              {phase !== 'none' && <p className="phase">{tStatic(PHASE_KEY[phase])}</p>}
            </>
          )}
          {forecast?.from && forecast?.to && forecast.status !== 'no-forecast' && (
            <p className="next-start">
              {t('today.nextStart', { range: rangeRu(forecast.from, forecast.to) })}
            </p>
          )}
          <p className="forecast-text">{forecastText()}</p>
          {forecast?.outsideFigo && forecast.status !== 'no-forecast' && (
            <p className="warn">
              {t('forecast.outsideFigo', { center: days(Math.round(forecast.explain.center)) })}
            </p>
          )}
          <div className="row-actions">
            <button type="button" className="btn-primary" onClick={() => void markStart()}>
              {t('today.markStart')}
            </button>
            <button type="button" className="btn-secondary" onClick={() => void markEnd()}>
              {t('today.markEnd')}
            </button>
          </div>
          <div className="row-actions">
            <button type="button" className="btn-ghost" onClick={onOpenCalendar}>
              {t('today.openCalendar')}
            </button>
            <button type="button" className="btn-ghost" onClick={onOpenDiary}>
              {t('nav.diary')}
            </button>
          </div>
        </section>
      )}

      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}

      {!isPregnancy && forecast && forecast.explain.n > 0 && forecast.status !== 'no-forecast' && (
        <section className="card">
          <button
            type="button"
            className="btn-ghost"
            aria-expanded={showExplain}
            onClick={() => setShowExplain((v) => !v)}
          >
            {t('forecast.how')}
          </button>
          {showExplain && (
            <p>
              {t('forecast.explainBody', {
                n: cycles(forecast.explain.n),
                center: days(Math.round(forecast.explain.center)),
                sigma: days(Math.round(forecast.explain.sigma)),
              })}
            </p>
          )}
        </section>
      )}

      {(profile?.goal === 'planning' || todayTemp !== undefined || bbtPoints.length > 0) && (
        <section className="card">
          <h2>{t('today.bbtTitle')}</h2>
          {todayTemp !== undefined ? (
            <p>{formatTempCenti(todayTemp)} °C</p>
          ) : (
            <p className="muted">{t('today.bbtNone')}</p>
          )}
          {bbtAnalysis.last ? (
            <>
              <p>{t('bbt.coverline', { v: formatTempCenti(bbtAnalysis.last.coverlineCenti) })}</p>
              <p>{t('bbt.confirmed', { date: fullDateRu(bbtAnalysis.last.day) })}</p>
            </>
          ) : bbtPoints.length > 0 ? (
            <p>{t('bbt.notConfirmed')}</p>
          ) : null}
          <button type="button" className="btn-ghost" onClick={onOpenCalendar}>
            {t('today.bbtOpenCalendar')}
          </button>
          <p className="disclaimer">{t('bbt.disclaimer')}</p>
        </section>
      )}

      <p className="disclaimer">{t('forecast.disclaimer')}</p>
    </main>
  );
}
