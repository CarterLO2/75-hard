// Draws each screen from the current state. Changes go through the `actions` object.

import * as L from './logic.js';
import * as F from './food.js';
import { foodLine, foodSummary } from './food-screens.js';
import { h, button, header, longDate, shortDate, monthName, timeLabel } from './dom.js';
import { APP_VERSION } from './version.js';
import { THEMES } from './themes.js';

const LABELS = {
  workout1: 'Workout 1',
  workout2: 'Workout 2',
  diet: 'Followed diet',
  water: 'Water',
  reading: 'Read 10 pages',
  photo: 'Progress photo taken',
  outdoor: 'One workout outdoors',
};
const NOTES = {
  workout1: '45 minutes',
  workout2: '45 minutes',
  diet: 'No cheat meals, no alcohol',
  reading: 'Nonfiction',
};
const STATUS = {
  complete: { mark: '✓', text: 'Complete' },
  failed: { mark: '✕', text: 'Failed' },
  unconfirmed: { mark: '?', text: 'Unconfirmed' },
  today: { mark: '', text: 'In progress' },
  future: { mark: '', text: 'Not yet' },
  none: { mark: '', text: 'Not part of an attempt' },
};
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// ---------- Before the app ----------

export const installScreen = () => [
  header('75 Hard', h('p', {}, 'Add this app to your Home Screen to start.')),
  h('main', {},
    h('ol', { class: 'steps' },
      h('li', {}, 'Open this page in Safari on your iPhone.'),
      h('li', {}, 'Tap the Share button (a square with an arrow pointing up). If you don’t see it, tap ••• first.'),
      h('li', {}, 'Scroll down and tap “Add to Home Screen”. If you see “Open as Web App”, leave it on.'),
      h('li', {}, 'Tap Add, then open 75 Hard from your Home Screen.')),
    h('p', { class: 'hint' }, 'Your checklist is stored inside the installed app, so nothing can be entered here. It stays on your phone and is never uploaded.')),
];

export const errorScreen = (message) => [
  header('Something went wrong'),
  h('main', {}, h('p', {}, 'Your saved data couldn’t be opened. It has not been changed. Close the app completely, then open it again.'),
    h('p', { class: 'hint' }, message), button('Try again', () => location.reload(), 'primary')),
];

const dateField = (value, min) => h('label', { class: 'field' }, 'Start date',
  h('input', { type: 'date', id: 'start-date', value, min, required: true }));
export { dateField };

export function welcomeScreen({ today, actions }) {
  const field = dateField(today, today);
  return [
    header('75 Hard', h('p', {}, 'Six tasks a day for 75 days.')),
    h('main', {},
      h('section', {}, h('h2', {}, 'When is Day 1?'), field,
        button('Start', () => actions.start(field.querySelector('input').value), 'primary')),
      h('section', {}, h('h2', {}, 'Have a backup?'), button('Restore from a file', actions.importData))),
  ];
}

// ---------- Today ----------

export function todayScreen({ state, today, now, actions }) {
  const attempt = L.currentAttempt(state);
  const pending = L.pendingDays(state, today);
  if (pending.length) return resolveScreen(state, pending, actions);
  if (attempt.status === 'completed') return completedScreen(state, attempt, today, actions);
  if (today < attempt.startDate) {
    const wait = L.daysBetween(today, attempt.startDate);
    return [
      header(wait === 1 ? 'Starts tomorrow' : `Starts in ${wait} days`, h('p', {}, `Day 1 is ${longDate(attempt.startDate)}.`)),
      h('main', {}, backupBanner(state, now, actions), button('Change start date', actions.changeStart)),
    ];
  }

  const day = state.days[today];
  const number = L.dayNumber(attempt, today);
  const left = L.tasksLeft(day);
  const outdoorOnly = left === 1 && L.missingItems(day)[0] === 'outdoor';
  const summary = left === 0 ? 'All done for today' : outdoorOnly ? 'One workout must be outdoors' : `${plural(left, 'task')} left`;
  const lateNight = L.challengeDate(now, 0) > today;

  return [
    header([`Day ${number} `, h('span', {}, `of ${L.CHALLENGE_DAYS}`)],
      h('p', {}, longDate(today) + (lateNight ? `, until ${timeLabel(state.settings.cutoffMinutes)}` : '')),
      progress(number, left === 0),
      h('p', { class: 'left', role: 'status' }, summary)),
    h('main', {}, backupBanner(state, now, actions), foodLine(state, today, actions),
      h('div', { class: 'tasks' }, L.TASKS.map((task) => taskLine(day, task, actions)))),
  ];
}

const progress = (number, done) => h('div', { class: 'progress', 'aria-hidden': 'true' },
  Array.from({ length: L.CHALLENGE_DAYS }, (_, i) => h('i', { class: i + 1 < number || (i + 1 === number && done) ? 'done' : i + 1 === number ? 'now' : '' })));

