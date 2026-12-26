// The built-in USDA list (works offline) and reading Open Food Facts answers.
// js/brands.js does the online searching.
//
// Every result has the same shape, with nutrition per 100 g (or 100 ml):
// { name, brand, source, unit, per100: { calories, protein, carbs, fat }, servings: [{ label, amount }] }
// Ones from the brand databases also have `barcode` (or null) and `updated` (a time in ms). null nutrition means "not known" and is never treated as 0.

import { NUTRIENTS, MAX_NAME, MAX_SERVING, matchFoods } from './food.js';
import { fixSpelling, isOtherCondiment, starts, stem, stemsIn, wordsIn } from './match.js';
import { tidyBarcode } from './barcode.js';

export const USDA = 'usda';
export const PACKAGED = 'off';
export const MAX_AMOUNT = 5000;

export const cut = (text, max) => (text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`);
export const tidy = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();

// ---------- Basic foods ----------

// Prepares data/basic-foods.json for searching. See tools/make-basic-foods.py.
export function readBasics({ common, foods }) {
  return foods.map(([name, calories, protein, carbs, fat, servings], i) => ({
    common: i < common,
    words: wordsIn(name),
    stems: stemsIn(name),
    food: {
      name: cut(name, MAX_NAME), brand: '', source: USDA, unit: 'g', per100: { calories, protein, carbs, fat },
      servings: servings.map(([label, grams]) => ({ label: cut(`${label}, ${grams < 10 ? grams : Math.round(grams)} g`, MAX_SERVING), amount: grams })),
    },
  }));
}

// Every word in the list, for fixing typos: true for words from common foods.
const vocabularies = new WeakMap();
export function vocabulary(basics) {
  if (!vocabularies.has(basics)) {
    const known = new Map();
    for (const { common, stems } of basics) for (const w of stems) known.set(w, common || known.get(w) === true);
    vocabularies.set(basics, known);
  }
  return vocabularies.get(basics);
}

const DISHES = ['salad', 'sandwich', 'soup', 'bowl', 'wrap', 'burger', 'taco', 'pizza'];

// Every typed word must start a word in the name, in any order. Common foods come
// first, then names that begin with what was typed, then shorter names.
export function searchBasics(basics, text, limit) {
  const typed = wordsIn(text);
  if (!typed.length || typed.join('').length < 2) return [];
  const typedStems = typed.map(stem);
  const dish = typedStems.some((t) => DISHES.includes(t));
  const found = [];
  basics.forEach(({ common, words, stems, food }, order) => {
    if (!typed.every((t) => words.some((w) => starts(w, t)))) return;
    if (dish && isOtherCondiment(food.name, typedStems)) return;
    const exact = typedStems.filter((t) => stems.includes(t)).length;
    const score = (common ? 0 : 1000) - exact * 100 + (typed.some((t) => starts(words[0], t)) ? 0 : 50) + (common ? 0 : food.name.length);
    found.push({ score, order, food });
  });
  return found.sort((a, b) => a.score - b.score || a.order - b.order).slice(0, limit).map((f) => f.food);
}

// The typed words with their spelling fixed, or null if that isn't needed or possible.
export function respell(text, basics, saved = []) {
  const known = new Map(vocabulary(basics));
  for (const f of saved) for (const w of stemsIn([f.name, ...f.aliases].join(' '))) known.set(w, true);
  return fixSpelling(stemsIn(text), known, true)?.join(' ') ?? null;
}

// Everything on this phone that matches, best first: starred foods, other remembered foods,
// then basic foods. Each is { mine } or { found }. Only if nothing matches is the spelling
// fixed, and then each also has `close: true`.
export function searchLocal(state, basics, text, limit) {
  const find = (words) => {
    const mine = matchFoods(state, words, limit);
    const names = new Set(mine.map((f) => f.name.toLowerCase()));
    return [...mine.map((food) => ({ mine: food })), ...searchBasics(basics, words, limit).filter((f) => !names.has(f.name.toLowerCase())).map((food) => ({ found: food }))].slice(0, limit);
  };
  const results = find(text);
  if (results.length) return results;
  const fixed = respell(text, basics, state.foods);
  return fixed ? find(fixed).map((r) => ({ ...r, close: true })) : [];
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
const FIELDS = 'code,last_modified_t,product_name,brands,serving_size,serving_quantity,serving_quantity_unit,nutriments';

// Only the words typed are sent. Symbols are dropped because the server reads some as commands.
export function packagedUrl(text) {
  const words = tidy(text.replace(/[^\p{L}\p{N}%' ]+/gu, ' ')).split(' ').filter((w) => !/^(and|or|not|to)$/i.test(w)).join(' ').slice(0, 80);
  if (!/[\p{L}\p{N}]/u.test(words)) return null;
  const query = new URLSearchParams({ q: `(${words}) AND countries:"en:united-states"`, langs: 'en', page_size: '30', fields: FIELDS });
  return `${SERVER}?${query}`;
}

// Turns one Open Food Facts product into a result. Volunteers type these in, so
// impossible values are dropped.
export function readProduct(product) {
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
  return { name: cut(name, MAX_NAME), brand: repeats ? '' : brand, source: PACKAGED, unit, per100, servings, barcode: tidyBarcode(product.code), updated: (Number(product.last_modified_t) || 0) * 1000 };
}

// Every product in a search answer that has a name. Some may be missing their numbers.
export function readPackaged(data) {
  if (!Array.isArray(data?.hits)) throw new Error('unexpected answer');
  return data.hits.map(readProduct).filter((food) => food.name);
}

// A barcode lookup: one food, or null if it isn't listed. Calories may be unknown.
export function readScanned(data) {
  if (data?.status === 0) return null;
  if (!data?.product) throw new Error('unexpected answer');
  const food = readProduct(data.product);
  return food.name ? food : null;
}

export const packagedBarcodeUrl = (code) => `https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=${FIELDS}`;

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
