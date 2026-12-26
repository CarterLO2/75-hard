import * as S from '../js/food-search.js';
import { mergeResults } from '../js/brands.js';
import { test, equal, throws } from './harness.js';

const basics = S.readBasics({ common: 4, foods: [
  ['Chicken breast, cooked', 165, 31, 0, 3.6, [['1 cup', 140]]],
  ['Eggs, scrambled', 149, 10, 1.6, 11, []],
  ['Strawberries', 32, 0.7, 7.7, 0.3, []],
  ['Milk, 2%', 50, 3.3, 4.8, null, []],
  ['Chicken breast tenders, breaded, cooked', 252, 16, 17, 12, []],
  ['Soup, chicken', 30, 2, 3, 1, []],
  ['Eggplant, raw', 25, 1, 6, 0.2, []],
] });
const names = (q, limit = 9) => S.searchBasics(basics, q, limit).map((f) => f.name);

test('basic foods: common ones first, words in any order', () => {
  equal(names('cooked chicken'), ['Chicken breast, cooked', 'Chicken breast tenders, breaded, cooked']);
  equal(names('chicken', 1), ['Chicken breast, cooked']);
  equal(names('chicken').at(-1), 'Soup, chicken');
});
test('basic foods: singular, plural and half-typed words match', () => {
  equal([names('scrambled egg'), names('strawberry'), names('strawberri'), names('2% milk')], [['Eggs, scrambled'], ['Strawberries'], ['Strawberries'], ['Milk, 2%']]);
  equal(names('eggs')[0], 'Eggs, scrambled');
  equal([names(''), names('e'), names('pizza'), names('and')], [[], [], [], []]);
});
test('amounts: numbers scale to the serving, and unknown stays unknown', () => {
  const [chicken] = S.searchBasics(basics, 'chicken', 1);
  equal(S.servingChoices(chicken), [{ label: '1 cup, 140 g', amount: 140 }, { label: '100 g', amount: 100 }]);
  equal(S.forAmount(chicken, 140), { calories: 231, protein: 43.4, carbs: 0, fat: 5 });
  const [milk] = S.searchBasics(basics, 'milk', 1);
  equal(S.forAmount(milk, 244).fat, null);
});
test('packaged foods: only the typed words are sent, made safe', () => {
  const q = (t) => new URL(S.packagedUrl(t)).searchParams.get('q');
  if (typeof URL === 'function') {
    equal(q('Ben & Jerry\'s "half" (baked): AND'), '(Ben Jerry\'s half baked) AND countries:"en:united-states"');
  }
  equal([S.packagedUrl('  '), S.packagedUrl('"()&')], [null, null]);
});

const hit = (more = {}, nutriments = {}) => ({ product_name: 'Protein Bar', brands: ['xx:Quest'], serving_size: '1 bar (60 g)', serving_quantity: 60, serving_quantity_unit: 'g',
  nutriments: { 'energy-kcal_100g': 316.67, proteins_100g: 35, carbohydrates_100g: 38.33, fat_100g: 13.33, ...nutriments }, ...more });
const read = (...hits) => mergeResults([S.readPackaged({ hits })]);

test('packaged foods: a result becomes one serving', () => {
  const [bar] = read(hit());
  equal([S.fullName(bar), S.servingChoices(bar)[0].label, S.forAmount(bar, 60)], ['Quest Protein Bar', '1 bar (60 g)', { calories: 190, protein: 21, carbs: 23, fat: 8 }]);
});
test('packaged foods: missing or impossible values are blank, never 0', () => {
  const [bar] = read(hit({}, { fat_100g: undefined, proteins_100g: 400, carbohydrates_100g: 0 }));
  equal(bar.per100, { calories: 316.67, protein: null, carbs: 0, fat: null });
  equal(read(hit({}, { 'energy-kcal_100g': 23000 }), hit({}, { 'energy-kcal_100g': undefined }), hit({ product_name: ' ' }), { product_name: 'Bare' }), []);
});
test('packaged foods: serving sizes are tidied, and bad ones ignored', () => {
  const first = (more) => S.servingChoices(read(hit(more))[0])[0].label;
  equal([first({ serving_size: '60.0g' }), first({ serving_size: '1 bar' }), first({ serving_size: undefined })], ['60 g', '1 bar, 60 g', '60 g']);
  equal([first({ serving_size: '1.0g', serving_quantity: 1 }), first({ serving_quantity: undefined })], ['100 g', '100 g']);
  equal(first({ serving_size: '1 can (355 ml)', serving_quantity: 355, serving_quantity_unit: 'ml' }), '1 can (355 ml)');
});
test('packaged foods: repeats are merged and ones with a serving come first', () => {
  const results = read(hit({ product_name: 'Plain', serving_quantity: undefined }), hit(), hit({ product_name: 'protein bar' }));
  equal(results.map((r) => r.name), ['Protein Bar', 'Plain']);
  equal(read(hit({ product_name: 'Quest Protein Bar' }))[0].brand, '');
  equal(read(hit({ brands: ['xx:quest-nutrition'], product_name: 'Quest Bar' }))[0].brand, '');
  throws(() => S.readPackaged({ errors: [] }), /unexpected/);
});
