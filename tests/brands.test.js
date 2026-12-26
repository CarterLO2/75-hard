import * as B from '../js/brands.js';
import * as S from '../js/food-search.js';
import { addEntry } from '../js/food.js';
import { barcodeForms, tidyBarcode } from '../js/barcode.js';
import { distance, fixSpelling, keyOf } from '../js/match.js';
import { emptyState } from '../js/logic.js';
import { test, equal, throws } from './harness.js';

// Trimmed from real answers on 2026-12-25.
const nutrients = (calories, protein, carbs, fat) => [[1008, calories, 'KCAL'], [1003, protein, 'G'], [1005, carbs, 'G'], [1004, fat, 'G']].filter(([, v]) => v !== null).map(([nutrientId, value, unitName]) => ({ nutrientId, value, unitName }));
const usda = (more = {}, numbers = [333, 33.3, 36.7, 13.3]) => ({ gtinUpc: '888849000654', brandOwner: 'Quest Nutrition, LLC', brandName: 'QUEST BAR', description: 'PROTEIN BAR, MIXED BERRY', servingSize: 60, servingSizeUnit: 'GRM', householdServingFullText: '1 BAR', publishedDate: '2021-07-29', foodNutrients: nutrients(...numbers), ...more });
const readOne = (...args) => B.readUsda({ foods: [usda(...args)] })[0];
const food = (more = {}, numbers = [300, 35, 40, 10]) => ({ name: 'Protein bar', brand: 'Quest', source: 'off', unit: 'g', servings: [{ label: '1 bar, 60 g', amount: 60 }], barcode: null, updated: 1, ...more, per100: Object.fromEntries(['calories', 'protein', 'carbs', 'fat'].map((n, i) => [n, numbers[i]])) });

