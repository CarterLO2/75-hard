// Turns a typed meal, such as '2 eggs, toast with butter', into foods. Pure: it only
// looks in the lists it is given, so nothing is sent anywhere and it works offline.
//
// It would rather say "not found" or "check this" than quietly pick the wrong food.

import { MAX_NAME, MAX_SERVING, isValidServings } from './food.js';
import { forAmount, fullName, singular } from './food-search.js';

const NUMBERS = { a: 1, an: 1, one: 1, two: 2, couple: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, dozen: 12, half: 0.5, quarter: 0.25 };
const UNITS = {
  g: 'g', gram: 'g', oz: 'oz', ounce: 'oz', lb: 'lb', pound: 'lb', kg: 'kg',
  cup: 'cup', tbsp: 'tbsp', tablespoon: 'tbsp', tbs: 'tbsp', tsp: 'tsp', teaspoon: 'tsp',
  slice: 'slice', strip: 'slice', piece: 'piece', scoop: 'scoop', can: 'can', bottle: 'bottle', fillet: 'fillet',
  // These say nothing exact, so the amount is always marked to check.
  bowl: 'vague', plate: 'vague', bag: 'vague', handful: 'vague', serving: 'vague', glass: 'vague', mug: 'vague', container: 'vague', box: 'vague', bunch: 'vague', order: 'vague', side: 'vague',
};
const GRAMS = { g: 1, kg: 1000, oz: 28.35, lb: 453.6 };
const TEASPOONS = { cup: 48, tbsp: 3, tsp: 1 };
const SIZES = ['small', 'medium', 'large'];
const MAX_FOODS = 20;