const taskLine = (day, task, actions) => (task === 'water' ? waterRow(day, actions)
  : task === 'workout1' ? workoutRow(day, 1, actions) : task === 'workout2' ? workoutRow(day, 2, actions) : taskRow(day, task, actions));

// Tapping where it was done also checks it off. Tapping the same one again undoes it.
function workoutRow(day, n, actions) {
  const place = L.workoutPlace(day, n);
  const choice = (id, label) => h('button', { type: 'button', id: `task-workout${n}-${id}`, 'aria-pressed': String(place === id), 'aria-label': `Workout ${n} done ${id}s`,
    onclick: () => actions.setWorkout(day.date, n, place === id ? null : id) }, label);
  return h('div', { class: `task workout ${place ? 'done' : ''}` },
    h('span', { class: 'box', 'aria-hidden': 'true' }, place ? '✓' : ''),
    h('span', { class: 'label' }, LABELS[`workout${n}`], h('small', {}, NOTES[`workout${n}`])),
    h('div', { class: 'where' }, choice('indoor', 'Indoor'), choice('outdoor', 'Outdoor')),
    n === 2 && L.missingItems(day).includes('outdoor') && day.workout1 && day.workout2 && h('p', { class: 'error rule' }, 'One workout must be outdoors.'));
}

function taskRow(day, task, actions) {
  const done = day[task];
  return h('div', { class: `task ${done ? 'done' : ''}` },
    h('button', { type: 'button', class: 'check', id: `task-${task}`, role: 'checkbox', 'aria-checked': String(done), onclick: () => actions.setTask(day.date, task, !done) },
      h('span', { class: 'box', 'aria-hidden': 'true' }, done ? '✓' : ''),
      h('span', { class: 'label' }, LABELS[task], NOTES[task] && h('small', {}, NOTES[task]))));
}

function waterRow(day, actions) {
  const total = L.waterTotal(day);
  const done = L.isTaskDone(day, 'water');
  return h('div', { class: `task water ${done ? 'done' : ''}` },
    h('div', { class: 'check' },
      h('span', { class: 'box', 'aria-hidden': 'true' }, done ? '✓' : ''),
      h('span', { class: 'label' }, LABELS.water, h('small', {}, `${total} of ${day.waterGoal} oz`))),
    h('progress', { max: day.waterGoal, value: Math.min(total, day.waterGoal), 'aria-label': 'Water progress' }),
    h('div', { class: 'chips' },
      [8, 16, 32].map((oz) => h('button', { type: 'button', class: 'chip', id: `water-${oz}`, 'aria-label': `Add ${oz} ounces`, onclick: () => actions.addWater(day.date, oz) }, `+${oz}`)),
      h('button', { type: 'button', class: 'chip', id: 'water-other', 'aria-label': 'Add another amount', onclick: () => actions.addOtherWater(day.date) }, 'Other'),
      h('button', { type: 'button', class: 'chip', id: 'water-undo', 'aria-label': 'Undo last water', disabled: day.waterLog.length === 0, onclick: () => actions.undoWater(day.date) }, 'Undo')));
}

const backupBanner = (state, now, actions) => L.backupDue(state, now) && h('section', { class: 'banner' },
  h('p', {}, state.settings.lastBackupAt ? 'Your last backup was over a week ago.' : 'You haven’t backed up yet.'),
  button('Back up now', actions.exportData));

function resolveScreen(state, pending, actions) {
  const date = pending[0];
  const number = L.dayNumber(L.currentAttempt(state), date);
  return [
    header(`Day ${number} wasn’t finished`, h('p', {}, longDate(date) + (pending.length > 1 ? `. ${pending.length} days to settle, oldest first.` : ''))),
    h('main', {},
      h('section', {}, h('h2', {}, 'Not checked off'),
        h('ul', { class: 'missing' }, L.missingItems(state.days[date]).map((t) => h('li', {}, t === 'water'
          ? `Water (${L.waterTotal(state.days[date])} of ${state.days[date].waterGoal} oz)` : LABELS[t])))),
      h('div', { class: 'stack' },
        button('I did it, forgot to log', () => actions.confirmDone(date), 'primary'),
        button('I missed it', () => actions.markMissed(date), 'danger'))),
  ];
}

function completedScreen(state, attempt, today, actions) {
  return [
    header('You finished 75 Hard', h('p', {}, `${shortDate(attempt.startDate)} to ${shortDate(attempt.endDate)}. All 75 days complete.`), progress(76, true)),
    h('main', {},
      h('section', {}, h('h2', {}, 'What’s next'), h('p', {}, 'Your 75 days stay in History. Save a backup to keep a copy.'),
        h('div', { class: 'stack' },
          button('Back up now', actions.exportData, 'primary'),
          button('Start a new challenge', actions.startAgain),
          today === attempt.endDate && button('Edit today’s checklist', actions.editLastDay)))),
  ];
}

