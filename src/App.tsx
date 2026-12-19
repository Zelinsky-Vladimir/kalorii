import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { Entry, Food, Quantity } from './types';
import {
  addEntry,
  customToFood,
  findFood,
  fixEscapedNames,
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
import { amountLabel, defaultQuantity, fitQuantity, sumEntries } from './lib/nutrition';
import { desktop as bridge } from './lib/desktop';
import { AddSheet, EditSheet } from './components/Sheets';
import { SearchPanel } from './components/SearchPanel';
import { Icon, Logo, Toast, useMediaQuery, type IconName, type ToastData } from './components/ui';
import { DayHeader, DayOverview, DaySummary, EntryList } from './screens/Diary';
import { Stats } from './screens/Stats';
import { Products, type ProductDraft } from './screens/Products';
import { lookupBarcode } from './lib/barcodeLookup';
import { Settings } from './screens/Settings';
import { Login } from './screens/Login';
import { SyncBadge, SyncLine } from './components/SyncLine';
import { useSyncStatus } from './lib/sync';

// сканер грузится только при открытии (камера и распознавание — отдельный кусок кода)
const Scanner = lazy(() => import('./components/Scanner'));

const NOTE_SAVED = 'Нашли в Open Food Facts — в следующий раз узнаем сразу';
const NOTE_MISSING = 'Такого кода нет в базе — перепишите цифры с этикетки, в следующий раз узнаем сразу';
const NOTE_PARTIAL = 'В базе нашлась только часть данных — допишите цифры с этикетки, в следующий раз узнаем сразу';
const NOTE_OFFLINE = 'Нет интернета, поэтому не смогли поискать код в базе — перепишите цифры с этикетки, в следующий раз узнаем сразу';

type Tab = 'diary' | 'stats' | 'products' | 'settings' | 'login';
const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'diary', label: 'Дневник', icon: 'diary' },
  { id: 'products', label: 'Продукты', icon: 'box' },
  { id: 'stats', label: 'График', icon: 'chart' },
  { id: 'settings', label: 'Настройки', icon: 'settings' },
];

