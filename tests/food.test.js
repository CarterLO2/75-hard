import * as L from '../js/logic.js';
import * as F from '../js/food.js';
import { createBackup, parseBackup } from '../js/backup.js';
import { test, equal, throws } from './harness.js';

const DAY = '2027-01-04';
const at = (hour) => ({ today: DAY, now: new Date(2027, 0, 4, hour) });
const food = (name, calories, protein = null, more = {}) => ({ name, calories, protein, carbs: null, fat: null, servings: 1, ...more });
const start = () => L.startChallenge(L.emptyState(), DAY, DAY);
const add = (s, f, hour = 8) => F.addEntry(s, DAY, f, at(hour));
const starAll = (s) => ({ ...s, foods: s.foods.map((f) => ({ ...f, starred: true })) }); // what an upgrade does
const LIBRARY_FIELDS = ['starred', 'source', 'barcode', 'aliases'];

test('food: totals multiply by servings', () => {
  const s = add(add(start(), food('Yogurt', 100, 17, { servings: 1.5 })), food('Bowl', 640, 48));
  const t = F.dayTotals(F.entriesFor(s, DAY));
  equal([t.calories.total, t.protein.total], [790, 73.5]);
});
test('food: decimals do not drift', () => {
  let s = start();
  for (let i = 0; i < 3; i++) s = add(s, food('Bite', 0.1, 0.1));
  equal(F.dayTotals(s.entries).protein.total, 0.3);
});
test('food: missing values stay blank, never 0', () => {
  let s = add(start(), food('Mystery', 200));
  equal(F.dayTotals(s.entries).protein, { total: null, missing: 1 });
  s = add(s, food('Eggs', 140, 12));
  equal(F.dayTotals(s.entries).protein, { total: 12, missing: 1 });
  s = add(start(), food('Water', 0, 0));
  equal(F.dayTotals(s.entries).protein, { total: 0, missing: 0 }, 'a real 0 is kept');
  equal(F.dayTotals([]).calories, { total: 0, missing: 0 });
});
test('food: only name and calories are required', () => {
  add(start(), food('Toast', 80));
  throws(() => add(start(), food('  ', 80)), /name/);
  throws(() => add(start(), food('Toast', null)), /calories/);
  throws(() => add(start(), food('Toast', 99999)), /too large/);
  for (const servings of [0, -1, null, NaN, 101]) throws(() => add(start(), food('Toast', 80, 3, { servings })), /Servings/);
});
test('food: typed numbers are read carefully', () => {
  equal(['', ' 12 ', '1.5', '1,5', '.5', '0'].map((t) => F.parseNumber(t, 'Fat')), [null, 12, 1.5, 1.5, 0.5, 0]);
  for (const bad of ['1,200', '-5', '12g', '1e3', '1.2.3']) throws(() => F.parseNumber(bad, 'Fat'), /plain number/);
});
test('food: past days can be edited, future days cannot, and day results never change', () => {
  let s = L.markMissed(start(), DAY, '2027-01-05');
  const { days, attempts } = s;
  const when = { today: '2027-01-05', now: new Date(2027, 0, 5, 9) };
  s = F.addEntry(s, DAY, food('Late dinner', 700), when);
  s = F.updateEntry(s, 1, food('Dinner', 650), when);
  equal(F.entriesFor(s, DAY).map((e) => [e.name, e.calories]), [['Dinner', 650]]);
  equal([s.days, s.attempts], [days, attempts]);
  throws(() => F.addEntry(s, '2027-01-06', food('Lunch', 1), when), /future/);
});
test('food: deleting can be undone, in the same place', () => {
  const s = add(add(add(start(), food('A', 1)), food('B', 2)), food('C', 3));
  const removed = s.entries[1];
  const without = F.deleteEntries(s, [removed.id]);
  equal(without.entries.map((e) => e.name), ['A', 'C']);
  equal(F.restoreEntries(without, [removed]).entries, s.entries);
});
test('saved foods: recent first, one per name, with the latest numbers', () => {
  let s = add(add(start(), food('Yogurt', 100), 8), food('Eggs', 140), 9);
  equal(F.recentFoods(s).map((f) => f.name), ['Eggs', 'Yogurt']);
  s = add(s, food('yogurt', 120, 17, { servings: 2 }), 10);
  equal(F.recentFoods(s).map((f) => [f.name, f.calories]), [['yogurt', 120], ['Eggs', 140]]);
  s = F.addSavedFood(s, DAY, F.recentFoods(s)[0].id, at(11));
  equal([s.entries.at(-1).name, s.entries.at(-1).servings, s.foods.length], ['yogurt', 2, 2]);
});
test('saved foods: changing or removing one leaves past entries alone', () => {
  let s = add(start(), food('Yogurt', 100));
  s = add(s, food('Yogurt', 150), 9);
  equal(s.entries.map((e) => e.calories), [100, 150]);
  s = F.deleteFood(s, s.foods[0].id);
  equal([s.foods.length, s.entries.length], [0, 2]);
});
test('library: everything logged is remembered, and only starred foods are in My foods', () => {
  let s = add(add(start(), food('One-off', 500)), food('Usual', 300), 9);
  equal([F.recentFoods(s).length, F.myFoods(s)], [2, []]);
  equal(s.foods[0], { id: 1, name: 'One-off', serving: null, servings: 1, calories: 500, protein: null, carbs: null, fat: null, lastUsedAt: at(8).now.toISOString(), starred: false, source: 'manual', barcode: null, aliases: [] });
  s = F.setStar(s, 2, true);
  s = add(s, food('Usual', 310), 10);
  equal(F.myFoods(s).map((f) => [f.name, f.calories]), [['Usual', 310]], 'logging it again keeps the star');
  equal(F.myFoods(F.setStar(s, 2, false)), []);
  equal(Object.keys(s.entries[0]).some((k) => LIBRARY_FIELDS.includes(k)), false, 'entries stay as they were');
});
test('library: a correction replaces the numbers, but not past entries', () => {
  let s = add(start(), food('Core Power', 230, 42, { source: 'off', barcode: '0811620020633' }));
  s = add(s, food('Core Power', 230, 42));
  s = F.updateEntry(s, 2, food('Core Power', 240, 42, { source: 'manual' }), at(9));
  equal(s.foods.map((f) => [f.calories, f.source, f.barcode]), [[240, 'manual', '0811620020633']]);
  equal(s.entries.map((e) => e.calories), [230, 240]);
  s = F.updateEntry(s, 1, food('Core Power', 230, 42, { servings: 2 }), at(10));
  equal(s.foods[0].calories, 240, 'changing only the amount of an older entry does not undo the correction');
  s = F.updateEntry(s, 1, { ...s.entries[0], starred: true }, at(11));
  equal([s.foods[0].starred, s.foods[0].calories], [true, 240], 'the star can be changed from an entry');
});
test('library: products that share a name are kept apart by barcode', () => {
  const s = add(add(start(), food('Core Power', 230, 42, { barcode: '0811620020633' })), food('Core Power', 170, 26, { barcode: '0811620021975' }), 9);
  equal(s.foods.map((f) => f.calories), [230, 170]);
  equal(add(s, food('Core Power', 175, 26), 10).foods.map((f) => f.calories).sort(), [175, 230], 'without a barcode, the latest one is meant');
});
test('library: what was typed is remembered, for one food at a time', () => {
  let s = add(start(), food('Quest Protein bar', 190, 21, { alias: ' Quest  Bars' }));
  equal(s.foods[0].aliases, ['quest bars']);
  s = add(s, food('Quest Protein bar', 190, 21, { alias: 'quest bar' }), 9);
  equal(s.foods[0].aliases, ['quest bar'], 'the same words are not added twice');
  s = add(s, food('Quest Hero bar', 180, 18, { alias: 'quest bar' }), 10);
  equal(s.foods.map((f) => [f.name, f.aliases]), [['Quest Protein bar', []], ['Quest Hero bar', ['quest bar']]]);
  equal(add(start(), food('Banana', 105, 1, { alias: 'bananas' })).foods[0].aliases, [], 'its own name is not an alias');
  for (let i = 0; i < 30; i++) s = add(s, food('Quest Hero bar', 180, 18, { alias: `name ${i}` }), 11);
  equal(s.foods.at(-1).aliases.length, F.MAX_ALIASES);
});
test('library: starred foods are offered first, and aliases are searched', () => {
  let s = add(add(start(), food('Greek yogurt', 100)), food('Frozen yogurt', 200, 3, { alias: 'froyo' }), 9);
  const names = (q) => F.matchFoods(s, q).map((f) => f.name);
  equal(names('yoghurt'), ['Frozen yogurt', 'Greek yogurt']);
  s = F.setStar(s, 1, true);
  equal([names('yog'), names('froy')], [['Greek yogurt', 'Frozen yogurt'], ['Frozen yogurt']]);
});
test('saved foods: typing finds matches by the start of any word', () => {
  const s = add(add(start(), food('Greek yogurt', 100), 8), food('Yogurt drink', 90), 9);
  const names = (q) => F.matchFoods(s, q).map((f) => f.name);
  equal(names('yog'), ['Yogurt drink', 'Greek yogurt']);
  equal(names('GREEK Y'), ['Greek yogurt']);
  equal([names('ogurt'), names(' ')], [[], []]);
});
test('targets apply from today and past days keep theirs', () => {
  let s = F.setTargets(start(), { calories: 2200, protein: 180 }, DAY);
  s = F.setTargets(s, { calories: 2000, protein: null }, '2027-01-10');
  s = F.setTargets(s, { calories: 1900, protein: null }, '2027-01-10');
  equal(F.targetsFor(s, '2027-01-03').calories, null);
  equal([F.targetsFor(s, '2027-01-09').calories, F.targetsFor(s, '2027-01-09').protein], [2200, 180]);
  equal([F.targetsFor(s, '2027-02-01').calories, F.targetsFor(s, '2027-02-01').protein], [1900, null]);
  equal(s.settings.targets.length, 2);
  throws(() => F.setTargets(s, { calories: 0, protein: null }, DAY), /target/);
});
test('reaching the calorie target does not check off the diet task', () => {
  const s = add(F.setTargets(start(), { calories: 500, protein: null }, DAY), food('Meal', 500));
  equal(s.days[DAY].diet, false);
});
test('backups include food, and give back the same data', () => {
  let s = F.setTargets(start(), { calories: 2200, protein: 180 }, DAY);
  s = add(add(s, food('Yogurt', 100, 17.5, { servings: 1.5 })), food('Plain', 50));
  const now = new Date(2027, 0, 5);
  equal(parseBackup(createBackup(s, now)).state, { ...s, settings: { ...s.settings, lastBackupAt: now.toISOString() } });
});
test('a Phase 1 backup still imports', () => {
  const s = start();
  const file = JSON.parse(createBackup(s, new Date(2027, 0, 5)));
  file.schemaVersion = 1;
  delete file.data.foods;
  delete file.data.entries;
  delete file.data.settings.targets;
  const { state } = parseBackup(JSON.stringify(file));
  equal([state.days, state.attempts, state.foods, state.entries, state.settings.targets], [s.days, s.attempts, [], [], []]);
});
test('backups with damaged food are refused', () => {
  const s = F.setTargets(add(start(), food('Yogurt', 100)), { calories: 1, protein: 1 }, DAY);
  const broken = (edit) => { const f = JSON.parse(createBackup(s, new Date(2027, 0, 5))); edit(f.data); return () => parseBackup(JSON.stringify(f)); };
  throws(broken((d) => { delete d.entries; }), /damaged/);
  throws(broken((d) => { d.entries[0].calories = '100'; }), /damaged/);
  throws(broken((d) => { d.entries[0].servings = 0; }), /damaged/);
  throws(broken((d) => { delete d.entries[0].fat; }), /damaged/);
  throws(broken((d) => { d.entries.push(d.entries[0]); }), /damaged/);
  throws(broken((d) => { d.foods[0].name = ''; }), /damaged/);
  throws(broken((d) => { d.settings.targets[0].from = 'x'; }), /damaged/);
});
test('servings: what one serving is gets kept, and is optional', () => {
  let s = add(start(), food('Rice', 205, 4, { serving: ' 1 cup,  158 g ', servings: 1.5 }));
  equal([s.entries[0].serving, s.foods[0].serving], ['1 cup, 158 g', '1 cup, 158 g']);
  s = F.addSavedFood(s, DAY, s.foods[0].id, at(9));
  equal(s.entries[1].serving, '1 cup, 158 g');
  equal(add(start(), food('Toast', 80)).entries[0].serving, null);
  equal(parseBackup(createBackup(s, new Date(2027, 0, 5))).state.entries, s.entries);
});
test('a Phase 2 backup still imports', () => {
  const s = add(start(), food('Yogurt', 100, 17));
  const file = JSON.parse(createBackup(s, new Date(2027, 0, 5)));
  file.schemaVersion = 2;
  for (const item of [...file.data.foods, ...file.data.entries]) for (const k of ['serving', ...LIBRARY_FIELDS]) delete item[k];
  const { state } = parseBackup(JSON.stringify(file));
  equal([state.foods, state.entries], [starAll(s).foods, s.entries]);
  file.data.entries = 'x';
  throws(() => parseBackup(JSON.stringify(file)), /damaged/);
});
test('meals: foods added together stay together, and can be deleted and restored', () => {
  let s = add(start(), food('Snack', 50));
  s = F.addMeal(s, DAY, [food('Eggs', 180), food('Toast', 154)], at(9));
  s = add(s, food('Coffee', 2));
  s = F.addMeal(s, DAY, [food('Rice', 205), food('Beans', 227)], at(12));
  equal(F.groupMeals(s.entries).map((g) => g.map((e) => e.name)), [['Snack'], ['Eggs', 'Toast'], ['Coffee'], ['Rice', 'Beans']]);
  equal(s.entries.map((e) => e.meal), [null, 1, 1, null, 2, 2]);
  equal(F.updateEntry(s, 2, food('Egg', 90), at(13)).entries[1].meal, 1, 'editing keeps it in the meal');
  const meal = s.entries.filter((e) => e.meal === 1);
  const without = F.deleteEntries(s, meal.map((e) => e.id));
  equal(without.entries.length, 4);
  equal(F.restoreEntries(without, meal).entries, s.entries);
  equal(F.addMeal(start(), DAY, [food('Apple', 95)], at(9)).entries[0].meal, null, 'one food is not a meal');
  throws(() => F.addMeal(start(), DAY, [food('Eggs', 180), food('', 1)], at(9)), /name/);
});
test('targets: carbs and fat are optional and kept', () => {
  const s = F.setTargets(start(), { calories: 2200, carbs: 220, fat: 70 }, DAY);
  equal(F.targetsFor(s, DAY), { from: DAY, calories: 2200, protein: null, carbs: 220, fat: 70 });
  equal(parseBackup(createBackup(s, new Date(2027, 0, 5))).state.settings.targets, s.settings.targets);
  throws(() => F.setTargets(s, { fat: 0 }, DAY), /fat target/);
});
test('a Phase 4 backup still imports, with nothing lost', () => {
  let s = F.setTargets(start(), { calories: 2200, protein: 180 }, DAY);
  s = L.setWorkout(add(add(s, food('Eggs', 140, 12)), food('Toast', 80)), DAY, 1, 'outdoor', DAY);
  const file = JSON.parse(createBackup(s, new Date(2027, 0, 5)));
  file.schemaVersion = 4;
  delete file.data.settings.theme;
  for (const t of file.data.settings.targets) { delete t.carbs; delete t.fat; }
  for (const e of file.data.entries) delete e.meal;
  for (const f of file.data.foods) for (const k of LIBRARY_FIELDS) delete f[k];
  const { state } = parseBackup(JSON.stringify(file));
  equal([state.days, state.entries, state.foods, state.settings.targets, state.settings.theme], [s.days, s.entries, starAll(s).foods, s.settings.targets, 'ember']);
});
test('backups with a bad meal, target or color are refused', () => {
  const s = F.setTargets(F.addMeal(start(), DAY, [food('A', 1), food('B', 2)], at(9)), { fat: 70 }, DAY);
  const broken = (edit) => { const f = JSON.parse(createBackup(s, new Date(2027, 0, 5))); edit(f.data); return () => parseBackup(JSON.stringify(f)); };
  throws(broken((d) => { d.entries[0].meal = 'x'; }), /damaged/);
  throws(broken((d) => { d.settings.targets[0].fat = -1; }), /damaged/);
  throws(broken((d) => { d.settings.theme = 'toString'; }), /damaged/);
});
test('a Phase 5 backup still imports, with every saved food starred', () => {
  const s = F.addMeal(start(), DAY, [food('Eggs', 180), food('Toast', 154)], at(9));
  const file = JSON.parse(createBackup(s, new Date(2027, 0, 5)));
  file.schemaVersion = 5;
  for (const f of file.data.foods) for (const k of LIBRARY_FIELDS) delete f[k];
  const { state } = parseBackup(JSON.stringify(file));
  equal([state.foods, state.entries, F.myFoods(state).length], [starAll(s).foods, s.entries, 2]);
});
test('backups keep the library, and refuse damaged ones', () => {
  const s = F.setStar(add(start(), food('Core Power', 230, 42, { source: 'usda', barcode: '0811620020633', alias: 'fairlife shake' })), 1, true);
  const text = createBackup(s, new Date(2027, 0, 5));
  equal(parseBackup(text).state.foods, s.foods);
  const broken = (edit) => { const f = JSON.parse(text); edit(f.data.foods[0]); return () => parseBackup(JSON.stringify(f)); };
  for (const edit of [(f) => { f.starred = 1; }, (f) => { f.source = 'web'; }, (f) => { f.barcode = '123'; }, (f) => { f.barcode = 811620020633; }, (f) => { f.aliases = 'x'; }, (f) => { f.aliases = [' x']; }, (f) => { delete f.aliases; }]) throws(broken(edit), /damaged/);
});
