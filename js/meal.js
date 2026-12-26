// Turns a typed meal, such as '2 eggs, toast with butter', into foods. Pure: it only
// looks in the lists it is given, so nothing is sent anywhere and it works offline.
//
// It would rather say "not found" or "check this" than quietly pick the wrong food.

import { MAX_NAME, MAX_SERVING, NUTRIENTS, isValidAmount, isValidServings } from './food.js';
import { forAmount, fullName, vocabulary } from './food-search.js';
import { fixSpelling, isOtherCondiment, keyOf, singular, stemsIn } from './match.js';

const NUMBERS = { a: 1, an: 1, one: 1, two: 2, couple: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, dozen: 12, half: 0.5, quarter: 0.25 };
const UNITS = {
  g: 'g', gram: 'g', oz: 'oz', ounce: 'oz', lb: 'lb', pound: 'lb', kg: 'kg',
  cup: 'cup', c: 'cup', tbsp: 'tbsp', tablespoon: 'tbsp', tbs: 'tbsp', tsp: 'tsp', teaspoon: 'tsp',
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
  tuna: 'tuna canned in water', sausage: 'breakfast sausage', nugget: 'chicken nuggets', 'chicken tender': 'chicken tenders', 'chicken strip': 'chicken tenders',
  rice: 'white rice cooked', pasta: 'pasta cooked', spaghetti: 'pasta cooked', noodle: 'egg noodles cooked', oatmeal: 'oatmeal cooked with water', oat: 'oats dry',
  toast: 'white bread', bread: 'white bread', 'wheat bread': 'whole wheat bread', 'wheat toast': 'whole wheat bread', 'whole wheat toast': 'whole wheat bread', tortilla: 'flour tortilla', wrap: 'flour tortilla', bun: 'hamburger or hot dog bun', bagel: 'bagel plain',
  potato: 'potato baked with skin', 'baked potato': 'potato baked with skin', 'mashed potato': 'mashed potatoes', fry: 'french fries', 'sweet potato': 'sweet potato baked', 'black bean': 'black beans cooked', chip: 'potato chips',
  milk: 'milk 2%', 'skim milk': 'milk skim', 'fat free milk': 'milk skim', 'nonfat milk': 'milk skim', 'whole milk': 'milk whole', 'almond milk': 'almond milk unsweetened', yogurt: 'greek yogurt plain nonfat', 'greek yogurt': 'greek yogurt plain nonfat',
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

// The nearest thing in the list, but not the same thing. Always marked to check.
const CLOSE_TO = {
  'jasmine rice': 'white rice cooked', 'basmati rice': 'white rice cooked', ramen: 'ramen noodles dry', 'ramen noodle': 'ramen noodles dry', 'instant ramen': 'ramen noodles dry',
  'turkey sandwich': 'turkey sub', 'ham sandwich': 'ham sub', 'tuna sandwich': 'tuna sub', 'blt': 'BLT sub', 'blt sandwich': 'BLT sub', 'meatball sandwich': 'meatball sub', 'cheesesteak': 'steak and cheese sub',
  'protein shake': 'SlimFast high protein shake', milkshake: 'vanilla milkshake',
};
const keys = (names) => new Map(Object.entries(names).map(([word, name]) => [keyOf(word), keyOf(name)]));
const NICKNAME_KEYS = keys(NICKNAMES);
const CLOSE_KEYS = keys(CLOSE_TO);
export const nicknameTargets = [...new Set([...NICKNAME_KEYS.values(), ...CLOSE_KEYS.values()])];

function numberFrom(word) {
  const fraction = /^([1-7])\/([2348])$/.exec(word);
  if (fraction) return fraction[1] / fraction[2];
  if (/^\d*\.?\d+$/.test(word)) return Number(word);
  return Object.hasOwn(NUMBERS, word) ? NUMBERS[word] : null;
}
const unitFrom = (word) => { const w = singular(word ?? ''); return Object.hasOwn(UNITS, w) ? UNITS[w] : null; };

// ---------- Typed macros ----------
//
// 'protein shake (80g protein, 10g fat)' or 'shake 80p 10f 0c'. These are taken out before
// the text is split into foods, because they have commas and 'and' of their own.

const MACRO_WORD = { p: 'protein', c: 'carbs', f: 'fat', k: 'calories' }; // by first letter, and 'cal' below
const macroOf = (word) => (/^k?cal/.test(word) ? 'calories' : MACRO_WORD[word[0]]);
const NUM = '(\\d+(?:\\.\\d+)?|\\.\\d+)';
const WORD = '(protein|prot|carbohydrates?|carbs?|fats?|k?cals?|calories)\\b';
// '30g protein powder' and 'fat free milk' are foods.
const FOOD_AFTER = '(?<!fat|cal|calories|carbs?)(?![\\s-]*(?:powder|bars?|shakes?|cookies?|chips?|pancakes?|waffles?|drinks?|yog\\w*|pudding|cereal|balls?|ice|water|oats?|coffee|smoothies?|muffins?|bread|bagels?|pasta|crisps?|puffs?)\\b)|(?<=fat|carbs?|cals?|calories|carbohydrates?)(?![\\s-]*free\\b)';
const TOKEN = `(?:${NUM}\\s*(?:(?:g|grams?)\\s*(?:of\\s+)?)?${WORD}(?:${FOOD_AFTER})|${NUM}g?([pcf])\\b)`;
const LABEL_FIRST = `${WORD}\\s*[:=]?\\s*${NUM}\\s*(?:g|grams?)?\\b`;
const RUN = new RegExp(`(?<![\\d.])${TOKEN}(?:[\\s,/;&+|]*(?:and\\s+)?${TOKEN})*`, 'g');
const ONLY_FILLER = /^(?:[\s,/;&+|.:-]|\b(?:and|each|per|a|one|serving|item|about)\b)*$/;

function readTokens(text) {
  const macros = {};
  const take = (source, order) => text.replace(new RegExp(source, 'g'), (all, ...found) => {
    const [amount, word] = order(found);
    macros[macroOf(word)] = Number(amount);
    return ' ';
  });
  const rest = take(TOKEN, ([a, w, a2, w2]) => [a ?? a2, w ?? w2]);
  if (Object.keys(macros).length && ONLY_FILLER.test(rest)) return macros;
  for (const key of Object.keys(macros)) delete macros[key];
  return ONLY_FILLER.test(take(LABEL_FIRST, ([w, a]) => [a, w])) && Object.keys(macros).length ? macros : null;
}

// Replaces each group of macros with a marker, so splitting leaves it with its food.
function takeMacros(text) {
  const groups = [];
  const mark = (macros) => ` ~m${groups.push(macros) - 1}~ `;
  const clean = text.replace(/[([]([^)\]]*)(?:[)\]]|$)/g, (all, inside) => {
    const macros = readTokens(inside);
    return macros ? mark(macros) : ` ${inside} `;
  }).replace(RUN, (run, ...rest) => {
    const whole = rest.at(-1);
    const at = rest.at(-2);
    const macros = readTokens(run);
    if (!macros) return run;
    if (Object.keys(macros).length === 1) {
      // One number alone could be a food, such as '30g protein' or '100 cal pack of almonds'.
      const before = /(?:^|[,;\n]|\s(?:and|plus|&|\+)\s)([^,;\n]*)$/.exec(whole.slice(0, at))?.[1] ?? '';
      const ends = /^\s*(?:$|[,;\n.]|~m|(?:and|with|plus|&|\+)\s)/.test(whole.slice(at + run.length));
      if (!ends || !/\d\s*(?:g|k?cal)/.test(run) || (macros.calories === undefined && !/\p{L}/u.test(before))) return run;
    }
    return mark(macros);
  });
  return { clean, groups };
}

