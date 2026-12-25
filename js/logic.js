// Day and reset rules. Pure functions only: no screens, no storage, no clock.
// Every function that changes something returns a new state object.
//
// Dates are 'YYYY-MM-DD' strings naming a challenge day in the phone's local time.

export const CHALLENGE_DAYS = 75;
export const BACKUP_REMINDER_DAYS = 7;
export const MAX_WATER_OZ = 1024;

export const DEFAULT_SETTINGS = Object.freeze({
  waterGoal: 128, // fluid ounces: 1 gallon
  cutoffMinutes: 180, // minutes after midnight: 3:00 AM
  createdAt: null,
  lastBackupAt: null,
  targets: [], // [{ from: date, calories, protein, carbs, fat }], oldest first
  aiApp: 'claude', // which AI app to open for photos: see ask-ai.js
  theme: 'ember', // the app's colors: see themes.js
});

export const TASKS = ['workout1', 'workout2', 'diet', 'water', 'reading', 'photo'];
const TOGGLES = ['workout1', 'outdoor1', 'workout2', 'outdoor2', 'diet', 'reading', 'photo'];

// ---------- Dates ----------

const pad = (n) => String(n).padStart(2, '0');
const toKey = (y, m, d) => `${String(y).padStart(4, '0')}-${pad(m)}-${pad(d)}`;

export function isDateKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return y >= 2000 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

// UTC is used here only for calendar arithmetic, where every day is 24 hours.
const dayIndex = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86400000;
};

