import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import {
  initCrypto,
  initEphemeralSession,
  isEphemeralSession,
  clearEphemeralSession,
  restoreDekFromBackup,
  type BackupFile,
} from '../db/crypto';
import { androidKeystore, memoryKeystore, type Keystore } from '../platform/keystore';
import * as repo from '../db/repo';
import { resetEphemeralProfile } from '../db/profile-store';
import {
  getLockSettings,
  setLockSettings,
  clearPinRecord,
} from '../db/lock-store';
import {
  initialLockState,
  shouldAutoLock,
  LOCK_AFTER_MS,
  type LockState,
} from '../core/lock';
import { Today } from '../ui/screens/Today';
import { LockScreen } from '../ui/screens/LockScreen';
import { t, tStatic, type StaticStringKey } from '../ui/strings';
import { syncNotifications } from '../platform/notify';
import { syncWidget } from '../platform/widget';
import { syncAutobackup, forgetBackupPassphrase } from '../platform/autobackup-sync';

// Экраны вне первого кадра — отдельными чанками: начальный JS меньше,
// первый экран (Today + Lock) не ждёт остальные вкладки.
// LockScreen остаётся в основном чанке: он нужен до разблокировки,
// и задержка его загрузки означала бы пустой экран при старте.
const CalendarScreen = lazy(() =>
  import('../ui/screens/CalendarScreen').then((m) => ({ default: m.CalendarScreen })),
);
const DiaryScreen = lazy(() =>
  import('../ui/screens/DiaryScreen').then((m) => ({ default: m.DiaryScreen })),
);
const AnalyticsScreen = lazy(() =>
  import('../ui/screens/AnalyticsScreen').then((m) => ({ default: m.AnalyticsScreen })),
);
const PillScreen = lazy(() =>
  import('../ui/screens/PillScreen').then((m) => ({ default: m.PillScreen })),
);
const SettingsScreen = lazy(() =>
  import('../ui/screens/SettingsScreen').then((m) => ({ default: m.SettingsScreen })),
);

/** Заглушка на время загрузки чанка/данных: никаких данных не показывает. */
function ScreenSkeleton() {
  return (
    <main className="screen" aria-busy="true">
      <div className="skeleton skeleton--head" aria-hidden="true" />
      <div className="skeleton skeleton--hero" aria-hidden="true" />
      <div className="skeleton skeleton--card" aria-hidden="true" />
      <div className="skeleton skeleton--card" aria-hidden="true" />
    </main>
  );
}

function pickKeystore(): Keystore {
  // На устройстве — Android Keystore; в веб-витрине/тестах — память-заглушка.
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return cap?.isNativePlatform?.() ? androidKeystore : memoryKeystore();
}

type Gate = 'loading' | 'unlock' | 'app' | 'set-pin' | 'wiped';
type Tab = 'today' | 'calendar' | 'diary' | 'analytics' | 'more';

/**
 * Внутренняя метка сессии. В интерфейс, строки и на диск не пишется:
 * экран блокировки и обычный вход выглядят одинаково в обоих случаях.
 */
type SessionKind = 'primary' | 'secondary';

const TABS: Array<{ id: Tab; labelKey: StaticStringKey }> = [
  { id: 'today', labelKey: 'nav.today' },
  { id: 'calendar', labelKey: 'nav.calendar' },
  { id: 'diary', labelKey: 'nav.diary' },
  { id: 'analytics', labelKey: 'nav.analytics' },
  { id: 'more', labelKey: 'nav.more' },
];

