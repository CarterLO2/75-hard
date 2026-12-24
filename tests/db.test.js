// Needs a real browser. Uses its own throwaway databases, never the app's.
import * as L from '../js/logic.js';
import { openDb, loadState, saveState, MIGRATIONS } from '../js/db.js';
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

test('database: a later version upgrade preserves existing data', () => withDb(async (name) => {
  let db = await openDb(name, 1, MIGRATIONS);
  await saveState(db, sample());
  db.close();
  db = await openDb(name, 2, { ...MIGRATIONS, 2: (d) => d.createObjectStore('foods', { keyPath: 'id' }) });
  equal([...db.objectStoreNames], ['attempts', 'days', 'foods', 'settings']);
  equal(await loadState(db), sample());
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
