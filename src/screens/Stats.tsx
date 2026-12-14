import { useEntriesRange, useGoals } from '../lib/data';
import { addDays, fromKey, todayKey, weekdayShort } from '../lib/dates';
import { fmtInt, fmtKcal, sumEntries } from '../lib/nutrition';

export function Stats() {
  const goals = useGoals();
  const to = todayKey();
  const from = addDays(to, -6);
  const entries = useEntriesRange(from, to);

  const days = Array.from({ length: 7 }, (_, i) => {
    const key = addDays(from, i);
    const list = entries.filter((e) => e.date === key);
    return { key, has: list.length > 0, ...sumEntries(list) };
  });
  const max = Math.max(goals.kcal * 1.2, ...days.map((d) => d.kcal));
  const H = 200; // высота столбиков, px
  const full = days.slice(0, 6).filter((d) => d.has); // полные дни: без сегодняшнего
  const avg = (k: 'kcal' | 'p' | 'f' | 'c') => (full.length ? full.reduce((s, d) => s + d[k], 0) / full.length : 0);
  const within = full.filter((d) => d.kcal <= goals.kcal).length;
  const fmtRange = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' });

  return (
    <>
      <h1 className="display screen-title" style={{ marginBottom: 4 }}>
        Калории за 7 дней
      </h1>
      <p className="small muted" style={{ margin: '0 4px 16px' }}>
        {fmtRange.format(fromKey(from))} – {fmtRange.format(fromKey(to))} · цель {fmtInt(goals.kcal)} ккал
      </p>

      <section className="card" style={{ padding: '18px 14px 14px' }} aria-label="График калорий">
        <div className="chart" style={{ height: H + 20 }}>
          <div className="goal" style={{ bottom: (goals.kcal / max) * H }} />
          <span className="tiny muted" style={{ position: 'absolute', right: 2, bottom: (goals.kcal / max) * H + 4 }}>
            цель
          </span>
          {days.map((d) => (
            <div className="col" key={d.key} title={`${d.key}: ${fmtKcal(d.kcal)} ккал`}>
              <span className="tiny muted" style={{ fontSize: 11 }}>
                {d.has ? fmtKcal(d.kcal) : ''}
              </span>
              <div
                className="barv"
                style={{
                  height: Math.max(2, (d.kcal / max) * H),
                  background: d.kcal > goals.kcal ? 'var(--f)' : 'var(--acc)',
                  opacity: d.key === to ? 0.5 : 1,
                }}
              />
            </div>
          ))}
        </div>
        <div className="chart-labels">
          {days.map((d) => (
            <div key={d.key} style={d.key === to ? { color: 'var(--text)', fontWeight: 700 } : undefined}>
              {weekdayShort(d.key)} {fromKey(d.key).getDate()}
            </div>
          ))}
        </div>
      </section>
      <div className="tiny muted" style={{ display: 'flex', gap: 16, flexWrap: 'wrap', margin: '10px 4px 0' }}>
        <span>
          <span style={{ color: 'var(--acc)' }}>■</span> в пределах цели
        </span>
        <span>
          <span style={{ color: 'var(--f)' }}>■</span> больше цели
        </span>
        <span>бледный — сегодня</span>
      </div>

      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10, marginTop: 18 }}>
        <div className="card" style={{ padding: 14, borderRadius: 18 }}>
          <div className="small muted">Среднее в день</div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>
            {full.length ? fmtKcal(avg('kcal')) : '—'} <span className="small muted" style={{ fontWeight: 400 }}>ккал</span>
          </div>
          <div className="tiny muted" style={{ marginTop: 2 }}>
            за {full.length} дн. с записями, без сегодня
          </div>
        </div>
        <div className="card" style={{ padding: 14, borderRadius: 18 }}>
          <div className="small muted">В пределах цели</div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>
            {within} <span className="small muted" style={{ fontWeight: 400 }}>из {full.length} дн.</span>
          </div>
          <div className="tiny muted" style={{ marginTop: 2 }}>
            без учёта сегодня
          </div>
        </div>
      </section>
      <div className="card" style={{ marginTop: 10, padding: '14px 16px', borderRadius: 18, display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 14 }}>
        <span className="muted">Средние БЖУ</span>
        <span>
          <span style={{ color: 'var(--p)' }}>Б</span> {fmtInt(avg('p'))} · <span style={{ color: 'var(--f)' }}>Ж</span> {fmtInt(avg('f'))} ·{' '}
          <span style={{ color: 'var(--c)' }}>У</span> {fmtInt(avg('c'))}
        </span>
      </div>
    </>
  );
}
