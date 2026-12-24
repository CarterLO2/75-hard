// IndexedDB storage. All personal data lives here, on this device only.

import { DEFAULT_SETTINGS } from './logic.js';
import { SCHEMA_VERSION } from './backup.js';

export const DB_NAME = '75-hard';

// One entry per database version, run in order for whichever versions a phone has
// not had yet. Never edit an entry that has shipped: add the next number, preserve
// the existing data, and raise SCHEMA_VERSION in backup.js with a matching upgrade.
// Entries must be synchronous or use only callbacks on requests from `tx`.
export const MIGRATIONS = {
  1: (db) => {
    db.createObjectStore('settings'); // one record, under the key 'main'
    db.createObjectStore('attempts', { keyPath: 'id' });
    db.createObjectStore('days', { keyPath: 'date' });
  },
};

const STORES = ['settings', 'attempts', 'days'];

export function openDb(name = DB_NAME, version = SCHEMA_VERSION, migrations = MIGRATIONS) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, version);
    request.onupgradeneeded = ({ oldVersion }) => {
      for (let v = oldVersion + 1; v <= version; v++) migrations[v](request.result, request.transaction);
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close(); // let a newer copy of the app upgrade
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  });
}

export function loadState(db) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES, 'readonly');
    const settings = tx.objectStore('settings').get('main');
    const attempts = tx.objectStore('attempts').getAll(); // in id order
    const days = tx.objectStore('days').getAll();
    tx.oncomplete = () => resolve({
      settings: { ...DEFAULT_SETTINGS, ...settings.result },
      attempts: attempts.result,
      days: Object.fromEntries(days.result.map((d) => [d.date, d])),
    });
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

// Replaces everything in a single transaction: it all saves, or nothing changes.
export function saveState(db, state) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES, 'readwrite', { durability: 'strict' });
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error);
    try {
      for (const name of STORES) tx.objectStore(name).clear();
      tx.objectStore('settings').put(state.settings, 'main');
      for (const attempt of state.attempts) tx.objectStore('attempts').put(attempt);
      for (const day of Object.values(state.days)) tx.objectStore('days').put(day);
    } catch (err) {
      tx.abort();
      reject(err);
    }
  });
}
