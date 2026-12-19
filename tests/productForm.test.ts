import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoKcal, checkProductForm, formFromFood, isOwnFood, parseAmount } from '../src/lib/productForm.ts';

const form = (v: Partial<{ name: string; kcal: string; p: string; f: string; c: string }>) => ({
  name: 'Сырники',
  kcal: '',
  p: '',
  f: '',
  c: '',
  ...v,
});

test('числа: запятая и точка, пробелы, пусто', () => {
  assert.equal(parseAmount('12,5'), 12.5);
  assert.equal(parseAmount('12.5'), 12.5);
  assert.equal(parseAmount(' 1 200 '), 1200);
  assert.equal(parseAmount(',5'), 0.5);
  assert.equal(parseAmount('0'), 0);
  assert.equal(parseAmount(''), null);
  assert.equal(parseAmount('   '), null);
  assert.ok(Number.isNaN(parseAmount('12abc')));
  assert.ok(Number.isNaN(parseAmount('-5')));
  assert.ok(Number.isNaN(parseAmount('1,2,3')));
  assert.ok(Number.isNaN(parseAmount(',')));
});

test('всё заполнено — сохраняем как ввели', () => {
  const r = checkProductForm(form({ name: '  Сырники   мамины ', kcal: '220,4', p: '15', f: '9,5', c: '18' }));
  assert.deepEqual(r, { ok: true, data: { name: 'Сырники мамины', kcal: 220, p: 15, f: 9.5, c: 18 }, kcalAuto: false });
});

test('калории пустые — считаем по БЖУ (4/9/4) и честно отмечаем это', () => {
  const v = form({ p: '10', f: '5', c: '20' });
  assert.equal(autoKcal(v), 165);
  const r = checkProductForm(v);
  assert.ok(r.ok);
  assert.equal(r.data.kcal, 165);
  assert.equal(r.kcalAuto, true);
});

test('только калории — БЖУ считаются нулями', () => {
  const r = checkProductForm(form({ kcal: '52' }));
  assert.ok(r.ok);
  assert.deepEqual(r.data, { name: 'Сырники', kcal: 52, p: 0, f: 0, c: 0 });
});

test('ноль калорий можно, если его вписали (вода, чай)', () => {
  const r = checkProductForm(form({ kcal: '0' }));
  assert.ok(r.ok);
  assert.equal(r.data.kcal, 0);
});

test('ошибки — короткие и с полем, куда поставить курсор', () => {
  const err = (v: Parameters<typeof form>[0]) => {
    const r = checkProductForm(form(v));
    assert.equal(r.ok, false);
    return r.ok ? null : { field: r.field, message: r.message };
  };
  assert.deepEqual(err({ name: '  ', kcal: '100' }), { field: 'name', message: 'Введите название' });
  assert.deepEqual(err({}), { field: 'kcal', message: 'Укажите калории или БЖУ' });
  assert.equal(err({ kcal: 'abc' })?.field, 'kcal');
  assert.equal(err({ kcal: '1000' })?.field, 'kcal');
  assert.equal(err({ kcal: '100', f: '1о' })?.field, 'f');
  assert.equal(err({ kcal: '100', c: '120' })?.field, 'c');
  assert.deepEqual(err({ p: '50', f: '40', c: '20' }), { field: 'p', message: 'Б + Ж + У вместе больше 100 г — проверьте' });
});

test('в форму — с запятой', () => {
  assert.deepEqual(formFromFood({ name: 'Йогурт', kcal: 60, p: 4.5, f: 1.5, c: 7 }), {
    name: 'Йогурт',
    kcal: '60',
    p: '4,5',
    f: '1,5',
    c: '7',
  });
  assert.deepEqual(formFromFood({}), { name: '', kcal: '', p: '', f: '', c: '' });
});

test('«Мои продукты»: только добавленные самим', () => {
  assert.equal(isOwnFood({ origin: 'user' }), true);
  assert.equal(isOwnFood({ origin: 'user', barcode: '4600000000000' }), true); // сканер → ввёл сам
  assert.equal(isOwnFood({ origin: 'off', barcode: '4600000000000' }), false); // выбор в «В мире» / скан
  // старые продукты без отметки: без штрих-кода — свои, со штрих-кодом — из Open Food Facts
  assert.equal(isOwnFood({}), true);
  assert.equal(isOwnFood({ barcode: '4600000000000' }), false);
});
