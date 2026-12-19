import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canClearDirty, entryFromRemote, entryToRemote, foodFromRemote, foodToRemote, pullSince, remoteWins } from '../src/lib/syncCore.ts';
import type { CustomFood, Entry } from '../src/types.ts';

const entry: Entry = {
  id: '6f1c1b1e-0000-4000-8000-000000000001',
  date: '2026-12-14',
  foodId: 'egg-chicken',
  name: 'Яйцо куриное',
  kcal: 143,
  p: 12.6,
  f: 9.5,
  c: 0.7,
  grams: 110,
  unit: 'piece',
  pieces: 2,
  pieceGrams: 55,
  pieceName: 'шт',
  created_at: 1000,
  updated_at: 2000,
  deleted_at: null,
  dirty: 1,
};

test('запись: туда и обратно без потерь', () => {
  const back = entryFromRemote({ ...entryToRemote(entry), server_updated_at: '2026-12-14T10:00:00Z' });
  assert.deepEqual(back, { ...entry, dirty: 0 });
});

test('запись в граммах: пустые поля штук', () => {
  const g: Entry = { ...entry, unit: 'g', pieces: undefined, pieceGrams: undefined, pieceName: undefined };
  const r = entryToRemote(g);
  assert.equal(r.pieces, null);
  const back = entryFromRemote(r);
  assert.equal(back.pieces, undefined);
  assert.equal(back.pieceName, undefined);
});

test('числа, пришедшие строками, превращаются в числа', () => {
  const r = { ...entryToRemote(entry), kcal: '143' as unknown as number, updated_at: '2000' as unknown as number };
  const back = entryFromRemote(r);
  assert.equal(back.kcal, 143);
  assert.equal(back.updated_at, 2000);
});

test('свой продукт: туда и обратно', () => {
  const food: CustomFood = { id: 'x', name: 'Батончик', kcal: 303, p: 20, f: 9, c: 35.5, piece: 60, pieceName: 'шт', updated_at: 5, deleted_at: 7, dirty: 1 };
  assert.deepEqual(foodFromRemote(foodToRemote(food)), { ...food, barcode: undefined, dirty: 0 });
});

test('свой продукт со штрих-кодом: туда и обратно', () => {
  const food: CustomFood = { id: 'y', name: 'Йогурт', kcal: 78, p: 2.9, f: 2.5, c: 11.2, piece: 270, pieceName: 'уп.', barcode: '4601234567890', updated_at: 5, deleted_at: null, dirty: 1 };
  const r = foodToRemote(food);
  assert.equal(r.barcode, '4601234567890');
  assert.deepEqual(foodFromRemote(r), { ...food, dirty: 0 });
});

test('свой продукт без штрих-кода: на сервер уходит null, обратно — пусто', () => {
  const food: CustomFood = { id: 'z', name: 'Батончик', kcal: 303, p: 20, f: 9, c: 35, updated_at: 5, deleted_at: null, dirty: 1 };
  const r = foodToRemote(food);
  assert.equal(r.barcode, null);
  assert.equal(foodFromRemote(r).barcode, undefined);
  // строка со старого сервера, где колонки ещё нет
  const { barcode: _, ...old } = r;
  assert.equal(foodFromRemote(old as typeof r).barcode, undefined);
});

test('последнее изменение побеждает', () => {
  assert.equal(remoteWins(undefined, { updated_at: 1 }), true, 'новой записи у нас нет — берём');
  assert.equal(remoteWins({ updated_at: 5 }, { updated_at: 6 }), true, 'на сервере новее');
  assert.equal(remoteWins({ updated_at: 6 }, { updated_at: 5 }), false, 'у нас новее');
  assert.equal(remoteWins({ updated_at: 5 }, { updated_at: 5 }), false, 'одинаково — оставляем своё');
});

test('удаление тоже побеждает по времени', () => {
  const local = { ...entry, updated_at: 3000 };
  const remoteDeleted = { ...entryToRemote(entry), updated_at: 4000, deleted_at: 4000 };
  assert.equal(remoteWins(local, remoteDeleted), true);
  assert.equal(entryFromRemote(remoteDeleted).deleted_at, 4000);
});

