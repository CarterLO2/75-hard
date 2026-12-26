// Needs a real browser. Uses its own throwaway databases, never the app's.
import * as L from '../js/logic.js';
import * as F from '../js/food.js';
import { openDb, loadKeys, loadState, saveKey, saveState } from '../js/db.js';
import { createBackup, parseBackup } from '../js/backup.js';
import { test, equal } from './harness.js';

const remove = (name) => new Promise((resolve, reject) => {
  const r = indexedDB.deleteDatabase(name);
  r.onsuccess = resolve;
  r.onerror = r.onblocked = () => reject(new Error('could not delete test database'));
});
async function withDb(fn) {
  const name = `75-hard-test-${Math.random()}`;
  try { await fn(name); } finally { await remove(name); }
}
// Foods as they were before Phase 6, and as an upgrade leaves them.
const beforeLibrary = (list) => list.map(({ starred, source, barcode, aliases, ...item }) => item);
const upgraded = (s) => ({ ...s, foods: s.foods.map((f) => ({ ...f, starred: true, source: 'manual', barcode: null, aliases: [] })) });
const sample = () => {
  let s = L.emptyState();
  s.settings.createdAt = new Date(2027, 0, 4).toISOString();
  s = L.startChallenge(s, '2027-01-04', '2027-01-04');
  s = L.addWater(s, '2027-01-04', 32, '2027-01-04');
  return L.markMissed(s, '2027-01-04', '2027-01-06');
};

test('database: saved data is there after closing and reopening', () => withDb(async (name) => {
  let db = await openDb(name);
  equal(await loadState(db), L.emptyState(), 'starts empty');
  await saveState(db, sample());
  db.close();
  db = await openDb(name);
  equal(await loadState(db), sample());
  db.close();
}));

test('database: a failed save leaves the old data untouched', () => withDb(async (name) => {
  const db = await openDb(name);
  await saveState(db, sample());
  const bad = { ...sample(), days: { x: { noDate: true } } };
  let refused = false;
  try { await saveState(db, bad); } catch { refused = true; }
  equal(refused, true);
  equal(await loadState(db), sample());
  db.close();
}));

test('database: upgrading a Phase 1 phone keeps all its data', () => withDb(async (name) => {
  let db = await openDb(name, 1);
  equal([...db.objectStoreNames], ['attempts', 'days', 'settings']);
  const { foods, entries, ...old } = sample();
  const { targets, ...oldSettings } = old.settings; // Phase 1 had no targets
  await new Promise((resolve, reject) => {
    const tx = db.transaction(['settings', 'attempts', 'days'], 'readwrite');
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.objectStore('settings').put(oldSettings, 'main');
    for (const a of old.attempts) tx.objectStore('attempts').put(a);
    for (const d of Object.values(old.days)) tx.objectStore('days').put(d);
  });
  db.close();
  db = await openDb(name);
  equal([...db.objectStoreNames], ['attempts', 'days', 'entries', 'foods', 'keys', 'settings']);
  equal(await loadState(db), sample());
  db.close();
}));

test('database: upgrading a Phase 2 phone keeps all its food', () => withDb(async (name) => {
  let db = await openDb(name, 2);
  const food = { name: 'Eggs', calories: 70, protein: 6, carbs: null, fat: 5, servings: 2 };
  let s = sample();
  for (const n of ['Eggs', 'Toast']) s = F.addEntry(s, '2027-01-06', { ...food, name: n }, { today: '2027-01-06', now: new Date(2027, 0, 6), save: true });
  const old = (list) => beforeLibrary(list).map(({ serving, ...item }) => item); // Phase 2 had no serving
  await saveState(db, { ...s, foods: old(s.foods), entries: old(s.entries) });
  db.close();
  db = await openDb(name);
  equal(await loadState(db), upgraded(s));
  db.close();
}));

