// Finding foods: the built-in USDA list (works offline) and Open Food Facts (online).
//
// Every result has the same shape, with nutrition per 100 g (or 100 ml):
// { name, brand, source, unit, per100: { calories, protein, carbs, fat }, servings: [{ label, amount }] }
// null nutrition means "not known" and is never treated as 0.

import { NUTRIENTS, MAX_NAME, MAX_SERVING } from './food.js';

export const USDA = 'USDA';
export const PACKAGED = 'Open Food Facts';
export const MAX_AMOUNT = 5000;

const cut = (text, max) => (text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`);
const tidy = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();

// ---------- Basic foods ----------

const SKIP = new Set(['and', 'with', 'of', 'the', 'a', 'in']);
const wordsIn = (text) => text.toLowerCase().split(/[^\p{L}\p{N}%]+/u).filter((w) => w && !SKIP.has(w));
export const singular = (word) => {
  if (word.length < 4 || !word.endsWith('s') || word.endsWith('ss')) return word;
  return word.endsWith('ies') ? `${word.slice(0, -3)}y` : word.endsWith('oes') ? word.slice(0, -2) : word.slice(0, -1);
};

// Prepares data/basic-foods.json for searching. See tools/make-basic-foods.py.
export function readBasics({ common, foods }) {
  return foods.map(([name, calories, protein, carbs, fat, servings], i) => ({
    common: i < common,
    words: wordsIn(name),
    food: {
      name: cut(name, MAX_NAME), brand: '', source: USDA, unit: 'g', per100: { calories, protein, carbs, fat },
      servings: servings.map(([label, grams]) => ({ label: cut(`${label}, ${grams < 10 ? grams : Math.round(grams)} g`, MAX_SERVING), amount: grams })),
    },
  }));
}

// Every typed word must start a word in the name, in any order. Common foods come
// first, then names that begin with what was typed, then shorter names.
export function searchBasics(basics, text, limit) {
  const typed = wordsIn(text);
  if (!typed.length || typed.join('').length < 2) return [];
  const starts = (word, t) => word.startsWith(t) || singular(word).startsWith(singular(t));
  const found = [];
  basics.forEach(({ common, words, food }, order) => {
    if (!typed.every((t) => words.some((w) => starts(w, t)))) return;
    const exact = typed.filter((t) => words.some((w) => singular(w) === singular(t))).length;
    const score = (common ? 0 : 1000) - exact * 100 + (typed.some((t) => starts(words[0], t)) ? 0 : 50) + (common ? 0 : food.name.length);
    found.push({ score, order, food });
  });
  return found.sort((a, b) => a.score - b.score || a.order - b.order).slice(0, limit).map((f) => f.food);
}

let basics = null;
export function loadBasics() {
  basics ??= fetch('./data/basic-foods.json').then((r) => {
    if (!r.ok) throw new Error('missing');
    return r.json();
  }).then(readBasics).catch((err) => { basics = null; throw err; });
  return basics;
}

// ---------- Packaged foods ----------

const SERVER = 'https://search.openfoodfacts.org/search';
const FIELDS = 'product_name,brands,serving_size,serving_quantity,serving_quantity_unit,nutriments';

// Only the words typed are sent. Symbols are dropped because the server reads some as commands.
export function packagedUrl(text) {
  const words = tidy(text.replace(/[^\p{L}\p{N}%' ]+/gu, ' ')).split(' ').filter((w) => !/^(and|or|not|to)$/i.test(w)).join(' ').slice(0, 80);
  if (!/[\p{L}\p{N}]/u.test(words)) return null;
  const query = new URLSearchParams({ q: `(${words}) AND countries:"en:united-states"`, langs: 'en', page_size: '30', fields: FIELDS });
  return `${SERVER}?${query}`;
}

// Turns one Open Food Facts product into a result. Volunteers type these in, so
// impossible values are dropped.
function readProduct(product) {
  const name = tidy(product.product_name);
  const value = (key, max) => {
    const n = product.nutriments?.[`${key}_100g`];
    return typeof n === 'number' && n >= 0 && n <= max ? n : null;
  };
  const per100 = { calories: value('energy-kcal', 950), protein: value('proteins', 100), carbs: value('carbohydrates', 100), fat: value('fat', 100) };
  const listed = Array.isArray(product.brands) ? product.brands[0] : product.brands?.split(',')[0];
  const brand = tidy(String(listed ?? '').replace(/^[a-z]{2}:/, '').replace(/-/g, ' '));
  const unit = product.serving_quantity_unit === 'ml' ? 'ml' : 'g';
  const amount = Number(product.serving_quantity);
  const servings = [];
  if (amount >= 2 && amount <= MAX_AMOUNT) {
    const size = tidy(product.serving_size);
    const measured = `${Math.round(amount * 10) / 10} ${unit}`;
    const plain = !size || /^[\d.,]+ ?(g|ml|grams?)$/i.test(size);
    servings.push({ amount, label: cut(plain ? measured : /\d ?(g|ml)\b/i.test(size) ? size : `${size}, ${measured}`, MAX_SERVING) });
  }
  const repeats = name.toLowerCase().includes(brand.toLowerCase().split(' ')[0]);
  return { name: cut(name, MAX_NAME), brand: repeats ? '' : brand, source: PACKAGED, unit, per100, servings };
}

// Search results: only ones with calories, repeats merged, and ones with a serving first.
export function readPackaged(data, limit = 12) {
  if (!Array.isArray(data?.hits)) throw new Error('unexpected answer');
  const seen = new Set();
  const results = [];
  for (const hit of data.hits) {
    const food = readProduct(hit);
    if (!food.name || food.per100.calories === null) continue;
    const key = [fullName(food).toLowerCase(), Math.round(food.per100.calories / 5), Math.round(food.servings[0]?.amount ?? 0)].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    results.push(food);
  }
  return results.sort((a, b) => b.servings.length - a.servings.length).slice(0, limit);
}

// A barcode lookup: one food, or null if it isn't listed. Calories may be unknown.
export function readScanned(data) {
  if (data?.status === 0) return null;
  if (!data?.product) throw new Error('unexpected answer');
  const food = readProduct(data.product);
  return food.name ? food : null;
}

async function getJson(url, accept = (r) => r.ok) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 12000);
  try {
    const response = await fetch(url, { signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!accept(response)) throw new Error(`status ${response.status}`);
    return await response.json();
  } finally { clearTimeout(timer); }
}

export async function searchPackaged(text) {
  const url = packagedUrl(text);
  return url ? readPackaged(await getJson(url)) : [];
}

// Only the barcode number is sent. The server answers 404 for a product it doesn't have.
export const lookUpBarcode = async (code) =>
  readScanned(await getJson(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=${FIELDS}`, (r) => r.ok || r.status === 404));

// ---------- Amounts ----------

// The numbers for one serving of `amount` grams (or ml).
export function forAmount(food, amount) {
  const values = Object.fromEntries(NUTRIENTS.map((n) => {
    if (food.per100[n] === null) return [n, null];
    const value = (food.per100[n] * amount) / 100;
    return [n, n === 'calories' ? Math.round(value) : Math.round(value * 10) / 10];
  }));
  return values;
}

// What to offer in the serving list, best choice first.
export const servingChoices = (food) => [...food.servings, ...(food.servings.some((s) => s.amount === 100) ? [] : [{ label: `100 ${food.unit}`, amount: 100 }])];
export const fullName = (food) => cut(food.brand ? `${food.brand} ${food.name}` : food.name, MAX_NAME);
