import { useCallback, useEffect, useRef, useState } from 'react';
import { initCrypto } from '../db/crypto';
import { androidKeystore, memoryKeystore, type Keystore } from '../platform/keystore';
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
import { t } from '../ui/strings';

function pickKeystore(): Keystore {
  // На устройстве — Android Keystore; в веб-витрине/тестах — память-заглушка.
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return cap?.isNativePlatform?.() ? androidKeystore : memoryKeystore();
}

type Gate = 'loading' | 'unlock' | 'app' | 'set-pin';

export function App() {
  const [gate, setGate] = useState<Gate>('loading');
  const [lockState, setLockState] = useState<LockState>(initialLockState);
  const [pinEnabled, setPinEnabled] = useState(false);
  const lastActivity = useRef(Date.now());

  const lockNow = useCallback(() => {
    if (pinEnabled) setGate('unlock');
  }, [pinEnabled]);

  useEffect(() => {
    void (async () => {
      await initCrypto(pickKeystore());
      const settings = await getLockSettings();
      setPinEnabled(settings.pinEnabled);
      setGate(settings.pinEnabled ? 'unlock' : 'app');
      lastActivity.current = Date.now();
    })();
  }, []);

  // Автоблокировка по простою и при уходе в фон (если PIN включён).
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

  const enablePin = async () => {
    setGate('set-pin');
  };

  const disablePin = async () => {
    await clearPinRecord();
    await setLockSettings({ pinEnabled: false, idleMs: LOCK_AFTER_MS });
    setPinEnabled(false);
    setGate('app');
  };

  if (gate === 'loading') return <main aria-busy="true" />;

  if (gate === 'unlock' || gate === 'set-pin') {
    return (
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
          lastActivity.current = Date.now();
          setGate('app');
        }}
        onCancel={gate === 'set-pin' ? () => setGate('app') : undefined}
      />
    );
  }

  return (
    <>
      <Today />
      <section aria-label={t('privacy.title')}>
        {pinEnabled ? (
          <button onClick={() => void disablePin()}>{t('lock.disable')}</button>
        ) : (
          <button onClick={() => void enablePin()}>{t('lock.enable')}</button>
        )}
        {pinEnabled && <button onClick={lockNow}>{t('privacy.lock')}</button>}
      </section>
    </>
  );
}
