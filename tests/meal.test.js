import { readBasics } from '../js/food-search.js';
import { readMeal, splitMeal, nicknameTargets } from '../js/meal.js';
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
  for (const text of ['chipotle bowl', 'salad', 'sushi', 'turkey sandwich', 'peanut butter and jelly sandwich', 'chicken caesar salad', 'cereal', 'zzz']) {
    equal(brief(await read(text)), [[text, null]]);
  }
  equal(brief(await read('two tacos'))[0].slice(0, 2), ['Taco, beef, hard shell', 2]);
});
test('meal: a saved food wins, with your own numbers', async () => {
  const saved = [{ id: 1, name: 'Protein shake', serving: '1 bottle', servings: 1, calories: 160, protein: 30, carbs: 4, fat: null, lastUsedAt: '' }];
  const [mine] = await read('2 protein shakes', saved);
  equal(mine, { typed: '2 protein shakes', name: 'protein shakes', sure: true, food: { name: 'Protein shake', serving: '1 bottle', servings: 2, calories: 160, protein: 30, carbs: 4, fat: null } });
});
test('meal: every nickname points at a real common food', async () => {
  const basics = await load();
  const key = (t) => t.replace(/\s+/g, ' ');
  const names = new Set(basics.filter((b) => b.common).map((b) => readMeal(b.food.name.replaceAll(',', ''), basics)[0]?.food?.name).filter(Boolean));
  const lost = nicknameTargets.filter((t) => { const [r] = readMeal(key(t), basics); return !r?.food || !names.has(r.food.name); });
  equal(lost, []);
});