export default function App() {
  const desktop = useMediaQuery('(min-width: 900px)');
  const [date, setDate] = useState(todayKey);
  const [tab, setTab] = useState<Tab>('diary');
  const [searchOpen, setSearchOpen] = useState(false);
  const [adding, setAdding] = useState<{ food: Food; q: Quantity; barcode?: string; note?: string } | null>(null);
  const [editing, setEditing] = useState<Entry | null>(null);
  const [draft, setDraft] = useState<ProductDraft | undefined>();
  const [scanOpen, setScanOpen] = useState(false);
  const [toast, setToast] = useState<ToastData | null>(null);
  const clearToast = useCallback(() => setToast(null), []);
  const searchRef = useRef<HTMLInputElement>(null);

  const { foods, index } = useFoodIndex();
  // с запасом: последнее количество нужно и для избранного
  const recent = useRecent(foods, 40);
  const entries = useEntries(date);
  const goals = useGoals();
  const sync = useSyncStatus();

  // приложение для Windows: «сколько съедено сегодня» у значка в трее
  const todayEaten = Math.round(sumEntries(useEntries(todayKey())).kcal);
  useEffect(() => {
    bridge?.setToday(todayEaten, goals.kcal);
  }, [todayEaten, goals.kcal]);

  // названия с «&quot;» и т. п. (старые сохранения из Open Food Facts) — чиним при запуске и после синхронизации
  useEffect(() => {
    fixEscapedNames().catch(() => {});
  }, [sync.lastSyncAt]);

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
    setToast({ text: `Добавлено: ${food.name} · ${amountLabel(e)}`, action: { label: 'Отменить', run: () => softDeleteEntry(e.id) } });
  };

  /** Удалить запись (мягко — удаление дойдёт до других устройств) и предложить вернуть её */
  const deleteEntry = async (entry: Entry) => {
    await softDeleteEntry(entry.id);
    setToast({ text: `Запись удалена: ${entry.name}`, action: { label: 'Вернуть', run: () => restoreEntry(entry.id) } });
  };

  const openTab = (t: Tab) => {
    // заготовка формы (из поиска или сканера) нужна, только пока открыты «Продукты»
    if (t !== 'products') setDraft(undefined);
    setTab(t);
    setSearchOpen(false);
    window.scrollTo(0, 0);
  };

  const createCustom = (name: string) => {
    setDraft(name ? { name } : undefined);
    openTab('products');
  };

  /** Код со сканера или введённый вручную: свой продукт → Open Food Facts → форма «Свой продукт» */
  const onBarcode = useCallback(async (code: string) => {
    const r = await lookupBarcode(code);
    setScanOpen(false);
    if (r.kind === 'missing') {
      const partial = r.partial;
      const some = partial.name || partial.kcal != null;
      setDraft({
        ...partial,
        pieceName: partial.piece ? (partial.pieceName ?? 'уп.') : undefined,
        barcode: r.code,
        note: r.offline ? NOTE_OFFLINE : some ? NOTE_PARTIAL : NOTE_MISSING,
      });
      setTab('products');
      setSearchOpen(false);
      window.scrollTo(0, 0);
      return;
    }
    const f = customToFood(r.food);
    setAdding({ food: f, q: defaultQuantity(f), barcode: code, note: r.kind === 'saved' ? NOTE_SAVED : undefined });
  }, []);
  const closeScanner = useCallback(() => setScanOpen(false), []);

  const sheets = (
    <>
      {adding && (
        <AddSheet
          food={adding.food}
          initial={adding.q}
          barcode={adding.barcode}
          note={adding.note}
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
            await deleteEntry(editing);
            setEditing(null);
          }}
          onRepeat={(q) => {
            // тот же продукт (свежие значения, если он есть), количество — как в записи; запись остаётся как была
            const e = editing;
            const food: Food = findFood(foods, e.foodId) ?? {
              id: e.foodId ?? `entry:${e.id}`,
              name: e.name,
              kcal: e.kcal,
              p: e.p,
              f: e.f,
              c: e.c,
              piece: e.pieceGrams,
              pieceName: e.pieceName,
            };
            setEditing(null);
            setAdding({ food, q: fitQuantity(food, q) });
          }}
        />
      )}
      {scanOpen && (
        <Suspense fallback={null}>
          <Scanner desktop={desktop} onCode={onBarcode} onClose={closeScanner} />
        </Suspense>
      )}
      {toast && <Toast data={toast} onDone={clearToast} />}
    </>
  );

  const otherScreen =
    tab === 'stats' ? (
      <Stats />
    ) : tab === 'products' ? (
      <Products
        draft={draft}
        onSaved={(food, isNew) => {
          setDraft(undefined);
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
        <header className="d-top">
          <div className="d-top-in">
            <div className="d-brand display">
              <Logo /> Kcalm
            </div>
            <nav className="d-nav" aria-label="Разделы">
              {TABS.map((t) => (
                <button key={t.id} aria-current={tab === t.id ? 'page' : undefined} onClick={() => openTab(t.id)}>
                  <Icon name={t.icon} size={18} />
                  {t.label === 'Продукты' ? 'Мои продукты' : t.label}
                </button>
              ))}
            </nav>
            <div style={{ flex: 1 }} />
            <SyncBadge onLogin={() => openTab('login')} />
          </div>
        </header>

        {tab === 'diary' ? (
          <main className="d-diary">
            <aside className="d-day" aria-label="Итоги дня">
              <div className="card d-date">
                <DayHeader date={date} setDate={setDate} />
              </div>
              <DayOverview entries={entries} goals={goals} />
            </aside>
            <section className="d-add" aria-label="Добавить продукт">
              <div className="d-col-head">
                <h2 className="display">Добавить</h2>
              </div>
              <SearchPanel
                index={index}
                recent={recent}
                desktop
                inputRef={searchRef}
                onPick={(food, q, note) => setAdding({ food, q, note })}
                onAdd={doAdd}
                onCreateCustom={createCustom}
                onScan={() => setScanOpen(true)}
                resetKey={date}
              />
            </section>
            <section className="d-entries" aria-label="Записи за день">
              <EntryList entries={entries} onEdit={setEditing} onDelete={deleteEntry} desktop />
            </section>
          </main>
        ) : tab === 'login' ? (
          <main className="d-page d-page-login">
            <div className="card d-login-card">{otherScreen}</div>
          </main>
        ) : (
          <main className={`d-page d-page-${tab}`}>{otherScreen}</main>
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
          onPick={(food, q, note) => setAdding({ food, q, note })}
          onAdd={doAdd}
          onCreateCustom={createCustom}
          onScan={() => setScanOpen(true)}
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
            <EntryList entries={entries} onEdit={setEditing} onDelete={deleteEntry} />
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