test('отметку «не отправлено» снимаем, только если запись не меняли во время отправки', () => {
  assert.equal(canClearDirty({ updated_at: 10 }, { updated_at: 10 }), true);
  assert.equal(canClearDirty({ updated_at: 11 }, { updated_at: 10 }), false);
  assert.equal(canClearDirty(undefined, { updated_at: 10 }), false);
});

test('докачка с запасом 2 минуты', () => {
  assert.equal(pullSince(undefined), '1970-01-01T00:00:00Z');
  assert.equal(pullSince('2026-12-14T10:02:00.000Z'), '2026-12-14T10:00:00.000Z');
});

test('отметка «добавил сам / из Open Food Facts» на сервер не уходит (колонки там нет)', () => {
  const food: CustomFood = { id: 'o', name: 'Сырники', kcal: 220, p: 15, f: 9, c: 18, origin: 'user', updated_at: 5, deleted_at: null, dirty: 1 };
  assert.equal('origin' in foodToRemote(food), false);
});

test('продукт «на порцию» без веса: метка доходит до другого устройства как есть', async () => {
  const { PORTION_ONLY, PORTION_WEIGHED, portionToStored } = await import('../src/lib/portion.ts');
  const base = { updated_at: 5, deleted_at: null, dirty: 1 as const };
  const only: CustomFood = { id: 'f1', name: 'Шаурма', ...portionToStored({ kcal: 550, p: 49, f: 16, c: 55 }), ...base };
  const r = foodToRemote(only);
  assert.equal(r.piece, 100);
  assert.equal(r.piece_name, PORTION_ONLY);
  assert.deepEqual(foodFromRemote(JSON.parse(JSON.stringify(r))), { ...only, barcode: undefined, dirty: 0 });

  const weighed: CustomFood = { id: 'f2', name: 'Шаурма', ...portionToStored({ kcal: 550, p: 49, f: 16, c: 55 }, 350), ...base };
  // numeric из Postgres приходит строкой
  const wr = { ...foodToRemote(weighed), kcal: String(weighed.kcal) as unknown as number, piece: '350' as unknown as number };
  const back = foodFromRemote(wr);
  assert.equal(back.pieceName, PORTION_WEIGHED);
  assert.equal(back.piece, 350);
  assert.equal(Math.round((back.kcal * back.piece!) / 100), 550);

  const e: Entry = { ...entry, unit: 'piece', pieces: 2, pieceGrams: 100, pieceName: PORTION_ONLY, grams: 200 };
  assert.equal(entryFromRemote(entryToRemote(e)).pieceName, PORTION_ONLY);
});

test('избранное: туда и обратно; убранное — с отметкой удаления', async () => {
  const { favFromRemote, favToRemote } = await import('../src/lib/syncCore.ts');
  const fav = { id: 'egg-chicken', name: 'Яйцо куриное', updated_at: 7, deleted_at: null, dirty: 1 as const };
  const r = favToRemote(fav);
  assert.deepEqual(r, { food_id: 'egg-chicken', name: 'Яйцо куриное', updated_at: 7, deleted_at: null });
  assert.deepEqual(favFromRemote({ ...r, updated_at: '7' as unknown as number, server_updated_at: 'x' }), { ...fav, dirty: 0 });
  assert.equal(favFromRemote({ ...r, deleted_at: 9 }).deleted_at, 9);
});

test('нет таблицы избранного на сервере — узнаём по ошибке', async () => {
  const { isMissingTable } = await import('../src/lib/syncCore.ts');
  assert.ok(isMissingTable({ code: 'PGRST205', message: "Could not find the table 'public.favorites' in the schema cache" }));
  assert.ok(isMissingTable({ code: '42P01', message: 'relation "public.favorites" does not exist' }));
  assert.equal(isMissingTable({ code: '23505', message: 'duplicate key' }), false);
  assert.equal(isMissingTable(new TypeError('Failed to fetch')), false);
});
