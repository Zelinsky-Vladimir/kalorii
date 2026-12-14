import { useCallback, useEffect, useRef, useState } from 'react';
import type { Entry, Food, Quantity } from './types';
import {
  addEntry,
  customToFood,
  restoreEntry,
  softDeleteEntry,
  updateEntryQuantity,
  useEntries,
  useFoodIndex,
  useGoals,
  useRecent,
} from './lib/data';
import { db } from './lib/db';
import { addDays, todayKey } from './lib/dates';
import { amountLabel, defaultQuantity, sumEntries } from './lib/nutrition';
import { desktop as bridge } from './lib/desktop';
import { AddSheet, EditSheet } from './components/Sheets';
import { SearchPanel } from './components/SearchPanel';
import { Icon, Logo, Toast, useMediaQuery, type IconName, type ToastData } from './components/ui';
import { DayHeader, DaySummary, EntryList } from './screens/Diary';
import { Stats } from './screens/Stats';
import { Products } from './screens/Products';
import { Settings } from './screens/Settings';
import { Login } from './screens/Login';
import { SyncLine } from './components/SyncLine';
import { useSyncStatus } from './lib/sync';

type Tab = 'diary' | 'stats' | 'products' | 'settings' | 'login';
const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'diary', label: 'Дневник', icon: 'diary' },
  { id: 'stats', label: 'График', icon: 'chart' },
  { id: 'products', label: 'Продукты', icon: 'box' },
  { id: 'settings', label: 'Настройки', icon: 'settings' },
];