test('USDA brands: a real answer is read, tidied and scaled', () => {
  const bar = readOne();
  equal(bar, { name: 'Protein bar, mixed berry', brand: 'Quest Bar', source: 'usda', unit: 'g', servings: [{ label: '1 bar, 60 g', amount: 60 }], per100: { calories: 333, protein: 33.3, carbs: 36.7, fat: 13.3 }, barcode: '0888849000654', updated: Date.parse('2021-07-29') });
  equal(S.forAmount(bar, 60), { calories: 200, protein: 20, carbs: 22, fat: 8 });
  equal(S.fullName(readOne({ brandName: 'CORE POWER', description: 'CORE POWER, HIGH PROTEIN MILK SHAKE, VANILLA, VANILLA' })), 'Core power, high protein milk shake, vanilla');
  throws(() => B.readUsda({ error: {} }), /unexpected/);
});
test('USDA brands: odd units and missing numbers are not guessed', () => {
  const serving = (more) => S.servingChoices(readOne(more))[0].label;
  equal(serving({ servingSizeUnit: 'MLT', servingSize: 355, householdServingFullText: '12 fl. oz (355mL)' }), '355 ml');
  equal(serving({ servingSizeUnit: 'MG', servingSize: 52.70000076293945 }), '100 g');
  equal([serving({ servingSize: 52.70000076293945 }), serving({ householdServingFullText: '1.125 ONZ' }), serving({ householdServingFullText: undefined })], ['1 bar, 52.7 g', '60 g', '60 g']);
  equal(readOne({}, [333, null, 0, 13.3]).per100, { calories: 333, protein: null, carbs: 0, fat: 13.3 });
});
test('merging: the same barcode is one product, whatever its zeros', () => {
  equal(['888849000654', '0888849000654', '00888849000654'].map(tidyBarcode), Array(3).fill('0888849000654'));
  equal([tidyBarcode(''), tidyBarcode(undefined), tidyBarcode('123456')], [null, null, null]);
  equal(barcodeForms('0888849000654'), ['0888849000654', '888849000654', '00888849000654']);
  const old = food({ barcode: '1', updated: 5, name: 'Bar' }, [300, 35, null, 10]);
  const complete = food({ barcode: '1', updated: 3 }, [290, 34, 41, 10]);
  const newest = food({ barcode: '1', updated: 9 }, [280, 33, 42, 11]);
  equal(B.mergeResults([[old], [complete]]).map((f) => f.per100), [complete.per100], 'complete beats newer');
  equal(B.mergeResults([[complete], [newest]]).map((f) => f.per100), [newest.per100], 'then the newest');
  const gaps = B.mergeResults([[old], [food({ barcode: '1', updated: 2, servings: [] }, [299, null, 41, 9])]]);
  equal(gaps.map((f) => f.per100), [{ calories: 300, protein: 35, carbs: 41, fat: 10 }], 'gaps are filled');
});
test('merging: without a shared barcode, brand, name and numbers must all match', () => {
  const count = (a, b) => B.mergeResults([[a], [b]]).length;
  const scaled = food({ name: 'protein bars', brand: 'QUEST', servings: [{ label: '30 g', amount: 30 }], barcode: '2' }, [310, 34, 41, 10.5]);
  equal(count(food({ barcode: '1' }), scaled), 1, 'compared per 100 g, allowing for rounding');
  equal(count(food(), food({ brand: 'Kirkland' })), 2, 'never on numbers alone');
  equal(count(food(), food({ name: 'Hero bar' })), 2);
  equal(count(food(), food({}, [300, 35, null, 10])), 2, 'unknown is not a match');
});
test('merging: the same name with different numbers keeps both, and says what differs', () => {
  const both = B.mergeResults([[food({ barcode: '1' })], [food({ barcode: '2' }, [410, 35, 40, 22])]]);
  equal(both.map((f) => f.differs), [['calories', 'fat'], ['calories', 'fat']]);
  equal(B.mergeResults([[food()], [food({ name: 'Hero' })]]).some((f) => f.differs), false);
});
test('merging: results without calories or with impossible numbers are left out', () => {
  equal(B.mergeResults([[food({}, [null, 35, 40, 10]), food({}, [11, 11, 55, 5])]]), []);
});
test('brand search: one database failing still shows the other', async () => {
  const fails = (reason) => async () => { throw new Error(reason); };
  const one = await B.combine({ off: fails('limit'), usda: async () => [food()] });
  equal([one.results.length, one.problems], [1, [['off', 'limit']]]);
  const none = await B.combine({ off: fails('down'), usda: fails('key') });
  equal([none.results, none.problems.length], [[], 2]);
  equal([/limit/.test(B.problemText(one.problems)), /key/.test(B.problemText(none.problems)), /offline/.test(B.problemText([['off', 'offline']]))], [true, true, true]);
});
test('brand search: stops before Open Food Facts would block it', () => {
  let time = 0;
  const turn = B.makeLimiter(2, 60, () => time);
  turn(); turn();
  throws(turn, /limit/);
  time = 61;
  turn();
});
test('barcode lookup: Open Food Facts first, then the USDA for what is missing', async () => {
  let asked = [];
  const ask = (off, other) => ({ off: async () => { asked.push('off'); if (off instanceof Error) throw off; return off; }, usda: async () => { asked.push('usda'); if (other instanceof Error) throw other; return other; } });
  const look = async (off, other) => { asked = []; const f = await B.lookUpBarcode('1', undefined, ask(off, other)); return [f?.per100.carbs ?? null, asked.join()]; };
  equal(await look(food(), food()), [40, 'off']);
  equal(await look(food({}, [300, 35, null, 10]), food({ servings: [] }, [300, 35, 41, 10])), [41, 'off,usda']);
  equal([await look(null, food()), await look(new Error('down'), food()), await look(null, null)], [[40, 'off,usda'], [40, 'off,usda'], [null, 'off,usda']]);
  let problem;
  try { await look(new Error('down'), null); } catch (err) { problem = err.message; }
  equal(problem, 'down', 'not found is only said when both answered');
});
test('typos: short words must be right, long ones may have two mistakes', () => {
  equal([distance('bannana', 'banana'), distance('chiken', 'chicken'), distance('abcd', 'abdc'), distance('milk', 'water')], [1, 1, 1, 3]);
  const known = new Map([['banana', true], ['broccoli', true], ['beef', true], ['rice', true], ['chicken', true], ['guest', false]]);
  const fix = (...words) => fixSpelling(words, known);
  equal([fix('bannana'), fix('brocolli'), fix('chiken', 'rice')], [['banana'], ['broccoli'], ['chicken', 'rice']]);
  equal([fix('beet'), fix('quest'), fix('banana'), fix('chiken', 'zzzzz')], [null, null, null, null]);
  equal([fixSpelling(['chic'], known, true), fixSpelling(['chikn'], known, true)], [null, null]);
  equal([keyOf('Greek yoghurts'), keyOf('donut')], [keyOf('yogurt, greek'), keyOf('doughnuts')]);
});
test('local search: starred, then remembered, then basic foods, and typos only as a last resort', () => {
  const basics = S.readBasics({ common: 2, foods: [['Banana', 89, 1, 23, 0.3, []], ['Banana bread', 326, 4, 55, 10, []]] });
  const when = { today: '2027-01-04', now: new Date(2027, 0, 4) };
  let s = emptyState();
  for (const name of ['Banana smoothie', 'Banana']) s = addEntry(s, '2027-01-04', { name, calories: 90, protein: null, carbs: null, fat: null, servings: 1, starred: name !== 'Banana' }, when);
  const names = (q) => S.searchLocal(s, basics, q, 5).map((r) => `${r.mine ? 'mine' : 'basic'} ${(r.mine ?? r.found).name}${r.close ? ' ?' : ''}`);
  equal(names('ban'), ['mine Banana smoothie', 'mine Banana', 'basic Banana bread']);
  equal(names('bannana bread'), ['basic Banana bread ?']);
  equal(names('xyzzy'), []);
});
