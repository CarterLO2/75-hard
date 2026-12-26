// Comparing food names: plurals, spelling variants and typos. Pure, with no lists of foods.

const SKIP = new Set(['and', 'with', 'of', 'the', 'a', 'in']);
// Different spellings of the same word. The right side is the one used for comparing.
const VARIANTS = {
  yoghurt: 'yogurt', yogourt: 'yogurt', yoghourt: 'yogurt', donut: 'doughnut', catsup: 'ketchup', omelette: 'omelet',
  bbq: 'barbecue', barbeque: 'barbecue', chilli: 'chili', chile: 'chili', hummous: 'hummus', houmous: 'hummus', houmou: 'hummus', tumeric: 'turmeric',
  wholemeal: 'wholewheat', fibre: 'fiber', flavour: 'flavor', flavoured: 'flavored', parmesean: 'parmesan', prawn: 'shrimp', aubergine: 'eggplant', courgette: 'zucchini',
};

export const singular = (word) => {
  if (word.length < 4 || !word.endsWith('s') || word.endsWith('ss')) return word;
  return word.endsWith('ies') ? `${word.slice(0, -3)}y` : word.endsWith('oes') ? word.slice(0, -2) : word.slice(0, -1);
};
// The form of a word used for comparing.
export const stem = (word) => {
  const one = singular(word);
  return Object.hasOwn(VARIANTS, one) ? VARIANTS[one] : one;
};
export const wordsIn = (text) => text.toLowerCase().split(/[^\p{L}\p{N}%]+/u).filter((w) => w && !SKIP.has(w));
export const stemsIn = (text) => wordsIn(text).map(stem);
// The same for the same words in any order.
export const keyOf = (text) => [...new Set(stemsIn(text))].sort().join(' ');

// Whether a word in a name starts with what was typed.
export const starts = (word, typed) => word.startsWith(typed) || stem(word).startsWith(stem(typed));

// How many letters are wrong, missing, extra or swapped with a neighbor. Stops counting past `max`.
export function distance(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before = [];
  let last = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
    }
    if (Math.min(...row) > max) return max + 1;
    before = last;
    last = row;
  }
  return Math.min(last[b.length], max + 1);
}

// Short words are too easy to turn into other words, so they must be spelled right.
const allowed = (word) => (word.length < 5 || /\d/.test(word) ? 0 : word.length < 8 ? 1 : 2);

// Corrects misspelled words using `known`, a Map of word to true if it is an everyday one.
// Returns null when nothing was wrong, or when a word can't be recognized.
// halfTyped: the last word may still be being typed, so the start of a word is fine too.
export function fixSpelling(typed, known, halfTyped = false) {
  let changed = false;
  const fixed = typed.map((word, i) => {
    if (known.has(word)) return word;
    if (halfTyped && i === typed.length - 1) for (const k of known.keys()) if (k.startsWith(word)) return word;
    const max = allowed(word);
    let best = null;
    if (max) {
      for (const [k, common] of known) {
        if (k[0] !== word[0] || k.length < 4) continue;
        const wrong = distance(word, k, max);
        const score = wrong * 2 - (common ? 1 : 0); // an everyday word wins a tie
        if (wrong <= max && (!best || score < best.score)) best = { k, score };
      }
    }
    if (best) changed = true;
    return best?.k;
  });
  return changed && fixed.every(Boolean) ? fixed : null;
}

// Dressings, sauces and seasonings are never a match for a dish, such as 'caesar salad'.
const CONDIMENTS = ['dressing', 'sauce', 'seasoning', 'gravy', 'dip', 'spread', 'marinade'];
export function isOtherCondiment(name, typedStems) {
  const main = stemsIn(name.replace(/,? with .*$/i, ''));
  return CONDIMENTS.some((c) => main.includes(c)) && !CONDIMENTS.some((c) => typedStems.includes(c));
}
