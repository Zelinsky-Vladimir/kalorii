import { useEffect, useRef, useState } from 'react';
import type { CustomFood } from '../types';
import { saveCustomFood, softDeleteCustomFood, useCustomFoods } from '../lib/data';
import { fmt1, fmtKcal } from '../lib/nutrition';
import {
  autoKcal,
  checkProductForm,
  EMPTY_FORM,
  formFromFood,
  isOwnFood,
  type ProductField,
  type ProductFormValues,
} from '../lib/productForm';
import { Icon } from '../components/ui';

/** Заготовка для формы: из поиска (название) или сканера (штрих-код и что удалось узнать) */
export interface ProductDraft {
  name?: string;
  kcal?: number;
  p?: number;
  f?: number;
  c?: number;
  piece?: number;
  pieceName?: string;
  barcode?: string;
  /** пояснение над формой */
  note?: string;
}

/**
 * Поля, которых в форме нет, но которые у продукта могут быть: штрих-код со сканера, вес штуки или упаковки.
 * Сохраняются как были — при изменении продукта они не теряются.
 */
type Hidden = Pick<CustomFood, 'piece' | 'pieceName' | 'barcode'>;

const hiddenOf = (x?: Hidden): Hidden => ({
  piece: x?.piece,
  pieceName: x?.piece ? x.pieceName : undefined,
  barcode: x?.barcode || undefined,
});

const MACROS = [
  { key: 'p', label: 'Белки', color: 'var(--p)' },
  { key: 'f', label: 'Жиры', color: 'var(--f)' },
  { key: 'c', label: 'Углеводы', color: 'var(--c)' },
] as const;

