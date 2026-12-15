/** Мост к десктопному приложению (Electron, electron/preload.cjs). На сайте и в PWA его нет. */
export interface DesktopBridge {
  desktop: true;
  openExternal(url: string): Promise<void>;
  takePendingAuth(): Promise<string[]>;
  onAuthCallback(cb: (url: string) => void): () => void;
  setToday(eaten: number, goal: number): void;
  version(): Promise<string>;
  /** цвет фона окна при следующем запуске, чтобы не мигало */
  setTheme?(theme: 'light' | 'dark'): void;
  /** Обновление скачано в фоне (в старых версиях приложения этих методов нет) */
  onUpdateReady?(cb: (info: { version: string }) => void): () => void;
  /** версия скачанного обновления или null */
  getUpdateState?(): Promise<string | null>;
  /** перезапустить приложение с новой версией */
  installUpdate?(): Promise<void>;
}

export const desktop: DesktopBridge | undefined = (globalThis as { kalorii?: DesktopBridge }).kalorii;

/**
 * Страница сайта, куда Supabase вернёт после входа через Google в обычном браузере.
 * Она сразу передаёт код входа в приложение по ссылке kalorii://auth?code=…
 */
export const DESKTOP_AUTH_PAGE = 'https://kalorii-rouge.vercel.app/desktop-auth.html';
