// Searching brand databases online: Open Food Facts and USDA FoodData Central, together.
// Only the typed words or a barcode number are sent, plus the USDA key. Results have the
// shape described in food-search.js.

import { MAX_NAME, MAX_SERVING, NUTRIENTS } from './food.js';
import { MAX_AMOUNT, PACKAGED, USDA, cut, packagedBarcodeUrl, packagedUrl, readPackaged, readScanned, tidy } from './food-search.js';
import { barcodeForms, tidyBarcode } from './barcode.js';
import { keyOf, stemsIn } from './match.js';

const USDA_URL = 'https://api.nal.usda.gov/fdc/v1/foods/search';
export const SHARED_KEY = 'DEMO_KEY'; // USDA's public key for trying it out, with a low limit
export const isUsdaKey = (key) => /^[A-Za-z0-9_-]{20,80}$/.test(key);

// ---------- Reading USDA branded foods ----------

const NUTRIENT_IDS = { calories: 1008, protein: 1003, carbs: 1005, fat: 1004 };
const MOST = { calories: 950, protein: 100, carbs: 100, fat: 100 }; // per 100 g
const UNITS = { g: 'g', grm: 'g', ml: 'ml', mlt: 'ml' }; // others, such as 'MG' on a candy bar, are mistakes

// Names come in capitals, sometimes with the flavor twice: 'PROTEIN BAR, MIXED BERRY, MIXED BERRY'.
const calm = (text) => (/\p{Ll}/u.test(text) ? text : text.toLowerCase());
const title = (text) => calm(text).replace(/(^|[\s(&-])(\p{Ll})/gu, (_, before, letter) => before + letter.toUpperCase());
function usdaName(description) {
  const said = new Set();
  const parts = tidy(description).split(/[,;] ?/).filter((part) => {
    const fresh = stemsIn(part).filter((w) => !said.has(w));
    fresh.forEach((w) => said.add(w));
    return fresh.length > 0;
  });
  const name = calm(parts.join(', '));
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function readUsdaFood(food) {
  const value = (n) => {
    const found = food.foodNutrients?.find((x) => x.nutrientId === NUTRIENT_IDS[n]);
    return found && typeof found.value === 'number' && found.value >= 0 && found.value <= MOST[n] && (n !== 'calories' || /^kcal$/i.test(found.unitName)) ? found.value : null;
  };
  const name = usdaName(food.description);
  const brand = title(tidy(food.brandName || food.brandOwner).replace(/,? (inc|llc|l\.p|corp|co|company)\.?$/i, ''));
  const unit = UNITS[String(food.servingSizeUnit).toLowerCase()];
  const amount = Math.round(Number(food.servingSize) * 10) / 10;
  const servings = [];
  if (unit && amount >= 1 && amount <= MAX_AMOUNT) {
    const household = tidy(food.householdServingFullText).toLowerCase().replace(/ g$/, '');
    const usable = /^[\d./ ]+ ?[a-z]/.test(household) && !/onz|oza|\d ?(g|ml)\b/.test(household);
    servings.push({ amount, label: cut(`${usable ? `${household}, ` : ''}${amount} ${unit}`, MAX_SERVING) });
  }
  const repeats = brand && name.toLowerCase().includes(brand.toLowerCase().split(' ')[0]);
  return {
    name: cut(name, MAX_NAME), brand: repeats ? '' : brand, source: USDA, unit: unit ?? 'g', servings,
    per100: Object.fromEntries(NUTRIENTS.map((n) => [n, value(n)])),
    barcode: tidyBarcode(food.gtinUpc), updated: Date.parse(food.publishedDate) || 0,
  };
}

export function readUsda(data) {
  if (!Array.isArray(data?.foods)) throw new Error('unexpected answer');
  return data.foods.map(readUsdaFood).filter((food) => food.name);
}

// ---------- Merging ----------

const known = (food) => NUTRIENTS.filter((n) => food.per100[n] !== null).length;
const isComplete = (food) => known(food) === NUTRIENTS.length && food.servings.length > 0;
const better = (a, b) => (isComplete(b) - isComplete(a)) || (b.updated - a.updated) || (known(b) - known(a));

// One product from two records: the newest complete one, with its gaps filled from the other.
function join(a, b) {
  const [main, other] = [a, b].sort(better);
  if (main.unit !== other.unit) return main; // per 100 g and per 100 ml can't be mixed
  return {
    ...main, barcode: main.barcode ?? other.barcode, servings: main.servings.length ? main.servings : other.servings,
    per100: Object.fromEntries(NUTRIENTS.map((n) => [n, main.per100[n] ?? other.per100[n]])),
  };
}

// The brand can be its own field or part of the name, so both are compared together.
const nameKey = (food) => keyOf(`${food.brand} ${food.name}`);

// Whether two sets of numbers per 100 g could come from the same label. Labels round to
// 10 calories and 1 g for each serving, which grows when a small serving is scaled up.
function sameNumbers(a, b) {
  if (a.unit !== b.unit) return false;
  const scale = 100 / Math.min(100, a.servings[0]?.amount ?? 100, b.servings[0]?.amount ?? 100);
  return NUTRIENTS.every((n) => {
    const [x, y] = [a.per100[n], b.per100[n]];
    return x === null || y === null ? x === y : Math.abs(x - y) <= Math.min(n === 'calories' ? 10 * scale : scale, Math.max(2, 0.15 * Math.max(x, y))) + 0.05;
  });
}

// Far fewer calories than the protein, carbs and fat add up to is a typing mistake.
const isNonsense = ({ calories, protein, carbs, fat }) => 4 * (protein ?? 0) + 4 * (carbs ?? 0) + 9 * (fat ?? 0) > calories * 2 + 50;

// Merges lists of results, best first. The same barcode is one product. Otherwise the brand,
// name and numbers must all match. Ones that share only a name are kept, and get `differs`,
// the nutrients that aren't the same.
export function mergeResults(lists, limit = 12) {
  const turns = Math.max(0, ...lists.map((l) => l.length));
  const all = Array.from({ length: turns }, (_, i) => lists.map((l) => l[i]).filter(Boolean)).flat();
  let merged = [];
  const add = (food, same) => {
    const at = merged.findIndex((m) => same(m, food));
    if (at < 0) merged.push(food); else merged[at] = join(merged[at], food);
  };
  for (const food of all) add(food, (a, b) => a.barcode !== null && a.barcode === b.barcode);
  const products = merged.filter((f) => f.per100.calories !== null && !isNonsense(f.per100));
  merged = [];
  for (const food of products) add(food, (a, b) => nameKey(a) === nameKey(b) && sameNumbers(a, b));

  return merged.sort((a, b) => b.servings.length - a.servings.length).slice(0, limit).map((food, _, shown) => {
    const twins = shown.filter((f) => f !== food && nameKey(f) === nameKey(food));
    const differs = NUTRIENTS.filter((n) => twins.some((t) => (t.per100[n] === null) !== (food.per100[n] === null) || Math.abs(t.per100[n] - food.per100[n]) > (n === 'calories' ? 5 : 0.5)));
    return differs.length ? { ...food, differs } : food;
  });
}

// ---------- Asking ----------

// Problems are Errors whose message is one of: offline, limit, key, down.
async function getJson(url, { headers, accept = (r) => r.ok } = {}) {
  if (globalThis.navigator?.onLine === false) throw new Error('offline');
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 12000);
  try {
    const response = await fetch(url, { headers, signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!accept(response)) throw new Error(response.status === 429 ? 'limit' : headers && [401, 403].includes(response.status) ? 'key' : 'down');
    return await response.json();
  } catch (err) {
    throw ['limit', 'key'].includes(err.message) ? err : new Error('down');
  } finally { clearTimeout(timer); }
}

// Open Food Facts allows about 10 searches a minute, so stop just short of that.
export function makeLimiter(most, ms, clock = Date.now) {
  let times = [];
  return () => {
    times = times.filter((t) => clock() - t < ms);
    if (times.length >= most) throw new Error('limit');
    times.push(clock());
  };
}
const packagedTurn = makeLimiter(9, 60000);

// The USDA key goes in a header, never in the address. This service's own `X-Api-Key` header
// is refused by browsers, but it also takes the key as a sign-in name.
const askUsda = (params, key) => getJson(`${USDA_URL}?${new URLSearchParams({ dataType: 'Branded', ...params })}`, { headers: { Authorization: `Basic ${btoa(`${key ?? SHARED_KEY}:`)}` } });

// Answers are kept until the app closes. Failures aren't, so they can be tried again.
const answers = new Map();
function remember(name, ask) {
  if (!answers.has(name)) answers.set(name, ask().catch((err) => { answers.delete(name); throw err; }));
  return answers.get(name);
}

// Asks both at once. Returns { results, problems }: one working database is enough for
// results, and problems lists [source, reason] for any that failed.
export async function combine(sources) {
  const names = Object.keys(sources);
  const done = await Promise.allSettled(names.map((name) => sources[name]()));
  return {
    results: mergeResults(done.filter((d) => d.status === 'fulfilled').map((d) => d.value)),
    problems: done.flatMap((d, i) => (d.status === 'rejected' ? [[names[i], d.reason.message]] : [])),
  };
}

// Never call this while the user is typing.
export async function searchBrands(text, key) {
  const query = keyOf(text);
  const url = packagedUrl(text);
  if (!query || !url) return { results: [], problems: [] };
  return combine({
    [PACKAGED]: () => remember(`off ${query}`, async () => { packagedTurn(); return readPackaged(await getJson(url)); }),
    [USDA]: () => remember(`usda ${query}`, async () => readUsda(await askUsda({ query: tidy(text.replace(/[^\p{L}\p{N}%' ]+/gu, ' ')).slice(0, 80), requireAllWords: 'true', pageSize: '30' }, key))),
  });
}

// Finds a product by barcode: Open Food Facts first, then the USDA if it isn't there or has
// numbers missing. Resolves to a food or null, or throws if neither could answer for certain.
export async function lookUpBarcode(code, key, ask = { off: scanPackaged, usda: scanUsda }) {
  let problem = null;
  const attempt = async (fn) => { try { return await fn(code, key); } catch (err) { problem ??= err; return null; } };
  const first = await attempt(ask.off);
  if (first && known(first) === NUTRIENTS.length) return first;
  const second = await attempt(ask.usda);
  const food = first && second ? join(first, second) : first ?? second;
  if (!food && problem) throw problem;
  return food;
}
// Open Food Facts answers 404 for a product it doesn't have.
const scanPackaged = async (code) => {
  const food = readScanned(await getJson(packagedBarcodeUrl(code), { accept: (r) => r.ok || r.status === 404 }));
  return food && { ...food, barcode: code };
};
const scanUsda = async (code, key) => readUsda(await askUsda({ query: barcodeForms(code).join(' '), pageSize: '20' }, key)).filter((f) => f.barcode === code).sort(better)[0] ?? null;

// Checks a new key with one small search. Throws 'key' if it was refused.
export const testUsdaKey = (key) => askUsda({ query: 'oats', pageSize: '1' }, key);

export function problemText(problems) {
  const reasons = problems.map(([, reason]) => reason);
  if (reasons.includes('offline')) return 'You’re offline, so brands can’t be searched. You can still enter it yourself.';
  const text = { limit: 'has reached its search limit for now', key: 'didn’t accept your key. Check it in Settings', down: 'isn’t answering right now' };
  return problems.map(([source, reason]) => `${source === USDA ? 'The USDA database' : 'Open Food Facts'} ${text[reason] ?? text.down}.`).join(' ');
}
