import { useEffect, useState } from 'react';
import type { CustomFood } from '../types';
import { saveCustomFood, softDeleteCustomFood, useCustomFoods } from '../lib/data';
import { fmt1, fmtInt, fmtKcal, kcalFromMacros, parseNum } from '../lib/nutrition';
import { normalizeBarcode } from '../lib/barcode';
import { Icon } from '../components/ui';
import { FoodThumb } from '../components/FoodThumb';

interface Form {
  name: string;
  p: string;
  f: string;
  c: string;
  kcal: string;
  piece: string;
  barcode: string;
  /** как называется «штука»: шт или уп. (не редактируется) */
  pieceName: string;
}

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

const EMPTY: Form = { name: '', p: '', f: '', c: '', kcal: '', piece: '', barcode: '', pieceName: '' };
const toStr = (n?: number) => (n == null ? '' : String(n).replace('.', ','));
const fromDraft = (d?: ProductDraft): Form => ({
  name: d?.name ?? '',
  p: toStr(d?.p),
  f: toStr(d?.f),
  c: toStr(d?.c),
  kcal: toStr(d?.kcal),
  piece: toStr(d?.piece),
  barcode: d?.barcode ?? '',
  pieceName: d?.pieceName ?? '',
});

export function Products({
  draft,
  onSaved,
  onDeleted,
}: {
  draft?: ProductDraft;
  onSaved: (food: CustomFood, isNew: boolean) => void;
  onDeleted: (food: CustomFood) => void;
}) {
  const list = [...useCustomFoods()].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<Form>(() => fromDraft(draft));
  const [note, setNote] = useState(draft?.note);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!draft) return;
    setForm(fromDraft(draft));
    setNote(draft.note);
    setEditId(null);
    setError('');
  }, [draft]);

  const num = (s: string) => (s.trim() === '' ? 0 : parseNum(s));
  const p = num(form.p);
  const f = num(form.f);
  const c = num(form.c);
  const autoKcal = kcalFromMacros(p || 0, f || 0, c || 0);
  const kcalEntered = form.kcal.trim() !== '';

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const kcal = kcalEntered ? parseNum(form.kcal) : autoKcal;
    const piece = form.piece.trim() ? parseNum(form.piece) : undefined;
    if (!form.name.trim()) return setError('Введите название');
    if ([p, f, c, kcal].some((x) => !Number.isFinite(x) || x < 0)) return setError('Проверьте числа: только цифры, можно с запятой');
    if (kcal <= 0) return setError('Укажите калории или хотя бы одно из Б/Ж/У');
    if (piece !== undefined && !(piece > 0)) return setError('Вес штуки должен быть больше нуля');
    if (p + f + c > 100.5) return setError('Б + Ж + У на 100 г не может быть больше 100 г');
    const barcode = form.barcode.trim() ? normalizeBarcode(form.barcode) : undefined;
    if (barcode === null) return setError('В штрих-коде 8 или 13 цифр — проверьте его или оставьте поле пустым');
    setError('');
    const saved = await saveCustomFood(
      {
        name: form.name.trim(),
        kcal: Math.round(kcal),
        p,
        f,
        c,
        piece,
        pieceName: piece ? form.pieceName || 'шт' : undefined,
        barcode,
      },
      editId ?? undefined,
    );
    onSaved(saved, !editId);
    setEditId(null);
    setForm(EMPTY);
    setNote(undefined);
  };

  const startEdit = (x: CustomFood) => {
    setEditId(x.id);
    setForm({
      name: x.name,
      p: toStr(x.p),
      f: toStr(x.f),
      c: toStr(x.c),
      kcal: toStr(x.kcal),
      piece: toStr(x.piece),
      barcode: x.barcode ?? '',
      pieceName: x.pieceName ?? '',
    });
    setNote(undefined);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <>
      <h1 className="display screen-title">{editId ? 'Изменить продукт' : 'Свой продукт'}</h1>
      <form className="prod-form" onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {note && (
          <div className="card form-note" role="status">
            <span className="ic">
              <Icon name="barcode" size={20} />
            </span>
            <p>{note}</p>
          </div>
        )}
        <label className="field">
          Название
          <input className="input" value={form.name} onChange={set('name')} placeholder="Например, батончик протеиновый" />
        </label>
        <div style={{ fontSize: 15, fontWeight: 700 }}>На 100 г, как на этикетке</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
          <label className="field">
            <span>
              <span style={{ color: 'var(--p)' }}>●</span> Белки, г
            </span>
            <input className="input" inputMode="decimal" value={form.p} onChange={set('p')} placeholder="0" />
          </label>
          <label className="field">
            <span>
              <span style={{ color: 'var(--f)' }}>●</span> Жиры, г
            </span>
            <input className="input" inputMode="decimal" value={form.f} onChange={set('f')} placeholder="0" />
          </label>
          <label className="field">
            <span>
              <span style={{ color: 'var(--c)' }}>●</span> Углеводы, г
            </span>
            <input className="input" inputMode="decimal" value={form.c} onChange={set('c')} placeholder="0" />
          </label>
          <label className="field">
            Калории, ккал
            <input
              className="input"
              inputMode="decimal"
              value={form.kcal}
              onChange={set('kcal')}
              placeholder={autoKcal > 0 ? `${fmtKcal(autoKcal)} (по БЖУ)` : 'необязательно'}
              style={{ borderStyle: kcalEntered ? 'solid' : 'dashed' }}
            />
          </label>
        </div>
        {!kcalEntered && (
          <p className="card small muted" style={{ padding: '10px 12px', borderRadius: 12, lineHeight: '18px' }}>
            Калорий нет на этикетке? Посчитаем сами: Б×4 + Ж×9 + У×4 ={' '}
            <b style={{ color: 'var(--acc-text)' }}>{fmtKcal(autoKcal)} ккал</b>
          </p>
        )}
        <label className="field">
          Вес одной штуки, г (необязательно)
          <input className="input" inputMode="decimal" value={form.piece} onChange={set('piece')} placeholder="Например, 60" />
        </label>
        <label className="field">
          Штрих-код (необязательно)
          <input
            className="input"
            inputMode="numeric"
            autoComplete="off"
            value={form.barcode}
            onChange={set('barcode')}
            placeholder="Цифры под полосками на упаковке"
            style={{ letterSpacing: form.barcode ? 0.5 : undefined }}
          />
        </label>
        {error && (
          <p role="alert" style={{ color: 'var(--danger)', fontSize: 14 }}>
            {error}
          </p>
        )}
        <button className="btn btn-primary btn-lg btn-block" type="submit">
          {editId ? 'Сохранить изменения' : 'Сохранить продукт'}
        </button>
        {editId && (
          <button
            type="button"
            className="btn btn-outline btn-block"
            onClick={() => {
              setEditId(null);
              setForm(EMPTY);
              setNote(undefined);
            }}
          >
            Отмена
          </button>
        )}
      </form>

      <div className="section-head prod-list-head">
        <h2>Мои продукты</h2>
        <span className="small muted">{list.length || ''}</span>
      </div>
      <div className="list prod-list">
        {list.length === 0 && <div className="empty">Здесь будут продукты, которые вы добавите сами.</div>}
        {list.map((x) => (
          <div className="row" key={x.id}>
            <FoodThumb food={x} />
            <span className="row-main">
              <span className="row-title">{x.name}</span>
              <span className="small muted">
                {fmtKcal(x.kcal)} ккал · Б {fmt1(x.p)} · Ж {fmt1(x.f)} · У {fmt1(x.c)}
                {x.piece ? ` · 1 ${x.pieceName ?? 'шт'} = ${fmtInt(x.piece)} г` : ''}
              </span>
            </span>
            <button className="icon-btn ghost" aria-label={`Изменить ${x.name}`} onClick={() => startEdit(x)}>
              <Icon name="pencil" size={20} />
            </button>
            <button
              className="icon-btn ghost"
              aria-label={`Удалить ${x.name}`}
              onClick={async () => {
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