export default function App() {
  const desktop = useMediaQuery('(min-width: 900px)');
  const [date, setDate] = useState(todayKey);
  const [tab, setTab] = useState<Tab>('diary');
  const [searchOpen, setSearchOpen] = useState(false);
  const [adding, setAdding] = useState<{ food: Food; q: Quantity } | null>(null);
  const [editing, setEditing] = useState<Entry | null>(null);
  const [newProductName, setNewProductName] = useState<string | undefined>();
  const [toast, setToast] = useState<ToastData | null>(null);
  const clearToast = useCallback(() => setToast(null), []);
  const searchRef = useRef<HTMLInputElement>(null);

  const { foods, index } = useFoodIndex();
  const recent = useRecent(foods);
  const entries = useEntries(date);
  const goals = useGoals();
  const sync = useSyncStatus();

  // приложение для Windows: «сколько съедено сегодня» у значка в трее
  const todayEaten = Math.round(sumEntries(useEntries(todayKey())).kcal);
  useEffect(() => {
    bridge?.setToday(todayEaten, goals.kcal);
  }, [todayEaten, goals.kcal]);

  // после входа — сразу в дневник
  useEffect(() => {
    if (sync.user) setTab((t) => (t === 'login' ? 'diary' : t));
  }, [sync.user]);

  // Если приложение было открыто «на сегодня» и наступил новый день — переключаемся на него
  const todayRef = useRef(todayKey());
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      const t = todayKey();
      if (t !== todayRef.current) {
        setDate((d) => (d === todayRef.current ? t : d));
        todayRef.current = t;
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  // Клавиатура на компьютере: Ctrl+K — поиск, Alt+←/→ — дни
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest?.('input, textarea, select');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setTab('diary');
        setSearchOpen(true);
        setTimeout(() => searchRef.current?.focus(), 0);
      } else if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        setDate((d) => addDays(d, e.key === 'ArrowLeft' ? -1 : 1));
      } else if (e.key === '/' && !typing) {
        e.preventDefault();
        setTab('diary');
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const doAdd = async (food: Food, q: Quantity) => {
    const e = await addEntry(date, food, q);
    setToast({ text: `Добавлено: ${food.name}, ${amountLabel(e)}`, action: { label: 'Отменить', run: () => softDeleteEntry(e.id) } });
  };

  const openTab = (t: Tab) => {
    setTab(t);
    setSearchOpen(false);
    window.scrollTo(0, 0);
  };

  const createCustom = (name: string) => {
    setNewProductName(name || undefined);
    openTab('products');
  };

  const sheets = (
    <>
      {adding && (
        <AddSheet
          food={adding.food}
          initial={adding.q}
          onClose={() => setAdding(null)}
          onAdd={async (q) => {
            await doAdd(adding.food, q);
            setAdding(null);
            setSearchOpen(false);
          }}
        />
      )}
      {editing && (
        <EditSheet
          entry={editing}
          onClose={() => setEditing(null)}
          onSave={async (q) => {
            await updateEntryQuantity(editing, q);
            setEditing(null);
          }}
          onDelete={async () => {
            const id = editing.id;
            await softDeleteEntry(id);
            setEditing(null);
            setToast({ text: `Удалено: ${editing.name}`, action: { label: 'Отменить', run: () => restoreEntry(id) } });
          }}
        />
      )}
      {toast && <Toast data={toast} onDone={clearToast} />}
    </>
  );

  const otherScreen =
    tab === 'stats' ? (
      <Stats />
    ) : tab === 'products' ? (
      <Products
        initialName={newProductName}
        onSaved={(food, isNew) => {
          setNewProductName(undefined);
          const f = customToFood(food);
          setToast({
            text: isNew ? `Сохранено: ${food.name}` : 'Изменения сохранены',
            action: isNew ? { label: 'Добавить в дневник', run: () => setAdding({ food: f, q: defaultQuantity(f) }) } : undefined,
          });
        }}
        onDeleted={(food) =>
          setToast({
            text: `Удалено: ${food.name}`,
            action: { label: 'Отменить', run: () => db.customFoods.update(food.id, { deleted_at: null, updated_at: Date.now(), dirty: 1 }) },
          })
        }
      />
    ) : tab === 'settings' ? (
      <Settings notify={(text) => setToast({ text })} onLogin={() => openTab('login')} />
    ) : tab === 'login' ? (
      <Login onSkip={() => openTab('diary')} error={sync.error} />
    ) : null;

  /* ---------------- компьютер ---------------- */
  if (desktop) {
    return (
      <div className="d-app">
        <header className="d-header">
          <div className="d-brand display">
            <Logo /> Калории
          </div>
          <nav className="d-nav" aria-label="Разделы">
            {TABS.map((t) => (
              <button key={t.id} aria-current={tab === t.id ? 'page' : undefined} onClick={() => openTab(t.id)}>
                {t.label === 'Продукты' ? 'Мои продукты' : t.label}
              </button>
            ))}
          </nav>
          <div style={{ flex: 1 }} />
          {tab === 'diary' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ minWidth: 260 }}>
                <DayHeader date={date} setDate={setDate} />
              </div>
              <span className="tiny muted">
                <kbd>Alt</kbd> + <kbd>←</kbd> <kbd>→</kbd>
              </span>
            </div>
          )}
          <SyncLine onLogin={() => openTab('login')} style={{ marginTop: 0 }} />
        </header>

        {tab === 'diary' ? (
          <main className="d-main">
            <section className="d-left" aria-label="Добавить продукт">
              <SearchPanel
                index={index}
                recent={recent}
                desktop
                inputRef={searchRef}
                onPick={(food, q) => setAdding({ food, q })}
                onAdd={doAdd}
                onCreateCustom={createCustom}
              />
              <div className="keys">
                <span>
                  <kbd>↑</kbd> <kbd>↓</kbd> выбрать продукт
                </span>
                <span>
                  <kbd>Enter</kbd> добавить
                </span>
                <span>
                  <kbd>Tab</kbd> к количеству
                </span>
                <span>
                  <kbd>Esc</kbd> очистить поиск
                </span>
                <span>
                  <kbd>Ctrl</kbd> <kbd>K</kbd> фокус в поиск
                </span>
                <span>
                  <kbd>Alt</kbd> <kbd>←</kbd> <kbd>→</kbd> другой день
                </span>
              </div>
            </section>
            <section className="d-right" aria-label="Итоги дня">
              <DaySummary entries={entries} goals={goals} />
              <EntryList entries={entries} onEdit={setEditing} desktop />
            </section>
          </main>
        ) : (
          <main className="d-page">{otherScreen}</main>
        )}
        {sheets}
      </div>
    );
  }

  /* ---------------- телефон ---------------- */
  if (searchOpen) {
    return (
      <div className="m-search">
        <SearchPanel
          index={index}
          recent={recent}
          desktop={false}
          inputRef={searchRef}
          onPick={(food, q) => setAdding({ food, q })}
          onAdd={doAdd}
          onCreateCustom={createCustom}
          onBack={() => setSearchOpen(false)}
        />
        {sheets}
      </div>
    );
  }

  return (
    <div className="m-app">
      <main className="m-screen">
        {tab === 'diary' ? (
          <>
            <DayHeader date={date} setDate={setDate} />
            <SyncLine onLogin={() => openTab('login')} />
            <DaySummary entries={entries} goals={goals} />
            <EntryList entries={entries} onEdit={setEditing} />
          </>
        ) : (
          otherScreen
        )}
      </main>

      <div className="m-dock">
        {tab === 'diary' && (
          <button className="btn btn-primary" onClick={() => setSearchOpen(true)}>
            <Icon name="search" stroke={2.2} /> Добавить продукт
          </button>
        )}
        <nav className="tabbar" aria-label="Разделы">
          {TABS.map((t) => (
            <button key={t.id} aria-current={tab === t.id ? 'page' : undefined} onClick={() => openTab(t.id)}>
              <Icon name={t.icon} size={24} />
              {t.label}
            </button>
          ))}
        </nav>
      </div>
      {sheets}
    </div>
  );
}