// Everyday words for foods the list knows by another name.
const NICKNAMES = {
  egg: 'egg fried', 'boiled egg': 'egg hard boiled', 'scrambled egg': 'eggs scrambled',
  chicken: 'chicken breast cooked', 'chicken breast': 'chicken breast cooked', 'chicken thigh': 'chicken thigh cooked', 'chicken wing': 'chicken wing with skin fried', wing: 'chicken wing with skin fried',
  steak: 'sirloin steak cooked', 'ground beef': 'ground beef 80/20 cooked', beef: 'ground beef 80/20 cooked', 'ground turkey': 'ground turkey cooked', turkey: 'turkey deli meat', ham: 'ham sliced',
  tuna: 'tuna canned in water', sausage: 'breakfast sausage', nugget: 'chicken tenders', 'chicken nugget': 'chicken tenders', 'chicken tender': 'chicken tenders', 'chicken strip': 'chicken tenders',
  rice: 'white rice cooked', pasta: 'pasta cooked', spaghetti: 'pasta cooked', noodle: 'egg noodles cooked', oatmeal: 'oatmeal cooked with water', oat: 'oats dry',
  toast: 'white bread', bread: 'white bread', 'wheat bread': 'whole wheat bread', 'wheat toast': 'whole wheat bread', 'whole wheat toast': 'whole wheat bread', tortilla: 'flour tortilla', wrap: 'flour tortilla', bun: 'hamburger or hot dog bun', bagel: 'bagel plain',
  potato: 'potato baked with skin', 'baked potato': 'potato baked with skin', 'mashed potato': 'mashed potatoes', fry: 'french fries', 'sweet potato': 'sweet potato baked', 'black bean': 'black beans cooked', chip: 'potato chips',
  milk: 'milk 2%', 'skim milk': 'milk skim', 'whole milk': 'milk whole', 'almond milk': 'almond milk unsweetened', yogurt: 'greek yogurt plain nonfat', 'greek yogurt': 'greek yogurt plain nonfat',
  cheese: 'cheddar cheese', cheddar: 'cheddar cheese', mozzarella: 'mozzarella cheese', parmesan: 'parmesan cheese grated', feta: 'feta cheese', 'cottage cheese': 'cottage cheese 2%', creamer: 'half and half', cream: 'half and half',
  broccoli: 'broccoli cooked', carrot: 'carrots raw', spinach: 'spinach raw', lettuce: 'romaine lettuce', pepper: 'bell pepper raw', onion: 'onion raw', mushroom: 'mushrooms raw', corn: 'corn cooked', pea: 'peas cooked', pickle: 'dill pickle', guac: 'avocado', guacamole: 'avocado',
  coffee: 'coffee black', tea: 'tea unsweetened', coke: 'cola', soda: 'cola', 'diet coke': 'diet cola', oj: 'orange juice', wine: 'red wine',
  taco: 'taco beef hard shell', 'hard taco': 'taco beef hard shell', 'beef taco': 'taco beef hard shell', 'soft taco': 'taco beef soft', 'chicken taco': 'taco chicken soft', burrito: 'burrito beef bean and cheese', quesadilla: 'cheese quesadilla',
  hamburger: 'hamburger with bun', burger: 'hamburger with bun', cheeseburger: 'cheeseburger with bun', 'chicken sandwich': 'chicken sandwich crispy', pizza: 'cheese pizza', lasagna: 'lasagna with meat', chili: 'chili with beans',
  'mac and cheese': 'macaroni and cheese', 'mac n cheese': 'macaroni and cheese', donut: 'glazed doughnut', doughnut: 'glazed doughnut', cookie: 'chocolate chip cookie', muffin: 'blueberry muffin', waffle: 'waffle frozen', 'ice cream': 'vanilla ice cream', chocolate: 'dark chocolate', popcorn: 'popcorn air popped',
  peanut: 'peanuts roasted', pb: 'peanut butter', mayo: 'mayonnaise', bbq: 'barbecue sauce', 'bbq sauce': 'barbecue sauce', ranch: 'ranch dressing', syrup: 'maple syrup', whey: 'whey protein powder', protein: 'protein powder', tofu: 'tofu firm',
};
// Names that contain "and" or "with" but are one food.
const WHOLE = ['mac and cheese', 'macaroni and cheese', 'half and half', 'spaghetti and meatballs', 'spaghetti with meat sauce', 'chili with beans', 'peanut butter and jelly sandwich', 'pb and j', 'ham and cheese sandwich', 'fish and chips', 'biscuits and gravy'];
// Too general to pick a food for. Better to ask.
const TOO_GENERAL = new Set(['salad', 'cereal', 'sandwich', 'soup', 'sauce', 'dressing', 'smoothie', 'snack', 'shake', 'meat', 'fish', 'fruit', 'vegetable', 'veggie', 'bean', 'nut', 'juice', 'pie', 'cake', 'candy', 'leftover', 'food']);
// Words that don't change which food it is.
const FILLER = new Set(['of', 'the', 'some', 'my', 'fresh', 'plain', 'homemade', 'leftover', 'big']);

const wordsIn = (text) => text.toLowerCase().split(/[^\p{L}\p{N}%/]+/u).filter(Boolean).map(singular);
const keyOf = (text) => wordsIn(text).filter((w) => w !== 'and').sort().join(' ');
const NICKNAME_KEYS = new Map(Object.entries(NICKNAMES).map(([word, name]) => [keyOf(word), keyOf(name)]));
export const nicknameTargets = [...new Set(NICKNAME_KEYS.values())];

function numberFrom(word) {
  const fraction = /^([1-7])\/([2348])$/.exec(word);
  if (fraction) return fraction[1] / fraction[2];
  if (/^\d*\.?\d+$/.test(word)) return Number(word);
  return Object.hasOwn(NUMBERS, word) ? NUMBERS[word] : null;
}
const unitFrom = (word) => { const w = singular(word ?? ''); return Object.hasOwn(UNITS, w) ? UNITS[w] : null; };

