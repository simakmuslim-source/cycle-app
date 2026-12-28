import { useState } from 'react';
import {
  isValidPinFormat,
  newPinSalt,
  registerFailure,
  registerSuccess,
  type LockState,
} from '../../core/lock';
import { createPinSlots, replacePrimarySlot, verifyPin } from '../../core/session';
import { pinSlotStore } from '../../db/lock-store';
import { t } from '../strings';

interface Props {
  mode: 'unlock' | 'set' | 'change';
  lockState: LockState;
  onLockState: (s: LockState) => void;
  onUnlocked: () => void;
  /** Внутренний вход второй сессии; UI различий не показывает. */
  onSecondaryUnlocked?: () => void | Promise<void>;
  onCancel?: () => void;
}

export function LockScreen({ mode, lockState, onLockState, onUnlocked, onSecondaryUnlocked, onCancel }: Props) {
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const now = Date.now();
  const waitMs = Math.max(0, lockState.lockedUntil - now);

  const fail = () => {
    onLockState(registerFailure(lockState, Date.now()));
    setPin('');
    setError(t('lock.wrong'));
  };

  const submit = async () => {
    if (busy || waitMs > 0) return;
    setBusy(true);
    setError(null);
    try {
      if (mode === 'unlock') {
        const slots = await pinSlotStore.load();
        if (!slots) {
          setError(t('lock.noPin'));
          return;
        }
        // Оба слота проверяются всегда, одним путём и с одной ошибкой:
        // неверный PIN и «чужой» PIN неотличимы снаружи.
        const res = await verifyPin(pin, slots);
        if (!res.granted) {
          fail();
          return;
        }
        onLockState(registerSuccess());
        if (res.kind === 'secondary' && onSecondaryUnlocked) {
          await onSecondaryUnlocked();
        } else {
          onUnlocked();
        }
        return;
      }
      // set / change: PIN задаётся дважды
      if (!isValidPinFormat(pin)) {
        setError(t('lock.badFormat'));
        return;
      }
      if (pin !== confirm) {
        setError(t('lock.mismatch'));
        setConfirm('');
        return;
      }
      // Два слота всегда. При первой установке второй получает случайный
      // PIN ротации (не сохраняется и не показывается); при смене
      // основного PIN существующий запасной слот не трогаем.
      const existing = await pinSlotStore.load();
      const slots = existing
        ? await replacePrimarySlot(existing, pin, () => newPinSalt())
        : await createPinSlots(pin, undefined, () => newPinSalt());
      await pinSlotStore.save(slots);
      onLockState(registerSuccess());
      onUnlocked();
    } finally {
      setBusy(false);
    }
  };

  const title =
    mode === 'unlock' ? t('lock.title') : mode === 'set' ? t('lock.setTitle') : t('lock.changeTitle');

  return (
    <main data-testid="lock-screen">
      <h1>{title}</h1>
      {mode !== 'unlock' && <p>{t('lock.hint')}</p>}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label>
          {t('privacy.pin')}
          <input
            data-testid="pin-input"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            value={pin}
            disabled={busy || waitMs > 0}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 12))}
          />
        </label>
        {mode !== 'unlock' && (
          <label>
            {t('lock.repeat')}
            <input
              data-testid="pin-confirm-input"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              value={confirm}
              disabled={busy || waitMs > 0}
              onChange={(e) => setConfirm(e.target.value.replace(/\D/g, '').slice(0, 12))}
            />
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        {waitMs > 0 && <p>{t('lock.wait', { seconds: Math.ceil(waitMs / 1000) })}</p>}
        <button type="submit" disabled={busy || waitMs > 0 || pin.length < 4}>
          {mode === 'unlock' ? t('lock.unlock') : t('common.save')}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel}>
            {t('common.cancel')}
          </button>
        )}
      </form>
    </main>
  );
}
