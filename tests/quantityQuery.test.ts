import { test } from 'node:test';
import assert from 'node:assert/strict';
import { amountText, fallbackHint, parseQuantityQuery as p, quantityFor } from '../src/lib/quantityQuery.ts';

test('количество в конце запроса', () => {
  assert.deepEqual(p('whey 30 г'), { text: 'whey', amount: { kind: 'g', value: 30 } });
  assert.deepEqual(p('гречка 150гр'), { text: 'гречка', amount: { kind: 'g', value: 150 } });
  assert.deepEqual(p('яйцо 2 шт'), { text: 'яйцо', amount: { kind: 'piece', value: 2 } });
  assert.deepEqual(p('протеин 1 порция'), { text: 'протеин', amount: { kind: 'portion', value: 1 } });
  assert.deepEqual(p('банан 1,5 шт'), { text: 'банан', amount: { kind: 'piece', value: 1.5 } });
  assert.deepEqual(p('сырок 1 уп.'), { text: 'сырок', amount: { kind: 'pack', value: 1 } });
  assert.deepEqual(p('Овсянка 60 грамм'), { text: 'Овсянка', amount: { kind: 'g', value: 60 } });
  assert.deepEqual(p('whey 30g'), { text: 'whey', amount: { kind: 'g', value: 30 } });
});

test('миллилитры и литры считаются как граммы', () => {
  assert.deepEqual(p('молоко 200 мл'), { text: 'молоко', amount: { kind: 'g', value: 200 } });
  assert.deepEqual(p('кефир 0,5 л'), { text: 'кефир', amount: { kind: 'g', value: 500 } });
  assert.deepEqual(p('рис 0.2 кг'), { text: 'рис', amount: { kind: 'g', value: 200 } });
});

test('количество в начале запроса', () => {
  assert.deepEqual(p('30г whey'), { text: 'whey', amount: { kind: 'g', value: 30 } });
  assert.deepEqual(p('2 шт яйцо'), { text: 'яйцо', amount: { kind: 'piece', value: 2 } });
  assert.deepEqual(p('200 мл молоко'), { text: 'молоко', amount: { kind: 'g', value: 200 } });
});

test('разделители « - », «,», «:»', () => {
  assert.deepEqual(p('творог - 200 г'), { text: 'творог', amount: { kind: 'g', value: 200 } });
  assert.deepEqual(p('творог — 200 г'), { text: 'творог', amount: { kind: 'g', value: 200 } });
  assert.deepEqual(p('творог, 200г'), { text: 'творог', amount: { kind: 'g', value: 200 } });
  assert.deepEqual(p('200 г - творог'), { text: 'творог', amount: { kind: 'g', value: 200 } });
});

test('проценты, числа в названии и слова на «г»/«л» не принимаются за количество', () => {
  assert.deepEqual(p('кефир 1%'), { text: 'кефир 1%' });
  assert.deepEqual(p('молоко 2,5'), { text: 'молоко 2,5' });
  assert.deepEqual(p('2 груши'), { text: '2 груши' });
  assert.deepEqual(p('7 злаков'), { text: '7 злаков' });
  assert.deepEqual(p('кефир 2,5% 200 мл'), { text: 'кефир 2,5%', amount: { kind: 'g', value: 200 } });
  // кроме количества ничего нет — ищем как написано
  assert.deepEqual(p('30 г'), { text: '30 г' });
  // неправдоподобно много
  assert.deepEqual(p('сахар 99999 г'), { text: 'сахар 99999 г' });
});

test('количество для продукта: штуки по весу штуки, иначе граммы с подсказкой', () => {
  const egg = { piece: 55 };
  const flour = {};
  assert.deepEqual(quantityFor(egg, { kind: 'piece', value: 2 }), { q: { unit: 'piece', value: 2 }, fallback: false });
  assert.deepEqual(quantityFor(egg, { kind: 'g', value: 30 }), { q: { unit: 'g', value: 30 }, fallback: false });
  assert.deepEqual(quantityFor(flour, { kind: 'portion', value: 1 }), { q: { unit: 'g', value: 100 }, fallback: true });
  assert.match(fallbackHint({ kind: 'portion', value: 1 }), /порции/);
});

test('подпись количества', () => {
  assert.equal(amountText({ kind: 'g', value: 30 }), '30 г');
  assert.equal(amountText({ kind: 'piece', value: 1.5 }), '1,5 шт');
  assert.equal(amountText({ kind: 'portion', value: 1 }), '1 порция');
  assert.equal(amountText({ kind: 'portion', value: 2 }), '2 порции');
  assert.equal(amountText({ kind: 'pack', value: 1 }), '1 уп.');
});
