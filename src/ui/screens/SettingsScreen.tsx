import { useEffect, useState } from 'react';
import type { Mode } from '../../core/cycle/predict';
import { exportBackup, importBackup, type BackupFile } from '../../db/crypto';
import * as repo from '../../db/repo';
import { getProfile, setProfile, type Goal, type Profile } from '../../db/profile-store';
import { parseImport } from '../../core/importer';
import {
  cancelAllNotifications,
  exactAlarmAllowed,
  openExactAlarmSettings,
  permissionStatus,
  requestPermission,
  syncNotifications,
  type NotifyPermission,
} from '../../platform/notify';
import { t, tStatic, STRINGS_VERSION, type StaticStringKey } from '../strings';
import { HELP_SECTIONS } from '../help';
import { buildCalendarIcs } from '../../core/ics';
import { predict } from '../../core/cycle/predict';
import { today as todayDay, addDays, type EpochDay } from '../../core/time';
import { clearWidget, syncWidget } from '../../platform/widget';
import {
  backupStatus,
  pickBackupFolder,
  clearBackupFolder,
  writeAutobackup,
  type BackupStatus,
} from '../../platform/backup';
import { setIconMode, type IconMode } from '../../platform/stealth';
import { rememberBackupPassphrase } from '../../platform/autobackup-sync';
import { pinSlotStore } from '../../db/lock-store';
import { replaceSecondarySlot, verifyPin } from '../../core/session';
import { isValidPinFormat, newPinSalt } from '../../core/lock';
import { isEphemeralSession } from '../../db/crypto';

const GOAL_KEYS: Record<Goal, StaticStringKey> = {
  cycle: 'goal.cycle',
  planning: 'goal.planning',
  pregnancy: 'goal.pregnancy',
};

const MODE_KEYS: Record<Mode, StaticStringKey> = {
  natural: 'settings.modeNatural',
  coc: 'settings.modeCoc',
  postpartum: 'settings.modePostpartum',
  perimenopause: 'settings.modePerimenopause',
};

interface Props {
  pinEnabled: boolean;
  /** Внутренняя сессия: запасной PIN-код задаётся только в основной. */
  secondarySession?: boolean;
  onEnablePin: () => void;
  onDisablePin: () => void;
  onLockNow: () => void;
  onChanged: () => void;
  onWiped: () => void;
}

