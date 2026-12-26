// Starts the app and connects the screens, the rules and the storage.

import * as L from './logic.js';
import { openDb, loadKeys, loadState, saveKey, saveState } from './db.js';
import { createBackup, parseBackup } from './backup.js';
import { h, ask, toast, longDate, shortDate, timeLabel } from './dom.js';
import * as screens from './screens.js';
import * as F from './food.js';
import { loadBasics } from './food-search.js';
import { dropLast, readMeal, useFound, useMine } from './meal.js';
import { isUsdaKey, lookUpBarcode, searchBrands, testUsdaKey } from './brands.js';
import { DEFAULT_PROVIDER, PROVIDERS, aiProblem, estimate, isAiKey, isProvider, testKey } from './ai.js';
import { askAi, foodScreen, foodForm, mealCheck, myFoodsList, targetsForm } from './food-screens.js';

const root = document.getElementById('app');

// Local development only: ?dev skips the install screen, &now=2027-01-05T01:00 sets the clock.
const params = new URLSearchParams(location.search);
const dev = location.hostname === 'localhost' && params.has('dev');
const clockShift = dev && params.has('now') ? new Date(params.get('now')) - Date.now() : 0;
const now = () => new Date(Date.now() + clockShift);

let db;
let state;
let keys = {}; // API keys, and `provider`, the AI to use. Never put these in `state`, which is what backups hold.
let tab = 'today';
let month = null; // the month History shows, or null for the current one
let editingLastDay = false;
let shownDay = null;
let foodDate = null; // the day the Food tab shows, or null for today
let mealText = ''; // typed on the Food tab but not added yet
const openMeals = new Set();
let offlineReady = false;
let persisted = false;

const todayKey = () => L.challengeDate(now(), state.settings.cutoffMinutes);

// ---------- Drawing ----------

function show(nodes) {
  const focused = document.activeElement?.id;
  const scroll = window.scrollY;
  root.replaceChildren(...nodes);
  window.scrollTo(0, scroll);
  if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
}

function render() {
  const today = todayKey();
  if (today !== shownDay) { editingLastDay = false; month = null; foodDate = null; }
  shownDay = today;
  const view = { state, today, now: now(), month: month ?? today.slice(0, 7), offlineReady, persisted, actions, date: foodDate ?? today, mealText, openMeals, hasUsdaKey: Boolean(keys.usda), aiName: ai() && PROVIDERS[provider()].name };
  document.documentElement.dataset.theme = state.settings.theme;
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--field').trim();
  const attempt = L.currentAttempt(state);
  if (!attempt) return show(screens.welcomeScreen(view));
  if (attempt.status !== 'completed') editingLastDay = false;
  const screen = tab === 'food' ? foodScreen : tab === 'history' ? screens.historyScreen
    : tab === 'settings' ? screens.settingsScreen
      : editingLastDay ? screens.lastDayScreen : screens.todayScreen;
  show([...screen(view), screens.nav(tab, actions)]);
}

function goTop() {
  window.scrollTo(0, 0);
  root.querySelector('h1')?.focus({ preventScroll: true });
}

// ---------- Saving ----------

// Changes run one at a time, and the screen updates only after the data is saved.
let queue = Promise.resolve();
function change(update) {
  const result = queue.then(async () => {
    let next;
    try { next = update(state, todayKey()); } catch (err) {
      await refresh();
      toast(err.message);
      return false;
    }
    try {
      if (next !== state) await saveState(db, next, state);
    } catch {
      toast('That couldn’t be saved. Close the app completely, then try again.');
      return false;
    }
    state = next;
    render();
    return true;
  });
  queue = result.catch(() => {});
  return result;
}

async function refresh() {
  const next = L.advance(state, todayKey());
  if (next !== state) {
    try { await saveState(db, next, state); } catch { return; }
    state = next;
  }
  render();
}

// Notice when the day has ended while the app was open or in the background.
function checkDay() {
  if (state && L.currentAttempt(state) && todayKey() !== shownDay) change((s, today) => L.advance(s, today));
}

// ---------- Actions ----------

const cancel = { label: 'Cancel' };

