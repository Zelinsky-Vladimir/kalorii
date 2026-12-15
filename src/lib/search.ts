import type { Food } from '../types';

/*
 * Поиск по-русски, который прощает падежи и формы слов.
 * 1) Каждое слово приводим к основе стеммером Snowball для русского языка:
 *    «лосося», «лосось», «лососем» → «лосос».
 * 2) После стемминга заменяем «й» на «и», а «ё» на «е»:
 *    «яйцо» → «яйц» → «яиц», и запрос «яиц» его находит.
 * 3) Пока слово набирается, сравниваем по началу; прощаем опечатки: одну
 *    в словах от 4 букв, две — от 8, в том числе переставленные буквы.
 * 4) Запрос в английской раскладке («uhtxrf») тоже ищется как русский («гречка»).
 * 5) Продукты, которые человек ест часто и недавно, при равном совпадении выше.
 */

const RVRE = /^(.*?[аеиоуыэюя])(.*)$/;
const PERFECTIVE_GERUND = /((ив|ивши|ившись|ыв|ывши|ывшись)|((?<=[ая])(в|вши|вшись)))$/;
const REFLEXIVE = /(с[яь])$/;
const ADJECTIVE = /(ее|ие|ые|ое|ими|ыми|ей|ий|ый|ой|ем|им|ым|ом|его|ого|ему|ому|их|ых|ую|юю|ая|яя|ою|ею)$/;
const PARTICIPLE = /((ивш|ывш|ующ)|((?<=[ая])(ем|нн|вш|ющ|щ)))$/;
const VERB = /((ила|ыла|ена|ейте|уйте|ите|или|ыли|ей|уй|ил|ыл|им|ым|ен|ило|ыло|ено|ят|ует|уют|ит|ыт|ены|ить|ыть|ишь|ую|ю)|((?<=[ая])(ла|на|ете|йте|ли|й|л|ем|н|ло|но|ет|ют|ны|ть|ешь|нно)))$/;
const NOUN = /(а|ев|ов|ие|ье|е|иями|ями|ами|еи|ии|и|ией|ей|ой|ий|й|иям|ям|ием|ем|ам|ом|о|у|ах|иях|ях|ы|ь|ию|ью|ю|ия|ья|я)$/;
const DERIVATIONAL = /[^аеиоуыэюя][аеиоуыэюя]+[^аеиоуыэюя]+[аеиоуыэюя].*ость?$/;
const SUPERLATIVE = /(ейше|ейш)$/;

/** Стеммер Snowball (Портер) для русского языка */
export function stemRu(input: string): string {
  const word = input.replace(/ё/g, 'е');
  if (!/[а-я]/.test(word)) return word;
  const m = RVRE.exec(word);
  if (!m) return word;
  const start = m[1];
  let rv = m[2];
  if (!rv) return word;

  let temp = rv.replace(PERFECTIVE_GERUND, '');
  if (temp === rv) {
    rv = rv.replace(REFLEXIVE, '');
    temp = rv.replace(ADJECTIVE, '');
    if (temp !== rv) {
      rv = temp.replace(PARTICIPLE, '');
    } else {
      temp = rv.replace(VERB, '');
      rv = temp === rv ? rv.replace(NOUN, '') : temp;
    }
  } else {
    rv = temp;
  }
  rv = rv.replace(/и$/, '');
  if (DERIVATIONAL.test(rv)) rv = rv.replace(/ость?$/, '');
  temp = rv.replace(/ь$/, '');
  if (temp === rv) {
    rv = rv.replace(SUPERLATIVE, '').replace(/нн$/, 'н');
  } else {
    rv = temp;
  }
  return start + rv;
}

/** Нижний регистр, «ё»→«е», «2,5» → «2.5», без лишних знаков */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/(\d),(\d)/g, '$1.$2');
}

/** Слова строки: буквы (рус/укр/лат), цифры, точка и % */
export function words(s: string): string[] {
  return normalize(s).match(/[a-zа-яіїєґ0-9.%]+/g) ?? [];
}

const soften = (w: string) => w.replace(/й/g, 'и').replace(/ї/g, 'і');

export interface Token {
  raw: string;
  stem: string;
}

export function tokenize(s: string): Token[] {
  return words(s).map((w) => ({ raw: soften(w), stem: soften(stemRu(w)) }));
}

/**
 * Расстояние между словами с учётом перестановки соседних букв (Дамерау — Левенштейн),
 * но не больше max: дальше считать незачем. Возвращает max + 1, если слова дальше.
 */
export function distanceWithin(a: string, b: string, max: number): number {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > max) return max + 1;
  let prev2: number[] = [];
  let prev = Array.from({ length: lb + 1 }, (_, j) => j);
  for (let i = 1; i <= la; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return Math.min(prev[lb], max + 1);
}

/** Сколько опечаток простим: в основе слова от 4 букв — одну, от 8 — две */
const stemBudget = (len: number) => (len >= 8 ? 2 : len >= 4 ? 1 : 0);
/** в слове целиком — строже, иначе «сырок» совпал бы с «сырой» */
const rawBudget = (len: number) => (len >= 9 ? 2 : len >= 6 ? 1 : 0);

