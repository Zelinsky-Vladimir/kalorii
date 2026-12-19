import { test } from 'node:test';
import assert from 'node:assert/strict';
import { offQueryText, offSearchUrl, parseOffHit, parseOffSearch } from '../src/lib/offSearch.ts';

// так отвечает https://search.openfoodfacts.org/search (сокращено)
const response = {
  count: 3,
  hits: [
    {
      code: '4603721370030',
      brands: ['xx:Geneticlab'],
      quantity: '1000 грамм',
      product_quantity: 1000,
      serving_quantity: 33,
      nutriments: { 'energy-kcal_100g': 394, fat_100g: 6.06, carbohydrates_100g: 6.06, proteins_100g: 78.8 },
      product_name: 'Whey pro',
      product_name_ru: 'Whey pro',
    },
    // повтор того же продукта под другим кодом — не нужен
    {
      code: '4603721370031',
      brands: ['xx:Geneticlab'],
      nutriments: { 'energy-kcal_100g': 394, fat_100g: 6, carbohydrates_100g: 6, proteins_100g: 78.8 },
      product_name: 'Whey pro',
    },
    // нет КБЖУ — в конец
    { code: '111', product_name: 'Протеин', nutriments: { 'energy-kcal_100g': 380 } },
    // энергия только в кДж, упаковка в мл
    {
      code: '5449000000996',
      brands: 'Coca-Cola, Coke',
      product_quantity: 330,
      product_quantity_unit: 'ml',
      product_name: 'Coca-Cola',
      product_name_ru: '',
      nutriments: { energy_100g: 180, fat_100g: 0, carbohydrates_100g: 10.6, proteins_100g: 0 },
    },
    // без названия — пропускаем
    { code: '222', nutriments: { 'energy-kcal_100g': 100, fat_100g: 1, carbohydrates_100g: 1, proteins_100g: 1 } },
  ],
};

test('разбор ответа поиска Open Food Facts', () => {
  const r = parseOffSearch(response);
  assert.deepEqual(
    r.map((x) => [x.code, x.complete]),
    [
      ['4603721370030', true],
      ['5449000000996', true],
      ['111', false],
    ],
  );
  const whey = r[0];
  assert.equal(whey.key, 'off:4603721370030');
  assert.equal(whey.title, 'Whey pro');
  assert.equal(whey.brand, 'Geneticlab');
  assert.equal(whey.name, 'Whey pro (Geneticlab)');
  assert.deepEqual([whey.kcal, whey.p, whey.f, whey.c], [394, 78.8, 6.1, 6.1]);
  // банка 1 кг, порция 33 г — «штука» = порция
  assert.equal(whey.piece, 33);
  assert.equal(whey.pieceName, 'порция');
  assert.equal(whey.pack, '1 кг');

  const cola = r[1];
  assert.equal(cola.kcal, 43);
  assert.equal(cola.brand, 'Coca-Cola');
  assert.equal(cola.name, 'Coca-Cola');
  assert.equal(cola.pack, '330 мл');
  assert.equal(cola.pieceName, 'уп.');
});

test('ошибочные данные (БЖУ больше 100 г) считаются неполными', () => {
  const h = parseOffHit({ code: '1', product_name: 'X', nutriments: { 'energy-kcal_100g': 400, proteins_100g: 80, fat_100g: 30, carbohydrates_100g: 30 } });
  assert.ok(h);
  assert.equal(parseOffSearch({ hits: [h && { code: '1', product_name: 'X', nutriments: { 'energy-kcal_100g': 400, proteins_100g: 80, fat_100g: 30, carbohydrates_100g: 30 } }] })[0].complete, false);
});

test('непонятный ответ — пустой список', () => {
  assert.deepEqual(parseOffSearch(null), []);
  assert.deepEqual(parseOffSearch({ error: 'x' }), []);
  assert.deepEqual(parseOffSearch('<html>'), []);
});

test('текст запроса: без служебных знаков Lucene, с допуском опечаток', () => {
  assert.equal(offQueryText('Coca-Cola: Zero!'), 'coca cola zero');
  assert.equal(offQueryText('творог AND NOT сыр'), 'творог and not сыр');
  assert.equal(offQueryText('гречкп', true), 'гречкп~1');
  assert.equal(offQueryText('сникерсс', true), 'сникерсс~2');
  assert.equal(offQueryText('кефир 1% мол', true), 'кефир~1 1% мол');
  const u = new URL(offSearchUrl('whey'));
  assert.equal(u.origin + u.pathname, 'https://search.openfoodfacts.org/search');
  assert.equal(u.searchParams.get('q'), 'whey');
  assert.equal(u.searchParams.get('langs'), 'ru,en');
  assert.ok(u.searchParams.get('fields')!.includes('nutriments'));
});

test('поиск: HTML-сущности в названии и бренде раскодированы', () => {
  const item = parseOffHit({
    code: '4820000000001',
    product_name: 'Сир кисломолочний &quot;Яготинський&quot;, 5% жиру',
    brands: ['xx:Яготинське'],
    nutriments: { 'energy-kcal_100g': 121, proteins_100g: 16, fat_100g: 5, carbohydrates_100g: 3 },
  });
  assert.ok(item);
  assert.equal(item.title, 'Сир кисломолочний "Яготинський", 5% жиру');
  assert.equal(item.name, 'Сир кисломолочний "Яготинський", 5% жиру (Яготинське)');
});