export function addDays(key, n) {
  const t = new Date((dayIndex(key) + n) * 86400000);
  return toKey(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

export const daysBetween = (from, to) => dayIndex(to) - dayIndex(from);

// The challenge day at a given moment. Comparing against a real local cutoff time
// keeps this right when clocks change, and stops a repeated hour in autumn from
// moving the day backward.
export function challengeDate(now, cutoffMinutes) {
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  const key = toKey(y, m + 1, d);
  const cutoff = new Date(y, m, d, Math.floor(cutoffMinutes / 60), cutoffMinutes % 60);
  return now < cutoff ? addDays(key, -1) : key;
}

// ---------- Days ----------

export function newDay(date, waterGoal) {
  return {
    date,
    workout1: false, outdoor1: false,
    workout2: false, outdoor2: false,
    diet: false, reading: false, photo: false,
    waterLog: [], // each amount added, in ounces
    waterGoal, // the goal in force that day, so later changes never rewrite history
    late: [], // items confirmed afterwards with "I did it, forgot to log"
    failed: false,
  };
}

export const waterTotal = (day) => day.waterLog.reduce((sum, oz) => sum + oz, 0);

export function isTaskDone(day, task) {
  if (day.late.includes(task)) return true;
  if (task === 'water') return waterTotal(day) >= day.waterGoal;
  if (task === 'outdoor') return (day.workout1 && day.outdoor1) || (day.workout2 && day.outdoor2);
  return day[task];
}

// Everything still needed. 'outdoor' is the rule that one workout is outside.
export const missingItems = (day) => [...TASKS, 'outdoor'].filter((t) => !isTaskDone(day, t));

export const isComplete = (day) => missingItems(day).length === 0;

// Tasks left out of six. The outdoor rule only counts separately once both
// workouts are checked, because until then an unchecked workout can satisfy it.
export function tasksLeft(day) {
  const missing = missingItems(day);
  const tasks = missing.filter((t) => t !== 'outdoor').length;
  const workoutOpen = missing.includes('workout1') || missing.includes('workout2');
  return tasks + (missing.includes('outdoor') && !workoutOpen ? 1 : 0);
}

// ---------- State ----------

export const emptyState = () => ({
  settings: { ...DEFAULT_SETTINGS },
  attempts: [],
  days: {},
  foods: [], // saved foods, for re-adding
  entries: [], // what was eaten, each with its own copy of the numbers
});

export const lastDayOf = (attempt) => attempt.endDate ?? addDays(attempt.startDate, CHALLENGE_DAYS - 1);
export const currentAttempt = (state) => state.attempts.at(-1) ?? null;
export const dayNumber = (attempt, date) => daysBetween(attempt.startDate, date) + 1;

export const attemptFor = (state, date) =>
  state.attempts.find((a) => date >= a.startDate && date <= lastDayOf(a)) ?? null;

const withDay = (state, day) => ({ ...state, days: { ...state.days, [day.date]: day } });
const withLastAttempt = (state, changes) => ({
  ...state,
  attempts: [...state.attempts.slice(0, -1), { ...state.attempts.at(-1), ...changes }],
});

function addAttempt(state, startDate) {
  const id = state.attempts.reduce((max, a) => Math.max(max, a.id), 0) + 1;
  return { ...state, attempts: [...state.attempts, { id, startDate, endDate: null, status: 'active' }] };
}

export function earliestStart(state, today) {
  const ended = state.attempts.filter((a) => a.status !== 'active').at(-1);
  if (!ended) return today;
  const next = addDays(ended.endDate, 1);
  return next > today ? next : today;
}

function checkStart(state, startDate, today) {
  if (!isDateKey(startDate)) throw new Error('Choose a valid start date.');
  if (startDate < earliestStart(state, today)) throw new Error('The start date can’t be in the past.');
}

export function startChallenge(state, startDate, today) {
  if (currentAttempt(state)?.status === 'active') throw new Error('A challenge is already running.');
  checkStart(state, startDate, today);
  return advance(addAttempt(state, startDate), today);
}

// The start date is locked once Day 1 has ended.
export function canChangeStart(state, today) {
  const attempt = currentAttempt(state);
  return attempt?.status === 'active' && today <= attempt.startDate;
}

export function changeStart(state, startDate, today) {
  if (!canChangeStart(state, today)) throw new Error('The start date is locked once Day 1 has ended.');
  checkStart(state, startDate, today);
  return advance(withLastAttempt(state, { startDate }), today);
}

// Bring the state up to date: give every elapsed day a record (fixing its water
// goal at the value in force), and mark the attempt completed once Day 75 is done
// and nothing before it is unsettled. Never fails or resets anything by itself.
export function advance(state, today) {
  const attempt = currentAttempt(state);
  if (!attempt || attempt.status === 'failed') return state;
  const day75 = addDays(attempt.startDate, CHALLENGE_DAYS - 1);

  let next = state;
  if (attempt.status === 'active') {
    const until = today < day75 ? today : day75;
    const days = { ...state.days };
    let added = false;
    for (let d = attempt.startDate; d <= until; d = addDays(d, 1)) {
      if (days[d]) continue;
      days[d] = newDay(d, state.settings.waterGoal);
      added = true;
    }
    if (added) next = { ...state, days };
  }

  const last = next.days[day75];
  const finished = Boolean(last && isComplete(last)) && today >= day75 && pendingDays(next, today).length === 0;
  if (finished && attempt.status === 'active') return withLastAttempt(next, { status: 'completed', endDate: day75 });
  if (!finished && attempt.status === 'completed' && today === day75) {
    return withLastAttempt(next, { status: 'active', endDate: null }); // unchecked again on Day 75 itself
  }
  return next;
}

// Ended, incomplete days of the current attempt, oldest first.
export function pendingDays(state, today) {
  const attempt = currentAttempt(state);
  if (attempt?.status !== 'active') return [];
  const pending = [];
  const last = lastDayOf(attempt);
  for (let d = attempt.startDate; d < today && d <= last; d = addDays(d, 1)) {
    const day = state.days[d];
    if (!day || !isComplete(day)) pending.push(d);
  }
  return pending;
}

function requireOldest(state, date, today) {
  if (pendingDays(state, today)[0] !== date) throw new Error('That day is already settled.');
}

export function confirmDone(state, date, today) {
  const s = advance(state, today);
  requireOldest(s, date, today);
  const day = s.days[date];
  return advance(withDay(s, { ...day, late: [...day.late, ...missingItems(day)] }), today);
}

// Ends the attempt on the missed day. The next day becomes Day 1 of a new one.
export function markMissed(state, date, today) {
  const s = advance(state, today);
  requireOldest(s, date, today);
  const failed = withLastAttempt(withDay(s, { ...s.days[date], failed: true }), { status: 'failed', endDate: date });
  return advance(addAttempt(failed, addDays(date, 1)), today);
}

// ---------- Logging today ----------

function editToday(state, date, today, change) {
  if (date !== today) throw new Error('A new day has started.');
  const s = advance(state, today);
  if (pendingDays(s, today).length) throw new Error('Settle your unlogged days first.');
  const day = s.days[today];
  if (!day || attemptFor(s, today) !== currentAttempt(s)) throw new Error('There is no checklist for today.');
  return advance(withDay(s, { ...day, ...change(day) }), today);
}

export function setTask(state, date, field, value, today) {
  if (!TOGGLES.includes(field)) throw new Error(`Unknown task: ${field}`);
  return editToday(state, date, today, () => ({ [field]: Boolean(value) }));
}

// Checks off a workout by where it was done: 'indoor', 'outdoor', or null for not done.
export function setWorkout(state, date, number, place, today) {
  if (![1, 2].includes(number) || ![null, 'indoor', 'outdoor'].includes(place)) throw new Error('Unknown workout.');
  return editToday(state, date, today, () => ({ [`workout${number}`]: place !== null, [`outdoor${number}`]: place === 'outdoor' }));
}

export const workoutPlace = (day, number) => (!day[`workout${number}`] ? null : day[`outdoor${number}`] ? 'outdoor' : 'indoor');

export function addWater(state, date, oz, today) {
  if (!Number.isInteger(oz) || oz < 1 || oz > MAX_WATER_OZ) {
    throw new Error(`Enter a whole number of ounces from 1 to ${MAX_WATER_OZ}.`);
  }
  return editToday(state, date, today, (day) => ({ waterLog: [...day.waterLog, oz] }));
}

export const undoWater = (state, date, today) =>
  editToday(state, date, today, (day) => ({ waterLog: day.waterLog.slice(0, -1) }));

// ---------- Settings ----------

export const isValidWaterGoal = (oz) => Number.isInteger(oz) && oz >= 1 && oz <= MAX_WATER_OZ;
export const isValidCutoff = (min) => Number.isInteger(min) && min >= 0 && min <= 720;

// Applies to today and later. Earlier days keep the goal they had.
export function setWaterGoal(state, oz, today) {
  if (!isValidWaterGoal(oz)) throw new Error(`Enter a whole number of ounces from 1 to ${MAX_WATER_OZ}.`);
  let next = advance(state, today);
  next = { ...next, settings: { ...next.settings, waterGoal: oz } };
  if (next.days[today]) next = withDay(next, { ...next.days[today], waterGoal: oz });
  return advance(next, today);
}

export function setCutoff(state, minutes) {
  if (!isValidCutoff(minutes)) throw new Error('Choose a valid cutoff time.');
  return { ...state, settings: { ...state.settings, cutoffMinutes: minutes } };
}

// ---------- History and reminders ----------

// 'none' | 'future' | 'today' | 'complete' | 'failed' | 'unconfirmed'
export function dayStatus(state, date, today) {
  if (!attemptFor(state, date)) return 'none';
  const day = state.days[date];
  if (day?.failed) return 'failed';
  if (day && isComplete(day)) return 'complete';
  if (date === today) return 'today';
  return date > today ? 'future' : 'unconfirmed';
}

export function backupDue(state, now) {
  const since = state.settings.lastBackupAt ?? state.settings.createdAt;
  if (!since || state.attempts.length === 0) return false;
  return now.getTime() - Date.parse(since) >= BACKUP_REMINDER_DAYS * 86400000;
}
