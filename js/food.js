// Food rules. Pure functions only: no screens, no storage, no clock.
// Food never affects whether a challenge day is complete.
//
// Nutrition values are for one serving. null means "not known" and is never treated as 0.

import { isDateKey } from './logic.js';

export const NUTRIENTS = ['calories', 'protein', 'carbs', 'fat'];
export const LIMITS = { calories: 20000, protein: 2000, carbs: 2000, fat: 2000, servings: 100 };
export const MAX_NAME = 80;
export const MAX_SERVING = 60;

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

function checkFood(input) {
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

export function addEntry(state, date, input, { today, now, save = false }) {
  if (!isDateKey(date) || date > today) throw new Error('Food can’t be logged for a future day.');
  const food = checkFood(input);
  const next = { ...state, entries: [...state.entries, { id: nextId(state.entries), date, meal: null, ...food }] };
  return save ? saveFood(next, food, now) : next;
}

// Logs several foods at once. Two or more become one meal.
export function addMeal(state, date, inputs, { today, now }) {
  const meal = inputs.length > 1 ? state.entries.reduce((max, e) => Math.max(max, e.meal ?? 0), 0) + 1 : null;
  return inputs.reduce((s, input) => {
    const next = addEntry(s, date, input, { today, now, save: true });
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

export function updateEntry(state, id, input, { now, save = false }) {
  if (!state.entries.some((e) => e.id === id)) throw new Error('That entry no longer exists.');
  const food = checkFood(input);
  const next = { ...state, entries: state.entries.map((e) => (e.id === id ? { ...e, ...food } : e)) };
  return save ? saveFood(next, food, now) : next;
}

export const deleteEntries = (state, ids) => ({ ...state, entries: state.entries.filter((e) => !ids.includes(e.id)) });

// Undo for deleteEntries: puts them back where they were in the list.
export function restoreEntries(state, entries) {
  const missing = entries.filter((entry) => !state.entries.some((e) => e.id === entry.id));
  return { ...state, entries: [...state.entries, ...missing].sort((a, b) => a.id - b.id) };
}

// ---------- Saved foods ----------

// One saved food per name. Saving again updates its numbers and moves it to the front.
export function saveFood(state, food, now) {
  const existing = state.foods.find((f) => sameName(f.name, food.name));
  const saved = { ...food, id: existing?.id ?? nextId(state.foods), lastUsedAt: now.toISOString() };
  return { ...state, foods: [...state.foods.filter((f) => f !== existing), saved] };
}

// One tap: logs the food again with the amount used last time.
export function addSavedFood(state, date, foodId, { today, now }) {
  const food = state.foods.find((f) => f.id === foodId);
  if (!food) throw new Error('That food is no longer saved.');
  return addEntry(state, date, food, { today, now, save: true });
}

export const deleteFood = (state, id) => ({ ...state, foods: state.foods.filter((f) => f.id !== id) });

export const recentFoods = (state) =>
  [...state.foods].sort((a, b) => (a.lastUsedAt < b.lastUsedAt ? 1 : a.lastUsedAt > b.lastUsedAt ? -1 : b.id - a.id));

// Foods whose name has a word starting with what was typed, most recent first.
export function matchFoods(state, text, limit = 4) {
  const query = tidyName(text).toLowerCase();
  if (!query) return [];
  return recentFoods(state).filter((f) => ` ${f.name.toLowerCase()}`.includes(` ${query}`)).slice(0, limit);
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
