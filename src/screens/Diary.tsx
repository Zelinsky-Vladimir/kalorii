import type { Entry, Goals } from '../types';
import { addDays, daySubtitle, dayTitle } from '../lib/dates';
import { amountLabel, fmt1, fmtInt, fmtKcal, forGrams, sumEntries } from '../lib/nutrition';
import { Bar, Icon } from '../components/ui';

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
            <div className="display" style={{ fontSize: 24, color: left >= 0 ? 'var(--acc)' : 'var(--f)' }}>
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

export function EntryList({ entries, onEdit, desktop }: { entries: Entry[]; onEdit: (e: Entry) => void; desktop?: boolean }) {
  const t = sumEntries(entries);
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
            Пока пусто. {desktop ? 'Найдите продукт слева и нажмите Enter.' : 'Нажмите «Добавить продукт» внизу.'}
          </div>
        )}
        {entries.map((e) => {
          const x = forGrams(e, e.grams);
          return (
            <button key={e.id} className="row" onClick={() => onEdit(e)}>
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
          );
        })}
      </div>
    </>
  );
}
