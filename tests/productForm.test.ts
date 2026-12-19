import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoKcal, checkProductForm, formFromFood, formModeOf, isOwnFood, parseAmount } from '../src/lib/productForm.ts';
import { PORTION_ONLY, PORTION_WEIGHED } from '../src/lib/portion.ts';

const form = (v: Partial<{ name: string; kcal: string; p: string; f: string; c: string; weight: string }>) => ({
  name: 'Шаурма',
  kcal: '',
  p: '',
  f: '',
  c: '',
  weight: '',
  ...v,
});

test('числа: запятая и точка, пробелы, лишние символы не мешают', () => {
  assert.equal(parseAmount('12,5'), 12.5);
  assert.equal(parseAmount('12.5'), 12.5);
  assert.equal(parseAmount(' 1 200 '), 1200);
  assert.equal(parseAmount(',5'), 0.5);
  assert.equal(parseAmount('0'), 0);
  assert.equal(parseAmount('55 г'), 55);
  assert.equal(parseAmount('12abc'), 12);
  assert.equal(parseAmount('-5'), 5);
  assert.equal(parseAmount('1,2,3'), 1.23);
  assert.equal(parseAmount(''), null);
  assert.equal(parseAmount('   '), null);
  assert.equal(parseAmount(','), null);
  assert.equal(parseAmount('абв'), null);
});

test('шаурма целиком без веса: сохраняется как ввели, никаких ограничений', () => {
  const r = checkProductForm(form({ kcal: '550', p: '49', f: '16', c: '55' }));
  assert.deepEqual(r, {
    ok: true,
    data: { name: 'Шаурма', kcal: 550, p: 49, f: 16, c: 55, piece: 100, pieceName: PORTION_ONLY },
    kcalAuto: false,
  });
});

test('шаурма с весом 350 г: на 100 г пересчитано, в форме — снова как ввели', () => {
  const r = checkProductForm(form({ kcal: '550', p: '49', f: '16', c: '55', weight: '350' }));
  assert.ok(r.ok);
  assert.equal(r.data.piece, 350);
  assert.equal(r.data.pieceName, PORTION_WEIGHED);
  assert.equal(Math.round(r.data.kcal), 157);
  assert.equal(Math.round(r.data.p * 10) / 10, 14);
  assert.deepEqual(formFromFood(r.data), { name: 'Шаурма', kcal: '550', p: '49', f: '16', c: '55', weight: '350' });
});

test('без дрейфа: неудобные числа и много пересохранений подряд', () => {
  let v = form({ kcal: '333,3', p: '12,7', f: '9,1', c: '41,9', weight: '287' });
  for (let i = 0; i < 20; i++) {
    const r = checkProductForm(v);
    assert.ok(r.ok);
    v = formFromFood(r.data);
  }
  assert.deepEqual(v, form({ kcal: '333,3', p: '12,7', f: '9,1', c: '41,9', weight: '287' }));
});

test('вес добавили или убрали потом — значения на порцию те же', () => {
  const noW = checkProductForm(form({ kcal: '550', p: '49', f: '16', c: '55' }));
  assert.ok(noW.ok);
  const added = checkProductForm({ ...formFromFood(noW.data), weight: '350' });
  assert.ok(added.ok);
  assert.equal(added.data.piece, 350);
  assert.equal(formFromFood(added.data).kcal, '550');
  const removed = checkProductForm({ ...formFromFood(added.data), weight: '' });
  assert.ok(removed.ok);
  assert.deepEqual(removed.data, noW.data);
});

test('пусто — значит 0; калории пустые — считаем по БЖУ (4/9/4)', () => {
  const v = form({ p: '10', f: '5', c: '20' });
  assert.equal(autoKcal(v), 165);
  const r = checkProductForm(v);
  assert.ok(r.ok);
  assert.equal(r.data.kcal, 165);
  assert.equal(r.kcalAuto, true);
  const zero = checkProductForm(form({}));
  assert.ok(zero.ok);
  assert.equal(zero.data.kcal, 0);
  assert.equal(zero.data.p, 0);
});

test('нет проверок «не больше 100 г» и сумм: большие числа можно', () => {
  const r = checkProductForm(form({ kcal: '2500', p: '150', f: '120', c: '300' }));
  assert.ok(r.ok);
  assert.equal(r.data.kcal, 2500);
});

test('единственная ошибка — пустое название', () => {
  const r = checkProductForm(form({ name: '   ', kcal: '100' }));
  assert.deepEqual(r, { ok: false, field: 'name', message: 'Введите название' });
  const ok = checkProductForm(form({ name: '  Сырники   мамины ' }));
  assert.ok(ok.ok);
  assert.equal(ok.data.name, 'Сырники мамины');
});

test('режим «на 100 г»: старые продукты и сканер — значения как есть, без порции', () => {
  const r = checkProductForm(form({ name: 'Йогурт', kcal: '60', p: '4,5', f: '1,5', c: '7', weight: '999' }), 'per100');
  assert.deepEqual(r, { ok: true, data: { name: 'Йогурт', kcal: 60, p: 4.5, f: 1.5, c: 7 }, kcalAuto: false });
});

test('в каком режиме открыть форму', () => {
  assert.equal(formModeOf({}, true), 'portion'); // новый продукт
  assert.equal(formModeOf({ name: 'Плов' }, true), 'portion'); // из поиска «Создать свой продукт»
  assert.equal(formModeOf({ barcode: '4600000000000' }, true), 'per100'); // сканер: как на этикетке
  assert.equal(formModeOf({ name: 'Йогурт', kcal: 60 }, false), 'per100'); // сохранённый раньше на 100 г
  assert.equal(formModeOf({ name: 'Йогурт', piece: 125, pieceName: 'уп.' }, false), 'per100');
  assert.equal(formModeOf({ piece: 100, pieceName: PORTION_ONLY }, false), 'portion');
  assert.equal(formModeOf({ piece: 350, pieceName: PORTION_WEIGHED }, false), 'portion');
  assert.equal(formModeOf({ piece: 30, pieceName: 'порция' }, false), 'per100'); // порция из Open Food Facts
});

test('в форму — с запятой; старый продукт — его значения на 100 г', () => {
  assert.deepEqual(formFromFood({ name: 'Йогурт', kcal: 60, p: 4.5, f: 1.5, c: 7 }), {
    name: 'Йогурт',
    kcal: '60',
    p: '4,5',
    f: '1,5',
    c: '7',
    weight: '',
  });
  assert.deepEqual(formFromFood({}), { name: '', kcal: '', p: '', f: '', c: '', weight: '' });
});

test('«Мои продукты»: только добавленные самим', () => {
  assert.equal(isOwnFood({ origin: 'user' }), true);
  assert.equal(isOwnFood({ origin: 'user', barcode: '4600000000000' }), true); // сканер → ввёл сам
  assert.equal(isOwnFood({ origin: 'off', barcode: '4600000000000' }), false); // выбор в «В мире» / скан
  // старые продукты без отметки: без штрих-кода — свои, со штрих-кодом — из Open Food Facts
  assert.equal(isOwnFood({}), true);
  assert.equal(isOwnFood({ barcode: '4600000000000' }), false);
});
