// Turning data into a backup file and back. Pure: no storage or screens.

import { TASKS, CHALLENGE_DAYS, daysBetween, isDateKey, isValidCutoff, isValidWaterGoal, MAX_WATER_OZ } from './logic.js';
import { readBarcode } from './barcode.js';
import { MAX_ALIASES, NUTRIENTS, SOURCES, isValidAmount, isValidName, isValidServing, isValidServings } from './food.js';
import { isAiApp } from './ask-ai.js';
import { isTheme } from './themes.js';

export const BACKUP_APP = '75-hard';

// Must match the database version in db.js. When the data shape changes, raise both
// and add an entry here that upgrades older backup data: { 2: (data) => newData }.
export const SCHEMA_VERSION = 6;
const addFields = (list, fields) => (Array.isArray(list) ? list.map((item) => ({ ...item, ...fields })) : list);
const upgrades = {
  // Phase 2 added food and daily targets.
  2: (data) => ({ ...data, settings: { ...data.settings, targets: [] }, foods: [], entries: [] }),
  // Phase 3 added what one serving is.
  3: (data) => ({ ...data, foods: addFields(data.foods, { serving: null }), entries: addFields(data.entries, { serving: null }) }),
  // Phase 4 added which AI app to use for photos.
  4: (data) => ({ ...data, settings: { ...data.settings, aiApp: 'claude' } }),
  // Phase 5 added colors, carb and fat targets, and foods grouped as meals.
  5: (data) => ({
    ...data,
    settings: { ...data.settings, theme: 'ember', targets: addFields(data.settings?.targets, { carbs: null, fat: null }) },
    entries: addFields(data.entries, { meal: null }),
  }),
  // Phase 6 made saved foods a library, with a star for the ones in My foods.
  // Ones already saved are starred, so they stay in My foods.
  6: (data) => ({ ...data, foods: addFields(data.foods, { starred: true, source: 'manual', barcode: null, aliases: [] }) }),
};

// API keys are not in `state`, so they can never end up in a backup.
export function createBackup(state, now) {
  const exportedAt = now.toISOString();
  const settings = { ...state.settings, lastBackupAt: exportedAt };
  const backup = {
    app: BACKUP_APP,
    schemaVersion: SCHEMA_VERSION,
    exportedAt,
    data: { settings, attempts: state.attempts, days: Object.values(state.days), foods: state.foods, entries: state.entries },
  };
  return JSON.stringify(backup, null, 2);
}

const fail = (message) => { throw new Error(message); };
const damaged = () => fail('This backup file is damaged, so nothing was changed.');
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isTimestamp = (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v));

// Returns { state, exportedAt } or throws with a message to show the user.
export function parseBackup(text) {
  let file;
  try { file = JSON.parse(text); } catch { fail('That file isn’t a 75 Hard backup.'); }
  if (!isObject(file) || file.app !== BACKUP_APP) fail('That file isn’t a 75 Hard backup.');
  if (!Number.isInteger(file.schemaVersion) || file.schemaVersion < 1) damaged();
  if (file.schemaVersion > SCHEMA_VERSION) fail('This backup is from a newer version of the app. Update the app, then try again.');
  if (!isTimestamp(file.exportedAt) || !isObject(file.data)) damaged();

  let data = file.data;
  for (let v = file.schemaVersion + 1; v <= SCHEMA_VERSION; v++) data = upgrades[v](data);
  return { state: readState(data), exportedAt: file.exportedAt };
}