// Splits the text into { typed, count, unit, size, name }. count is null if none was given.
export function splitMeal(text) {
  let clean = text.toLowerCase().replace(/[’‘]/g, "'")
    .replace(/(\d)?([½¼¾⅓⅔])/g, (_, n, f) => `${n ? `${n} ` : ''}${{ '½': '1/2', '¼': '1/4', '¾': '3/4', '⅓': '1/3', '⅔': '2/3' }[f]}`)
    .replace(/(\d+) and (?:a )?half\b/g, '$1.5').replace(/\bhalf (?:of )?an? /g, 'half ').replace(/\ban? half\b/g, 'half')
    .replace(/(\d)\s*(g|grams?|oz|lbs?|kg|cups?|tbsp|tsp)\b/g, '$1 $2').replace(/\b(fl|fluid)\.? (oz|ounces?)\b/g, 'oz');
  WHOLE.forEach((phrase, i) => { clean = clean.replaceAll(phrase, `~${i}~`); });
  return clean.split(/[,;\n]|\s[&+]\s|\.\s|\b(?:and|with|plus)\b/).map((part) => {
    const typed = part.replace(/~(\d+)~/g, (_, i) => WHOLE[i]).replace(/\b(?:for|at) (?:breakfast|lunch|dinner|a snack|snack)\b/g, '')
      .replace(/^\s*(?:for )?(?:breakfast|lunch|dinner|snack):?\s/, '').replace(/^\s*(?:i )?(?:had|ate|drank)\s/, '').replace(/\b(?:without|no)\s.*$/, '').replace(/\.$/, '').trim().replace(/\s+/g, ' ');
    let words = typed.split(' ').filter(Boolean);
    let count = null;
    let unit = null;
    const takeUnit = () => { const found = unitFrom(words[0]); if (found && words.length > 1) { unit = found; words.shift(); if (words[0] === 'of') words.shift(); } };
    const takeCount = () => {
      while (words.length > 1 && numberFrom(words[0]) !== null) {
        const n = numberFrom(words.shift());
        count = count === null ? n : count >= 1 && n < 1 ? count + n : count * n;
        if (words[0] === 'of') words.shift();
      }
    };
    takeCount();
    takeUnit();
    if (count === null) { // 'chicken 6 oz' and 'eggs x2'
      const after = /^(.*[^\d\s])\s+(?:x\s?)?(\d*\.?\d+)\s?x?(?:\s([a-z]+))?$/.exec(words.join(' '));
      if (after && (!after[3] || unitFrom(after[3]))) { words = after[1].split(' '); count = Number(after[2]); unit = unitFrom(after[3]) ?? unit; }
    }
    const size = SIZES.find((s) => words.length > 1 && words.includes(s)) ?? null;
    const name = words.filter((w) => w !== size && !FILLER.has(w)).join(' ');
    return { typed, count, unit, size, name };
  }).filter((p) => /\p{L}/u.test(p.name)).slice(0, MAX_FOODS);
}

// Finds the food. `sure` is false when it is only a likely match.
function findFood(name, basics) {
  const typed = keyOf(name);
  const exact = (key) => basics.find((b) => b.common && keyOf(b.food.name) === key);
  if (TOO_GENERAL.has(typed)) return null;
  const known = NICKNAME_KEYS.get(typed) ?? typed;
  const same = exact(known);
  if (same) return { food: same.food, sure: true };

  // Every typed word must be in the name as a whole word. The fewest extra words wins.
  const words = typed.split(' ');
  const closest = (list) => {
    let best = null;
    for (const { food } of list) {
      const has = wordsIn(food.name);
      if (!words.every((w) => has.includes(w))) continue;
      const extra = has.length - words.length;
      if (!best || extra < best.extra) best = { food, extra };
    }
    return best;
  };
  const common = closest(basics.filter((b) => b.common));
  if (common) return { food: common.food, sure: common.extra <= 1 };
  const other = closest(basics.filter((b) => !b.common && !/\b(dry|raw|unprepared|uncooked|meatless|imitation|powder|mix|seasoning)\b/i.test(b.food.name)));
  return other && other.extra <= 3 ? { food: other.food, sure: false } : null;
}

const NOT_A_PIECE = /^(cup|oz|fl|tbsp|tsp|tablespoon|teaspoon|grams|nlea|bag|package|packet|box|pint|quart|pizza|pie|cubic|cherry|head|bunch|stick|stalk|roast|serving$|1 serving)/;
const readServing = ({ label, amount }) => {
  const match = /^([\d.]+) (.*)$/.exec(label);
  return match && Number(match[1]) > 0 && { each: amount / Number(match[1]), text: match[2].toLowerCase(), label, amount };
};
const tidyGrams = (grams) => (grams < 10 ? Math.round(grams * 10) / 10 : Math.round(grams));

