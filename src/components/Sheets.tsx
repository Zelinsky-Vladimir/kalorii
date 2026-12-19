import { useState } from 'react';
import type { Entry, Food, Quantity } from '../types';
import { fmt1, fmtInt, fmtKcal } from '../lib/nutrition';
import { portionKind, storedToPortion, unitName } from '../lib/portion';
import { QuantityEditor } from './QuantityEditor';
import { Icon, Sheet, StarButton } from './ui';
import { canFavorite, toggleFavorite, useFavoriteIds } from '../lib/data';

type Line = { kcal: number; p: number; f: number; c: number; piece?: number; pieceName?: string };

/** «На 100 г: …», а у продукта «на порцию» — «1 порция: …» (с весом — «1 порция, 350 г: …») */
function per100Line(x: Line) {
  const kind = portionKind(x.pieceName);
  const v = kind ? storedToPortion(x) : x;
  const head = kind === 'weighed' && x.piece ? `1 порция, ${fmtInt(x.piece)} г` : kind ? '1 порция' : 'На 100 г';
  return `${head}: ${fmtKcal(v.kcal)} ккал · Б ${fmt1(v.p)} · Ж ${fmt1(v.f)} · У ${fmt1(v.c)}`;
}

export function AddSheet({
  food,
  initial,
  barcode,
  note,
  onAdd,
  onClose,
}: {
  food: Food;
  initial: Quantity;
  /** открыто сканером: показать штрих-код */
  barcode?: string;
  /** пояснение под названием, например «сохранили в Мои продукты» */
  note?: string;
  onAdd: (q: Quantity) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState<Quantity>(initial);
  const favs = useFavoriteIds();
  return (
    <Sheet label={`Добавить: ${food.name}`} onClose={onClose}>
      <div className="sheet-head">
        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          {barcode && (
            <span className="scan-chip" style={{ marginBottom: 6 }}>
              <Icon name="barcode" size={16} /> {barcode}
            </span>
          )}
          <h2 className="display">{food.name}</h2>
          <p className="small muted" style={{ marginTop: 4, lineHeight: '18px' }}>
            {per100Line(food)}
            {food.piece && !portionKind(food.pieceName) ? (
              <>
                <br />1 {unitName(food.pieceName)} ≈ {food.piece} г
              </>
            ) : null}
          </p>
        </div>
        <div className="sheet-tools">
          {canFavorite(food) && <StarButton on={favs.has(food.id)} name={food.name} onToggle={() => toggleFavorite(food)} />}
          <button className="icon-btn ghost" aria-label="Закрыть" onClick={onClose}>
            <Icon name="close" size={20} />
          </button>
        </div>
      </div>
      {note && (
        <p className="sheet-note">
          <Icon name="check" size={18} stroke={2.4} /> {note}
        </p>
      )}
      <QuantityEditor
        per100={food}
        piece={food.piece}
        pieceName={food.pieceName}
        value={q}
        onChange={setQ}
        onSubmit={() => onAdd(q)}
        autoFocus
      />
      <button className="btn btn-primary btn-lg btn-block" onClick={() => onAdd(q)}>
        Добавить в дневник
      </button>
    </Sheet>
  );
}

/** Количество из записи дневника */
export const entryQuantity = (entry: Entry): Quantity =>
  entry.unit === 'piece' && entry.pieces ? { unit: 'piece', value: entry.pieces } : { unit: 'g', value: entry.grams };

export function EditSheet({
  entry,
  onSave,
  onDelete,
  onRepeat,
  onClose,
}: {
  entry: Entry;
  onSave: (q: Quantity) => void;
  onDelete: () => void;
  /** «Добавить ещё раз»: открыть добавление этого продукта с этим количеством (новая запись) */
  onRepeat: (q: Quantity) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState<Quantity>(() => entryQuantity(entry));
  const favs = useFavoriteIds();
  const food = entry.foodId ? { id: entry.foodId, name: entry.name } : null;
  return (
    <Sheet label={`Изменить: ${entry.name}`} onClose={onClose}>
      <div className="sheet-head">
        <div>
          <h2 className="display">{entry.name}</h2>
          <p className="small muted" style={{ marginTop: 4 }}>
            {per100Line({ ...entry, piece: entry.pieceGrams })}
          </p>
        </div>
        <div className="sheet-tools">
          {food && canFavorite(food) && <StarButton on={favs.has(food.id)} name={food.name} onToggle={() => toggleFavorite(food)} />}
          <button className="icon-btn ghost" aria-label="Закрыть" onClick={onClose}>
            <Icon name="close" size={20} />
          </button>
        </div>
      </div>
      <button className="btn btn-accent-soft btn-block repeat-btn" onClick={() => onRepeat(entryQuantity(entry))}>
        <Icon name="plus" size={20} stroke={2.4} /> Добавить ещё раз
      </button>
      <div className="sheet-sep small muted">или изменить эту запись</div>
      <QuantityEditor
        per100={entry}
        piece={entry.pieceGrams}
        pieceName={entry.pieceName}
        value={q}
        onChange={setQ}
        onSubmit={() => onSave(q)}
        autoFocus
      />
      <button className="btn btn-primary btn-lg btn-block" onClick={() => onSave(q)}>
        Сохранить
      </button>
      <button className="btn btn-danger btn-block" onClick={onDelete}>
        <Icon name="trash" size={20} /> Удалить запись
      </button>
    </Sheet>
  );
}
