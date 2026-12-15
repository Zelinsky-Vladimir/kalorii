import { useEffect, useRef, useState } from 'react';
import { exportBackup, importBackup } from '../lib/backup';
import { saveGoals } from '../lib/db';
import { useGoals } from '../lib/data';
import { fmtKcal, kcalFromMacros, parseNum } from '../lib/nutrition';
import { syncNow, useSyncStatus } from '../lib/sync';
import { signOut } from '../lib/supabase';
import { syncText } from '../components/SyncLine';
import { desktop } from '../lib/desktop';
import { setTheme, useTheme, type ThemeChoice } from '../lib/theme';
import { PHOTO_CREDITS_URL } from '../lib/foodPhotos';
import { Sheet } from '../components/ui';

const FIELDS = [
  { key: 'kcal', label: 'Калории', unit: 'ккал', color: 'var(--acc)' },
  { key: 'p', label: 'Белки', unit: 'г', color: 'var(--p)' },
  { key: 'f', label: 'Жиры', unit: 'г', color: 'var(--f)' },
  { key: 'c', label: 'Углеводы', unit: 'г', color: 'var(--c)' },
] as const;

type GoalKey = (typeof FIELDS)[number]['key'];

function Account({ onLogin }: { onLogin: () => void }) {
  const s = useSyncStatus();
  const { text, color } = syncText(s);
  return (
    <section className="card set-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <h2 style={{ fontSize: 15, fontWeight: 700 }}>Аккаунт и синхронизация</h2>
      {s.state === 'off' ? (
        <p className="small muted" style={{ lineHeight: '19px' }}>
          Синхронизация не настроена: в приложении нет ключей Supabase. Все данные хранятся только на этом устройстве.
        </p>
      ) : s.user ? (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {s.user.avatar ? (
              <img src={s.user.avatar} alt="" width={40} height={40} style={{ borderRadius: '50%' }} referrerPolicy="no-referrer" />
            ) : (
              <span className="dot" style={{ width: 40, height: 40, background: 'var(--acc-bg)' }} />
            )}
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 600, overflowWrap: 'anywhere' }}>{s.user.email}</div>
              <div className="small" style={{ color, lineHeight: '18px' }}>
                {text}
              </div>
            </div>
          </div>
          {s.state === 'error' && s.error && (
            <p className="tiny muted" style={{ lineHeight: '17px' }}>
              Причина: {s.error}
            </p>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
            <button className="btn" disabled={s.state === 'syncing'} onClick={() => syncNow()}>
              Синхронизировать
            </button>
            <button className="btn btn-outline" onClick={() => signOut()}>
              Выйти
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="small muted" style={{ lineHeight: '19px' }}>
            Сейчас данные хранятся только на этом устройстве. Войдите, чтобы телефон и компьютер видели одно и то же.
          </p>
          <button className="btn btn-primary btn-block" onClick={onLogin}>
            Войти
          </button>
        </>
      )}
    </section>
  );
}

