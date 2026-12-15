import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { Food, Quantity } from '../types';
import { customToFood, useFoodUsage, type RecentItem } from '../lib/data';
import { defaultQuantity, fmt1, fmtInt, fmtKcal, forGrams, gramsOf, parseNum } from '../lib/nutrition';
import { search, type IndexedFood } from '../lib/search';
import { normalizeBarcode } from '../lib/barcode';
import { saveOffProduct } from '../lib/barcodeLookup';
import type { OnlineFood } from '../lib/offSearch';
import { offSource, useOnlineSearch } from '../lib/onlineSearch';
import { amountText, fallbackHint, parseQuantityQuery, quantityFor, type ParsedAmount } from '../lib/quantityQuery';
import { Highlight, Icon } from './ui';
import { FoodThumb } from './FoodThumb';

interface Props {
  index: IndexedFood[];
  recent: RecentItem[];
  desktop: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  /** телефон: открыть шторку с количеством (note — пояснение в шторке) */
  onPick: (food: Food, q: Quantity, note?: string) => void;
  /** сразу добавить в дневник */
  onAdd: (food: Food, q: Quantity) => void;
  onCreateCustom: (name: string) => void;
  /** открыть сканер штрих-кода */
  onScan: () => void;
  onBack?: () => void;
  /** сменился день: раскрытая строка закрывается */
  resetKey?: string;
}

interface Item {
  key: string;
  food: Food;
  q: Quantity;
  /** просили штуки, а веса штуки нет — считаем в граммах */
  fallback: boolean;
  /** найдено в интернете, ещё не сохранено */
  online?: OnlineFood;
}

const NOTE_SAVED = 'Сохранили в «Мои продукты» — в следующий раз найдётся сразу, даже без интернета';
/** сколько продуктов из интернета показать сразу */
const ONLINE_FIRST = 8;

function qtyText(food: Food, q: Quantity) {
  const g = gramsOf(q, food.piece);
  return q.unit === 'piece' ? `${fmt1(q.value)} ${food.pieceName ?? 'шт'} · ${fmtInt(g)} г` : `${fmtInt(g)} г`;
}

/** Продукт из интернета как обычный продукт (пока не сохранён) */
function onlineToFood(o: OnlineFood): Food {
  return { id: o.key, name: o.name, kcal: o.kcal, p: o.p, f: o.f, c: o.c, piece: o.piece, pieceName: o.pieceName, barcode: o.code };
}

function itemFor(food: Food, amount: ParsedAmount | undefined, last?: Quantity) {
  if (amount) {
    const { q, fallback } = quantityFor(food, amount);
    return { food, q, fallback };
  }
  return { food, q: last ?? defaultQuantity(food), fallback: false };
}

function Macros({ x }: { x: { kcal: number; p: number; f: number; c: number } }) {
  return (
    <>
      <span className="nw">
        <b style={{ color: 'var(--text)', fontWeight: 600 }}>{fmtKcal(x.kcal)}</b> ккал на 100 г
      </span>{' '}
      · <span className="nw"><span style={{ color: 'var(--p)' }}>Б</span> {fmt1(x.p)}</span> ·{' '}
      <span className="nw"><span style={{ color: 'var(--f)' }}>Ж</span> {fmt1(x.f)}</span> ·{' '}
      <span className="nw"><span style={{ color: 'var(--c)' }}>У</span> {fmt1(x.c)}</span>
    </>
  );
}