test('database: upgrading a Phase 4 phone keeps its food, targets and checklist', () => withDb(async (name) => {
  let db = await openDb(name, 4);
  let s = F.setTargets(sample(), { calories: 2200, protein: 180 }, '2027-01-06');
  for (const n of ['Eggs', 'Toast']) s = F.addEntry(s, '2027-01-06', { name: n, serving: '1 large', calories: 70, protein: 6, carbs: null, fat: 5, servings: 2 }, { today: '2027-01-06', now: new Date(2027, 0, 6), save: true });
  const { theme, ...settings } = s.settings;
  await saveState(db, { ...s,
    settings: { ...settings, aiApp: 'gemini', targets: settings.targets.map(({ carbs, fat, ...t }) => t) },
    foods: beforeLibrary(s.foods), entries: s.entries.map(({ meal, ...e }) => e) });
  db.close();
  db = await openDb(name);
  equal(await loadState(db), upgraded({ ...s, settings: { ...s.settings, aiApp: 'gemini' } }));
  db.close();
}));

test('database: saving only what changed still stores everything', () => withDb(async (name) => {
  const db = await openDb(name);
  const first = sample();
  await saveState(db, first);
  const food = { name: 'Eggs', calories: 70, protein: 6, carbs: null, fat: 5, servings: 2 };
  const second = F.addEntry(first, '2027-01-06', food, { today: '2027-01-06', now: new Date(2027, 0, 6), save: true });
  await saveState(db, second, first);
  equal(await loadState(db), second);
  const third = F.deleteEntries(second, [1]);
  await saveState(db, third, second);
  equal(await loadState(db), third);
  db.close();
}));

test('database: a backup restores into a fresh install', () => withDb(async (name) => {
  const now = new Date(2027, 0, 6, 12);
  const { state } = parseBackup(createBackup(sample(), now));
  const db = await openDb(name);
  await saveState(db, state);
  const expected = sample();
  expected.settings.lastBackupAt = now.toISOString();
  equal(await loadState(db), expected);
  db.close();
}));

test('database: upgrading a Phase 5 phone keeps everything and stars its saved foods', () => withDb(async (name) => {
  let db = await openDb(name, 5);
  equal([...db.objectStoreNames].includes('keys'), false);
  const when = { today: '2027-01-06', now: new Date(2027, 0, 6) };
  const food = { name: 'Eggs', serving: '1 large', calories: 70, protein: 6, carbs: null, fat: 5, servings: 2 };
  let s = F.setTargets(sample(), { calories: 2200, fat: 70 }, '2027-01-06');
  s = F.addMeal(F.addEntry(s, '2027-01-06', food, when), '2027-01-06', [{ ...food, name: 'Toast' }, { ...food, name: 'Jam' }], when);
  s = { ...s, settings: { ...s.settings, theme: 'plum' } };
  await saveState(db, { ...s, foods: beforeLibrary(s.foods) });
  db.close();
  db = await openDb(name);
  equal(await loadState(db), upgraded(s));
  equal(await loadKeys(db), {});
  db.close();
}));

test('keys: stored apart from the data, never in a backup, and untouched by a restore', () => withDb(async (name) => {
  const db = await openDb(name);
  await saveState(db, sample());
  await saveKey(db, 'usda', 'TEST-KEY-NOT-REAL');
  await saveKey(db, 'gemini', 'TEST-KEY-AI');
  await saveKey(db, 'provider', 'gemini');
  const state = await loadState(db);
  const text = createBackup(state, new Date(2027, 0, 7));
  equal([JSON.stringify(state).includes('TEST-KEY'), text.includes('TEST-KEY')], [false, false]);
  await saveState(db, parseBackup(text).state);
  await saveState(db, L.emptyState(), parseBackup(text).state);
  equal(await loadKeys(db), { gemini: 'TEST-KEY-AI', provider: 'gemini', usda: 'TEST-KEY-NOT-REAL' });
  await saveKey(db, 'usda', null);
  equal(await loadKeys(db), { gemini: 'TEST-KEY-AI', provider: 'gemini' });
  db.close();
}));