// Day 75 after finishing: the same list, so a mistaken check can be undone.
export function lastDayScreen({ state, today, actions }) {
  const day = state.days[today];
  return [
    header(['Day 75 ', h('span', {}, 'of 75')], h('p', {}, 'All done for today')),
    h('main', {}, h('div', { class: 'tasks' }, L.TASKS.map((t) => taskLine(day, t, actions))),
      button('Done', actions.closeLastDay, 'primary')),
  ];
}

// ---------- History ----------

export function historyScreen({ state, today, month, actions }) {
  const first = `${month}-01`;
  const next = L.addDays(first, 32).slice(0, 7);
  const previous = L.addDays(first, -1).slice(0, 7);
  const length = L.daysBetween(first, `${next}-01`);
  const offset = new Date(`${first}T12:00`).getDay();
  const earliest = [today, ...state.attempts.map((a) => a.startDate)].sort()[0].slice(0, 7);
  const latest = [today, L.lastDayOf(L.currentAttempt(state))].sort()[1].slice(0, 7);

  return [
    header('History'),
    h('main', {},
      h('section', {},
        h('div', { class: 'month' },
          h('button', { type: 'button', class: 'chip', id: 'month-previous', 'aria-label': 'Previous month', disabled: month <= earliest, onclick: () => actions.showMonth(previous) }, '‹'),
          h('h2', { 'aria-live': 'polite' }, monthName(first)),
          h('button', { type: 'button', class: 'chip', id: 'month-next', 'aria-label': 'Next month', disabled: month >= latest, onclick: () => actions.showMonth(next) }, '›')),
        h('div', { class: 'calendar' },
          ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => h('b', { 'aria-hidden': 'true' }, d)),
          Array.from({ length: offset }, () => h('span')),
          Array.from({ length }, (_, i) => {
            const date = L.addDays(first, i);
            const status = L.dayStatus(state, date, today);
            return h('button', { type: 'button', class: `day ${status} ${date === today ? 'current' : ''}`, id: `day-${date}`, disabled: status === 'future' || (status === 'none' && !F.entriesFor(state, date).length),
              'aria-label': `${longDate(date)}, ${STATUS[status].text}`, onclick: () => actions.showDay(date) },
            String(i + 1), h('small', { 'aria-hidden': 'true' }, STATUS[status].mark));
          })),
        h('p', { class: 'hint key' }, ['complete', 'failed', 'unconfirmed'].map((s) => h('span', {}, `${STATUS[s].mark} ${STATUS[s].text}`)))),
      h('section', {}, h('h2', {}, 'Attempts'),
        h('ul', { class: 'attempts' }, [...state.attempts].reverse().map((a) => h('li', {},
          h('strong', {}, `Attempt ${a.id}`),
          h('span', {}, a.status === 'completed' ? 'Finished all 75 days'
            : a.status === 'failed' ? `Ended on Day ${L.dayNumber(a, a.endDate)}`
              : today < a.startDate ? 'Not started yet' : `On Day ${Math.min(L.dayNumber(a, today), 75)}`),
          h('small', {}, a.endDate ? `${shortDate(a.startDate)} to ${shortDate(a.endDate)}` : `${today < a.startDate ? 'Starts' : 'Started'} ${shortDate(a.startDate)}`)))))),
  ];
}

export function dayDetails(state, date, today) {
  const day = state.days[date];
  const attempt = L.attemptFor(state, date);
  const status = L.dayStatus(state, date, today);
  const food = [h('h3', {}, 'Food'), foodSummary(state, date)];
  if (!attempt) return { title: longDate(date), body: food };
  const items = [...L.TASKS, 'outdoor'];
  return {
    title: `Day ${L.dayNumber(attempt, date)}`,
    body: [
      h('p', {}, `${longDate(date)}. Attempt ${attempt.id}. ${STATUS[status].text}.`),
      status === 'unconfirmed' && h('p', { class: 'hint' }, 'Settle this day on the Today screen.'),
      h('ul', { class: 'details' }, items.map((t) => {
        const done = L.isTaskDone(day, t);
        const place = t.startsWith('workout') && L.workoutPlace(day, t.at(-1));
        const note = [t === 'water' && `${L.waterTotal(day)} of ${day.waterGoal} oz`, place && `${place}s`, day.late.includes(t) && 'logged late'].filter(Boolean).join(', ');
        return h('li', { class: done ? 'done' : '' }, h('span', { 'aria-label': done ? 'Done' : 'Not done', role: 'img' }, done ? '✓' : '–'), h('span', {}, LABELS[t], note && h('small', {}, note)));
      })),
      food,
    ],
  };
}

// ---------- Settings ----------

