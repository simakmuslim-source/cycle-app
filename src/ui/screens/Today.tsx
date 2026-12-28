import { useEffect, useState } from 'react';
import { predict } from '../../core/cycle/predict';
import { today } from '../../core/time';
import * as repo from '../../db/repo';
import { t, FORECAST_KEY } from '../strings';
import { rangeRu, days } from '../format';

export function Today() {
  const [text, setText] = useState(t('forecast.cold0'));
  const [day, setDay] = useState<number | null>(null);

  useEffect(() => {
    void (async () => {
      const starts = await repo.starts();
      const now = today(); // явный источник времени
      const f = predict({ starts, today: now });
      setDay(starts.length ? now - starts[starts.length - 1] + 1 : null);
      setText(
        f.status === 'delayed'
          ? t('forecast.delayed', { delay: days(f.delayDays ?? 0) })
          : f.from && f.to
            ? t(FORECAST_KEY[f.status], {
                range: rangeRu(f.from, f.to),
                sigma: days(Math.round(f.explain.sigma)),
              } as never)
            : t('forecast.cold0'),
      );
    })();
  }, []);

  return (
    <main>
      {day !== null && <h1>{t('today.day', { n: day })}</h1>}
      <p>{text}</p>
      <button
        onClick={() => {
          void repo.markStart(today()).then(() => setText(t('today.marked')));
        }}
      >
        {t('today.markStart')}
      </button>
      <small>{t('forecast.disclaimer')}</small>
    </main>
  );
}