// The food for typed macros. Calories are worked out unless they were typed too.
// atLeast: some macros weren't given, so the calories are a minimum.
function macroFood({ count, unit, label }, given) {
  const one = count > 1 ? label.replace(/\p{L}+$/u, singular) : label;
  const { protein = null, carbs = null, fat = null } = given;
  const known = given.calories !== undefined;
  const calories = known ? given.calories : Math.round((protein ?? 0) * 4 + (carbs ?? 0) * 4 + (fat ?? 0) * 9);
  const values = { calories, protein, carbs, fat };
  if (NUTRIENTS.some((n) => values[n] !== null && !isValidAmount(values[n], n))) return null;
  const weighed = Boolean(GRAMS[unit]); // '6 oz chicken (280 cal)' is for all of it
  const servings = weighed || !isValidServings(count ?? 1) ? 1 : count ?? 1;
  return {
    food: { name: (one ? one[0].toUpperCase() + one.slice(1) : 'Quick add').slice(0, MAX_NAME).trim(), serving: weighed ? `${count ?? 1} ${unit}` : unit && unit !== 'vague' ? `1 ${unit}` : null, servings, ...values, source: 'manual' },
    atLeast: !known && [protein, carbs, fat].includes(null),
  };
}

// ---------- Splitting ----------