const targetText = (targets) =>
  F.NUTRIENTS.map((n) => targets[n] !== null && `${targets[n].toLocaleString()} ${n === 'calories' ? 'cal' : `g ${n}`}`).filter(Boolean).join(', ') || 'Not set';

export function settingsScreen({ state, today, now, offlineReady, persisted, hasUsdaKey, aiName, actions }) {
  const { waterGoal, cutoffMinutes, lastBackupAt } = state.settings;
  const attempt = L.currentAttempt(state);
  const canChange = L.canChangeStart(state, today);
  const cutoffs = [...new Set([...Array.from({ length: 13 }, (_, i) => i * 30), cutoffMinutes])].sort((a, b) => a - b);
  const row = (label, value, control) => h('div', { class: 'row' }, h('div', {}, label, h('small', {}, value)), control);
  return [
    header('Settings'),
    h('main', {},
      h('section', {}, h('h2', {}, 'Challenge'),
        row('Start date', shortDate(attempt.startDate) + (canChange ? '' : '. Locked once Day 1 ends.'), canChange && button('Change', actions.changeStart, '', { id: 'change-start', 'aria-label': 'Change start date' })),
        row('Water goal', `${waterGoal} oz${waterGoal === 128 ? ' (1 gallon)' : ''}`, button('Change', actions.changeWaterGoal, '', { id: 'change-water', 'aria-label': 'Change water goal' })),
        h('label', { class: 'row' }, h('span', {}, 'Day ends at', h('small', {}, 'Check-offs before this time count for the day before.')),
          (() => {
            const select = h('select', { id: 'cutoff', onchange: () => actions.setCutoff(Number(select.value)) }, cutoffs.map((m) => h('option', { value: m }, timeLabel(m))));
            select.value = String(cutoffMinutes);
            return select;
          })())),
      h('section', {}, h('h2', {}, 'Food'),
        row('Daily targets', targetText(F.targetsFor(state, today)), button('Change', actions.changeTargets, '', { id: 'change-targets', 'aria-label': 'Change daily targets' })),
        row('USDA key', hasUsdaKey ? 'Using your own key' : 'Optional. Using the shared key, which allows only a few brand searches an hour.', button(hasUsdaKey ? 'Change' : 'Add', actions.changeUsdaKey, '', { id: 'change-usda-key', 'aria-label': `${hasUsdaKey ? 'Change' : 'Add'} USDA key` }))),
      h('section', {}, h('h2', {}, 'AI estimates'),
        row(aiName ? `Using ${aiName}` : 'Off', aiName ? 'Estimates foods that can’t be found' : 'Add a key to estimate foods that can’t be found. Without one, you can copy and paste with any AI app.', button(aiName ? 'Change' : 'Set up', actions.changeAi, '', { id: 'change-ai', 'aria-label': `${aiName ? 'Change' : 'Set up'} AI estimates` }))),
      h('section', {}, h('h2', {}, 'Colors'),
        h('div', { class: 'themes' }, Object.entries(THEMES).map(([id, name]) => h('button', { type: 'button', id: `theme-${id}`, 'aria-pressed': String(state.settings.theme === id), onclick: () => actions.setTheme(id) },
          h('i', { 'data-theme': id, 'aria-hidden': 'true' }), name)))),
      h('section', {}, h('h2', {}, 'Backup'),
        h('p', { class: L.backupDue(state, now) ? 'error' : '' }, lastBackupAt ? `Last backup: ${new Date(lastBackupAt).toLocaleDateString(undefined, { dateStyle: 'long' })}` : 'No backup yet'),
        h('div', { class: 'stack' }, button('Export data', actions.exportData, 'primary', { id: 'export' }), button('Import data', actions.importData, '', { id: 'import' })),
        h('p', { class: 'hint' }, 'Deleting the app from your Home Screen deletes its data. Export first.')),
      h('section', {}, h('h2', {}, 'About'),
        row('Works offline', offlineReady ? 'Ready' : 'Not ready yet. Open the app while online.'),
        row('Protected storage', persisted ? 'On' : 'Not granted by this phone. Back up weekly.'),
        row('Food search', 'Basic foods: USDA FoodData Central, stored on this phone. Brands: USDA FoodData Central and Open Food Facts (openfoodfacts.org, Open Database License). Only the words or barcodes you look up are sent there. AI estimates send the food you typed to the AI you chose.'),
        row('Version', APP_VERSION))),
  ];
}

export const nav = (tab, actions) => h('nav', { 'aria-label': 'Main' },
  [['today', 'Today'], ['food', 'Food'], ['history', 'History'], ['settings', 'Settings']].map(([id, label]) =>
    h('button', { type: 'button', id: `tab-${id}`, 'aria-current': tab === id ? 'page' : null, onclick: () => actions.showTab(id) }, label)));
