import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex, search, stemRu } from '../src/lib/search.ts';
import type { Food } from '../src/types.ts';

const f = (id: string, name: string, aliases?: string[]): Food => ({ id, name, kcal: 100, p: 1, f: 1, c: 1, aliases });

const foods: Food[] = [
  f('egg', 'Яйцо куриное'),
  f('egg-q', 'Яйцо перепелиное'),
  f('omelet', 'Омлет из яиц с молоком'),
  f('salmon-ls', 'Лосось слабосолёный'),
  f('salmon', 'Лосось атлантический сырой'),
  f('buckwheat', 'Гречка варёная'),
  f('buckwheat-dry', 'Гречневая крупа (сухая)', ['гречка']),
  f('milk25', 'Молоко 2,5%'),
  f('potato', 'Картофель варёный', ['картошка']),
  f('cheese', 'Сыр российский'),
  f('cottage', 'Творог 5%', ['сир']),
];
const index = buildIndex(foods);
const ids = (q: string) => search(index, q).map((x) => x.id);

test('stemmer', () => {
  assert.equal(stemRu('лосося'), stemRu('лосось'));
  assert.equal(stemRu('гречки'), stemRu('гречка'));
  assert.equal(stemRu('слабосолёного'), stemRu('слабосолёный'));
});

test('яиц находит яйцо', () => {
  assert.equal(ids('яиц')[0], 'egg');
  assert.ok(ids('яиц').includes('omelet'));
  assert.ok(ids('яйца').includes('egg'));
  assert.ok(ids('яйцо').includes('egg-q'));
});

test('лосося находит лосось', () => {
  assert.deepEqual(ids('лосося').sort(), ['salmon', 'salmon-ls']);
  assert.equal(ids('лосось слабосоленый')[0], 'salmon-ls');
  assert.equal(ids('слабосолёного лосося')[0], 'salmon-ls');
});

test('гречка: и каша, и крупа по синониму', () => {
  const r = ids('гречку');
  assert.equal(r[0], 'buckwheat');
  assert.ok(r.includes('buckwheat-dry'));
});

test('поиск по началу слова и синонимы', () => {
  assert.ok(ids('греч').includes('buckwheat'));
  assert.ok(ids('лос').includes('salmon'));
  assert.equal(ids('картошка')[0], 'potato');
  assert.equal(ids('картошки')[0], 'potato');
  assert.equal(ids('молоко 2.5')[0], 'milk25');
  assert.equal(ids('сир')[0], 'cottage');
});

test('опечатка в длинном слове', () => {
  assert.ok(ids('лососб').includes('salmon'));
});

test('нерелевантное не находится', () => {
  assert.deepEqual(ids('банан'), []);
  assert.ok(!ids('сыр').includes('egg'));
});
