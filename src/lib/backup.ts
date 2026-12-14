import type { CustomFood, Entry, Goals } from '../types';
import { db } from './db';

export interface Backup {
  app: 'kalorii';
  version: 1;
  exported_at: string;
  entries: Entry[];
  customFoods: CustomFood[];
  goals: Goals | null;
}

/** Все данные в JSON-файл (вместе с удалёнными, чтобы при импорте удаления тоже применились) */
export async function exportBackup(): Promise<void> {
  const [entries, customFoods, goalsRow] = await Promise.all([
    db.entries.toArray(),
    db.customFoods.toArray(),
    db.settings.get('goals'),
  ]);
  const data: Backup = {
    app: 'kalorii',
    version: 1,
    exported_at: new Date().toISOString(),
    entries,
    customFoods,
    goals: (goalsRow?.value as Goals) ?? null,
  };
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const name = `kalorii-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([blob], name, { type: 'application/json' });

  // На iPhone удобнее «Поделиться» → «Сохранить в Файлы»
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
  if (nav.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ files: [file], title: name });
      return;
    } catch {
      /* пользователь закрыл окно — скачиваем обычным способом */
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function isNewer<T extends { updated_at: number }>(incoming: T, existing: T | undefined) {
  return !existing || incoming.updated_at > existing.updated_at;
}

/**
 * Импорт с объединением: по каждой записи побеждает более новая версия.
 * Возвращает, сколько записей обновлено.
 */
export async function importBackup(text: string): Promise<number> {
  const data = JSON.parse(text) as Partial<Backup>;
  if (data.app !== 'kalorii' || !Array.isArray(data.entries)) {
    throw new Error('Это не файл экспорта этого приложения');
  }
  let changed = 0;
  await db.transaction('rw', db.entries, db.customFoods, db.settings, async () => {
    for (const e of data.entries ?? []) {
      if (!e?.id || typeof e.updated_at !== 'number') continue;
      if (isNewer(e, await db.entries.get(e.id))) {
        await db.entries.put({ ...e, dirty: 1 });
        changed++;
      }
    }
    for (const c of data.customFoods ?? []) {
      if (!c?.id || typeof c.updated_at !== 'number') continue;
      if (isNewer(c, await db.customFoods.get(c.id))) {
        await db.customFoods.put({ ...c, dirty: 1 });
        changed++;
      }
    }
    if (data.goals) {
      const cur = (await db.settings.get('goals'))?.value as Goals | undefined;
      if (isNewer(data.goals, cur)) {
        await db.settings.put({ key: 'goals', value: { ...data.goals, dirty: 1 } });
        changed++;
      }
    }
  });
  return changed;
}
