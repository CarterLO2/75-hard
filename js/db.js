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
  2: (db) => {
    db.createObjectStore('foods', { keyPath: 'id' });
    db.createObjectStore('entries', { keyPath: 'id' });
  },
  3: (db, tx) => {
    for (const name of ['foods', 'entries']) {
      tx.objectStore(name).openCursor().onsuccess = ({ target: { result: cursor } }) => {
        if (!cursor) return;
        cursor.update({ ...cursor.value, serving: null });
        cursor.continue();
      };
    }
  },
  4: () => {}, // settings.aiApp: loadState fills it in from DEFAULT_SETTINGS
  5: (db, tx) => { // settings.theme is filled in the same way
    const settings = tx.objectStore('settings');
    settings.get('main').onsuccess = ({ target: { result } }) => {
      if (result?.targets) settings.put({ ...result, targets: result.targets.map((t) => ({ ...t, carbs: null, fat: null })) }, 'main');
    };
    tx.objectStore('entries').openCursor().onsuccess = ({ target: { result: cursor } }) => {
      if (!cursor) return;
      // Coming straight from version 2, step 3 hasn't added `serving` to this copy yet.
      cursor.update({ serving: null, ...cursor.value, meal: null });
      cursor.continue();
    };
  },
  6: (db, tx) => {
    db.createObjectStore('keys'); // API keys, by service name: see saveKey
    tx.objectStore('foods').openCursor().onsuccess = ({ target: { result: cursor } }) => {
      if (!cursor) return;
      cursor.update({ serving: null, ...cursor.value, starred: true, source: 'manual', barcode: null, aliases: [] }); // `serving` as in step 5
      cursor.continue();
    };
  },
};

// `keys` is left out on purpose: it is never part of `state`, so it can't reach a backup
// and restoring one doesn't touch it.
const STORES = ['settings', 'attempts', 'days', 'foods', 'entries'];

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
    const foods = tx.objectStore('foods').getAll();
    const entries = tx.objectStore('entries').getAll();
    tx.oncomplete = () => resolve({
      settings: { ...DEFAULT_SETTINGS, ...settings.result },
      attempts: attempts.result,
      days: Object.fromEntries(days.result.map((d) => [d.date, d])),
      foods: foods.result,
      entries: entries.result,
    });
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

// Saves in a single transaction: it all saves, or nothing changes. Pass the state
// that is already stored as `previous` to rewrite only the parts that changed.
export function saveState(db, state, previous = null) {
  return new Promise((resolve, reject) => {
    const changed = STORES.filter((name) => state[name] !== previous?.[name]);
    if (!changed.length) return resolve();
    const tx = db.transaction(changed, 'readwrite', { durability: 'strict' });
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error);
    try {
      for (const name of changed) {
        const store = tx.objectStore(name);
        store.clear();
        if (name === 'settings') store.put(state.settings, 'main');
        else for (const record of Object.values(state[name])) store.put(record);
      }
    } catch (err) {
      tx.abort();
      reject(err);
    }
  });
}

// ---------- API keys ----------

export function loadKeys(db) {
  return new Promise((resolve, reject) => {
    const store = db.transaction('keys', 'readonly').objectStore('keys');
    const names = store.getAllKeys();
    const values = store.getAll();
    values.onsuccess = () => resolve(Object.fromEntries(names.result.map((name, i) => [name, values.result[i]])));
    names.onerror = values.onerror = () => reject(new Error('The keys couldn’t be read.'));
  });
}

// Stores a key (or `provider`, the chosen AI) on this phone only, or removes it if `value` is null.
export function saveKey(db, name, value) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('keys', 'readwrite', { durability: 'strict' });
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(new Error('The key couldn’t be saved.'));
    if (value === null) tx.objectStore('keys').delete(name);
    else tx.objectStore('keys').put(value, name);
  });
}