export function SearchPanel({ index, recent, desktop, inputRef, onPick, onAdd, onCreateCustom, onScan, onBack, resetKey = '' }: Props) {
  const [query, setQuery] = useState('');
  // Выделенная (раскрытая) строка — только та, которую человек выбрал сейчас кликом или стрелками.
  // Запоминается продукт, а не номер строки: если список обновился (синхронизация, новая запись),
  // выделение не «перепрыгнет» на другой продукт. Новый запрос или другой день — выделения нет.
  const [selState, setSelState] = useState<{ query: string; resetKey: string; key: string | null }>({ query: '', resetKey, key: null });
  const listRef = useRef<HTMLDivElement>(null);
  const usage = useFoodUsage();

  // «whey 30 г» → ищем «whey», количество 30 г
  const parsed = useMemo(() => parseQuantityQuery(query), [query]);
  const text = parsed.text;
  const amount = parsed.amount;
  const hasQuery = !!query.trim();

  const localItems: Item[] = useMemo(() => {
    if (!hasQuery) return recent.map((r) => ({ key: r.food.id, food: r.food, q: r.quantity, fallback: false }));
    const last = new Map(recent.map((r) => [r.food.id, r.quantity]));
    return search(index, text, 20, usage).map((food) => ({ key: food.id, ...itemFor(food, amount, last.get(food.id)) }));
  }, [hasQuery, text, amount, index, recent, usage]);

  // поиск по миру: Open Food Facts
  const online = useOnlineSearch(hasQuery ? text : '', offSource);
  const [moreFor, setMoreFor] = useState('');
  const showMore = moreFor === text;
  const localCodes = useMemo(
    () => new Set(index.flatMap((i) => (i.food.barcode ? [normalizeBarcode(i.food.barcode) ?? i.food.barcode] : []))),
    [index],
  );
  const onlineAll = useMemo(() => {
    if (online.status !== 'done') return [];
    // то, что уже есть в «Моих продуктах», не повторяем
    return online.results.filter((o) => !localCodes.has(normalizeBarcode(o.code) ?? o.code));
  }, [online, localCodes]);
  // продукты без КБЖУ — только по «Показать ещё», в самом конце
  const onlineIncomplete = showMore ? onlineAll.filter((o) => !o.complete) : [];
  const onlineItems: Item[] = useMemo(() => {
    const complete = onlineAll.filter((o) => o.complete);
    return (showMore ? complete : complete.slice(0, ONLINE_FIRST)).map((o) => ({
      key: o.key,
      online: o,
      ...itemFor(onlineToFood(o), amount),
    }));
  }, [onlineAll, showMore, amount]);
  const hiddenCount = onlineAll.length - onlineItems.length - onlineIncomplete.length;

  const items = useMemo(() => [...localItems, ...onlineItems], [localItems, onlineItems]);
  const sel =
    selState.key != null && selState.query === query && selState.resetKey === resetKey
      ? items.findIndex((it) => it.key === selState.key)
      : -1;
  const selected = sel >= 0 ? items[sel] : undefined;
  const setSel = (i: number) => setSelState({ query, resetKey, key: items[i]?.key ?? null });
  const clearSel = () => {
    setSelState({ query: '', resetKey, key: null });
    setDesk(null);
  };
  // Enter без выбора: при набранном запросе берём первый результат, в «Недавних» — ничего
  const enterTarget = selected ?? (hasQuery ? items[0] : undefined);

  // Количество, которое человек ввёл для выделенного продукта (только на компьютере).
  // Привязано к id продукта: если выделение сменилось, берём его количество по умолчанию.
  const [desk, setDesk] = useState<{ foodId: string; q: Quantity; text: string } | null>(null);
  const own = desk && selected && desk.foodId === selected.food.id ? desk : null;
  const deskQ = own?.q ?? selected?.q ?? null;
  const deskText = own?.text ?? (selected ? String(selected.q.value).replace('.', ',') : '');
  const setDeskValue = (q: Quantity, text: string) => selected && setDesk({ foodId: selected.food.id, q, text });

  useEffect(() => {
    listRef.current?.querySelector('.row.selected')?.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  // Раскрытая строка закрывается, когда человек занялся другим: клик мимо неё или Esc
  const hasSelection = !!selected;
  useEffect(() => {
    if (!hasSelection) return;
    const close = () => {
      setSelState({ query: '', resetKey, key: null });
      setDesk(null);
    };
    const onDown = (e: PointerEvent) => {
      const row = listRef.current?.querySelector('.row.selected');
      if (row && e.target instanceof Node && row.contains(e.target)) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Esc в поле поиска обрабатывается там (сначала закрывает строку, потом стирает запрос)
      if (e.target === inputRef.current) return;
      e.preventDefault();
      close();
      inputRef.current?.focus();
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [hasSelection, resetKey, inputRef]);

  // продукт из интернета сохраняется в «Мои продукты» в момент выбора
  const [saving, setSaving] = useState<string | null>(null);
  const resolve = async (it: Item): Promise<Food> => {
    if (!it.online) return it.food;
    const o = it.online;
    setSaving(it.key);
    try {
      const saved = await saveOffProduct(o.code, {
        name: o.name,
        kcal: o.kcal,
        p: o.p,
        f: o.f,
        c: o.c,
        piece: o.piece,
        pieceName: o.pieceName,
        image: o.image,
      });
      return customToFood(saved);
    } finally {
      setSaving(null);
    }
  };

  const pick = async (it: Item) => {
    if (saving) return;
    const food = await resolve(it);
    onPick(food, it.q, it.online ? NOTE_SAVED : undefined);
  };

  const addSelected = async () => {
    const it = enterTarget;
    if (!it || saving) return;
    const q = (it === selected && deskQ) || it.q;
    const food = await resolve(it);
    onAdd(food, q);
    setQuery('');
    clearSel();
    inputRef.current?.focus();
  };

  const addNow = async (it: Item) => {
    if (saving) return;
    onAdd(await resolve(it), it.q);
    clearSel();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSel(Math.min(items.length - 1, sel + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSel(Math.max(0, sel - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (desktop) addSelected();
      else if (enterTarget) pick(enterTarget);
    } else if (e.key === 'Escape') {
      if (selected) {
        e.preventDefault();
        clearSel();
      } else if (query) {
        e.preventDefault();
        setQuery('');
      } else onBack?.();
    }
  };

  const showRecentTitle = !hasQuery;

  const renderRow = (it: Item, i: number) => {
    const isSel = desktop && it === selected;
    const kcalNow = forGrams(it.food, gramsOf(it.q, it.food.piece)).kcal;
    const o = it.online;
    let sub: ReactNode;
    if (o) {
      const meta = [o.brand, o.pack && `уп. ${o.pack}`, o.pieceName === 'порция' && `порция ${fmtInt(o.piece!)} г`].filter(Boolean);
      sub = (
        <>
          {meta.length > 0 && <span className="small muted">{meta.join(' · ')}</span>}
          <span className="small muted">
            <Macros x={o} />
          </span>
        </>
      );
    } else if (showRecentTitle) {
      sub = <span className="small muted">{`${qtyText(it.food, it.q)} · ${fmtKcal(kcalNow)} ккал`}</span>;
    } else {
      sub = (
        <span className="small muted">
          {`${fmtKcal(it.food.kcal)} ккал на 100 г${it.food.piece ? ` · 1 ${it.food.pieceName ?? 'шт'} = ${fmtInt(it.food.piece)} г` : ''}`}
        </span>
      );
    }
    return (
      <div
        key={it.key}
        className={isSel ? 'row selected' : 'row'}
        style={isSel ? { flexDirection: 'column', alignItems: 'stretch' } : undefined}
        role="option"
        aria-selected={isSel}
        aria-busy={saving === it.key || undefined}
      >
        <button
          className="row-btn"
          tabIndex={desktop ? -1 : 0}
          onClick={() => (desktop ? setSel(i) : pick(it))}
          onDoubleClick={() => desktop && addNow(it)}
        >
          <FoodThumb food={o ? { name: o.name, image: o.image } : it.food} />
          <span className="row-main">
          <span className="row-title">
            <Highlight text={o ? o.title : it.food.name} query={text} />
            {it.food.custom && <span className="tiny muted"> · свой</span>}
          </span>
          {sub}
          {amount && it.fallback && (
            <span className="tiny" style={{ color: 'var(--f)' }}>
              {fallbackHint(amount)}
            </span>
          )}
          {saving === it.key && <span className="tiny muted">Сохраняем в «Мои продукты»…</span>}
          </span>
        </button>
        {amount && !isSel && (
          <span className="row-side">
            <b style={{ fontSize: 15 }}>{fmtKcal(kcalNow)} ккал</b>
            <span className="tiny muted">{qtyText(it.food, it.q)}</span>
          </span>
        )}
        {isSel && deskQ && (
          <InlineAdd food={it.food} q={deskQ} text={deskText} onSet={setDeskValue} onAdd={addSelected} onClose={clearSel} inputRef={inputRef} />
        )}
        {!desktop && showRecentTitle && (
          <button
            className="icon-btn"
            style={{ background: 'var(--acc-bg)', color: 'var(--acc-text)' }}
            aria-label={`Добавить ${it.food.name}: ${qtyText(it.food, it.q)}`}
            onClick={() => onAdd(it.food, it.q)}
          >
            <Icon name="plus" stroke={2.4} />
          </button>
        )}
      </div>
    );
  };

  const worldPending = online.status === 'loading';
  const nothingAnywhere = hasQuery && localItems.length === 0 && onlineAll.length === 0 && !worldPending;

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        {onBack && (
          <button className="icon-btn" aria-label="Назад к дневнику" onClick={onBack}>
            <Icon name="left" />
          </button>
        )}
        <label className="search-box" style={{ flex: 1 }}>
          <Icon name="search" size={20} />
          <span className="sr-only">Поиск продукта</span>
          <input
            ref={inputRef}
            type="search"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            placeholder="Яйцо 2 шт, whey 30 г, гречка…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            autoFocus
          />
          {query && (
            <button className="icon-btn ghost" style={{ width: 32, height: 32 }} aria-label="Очистить" onClick={() => setQuery('')}>
              <Icon name="close" size={16} />
            </button>
          )}
          <button
            type="button"
            className="icon-btn ghost scan-btn"
            aria-label="Сканировать штрих-код"
            title="Штрих-код"
            onClick={onScan}
          >
            <Icon name="barcode" size={20} />
          </button>
        </label>
      </div>

      {showRecentTitle && (
        <div className="section-head">
          <h2>Недавние</h2>
          {!desktop && localItems.length > 0 && <span className="small muted">«+» добавит как в прошлый раз</span>}
        </div>
      )}
      {!showRecentTitle &&
        (amount ? (
          <p className="query-amount small muted">
            Количество: <b>{amountText(amount)}</b> · ищем «{text}»
          </p>
        ) : (
          <div style={{ height: 12 }} />
        ))}

      <div className="search-results" ref={listRef}>
        {localItems.length > 0 && (
          <div className="list" role="listbox" aria-label={hasQuery ? 'Свои и базовые продукты' : 'Недавние продукты'}>
            {localItems.map((it, i) => renderRow(it, i))}
          </div>
        )}

        {!hasQuery && localItems.length === 0 && (
          <div className="list">
            <div className="empty">Здесь появятся продукты, которые вы добавляли. Начните с поиска.</div>
          </div>
        )}

        {hasQuery && online.status !== 'idle' && (
          <section className="world" aria-label="Продукты со всего мира">
            <div className="section-head world-head">
              <h2>В мире · Open Food Facts</h2>
              {worldPending && (
                <span className="small muted world-loading">
                  <span className="spinner" aria-hidden /> ищем…
                </span>
              )}
            </div>
            {online.status === 'offline' && <p className="world-note">Нет интернета — ищем только в своих и базовых продуктах</p>}
            {online.status === 'error' && (
              <p className="world-note">Open Food Facts сейчас не отвечает — ищем только в своих и базовых продуктах</p>
            )}
            {online.status === 'done' && onlineAll.length === 0 && <p className="world-note">В мировой базе ничего не нашли</p>}
            {onlineItems.length > 0 && (
              <div className="list" role="listbox" aria-label="Продукты из Open Food Facts">
                {onlineItems.map((it, i) => renderRow(it, localItems.length + i))}
                {onlineIncomplete.map((o) => (
                  <div key={o.key} className="row">
                    <button className="row-btn" onClick={() => onCreateCustom(o.name)}>
                      <FoodThumb food={{ name: o.name, image: o.image }} />
                      <span className="row-main">
                        <span className="row-title">
                          <Highlight text={o.title} query={text} />
                        </span>
                        <span className="small muted">{[o.brand, o.pack && `уп. ${o.pack}`].filter(Boolean).join(' · ') || 'Open Food Facts'}</span>
                      </span>
                    </button>
                    <span className="row-side">
                      <span className="tiny muted no-kbju">нет КБЖУ</span>
                    </span>
                  </div>
                ))}
              </div>
            )}
            {hiddenCount > 0 && (
              <button className="btn btn-outline btn-block world-more" onClick={() => setMoreFor(text)}>
                Показать ещё {hiddenCount}
              </button>
            )}
          </section>
        )}

        {nothingAnywhere && (
          <div className="list">
            <div className="empty">
              Ничего не нашли по запросу «{text}».
              <br />
              <button className="btn btn-outline" style={{ marginTop: 12 }} onClick={() => onCreateCustom(text)}>
                <Icon name="plus" size={18} /> Создать свой продукт
              </button>
            </div>
          </div>
        )}
      </div>

      {!desktop && (
        <>
          <div style={{ flex: 1, minHeight: 16 }} />
          <button className="btn btn-outline btn-block" onClick={() => onCreateCustom(text)}>
            <Icon name="plus" size={20} /> Создать свой продукт
          </button>
        </>
      )}
    </>
  );
}

/** Строка ввода количества под выделенным продуктом на компьютере */
function InlineAdd({
  food,
  q,
  text,
  onSet,
  onAdd,
  onClose,
  inputRef,
}: {
  food: Food;
  q: Quantity;
  text: string;
  onSet: (q: Quantity, text: string) => void;
  onAdd: () => void;
  onClose: () => void;
  inputRef: RefObject<HTMLInputElement | null>;
}) {
  const t = forGrams(food, gramsOf(q, food.piece));
  return (
    <div className="inline-add">
      <span className="qty-mini">
        <input
          aria-label="Количество"
          inputMode="decimal"
          value={text}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            const n = parseNum(e.target.value);
            onSet(n > 0 ? { ...q, value: n } : q, e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              onAdd();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              onClose();
              inputRef.current?.focus();
            }
          }}
        />
        {food.piece ? (
          <select
            aria-label="Единицы"
            value={q.unit}
            onChange={(e) => {
              const unit = e.target.value as Quantity['unit'];
              const g = gramsOf(q, food.piece);
              const value = unit === 'piece' ? Math.max(0.5, Math.round((g / food.piece!) * 2) / 2) : Math.round(g);
              onSet({ unit, value }, String(value).replace('.', ','));
            }}
          >
            <option value="piece">{food.pieceName ?? 'шт'}</option>
            <option value="g">г</option>
          </select>
        ) : (
          <span className="muted small">г</span>
        )}
      </span>
      <span style={{ fontSize: 14 }}>
        <b>{fmtKcal(t.kcal)} ккал</b>{' '}
        <span className="muted">
          · <span style={{ color: 'var(--p)' }}>Б</span> {fmt1(t.p)} · <span style={{ color: 'var(--f)' }}>Ж</span> {fmt1(t.f)} ·{' '}
          <span style={{ color: 'var(--c)' }}>У</span> {fmt1(t.c)}
        </span>
      </span>
      <span style={{ flex: 1 }} />
      <button className="btn btn-primary" style={{ height: 44, fontSize: 15 }} onClick={onAdd}>
        Добавить
      </button>
    </div>
  );
}