export function Products({
  draft,
  onSaved,
  onDeleted,
}: {
  draft?: ProductDraft;
  onSaved: (food: CustomFood, isNew: boolean) => void;
  onDeleted: (food: CustomFood) => void;
}) {
  // во вкладке — только то, что человек добавил сам (найденное в поиске и по штрих-коду есть в поиске)
  const list = useCustomFoods()
    .filter(isOwnFood)
    .sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<ProductFormValues>(() => formFromFood(draft ?? {}));
  const [hidden, setHidden] = useState<Hidden>(() => hiddenOf(draft));
  const [note, setNote] = useState(draft?.note);
  const [error, setError] = useState<{ field: ProductField; message: string } | null>(null);
  const refs = useRef<Partial<Record<ProductField, HTMLInputElement | null>>>({});

  useEffect(() => {
    if (!draft) return;
    setForm(formFromFood(draft));
    setHidden(hiddenOf(draft));
    setNote(draft.note);
    setEditId(null);
    setError(null);
    // со сканера название обычно уже есть — курсор сразу в первое пустое поле
    const first = (['name', 'kcal', 'p', 'f', 'c'] as const).find((k) => !formFromFood(draft)[k]) ?? 'name';
    requestAnimationFrame(() => refs.current[first]?.focus({ preventScroll: true }));
  }, [draft]);

  const auto = autoKcal(form);
  const kcalEmpty = form.kcal.trim() === '';

  const set = (k: ProductField) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm({ ...form, [k]: e.target.value });
    if (error && (error.field === k || (error.field === 'kcal' && k !== 'name'))) setError(null);
  };

  const reset = () => {
    setEditId(null);
    setForm(EMPTY_FORM);
    setHidden({});
    setNote(undefined);
    setError(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = checkProductForm(form);
    if (!r.ok) {
      setError({ field: r.field, message: r.message });
      refs.current[r.field]?.focus();
      return;
    }
    setError(null);
    const saved = await saveCustomFood({ ...r.data, ...hidden, origin: 'user' }, editId ?? undefined);
    onSaved(saved, !editId);
    reset();
  };

  const startEdit = (x: CustomFood) => {
    setEditId(x.id);
    setForm(formFromFood(x));
    setHidden(hiddenOf(x));
    setNote(undefined);
    setError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    refs.current.name?.focus({ preventScroll: true });
  };

  const errFor = (k: ProductField) => (error?.field === k ? error.message : '');
  const numInput = (k: ProductField, unit: string, placeholder: string) => (
    <span className="pf-num">
      <input
        id={`pf-${k}`}
        ref={(el) => {
          refs.current[k] = el;
        }}
        className="input"
        inputMode="decimal"
        autoComplete="off"
        enterKeyHint="done"
        value={form[k]}
        onChange={set(k)}
        placeholder={placeholder}
        aria-invalid={!!errFor(k) || undefined}
        aria-describedby={errFor(k) ? 'pf-err' : undefined}
      />
      <span className="pf-unit" aria-hidden="true">
        {unit}
      </span>
    </span>
  );

  return (
    <>
      <h1 className="display screen-title">{editId ? 'Изменить продукт' : 'Свой продукт'}</h1>
      <form className="card prod-form" onSubmit={submit} noValidate>
        {note && (
          <div className="form-note" role="status">
            <span className="ic">
              <Icon name="barcode" size={20} />
            </span>
            <p>{note}</p>
          </div>
        )}
        <label className="field pf-field" htmlFor="pf-name">
          Название
          <input
            id="pf-name"
            ref={(el) => {
              refs.current.name = el;
            }}
            className="input pf-name"
            autoComplete="off"
            enterKeyHint="done"
            value={form.name}
            onChange={set('name')}
            placeholder="Например, сырники мамины"
            aria-invalid={!!errFor('name') || undefined}
            aria-describedby={errFor('name') ? 'pf-err' : undefined}
          />
          {errFor('name') && <FieldError text={errFor('name')} />}
        </label>

        <div className="pf-per">
          <b>На 100 г</b>
          <span className="small muted">как на этикетке</span>
        </div>

        <label className="field pf-field" htmlFor="pf-kcal">
          Калории
          {numInput('kcal', 'ккал', auto > 0 ? String(auto) : '0')}
          {errFor('kcal') ? (
            <FieldError text={errFor('kcal')} />
          ) : (
            kcalEmpty &&
            auto > 0 && (
              <span className="pf-hint">
                Посчитаем по БЖУ: <b>{fmtKcal(auto)} ккал</b>
              </span>
            )
          )}
        </label>

        <div className="pf-macros">
          {MACROS.map((m) => (
            <label key={m.key} className="field pf-field" htmlFor={`pf-${m.key}`}>
              <span className="nw">
                <span style={{ color: m.color }}>●</span> {m.label}
              </span>
              {numInput(m.key, 'г', '0')}
            </label>
          ))}
        </div>
        {(['p', 'f', 'c'] as const).some((k) => errFor(k)) && <FieldError text={error!.message} />}

        <div className="pf-actions">
          <button className="btn btn-primary btn-lg btn-block" type="submit">
            {editId ? 'Сохранить изменения' : 'Сохранить продукт'}
          </button>
          {editId && (
            <button type="button" className="btn btn-outline btn-block" onClick={reset}>
              Отмена
            </button>
          )}
        </div>
      </form>

      <div className="section-head prod-list-head">
        <h2>Мои продукты</h2>
        <span className="small muted">{list.length || ''}</span>
      </div>
      <div className="list prod-list">
        {list.length === 0 && (
          <div className="empty prod-empty">
            <p>Здесь только продукты, которые вы добавили сами. Нужны лишь калории и БЖУ.</p>
            <button
              className="btn btn-outline"
              onClick={() => {
                reset();
                window.scrollTo({ top: 0, behavior: 'smooth' });
                refs.current.name?.focus({ preventScroll: true });
              }}
            >
              <Icon name="plus" size={18} />
              Добавить продукт
            </button>
          </div>
        )}
        {list.map((x) => (
          <div className={`row${editId === x.id ? ' selected' : ''}`} key={x.id}>
            <span className="row-main">
              <span className="row-title">{x.name}</span>
              <span className="small muted">
                {fmtKcal(x.kcal)} ккал · Б {fmt1(x.p)} · Ж {fmt1(x.f)} · У {fmt1(x.c)}
              </span>
            </span>
            <button className="icon-btn ghost" aria-label={`Изменить ${x.name}`} title="Изменить" onClick={() => startEdit(x)}>
              <Icon name="pencil" size={20} />
            </button>
            <button
              className="icon-btn ghost"
              aria-label={`Удалить ${x.name}`}
              title="Удалить"
              onClick={async () => {
                if (editId === x.id) reset();
                await softDeleteCustomFood(x.id);
                onDeleted(x);
              }}
            >
              <Icon name="trash" size={20} />
            </button>
          </div>
        ))}
      </div>
    </>
  );
}

function FieldError({ text }: { text: string }) {
  return (
    <span id="pf-err" className="pf-err" role="alert">
      {text}
    </span>
  );
}
