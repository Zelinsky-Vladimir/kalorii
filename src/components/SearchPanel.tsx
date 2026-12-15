import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Food, Quantity } from '../types';
import type { RecentItem } from '../lib/data';
import { defaultQuantity, fmt1, fmtInt, fmtKcal, forGrams, gramsOf, parseNum } from '../lib/nutrition';
import { search, type IndexedFood } from '../lib/search';
import { Highlight, Icon } from './ui';

interface Props {
  index: IndexedFood[];
  recent: RecentItem[];
  desktop: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  /** телефон: открыть шторку с количеством */
  onPick: (food: Food, q: Quantity) => void;
  /** сразу добавить в дневник */
  onAdd: (food: Food, q: Quantity) => void;
  onCreateCustom: (name: string) => void;
  /** открыть сканер штрих-кода */
  onScan: () => void;
  onBack?: () => void;
}

interface Item {
  food: Food;
  q: Quantity;
}

function qtyText(food: Food, q: Quantity) {
  const g = gramsOf(q, food.piece);
  return q.unit === 'piece' ? `${fmt1(q.value)} ${food.pieceName ?? 'шт'} · ${fmtInt(g)} г` : `${fmtInt(g)} г`;
}

export function SearchPanel({ index, recent, desktop, inputRef, onPick, onAdd, onCreateCustom, onScan, onBack }: Props) {
  const [query, setQuery] = useState('');
  // выделенная строка; при новом запросе — снова первая (без задержки, чтобы быстрый Enter не взял старую)
  const [selState, setSelState] = useState({ query: '', i: 0 });
  const sel = selState.query === query ? selState.i : 0;
  const setSel = (f: number | ((i: number) => number)) =>
    setSelState({ query, i: typeof f === 'function' ? f(sel) : f });
  const listRef = useRef<HTMLDivElement>(null);

  const items: Item[] = useMemo(() => {
    if (!query.trim()) return recent.map((r) => ({ food: r.food, q: r.quantity }));
    const last = new Map(recent.map((r) => [r.food.id, r.quantity]));
    return search(index, query).map((food) => ({ food, q: last.get(food.id) ?? defaultQuantity(food) }));
  }, [query, index, recent]);

  const selected = items[Math.min(sel, items.length - 1)];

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

  const addSelected = () => {
    if (!selected) return;
    onAdd(selected.food, deskQ ?? selected.q);
    setQuery('');
    inputRef.current?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSel((s) => Math.min(items.length - 1, s + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSel((s) => Math.max(0, s - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (desktop) addSelected();
      else if (selected) onPick(selected.food, selected.q);
    } else if (e.key === 'Escape') {
      if (query) {
        e.preventDefault();
        setQuery('');
      } else onBack?.();
    }
  };

  const showRecentTitle = !query.trim();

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
            placeholder="Яйцо, гречка, лосось…"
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
          {!desktop && items.length > 0 && <span className="small muted">«+» добавит как в прошлый раз</span>}
        </div>
      )}
      {!showRecentTitle && <div style={{ height: 12 }} />}

      {items.length === 0 ? (
        <div className="list">
          {query.trim() ? (
            <div className="empty">
              Ничего не нашли по запросу «{query.trim()}».
              <br />
              <button className="btn btn-outline" style={{ marginTop: 12 }} onClick={() => onCreateCustom(query.trim())}>
                <Icon name="plus" size={18} /> Создать свой продукт
              </button>
            </div>
          ) : (
            <div className="empty">Здесь появятся продукты, которые вы добавляли. Начните с поиска.</div>
          )}
        </div>
      ) : (
        <div className="list" ref={listRef} role="listbox" aria-label="Продукты">
          {items.map((it, i) => {
            const isSel = desktop && it === selected;
            const per100 = `${fmtKcal(it.food.kcal)} ккал на 100 г${it.food.piece ? ` · 1 ${it.food.pieceName ?? 'шт'} = ${fmtInt(it.food.piece)} г` : ''}`;
            const kcalNow = forGrams(it.food, gramsOf(it.q, it.food.piece)).kcal;
            return (
              <div
                key={it.food.id}
                className={isSel ? 'row selected' : 'row'}
                style={isSel ? { flexDirection: 'column', alignItems: 'stretch' } : undefined}
                role="option"
                aria-selected={isSel}
              >
                <button
                  className="row-main"
                  tabIndex={desktop ? -1 : 0}
                  style={{ border: 0, background: 'transparent', padding: 0, textAlign: 'left', minHeight: 44 }}
                  onClick={() => (desktop ? setSel(i) : onPick(it.food, it.q))}
                  onDoubleClick={() => desktop && onAdd(it.food, it.q)}
                >
                  <span className="row-title">
                    <Highlight text={it.food.name} query={query} />
                    {it.food.custom && <span className="tiny muted"> · свой</span>}
                  </span>
                  <span className="small muted">
                    {showRecentTitle ? `${qtyText(it.food, it.q)} · ${fmtKcal(kcalNow)} ккал` : per100}
                  </span>
                </button>
                {isSel && deskQ && (
                  <InlineAdd
                    food={it.food}
                    q={deskQ}
                    text={deskText}
                    onSet={setDeskValue}
                    onAdd={addSelected}
                    inputRef={inputRef}
                  />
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
          })}
        </div>
      )}

      {!desktop && (
        <>
          <div style={{ flex: 1, minHeight: 16 }} />
          <button className="btn btn-outline btn-block" onClick={() => onCreateCustom(query.trim())}>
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
  inputRef,
}: {
  food: Food;
  q: Quantity;
  text: string;
  onSet: (q: Quantity, text: string) => void;
  onAdd: () => void;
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
