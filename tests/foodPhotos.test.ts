import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basePhotoFrom, chooseThumb, letterFor } from '../src/lib/foodPhotoMap.ts';
import { offImageOf, parseOffResponse } from '../src/lib/barcode.ts';
import { parseOffHit } from '../src/lib/offSearch.ts';

const root = new URL('../', import.meta.url);
const foods: { id: string; name: string }[] = JSON.parse(readFileSync(new URL('src/data/foods.json', root), 'utf8'));
const map: Record<string, string> = JSON.parse(readFileSync(new URL('src/data/foodPhotos.json', root), 'utf8'));
const dir = new URL('public/food/', root);

test('картинка из базы: адрес и вид (вырезка / фото)', () => {
  const m = { banana: 'c-banana', 'buckwheat-boiled': 'p-buckwheat', bad: '../x' };
  assert.deepEqual(basePhotoFrom(m, 'banana'), { src: '/food/c-banana.webp', kind: 'cut' });
  assert.deepEqual(basePhotoFrom(m, 'buckwheat-boiled', '/app/'), { src: '/app/food/p-buckwheat.webp', kind: 'photo' });
  assert.equal(basePhotoFrom(m, 'nope'), undefined);
  assert.equal(basePhotoFrom(m, null), undefined);
  assert.equal(basePhotoFrom(m, undefined), undefined);
  assert.equal(basePhotoFrom(m, 'bad'), undefined, 'странное имя файла не используется');
});

test('порядок: упаковка → фото из базы → буква; незагрузившиеся пропускаются', () => {
  const base = { src: '/food/c-banana.webp', kind: 'cut' as const };
  const pack = 'https://images.openfoodfacts.org/images/products/1/front.100.jpg';
  assert.deepEqual(chooseThumb(pack, base), { kind: 'pack', src: pack });
  assert.deepEqual(chooseThumb(undefined, base), { kind: 'cut', src: base.src });
  assert.deepEqual(chooseThumb(null, undefined), { kind: 'letter' });
  assert.deepEqual(chooseThumb(pack, base, [pack]), { kind: 'cut', src: base.src }, 'упаковка не загрузилась');
  assert.deepEqual(chooseThumb(pack, base, [pack, base.src]), { kind: 'letter' }, 'ничего не загрузилось');
  assert.deepEqual(chooseThumb('', { src: '/food/p-x.webp', kind: 'photo' }), { kind: 'photo', src: '/food/p-x.webp' });
});

test('буква для плашки без фото', () => {
  assert.equal(letterFor('гречка'), 'Г');
  assert.equal(letterFor('  «Наполеон»'), 'Н');
  assert.equal(letterFor('7up'), '7');
  assert.equal(letterFor('…'), '•');
});

test('словарь фото: только продукты из базы и только существующие файлы', () => {
  const ids = new Set(foods.map((f) => f.id));
  for (const [id, file] of Object.entries(map)) {
    assert.ok(ids.has(id), `нет продукта ${id}`);
    assert.match(file, /^[cp]-[a-z0-9-]+$/);
    assert.ok(existsSync(new URL(file + '.webp', dir)), `нет файла ${file}.webp`);
  }
});

test('у частых продуктов есть картинка, покрытие базы высокое', () => {
  for (const id of ['buckwheat-boiled', 'buckwheat-dry', 'chicken-breast', 'tvorog-5', 'egg-chicken', 'banana', 'apple', 'oatmeal-water', 'rice-white-boiled', 'borscht']) {
    assert.ok(map[id], `нет картинки у ${id}`);
  }
  const covered = foods.filter((f) => map[f.id]).length;
  assert.ok(covered / foods.length > 0.95, `покрытие ${covered}/${foods.length}`);
});

test('в папке нет лишних файлов, у каждого файла есть строка в CREDITS.txt, размер разумный', () => {
  const used = new Set(Object.values(map).map((f) => f + '.webp'));
  const files = readdirSync(dir).filter((f) => f.endsWith('.webp'));
  assert.deepEqual(files.filter((f) => !used.has(f)), [], 'неиспользуемые файлы');
  const credits = readFileSync(new URL('CREDITS.txt', dir), 'utf8');
  assert.ok(credits.includes('Open Food Facts') && credits.includes('Wikimedia Commons') && credits.includes('TheMealDB'));
  for (const f of files) assert.ok(credits.includes(f), `нет в CREDITS.txt: ${f}`);
  const kb = files.reduce((s, f) => s + statSync(new URL(f, dir)).size, 0) / 1024;
  assert.ok(kb < 900, `${kb.toFixed(0)} КБ`);
});

test('фото упаковки из Open Food Facts: только https с серверов картинок OFF', () => {
  const thumb = 'https://images.openfoodfacts.org/images/products/301/762/042/2003/front_ru.3.100.jpg';
  const small = 'https://images.openfoodfacts.org/images/products/301/762/042/2003/front_ru.3.200.jpg';
  assert.equal(offImageOf({ image_front_thumb_url: thumb, image_front_small_url: small }), thumb);
  assert.equal(offImageOf({ image_front_small_url: small }), small);
  assert.equal(offImageOf({ image_front_thumb_url: 'http://images.openfoodfacts.org/x.jpg' }), undefined);
  assert.equal(offImageOf({ image_front_thumb_url: 'https://evil.example/x.jpg' }), undefined);
  assert.equal(offImageOf(null), undefined);
});

test('картинка попадает в найденный продукт (сканер и поиск «В мире»), без неё — ключа нет', () => {
  const img = 'https://images.openfoodfacts.org/images/products/1/front.100.jpg';
  const nutriments = { 'energy-kcal_100g': 100, proteins_100g: 1, fat_100g: 1, carbohydrates_100g: 1 };
  const r = parseOffResponse({ status: 1, product: { product_name: 'X', nutriments, image_front_thumb_url: img } });
  assert.ok(r.status === 'found' && r.product.image === img);
  const r2 = parseOffResponse({ status: 1, product: { product_name: 'X', nutriments } });
  assert.ok(r2.status === 'found' && !('image' in r2.product));
  assert.equal(parseOffHit({ code: '1', product_name: 'X', nutriments, image_front_small_url: img })?.image, img);
});
