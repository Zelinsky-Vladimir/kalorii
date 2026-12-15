import { useState } from 'react';
import type { Entry, Food, Quantity } from '../types';
import { fmt1, fmtKcal } from '../lib/nutrition';
import { QuantityEditor } from './QuantityEditor';
import { Icon, Sheet } from './ui';

function per100Line(x: { kcal: number; p: number; f: number; c: number }) {
  return `На 100 г: ${fmtKcal(x.kcal)} ккал · Б ${fmt1(x.p)} · Ж ${fmt1(x.f)} · У ${fmt1(x.c)}`;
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
            {food.piece ? (
              <>
                <br />1 {food.pieceName ?? 'шт'} ≈ {food.piece} г
              </>
            ) : null}
          </p>
        </div>
        <button className="icon-btn ghost" aria-label="Закрыть" onClick={onClose}>
          <Icon name="close" size={20} />
        </button>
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

export function EditSheet({
  entry,
  onSave,
  onDelete,
  onClose,
}: {
  entry: Entry;
  onSave: (q: Quantity) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState<Quantity>(
    entry.unit === 'piece' && entry.pieces ? { unit: 'piece', value: entry.pieces } : { unit: 'g', value: entry.grams },
  );
  return (
    <Sheet label={`Изменить: ${entry.name}`} onClose={onClose}>
      <div className="sheet-head">
        <div>
          <h2 className="display">{entry.name}</h2>
          <p className="small muted" style={{ marginTop: 4 }}>
            {per100Line(entry)}
          </p>
        </div>
        <button className="icon-btn ghost" aria-label="Закрыть" onClick={onClose}>
          <Icon name="close" size={20} />
        </button>
      </div>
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