// Rebuilds the state from known fields only, checking every one.
function readState({ settings, attempts, days, foods, entries }) {
  if (!isObject(settings) || ![attempts, days, foods, entries].every(Array.isArray)) damaged();
  const { waterGoal, cutoffMinutes, createdAt, lastBackupAt } = settings;
  if (!isValidWaterGoal(waterGoal) || !isValidCutoff(cutoffMinutes) || !isAiApp(settings.aiApp) || !isTheme(settings.theme)) damaged();
  if (![createdAt, lastBackupAt].every((t) => t === null || isTimestamp(t))) damaged();

  const cleanDays = {};
  for (const day of days) {
    const clean = readDay(day);
    if (cleanDays[clean.date]) damaged();
    cleanDays[clean.date] = clean;
  }

  const cleanAttempts = attempts.map((a, i) => {
    if (!isObject(a) || !Number.isInteger(a.id) || !isDateKey(a.startDate)) damaged();
    if (a.status === 'active') {
      if (a.endDate !== null || i !== attempts.length - 1) damaged();
    } else {
      if (!['failed', 'completed'].includes(a.status) || !isDateKey(a.endDate)) damaged();
      const length = daysBetween(a.startDate, a.endDate) + 1;
      if (length < 1 || length > CHALLENGE_DAYS) damaged();
      if (a.status === 'completed' && length !== CHALLENGE_DAYS) damaged();
      if (a.status === 'failed' && !cleanDays[a.endDate]?.failed) damaged();
    }
    const previous = attempts[i - 1];
    if (previous && (a.id <= previous.id || a.startDate <= previous.endDate)) damaged();
    return { id: a.id, startDate: a.startDate, endDate: a.endDate, status: a.status };
  });

  return {
    settings: { waterGoal, cutoffMinutes, createdAt, lastBackupAt, targets: readTargets(settings.targets), aiApp: settings.aiApp, theme: settings.theme },
    attempts: cleanAttempts,
    days: cleanDays,
    foods: readFoods(foods, isLibraryFood, ({ lastUsedAt, starred, source, barcode, aliases }) => ({ lastUsedAt, starred, source, barcode, aliases: [...aliases] })),
    entries: readFoods(entries, (e) => isDateKey(e.date) && (e.meal === null || (Number.isInteger(e.meal) && e.meal > 0)), ({ date, meal }) => ({ date, meal })),
  };
}

const isLibraryFood = (f) => isTimestamp(f.lastUsedAt) && typeof f.starred === 'boolean' && SOURCES.includes(f.source)
  && (f.barcode === null || (typeof f.barcode === 'string' && readBarcode(f.barcode) === f.barcode))
  && Array.isArray(f.aliases) && f.aliases.length <= MAX_ALIASES && f.aliases.every(isValidName);

function readTargets(targets) {
  if (!Array.isArray(targets)) damaged();
  return targets.map((t, i) => {
    if (!isObject(t) || !isDateKey(t.from) || (i > 0 && t.from <= targets[i - 1].from)) damaged();
    for (const n of NUTRIENTS) if (t[n] !== null && !isValidAmount(t[n], n)) damaged();
    return { from: t.from, calories: t.calories, protein: t.protein, carbs: t.carbs, fat: t.fat };
  });
}

// Saved foods and entries share the same fields, plus one of their own.
function readFoods(list, checkOwn, ownFields) {
  const ids = new Set();
  return list.map((item) => {
    if (!isObject(item) || !Number.isInteger(item.id) || ids.has(item.id) || !checkOwn(item)) damaged();
    ids.add(item.id);
    if (!isValidName(item.name) || !isValidServings(item.servings) || !isValidServing(item.serving) || item.calories === null) damaged();
    const clean = { id: item.id, name: item.name, serving: item.serving, servings: item.servings, ...ownFields(item) };
    for (const n of NUTRIENTS) {
      if (item[n] !== null && !isValidAmount(item[n], n)) damaged();
      clean[n] = item[n];
    }
    return clean;
  });
}

function readDay(day) {
  if (!isObject(day) || !isDateKey(day.date) || !isValidWaterGoal(day.waterGoal)) damaged();
  const clean = { date: day.date };
  for (const field of ['workout1', 'outdoor1', 'workout2', 'outdoor2', 'diet', 'reading', 'photo', 'failed']) {
    if (typeof day[field] !== 'boolean') damaged();
    clean[field] = day[field];
  }
  if (!Array.isArray(day.waterLog) || !day.waterLog.every((oz) => Number.isInteger(oz) && oz >= 1 && oz <= MAX_WATER_OZ)) damaged();
  if (!Array.isArray(day.late) || !day.late.every((t) => t === 'outdoor' || TASKS.includes(t))) damaged();
  return { ...clean, waterLog: [...day.waterLog], waterGoal: day.waterGoal, late: [...day.late] };
}
