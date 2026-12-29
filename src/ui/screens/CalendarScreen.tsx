import { useEffect, useMemo, useState } from 'react';
import { predict, type Forecast } from '../../core/cycle/predict';
import { today as todayDay, toEpochDay, toISO, type EpochDay } from '../../core/time';
import * as repo from '../../db/repo';
import { getProfile } from '../../db/profile-store';
import { t, tStatic } from '../strings';
import { fullDateRu } from '../format';
import {
  analyzeBbt,
  formatTempCenti,
  parseTempCenti,
  windowSinceCycle,
  type TempPoint,
} from '../../core/bbt';
import {
  monthGrid,
  monthTitle,
  yearMonthOf,
  dayOfMonth,
  phaseForDay,
  PHASE_KEY,
  cycleDayNumber,
  type Phase,
} from '../calendar';

const PRESET_SYMPTOMS = [
  'sym.pain',
  'sym.headache',
  'sym.mood',
  'sym.sleep',
  'sym.discharge',
  'sym.energy',
] as const;

type Flow = 0 | 1 | 2 | 3;
const FLOW_KEYS = ['cal.flow0', 'cal.flow1', 'cal.flow2', 'cal.flow3'] as const;

interface Props {
  refreshKey: number;
  onChanged: () => void;
}

export function CalendarScreen({ refreshKey, onChanged }: Props) {
  const now = todayDay();
  const [view, setView] = useState(() => yearMonthOf(now));
  const [selected, setSelected] = useState<EpochDay>(now);
  const [periods, setPeriods] = useState<repo.PeriodRange[]>([]);
  const [forecast, setForecast] = useState<Forecast | null>(null);
  const [dayData, setDayData] = useState<repo.DayPayload | null>(null);
  const [custom, setCustom] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [tempText, setTempText] = useState('');
  const [tempError, setTempError] = useState<string | null>(null);
  const [bbtPoints, setBbtPoints] = useState<TempPoint[]>([]);

  const grid = useMemo(() => monthGrid(view.year, view.month), [view.year, view.month]);
  const starts = useMemo(() => periods.map((p) => p.start), [periods]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [ps, prof] = await Promise.all([repo.periods(), getProfile()]);
      if (!alive) return;
      setPeriods(ps);
      setForecast(
        predict({
          starts: ps.map((p) => p.start),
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
    // refreshKey: перечитываем после каждой записи с любого экрана.
  }, [refreshKey]);

  useEffect(() => {
    let alive = true;
    void repo.getDay(selected).then((d) => {
      if (alive) {
        setDayData(d);
        setTempText(d?.tempCenti !== undefined ? formatTempCenti(d.tempCenti).replace(',', '.') : '');
        setTempError(null);
      }
    });
    return () => {
      alive = false;
    };
  }, [selected, refreshKey]);

  useEffect(() => {
    let alive = true;
    void repo.listDays().then((days) => {
      if (!alive) return;
      const pts: TempPoint[] = [];
      for (const d of days) {
        if (d.tempCenti !== undefined) {
          pts.push({ day: toEpochDay(d.date), tempCenti: d.tempCenti as TempPoint['tempCenti'] });
        }
      }
      setBbtPoints(pts.sort((a, b) => a.day - b.day));
    });
    return () => {
      alive = false;
    };
  }, [refreshKey]);

  const shiftMonth = (delta: number) => {
    setView((v) => {
      const total = v.year * 12 + v.month + delta;
      return { year: Math.floor(total / 12), month: ((total % 12) + 12) % 12 };
    });
  };

  const cellClass = (day: EpochDay): string => {
    const classes = ['cal-cell'];
    const inMonth = yearMonthOf(day).month === view.month && yearMonthOf(day).year === view.year;
    if (!inMonth) classes.push('cal-cell--outside');
    if (day === now) classes.push('cal-cell--today');
    if (day === selected) classes.push('cal-cell--selected');
    const phase = phaseForDay(day, periods, forecast);
    if (phase === 'menstrual') classes.push('cal-cell--period');
    else if (forecast?.from !== undefined && day >= forecast.from && day <= (forecast.to ?? day))
      classes.push('cal-cell--forecast');
    else if (day === forecast?.ovulation) classes.push('cal-cell--ovulation');
    return classes.join(' ');
  };

  const cellLabel = (day: EpochDay): string => {
    const n = cycleDayNumber(day, starts);
    const phase = phaseForDay(day, periods, forecast);
    const date = fullDateRu(day);
    if (n === null || phase === 'none') return t('cal.cellNoCycle', { date });
    return t('cal.cellA11y', { date, n, phase: tStatic(PHASE_KEY[phase as Exclude<Phase, 'none'>]) });
  };

  const isPeriodStart = (day: EpochDay) => periods.some((p) => p.start === day);
  const isInPeriod = (day: EpochDay) =>
    periods.some((p) => day >= p.start && (p.end === null || day <= p.end));

  const saveDay = async (next: repo.DayPayload) => {
    await repo.putDay(next);
    setDayData(next);
    onChanged();
  };

  const saveTemp = async (centi: number | undefined) => {
    await saveDay({
      t: 'day',
      v: 1,
      date: toISO(selected) as repo.DayPayload['date'],
      symptoms: dayData?.symptoms ?? [],
      flow: dayData?.flow,
      note: dayData?.note,
      tempCenti: centi,
    });
    setNotice(t('bbt.saved'));
  };

  const submitTemp = async () => {
    const parsed = parseTempCenti(tempText);
    if (parsed === null) {
      setTempError(t('bbt.badValue'));
      return;
    }
    setTempError(null);
    await saveTemp(parsed);
  };

  const toggleSymptom = async (symptom: string) => {
    const current = dayData?.symptoms ?? [];
    const next = current.includes(symptom)
      ? current.filter((s) => s !== symptom)
      : [...current, symptom];
    await saveDay({
      t: 'day',
      v: 1,
      date: toISO(selected) as repo.DayPayload['date'],
      symptoms: next,
      flow: dayData?.flow,
      note: dayData?.note,
      tempCenti: dayData?.tempCenti,
    });
  };

  const addCustom = async () => {
    const text = custom.trim();
    if (!text) return;
    setCustom('');
    await toggleSymptom(text);
  };

  const setFlow = async (flow: Flow) => {
    await saveDay({
      t: 'day',
      v: 1,
      date: toISO(selected) as repo.DayPayload['date'],
      symptoms: dayData?.symptoms ?? [],
      flow,
      note: dayData?.note,
      tempCenti: dayData?.tempCenti,
    });
  };

  const markStartHere = async () => {
    await repo.markStart(selected);
    setNotice(t('today.markedStart'));
    onChanged();
  };

  const removeStartHere = async () => {
    await repo.removeStart(selected);
    onChanged();
  };

  const markEndHere = async () => {
    const ok = await repo.markEndAt(selected);
    setNotice(ok ? t('today.markedEnd') : t('today.noStartToEnd'));
    if (ok) onChanged();
  };

  const removeDay = async () => {
    await repo.removeDay(selected);
    setDayData(null);
    onChanged();
  };

  const weekdayLabels = [0, 1, 2, 3, 4, 5, 6].map((i) => tStatic(`cal.wd${i}` as Parameters<typeof tStatic>[0]));

  // График БТТ мемоизируем: ввод температуры/заметки не должен пересчитывать
  // окно и анализ на каждый рендер листа дня.
  const chart = useMemo(() => {
    const points = windowSinceCycle(bbtPoints, starts);
    const analysis = analyzeBbt(points);
    const min = points.length ? Math.min(...points.map((p) => p.tempCenti)) : 0;
    const max = points.length ? Math.max(...points.map((p) => p.tempCenti)) : 1;
    const span = Math.max(1, max - min);
    return {
      points,
      analysis,
      toPctY: (v: number) => 92 - ((v - min) / span) * 80,
      toPctX: (idx: number, total: number) => (total <= 1 ? 50 : 4 + (idx / (total - 1)) * 92),
    };
  }, [bbtPoints, starts]);
  const { points: chartPoints, analysis: bbtAnalysis, toPctY, toPctX } = chart;

  return (
    <main className="screen" data-testid="calendar-screen">
      <div className="cal-head">
        <button type="button" className="btn-ghost" onClick={() => shiftMonth(-1)} aria-label={t('cal.prev')}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
            <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <h1>{monthTitle(view.year, view.month)}</h1>
        <button type="button" className="btn-ghost" onClick={() => shiftMonth(1)} aria-label={t('cal.next')}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
            <path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
      <button
        type="button"
        className="btn-ghost"
        onClick={() => {
          setView(yearMonthOf(now));
          setSelected(now);
        }}
      >
        {t('cal.goToday')}
      </button>

      <div className="cal-weekdays" aria-hidden="true">
        {weekdayLabels.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
      <div className="cal-grid" role="grid" aria-label={t('cal.title')}>
        {grid.cells.map((day) => (
          <button
            key={toISO(day)}
            type="button"
            className={cellClass(day)}
            aria-label={cellLabel(day)}
            aria-pressed={day === selected}
            onClick={() => {
              setSelected(day);
              setNotice(null);
            }}
          >
            {dayOfMonth(day)}
          </button>
        ))}
      </div>

      <ul className="legend">
        <li>
          <span className="dot dot-period" aria-hidden="true" /> {t('cal.legendPeriod')}
        </li>
        <li>
          <span className="dot dot-forecast" aria-hidden="true" /> {t('cal.legendForecast')}
        </li>
        <li>
          <span className="dot dot-ovulation" aria-hidden="true" /> {t('cal.legendOvulation')}
        </li>
      </ul>

      <section className="card" aria-label={fullDateRu(selected)}>
        <h2>{fullDateRu(selected)}</h2>
        {notice && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}
        <div className="row-actions">
          {isPeriodStart(selected) ? (
            <button type="button" className="btn-secondary" onClick={() => void removeStartHere()}>
              {t('cal.removePeriod')}
            </button>
          ) : (
            <button type="button" className="btn-primary" onClick={() => void markStartHere()}>
              {t('cal.addPeriod')}
            </button>
          )}
          {isInPeriod(selected) && (
            <button type="button" className="btn-secondary" onClick={() => void markEndHere()}>
              {t('cal.addEnd')}
            </button>
          )}
        </div>

        <h3>{t('sym.title')}</h3>
        <div className="chip-row" role="group" aria-label={t('sym.title')}>
          {PRESET_SYMPTOMS.map((key) => {
            const active = (dayData?.symptoms ?? []).includes(t(key));
            return (
              <button
                key={key}
                type="button"
                className={active ? 'chip chip--active' : 'chip'}
                aria-pressed={active}
                onClick={() => void toggleSymptom(t(key))}
              >
                {t(key)}
              </button>
            );
          })}
        </div>
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            void addCustom();
          }}
        >
          <input
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            placeholder={t('sym.customPlaceholder')}
            aria-label={t('sym.custom')}
          />
          <button type="submit" className="btn-secondary">
            {t('sym.custom')}
          </button>
        </form>
        {(dayData?.symptoms ?? []).filter(
          (s) => !PRESET_SYMPTOMS.some((k) => t(k) === s),
        ).length > 0 && (
          <div className="chip-row">
            {(dayData?.symptoms ?? [])
              .filter((s) => !PRESET_SYMPTOMS.some((k) => t(k) === s))
              .map((s) => (
                <button
                  key={s}
                  type="button"
                  className="chip chip--active"
                  aria-pressed="true"
                  onClick={() => void toggleSymptom(s)}
                >
                  {s}
                </button>
              ))}
          </div>
        )}

        <h3>{t('cal.flowLabel')}</h3>
        <div className="chip-row" role="group" aria-label={t('cal.flowLabel')}>
          {FLOW_KEYS.map((key, i) => (
            <button
              key={key}
              type="button"
              className={dayData?.flow === i ? 'chip chip--active' : 'chip'}
              aria-pressed={dayData?.flow === i}
              onClick={() => void setFlow(i as Flow)}
            >
              {t(key)}
            </button>
          ))}
        </div>

        <h3>{t('bbt.title')}</h3>
        <label className="field">
          {t('bbt.label')}
          <input
            value={tempText}
            onChange={(e) => setTempText(e.target.value)}
            placeholder={t('bbt.placeholder')}
            inputMode="decimal"
            aria-label={t('bbt.label')}
          />
        </label>
        {tempError && (
          <p className="error-text" role="alert">
            {tempError}
          </p>
        )}
        <div className="row-actions">
          <button type="button" className="btn-secondary" onClick={() => void submitTemp()}>
            {t('bbt.save')}
          </button>
          {dayData?.tempCenti !== undefined && (
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                setTempText('');
                void saveTemp(undefined);
              }}
            >
              {t('bbt.remove')}
            </button>
          )}
        </div>

        <label className="field">
          {t('sym.note')}
          <textarea
            value={dayData?.note ?? ''}
            placeholder={t('sym.customPlaceholder')}
            onChange={(e) => {
              const note = e.target.value;
              setDayData((d) =>
                d
                  ? { ...d, note }
                  : {
                      t: 'day',
                      v: 1,
                      date: toISO(selected) as repo.DayPayload['date'],
                      symptoms: [],
                      note,
                    },
              );
            }}
            onBlur={(e) => {
              const note = e.target.value.trim();
              void saveDay({
                t: 'day',
                v: 1,
                date: toISO(selected) as repo.DayPayload['date'],
                symptoms: dayData?.symptoms ?? [],
                flow: dayData?.flow,
                note: note || undefined,
                tempCenti: dayData?.tempCenti,
              });
            }}
          />
        </label>

        {dayData && (
          <button type="button" className="btn-danger-ghost" onClick={() => void removeDay()}>
            {t('sym.removeDay')}
          </button>
        )}
        {!dayData && <p className="muted">{t('cal.noDataDay')}</p>}
      </section>

      <section className="card" aria-label={t('bbt.chartTitle')}>
        <h2>{t('bbt.chartTitle')}</h2>
        {chartPoints.length === 0 ? (
          <p className="muted">{t('bbt.noData')}</p>
        ) : (
          <>
            <p className="muted">{t('bbt.chartHint')}</p>
            <svg viewBox="0 0 100 100" className="bbt-chart" role="img" aria-label={t('bbt.chartTitle')}>
              {bbtAnalysis.last && (
                <line
                  x1="0"
                  y1={toPctY(bbtAnalysis.last.coverlineCenti)}
                  x2="100"
                  y2={toPctY(bbtAnalysis.last.coverlineCenti)}
                  className="bbt-coverline"
                />
              )}
              {chartPoints.map((p, i) => (
                <circle
                  key={toISO(p.day)}
                  cx={toPctX(i, chartPoints.length)}
                  cy={toPctY(p.tempCenti)}
                  r="1.6"
                  className="bbt-point"
                >
                  <title>{`${fullDateRu(p.day)} — ${formatTempCenti(p.tempCenti)} °C`}</title>
                </circle>
              ))}
            </svg>
            {bbtAnalysis.last ? (
              <>
                <p>{t('bbt.coverline', { v: formatTempCenti(bbtAnalysis.last.coverlineCenti) })}</p>
                <p>{t('bbt.confirmed', { date: fullDateRu(bbtAnalysis.last.day) })}</p>
              </>
            ) : (
              <p>{t('bbt.notConfirmed')}</p>
            )}
          </>
        )}
        <p className="disclaimer">{t('bbt.disclaimer')}</p>
      </section>
    </main>
  );
}
