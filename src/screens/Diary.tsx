import { useEffect, useMemo, useRef, useState } from 'react';
import type { Entry, Food, Goals } from '../types';
import { addDays, daySubtitle, dayTitle } from '../lib/dates';
import { amountLabel, fmt1, fmtInt, fmtKcal, forGrams, sumEntries } from '../lib/nutrition';
import { Bar, Icon } from '../components/ui';
import { FoodThumb, type ThumbFood } from '../components/FoodThumb';

export function DayHeader({ date, setDate }: { date: string; setDate: (d: string) => void }) {
  return (
    <div className="day-head">
      <button className="icon-btn" aria-label="Предыдущий день" onClick={() => setDate(addDays(date, -1))}>
        <Icon name="left" />
      </button>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
        <h1 className="display">{dayTitle(date)}</h1>
        <div className="small muted">{daySubtitle(date)}</div>
      </div>
      <button className="icon-btn" aria-label="Следующий день" onClick={() => setDate(addDays(date, 1))}>
        <Icon name="right" />
      </button>
    </div>
  );
}

const MACROS = [
  { key: 'p', label: 'Белки', color: 'var(--p)' },
  { key: 'f', label: 'Жиры', color: 'var(--f)' },
  { key: 'c', label: 'Углеводы', color: 'var(--c)' },
] as const;

export function DaySummary({ entries, goals }: { entries: Entry[]; goals: Goals }) {
  const t = sumEntries(entries);
  const left = goals.kcal - t.kcal;
  return (
    <>
      <section className="card kcal-card" aria-label="Калории за день">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12 }}>
          <div>
            <div className="small muted">Съедено</div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
              <span className="display kcal-big">{fmtKcal(t.kcal)}</span>
              <span className="muted" style={{ fontSize: 15 }}>
                / {fmtInt(goals.kcal)} ккал
              </span>
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="small muted">{left >= 0 ? 'Осталось' : 'Больше цели на'}</div>
            <div className="display" style={{ fontSize: 24, color: left >= 0 ? 'var(--acc-text)' : 'var(--f)' }}>
              {fmtKcal(Math.abs(left))}
            </div>
          </div>
        </div>
        <Bar value={t.kcal} max={goals.kcal} color="var(--acc)" thick />
      </section>
      <section className="macro-grid" aria-label="Белки, жиры, углеводы">
        {MACROS.map((m) => (
          <div key={m.key} className="card macro-card" style={{ borderRadius: 18 }}>
            <div className="small muted" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span className="dot" style={{ background: m.color }} />
              {m.label}
            </div>
            <div>
              <span style={{ fontSize: 20, fontWeight: 700 }} className={t[m.key] > goals[m.key] ? 'over' : ''}>
                {fmtInt(t[m.key])}
              </span>
              <span className="small muted"> / {fmtInt(goals[m.key])} г</span>
            </div>
            <Bar value={t[m.key]} max={goals[m.key]} color={m.color} />
          </div>
        ))}
      </section>
    </>
  );
}