// Works out one serving in grams, how many, and what to call it.
function measure({ count, unit, size, name }, food) {
  const n = count ?? 1;
  const servings = food.servings.map(readServing).filter(Boolean);
  const first = food.servings[0] ?? { label: `100 ${food.unit}`, amount: 100 };
  if (GRAMS[unit]) {
    const grams = n * GRAMS[unit];
    return { grams, servings: 1, label: unit === 'g' ? `${n} g` : `${n} ${unit}, ${tidyGrams(grams)} g`, sure: true };
  }
  const named = (text) => unitFrom(text.split(/[\s,]/)[0]);
  const one = (grams, text, sure) => ({ grams, servings: n, label: `1 ${text}, ${tidyGrams(grams)} g`, sure });
  if (TEASPOONS[unit]) {
    const same = servings.find((s) => named(s.text) === unit) ?? servings.find((s) => TEASPOONS[named(s.text)]);
    if (same) return one((same.each * TEASPOONS[unit]) / TEASPOONS[named(same.text)], unit, true);
  } else if (unit && unit !== 'vague') {
    const same = servings.find((s) => named(s.text) === unit || s.text.includes(unit));
    if (same) return one(same.each, unit, true);
  } else if (!unit) {
    // A counted food, such as '2 eggs': one piece of it, never a cup or a whole package.
    const pieces = servings.filter((s) => !NOT_A_PIECE.test(s.text) && s.each <= 600);
    const piece = (size && pieces.find((s) => s.text.includes(size))) || pieces[0];
    const text = piece?.text.split(',')[0].replace(/ \(.*$/, '').replace(/^each /, '');
    const rightSize = !size || piece?.text.includes(size);
    if (piece && (count !== null || size)) return one(piece.each, size && rightSize ? size : text, rightSize);
    // Just 'apple' means one. Just 'fries' or 'bacon' could be any amount.
    if (piece?.label === first.label && !/s$/.test(name) && !/^slice/.test(piece.text)) return one(piece.each, text, true);
    // '10 almonds', from a serving such as '1 oz (23 whole kernels)'
    const listed = count !== null && servings.map((s) => ({ ...s, pieces: Number(/\((\d+) [a-z ]+\)/.exec(s.text)?.[1]) })).find((s) => s.pieces > 1);
    if (listed) return one(listed.each / listed.pieces, 'piece', true);
  }
  // Nothing says how big it is, so don't multiply a guess by a large count.
  return { grams: first.amount, servings: n > 4 ? 1 : n, label: first.label, sure: false };
}

// Reads a whole meal. Each result is { typed, name, food, sure }. `food` is ready to log,
// or null if nothing matched. Saved foods win, because they hold the user's own numbers.
export function readMeal(text, basics, saved = []) {
  return splitMeal(text).map((part) => {
    const mine = saved.find((f) => keyOf(f.name) === keyOf(part.name));
    if (mine && !part.unit && !part.size) {
      const { name, serving, calories, protein, carbs, fat } = mine;
      const servings = part.count ?? mine.servings;
      if (isValidServings(servings)) return { typed: part.typed, name: part.name, sure: true, food: { name, serving, servings, calories, protein, carbs, fat } };
    }
    const found = findFood(part.name, basics);
    if (!found) return { typed: part.typed, name: part.name, sure: false, food: null };
    let { grams, servings, label, sure } = measure(part, found.food);
    if (!isValidServings(servings)) { grams *= servings; servings = 1; label = `${tidyGrams(grams)} g`; }
    return {
      typed: part.typed, name: part.name, sure: found.sure && sure,
      food: { name: fullName(found.food).slice(0, MAX_NAME), serving: label.slice(0, MAX_SERVING).trim(), servings, ...forAmount(found.food, grams) },
    };
  });
}