export function Settings({ notify, onLogin }: { notify: (text: string) => void; onLogin: () => void }) {
  const goals = useGoals();
  const [form, setForm] = useState<Record<GoalKey, string>>({ kcal: '', p: '', f: '', c: '' });
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setForm({ kcal: String(goals.kcal), p: String(goals.p), f: String(goals.f), c: String(goals.c) });
  }, [goals.kcal, goals.p, goals.f, goals.c]);

  const vals = { kcal: parseNum(form.kcal), p: parseNum(form.p), f: parseNum(form.f), c: parseNum(form.c) };
  const valid = Object.values(vals).every((n) => Number.isFinite(n) && n >= 0) && vals.kcal > 0;
  const changed = valid && (['kcal', 'p', 'f', 'c'] as const).some((k) => vals[k] !== goals[k]);
  const byMacros = kcalFromMacros(vals.p || 0, vals.f || 0, vals.c || 0);

  return (
    <>
      <h1 className="display screen-title">Настройки</h1>

      <section className="card set-goals" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <h2 style={{ fontSize: 15, fontWeight: 700, marginBottom: 6 }}>Цели на день</h2>
        {FIELDS.map((fld) => (
          <label
            key={fld.key}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 52, borderTop: '1px solid var(--line)', fontSize: 15 }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="dot" style={{ background: fld.color }} />
              {fld.label}
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                className="input"
                inputMode="numeric"
                style={{ width: 90, height: 42, textAlign: 'right', background: 'var(--bg)', fontSize: 16 }}
                value={form[fld.key]}
                onChange={(e) => setForm({ ...form, [fld.key]: e.target.value })}
              />
              <span className="small muted" style={{ width: 32 }}>
                {fld.unit}
              </span>
            </span>
          </label>
        ))}
        <p className="tiny muted" style={{ margin: '6px 0 10px', lineHeight: '17px' }}>
          По заданным БЖУ выходит {fmtKcal(byMacros)} ккал
          {vals.kcal > 0 && Math.abs(byMacros - vals.kcal) / vals.kcal > 0.1 ? ': заметно отличается от цели по калориям.' : '.'}
        </p>
        <button
          className="btn btn-primary btn-block"
          disabled={!changed}
          onClick={async () => {
            await saveGoals(vals);
            notify('Цели сохранены');
          }}
        >
          Сохранить цели
        </button>
      </section>

      <Account onLogin={onLogin} />

      <ThemePicker />

      <section className="card set-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2 style={{ fontSize: 15, fontWeight: 700 }}>Данные</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
          <button className="btn" onClick={() => exportBackup().catch((e) => notify(`Не получилось: ${e.message}`))}>
            Экспорт JSON
          </button>
          <button className="btn" onClick={() => fileRef.current?.click()}>
            Импорт JSON
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            try {
              const n = await importBackup(await file.text());
              notify(n ? `Импортировано: ${n}` : 'Ничего нового в файле');
            } catch (err) {
              notify(`Не получилось: ${(err as Error).message}`);
            }
          }}
        />
        <p className="tiny muted" style={{ lineHeight: '17px' }}>
          В файл попадут дневник, свои продукты и цели. Импорт объединяет данные: из двух версий одной записи остаётся
          более новая.
        </p>
      </section>

      <p className="tiny muted set-foot" style={{ margin: '18px 4px 0', lineHeight: '17px' }}>
        Значения продуктов взяты из таблиц состава продуктов и USDA FoodData Central. Это средние данные: у конкретной
        марки цифры на этикетке могут отличаться.
      </p>
      <PhotoCredits />
      <DesktopVersion />
    </>
  );
}

const THEMES: { id: ThemeChoice; label: string }[] = [
  { id: 'light', label: 'Светлая' },
  { id: 'dark', label: 'Тёмная' },
  { id: 'system', label: 'Как в системе' },
];

function ThemePicker() {
  const theme = useTheme();
  return (
    <section className="card set-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <h2 style={{ fontSize: 15, fontWeight: 700 }}>Оформление</h2>
      <div className="seg" role="group" aria-label="Тема" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
        {THEMES.map((t) => (
          <button key={t.id} aria-pressed={theme === t.id} onClick={() => setTheme(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
    </section>
  );
}

/** Строка об источниках картинок + шторка со списком авторов и лицензий */
function PhotoCredits() {
  const [text, setText] = useState<string | null>(null);
  const open = async () => {
    setText('Загружаем…');
    try {
      const r = await fetch(PHOTO_CREDITS_URL);
      setText(r.ok ? await r.text() : 'Не получилось открыть список.');
    } catch {
      setText('Не получилось открыть список.');
    }
  };
  return (
    <>
      <p className="tiny muted set-foot" style={{ margin: '10px 4px 0', lineHeight: '17px' }}>
        Фото упаковок — Open Food Facts, фото продуктов — Wikimedia Commons и TheMealDB.{' '}
        <button className="credits-link" onClick={open}>
          Авторы и лицензии
        </button>
      </p>
      {text !== null && (
        <Sheet label="Авторы и лицензии фото" onClose={() => setText(null)}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <h2 style={{ fontSize: 17, fontWeight: 700 }}>Авторы и лицензии фото</h2>
            <button className="btn" onClick={() => setText(null)}>
              Закрыть
            </button>
          </div>
          <pre className="credits-text">{text}</pre>
        </Sheet>
      )}
    </>
  );
}

/** Приложение для Windows: номер версии (обновляется само из GitHub Releases) */
function DesktopVersion() {
  const [version, setVersion] = useState('');
  useEffect(() => {
    desktop?.version().then(setVersion);
  }, []);
  if (!version) return null;
  return (
    <p className="tiny muted set-foot" style={{ margin: '10px 4px 0', lineHeight: '17px' }}>
      Kcalm для Windows, версия {version}. Обновляется само.
    </p>
  );
}
