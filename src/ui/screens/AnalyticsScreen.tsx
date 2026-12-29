import { useEffect, useState } from 'react';
import { analyze, type Analytics, type Insight } from '../../core/analytics';
import type { PdfFontData } from '../../core/pdf';
import { today as todayDay, toISO } from '../../core/time';
import * as repo from '../../db/repo';
import { t } from '../strings';
import { fullDateRu } from '../format';
import regularUrl from '../../assets/fonts/NotoSans-Regular.ttf?url';
import boldUrl from '../../assets/fonts/NotoSans-Bold.ttf?url';

async function loadFonts(): Promise<PdfFontData> {
  const [r, b] = await Promise.all([
    fetch(regularUrl).then((res) => res.arrayBuffer()),
    fetch(boldUrl).then((res) => res.arrayBuffer()),
  ]);
  return { regular: r, bold: b };
}

function insightText(ins: Insight): string {
  switch (ins.kind) {
    case 'lengthTrend':
      return t('analytics.trend', { delta: ins.delta > 0 ? `+${ins.delta}` : `${ins.delta}` });
    case 'irregular':
      return t('analytics.irregular', { sigma: ins.sigma });
    case 'longPeriod':
      return t('analytics.longPeriod', { avg: ins.avg });
    case 'outsideFigo':
      return t('analytics.outsideFigo', { median: ins.median });
    case 'delayed':
      return t('analytics.delayed', { days: ins.days });
    case 'symptomCorrelation': {
      const when =
        ins.offset < 0
          ? t('analytics.corrBefore', { n: -ins.offset })
          : ins.offset === 0
            ? t('analytics.corrOn')
            : t('analytics.corrAfter', { n: ins.offset });
      if (!ins.safePercent) {
        return t('analytics.correlationSafe', {
          symptom: ins.symptom,
          when,
          hits: ins.hits,
          cycles: ins.cycles,
          confidence: t(`analytics.confidence.${ins.confidence}`),
        });
      }
      return t('analytics.correlation', {
        symptom: ins.symptom,
        when,
        share: Math.round(ins.share * 100),
      });
    }
  }
}

interface Props {
  refreshKey: number;
}

export function AnalyticsScreen({ refreshKey }: Props) {
  const [data, setData] = useState<Analytics | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [periods, days] = await Promise.all([repo.periods(), repo.listDays()]);
      if (alive) setData(analyze(periods, days, todayDay()));
    })();
    return () => {
      alive = false;
    };
  }, [refreshKey]);

  const downloadPdf = async () => {
    if (!data) return;
    setBusy(true);
    setError(null);
    try {
      const fonts = await loadFonts();
      // PDF-генератор нужен только по кнопке: грузим отдельным чанком,
      // чтобы не раздувать первый экран (бюджет initial JS).
      const { buildDoctorPdf } = await import('../../core/pdf');
      const blob = buildDoctorPdf(
        data,
        {
          title: t('analytics.pdfTitle'),
          generated: `${t('analytics.generated')}: ${toISO(todayDay())}`,
          summary: t('analytics.summary'),
          tableHeader: t('analytics.table'),
          symptoms: t('analytics.symptoms'),
          insights: t('analytics.insights'),
          disclaimer: t('analytics.disclaimer'),
          noData: t('analytics.noData'),
          cycleWord: t('analytics.cycles'),
          dayWord: t('analytics.days'),
        },
        fonts,
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'cycle-doctor.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError(t('err.generic'));
    } finally {
      setBusy(false);
    }
  };

  if (!data)
    return (
      <main className="screen" aria-busy="true" data-testid="analytics-screen">
        <div className="skeleton skeleton--head" aria-hidden="true" />
        <div className="skeleton skeleton--card" aria-hidden="true" />
        <div className="skeleton skeleton--card" aria-hidden="true" />
        <div className="skeleton skeleton--card" aria-hidden="true" />
      </main>
    );

  return (
    <main className="screen" data-testid="analytics-screen">
      <h1>{t('analytics.title')}</h1>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}

      {!data.enough ? (
        <section className="card">
          <p>{t('analytics.noData')}</p>
        </section>
      ) : (
        <>
          <section className="card">
            <h2>{t('analytics.summary')}</h2>
            <p>
              {t('analytics.cycles')}: {data.cyclesTotal}
            </p>
            <p>
              {t('analytics.median')}: {data.medianLength ?? '—'} {t('analytics.days')} (
              {data.minLength ?? '—'}–{data.maxLength ?? '—'})
            </p>
            <p>
              {t('analytics.sigma')}: {data.sigma ?? '—'}
            </p>
            {data.avgPeriodDays !== null && (
              <p>
                {t('analytics.avgPeriod')}: {data.avgPeriodDays} {t('analytics.days')}
              </p>
            )}
            <p className="muted">{t('insight.note')}</p>
          </section>

          <section className="card">
            <h2>{t('analytics.table')}</h2>
            <ul className="pill-list">
              {data.recent.map((c) => (
                <li key={c.index} className="pill-item">
                  <div>
                    <strong>
                      {t('analytics.cycle')} {c.index}
                    </strong>
                    <span className="muted"> · {fullDateRu(c.start)}</span>
                  </div>
                  <span className="muted">
                    {c.length !== null ? `${c.length} ${t('analytics.days')}` : '—'}
                    {c.periodDays !== null ? ` · ${c.periodDays}` : ''}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {data.topSymptoms.length > 0 && (
            <section className="card">
              <h2>{t('analytics.symptoms')}</h2>
              <ul className="pill-list">
                {data.topSymptoms.map((s) => (
                  <li key={s.name} className="pill-item">
                    <span>{s.name}</span>
                    <span className="muted">{s.days}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {data.insights.length > 0 && (
            <section className="card">
              <h2>{t('analytics.insights')}</h2>
              <ul>
                {data.insights.map((ins, i) => (
                  <li key={`${ins.kind}-${i}`}>{insightText(ins)}</li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      <section className="card">
        <h2>{t('analytics.pdfTitle')}</h2>
        <p className="muted">{t('analytics.pdfHint')}</p>
        <button type="button" className="btn-primary" disabled={busy} onClick={() => void downloadPdf()}>
          {t('analytics.pdfButton')}
        </button>
      </section>
    </main>
  );
}
