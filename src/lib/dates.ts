/** Дата в формате YYYY-MM-DD по местному времени */
export function toKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function fromKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export const todayKey = () => toKey(new Date());

export function addDays(key: string, n: number): string {
  const d = fromKey(key);
  d.setDate(d.getDate() + n);
  return toKey(d);
}

const longFmt = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
const shortFmt = new Intl.DateTimeFormat('ru-RU', { weekday: 'short', day: 'numeric', month: 'long' });

/** «Сегодня», «Вчера», «Завтра» или день недели */
export function dayTitle(key: string): string {
  const t = todayKey();
  if (key === t) return 'Сегодня';
  if (key === addDays(t, -1)) return 'Вчера';
  if (key === addDays(t, 1)) return 'Завтра';
  const s = shortFmt.format(fromKey(key));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export const daySubtitle = (key: string) => longFmt.format(fromKey(key));

export function weekdayShort(key: string): string {
  return new Intl.DateTimeFormat('ru-RU', { weekday: 'short' }).format(fromKey(key));
}