export function App() {
  const [gate, setGate] = useState<Gate>('loading');
  const [tab, setTab] = useState<Tab>('today');
  const [moreTab, setMoreTab] = useState<'pill' | 'settings'>('settings');
  const [lockState, setLockState] = useState<LockState>(initialLockState);
  const [pinEnabled, setPinEnabled] = useState(false);
  const [sessionKind, setSessionKind] = useState<SessionKind>('primary');
  const [refreshKey, setRefreshKey] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [keyInvalidated, setKeyInvalidated] = useState(false);
  const [recoverPassphrase, setRecoverPassphrase] = useState('');
  const [recoverBusy, setRecoverBusy] = useState(false);
  const [recoverError, setRecoverError] = useState<string | null>(null);
  const [recoverDone, setRecoverDone] = useState(false);
  const lastActivity = useRef(Date.now());
  const keystoreRef = useRef<Keystore | null>(null);

  const bump = useCallback(() => setRefreshKey((k) => k + 1), []);

  const lockNow = useCallback(() => {
    if (!pinEnabled) return;
    if (isEphemeralSession()) {
      // Запасной контекст забывается целиком: и флаг сессии, и память.
      // Основной DEK при этом не трогается — он просто снова станет нужен
      // после входа по основному PIN (initCrypto перезагрузит его из
      // Keystore-обёртки; в запасной сессии dek был null).
      clearEphemeralSession();
      repo.resetCache();
      resetEphemeralProfile();
      setSessionKind('primary');
    }
    setGate('unlock');
  }, [pinEnabled]);

  useEffect(() => {
    void (async () => {
      try {
        const ks = pickKeystore();
        keystoreRef.current = ks;
        await initCrypto(ks);
        const settings = await getLockSettings();
        setPinEnabled(settings.pinEnabled);
        setGate(settings.pinEnabled ? 'unlock' : 'app');
        lastActivity.current = Date.now();
      } catch (e) {
        const invalidated = e instanceof Error && e.message === 'err.keyInvalidated';
        setKeyInvalidated(invalidated);
        setLoadError(invalidated ? t('err.keyInvalidated') : t('err.generic'));
        setGate('app');
      }
    })();
  }, []);

  // Автоблокировка по простою и при уходе в фон (если PIN включён).
  // Во второй сессии блокировка дополнительно забывает эфемерный DEK:
  // повторный вход снова попросит PIN и создаст новый пустой контекст.
  useEffect(() => {
    if (gate !== 'app' || !pinEnabled) return;
    const touch = () => {
      lastActivity.current = Date.now();
    };
    const onVis = () => {
      if (document.hidden) lockNow();
      else touch();
    };
    const timer = window.setInterval(() => {
      if (shouldAutoLock(lastActivity.current, Date.now())) lockNow();
    }, 1000);
    window.addEventListener('pointerdown', touch, { passive: true });
    window.addEventListener('keydown', touch);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('pointerdown', touch);
      window.removeEventListener('keydown', touch);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [gate, pinEnabled, lockNow]);

  // Напоминания, виджет и автобэкап пересчитываются ТОЛЬКО в основной
  // сессии. Вторая сессия не пишет ни строки виджета, ни уведомления,
  // ни файлы копий: снаружи состояние устройства не меняется.
  // На вебе все три вызова — no-op.
  useEffect(() => {
    if (gate !== 'app') return;
    if (sessionKind !== 'primary') return;
    void syncNotifications();
    void syncWidget();
    void syncAutobackup();
  }, [gate, refreshKey, sessionKind]);

  const disablePin = async () => {
    // Запасная сессия не может отключить PIN или стереть слоты:
    // это постоянная операция, а в ней постоянного доступа нет.
    if (isEphemeralSession()) return;
    await clearPinRecord();
    await setLockSettings({ pinEnabled: false, idleMs: LOCK_AFTER_MS });
    setPinEnabled(false);
    setGate('app');
  };

  const handleWiped = async () => {
    forgetBackupPassphrase();
    // После стирания нужен новый DEK: initCrypto создаст его поверх очищенной meta.
    await clearPinRecord();
    await setLockSettings({ pinEnabled: false, idleMs: LOCK_AFTER_MS });
    setPinEnabled(false);
    setSessionKind('primary');
    clearEphemeralSession();
    resetEphemeralProfile();
    repo.resetCache();
    if (keystoreRef.current) await initCrypto(keystoreRef.current);
    setTab('today');
    setMoreTab('settings');
    setGate('wiped');
    bump();
  };

  const startAgain = () => {
    setGate('app');
    setTab('today');
    bump();
  };

  const recoverFromBackup = async (file: File) => {
    if (!keystoreRef.current || recoverPassphrase.length < 8) return;
    setRecoverBusy(true);
    setRecoverError(null);
    try {
      const parsed = JSON.parse(await file.text()) as BackupFile;
      await restoreDekFromBackup(keystoreRef.current, parsed, recoverPassphrase);
      repo.resetCache();
      setKeyInvalidated(false);
      setLoadError(null);
      setRecoverDone(true);
      setRecoverPassphrase('');
      bump();
    } catch {
      setRecoverError(t('backup.badPassphrase'));
    } finally {
      setRecoverBusy(false);
    }
  };

  if (gate === 'loading') return <main aria-busy="true" className="screen" />;

  if (gate === 'wiped') {
    return (
      <main className="screen lock-screen">
        <h1>{t('delete.doneTitle')}</h1>
        <p>{t('delete.body')}</p>
        <button type="button" className="btn-primary" onClick={startAgain}>
          {t('delete.startAgain')}
        </button>
      </main>
    );
  }

  if (gate === 'unlock' || gate === 'set-pin') {
    return (
      <div className="lock-screen">
        <LockScreen
          mode={gate === 'unlock' ? 'unlock' : 'set'}
          lockState={lockState}
          onLockState={setLockState}
          onUnlocked={() => {
            if (gate === 'set-pin') {
              void (async () => {
                await setLockSettings({ pinEnabled: true, idleMs: LOCK_AFTER_MS });
                setPinEnabled(true);
              })();
            }
            // Вход по основному PIN после запасной сессии: основной DEK
            // в памяти был сброшен при входе в запасную, поэтому
            // перезагружаем его из Keystore-обёртки. Без этого любая
            // запись после возврата упала бы с «initCrypto не вызван».
            if (!isEphemeralSession() && keystoreRef.current) {
              void initCrypto(keystoreRef.current)
                .then(() => {
                  repo.resetCache();
                  bump();
                })
                .catch(() => {
                  setLoadError(t('err.generic'));
                });
            }
            lastActivity.current = Date.now();
            setGate('app');
          }}
          onSecondaryUnlocked={async () => {
            // Запасной PIN: DEK не создаётся и не читается вообще.
            // Репозиторий и профиль в этой сессии — только память;
            // настоящая база не открывается и не изменяется.
            initEphemeralSession();
            repo.resetCache();
            resetEphemeralProfile();
            setSessionKind('secondary');
            lastActivity.current = Date.now();
            setGate('app');
          }}
          onCancel={gate === 'set-pin' ? () => setGate('app') : undefined}
        />
      </div>
    );
  }

  return (
    <div className="app-shell">
      {loadError && (
        <p className="error-text" role="alert" style={{ margin: 12 }}>
          {loadError}
        </p>
      )}
      {keyInvalidated && (
        <section className="card" style={{ margin: 12 }}>
          <h2>{t('err.recoverTitle')}</h2>
          <p className="muted">{t('err.recoverHint')}</p>
          {recoverError && (
            <p className="error-text" role="alert">
              {recoverError}
            </p>
          )}
          <label className="field">
            {t('backup.passphrase')}
            <input
              type="password"
              autoComplete="current-password"
              value={recoverPassphrase}
              onChange={(e) => setRecoverPassphrase(e.target.value)}
            />
          </label>
          <label className="field">
            {t('backup.pickFile')}
            <input
              type="file"
              accept="application/json,.json"
              disabled={recoverBusy || recoverPassphrase.length < 8}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void recoverFromBackup(f);
                e.target.value = '';
              }}
            />
          </label>
        </section>
      )}
      {recoverDone && (
        <p className="notice" role="status" style={{ margin: 12 }}>
          {t('err.recoverDone')}
        </p>
      )}
      <Suspense fallback={<ScreenSkeleton />}>
      {tab === 'today' && (
        <Today
          refreshKey={refreshKey}
          onOpenCalendar={() => setTab('calendar')}
          onOpenDiary={() => setTab('diary')}
        />
      )}
      {tab === 'calendar' && <CalendarScreen refreshKey={refreshKey} onChanged={bump} />}
      {tab === 'diary' && (
        <DiaryScreen
          refreshKey={refreshKey}
          onOpenCalendar={() => setTab('calendar')}
          onChanged={bump}
        />
      )}
      {tab === 'analytics' && <AnalyticsScreen refreshKey={refreshKey} />}
      {tab === 'more' && (
        <>
          <nav className="row-actions" aria-label={t('settings.title')} style={{ padding: '12px 16px 0', maxWidth: 640, margin: '0 auto', width: '100%' }}>
            <button
              type="button"
              className={moreTab === 'pill' ? 'chip chip--active' : 'chip'}
              aria-pressed={moreTab === 'pill'}
              onClick={() => setMoreTab('pill')}
            >
              {t('pill.title')}
            </button>
            <button
              type="button"
              className={moreTab === 'settings' ? 'chip chip--active' : 'chip'}
              aria-pressed={moreTab === 'settings'}
              onClick={() => setMoreTab('settings')}
            >
              {t('settings.title')}
            </button>
          </nav>
          {moreTab === 'pill' ? (
            <PillScreen refreshKey={refreshKey} onChanged={bump} />
          ) : (
            <SettingsScreen
              pinEnabled={pinEnabled}
              secondarySession={sessionKind === 'secondary'}
              onEnablePin={() => setGate('set-pin')}
              onDisablePin={() => void disablePin()}
              onLockNow={lockNow}
              onChanged={bump}
              onWiped={() => void handleWiped()}
            />
          )}
        </>
      )}

      </Suspense>
      <nav className="bottom-nav" aria-label={t('app.name')}>
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-current={tab === item.id ? 'page' : undefined}
            onClick={() => setTab(item.id)}
          >
            {tStatic(item.labelKey)}
          </button>
        ))}
      </nav>
    </div>
  );
}
