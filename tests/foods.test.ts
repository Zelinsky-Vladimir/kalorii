import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildIndex, search } from '../src/lib/search.ts';
import type { Food } from '../src/types.ts';

const foods = JSON.parse(readFileSync(new URL('../src/data/foods.json', import.meta.url), 'utf8')) as Food[];
const index = buildIndex(foods);
const top = (q: string, n = 3) => search(index, q).slice(0, n).map((f) => f.name);

test('база продуктов: целостность', () => {
  assert.ok(foods.length >= 200, `продуктов: ${foods.length}`);
  const ids = new Set(foods.map((f) => f.id));
  assert.equal(ids.size, foods.length, 'id повторяются');
  for (const f of foods) {
    for (const k of ['kcal', 'p', 'f', 'c'] as const) assert.ok(f[k] >= 0, `${f.name}: ${k}`);
    assert.ok(f.p + f.f + f.c <= 100.5, `${f.name}: БЖУ больше 100 г`);
    assert.equal(!!f.piece, !!f.pieceName, `${f.name}: piece без pieceName`);
  }
});

const cases: [string, RegExp][] = [
  ['яиц', /^Яйцо куриное/],
  ['яйца', /^Яйцо/],
  ['лосося', /^Лосось/],
  ['лосось слабосолёный', /^Лосось слабосолёный/],
  ['слабосоленого лосося', /^Лосось слабосолёный/],
  ['гречку', /^Гречка/],
  ['гречки', /^Гречка/],
  ['банана', /^Банан/],
  ['борща', /^Борщ/],
  ['вареников с вишней', /^Вареники с вишней/],
  ['сырников', /^Сырники/],
  ['картошку', /картоф|Картоф|Картоп/],
  ['творога', /^Творог/],
  ['масла подсолнечного', /^Масло подсолнечное/],
  ['молоко 2,5', /^Молоко 2,5%/],
  ['хлеба ржаного', /^Хлеб ржаной/],
  ['овсянку', /^Овся/],
  ['whey', /^Сывороточный протеин/],
  ['казеин', /^Казеин/],
  ['casein', /^Казеин/],
  ['гейнер', /^Гейнер/],
  ['изолят', /^Изолят/],
  ['protein bar', /^Протеиновый батончик/],
  ['гречкп', /^Гречка/],
  ['uhtxrf', /^Гречка/],
];

for (const [q, re] of cases) {
  test(`«${q}»`, () => {
    const r = top(q);
    assert.ok(r.length > 0 && re.test(r[0]), `первым ожидали ${re}, получили: ${r.join(' | ')}`);
  });
}
