import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'ru.cycleapp.app',
  appName: 'Cycle',
  webDir: 'dist',
  server: {
    // Приложение работает полностью офлайн: внешние URL запрещены.
    allowNavigation: [],
    cleartext: false,
  },
  // Автобэкап ОС не должен уносить данные в облако (T-06):
  // allowBackup=false выставляется в android/app/src/main/AndroidManifest.xml после cap add android.
};

export default config;