// Splits the text into { typed, count, unit, size, name, label, macros }. count is null if
// none was given. label is the name as typed, and macros is null unless some were typed.
export function splitMeal(text) {
  const taken = takeMacros(text.toLowerCase().replace(/[’‘]/g, "'"));
  let clean = taken.clean
    .replace(/(\d)?([½¼¾⅓⅔])/g, (_, n, f) => `${n ? `${n} ` : ''}${{ '½': '1/2', '¼': '1/4', '¾': '3/4', '⅓': '1/3', '⅔': '2/3' }[f]}`)
    .replace(/(\d+) and (?:a )?half\b/g, '$1.5').replace(/\bhalf (?:of )?an? /g, 'half ').replace(/\ban? half\b/g, 'half')
    .replace(/(\d)\s*(g|grams?|oz|lbs?|kg|cups?|c|tbsp|tsp)\b/g, '$1 $2').replace(/\b(fl|fluid)\.? (oz|ounces?)\b/g, 'oz');
  WHOLE.forEach((phrase, i) => { clean = clean.replaceAll(phrase, `~${i}~`); });
  const pieces = [];
  for (const piece of clean.split(/[,;\n]|\s[&+]\s|\.\s|\b(?:and|with|plus)\b/)) {
    const macros = taken.groups[/~m(\d+)~/.exec(piece)?.[1]] ?? null;
    const part = piece.replace(/~m\d+~/g, ' ');
    const last = pieces.at(-1);
    // 'protein shake, 80g protein 10g fat': numbers on their own belong to the food before them.
    if (macros && !/\p{L}/u.test(part) && last && !last.macros) last.macros = macros;
    else if (part.trim() || macros) pieces.push({ part, macros });
  }
  return pieces.map(({ part, macros }) => {
    const typed = part.replace(/~(\d+)~/g, (_, i) => WHOLE[i]).replace(/\b(?:for|at) (?:breakfast|lunch|dinner|a snack|snack)\b/g, '')
      .replace(/^\s*(?:for )?(?:breakfast|lunch|dinner|snack)(?::|\s(?=\d))\s*/, '').replace(/^\s*(?:i )?(?:had|ate|drank)\s/, '').replace(/\b(?:without|no)\s.*$/, '').replace(/\.$/, '').trim().replace(/\s+/g, ' ');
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
    return { typed, count, unit, size, name, label: words.join(' '), macros };
  }).filter((p) => p.macros || /\p{L}/u.test(p.name)).slice(0, MAX_FOODS);
}

// The text without its last food, for when that one was added by itself.
export function dropLast(text) {
  const parts = splitMeal(text).length;
  for (let i = text.length; i > 0 && parts > 1; i--) {
    const rest = text.slice(0, i).replace(/(?:[,;&+\s]|\b(?:and|with|plus))+$/i, '');
    if (rest.length < i && splitMeal(rest).length === parts - 1) return rest;
  }
  return '';
}

// ---------- Finding ----------

// Finds the food in the library, then the basic foods. Returns { mine } or { found },
// plus confident: false when it is only likely to be the right food.
function findFood(name, basics, library) {
  const known = () => {
    const words = new Map([...vocabulary(basics), ...[...NICKNAME_KEYS.keys(), ...CLOSE_KEYS.keys()].flatMap((k) => k.split(' ').map((w) => [w, true]))]);
    for (const f of library) for (const w of stemsIn([f.name, ...f.aliases].join(' '))) words.set(w, true);
    return words;
  };
  const lookUp = (typed) => {
    const mine = library.find((f) => keyOf(f.name) === typed) ?? library.find((f) => f.aliases.some((a) => keyOf(a) === typed));
    if (mine) return { mine, confident: true };
    if (TOO_GENERAL.has(typed)) return null;
    const exact = (key) => basics.find((b) => b.common && keyOf(b.food.name) === key)?.food;
    const same = exact(NICKNAME_KEYS.get(typed) ?? typed);
    if (same) return { found: same, confident: true };
    if (CLOSE_KEYS.has(typed)) return { found: exact(CLOSE_KEYS.get(typed)), confident: false };

    // Every typed word must be in the name as a whole word. The fewest extra words wins.
    const words = typed.split(' ');
    const closest = (list, nameOf, stemsOf) => {
      let best = null;
      for (const item of list) {
        const has = stemsOf(item);
        if (!words.every((w) => has.includes(w)) || isOtherCondiment(nameOf(item), words)) continue;
        const extra = has.length - words.length;
        if (!best || extra < best.extra) best = { item, extra };
      }
      return best;
    };
    const saved = closest(library, (f) => f.name, (f) => stemsIn(f.name));
    if (saved && saved.extra <= 3) return { mine: saved.item, confident: false };
    const inBasics = (list) => closest(list, (b) => b.food.name, (b) => b.stems);
    const common = inBasics(basics.filter((b) => b.common));
    if (common) return { found: common.item.food, confident: common.extra <= 1 };
    const other = inBasics(basics.filter((b) => !b.common && !/\b(dry|raw|unprepared|uncooked|meatless|imitation|powder|mix|seasoning)\b/i.test(b.food.name)));
    return other && other.extra <= 3 ? { found: other.item.food, confident: false } : null;
  };
  const typed = keyOf(name);
  const result = typed && lookUp(typed);
  if (result) return result;
  const fixed = fixSpelling(typed.split(' '), known());
  const guess = fixed && lookUp(keyOf(fixed.join(' ')));
  return guess ? { ...guess, confident: false } : null;
}

