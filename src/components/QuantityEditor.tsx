import { useEffect, useState } from 'react';
import type { Per100, Quantity } from '../types';
import { fmt1, fmtKcal, fmtInt, forGrams, gramsOf, parseNum } from '../lib/nutrition';
import { noGrams, unitCount, unitName, unitWord } from '../lib/portion';

interface Props {
  per100: Per100;
  piece?: number;
  pieceName?: string;
  value: Quantity;
  onChange: (q: Quantity) => void;
  onSubmit?: () => void;
  autoFocus?: boolean;
}

/** Ввод количества (граммы или штуки) с мгновенным пересчётом калорий и БЖУ */
export function QuantityEditor({ per100, piece, pieceName = 'шт', value, onChange, onSubmit, autoFocus }: Props) {
  const isPiece = value.unit === 'piece';
  // продукт «на порцию» без веса: только порции, граммов нет
  const portionsOnly = noGrams(pieceName) && !!piece;
  const name = unitName(pieceName);
  const [text, setText] = useState(String(value.value).replace('.', ','));
  // на телефоне не открываем клавиатуру сама по себе: она закрыла бы полэкрана
  const focusNow = !!autoFocus && matchMedia('(pointer: fine)').matches;

  // если количество поменяли кнопками, обновляем текст в поле
  useEffect(() => {
    if (parseNum(text) !== value.value) setText(String(value.value).replace('.', ','));
  }, [value]);

  const grams = gramsOf(value, piece);
  const t = forGrams(per100, grams);
  const step = isPiece ? 1 : 10;
  const min = isPiece ? 0.5 : 1;
  const set = (v: number) => onChange({ ...value, value: Math.max(min, Math.round(v * 10) / 10) });
  const chips = isPiece ? [0.5, 1, 2, 3] : [50, 100, 150, 200];

  const switchUnit = (unit: 'g' | 'piece') => {
    if (unit === value.unit || !piece) return;
    if (unit === 'piece') onChange({ unit, value: Math.max(0.5, Math.round((grams / piece) * 2) / 2) || 1 });
    else onChange({ unit, value: Math.round(grams) || 100 });
  };

  return (
    <>
      {piece && !portionsOnly ? (
        <div className="seg" role="group" aria-label="Единицы">
          <button type="button" aria-pressed={isPiece} onClick={() => switchUnit('piece')}>
            {name === 'шт' ? 'Штуки' : name[0].toUpperCase() + name.slice(1)} · {fmtInt(piece)} г
          </button>
          <button type="button" aria-pressed={!isPiece} onClick={() => switchUnit('g')}>
            Граммы
          </button>
        </div>
      ) : null}

      <div className="qty">
        <button type="button" className="step" aria-label="Меньше" onClick={() => set(value.value - step)}>
          −
        </button>
        <label>
          <input
            inputMode="decimal"
            enterKeyHint="done"
            aria-label={isPiece ? `Количество, ${name === 'шт' ? 'штук' : unitWord(5, pieceName)}` : 'Количество, грамм'}
            value={text}
            autoFocus={focusNow}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => {
              setText(e.target.value);
              const n = parseNum(e.target.value);
              if (n > 0) onChange({ ...value, value: n });
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                onSubmit?.();
              }
            }}
          />
          <span className="unit">{isPiece ? unitWord(value.value, pieceName) : 'г'}</span>
        </label>
        <button type="button" className="step" aria-label="Больше" onClick={() => set(value.value + step)}>
          +
        </button>
      </div>

      <div className="chips">
        {chips.map((c) => (
          <button type="button" key={c} onClick={() => set(c)}>
            {isPiece ? unitCount(c, pieceName, true) : `${c} г`}
          </button>
        ))}
      </div>

      <div className="result" aria-live="polite">
        <div>
          <div className="small muted">{portionsOnly ? unitCount(value.value, pieceName) : `${fmtInt(grams)} г`}</div>
          <div>
            <span className="display kcal">{fmtKcal(t.kcal)}</span>
            <span className="muted"> ккал</span>
          </div>
        </div>
        <div className="macro-lines">
          <div>
            <span style={{ color: 'var(--p)' }}>●</span> Белки {fmt1(t.p)} г
          </div>
          <div>
            <span style={{ color: 'var(--f)' }}>●</span> Жиры {fmt1(t.f)} г
          </div>
          <div>
            <span style={{ color: 'var(--c)' }}>●</span> Углеводы {fmt1(t.c)} г
          </div>
        </div>
      </div>
    </>
  );
}
