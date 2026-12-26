import { readBasics } from '../js/food-search.js';
import { dropLast, readMeal, splitMeal, nicknameTargets } from '../js/meal.js';
import { keyOf } from '../js/match.js';
import { test, equal } from './harness.js';

const FILE = 'data/basic-foods.json';
const load = async () => readBasics(typeof readFile === 'function' ? JSON.parse(readFile(FILE)) : await (await fetch(`../${FILE}`)).json());
const read = async (text, saved) => readMeal(text, await load(), saved);
const brief = (items) => items.map(({ typed, food, sure }) => (food ? [food.name, food.servings, food.serving, sure] : [typed, null]));
const calories = ({ food }) => Math.round(food.calories * food.servings);

test('meal: splits foods, amounts and units', () => {
  const parts = (t) => splitMeal(t).map((p) => [p.count, p.unit, p.name]);
  equal(parts('2 eggs, 2 slices of toast with butter and a banana'), [[2, null, 'eggs'], [2, 'slice', 'toast'], [null, null, 'butter'], [1, null, 'banana']]);
  equal(parts('1½ cups rice\nsalmon 5 oz & eggs x2'), [[1.5, 'cup', 'rice'], [5, 'oz', 'salmon'], [2, null, 'eggs']]);
  equal(parts('1 and a half cups milk; half an avocado, 1/2 cup oats'), [[1.5, 'cup', 'milk'], [0.5, null, 'avocado'], [0.5, 'cup', 'oats']]);
  equal(parts('200g rice + two 4 oz chicken breasts'), [[200, 'g', 'rice'], [8, 'oz', 'chicken breasts']]);
  equal(parts('I had 3 pancakes for breakfast. Coffee without sugar'), [[3, null, 'pancakes'], [null, null, 'coffee']]);
  equal(parts('mac and cheese and 1% milk'), [[null, null, 'mac and cheese'], [null, null, '1% milk']]);
  equal([parts(''), parts(' , and 200 g')], [[], [[200, null, 'g']]]);
});
test('meal: finds everyday foods with the right amounts', async () => {
  equal(brief(await read('2 eggs, 2 slices of toast and a banana')), [
    ['Egg, fried', 2, '1 large, 46 g', true], ['White bread', 2, '1 slice, 29 g', true], ['Banana', 1, '1 medium, 118 g', true]]);
  const lunch = await read('6 oz grilled chicken breast, 1 cup white rice, 1 tbsp olive oil');
  equal(brief(lunch), [['Chicken breast, grilled', 1, '6 oz, 170 g', true], ['White rice, cooked', 1, '1 cup, 158 g', true], ['Olive oil', 1, '1 tbsp, 14 g', true]]);
  equal(lunch.map(calories), [257, 205, 119]);
});
test('meal: counts are never multiplied by a whole bag or ounce', async () => {
  const [almonds, wings, chips] = await read('10 almonds, a dozen wings, 20 chips');
  equal([calories(almonds) < 90, calories(wings) < 1500, calories(chips) < 1000], [true, true, true], JSON.stringify([almonds, wings, chips].map(calories)));
});
test('meal: unclear amounts are marked to check', async () => {
  equal((await read('rice, bowl of oatmeal, fries, bacon')).map((i) => i.sure), [false, false, false, false]);
  equal((await read('apple, cheeseburger')).map((i) => i.sure), [true, true]);
});
test('meal: says not found instead of picking something wrong', async () => {
  for (const text of ['chipotle bowl', 'salad', 'sushi', 'peanut butter and jelly sandwich', 'chicken caesar salad', 'cereal', 'zzz']) {
    equal(brief(await read(text)), [[text, null]]);
  }
  equal(brief(await read('two tacos'))[0].slice(0, 2), ['Taco, beef, hard shell', 2]);
});
test('meal: a saved food wins, with your own numbers', async () => {
  const saved = [{ id: 1, name: 'Protein shake', serving: '1 bottle', servings: 1, calories: 160, protein: 30, carbs: 4, fat: null, lastUsedAt: '', starred: false, source: 'manual', barcode: null, aliases: [] }];
  const [{ food, sure }] = await read('2 protein shakes', saved);
  equal([food.name, food.serving, food.servings, food.calories, food.fat, sure], ['Protein shake', '1 bottle', 2, 160, null, true]);
});
test('meal: every nickname points at a real common food', async () => {
  const basics = await load();
  const names = new Set(basics.filter((b) => b.common).map((b) => keyOf(b.food.name)));
  equal(nicknameTargets.filter((t) => !names.has(t)), []);
});

