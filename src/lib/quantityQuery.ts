import type { Food, Quantity } from '../types';
import { noGrams } from './portion.ts';

/*
 * Количество прямо в строке поиска: «whey 30 г», «30г whey», «яйцо 2 шт», «протеин 1 порция»,
 * «гречка 150гр», «молоко 200 мл», «банан 1,5 шт», «творог - 200 г».
 * Количество убирается из текста для поиска и подставляется выбранному продукту.
 * Чистые функции без React и базы — проверяются тестами (tests/quantityQuery.test.ts).
 */

/** g — граммы (мл, кг и литры переводятся в граммы); остальное — «штуки» продукта */
export type AmountKind = 'g' | 'piece' | 'portion' | 'pack';

export interface ParsedAmount {
  kind: AmountKind;
  /** граммы для kind = g, иначе число штук / порций / упаковок */
  value: number;
}

export interface ParsedQuery {
  /** текст для поиска, без количества */
  text: string;
  amount?: ParsedAmount;
}

const NUM = String.raw`(\d+(?:[.,]\d+)?)`;
// длинные варианты раньше коротких; после единицы — не буква и не цифра
const UNIT = String.raw`(килограмм[а-я]*|кг|kg|миллилитр[а-я]*|мл|ml|литр[а-я]*|л|l|грамм[а-я]*|гр|г|grams?|gr|g|штучк[а-я]*|штук[а-я]*|шт|pcs|pc|порц[а-я]*|servings?|упаковк[а-я]*|упак|уп|пачк[а-я]*|пачек)\.?`;
const END = String.raw`(?=$|[^a-zа-я0-9])`;
const SEP = String.raw`[\s,;:–—\-]`;

const TRAILING = new RegExp(String.raw`(?:^|${SEP}+)${NUM}\s*${UNIT}${END}${SEP}*$`);
const LEADING = new RegExp(String.raw`^${SEP}*${NUM}\s*${UNIT}${END}${SEP}*`);

function unitOf(u: string): { kind: AmountKind; factor: number } {
  if (/^(кг|kg|килограмм)/.test(u) || /^(л|l|литр)$/.test(u) || u.startsWith('литр')) return { kind: 'g', factor: 1000 };
  if (/^(г|гр|грамм|g|gr|gram|мл|ml|миллилитр)/.test(u)) return { kind: 'g', factor: 1 };
  if (/^(шт|pc)/.test(u)) return { kind: 'piece', factor: 1 };
  if (/^(порц|serving)/.test(u)) return { kind: 'portion', factor: 1 };
  return { kind: 'pack', factor: 1 };
}

function toAmount(num: string, unit: string): ParsedAmount | undefined {
  const n = parseFloat(num.replace(',', '.'));
  const { kind, factor } = unitOf(unit.replace(/\.$/, ''));
  const value = Math.round(n * factor * 10) / 10;
  if (!Number.isFinite(value) || value <= 0) return undefined;
  if (kind === 'g' ? value > 5000 : value > 100) return undefined;
  return { kind, value };
}

/** Найти количество в начале или в конце запроса. Если кроме количества ничего нет — запрос не трогаем. */
export function parseQuantityQuery(input: string): ParsedQuery {
  // нижний регистр и «ё»→«е» не меняют длину строки, поэтому позиции совпадают с исходной
  const low = input.toLowerCase().replace(/ё/g, 'е');

  const t = TRAILING.exec(low);
  if (t) {
    const amount = toAmount(t[1], t[2]);
    const text = input.slice(0, t.index).replace(new RegExp(`${SEP}+$`), '').trim();
    if (amount && text) return { text, amount };
  }
  const l = LEADING.exec(low);
  if (l) {
    const amount = toAmount(l[1], l[2]);
    const text = input.slice(l[0].length).trim();
    if (amount && text) return { text, amount };
  }
  return { text: input.trim() };
}

const fmtNum = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');

/** «30 г», «2 шт», «1 порция», «1 уп.» */
export function amountText(a: ParsedAmount): string {
  if (a.kind === 'g') return a.value >= 1000 && a.value % 100 === 0 ? `${fmtNum(a.value / 1000)} кг` : `${fmtNum(a.value)} г`;
  if (a.kind === 'piece') return `${fmtNum(a.value)} шт`;
  if (a.kind === 'portion') return `${fmtNum(a.value)} ${a.value === 1 ? 'порция' : a.value > 1 && a.value < 5 && Number.isInteger(a.value) ? 'порции' : 'порций'}`;
  return `${fmtNum(a.value)} уп.`;
}

export interface QuantityChoice {
  q: Quantity;
  /** просили штуки/порции, но у продукта нет их веса — считаем в граммах */
  fallback: boolean;
}

/**
 * Количество для выбранного продукта по тому, что написано в запросе.
 * Штуки, порции и упаковки считаются по весу «штуки» продукта (food.piece);
 * если его нет — 100 г и пометка fallback.
 */
export function quantityFor(food: Pick<Food, 'piece' | 'pieceName'>, amount: ParsedAmount): QuantityChoice {
  // продукт «на порцию» без веса: граммов у него нет — граммы из запроса не применить, берём 1 порцию
  if (noGrams(food.pieceName) && food.piece) return { q: { unit: 'piece', value: amount.kind === 'g' ? 1 : amount.value }, fallback: false };
  if (amount.kind === 'g') return { q: { unit: 'g', value: amount.value }, fallback: false };
  if (food.piece) return { q: { unit: 'piece', value: amount.value }, fallback: false };
  return { q: { unit: 'g', value: 100 }, fallback: true };
}

/** Короткая подсказка, когда штуки посчитать нельзя */
export function fallbackHint(amount: ParsedAmount): string {
  const what = amount.kind === 'portion' ? 'порции' : amount.kind === 'pack' ? 'упаковки' : 'штуки';
  return `вес ${what} неизвестен — в граммах`;
}
