// Turning data into a backup file and back. Pure: no storage or screens.

import { TASKS, CHALLENGE_DAYS, daysBetween, isDateKey, isValidCutoff, isValidWaterGoal, MAX_WATER_OZ } from './logic.js';

export const BACKUP_APP = '75-hard';

// Must match the database version in db.js. When the data shape changes, raise both
// and add an entry here that upgrades older backup data: { 2: (data) => newData }.
export const SCHEMA_VERSION = 1;
const upgrades = {};

export function createBackup(state, now) {
  const exportedAt = now.toISOString();
  const settings = { ...state.settings, lastBackupAt: exportedAt };
  const backup = {
    app: BACKUP_APP,
    schemaVersion: SCHEMA_VERSION,
    exportedAt,
    data: { settings, attempts: state.attempts, days: Object.values(state.days) },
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
function readState({ settings, attempts, days }) {
  if (!isObject(settings) || !Array.isArray(attempts) || !Array.isArray(days)) damaged();
  const { waterGoal, cutoffMinutes, createdAt, lastBackupAt } = settings;
  if (!isValidWaterGoal(waterGoal) || !isValidCutoff(cutoffMinutes)) damaged();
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

  return { settings: { waterGoal, cutoffMinutes, createdAt, lastBackupAt }, attempts: cleanAttempts, days: cleanDays };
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
