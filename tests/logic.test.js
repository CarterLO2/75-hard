import * as L from '../js/logic.js';
import { createBackup, parseBackup } from '../js/backup.js';
import { test, equal, throws } from './harness.js';

const START = '2027-01-04';
const NOW = new Date(2027, 0, 4, 12);
const begin = (start = START) => {
  const s = L.emptyState();
  s.settings.createdAt = NOW.toISOString();
  return L.startChallenge(s, start, start);
};
const doAll = (state, date) => {
  let s = state;
  for (const f of ['workout1', 'workout2', 'outdoor2', 'diet', 'reading', 'photo']) s = L.setTask(s, date, f, true, date);
  return L.addWater(s, date, 128, date);
};
const doDays = (state, from, count) => {
  let s = state;
  for (let i = 0; i < count; i++) s = doAll(s, L.addDays(from, i));
  return s;
};
const statuses = (s) => s.attempts.map((a) => [a.startDate, a.endDate, a.status]);

// ---------- Cutoff ----------
test('the day ends at the cutoff, not midnight', () => {
  equal(L.challengeDate(new Date(2027, 0, 5, 2, 59, 59), 180), '2027-01-04');
  equal(L.challengeDate(new Date(2027, 0, 5, 3, 0, 0), 180), '2027-01-05');
  equal(L.challengeDate(new Date(2027, 0, 5, 0, 0, 0), 0), '2027-01-05');
  equal(L.challengeDate(new Date(2027, 0, 4, 23, 59), 180), '2027-01-04', 'late evening uses the local date, not UTC');
});
test('the cutoff works across month and year ends', () => {
  equal(L.challengeDate(new Date(2027, 0, 1, 1), 180), '2026-12-31');
  equal(L.challengeDate(new Date(2028, 2, 1, 1), 180), '2028-02-29');
});
test('the day never moves backward and changes once per day, all year', () => {
  for (const cutoff of [0, 60, 90, 120, 150, 180, 360]) {
    const end = new Date(2028, 0, 2).getTime();
    let last = L.challengeDate(new Date(2027, 0, 1, 12), cutoff);
    for (let t = new Date(2027, 0, 1, 12).getTime(); t < end; t += 15 * 60000) {
      const d = L.challengeDate(new Date(t), cutoff);
      if (d !== last && d !== L.addDays(last, 1)) throw new Error(`cutoff ${cutoff}: ${last} then ${d}`);
      last = d;
    }
  }
});
test('date math counts calendar days across clock changes', () => {
  equal(L.addDays('2027-03-13', 2), '2027-03-15');
  equal(L.addDays('2027-11-06', 2), '2027-11-08');
  equal(L.daysBetween('2027-03-01', '2027-04-01'), 31);
  equal(L.daysBetween('2027-10-15', '2027-11-15'), 31);
});
test('a challenge spanning a clock change still has 75 distinct days', () => {
  const s = doDays(begin('2027-02-01'), '2027-02-01', 75);
  equal(statuses(s), [['2027-02-01', '2027-04-16', 'completed']]);
  equal(Object.keys(s.days).length, 75);
});

// ---------- Completing a day ----------
test('a day needs every task', () => {
  let s = begin();
  equal(L.tasksLeft(s.days[START]), 6);
  s = doAll(s, START);
  equal(L.isComplete(s.days[START]), true);
  equal(L.tasksLeft(s.days[START]), 0);
  for (const f of ['workout1', 'workout2', 'diet', 'reading', 'photo']) {
    equal(L.isComplete(L.setTask(s, START, f, false, START).days[START]), false, f);
  }
});
test('at least one workout must be outdoors', () => {
  let s = L.setTask(doAll(begin(), START), START, 'outdoor2', false, START);
  equal(L.missingItems(s.days[START]), ['outdoor']);
  equal(L.tasksLeft(s.days[START]), 1);
  s = L.setTask(s, START, 'outdoor1', true, START);
  equal(L.isComplete(s.days[START]), true);
});
test('an outdoor switch only counts if that workout is done', () => {
  const s = L.setTask(begin(), START, 'outdoor1', true, START);
  equal(L.isTaskDone(s.days[START], 'outdoor'), false);
  equal(L.tasksLeft(s.days[START]), 6);
});
test('water completes at the goal and can be undone', () => {
  let s = L.addWater(begin(), START, 127, START);
  equal(L.isTaskDone(s.days[START], 'water'), false);
  s = L.addWater(s, START, 1, START);
  equal(L.isTaskDone(s.days[START], 'water'), true);
  s = L.undoWater(s, START, START);
  equal(L.waterTotal(s.days[START]), 127);
  for (const bad of [0, -8, 1.5, NaN, 99999]) throws(() => L.addWater(s, START, bad, START), /whole number/);
});
test('a tap on an out-of-date screen is not logged to the wrong day', () => {
  throws(() => L.setTask(begin(), START, 'diet', true, '2027-01-05'), /new day/);
});