// A remembered food in the shape searches use, if its serving says what it weighs.
export function fromLibrary({ name, serving, source, barcode, ...values }) {
  const [, amount, unit] = /([\d.]+) ?(g|ml)\b\)?$/.exec(serving ?? '') ?? [];
  if (!(amount > 0)) return null;
  const per100 = Object.fromEntries(NUTRIENTS.map((n) => [n, values[n] === null ? null : (values[n] / amount) * 100]));
  return { name, brand: '', source, barcode, unit, per100, servings: [{ label: serving, amount: Number(amount) }] };
}

const NOT_A_PIECE = /^(cups?|oz|fl|tbsp|tsp|tablespoons?|teaspoons?|grams|nlea|bag|package|packet|box|pint|quart|pizza|pie|cubic|cherry|head|bunch|stick|stalk|roast|serving|portion|g|ml)\b/;
const readServing = ({ label, amount }) => {
  if (/^\d+ inch/.test(label)) return { each: amount, text: label.toLowerCase().replace(' ', '-'), label, amount }; // '6 inch sub' is one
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
  const one = (grams, text, sure) => ({ grams, servings: n, label: `1 ${text}, ${tidyGrams(grams)} ${food.unit}`, sure });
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
    if (piece?.label === first.label && piece.each === piece.amount && !/s$/.test(name) && !/^slice/.test(piece.text)) return { grams: piece.amount, servings: 1, label: piece.label, sure: true };
    // '10 almonds', from a serving such as '1 oz (23 whole kernels)'
    const listed = count !== null && servings.map((s) => ({ ...s, pieces: Number(/\((\d+) [a-z ]+\)/.exec(s.text)?.[1]) })).find((s) => s.pieces > 1);
    if (listed) return one(listed.each / listed.pieces, 'piece', true);
  }
  // Nothing says how big it is, so don't multiply a guess by a large count.
  return { grams: first.amount, servings: n > 4 ? 1 : n, label: first.label, sure: false };
}

// The amount someone typed, of a food from a search. Returns what a checked item needs:
// { food, sure, found, usual }, where `usual` is the serving that was worked out.
export function useFound(part, found, confident = true) {
  let { grams, servings, label, sure } = measure(part, found);
  if (!isValidServings(servings)) { grams *= servings; servings = 1; label = `${tidyGrams(grams)} ${found.unit}`; }
  const serving = label.slice(0, MAX_SERVING).trim();
  return {
    food: { name: fullName(found).slice(0, MAX_NAME).trim(), serving, servings, ...forAmount(found, grams), source: found.source, barcode: found.barcode ?? null, alias: part.name },
    sure: confident && sure, confident, found, usual: { label: serving, amount: grams, servings },
  };
}

// The same for a remembered food. With no amount typed, it is the same amount as last time.
export function useMine(part, mine, confident = true) {
  const { name, serving, calories, protein, carbs, fat, source, barcode } = mine;
  const weighed = fromLibrary(mine);
  if (part.unit && weighed) {
    const scaled = useFound(part, weighed, confident);
    if (scaled.sure || !confident) return { ...scaled, food: { ...scaled.food, name } };
  }
  const servings = isValidServings(part.count) ? part.count : mine.servings;
  // '2 chicken' when the last serving was '6 oz' doesn't say how much.
  const clear = part.count === null ? !part.unit && !part.size
    : (!part.unit || unitFrom((serving ?? '').split(' ')[1]) === part.unit) && !/^[\d.]+ (g|ml|oz|lb|kg)\b/.test(serving ?? '') && (!part.size || (serving ?? '').includes(part.size));
  return { food: { name, serving, servings, calories, protein, carbs, fat, source, barcode, alias: part.name }, sure: confident && clear, confident };
}

// Reads a whole meal. Each result is { typed, name, part, food, sure, confident, atLeast }.
// `food` is ready to log, or null if nothing matched. `library` is the remembered foods,
// best first. They win, because they hold the user's own numbers.
export function readMeal(text, basics, library = []) {
  return splitMeal(text).map((part) => {
    const item = { typed: part.typed || 'those numbers', name: part.name, part, food: null, sure: false, confident: false, atLeast: false };
    if (part.macros) {
      const own = macroFood(part, part.macros);
      return own ? { ...item, ...own, sure: !own.atLeast, confident: true } : item;
    }
    const match = findFood(part.name, basics, library);
    if (!match) return item;
    return { ...item, ...(match.mine ? useMine(part, match.mine, match.confident) : useFound(part, match.found, match.confident)) };
  });
}