/** Компьютер: итоги дня одной карточкой — кольцо калорий, остаток и БЖУ */
export function DayOverview({ entries, goals }: { entries: Entry[]; goals: Goals }) {
  const t = sumEntries(entries);
  const left = goals.kcal - t.kcal;
  const over = left < 0;
  const R = 84;
  const C = 2 * Math.PI * R;
  const share = goals.kcal > 0 ? Math.min(1, t.kcal / goals.kcal) : 0;
  return (
    <section className="card d-overview" aria-label="Калории и БЖУ за день">
      <div className="d-ring">
        <svg viewBox="0 0 196 196" aria-hidden="true">
          <circle cx="98" cy="98" r={R} fill="none" style={{ stroke: 'var(--s3)' }} strokeWidth="16" />
          {share > 0 && (
            <circle
              cx="98"
              cy="98"
              r={R}
              fill="none"
              style={{ stroke: over ? 'var(--f)' : 'var(--acc)', transition: 'stroke-dasharray 0.3s ease' }}
              strokeWidth="16"
              strokeLinecap="round"
              strokeDasharray={`${share * C} ${C}`}
              transform="rotate(-90 98 98)"
            />
          )}
        </svg>
        <div className="d-ring-center">
          <span className="display d-ring-kcal">{fmtKcal(t.kcal)}</span>
          <span className="small muted">из {fmtInt(goals.kcal)} ккал</span>
        </div>
      </div>
      <div className="d-overview-main">
        <div className="d-left-line">
          {over ? 'Больше цели на' : 'Осталось'}
          <span className="display" style={{ color: over ? 'var(--f)' : 'var(--acc-text)' }}>
            {fmtKcal(Math.abs(left))}
          </span>
          ккал
        </div>
        <div className="d-macros">
          {MACROS.map((m) => (
            <div key={m.key}>
              <div className="d-macro-top">
                <span className="muted" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span className="dot" style={{ background: m.color }} />
                  {m.label}
                </span>
                <span>
                  <b className={t[m.key] > goals[m.key] ? 'over' : ''}>{fmtInt(t[m.key])}</b>
                  <span className="small muted"> / {fmtInt(goals[m.key])} г</span>
                </span>
              </div>
              <Bar value={t[m.key]} max={goals[m.key]} color={m.color} thick />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function EntryList({
  entries,
  foods,
  onEdit,
  onDelete,
  desktop,
}: {
  entries: Entry[];
  /** встроенные и свои продукты: по ним выбирается картинка */
  foods: Food[];
  onEdit: (e: Entry) => void;
  /** удалить сразу (без вопроса — вернуть можно из всплывающей подсказки) */
  onDelete: (e: Entry) => void;
  desktop?: boolean;
}) {
  const t = sumEntries(entries);
  const byId = useMemo(() => new Map(foods.map((f) => [f.id, f])), [foods]);
  return (
    <>
      <div className="section-head">
        <h2>Записи за день</h2>
        <span className="small muted">
          {entries.length ? `${entries.length} · ${fmtKcal(t.kcal)} ккал` : ''}
        </span>
      </div>
      <div className="list">
        {entries.length === 0 && (
          <div className="empty">
            Пока пусто. {desktop ? 'Найдите продукт слева.' : 'Нажмите «Добавить продукт» внизу.'}
          </div>
        )}
        {entries.map((e) => (
          <EntryRow
            key={e.id}
            e={e}
            food={(e.foodId && byId.get(e.foodId)) || { id: e.foodId, name: e.name }}
            desktop={!!desktop}
            onEdit={onEdit}
            onDelete={onDelete}
          />
        ))}
      </div>
    </>
  );
}

/** ширина красной кнопки «Удалить», которая открывается свайпом влево (телефон) */
const SWIPE_ACTION = 96;

/**
 * Строка записи: нажатие — изменить количество; корзина справа — удалить сразу.
 * На телефоне строку можно смахнуть влево — откроется красная кнопка «Удалить».
 */
function EntryRow({
  e,
  food,
  desktop,
  onEdit,
  onDelete,
}: {
  e: Entry;
  food: ThumbFood;
  desktop: boolean;
  onEdit: (e: Entry) => void;
  onDelete: (e: Entry) => void;
}) {
  const x = forGrams(e, e.grams);
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const open = dx <= -SWIPE_ACTION / 2 && !dragging;
  const ref = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number; base: number; dir?: 'h' | 'v'; moved: boolean } | null>(null);
  const swiped = useRef(false);

  // открытая кнопка закрывается касанием в любом другом месте
  useEffect(() => {
    if (!open) return;
    const onDown = (ev: PointerEvent) => {
      if (ev.target instanceof Node && ref.current?.contains(ev.target)) return;
      setDx(0);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [open]);

  const swipe = desktop
    ? {}
    : {
        onTouchStart: (ev: React.TouchEvent) => {
          const p = ev.touches[0];
          touch.current = { x: p.clientX, y: p.clientY, base: dx, moved: false };
        },
        onTouchMove: (ev: React.TouchEvent) => {
          const t = touch.current;
          if (!t) return;
          const p = ev.touches[0];
          const ddx = p.clientX - t.x;
          const ddy = p.clientY - t.y;
          if (!t.dir) {
            if (Math.abs(ddx) > 8 && Math.abs(ddx) > Math.abs(ddy)) t.dir = 'h';
            else if (Math.abs(ddy) > 8) t.dir = 'v';
            else return;
          }
          if (t.dir !== 'h') return;
          t.moved = true;
          setDragging(true);
          setDx(Math.max(-SWIPE_ACTION * 1.25, Math.min(0, t.base + ddx)));
        },
        onTouchEnd: () => {
          const t = touch.current;
          touch.current = null;
          if (!t?.moved) return;
          swiped.current = true;
          setDragging(false);
          setDx((d) => (d < -SWIPE_ACTION / 2 ? -SWIPE_ACTION : 0));
        },
      };

  const del = () => {
    setDx(0);
    onDelete(e);
  };

  return (
    <div className={`entry${desktop ? '' : ' entry-m'}`} ref={ref}>
      {!desktop && (
        <button className="entry-swipe-del" tabIndex={open ? 0 : -1} aria-hidden={!open} onClick={del}>
          Удалить
        </button>
      )}
      <div
        className="row entry-row"
        style={dx ? { transform: `translateX(${dx}px)`, transition: dragging ? 'none' : undefined } : undefined}
        {...swipe}
      >
        <button
          className="row-btn"
          onClick={() => {
            if (swiped.current) {
              swiped.current = false;
              return;
            }
            if (dx) return setDx(0);
            onEdit(e);
          }}
        >
          <FoodThumb food={food} />
          <span className="row-main">
            <span className="row-title">{e.name}</span>
            <span className="small muted">{amountLabel(e)}</span>
          </span>
          <span className="row-side">
            <span style={{ fontSize: 15, fontWeight: 600 }}>
              {fmtKcal(x.kcal)} <span className="muted" style={{ fontWeight: 400 }}>ккал</span>
            </span>
            <span className="tiny muted">
              Б {fmt1(x.p)} · Ж {fmt1(x.f)} · У {fmt1(x.c)}
            </span>
          </span>
        </button>
        <button className="entry-del" aria-label="Удалить" title="Удалить" onClick={del}>
          <Icon name="trash" size={18} />
        </button>
      </div>
    </div>
  );
}