// ---------- Unlogged days ----------
test('an incomplete day never resets by itself', () => {
  const s = L.advance(begin(), '2027-01-08');
  equal(statuses(s), [[START, null, 'active']]);
  equal(L.pendingDays(s, '2027-01-08'), ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07']);
  equal(L.dayStatus(s, '2027-01-05', '2027-01-08'), 'unconfirmed');
});
test('today cannot be logged until earlier days are settled', () => {
  throws(() => L.setTask(begin(), '2027-01-05', 'diet', true, '2027-01-05'), /unlogged/);
});
test('unlogged days are settled oldest first, once each', () => {
  let s = L.advance(begin(), '2027-01-07');
  throws(() => L.confirmDone(s, '2027-01-05', '2027-01-07'), /settled/);
  throws(() => L.markMissed(s, '2027-01-05', '2027-01-07'), /settled/);
  s = L.confirmDone(s, '2027-01-04', '2027-01-07');
  throws(() => L.confirmDone(s, '2027-01-04', '2027-01-07'), /settled/);
  equal(L.pendingDays(s, '2027-01-07'), ['2027-01-05', '2027-01-06']);
});
test('"I did it" completes the day, marks items late and keeps what was logged', () => {
  let s = L.addWater(L.setTask(begin(), START, 'diet', true, START), START, 32, START);
  s = L.confirmDone(s, START, '2027-01-05');
  equal(L.dayStatus(s, START, '2027-01-05'), 'complete');
  equal(s.days[START].late, ['workout1', 'workout2', 'water', 'reading', 'photo', 'outdoor']);
  equal(L.waterTotal(s.days[START]), 32);
  equal(L.pendingDays(s, '2027-01-05'), []);
});

// ---------- Resets ----------
test('"I missed it" makes the next day Day 1, then asks about later days', () => {
  let s = L.markMissed(begin(), '2027-01-04', '2027-01-07');
  equal(statuses(s), [[START, START, 'failed'], ['2027-01-05', null, 'active']]);
  equal(L.pendingDays(s, '2027-01-07'), ['2027-01-05', '2027-01-06']);
  s = L.confirmDone(s, '2027-01-05', '2027-01-07');
  s = L.markMissed(s, '2027-01-06', '2027-01-07');
  equal(statuses(s), [[START, START, 'failed'], ['2027-01-05', '2027-01-06', 'failed'], ['2027-01-07', null, 'active']]);
  equal(L.dayNumber(L.currentAttempt(s), '2027-01-07'), 1);
  equal(L.pendingDays(s, '2027-01-07'), []);
});
test('a reset deletes nothing', () => {
  const before = doDays(begin(), START, 10);
  const s = L.markMissed(before, '2027-01-14', '2027-01-15');
  for (const [d, day] of Object.entries(before.days)) equal(s.days[d], day, d);
  equal(L.dayStatus(s, '2027-01-14', '2027-01-15'), 'failed');
  equal(L.dayStatus(s, '2027-01-08', '2027-01-15'), 'complete');
});

// ---------- Day 75 ----------
test('finishing Day 75 completes the challenge', () => {
  let s = doDays(begin(), START, 74);
  const day75 = L.addDays(START, 74);
  equal(L.currentAttempt(s).status, 'active');
  s = doAll(s, day75);
  equal(statuses(s), [[START, day75, 'completed']]);
  equal(L.pendingDays(s, L.addDays(day75, 30)), []);
});
test('Day 75 can be unchecked and rechecked the same day', () => {
  const day75 = L.addDays(START, 74);
  let s = doDays(begin(), START, 75);
  s = L.setTask(s, day75, 'photo', false, day75);
  equal(statuses(s), [[START, null, 'active']]);
  s = L.setTask(s, day75, 'photo', true, day75);
  equal(L.currentAttempt(s).status, 'completed');
});
test('Day 75 can be confirmed late, and no Day 76 is ever created', () => {
  const day75 = L.addDays(START, 74);
  const later = L.addDays(day75, 5);
  let s = L.advance(doDays(begin(), START, 74), later);
  equal(L.pendingDays(s, later), [day75]);
  s = L.confirmDone(s, day75, later);
  equal(L.currentAttempt(s).status, 'completed');
  equal(Object.keys(s.days).length, 75);
});
test('missing Day 75 starts over', () => {
  const day75 = L.addDays(START, 74);
  const s = L.markMissed(doDays(begin(), START, 74), day75, L.addDays(day75, 1));
  equal(statuses(s), [[START, day75, 'failed'], [L.addDays(day75, 1), null, 'active']]);
});
test('a new challenge after finishing cannot overlap Day 75', () => {
  const day75 = L.addDays(START, 74);
  const s = doDays(begin(), START, 75);
  throws(() => L.startChallenge(s, day75, day75), /past/);
  const next = L.startChallenge(s, L.addDays(day75, 1), day75);
  equal(next.attempts.length, 2);
  equal(next.attempts[0].status, 'completed');
  throws(() => L.setTask(next, day75, 'photo', false, day75), /no checklist/);
});

// ---------- Settings ----------
test('start date: today or later, locked after Day 1 ends', () => {
  throws(() => L.startChallenge(L.emptyState(), '2027-01-03', START), /past/);
  throws(() => L.startChallenge(L.emptyState(), '2027-02-30', START), /valid/);
  let s = begin();
  throws(() => L.startChallenge(s, '2027-01-10', START), /already/);
  s = L.changeStart(L.setTask(s, START, 'diet', true, START), '2027-01-06', START);
  equal(s.days[START].diet, true, 'moving the start keeps what was logged');
  equal(L.pendingDays(s, '2027-01-06'), []);
  equal(L.canChangeStart(s, '2027-01-07'), false);
  throws(() => L.changeStart(s, '2027-01-09', '2027-01-07'), /locked/);
});
test('a new water goal applies from today and never rewrites past days', () => {
  let s = doAll(begin(), START);
  s = L.setWaterGoal(s, 200, '2027-01-06');
  equal([s.days[START].waterGoal, s.days['2027-01-05'].waterGoal, s.days['2027-01-06'].waterGoal], [128, 128, 200]);
  equal(L.isComplete(s.days[START]), true);
  for (const bad of [0, 1.5, NaN]) throws(() => L.setWaterGoal(s, bad, '2027-01-06'), /whole number/);
});
test('the backup reminder appears after 7 days', () => {
  const s = begin();
  const at = (days) => new Date(NOW.getTime() + days * 86400000);
  equal([L.backupDue(s, at(6.9)), L.backupDue(s, at(7))], [false, true]);
  s.settings.lastBackupAt = at(7).toISOString();
  equal([L.backupDue(s, at(13)), L.backupDue(s, at(14))], [false, true]);
});

// ---------- Backups ----------
test('export then import gives back the same data', () => {
  let s = doDays(begin(), START, 5);
  s = L.confirmDone(s, '2027-01-09', '2027-01-11');
  s = L.markMissed(s, '2027-01-10', '2027-01-11');
  s = L.addWater(L.setCutoff(L.setWaterGoal(s, 100, '2027-01-11'), 60), '2027-01-11', 20, '2027-01-11');
  const { state } = parseBackup(createBackup(s, NOW));
  equal(state, { ...s, settings: { ...s.settings, lastBackupAt: NOW.toISOString() } });
  const again = parseBackup(createBackup(state, NOW)).state;
  equal(again, state);
});
test('a finished challenge survives a round trip', () => {
  const s = doDays(begin(), START, 75);
  equal(parseBackup(createBackup(s, NOW)).state.attempts, s.attempts);
});
test('bad backup files are refused', () => {
  const good = JSON.parse(createBackup(L.markMissed(begin(), START, '2027-01-05'), NOW));
  const broken = (edit) => { const c = JSON.parse(JSON.stringify(good)); edit(c); return () => parseBackup(JSON.stringify(c)); };
  throws(() => parseBackup('not json'), /isn’t a 75 Hard/);
  throws(() => parseBackup('null'), /isn’t a 75 Hard/);
  throws(broken((c) => { c.app = 'other'; }), /isn’t a 75 Hard/);
  throws(broken((c) => { c.schemaVersion = 99; }), /newer version/);
  throws(broken((c) => { delete c.data.days; }), /damaged/);
  throws(broken((c) => { c.data.settings.waterGoal = '128'; }), /damaged/);
  throws(broken((c) => { c.data.days[0].date = '2027-13-01'; }), /damaged/);
  throws(broken((c) => { c.data.days[0].waterLog = ['8']; }), /damaged/);
  throws(broken((c) => { c.data.days.push(c.data.days[0]); }), /damaged/);
  throws(broken((c) => { c.data.attempts[1].startDate = START; }), /damaged/);
  throws(broken((c) => { c.data.attempts[0].endDate = null; }), /damaged/);
});
test('workouts: choosing where checks it off, and one must be outdoors', () => {
  const D = '2027-01-04';
  let s = L.startChallenge(L.emptyState(), D, D);
  const place = (n) => L.workoutPlace(s.days[D], n);
  s = L.setWorkout(s, D, 1, 'indoor', D);
  equal([place(1), place(2)], ['indoor', null]);
  s = L.setWorkout(s, D, 2, 'indoor', D);
  equal(L.missingItems(s.days[D]).includes('outdoor'), true);
  s = L.setWorkout(s, D, 2, 'outdoor', D);
  equal([place(2), L.missingItems(s.days[D]).includes('outdoor')], ['outdoor', false]);
  s = L.setWorkout(s, D, 1, 'outdoor', D);
  equal([place(1), place(2)], ['outdoor', 'outdoor'], 'both can be outdoors');
  s = L.setWorkout(s, D, 1, null, D);
  equal([place(1), s.days[D].outdoor1], [null, false]);
  throws(() => L.setWorkout(s, D, 3, 'indoor', D), /Unknown/);
  throws(() => L.setWorkout(s, D, 1, 'gym', D), /Unknown/);
});