/** Насколько слово запроса совпадает со словом продукта (0 — не совпадает) */
function tokenScore(q: Token, t: Token, isLastQueryWord: boolean): number {
  if (q.stem === t.stem || q.raw === t.raw) return 3;
  if (t.raw.startsWith(q.raw) || (q.stem.length >= 3 && t.stem.startsWith(q.stem))) {
    // по началу слова — в основном пока пользователь печатает
    return isLastQueryWord ? 2.5 : 2;
  }
  // запрос длиннее слова продукта: «молочный» → «молок»; но не «сырок» → «сыр(ой)»
  if (t.stem.length >= 4 && q.stem.length - t.stem.length <= 2 && q.stem.startsWith(t.stem)) return 2;
  // опечатка в слове: «гречкп», «тварог», «лсоось» (переставленные буквы)
  const bs = stemBudget(q.stem.length);
  const ds = bs && t.stem.length >= 4 ? distanceWithin(q.stem, t.stem, bs) : Infinity;
  if (ds <= bs) return ds <= 1 ? 1.2 : 0.8;
  const br = rawBudget(q.raw.length);
  const dr = br ? distanceWithin(q.raw, t.raw, br) : Infinity;
  if (dr <= br) return dr <= 1 ? 1.2 : 0.8;
  // опечатка в начале слова, которое ещё набирается: «тваро» → «творожный»
  if (isLastQueryWord && q.raw.length >= 5 && t.raw.length > q.raw.length) {
    const n = q.raw.length;
    for (const len of [n - 1, n, n + 1]) {
      if (distanceWithin(q.raw, t.raw.slice(0, len), 1) <= 1) return 0.9;
    }
  }
  return 0;
}

/* Раскладка: «uhtxrf» → «гречка», если забыли переключить язык */
const EN = "qwertyuiop[]asdfghjkl;'zxcvbnm,.`";
const RU = 'йцукенгшщзхъфывапролджэячсмитьбюё';
const LAYOUT = new Map([...EN].map((ch, i) => [ch, RU[i]]));

/** Перевести набранное в английской раскладке в русские буквы; null, если это не похоже на ошибку раскладки */
export function fromEnglishLayout(s: string): string | null {
  const low = s.toLowerCase();
  if (!/[a-z]/.test(low) || /[а-яё]/.test(low)) return null;
  return [...low].map((ch) => LAYOUT.get(ch) ?? ch).join('');
}

export interface IndexedFood {
  food: Food;
  nameTokens: Token[];
  aliasTokens: Token[];
  /** номера слов, с которых начинается каждый синоним (в общем списке слов) */
  firstWords: Set<number>;
}

export function buildIndex(foods: Food[]): IndexedFood[] {
  return foods.map((food) => {
    const nameTokens = tokenize(food.name);
    const aliasTokens: Token[] = [];
    const firstWords = new Set([0]);
    for (const a of food.aliases ?? []) {
      firstWords.add(nameTokens.length + aliasTokens.length);
      aliasTokens.push(...tokenize(a));
    }
    return { food, nameTokens, aliasTokens, firstWords };
  });
}

/**
 * Поиск по индексу. usage — насколько часто и недавно человек ел продукт (id → вес):
 * при похожем совпадении привычные продукты выше.
 */
export function search(index: IndexedFood[], query: string, limit = 30, usage?: Map<string, number>): Food[] {
  const best = new Map<IndexedFood, number>();
  const run = (q: string, factor: number) => {
    const qTokens = tokenize(q);
    if (qTokens.length === 0) return;
    for (const item of index) {
      const s = scoreItem(item, qTokens);
      if (s == null) continue;
      const v = s * factor;
      if (v > (best.get(item) ?? -Infinity)) best.set(item, v);
    }
  };
  run(query, 1);
  const swapped = fromEnglishLayout(query);
  if (swapped) run(swapped, 0.9);

  // если есть хорошие совпадения, слабые (только по опечатке) не нужны
  let top = 0;
  for (const v of best.values()) if (v > top) top = v;
  const scored = [...best].filter(([, score]) => score >= top * 0.45).map(([item, score]) => {
    const u = usage?.get(item.food.id) ?? 0;
    // привычное — выше, но не больше чем на «одно слово по началу»
    return { food: item.food, score: score + (u > 0 ? Math.min(1, Math.log2(1 + u) * 0.5) : 0) };
  });
  scored.sort((a, b) => b.score - a.score || a.food.name.length - b.food.name.length);
  return scored.slice(0, limit).map((s) => s.food);
}

function scoreItem(item: IndexedFood, qTokens: Token[]): number | null {
  const all = item.nameTokens.concat(item.aliasTokens);
  let total = 0;
  for (let qi = 0; qi < qTokens.length; qi++) {
    const q = qTokens[qi];
    const isLast = qi === qTokens.length - 1;
    let best = 0;
    for (let ti = 0; ti < all.length; ti++) {
      let s = tokenScore(q, all[ti], isLast);
      if (s > 0 && ti >= item.nameTokens.length) s -= 0.3; // синоним чуть ниже названия
      if (s > 0 && item.firstWords.has(ti)) s += 0.5; // совпало первое слово названия или синонима
      if (s > best) best = s;
    }
    if (best === 0) return null;
    total += best;
  }
  // короткие, «базовые» названия выше; свои продукты чуть выше
  total -= item.nameTokens.length * 0.05;
  if (item.food.custom) total += 0.4;
  return total;
}