async function pickStart(title, label, value) {
  const min = L.earliestStart(state, todayKey());
  const field = screens.dateField(value < min ? min : value, min);
  return ask({ title, body: field, actions: [{ label, kind: 'primary', value: () => {
    const date = field.querySelector('input').value;
    if (!L.isDateKey(date)) throw new Error('Choose a date.');
    if (date < min) throw new Error(`Choose ${shortDate(min)} or later.`);
    return date;
  } }, cancel] });
}

async function askOunces(title, label, value = '') {
  const input = h('input', { type: 'text', inputmode: 'numeric', id: 'ounces', value: String(value), autocomplete: 'off' });
  return ask({ title, body: h('label', { class: 'field' }, 'Ounces (1 gallon is 128)', input), actions: [{ label, kind: 'primary', value: () => {
    const oz = /^\d+$/.test(input.value.trim()) ? Number(input.value) : NaN;
    if (!L.isValidWaterGoal(oz)) throw new Error(`Enter a whole number from 1 to ${L.MAX_WATER_OZ}.`);
    return oz;
  } }, cancel] });
}

const chooseAi = (aiApp) => change((s) => ({ ...s, settings: { ...s.settings, aiApp } }));

const provider = () => (isProvider(keys.provider) ? keys.provider : DEFAULT_PROVIDER);
// The AI to use, or null with no key for it.
const ai = () => keys[provider()] ? { provider: provider(), estimate: (foods) => estimate({ provider: provider(), key: keys[provider()] }, foods) } : null;

const brands = { search: (text) => searchBrands(text, keys.usda), lookUp: (code) => lookUpBarcode(code, keys.usda) };

