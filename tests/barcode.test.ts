import { test } from 'node:test';
import assert from 'node:assert/strict';
import { barcodeVariants, normalizeBarcode, offProductUrl, parseOffResponse } from '../src/lib/barcode.ts';

test('штрих-код: только цифры, длины 8/12/13/14', () => {
  assert.equal(normalizeBarcode(' 4 601234 567890 '), '4601234567890');
  assert.equal(normalizeBarcode('4601-2345'), '46012345');
  assert.equal(normalizeBarcode('12345'), null);
  assert.equal(normalizeBarcode('123456789'), null);
  assert.equal(normalizeBarcode(''), null);
  assert.equal(normalizeBarcode(undefined), null);
});

test('UPC-A (12 цифр) и EAN-13 с нулём впереди — один и тот же код', () => {
  assert.equal(normalizeBarcode('036000291452'), '0036000291452');
  assert.equal(normalizeBarcode('0036000291452'), '0036000291452');
  assert.equal(normalizeBarcode('00036000291452'), '0036000291452', 'GTIN-14 с нулём');
  assert.deepEqual(barcodeVariants('036000291452'), ['0036000291452', '036000291452']);
  assert.deepEqual(barcodeVariants('4601234567890'), ['4601234567890']);
  assert.deepEqual(barcodeVariants('abc'), []);
});

test('адрес запроса к Open Food Facts', () => {
  const u = offProductUrl('3017620422003');
  assert.ok(u.startsWith('https://world.openfoodfacts.org/api/v2/product/3017620422003?fields='));
  assert.ok(u.includes('nutriments') && u.includes('product_name_ru'));
});

const base = {
  status: 1,
  product: {
    product_name: 'Strawberry drinking yogurt',
    product_name_ru: 'Йогурт питьевой клубничный',
    brands: 'Бренд, Другой',
    product_quantity: '270',
    nutriments: { 'energy-kcal_100g': 78.4, proteins_100g: 2.9, fat_100g: 2.5, carbohydrates_100g: 11.24 },
  },
};

test('найден, все данные есть: русское название + бренд, упаковка', () => {
  const r = parseOffResponse(base);
  assert.deepEqual(r, {
    status: 'found',
    product: { name: 'Йогурт питьевой клубничный (Бренд)', kcal: 78, p: 2.9, f: 2.5, c: 11.2, piece: 270, pieceName: 'уп.' },
  });
});

test('без русского названия берётся основное; бренд уже в названии не дублируется', () => {
  const r = parseOffResponse({
    status: 1,
    product: { ...base.product, product_name_ru: '', product_name: 'Бренд yogurt', product_quantity: undefined },
  });
  assert.equal(r.status, 'found');
  if (r.status === 'found') {
    assert.equal(r.product.name, 'Бренд yogurt');
    assert.equal(r.product.piece, undefined);
  }
});

test('калории только в кДж: делим на 4,184', () => {
  const r = parseOffResponse({
    status: 1,
    product: { product_name: 'Хлеб', nutriments: { energy_100g: 1000, proteins_100g: '8', fat_100g: 1, carbohydrates_100g: 50 } },
  });
  assert.equal(r.status, 'found');
  if (r.status === 'found') {
    assert.equal(r.product.kcal, 239);
    assert.equal(r.product.p, 8);
  }
});

test('нет калорий, но есть БЖУ: считаем по БЖУ', () => {
  const r = parseOffResponse({ status: 1, product: { product_name: 'Каша', nutriments: { proteins_100g: 10, fat_100g: 2, carbohydrates_100g: 60 } } });
  assert.equal(r.status, 'found');
  if (r.status === 'found') assert.equal(r.product.kcal, 298);
});

test('не хватает БЖУ: неполные данные (откроем форму с тем, что есть)', () => {
  const r = parseOffResponse({ status: 1, product: { product_name: 'Сок', product_quantity: 1000, nutriments: { 'energy-kcal_100g': 45 } } });
  assert.deepEqual(r, { status: 'incomplete', product: { name: 'Сок', kcal: 45, p: undefined, f: undefined, c: undefined, piece: 1000, pieceName: 'уп.' } });
});

test('нет названия: неполные данные', () => {
  const r = parseOffResponse({ status: 1, product: { nutriments: { 'energy-kcal_100g': 100, proteins_100g: 1, fat_100g: 1, carbohydrates_100g: 1 } } });
  assert.equal(r.status, 'incomplete');
});

test('не найден', () => {
  assert.deepEqual(parseOffResponse({ status: 0, status_verbose: 'product not found' }), { status: 'not_found' });
  assert.deepEqual(parseOffResponse(null), { status: 'not_found' });
  assert.deepEqual(parseOffResponse('oops'), { status: 'not_found' });
});

test('порция заметно меньше упаковки: «штука» — порция', () => {
  const r = parseOffResponse({
    status: 1,
    product: { ...base.product, product_quantity: 1000, serving_quantity: '30', nutriments: base.product.nutriments },
  });
  assert.equal(r.status, 'found');
  if (r.status === 'found') {
    assert.equal(r.product.piece, 30);
    assert.equal(r.product.pieceName, 'порция');
  }
  // порция = вся упаковка (батончик): «уп.»
  const bar = parseOffResponse({ status: 1, product: { ...base.product, product_quantity: 50, serving_quantity: 50 } });
  assert.ok(bar.status === 'found' && bar.product.piece === 50 && bar.product.pieceName === 'уп.');
});

test('HTML-сущности в названиях Open Food Facts', async () => {
  const { decodeEntities, hasEntities } = await import('../src/lib/barcode.ts');
  assert.equal(
    decodeEntities('Сир кисломолочний &quot;Яготинський&quot;, 5% жиру'),
    'Сир кисломолочний "Яготинський", 5% жиру',
  );
  assert.equal(decodeEntities('M&amp;M&#39;s &lt;mini&gt; &apos;x&apos;'), "M&M's <mini> 'x'");
  assert.equal(decodeEntities('&#x41;&#1071;&#X44;'), 'AЯD');
  assert.equal(decodeEntities('&amp;quot;'), '&quot;'); // один проход
  assert.equal(decodeEntities('Хлеб & масло &unknown;'), 'Хлеб & масло &unknown;');
  assert.ok(hasEntities('a &quot;b&quot;'));
  assert.equal(hasEntities('Хлеб & масло'), false);

  const r = parseOffResponse({
    status: 1,
    product: {
      product_name: 'Сир кисломолочний &quot;Яготинський&quot;',
      brands: 'Яготинське &amp; Ко',
      nutriments: { 'energy-kcal_100g': 121, proteins_100g: 16, fat_100g: 5, carbohydrates_100g: 3 },
    },
  });
  assert.equal(r.status, 'found');
  assert.equal(r.status === 'found' && r.product.name, 'Сир кисломолочний "Яготинський" (Яготинське & Ко)');
});