export function SettingsScreen({
  pinEnabled,
  secondarySession = false,
  onEnablePin,
  onDisablePin,
  onLockNow,
  onChanged,
  onWiped,
}: Props) {
  // Запасная сессия не меняет ничего постоянного: ни профиль на диске,
  // ни виджет/уведомления/SharedPreferences, ни слоты PIN, ни саму базу.
  const inSecondary = secondarySession || isEphemeralSession();
  const [profile, setProfileState] = useState<Profile | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [passphrase, setPassphrase] = useState('');
  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [secondPin, setSecondPin] = useState('');
  const [secondConfirm, setSecondConfirm] = useState('');
  const [perm, setPerm] = useState<NotifyPermission>('unsupported');
  const [exactOk, setExactOk] = useState(true);
  const [backupSt, setBackupSt] = useState<BackupStatus>({
    configured: false,
    accessible: false,
    supported: false,
  });

  useEffect(() => {
    let alive = true;
    void getProfile().then((p) => {
      if (alive) setProfileState(p);
    });
    void permissionStatus().then((s) => {
      if (alive) setPerm(s);
    });
    void exactAlarmAllowed().then((ok) => {
      if (alive) setExactOk(ok);
    });
    void backupStatus().then((s) => {
      if (alive) setBackupSt(s);
    });
    return () => {
      alive = false;
    };
  }, []);

  const saveProfile = async (next: Profile) => {
    if (inSecondary) {
      await setProfile(next);
      setProfileState(next);
      return;
    }
    await setProfile(next);
    setProfileState(next);
    // Смена цели/режима/упаковки влияет на план уведомлений и виджет:
    // например, цель «Беременность» должна сразу убрать цикл-напоминание
    // и увести виджет в нейтральный текст, а не ждать следующего входа.
    await syncNotifications();
    await syncWidget();
    setNotice(t('settings.saved'));
    onChanged();
  };

  const createBackup = async () => {
    if (inSecondary) return;
    if (passphrase.length < 8) {
      setError(t('backup.badPassphrase'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const file = await exportBackup(passphrase);
      const blob = new Blob([JSON.stringify(file)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'cycle-backup.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNotice(t('backup.savedFile'));
      setPassphrase('');
    } catch {
      setError(t('err.generic'));
    } finally {
      setBusy(false);
    }
  };

  const restoreBackup = async (file: File) => {
    if (inSecondary) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const text = await file.text();
      let parsed: BackupFile;
      try {
        parsed = JSON.parse(text) as BackupFile;
      } catch {
        setError(t('backup.badFile'));
        return;
      }
      let payloads;
      try {
        payloads = await importBackup(parsed, restorePassphrase);
      } catch {
        setError(t('backup.badPassphrase'));
        return;
      }
      const { added } = await repo.importPayloads(payloads);
      setNotice(t('backup.merged', { n: added }));
      setRestorePassphrase('');
      onChanged();
    } catch {
      setError(t('err.generic'));
    } finally {
      setBusy(false);
    }
  };

  const exportIcs = async () => {
    if (inSecondary) return;
    setBusy(true);
    setError(null);
    try {
      const [ps, prof] = await Promise.all([repo.periods(), getProfile()]);
      const starts = ps.map((x) => x.start);
      const forecast = predict({
        starts,
        today: todayDay(),
        mode: prof.mode,
        luteal: prof.luteal,
        fallbackLength: prof.fallbackLength,
      });
      const windows =
        forecast.from && forecast.to ? [{ from: forecast.from, to: forecast.to }] : [];
      const periodDays: EpochDay[] = [];
      for (const per of ps) {
        const end = per.end ?? per.start;
        for (let d = per.start; d <= end; d = addDays(d, 1)) periodDays.push(d);
      }
      const text = buildCalendarIcs({
        windows,
        periodDays,
        neutralTitle: tStatic('ics.neutralTitle'),
        periodTitle: tStatic('ics.periodTitle'),
        stamp: new Date(),
      });
      const blob = new Blob([text], { type: 'text/calendar' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'cycle-calendar.ics';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNotice(t('ics.done'));
    } catch {
      setError(t('err.generic'));
    } finally {
      setBusy(false);
    }
  };

  const wipe = async () => {
    // Паника-стирание в запасной сессии запрещено на уровне crypto:
    // настоящие данные она уничтожить не может и не должна.
    if (inSecondary) return;
    await cancelAllNotifications();
    await clearWidget();
    await repo.destroy();
    onWiped();
  };

  const importHistory = async (file: File) => {
    if (inSecondary) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const text = await file.text();
      const result = parseImport(text);
      if (result.detected === 'unknown' || result.payloads.length === 0) {
        setError(t('import.fail'));
        return;
      }
      const { added, skipped } = await repo.importPayloads(result.payloads);
      const totalSkipped = skipped + result.skipped;
      void added;
      setNotice(t('import.result', { n: result.cycles, m: totalSkipped }));
      if (result.skippedReasons.length) {
        setNotice((prev) =>
          prev
            ? `${prev} ${t('import.reason', { list: result.skippedReasons.join('; ') })}`
            : prev,
        );
      }
      onChanged();
    } catch {
      setError(t('import.fail'));
    } finally {
      setBusy(false);
    }
  };

  const exportOwnHistory = async () => {
    if (inSecondary) return;
    setBusy(true);
    setError(null);
    try {
      const text = await repo.exportOwn();
      const blob = new Blob([text], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'cycle-history.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNotice(t('import.exportOwnDone'));
    } catch {
      setError(t('err.generic'));
    } finally {
      setBusy(false);
    }
  };

  const saveNotify = async (notify: Profile['notify']) => {
    if (!profile) return;
    if (inSecondary) {
      await setProfile({ ...profile, notify });
      setProfileState({ ...profile, notify });
      return;
    }
    const next: Profile = { ...profile, notify };
    await setProfile(next);
    setProfileState(next);
    if (!notify.cycleEnabled && !notify.pillEnabled) {
      await cancelAllNotifications();
      setNotice(t('notify.disabled'));
    } else {
      const { exactWarning } = await syncNotifications();
      setNotice(exactWarning ? t('notify.exactOff') : t('notify.enabled'));
    }
    onChanged();
  };

  const saveWidget = async (widget: Profile['widget']) => {
    if (!profile) return;
    if (inSecondary) {
      await setProfile({ ...profile, widget });
      setProfileState({ ...profile, widget });
      return;
    }
    const next: Profile = { ...profile, widget };
    await setProfile(next);
    setProfileState(next);
    await syncWidget();
    setNotice(widget.enabled ? t('widget.enabled') : t('widget.disabled'));
    onChanged();
  };

  const saveAutobackup = async (autobackup: Profile['autobackup']) => {
    if (!profile) return;
    if (inSecondary) {
      await setProfile({ ...profile, autobackup });
      setProfileState({ ...profile, autobackup });
      return;
    }
    const next: Profile = { ...profile, autobackup };
    await setProfile(next);
    setProfileState(next);
    onChanged();
  };

  const pickFolder = async () => {
    if (!profile) return;
    if (inSecondary) return;
    setBusy(true);
    setError(null);
    try {
      const picked = await pickBackupFolder();
      const st = await backupStatus();
      setBackupSt(st);
      if (picked) {
        await saveAutobackup({ enabled: profile.autobackup.enabled, folderChosen: true });
        setNotice(t('backup.autoTitle'));
      }
    } catch {
      setError(t('backup.autoLost'));
    } finally {
      setBusy(false);
    }
  };

  const clearFolder = async () => {
    if (!profile) return;
    if (inSecondary) return;
    setBusy(true);
    try {
      await clearBackupFolder();
      setBackupSt({ configured: false, accessible: false, supported: backupSt.supported });
      await saveAutobackup({ enabled: false, folderChosen: false });
    } catch {
      setError(t('err.generic'));
    } finally {
      setBusy(false);
    }
  };

  const writeNow = async () => {
    if (inSecondary) return;
    setBusy(true);
    setError(null);
    try {
      if (passphrase.length < 8) {
        setError(t('backup.autoNeedPass'));
        return;
      }
      const st = await backupStatus();
      setBackupSt(st);
      if (!st.configured) {
        setError(t('backup.autoNoFolder'));
        return;
      }
      if (!st.accessible) {
        setError(t('backup.autoLost'));
        return;
      }
      await writeAutobackup(passphrase);
      rememberBackupPassphrase(passphrase);
      setNotice(t('backup.autoDone'));
    } catch {
      setError(t('backup.autoLost'));
    } finally {
      setBusy(false);
    }
  };

  const saveIconMode = async (iconMode: IconMode) => {
    if (!profile) return;
    if (inSecondary) {
      await setProfile({ ...profile, iconMode });
      setProfileState({ ...profile, iconMode });
      return;
    }
    const next: Profile = { ...profile, iconMode };
    await setProfile(next);
    setProfileState(next);
    try {
      await setIconMode(iconMode);
      setNotice(t('stealth.done'));
    } catch {
      setError(t('err.generic'));
    }
    onChanged();
  };

  // Запасной PIN-код: только основная сессия. Во второй сессии форма
  // не показывается вовсе — она не должна ничего менять в слотах.
  const saveSecondPin = async () => {
    if (inSecondary) return;
    setBusy(true);
    setError(null);
    try {
      if (!isValidPinFormat(secondPin)) {
        setError(t('lock.badFormat'));
        return;
      }
      if (secondPin !== secondConfirm) {
        setError(t('lock.mismatch'));
        setSecondConfirm('');
        return;
      }
      const current = await pinSlotStore.load();
      if (!current) {
        setError(t('lock.noPin'));
        return;
      }
      // Основной слот сохраняем как есть, запасной заменяем новым.
      // Запасной PIN не должен совпадать с основным: такой код открыл
      // бы запасную сессию вместо основной.
      const slots = await replaceSecondarySlot(current, secondPin, () => newPinSalt());
      const check = await verifyPin(secondPin, slots);
      if (check.kind !== 'secondary') {
        setError(t('lock.mismatch'));
        return;
      }
      await pinSlotStore.save(slots);
      setSecondPin('');
      setSecondConfirm('');
      setNotice(t('lock.secondSaved'));
    } catch {
      setError(t('err.generic'));
    } finally {
      setBusy(false);
    }
  };

  const removeSecondPin = async () => {
    if (inSecondary) return;
    setBusy(true);
    setError(null);
    try {
      const current = await pinSlotStore.load();
      if (!current) return;
      // Второй слот остаётся на месте, но получает случайный PIN,
      // который никто не знает: форма записи не меняется.
      const slots = await replaceSecondarySlot(current, undefined, () => newPinSalt());
      await pinSlotStore.save(slots);
      setNotice(t('lock.secondRemoved'));
    } catch {
      setError(t('err.generic'));
    } finally {
      setBusy(false);
    }
  };

  const askPermission = async () => {
    if (inSecondary) return;
    const status = await requestPermission();
    setPerm(status);
    if (status === 'granted' && profile) {
      await saveNotify(profile.notify);
    } else if (status === 'denied') {
      setError(t('notify.denied'));
    }
  };

  const toggleNotify = async (patch: Partial<Profile['notify']>) => {
    if (!profile) return;
    if (inSecondary) {
      await saveNotify({ ...profile.notify, ...patch });
      return;
    }
    const next = { ...profile.notify, ...patch };
    const wantsAny = next.cycleEnabled || next.pillEnabled;
    if (wantsAny && perm !== 'granted' && perm !== 'unsupported') {
      // Сначала разрешение — без него система просто не покажет уведомление.
      const status = await requestPermission();
      setPerm(status);
      if (status !== 'granted') {
        setError(t('notify.needPermission'));
        return;
      }
    }
    await saveNotify(next);
  };

  if (!profile) return <main className="screen" aria-busy="true" />;

  return (
    <main className="screen" data-testid="settings-screen">
      <h1>{t('settings.title')}</h1>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}

      <section className="card">
        <h2>{t('goal.label')}</h2>
        <label className="field">
          {t('goal.label')}
          <select
            value={profile.goal}
            onChange={(e) => void saveProfile({ ...profile, goal: e.target.value as Goal })}
          >
            {(Object.keys(GOAL_KEYS) as Goal[]).map((goal) => (
              <option key={goal} value={goal}>
                {tStatic(GOAL_KEYS[goal])}
              </option>
            ))}
          </select>
        </label>
        {profile.goal === 'planning' && <p className="muted">{t('goal.planningHint')}</p>}
        {profile.goal === 'pregnancy' && <p className="muted">{t('goal.pregnancyHint')}</p>}
      </section>

      <section className="card">
        <h2>{t('settings.modeLabel')}</h2>
        <label className="field">
          {t('settings.modeLabel')}
          <select
            value={profile.mode}
            onChange={(e) => void saveProfile({ ...profile, mode: e.target.value as Mode })}
          >
            {(Object.keys(MODE_KEYS) as Mode[]).map((mode) => (
              <option key={mode} value={mode}>
                {tStatic(MODE_KEYS[mode])}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          {t('settings.lutealLabel')}
          <input
            type="number"
            min={10}
            max={16}
            value={profile.luteal}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isFinite(v)) setProfileState({ ...profile, luteal: v });
            }}
            onBlur={() => void saveProfile(profile)}
          />
        </label>
        <label className="field">
          {t('settings.fallbackLabel')}
          <input
            type="number"
            min={15}
            max={90}
            value={profile.fallbackLength}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isFinite(v)) setProfileState({ ...profile, fallbackLength: v });
            }}
            onBlur={() => void saveProfile(profile)}
          />
        </label>
      </section>

      <section className="card">
        <h2>{t('notify.title')}</h2>
        <label className="field">
          <span>{t('notify.cycleToggle')}</span>
          <input
            type="checkbox"
            checked={profile.notify.cycleEnabled}
            onChange={(e) => void toggleNotify({ cycleEnabled: e.target.checked })}
          />
        </label>
        <label className="field">
          <span>{t('notify.pillToggle')}</span>
          <input
            type="checkbox"
            checked={profile.notify.pillEnabled}
            onChange={(e) => void toggleNotify({ pillEnabled: e.target.checked })}
          />
        </label>
        <label className="field">
          <span>{t('notify.neutralToggle')}</span>
          <input
            type="checkbox"
            checked={profile.notify.neutral}
            onChange={(e) => void toggleNotify({ neutral: e.target.checked })}
          />
        </label>
        <p className="muted">{t('notify.neutralHint')}</p>
        {profile.notify.cycleEnabled && (
          <>
            <label className="field">
              {t('notify.cycleTime')}
              <input
                type="time"
                value={profile.notify.cycleTime}
                onChange={(e) =>
                  setProfileState({ ...profile, notify: { ...profile.notify, cycleTime: e.target.value } })
                }
                onBlur={() => void saveNotify(profile.notify)}
              />
            </label>
            <label className="field">
              {t('notify.leadDays')}
              <select
                value={profile.notify.cycleLeadDays}
                onChange={(e) => void saveNotify({ ...profile.notify, cycleLeadDays: Number(e.target.value) })}
              >
                <option value={1}>1</option>
                <option value={2}>2</option>
                <option value={3}>3</option>
              </select>
            </label>
          </>
        )}
        {profile.notify.pillEnabled && (
          <label className="field">
            {t('notify.pillTime')}
            <input
              type="time"
              value={profile.notify.pillTime}
              onChange={(e) =>
                setProfileState({ ...profile, notify: { ...profile.notify, pillTime: e.target.value } })
              }
              onBlur={() => void saveNotify(profile.notify)}
            />
          </label>
        )}
        {perm === 'denied' && (
          <>
            <p className="error-text">{t('notify.denied')}</p>
            <button type="button" className="btn-secondary" onClick={() => void askPermission()}>
              {t('notify.requestPermission')}
            </button>
          </>
        )}
        {perm === 'prompt' && (profile.notify.cycleEnabled || profile.notify.pillEnabled) && (
          <button type="button" className="btn-secondary" onClick={() => void askPermission()}>
            {t('notify.requestPermission')}
          </button>
        )}
        {!exactOk && (profile.notify.cycleEnabled || profile.notify.pillEnabled) && (
          <>
            <p className="muted">{t('notify.exactOff')}</p>
            <button type="button" className="btn-secondary" onClick={() => void openExactAlarmSettings()}>
              {t('notify.exactOff')}
            </button>
          </>
        )}
      </section>

      <section className="card">
        <h2>{t('widget.title')}</h2>
        <label className="field">
          <span>{t('widget.toggle')}</span>
          <input
            type="checkbox"
            checked={profile.widget.enabled}
            onChange={(e) => void saveWidget({ ...profile.widget, enabled: e.target.checked })}
          />
        </label>
        <label className="field">
          <span>{t('widget.neutralToggle')}</span>
          <input
            type="checkbox"
            checked={profile.widget.neutral}
            onChange={(e) => void saveWidget({ ...profile.widget, neutral: e.target.checked })}
          />
        </label>
        <p className="muted">{t('widget.neutralHint')}</p>
        <p className="muted">{t('widget.hint')}</p>
      </section>

      <section className="card" aria-label={t('privacy.title')}>
        <h2>{t('privacy.title')}</h2>
        <p className="muted">{t('lock.hint')}</p>
        {pinEnabled ? (
          <>
            <button type="button" className="btn-secondary" onClick={onDisablePin}>
              {t('lock.disable')}
            </button>{' '}
            <button type="button" className="btn-secondary" onClick={onLockNow}>
              {t('privacy.lock')}
            </button>
            {!inSecondary && (
              <div style={{ marginTop: 12 }}>
                <h3>{t('lock.secondTitle')}</h3>
                <p className="muted">{t('lock.secondHint')}</p>
                <label className="field">
                  {t('privacy.pin')}
                  <input
                    type="password"
                    inputMode="numeric"
                    autoComplete="off"
                    value={secondPin}
                    disabled={busy}
                    onChange={(e) => setSecondPin(e.target.value.replace(/\D/g, '').slice(0, 12))}
                  />
                </label>
                <label className="field">
                  {t('lock.repeat')}
                  <input
                    type="password"
                    inputMode="numeric"
                    autoComplete="off"
                    value={secondConfirm}
                    disabled={busy}
                    onChange={(e) => setSecondConfirm(e.target.value.replace(/\D/g, '').slice(0, 12))}
                  />
                </label>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={busy || secondPin.length < 4}
                  onClick={() => void saveSecondPin()}
                >
                  {t('lock.secondSet')}
                </button>{' '}
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={busy}
                  onClick={() => void removeSecondPin()}
                >
                  {t('lock.secondRemove')}
                </button>
              </div>
            )}
          </>
        ) : (
          <button type="button" className="btn-primary" onClick={onEnablePin}>
            {t('lock.enable')}
          </button>
        )}
      </section>

      <section className="card">
        <h2>{t('import.title')}</h2>
        <p className="muted">{t('import.hint')}</p>
        <label className="field">
          {t('import.pick')}
          <input
            type="file"
            accept=".json,.csv,application/json,text/csv"
            disabled={busy || inSecondary}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importHistory(f);
              e.target.value = '';
            }}
          />
        </label>
        <button
          type="button"
          className="btn-secondary"
          disabled={busy || inSecondary}
          onClick={() => void exportOwnHistory()}
        >
          {t('import.exportOwn')}
        </button>
      </section>

      <section className="card">
        <h2>{t('backup.title')}</h2>
        <p className="muted">{t('backup.passphraseHint')}</p>
        <p className="muted">{t('backup.cloudWarn')}</p>
        <label className="field">
          {t('backup.passphrase')}
          <input
            type="password"
            autoComplete="new-password"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
          />
        </label>
        <button
          type="button"
          className="btn-primary"
          disabled={busy || passphrase.length < 8 || inSecondary}
          onClick={() => void createBackup()}
        >
          {t('backup.create')}
        </button>

        <h3>{t('backup.restore')}</h3>
        <label className="field">
          {t('backup.passphrase')}
          <input
            type="password"
            autoComplete="current-password"
            value={restorePassphrase}
            onChange={(e) => setRestorePassphrase(e.target.value)}
          />
        </label>
        <label className="field">
          {t('backup.pickFile')}
          <input
            type="file"
            accept="application/json,.json"
            disabled={busy || restorePassphrase.length < 8 || inSecondary}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void restoreBackup(f);
              e.target.value = '';
            }}
          />
        </label>

        <h3>{t('backup.autoTitle')}</h3>
        <p className="muted">{t('backup.autoHint')}</p>
        {!backupSt.supported ? (
          <p className="muted">{t('backup.autoUnsupported')}</p>
        ) : (
          <>
            <label className="field">
              <span>{t('backup.autoToggle')}</span>
              <input
                type="checkbox"
                checked={profile.autobackup.enabled}
                disabled={!backupSt.configured || inSecondary}
                onChange={(e) =>
                  void saveAutobackup({
                    enabled: e.target.checked,
                    folderChosen: profile.autobackup.folderChosen,
                  })
                }
              />
            </label>
            <div className="row-actions">
              <button type="button" className="btn-secondary" disabled={busy || inSecondary} onClick={() => void pickFolder()}>
                {t('backup.autoPick')}
              </button>
              <button type="button" className="btn-secondary" disabled={busy || inSecondary} onClick={() => void writeNow()}>
                {t('backup.create')}
              </button>
              {backupSt.configured && (
                <button type="button" className="btn-secondary" disabled={busy || inSecondary} onClick={() => void clearFolder()}>
                  {t('backup.autoClear')}
                </button>
              )}
            </div>
            {!backupSt.accessible && backupSt.configured && (
              <p className="error-text">{t('backup.autoLost')}</p>
            )}
          </>
        )}
      </section>

      <section className="card">
        <h2>{t('stealth.title')}</h2>
        <p className="muted">{t('stealth.hint')}</p>
        <label className="field">
          {t('stealth.title')}
          <select
            value={profile.iconMode}
            disabled={inSecondary}
            onChange={(e) => void saveIconMode(e.target.value as IconMode)}
          >
            <option value="default">{t('stealth.default')}</option>
            <option value="calc">{t('stealth.calc')}</option>
            <option value="notes">{t('stealth.notes')}</option>
          </select>
        </label>
      </section>

      <section className="card">
        <h2>{t('ics.title')}</h2>
        <p className="muted">{t('ics.done')}</p>
        <button
          type="button"
          className="btn-secondary"
          disabled={busy || inSecondary}
          onClick={() => void exportIcs()}
        >
          {t('ics.button')}
        </button>
      </section>

      <section className="card">
        <h2>{t('help.title')}</h2>
        {HELP_SECTIONS.map((sec) => (
          <div key={sec.titleKey}>
            <h3>{tStatic(sec.titleKey)}</h3>
            {sec.bodyKeys.map((k) => (
              <p key={k} className="muted">
                {tStatic(k)}
              </p>
            ))}
          </div>
        ))}
      </section>

      <section className="card card--danger">
        <h2>{t('settings.dangerTitle')}</h2>
        <p>{t('delete.body')}</p>
        {!confirmWipe ? (
          <button type="button" className="btn-danger" disabled={inSecondary} onClick={() => setConfirmWipe(true)}>
            {t('privacy.panic')}
          </button>
        ) : (
          <>
            <p>{t('privacy.panicConfirm1')}</p>
            <p>{t('privacy.panicConfirm2')}</p>
            <div className="row-actions">
              <button type="button" className="btn-danger" disabled={inSecondary} onClick={() => void wipe()}>
                {t('privacy.panic')}
              </button>
              <button type="button" className="btn-secondary" onClick={() => setConfirmWipe(false)}>
                {t('common.cancel')}
              </button>
            </div>
          </>
        )}
      </section>

      <section className="card">
        <h2>{t('about.title')}</h2>
        <p>{t('about.notMedical')}</p>
        <p className="muted">{t('settings.versionLine', { v: '0.1.0' })}</p>
        <p className="muted">{t('settings.stringsVersionLine', { v: STRINGS_VERSION })}</p>
      </section>
    </main>
  );
}
