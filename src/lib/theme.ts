import { useSyncExternalStore } from 'react';
import { desktop } from './desktop';

/** Тема оформления. По умолчанию светлая; выбор хранится на этом устройстве. */
export type ThemeChoice = 'light' | 'dark' | 'system';

const KEY = 'kalorii:theme';
const BG = { light: '#F1F3F6', dark: '#0E1014' } as const;
const listeners = new Set<() => void>();
const systemDark = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;

export function getTheme(): ThemeChoice {
  const v = localStorage.getItem(KEY);
  return v === 'dark' || v === 'system' ? v : 'light';
}

function resolved(choice: ThemeChoice): 'light' | 'dark' {
  return choice === 'system' ? (systemDark?.matches ? 'dark' : 'light') : choice;
}

/** Применяет тему к странице (тот же код есть в index.html, чтобы не мигало при запуске) */
export function applyTheme(choice: ThemeChoice = getTheme()): void {
  const t = resolved(choice);
  const root = document.documentElement;
  if (t === 'dark') root.dataset.theme = 'dark';
  else delete root.dataset.theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BG[t]);
  desktop?.setTheme?.(t);
}

export function setTheme(choice: ThemeChoice): void {
  localStorage.setItem(KEY, choice);
  applyTheme(choice);
  listeners.forEach((l) => l());
}

systemDark?.addEventListener('change', () => {
  if (getTheme() === 'system') applyTheme('system');
});

export function useTheme(): ThemeChoice {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getTheme,
  );
}