const mine = (name, more = {}) => ({ id: 1, name, serving: null, servings: 1, calories: 100, protein: 10, carbs: 5, fat: 2, lastUsedAt: '', starred: false, source: 'manual', barcode: null, aliases: [], ...more });
test('meal: a remembered food is found by what was typed last time, and scales', async () => {
  const bar = mine('Quest Protein bar', { serving: '1 bar, 60 g', aliases: ['quest bar'], barcode: '0888849000654', source: 'usda' });
  const [two, grams, loose] = await read('2 quest bars, 30 g quest bar, large quest bar', [bar]);
  equal([two.food.servings, two.food.calories, two.sure, two.food.barcode], [2, 100, true, '0888849000654']);
  equal([grams.food.serving, grams.food.calories, grams.food.name, grams.sure], ['30 g', 50, 'Quest Protein bar', true]);
  equal(loose.sure, false);
  const chicken = mine('Chicken', { serving: '6 oz, 170 g', aliases: ['grilled chicken'] });
  equal((await read('grilled chicken, 2 grilled chicken, 3 oz grilled chicken', [chicken])).map((i) => [i.food.servings, i.food.calories, i.sure]), [[1, 100, true], [2, 100, false], [1, 50, true]]);
});
test('meal: typos and other spellings are found, and typos are marked to check', async () => {
  const found = async (t) => { const [i] = await read(t); return [i.food?.name, i.sure, i.confident]; };
  equal(await found('bannana'), ['Banana', false, false]);
  equal(await found('brocolli'), ['Broccoli, cooked', false, false]);
  equal(await found('chiken breast'), ['Chicken breast, cooked', false, false]);
  equal((await found('greek yoghurt')).slice(0, 1), ['Greek yogurt, plain, nonfat']);
  equal(await found('banana'), ['Banana', true, true], 'the right spelling is not marked');
});
test('meal: known failures stay fixed', async () => {
  const [nuggets] = await read('8 chicken nuggets');
  equal([nuggets.food.name, nuggets.food.servings, calories(nuggets) < 500], ['Chicken nuggets', 8, true]);
  const [salad, sandwichSauce] = await read('caesar salad, caesar');
  equal([salad.food, sandwichSauce.food], [null, null], 'never a dressing');
  equal(brief(await read('jasmine rice 1 cup, ramen, turkey sandwich, protein shake')), [
    ['White rice, cooked', 1, '1 cup, 158 g', false], ['Ramen noodles, dry', 1, '1 package without flavor packet, 81 g', false],
    ['Turkey sub', 1, '6 inch sub, 184 g', false], ['SlimFast high protein shake', 1, '1 bottle, 295 g', false]]);
  equal((await read('quest bar, cheerios, core power, celsius, sushi, jasmine rice')).map((i) => i.confident), Array(6).fill(false), 'these go on to the brand search');
});

const macros = async (text) => (await read(text)).map(({ food: f, atLeast }) => [f.name, f.servings, f.protein, f.carbs, f.fat, f.calories, atLeast]);
test('macros: typed numbers become one food', async () => {
  const shake = [['Protein shake', 1, 80, 0, 10, 410, false]];
  equal(await macros('protein shake (80g protein, 10g fat, 0g carbs)'), shake);
  for (const text of ['protein shake 80p 10f 0c', 'Protein shake, 10g fat 80g protein 0g carbs', '80P/0C/10F protein shake', 'protein shake (fat: 10, carbs: 0, protein: 80)', 'protein shake with 80g protein, 0g carbs and 10g fat', 'protein shake (80 g of protein, 10 grams fat, 0 carbohydrates']) equal(await macros(text), shake, text);
  equal(await macros('2 protein shakes (80g protein, 10g fat, 0g carbs)'), [['Protein shake', 2, 80, 0, 10, 410, false]]);
  equal(await macros('(250 cal, 30g protein)'), [['Quick add', 1, 30, null, null, 250, false]]);
  equal(await macros('lunch bowl 250 cal'), [['Lunch bowl', 1, null, null, null, 250, false]], 'typed calories are used');
});
test('macros: missing ones stay unknown, and the calories are a minimum', async () => {
  equal(await macros('shake 80g protein 10g fat'), [['Shake', 1, 80, null, 10, 410, true]]);
  equal(await macros('shake 30g protein'), [['Shake', 1, 30, null, null, 120, true]]);
  equal((await read('shake 30g protein'))[0].sure, false);
});
test('macros: one line can mix foods', async () => {
  const items = await read('2 eggs, protein shake (30g protein, 3g fat, 5g carbs), banana');
  equal(items.map((i) => [i.food.name, i.food.servings, calories(i)]), [['Egg, fried', 2, 180], ['Protein shake', 1, 167], ['Banana', 1, 105]]);
});
test('macros: foods are not mistaken for macros', async () => {
  for (const text of ['30g protein powder', 'protein bar', 'fat free milk', '40g oats', '2 protein bars', '20g fat free yogurt, 30g protein bar', '30g protein', '100 cal pack of almonds', 'coke (12 oz)', '2 c rice']) equal(splitMeal(text).filter((p) => p.macros), [], text);
  equal(brief(await read('30g protein powder, 40g oats')).map((f) => f.slice(0, 3)), [['Protein powder', 1, '30 g'], ['Oats, dry', 1, '40 g']]);
});
test('meal: the last food can be taken off the end', () => {
  equal(['2 eggs, ban', 'eggs and toast', 'toast', 'mac and cheese, eggs', 'shake (30g protein, 2g fat), ban'].map(dropLast), ['2 eggs', 'eggs', '', 'mac and cheese', 'shake (30g protein, 2g fat)']);
});
