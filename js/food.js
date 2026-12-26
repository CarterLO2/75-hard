// Food rules. Pure functions only: no screens, no storage, no clock.
// Food never affects whether a challenge day is complete.
//
// Nutrition values are for one serving. null means "not known" and is never treated as 0.

import { isDateKey } from './logic.js';
import { keyOf, starts, wordsIn } from './match.js';

export const NUTRIENTS = ['calories', 'protein', 'carbs', 'fat'];
export const LIMITS = { calories: 20000, protein: 2000, carbs: 2000, fat: 2000, servings: 100 };
export const MAX_NAME = 80;
export const MAX_SERVING = 60;
export const MAX_ALIASES = 20;
export const SOURCES = ['manual', 'usda', 'off', 'ai'];

const tidyName = (name) => String(name).trim().replace(/\s+/g, ' ');
const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();
const nextId = (list) => list.reduce((max, item) => Math.max(max, item.id), 0) + 1;

export const isValidAmount = (value, field) => Number.isFinite(value) && value >= 0 && value <= LIMITS[field];
export const isValidServings = (value) => Number.isFinite(value) && value > 0 && value <= LIMITS.servings;
export const isValidName = (name) => typeof name === 'string' && name === tidyName(name) && name.length >= 1 && name.length <= MAX_NAME;

// What one serving is, such as '1 cup, 158 g'. null means it was not given.
export const isValidServing = (text) => text === null || (typeof text === 'string' && text === tidyName(text) && text.length >= 1 && text.length <= MAX_SERVING);

// Reads what someone typed. Blank gives null. A decimal comma works too, but
// '1,200' is refused rather than guessed at.
export function parseNumber(text, label) {
  const value = text.trim();
  if (value === '') return null;
  if (!/^(\d+([.,]\d{1,2})?|[.,]\d{1,2})$/.test(value)) throw new Error(`${label}: enter a plain number, such as 120 or 1.5.`);
  return Number(value.replace(',', '.'));
}

export function checkFood(input) {
  const name = tidyName(input.name);
  if (!name) throw new Error('Enter a name.');
  if (name.length > MAX_NAME) throw new Error(`Keep the name under ${MAX_NAME + 1} characters.`);
  if (input.calories === null) throw new Error('Enter the calories.');
  const food = { name };
  for (const n of NUTRIENTS) {
    if (input[n] !== null && !isValidAmount(input[n], n)) throw new Error(`That ${n} number is too large.`);
    food[n] = input[n];
  }
  if (!isValidServings(input.servings)) throw new Error(`Servings must be more than 0 and at most ${LIMITS.servings}.`);
  const serving = tidyName(input.serving ?? '').slice(0, MAX_SERVING).trim() || null;
  return { ...food, serving, servings: input.servings };
}

// ---------- Entries ----------
//
// Foods typed in together share a `meal` number, so they can be shown as one meal.
// It is null for a food added by itself.

export const entriesFor = (state, date) => state.entries.filter((e) => e.date === date);

// Every logged food is also remembered in the library: see saveFood for what `input` can carry.
export function addEntry(state, date, input, { today, now }) {
  if (!isDateKey(date) || date > today) throw new Error('Food can’t be logged for a future day.');
  const food = checkFood(input);
  const next = { ...state, entries: [...state.entries, { id: nextId(state.entries), date, meal: null, ...food }] };
  return saveFood(next, { ...input, ...food }, now);
}

// Logs several foods at once. Two or more become one meal.
export function addMeal(state, date, inputs, { today, now }) {
  const meal = inputs.length > 1 ? state.entries.reduce((max, e) => Math.max(max, e.meal ?? 0), 0) + 1 : null;
  return inputs.reduce((s, input) => {
    const next = addEntry(s, date, input, { today, now });
    return { ...next, entries: [...next.entries.slice(0, -1), { ...next.entries.at(-1), meal }] };
  }, state);
}

// The day's entries in order, with each meal's foods together: [[entry], [entry, entry], ...]
export function groupMeals(entries) {
  const groups = [];
  for (const entry of entries) {
    const group = entry.meal !== null && groups.find((g) => g[0].meal === entry.meal);
    if (group) group.push(entry);
    else groups.push([entry]);
  }
  return groups;
}

// Changed numbers replace the ones in the library. Changing only how much was eaten doesn't.
export function updateEntry(state, id, input, { now }) {
  const old = state.entries.find((e) => e.id === id);
  if (!old) throw new Error('That entry no longer exists.');
  const food = checkFood(input);
  const next = { ...state, entries: state.entries.map((e) => (e.id === id ? { ...e, ...food } : e)) };
  if (['name', 'serving', ...NUTRIENTS].some((field) => food[field] !== old[field])) return saveFood(next, { ...input, ...food }, now);
  const known = findSaved(state, food);
  return known && input.starred !== undefined ? setStar(next, known.id, input.starred) : known || !input.starred ? next : saveFood(next, { ...input, ...food }, now);
}

