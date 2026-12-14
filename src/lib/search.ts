import type { Food } from '../types';

/*
 * Поиск по-русски, который прощает падежи и формы слов.
 * 1) Каждое слово приводим к основе стеммером Snowball для русского языка:
 *    «лосося», «лосось», «лососем» → «лосос».
 * 2) После стемминга заменяем «й» на «и», а «ё» на «е»:
 *    «яйцо» → «яйц» → «яиц», и запрос «яиц» его находит.
 * 3) Пока слово набирается, сравниваем по началу; при опечатке в длинном
 *    слове допускаем одну ошибку.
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

function editDistanceAtMost1(a: string, b: string): boolean {
  if (a === b) return true;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < la && j < lb) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (la > lb) i++;
    else if (lb > la) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (la - i) + (lb - j) <= 1;
}

/** Насколько слово запроса совпадает со словом продукта (0 — не совпадает) */
function tokenScore(q: Token, t: Token, isLastQueryWord: boolean): number {
  if (q.stem === t.stem || q.raw === t.raw) return 3;
  if (t.raw.startsWith(q.raw) || (q.stem.length >= 3 && t.stem.startsWith(q.stem))) {
    // по началу слова — в основном пока пользователь печатает
    return isLastQueryWord ? 2.5 : 2;
  }
  if (q.stem.length >= 3 && q.stem.startsWith(t.stem) && t.stem.length >= 3) return 2;
  if (q.stem.length >= 4 && editDistanceAtMost1(q.stem, t.stem)) return 1;
  return 0;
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

export function search(index: IndexedFood[], query: string, limit = 30): Food[] {
  const qTokens = tokenize(query);
  if (qTokens.length === 0) return [];
  const scored: { food: Food; score: number }[] = [];

  for (const item of index) {
    const all = item.nameTokens.concat(item.aliasTokens);
    let total = 0;
    let ok = true;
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
      if (best === 0) {
        ok = false;
        break;
      }
      total += best;
    }
    if (!ok) continue;
    // короткие, «базовые» названия выше; свои продукты чуть выше
    total -= item.nameTokens.length * 0.05;
    if (item.food.custom) total += 0.4;
    scored.push({ food: item.food, score: total });
  }

  scored.sort((a, b) => b.score - a.score || a.food.name.length - b.food.name.length);
  return scored.slice(0, limit).map((s) => s.food);
}