const actions = {
  showTab(id) { tab = id; month = null; foodDate = null; editingLastDay = false; render(); goTop(); },
  showMonth(value) { month = value; render(); },
  async showDay(date) {
    const choice = await ask({ ...screens.dayDetails(state, date, todayKey()), actions: [{ label: 'Close', kind: 'primary' }, { label: 'Edit food', value: 'food' }] });
    if (choice === 'food') { tab = 'food'; actions.showFoodDay(date); goTop(); }
  },

  showFoodDay(date) { foodDate = date === todayKey() ? null : date; render(); },
  keepMealText(text) { mealText = text; },
  keepMealOpen(id, open) { if (open) openMeals.add(id); else openMeals.delete(id); },

  // Reads the typed meal with the foods on this phone, then shows it to be checked.
  async findFoods(date) {
    if (!mealText.trim()) return document.getElementById('meal-text').focus();
    document.activeElement?.blur(); // puts the keyboard away
    const text = mealText;
    let found;
    try { found = readMeal(text, await loadBasics(), F.recentFoods(state).sort((a, b) => b.starred - a.starred)); } catch {
      return toast('The food list couldn’t be opened. Try again, or tap Manual.');
    }
    if (!found.length) return toast('Type a food, such as “2 eggs and toast”.');
    const edit = async (item, start = item.food ? undefined : 'search') => {
      const form = foodForm({ state, chooseAi, brands, ai: ai(), canStar: false, lookedUp: true, start,
        item: start || !item.food ? { name: item.name } : item.food, pick: !start && item.found ? item : undefined });
      const result = await ask({ title: item.food ? 'Change food' : 'Find food', body: form.body, onOpen: form.begin, actions: [
        { label: 'Done', kind: 'primary', value: () => {
          const input = form.read();
          return { ...input, ...F.checkFood(input) };
        } }, cancel, { label: 'Estimate with AI', value: 'estimate' }, { label: 'Remove from meal', kind: 'danger', value: 'remove' }] });
      return result && typeof result === 'object' ? { food: { ...result, alias: item.name }, found: null } : result;
    };
    const check = mealCheck(found, { edit, searchBrands: brands.search, ai: ai(), pasteAi: (text) => askAi(state.settings.aiApp, chooseAi, text) });
    const foods = await ask({ title: 'Check your meal', body: check.body, onOpen: check.begin, actions: [{ label: 'Add', kind: 'primary', value: check.read }, { label: 'Back' }] });
    if (!foods) return;
    if (await change((s, today) => F.addMeal(s, date, foods, { today, now: now() }))) {
      if (mealText === text) { mealText = ''; render(); }
      toast(foods.length === 1 ? `Added ${foods[0].name}.` : `Added ${foods.length} foods.`);
    }
  },
  async showMyFoods(date) {
    let finish;
    const picked = await ask({ title: 'My foods', body: myFoodsList(state, (what, id) => finish({ what, id }), (id, starred) => change((s) => F.setStar(s, id, starred))), onOpen: (f) => { finish = f; }, actions: [{ label: 'Close' }] });
    if (picked?.what === 'change') return actions.addFood(date, { foodId: picked.id });
    if (!picked) return;
    const { name } = state.foods.find((f) => f.id === picked.id);
    if (await change((s, today) => F.addSavedFood(s, date, picked.id, { today, now: now() }))) toast(`Added ${name}.`);
  },
  // Adds one food. foodId opens a remembered one. item and pick start from a suggestion.
  async addFood(date, { foodId = null, start, item = null, pick } = {}) {
    const mine = state.foods.find((f) => f.id === foodId);
    const form = foodForm({ state, item: item ?? mine, chooseAi, start, brands, ai: ai(), pick, lookedUp: Boolean(pick) });
    const result = await ask({ title: date === todayKey() ? 'Add food' : `Add food to ${longDate(date)}`, body: form.body, onOpen: form.begin, actions: [
      { label: 'Add', kind: 'primary', value: () => {
        const input = form.read();
        F.addEntry(state, date, input, { today: todayKey(), now: now() }); // check it while the form is still open
        return input;
      } }, cancel, ...(mine ? [{ label: 'Forget this food', kind: 'danger', value: 'forget' }] : [])] });
    if (result === 'forget') {
      if (await change((s) => F.deleteFood(s, foodId))) toast(`Forgot ${mine.name}. Days you ate it are unchanged.`, { label: 'Undo', run: () => change((s) => ({ ...s, foods: [...s.foods, mine] })) });
      return false;
    }
    return result ? change((s, today) => F.addEntry(s, date, result, { today, now: now() })) : false;
  },
  // Adds what was tapped under the box, and takes just that food out of the text.
  async addSuggestion(date, { mine, found }, part) {
    document.activeElement?.blur();
    const text = mealText;
    const used = mine ? useMine(part, mine) : useFound(part, found);
    const { alias, ...food } = used.food; // half a word shouldn't be remembered as a name for it
    const added = await actions.addFood(date, mine ? { foodId: mine.id, item: { ...food, starred: mine.starred } } : { item: food, pick: used });
    if (!added) return;
    if (mealText === text) { mealText = dropLast(text); render(); }
    toast(`Added ${food.name}.`);
  },
  async deleteMeal(meal) {
    const foods = state.entries.filter((e) => e.meal === meal);
    if (await change((s) => F.deleteEntries(s, foods.map((e) => e.id)))) {
      toast('Deleted the meal.', { label: 'Undo', run: () => change((s) => F.restoreEntries(s, foods)) });
    }
  },
  async editEntry(id) {
    const entry = state.entries.find((e) => e.id === id);
    const form = foodForm({ state, item: entry, editing: true, chooseAi, brands, ai: ai() });
    const result = await ask({ title: 'Edit food', body: form.body, actions: [
      { label: 'Save', kind: 'primary', value: () => {
        const input = form.read();
        F.updateEntry(state, id, input, { now: now() });
        return input;
      } }, cancel, { label: 'Delete', kind: 'danger', value: 'delete' }] });
    if (result === 'delete') {
      if (await change((s) => F.deleteEntries(s, [id]))) {
        toast(`Deleted ${entry.name}.`, { label: 'Undo', run: () => change((s) => F.restoreEntries(s, [entry])) });
      }
    } else if (result) change((s) => F.updateEntry(s, id, result, { now: now() }));
  },
  // The key is checked with the USDA before it is stored on this phone.
  async changeUsdaKey() {
    const input = h('input', { type: 'password', id: 'usda-key', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' });
    const key = await ask({
      title: 'USDA key',
      body: [h('p', {}, 'Brand searches use a shared USDA key that allows only a few searches an hour. A free key of your own raises that to 1,000.'),
        h('a', { class: 'button', href: 'https://fdc.nal.usda.gov/api-key-signup', target: '_blank', rel: 'noopener noreferrer' }, 'Get a free key'),
        h('label', { class: 'field' }, 'Your key', input),
        h('p', { class: 'hint' }, 'It stays on this phone and is never put in a backup.')],
      onOpen: () => {},
      actions: [{ label: 'Save', kind: 'primary', value: () => {
        const value = input.value.trim();
        if (!isUsdaKey(value)) throw new Error('That doesn’t look like a key. Copy the whole key from the USDA’s email.');
        return value;
      } }, cancel, ...(keys.usda ? [{ label: 'Remove key', kind: 'danger', value: 'remove' }] : [])] });
    if (!key) return;
    if (key !== 'remove') {
      toast('Checking the key…');
      try { await testUsdaKey(key); } catch (err) {
        return toast(err.message === 'key' ? 'The USDA didn’t accept that key, so it wasn’t saved.' : 'The key couldn’t be checked right now, so it wasn’t saved. Try again when you’re online.');
      }
    }
    try {
      await saveKey(db, 'usda', key === 'remove' ? null : key);
      keys = await loadKeys(db);
    } catch (err) { return toast(err.message); }
    render();
    toast(key === 'remove' ? 'Key removed.' : 'Key saved.');
  },
  // Chooses the AI and its key. A key is tested with one small estimate before it is stored.
  async changeAi() {
    const choice = h('select', { id: 'ai-provider' }, Object.entries(PROVIDERS).map(([id, { name }]) => h('option', { value: id }, name)));
    choice.value = provider();
    const input = h('input', { type: 'password', id: 'ai-key', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' });
    const about = h('p', { class: 'hint' });
    const link = h('a', { class: 'button', target: '_blank', rel: 'noopener noreferrer' });
    const result = h('p', { class: 'hint', role: 'status' });
    const test = h('button', { type: 'button', class: 'button', id: 'ai-test', onclick: () => tryKey() }, 'Test key');
    const remove = h('button', { type: 'button', class: 'button danger', id: 'ai-remove', onclick: () => store(choice.value, null) }, 'Remove key');
    let turn = 0;
    const draw = () => {
      const { name, about: text, keyUrl } = PROVIDERS[choice.value];
      turn++;
      about.textContent = text;
      link.href = keyUrl;
      link.textContent = `Get a ${name} key`;
      input.value = '';
      input.placeholder = keys[choice.value] ? 'A key is saved' : '';
      remove.hidden = !keys[choice.value];
      test.disabled = false;
      result.textContent = '';
    };
    const store = async (name, value) => {
      try {
        await saveKey(db, name, value);
        keys = await loadKeys(db);
      } catch (err) { result.textContent = err.message; return false; }
      render();
      if (value === null) { draw(); result.textContent = 'Key removed.'; }
      return true;
    };
    // The typed key, or the saved one. Throws a message to show.
    const readKey = () => {
      const key = input.value.trim() || keys[choice.value];
      if (!key) throw new Error('Paste your key first.');
      if (!isAiKey(key)) throw new Error('That doesn’t look like a key. Copy the whole key and paste it again.');
      return key;
    };
    // Resolves to what went wrong, or null if it works.
    const check = async (id, key) => { try { await testKey({ provider: id, key }); return null; } catch (err) { return err.message; } };
    const tryKey = async () => {
      let key;
      try { key = readKey(); } catch (err) { result.textContent = err.message; return; }
      const id = choice.value;
      const mine = ++turn;
      test.disabled = true;
      result.textContent = 'Testing…';
      const problem = await check(id, key);
      if (mine !== turn) return;
      test.disabled = false;
      result.textContent = problem ? aiProblem(problem, id) : 'This key works.';
    };
    choice.addEventListener('change', draw);
    draw();
    const chosen = await ask({
      title: 'AI estimates',
      body: [h('p', {}, 'When a food can’t be found, AI can estimate it. You check every estimate before it’s added.'),
        h('label', { class: 'field' }, 'AI', choice), about, link,
        h('label', { class: 'field' }, 'Your key', input),
        h('p', { class: 'hint' }, 'It stays on this phone and is never put in a backup. Only the foods you type are sent.'),
        h('div', { class: 'stack' }, test, remove), result],
      onOpen: () => {},
      actions: [{ label: 'Save', kind: 'primary', value: () => ({ id: choice.value, key: readKey() }) }, { label: 'Close' }],
    });
    if (!chosen) return;
    const { id, key } = chosen;
    const { name } = PROVIDERS[id];
    let problem = null;
    if (key !== keys[id]) {
      toast('Checking the key…');
      problem = await check(id, key);
      if (problem === 'key') return toast(`${aiProblem('key', id)} It wasn’t saved.`);
      if (!await store(id, key)) return toast('The key couldn’t be saved. Try again.');
    }
    if (!await store('provider', id)) return toast('That choice couldn’t be saved. Try again.');
    toast(problem ? `Key saved, but it couldn’t be tested. ${aiProblem(problem, id)}` : `Using ${name} for estimates.`);
  },
  async changeTargets() {
    const form = targetsForm(F.targetsFor(state, todayKey()));
    const targets = await ask({ title: 'Daily targets', body: form.body, actions: [{ label: 'Save', kind: 'primary', value: () => {
      const values = form.read();
      F.setTargets(state, values, todayKey());
      return values;
    } }, cancel] });
    if (targets) change((s, today) => F.setTargets(s, targets, today));
  },

  start: (date) => change((s, today) => L.startChallenge({ ...s, settings: { ...s.settings, createdAt: now().toISOString() } }, date, today)),
  async startAgain() {
    const date = await pickStart('Start a new challenge', 'Start', todayKey());
    if (date) change((s, today) => L.startChallenge(s, date, today));
  },
  async changeStart() {
    const date = await pickStart('Change start date', 'Save', L.currentAttempt(state).startDate);
    if (!date) return;
    const day = state.days[todayKey()];
    const logged = date > todayKey() && L.attemptFor(state, todayKey()) && day && (day.waterLog.length || L.TASKS.some((t) => day[t]));
    if (logged && !await ask({ title: 'Move Day 1?', body: h('p', {}, 'What you logged today won’t count toward the challenge.'), actions: [{ label: 'Move it', kind: 'primary', value: true }, cancel] })) return;
    change((s, today) => L.changeStart(s, date, today));
  },

  setTheme: (theme) => change((s) => ({ ...s, settings: { ...s.settings, theme } })),
  setWorkout: (date, number, place) => change((s, today) => L.setWorkout(s, date, number, place, today)),
  setTask: (date, field, value) => change((s, today) => L.setTask(s, date, field, value, today)),
  addWater: (date, oz) => change((s, today) => L.addWater(s, date, oz, today)),
  undoWater: (date) => change((s, today) => L.undoWater(s, date, today)),
  async addOtherWater(date) {
    const oz = await askOunces('Add water', 'Add');
    if (oz) actions.addWater(date, oz);
  },
  editLastDay() { editingLastDay = true; render(); goTop(); },
  closeLastDay() { editingLastDay = false; render(); goTop(); },

  async confirmDone(date) { if (await change((s, today) => L.confirmDone(s, date, today))) goTop(); },
  async markMissed(date) {
    const number = L.dayNumber(L.currentAttempt(state), date);
    const sure = await ask({
      title: 'End this attempt?',
      body: h('p', {}, `This attempt ends on Day ${number}, and ${longDate(L.addDays(date, 1))} becomes the new Day 1. This can’t be undone. Your history is kept.`),
      actions: [{ label: 'Yes, I missed it', kind: 'danger', value: true }, { label: 'Go back' }],
    });
    if (sure && await change((s, today) => L.markMissed(s, date, today))) goTop();
  },

  async changeWaterGoal() {
    const oz = await askOunces('Daily water goal', 'Save', state.settings.waterGoal);
    if (oz) change((s, today) => L.setWaterGoal(s, oz, today));
  },
  async setCutoff(minutes) {
    const after = L.challengeDate(now(), minutes);
    if (after !== todayKey() && !await ask({
      title: 'Change the current day?',
      body: h('p', {}, `With a ${timeLabel(minutes)} cutoff, the app will switch to ${longDate(after)} right away.`),
      actions: [{ label: 'Change it', kind: 'primary', value: true }, cancel],
    })) return render();
    change((s) => { const next = L.setCutoff(s, minutes); return L.advance(next, L.challengeDate(now(), minutes)); });
  },

  // The share sheet must open straight from the tap, so nothing is awaited before it.
  async exportData() {
    const time = now();
    const name = `75-hard-backup-${L.challengeDate(time, 0)}.json`;
    const file = new File([createBackup(state, time)], name, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); } catch (err) {
        if (err.name !== 'AbortError') toast('The backup couldn’t be exported. Try again.');
        return;
      }
    } else {
      const url = URL.createObjectURL(file);
      h('a', { href: url, download: name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
    if (await change((s) => ({ ...s, settings: { ...s.settings, lastBackupAt: time.toISOString() } }))) toast('Backup exported.');
  },

  importData() {
    document.getElementById('import-file')?.remove();
    const input = h('input', { type: 'file', id: 'import-file', hidden: true, accept: '.json,application/json', onchange: () => input.files[0] && restore(input.files[0]) });
    document.body.append(input); // Safari can drop the choice if the input isn't on the page
    input.click();
  },
};

async function restore(file) {
  let backup;
  try { backup = parseBackup(await file.text()); } catch (err) { return void toast(err.message); }
  const describe = (s) => {
    const n = s.attempts.length;
    const days = Object.keys(s.days).length;
    return `${n} attempt${n === 1 ? '' : 's'}, ${days} day${days === 1 ? '' : 's'}, ${s.entries.length} food entr${s.entries.length === 1 ? 'y' : 'ies'}`;
  };
  if (state.attempts.length) {
    const sure = await ask({
      title: 'Replace everything on this phone?',
      body: [h('p', {}, `On this phone now: ${describe(state)}.`),
        h('p', {}, `In the backup from ${new Date(backup.exportedAt).toLocaleDateString(undefined, { dateStyle: 'long' })}: ${describe(backup.state)}.`),
        h('p', {}, 'The data on this phone will be erased. This can’t be undone.')],
      actions: [{ label: 'Replace my data', kind: 'danger', value: true }, cancel],
    });
    if (!sure) return;
  }
  const done = await change(() => L.advance(backup.state, L.challengeDate(now(), backup.state.settings.cutoffMinutes)));
  if (done) { tab = 'today'; render(); goTop(); toast('Backup restored.'); }
}

// ---------- Offline copy and updates ----------

async function setUpOffline() {
  if (!('serviceWorker' in navigator)) return;
  try {
    let updating = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (updating) location.reload(); });
    const registration = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });

    const offerUpdate = () => {
      if (!registration.waiting || !registration.active || document.getElementById('update')) return;
      document.getElementById('notices').append(h('button', { type: 'button', id: 'update', class: 'toast update', onclick: async () => {
        await queue; // let any save finish first
        updating = true;
        if (registration.waiting) registration.waiting.postMessage('activate-update');
        else location.reload();
      } }, 'Update available, tap to refresh'));
    };
    const watch = (worker) => worker?.addEventListener('statechange', offerUpdate);
    offerUpdate();
    watch(registration.installing);
    registration.addEventListener('updatefound', () => watch(registration.installing));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') registration.update().catch(() => {});
    });

    await navigator.serviceWorker.ready;
    offlineReady = true;
    if (state && tab === 'settings') render();
  } catch { /* The app still works online; Settings shows offline is not ready. */ }
}

// ---------- Start ----------

async function start() {
  setUpOffline();
  const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  if (!installed && !dev) return show(screens.installScreen());

  try {
    db = await openDb();
    state = await loadState(db);
    keys = await loadKeys(db);
  } catch (err) {
    return show(screens.errorScreen(String(err?.message ?? err)));
  }
  await refresh();

  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkDay(); });
  window.addEventListener('pageshow', checkDay);
  setInterval(checkDay, 15000);

  try { persisted = Boolean(await navigator.storage?.persist?.()); } catch { /* shown in Settings */ }
  if (tab === 'settings') render();
}

start();