export const deleteEntries = (state, ids) => ({ ...state, entries: state.entries.filter((e) => !ids.includes(e.id)) });

// Undo for deleteEntries: puts them back where they were in the list.
export function restoreEntries(state, entries) {
  const missing = entries.filter((entry) => !state.entries.some((e) => e.id === entry.id));
  return { ...state, entries: [...state.entries, ...missing].sort((a, b) => a.id - b.id) };
}

// ---------- The food library ----------
//
// `foods` remembers everything logged, so it can be found again offline. "My foods" is
// the ones with a star. Each also has where its numbers came from (`source`), its
// `barcode` or null, and `aliases`: what was typed when it was chosen.

// The remembered food that `food` would update: the same barcode, or else the same name.
// Two products can share a name, so ones with different barcodes are kept apart.
export function findSaved(state, food) {
  const byCode = food.barcode && state.foods.find((f) => f.barcode === food.barcode);
  return byCode || recentFoods(state).find((f) => sameName(f.name, food.name) && !(f.barcode && food.barcode));
}

// Remembers a food, with the latest numbers. Optional: source, barcode, starred, and
// alias, the words that led to it. An alias belongs to the food it was last used for.
export function saveFood(state, input, now) {
  const existing = findSaved(state, input);
  const food = checkFood(input);
  const alias = isValidName(tidyName(input.alias ?? '')) ? tidyName(input.alias).toLowerCase() : null;
  const key = alias && keyOf(alias);
  const without = (f) => (key && f.aliases.some((a) => keyOf(a) === key) ? { ...f, aliases: f.aliases.filter((a) => keyOf(a) !== key) } : f);
  const kept = existing ? without(existing).aliases : [];
  const saved = {
    ...food, id: existing?.id ?? nextId(state.foods), lastUsedAt: now.toISOString(),
    starred: input.starred ?? existing?.starred ?? false,
    source: input.source ?? existing?.source ?? 'manual',
    barcode: input.barcode ?? existing?.barcode ?? null,
    aliases: (key && key !== keyOf(food.name) ? [...kept, alias] : kept).slice(-MAX_ALIASES),
  };
  return { ...state, foods: [...state.foods.filter((f) => f !== existing).map(without), saved] };
}

export const setStar = (state, id, starred) => ({ ...state, foods: state.foods.map((f) => (f.id === id ? { ...f, starred } : f)) });

// One tap: logs the food again with the amount used last time.
export function addSavedFood(state, date, foodId, { today, now }) {
  const food = state.foods.find((f) => f.id === foodId);
  if (!food) throw new Error('That food is no longer saved.');
  return addEntry(state, date, food, { today, now });
}

export const deleteFood = (state, id) => ({ ...state, foods: state.foods.filter((f) => f.id !== id) });

export const recentFoods = (state) =>
  [...state.foods].sort((a, b) => (a.lastUsedAt < b.lastUsedAt ? 1 : a.lastUsedAt > b.lastUsedAt ? -1 : b.id - a.id));
export const myFoods = (state) => recentFoods(state).filter((f) => f.starred);

// Remembered foods where every typed word starts a word in the name, or in one alias.
// Starred ones come first, then the most recent.
export function matchFoods(state, text, limit = 4) {
  const typed = wordsIn(text);
  if (!typed.length) return [];
  const matches = (name) => { const words = wordsIn(name); return typed.every((t) => words.some((w) => starts(w, t))); };
  return recentFoods(state).filter((f) => matches(f.name) || f.aliases.some(matches)).sort((a, b) => b.starred - a.starred).slice(0, limit);
}

// ---------- Totals and targets ----------

const round = (value) => Math.round(value * 10) / 10;

export const amountOf = (entry, nutrient) => (entry[nutrient] === null ? null : entry[nutrient] * entry.servings);

// For each nutrient: the total of known values (null if foods were logged but none
// has a value) and how many foods are missing one.
export function dayTotals(entries) {
  return Object.fromEntries(NUTRIENTS.map((n) => {
    const known = entries.map((e) => amountOf(e, n)).filter((v) => v !== null);
    const total = entries.length && !known.length ? null : round(known.reduce((sum, v) => sum + v, 0));
    return [n, { total, missing: entries.length - known.length }];
  }));
}

// Targets are kept as a list of changes, so past days keep the one they had.
export const targetsFor = (state, date) =>
  state.settings.targets.filter((t) => t.from <= date).at(-1) ?? { calories: null, protein: null, carbs: null, fat: null };

export function setTargets(state, { calories = null, protein = null, carbs = null, fat = null }, today) {
  const values = { calories, protein, carbs, fat };
  for (const [name, value] of Object.entries(values)) {
    if (value !== null && (!isValidAmount(value, name) || value === 0)) throw new Error(`Enter a ${name} target from 1 to ${LIMITS[name]}, or leave it blank.`);
  }
  const targets = [...state.settings.targets.filter((t) => t.from < today), { from: today, ...values }];
  return { ...state, settings: { ...state.settings, targets } };
}
