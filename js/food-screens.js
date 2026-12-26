// Draws the Food tab and its forms.

import * as L from './logic.js';
import * as F from './food.js';
import * as S from './food-search.js';
import { aiProblem, isNamed } from './ai.js';
import { problemText } from './brands.js';
import { splitMeal, useFound as measured } from './meal.js';
import { AI_APPS, question, readAnswer } from './ask-ai.js';
import { scanBarcode } from './scanner.js';
import { h, ask, header, button, longDate } from './dom.js';

const FIELDS = { calories: 'Calories', protein: 'Protein (g)', carbs: 'Carbs (g)', fat: 'Fat (g)' };
const show = (value) => (value === null ? '–' : value.toLocaleString(undefined, { maximumFractionDigits: 1 }));
const whole = (value) => (value === null ? '–' : Math.round(value).toLocaleString());
// '1 cup, 158 g', '1.5 × 1 cup, 158 g', '1.5 servings', or nothing for one plain serving.
const amountLabel = ({ serving, servings }) => (serving ? (servings === 1 ? serving : `${show(servings)} × ${serving}`) : servings === 1 ? '' : `${show(servings)} servings`);

const numbers = (item) => {
  const parts = [`${whole(F.amountOf(item, 'calories'))} cal`];
  for (const n of ['protein', 'carbs', 'fat']) {
    if (item[n] !== null) parts.push(`${show(F.amountOf(item, n))} g ${n}`);
  }
  return parts.join(', ');
};
const match = (title, detail, onclick) => h('button', { type: 'button', class: 'match', onclick }, title, h('small', {}, detail));

// One search result: a remembered food, a basic food or a brand.
function resultButton({ mine, found, close }, choose) {
  const near = close && 'Close spelling';
  if (mine) return match(mine.name, [near, mine.starred ? '★ My foods' : 'Logged before', amountLabel(mine), numbers(mine)].filter(Boolean).join(' · '), choose);
  const { label, amount } = S.servingChoices(found)[0];
  const { calories, protein } = S.forAmount(found, amount);
  const { per100, differs } = found;
  const per = differs && `Same name, different numbers. Per 100 ${found.unit}: ${differs.map((n) => (per100[n] === null ? `${n} not listed` : n === 'calories' ? `${whole(per100[n])} cal` : `${show(per100[n])} g ${n}`)).join(', ')}`;
  const button = match(S.fullName(found), [near, `${whole(calories)} cal`, protein !== null && `${show(protein)} g protein`, label].filter(Boolean).join(' · '), choose);
  if (per) button.append(h('small', {}, per));
  return button;
}

const starButton = (starred, label, onclick, props = {}) => h('button', { type: 'button', class: 'star', 'aria-pressed': String(starred), 'aria-label': label, onclick, ...props }, icon('star'));

// Eaten so far against the target, for the top of the Food tab.
function calorieMeter(total, target) {
  const eaten = total === null ? null : Math.round(total); // shown whole, so work out what is left from that
  const left = target === null || eaten === null ? null : Math.round(target - eaten);
  return [
    h('div', { class: 'hero' },
      h('p', {}, h('strong', {}, whole(eaten)), target === null ? 'cal' : `/ ${target.toLocaleString()} cal`),
      left !== null && h('p', {}, left > 0 ? `${left.toLocaleString()} left` : left === 0 ? 'Target reached' : `${(-left).toLocaleString()} over`)),
    target !== null && h('progress', { max: target, value: Math.min(eaten ?? 0, target), 'aria-label': 'Calories progress' }),
  ];
}
const macroMeter = (label, total, target) => h('div', {},
  h('p', {}, label),
  h('p', {}, h('b', {}, whole(total)), target === null ? ' g' : ` / ${target.toLocaleString()} g`),
  target !== null && h('progress', { max: target, value: Math.min(total ?? 0, target), 'aria-label': `${label} progress` }));

// 'Egg, fried' and 'Banana' give 'Egg, banana'. A brand name keeps the whole thing.
const shortName = ({ name }) => (/^[^,]*[A-Z]{3}/.test(name) ? name : name.replace(/^(Fast foods|Restaurant|Snacks), /, '').split(',')[0]);
export const mealName = (foods) => foods.map((f, i) => (i && !/[A-Z]{2}/.test(f.name) ? shortName(f).toLowerCase() : shortName(f))).join(', ');

const SVG = 'http://www.w3.org/2000/svg';
const ICONS = {
  scan: 'M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3M8 9v6M11 9v6M14 9v6M17 9v6',
  photo: 'M4 8h3l2-3h6l2 3h3v11H4zM8.5 13a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0',
  star: 'M12 4l2.5 5.2 5.5.8-4 4 1 5.6-5-2.7-5 2.7 1-5.6-4-4 5.5-.8z',
  pen: 'M5 19l1-4L16 5l3 3L9 18zM14 7l3 3',
};
function icon(name) {
  const svg = document.createElementNS(SVG, 'svg');
  const path = document.createElementNS(SVG, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

function entryButton(e, actions) {
  return h('button', { type: 'button', class: 'food', id: `entry-${e.id}`, onclick: () => actions.editEntry(e.id) },
    h('span', {}, e.name, h('small', {}, [amountLabel(e), e.protein !== null && `${show(F.amountOf(e, 'protein'))} g protein`].filter(Boolean).join(' · '))),
    h('b', {}, `${whole(F.amountOf(e, 'calories'))} cal`));
}

function mealRow(foods, openMeals, actions) {
  const id = foods[0].meal;
  const { calories, protein } = F.dayTotals(foods);
  return h('details', { class: 'meal', open: openMeals.has(id), ontoggle: (event) => actions.keepMealOpen(id, event.currentTarget.open) },
    h('summary', { class: 'food', id: `meal-${id}` },
      h('span', {}, mealName(foods), h('small', {}, [`${foods.length} foods`, protein.total !== null && `${show(protein.total)} g protein`].filter(Boolean).join(' · '))),
      h('b', {}, `${whole(calories.total)} cal`)),
    h('ul', { class: 'foods' }, foods.map((e) => h('li', {}, entryButton(e, actions)))),
    button('Delete meal', () => actions.deleteMeal(id), 'danger', { id: `delete-meal-${id}` }));
}

// What matches the food being typed, from this phone only. Choosing one adds it by itself.
function drawSuggestions(box, state, text, pick) {
  const part = /(?:[,;&+\n]|\s(?:and|with|plus))\s*$/i.test(text) ? null : splitMeal(text).at(-1);
  if (!part || part.macros || part.name.length < 2) return box.replaceChildren();
  S.loadBasics().catch(() => []).then((basics) => {
    if (!box.isConnected || box.dataset.for !== text) return;
    box.replaceChildren(...S.searchLocal(state, basics, part.name, 4).map((result) => resultButton(result, () => pick(result, part))));
  });
}

export function foodScreen({ state, today, date, mealText, openMeals, actions }) {
  const entries = F.entriesFor(state, date);
  const totals = F.dayTotals(entries);
  const targets = F.targetsFor(state, date);
  const unlisted = F.NUTRIENTS.filter((n) => totals[n].missing > 0).map((n) => `${n} (${totals[n].missing})`);
  const arrow = (id, label, mark, to, disabled) => h('button', { type: 'button', class: 'arrow', id, 'aria-label': label, disabled, onclick: () => actions.showFoodDay(to) }, mark);
  const suggestions = h('div', { class: 'matches', id: 'meal-matches' });
  const suggest = (text) => { suggestions.dataset.for = text; drawSuggestions(suggestions, state, text, (result, part) => actions.addSuggestion(date, result, part)); };
  suggest(mealText);
  const way = (id, label, image, onclick) => h('button', { type: 'button', id, onclick }, icon(image), label);

  return [
    header('Food',
      h('div', { class: 'day-nav' },
        arrow('food-previous', 'Previous day', '‹', L.addDays(date, -1), false),
        h('p', { 'aria-live': 'polite' }, date === today ? 'Today' : longDate(date)),
        arrow('food-next', 'Next day', '›', L.addDays(date, 1), date >= today)),
      calorieMeter(totals.calories.total, targets.calories),
      h('div', { class: 'split' },
        macroMeter('Protein', totals.protein.total, targets.protein),
        macroMeter('Carbs', totals.carbs.total, targets.carbs),
        macroMeter('Fat', totals.fat.total, targets.fat))),
    h('main', {},
      h('section', {},
        h('label', { class: 'field' }, 'What did you eat?',
          h('textarea', { id: 'meal-text', rows: 2, maxlength: 500, autocomplete: 'off', placeholder: '2 eggs, protein shake (30g protein, 3g fat), banana', value: mealText, oninput: (event) => { actions.keepMealText(event.target.value); suggest(event.target.value); } })),
        suggestions,
        button('Find foods', () => actions.findFoods(date), 'primary', { id: 'find-foods' }),
        h('div', { class: 'ways' },
          way('way-scan', 'Scan', 'scan', () => actions.addFood(date, { start: 'scan' })),
          way('way-photo', 'Photo', 'photo', () => actions.addFood(date, { start: 'photo' })),
          way('way-saved', 'My foods', 'star', () => actions.showMyFoods(date)),
          way('way-manual', 'Manual', 'pen', () => actions.addFood(date)))),
      date === today && F.NUTRIENTS.every((n) => targets[n] === null) && h('section', { class: 'banner' },
        h('p', {}, 'Set daily targets to see how much you have left.'), button('Set targets', actions.changeTargets)),
      h('section', {}, h('h2', {}, date === today ? 'Eaten today' : 'Eaten this day'),
        entries.length ? h('ul', { class: 'foods' }, F.groupMeals(entries).map((foods) => h('li', {}, foods.length > 1 ? mealRow(foods, openMeals, actions) : entryButton(foods[0], actions))))
          : h('p', { class: 'hint' }, 'Nothing logged yet.'),
        unlisted.length > 0 && h('p', { class: 'hint' }, `Some foods have no number for ${unlisted.join(', ')}, so totals may be low.`))),
  ];
}

// Starred foods, most recent first. pick(what, id) is called with 'add' or 'change'.
export function myFoodsList(state, pick, star) {
  const foods = F.myFoods(state);
  if (!foods.length) return h('p', {}, 'Star a food to keep it here. Tap anything you’ve logged, then tap its star. Everything else you log still shows up when you type its name.');
  const list = h('ul', { class: 'foods' });
  const removed = new Set(); // these stay in the list until it is closed, in case it was a slip
  const draw = (query) => {
    const ids = query.trim() && new Set(F.matchFoods({ foods }, query, foods.length).map((f) => f.id));
    const shown = ids ? foods.filter((f) => ids.has(f.id)) : foods;
    list.replaceChildren(...(shown.length ? shown.map((f) => {
      const toggle = starButton(!removed.has(f.id), `Keep ${f.name} in My foods`, async () => {
        const starred = removed.has(f.id);
        if (!await star(f.id, starred)) return;
        if (starred) removed.delete(f.id); else removed.add(f.id);
        toggle.setAttribute('aria-pressed', String(starred));
      });
      return h('li', {}, toggle,
        h('button', { type: 'button', class: 'food', 'aria-label': `${f.name}, change the amount or numbers`, onclick: () => pick('change', f.id) },
          h('span', {}, f.name, h('small', {}, [amountLabel(f), numbers(f)].filter(Boolean).join(' · ')))),
        h('button', { type: 'button', class: 'chip', 'aria-label': `Add ${f.name}`, onclick: () => pick('add', f.id) }, 'Add'));
    }) : [h('li', {}, h('p', { class: 'hint' }, 'No starred food matches that.'))]));
  };
  draw('');
  return [foods.length > 6 && h('label', { class: 'field' }, 'Find a food', h('input', { type: 'text', id: 'my-foods-search', autocomplete: 'off', oninput: (event) => draw(event.target.value) })), list];
}

const AUTO_SEARCHES = 4; // for one meal, because Open Food Facts allows about 10 a minute
const SHOWN_BRANDS = 3;

// Shows what was found in a typed meal, to check before it is logged.
// edit(item, start) resolves to { food } corrected, 'remove', or null for no change.
// searchBrands(text) resolves to { results, problems }.
//
// ai: { provider, estimate(foods) }, or null with no key. pasteAi(text) resolves to a food
// from the copy and paste steps, or null.
//
// An item goes through these steps until it has a food: this phone (already done by
// readMeal), then brands, then an AI estimate. Everything the AI is needed for goes in one
// request. `item.ai` is null, 'asking', or the estimate that `item.food` came from.
export function mealCheck(found, { edit, searchBrands, ai, pasteAi }) {
  let items = found.map((item, key) => ({ ...item, key, brands: null, ai: null }));
  const status = h('p', { class: 'hint', role: 'status' });
  const list = h('ul', { class: 'foods' });
  const total = h('p', { class: 'total', 'aria-live': 'polite' });
  const update = (key, changes) => { items = items.map((i) => (i.key === key ? { ...i, ...changes } : i)); draw(); };

  const lookUp = async (item) => {
    update(item.key, { brands: 'searching' });
    const brands = await searchBrands(item.name);
    if (items.find((i) => i.key === item.key)?.brands === 'searching') update(item.key, { brands });
  };
  const estimate = async (wanted) => {
    if (!wanted.length) return;
    if (!ai) {
      const [item] = wanted;
      const food = await pasteAi(item.typed);
      if (food) update(item.key, estimated(item, { food: { ...food, source: 'ai', barcode: null }, confidence: null, assumption: '', odd: false }));
      return;
    }
    status.textContent = '';
    for (const item of wanted) update(item.key, { ai: 'asking' });
    let answers = [];
    let problem = null;
    try { answers = await ai.estimate(wanted.map((i) => i.typed)); } catch (err) { problem = err.message; }
    wanted.forEach((item, i) => {
      if (items.find((now) => now.key === item.key)?.ai !== 'asking') return; // changed by hand meanwhile
      if (!answers[i]) problem ??= 'empty';
      update(item.key, answers[i] ? estimated(item, answers[i]) : { ai: item.ai });
    });
    if (problem) status.textContent = `${aiProblem(problem, ai.provider)} You can still search or enter it yourself.`;
    clearError();
  };
  // What was typed becomes a name for it, so the same food is found without AI next time.
  const estimated = (item, answer) => ({ food: { ...answer.food, alias: item.name }, found: null, sure: true, confident: true, atLeast: false, ai: answer,
    // Loosely matching brands only get in the way of an estimate.
    brands: item.brands?.results ? { problems: [], results: item.brands.results.filter((r) => isNamed(item.name, r)) } : null });

  const choose = (item, result) => {
    const used = measured(item.part, result);
    // They picked the product, so only an amount that couldn't be worked out needs a check.
    update(item.key, { ...used, sure: used.sure || !(item.part.unit || item.part.size), atLeast: false, brands: null, ai: null });
    clearError();
  };

  const note = (item) => {
    if (item.atLeast) return `Check this one. At least this many calories: ${F.NUTRIENTS.filter((n) => item.food[n] === null).join(' and ')} not given`;
    if (item.food) return !item.sure && 'Check this one';
    if (item.ai === 'asking') return 'Estimating with AI…';
    if (item.brands === 'searching') return 'Searching brands…';
    if (item.brands?.results.length) return 'Choose a match below, or tap here to search or enter it.';
    return 'Not found. Tap to search or enter it.';
  };
  const aiNote = ({ ai: answer }) => (answer === 'asking' ? h('small', {}, 'Estimating with AI…') : answer && [
    h('small', { class: 'check-this' }, ['AI estimate', answer.confidence === 'low' && 'not very sure'].filter(Boolean).join(', ')),
    answer.assumption && h('small', {}, answer.assumption),
    answer.odd && h('small', { class: 'check-this' }, 'Check this one. Its calories don’t match its protein, carbs and fat.')]);
  const aiButton = (item) => !item.confident && item.ai !== 'asking' && item.brands !== 'searching' && button('Estimate with AI', () => estimate([item]));
  const brandRows = (item) => {
    const { brands } = item;
    if (brands === 'searching') return item.food && h('p', { class: 'hint' }, 'Searching brands…');
    if (!brands) return !item.confident && button('Search brands', () => lookUp(item));
    return [
      brands.results.slice(0, SHOWN_BRANDS).map((result) => resultButton({ found: result }, () => choose(item, result))),
      brands.results.length > SHOWN_BRANDS && button('More results', () => change(item, 'search')),
      brands.problems.length > 0 && h('p', { class: 'hint' }, problemText(brands.problems)),
    ];
  };
  function draw() {
    list.replaceChildren(...items.map((item) => {
      const extra = [brandRows(item), aiButton(item)].flat(2).filter(Boolean);
      return h('li', { class: 'checking' },
        h('button', { type: 'button', class: 'food', onclick: () => change(item) },
          item.food ? h('span', {}, item.food.name, h('small', {}, amountLabel(item.food) || '1 serving'), note(item) && h('small', { class: 'check-this' }, note(item)), aiNote(item))
            : h('span', { class: 'not-found' }, item.typed, h('small', {}, note(item))),
          h('b', {}, item.food ? `${item.atLeast ? 'at least ' : ''}${whole(F.amountOf(item.food, 'calories'))} cal ›` : '›')),
        extra.length > 0 && h('div', { class: 'matches' }, item.food && item.brands?.results?.length > 0 && h('p', { class: 'hint' }, 'Or did you mean a brand?'), extra));
    }));
    const foods = items.filter((i) => i.food);
    const sums = F.dayTotals(foods.map((i) => i.food));
    total.textContent = foods.length ? `Total: ${foods.some((i) => i.atLeast) ? 'at least ' : ''}${numbers({ ...Object.fromEntries(F.NUTRIENTS.map((n) => [n, sums[n].total])), servings: 1 })}` : '';
  }
  const clearError = () => { list.closest('form').querySelector('.error').textContent = ''; };
  const change = async (item, start) => {
    const result = await edit(item, start);
    if (!result) return;
    if (result === 'estimate') return estimate([item]);
    const at = items.findIndex((i) => i.key === item.key);
    if (result === 'remove') { items = items.filter((i) => i.key !== item.key); draw(); }
    else update(item.key, { ...result, sure: true, confident: true, atLeast: false, brands: null, ai: null });
    clearError();
    list.querySelectorAll('.food')[Math.min(at, items.length - 1)]?.focus();
  };
  draw();
  return {
    body: [h('p', { class: 'hint' }, 'Tap a food to change it.'), list, status, total],
    // AI is asked by itself only for foods with nothing found, or only brands that don't have
    // every typed word. A food that was found but needs a check keeps its numbers.
    begin: async () => {
      await Promise.all(items.filter((i) => !i.confident && i.name).slice(0, AUTO_SEARCHES).map(lookUp));
      const offline = items.some((i) => i.brands?.problems?.some(([, reason]) => reason === 'offline'));
      if (ai && !offline && list.isConnected) estimate(items.filter((i) => !i.food && !i.ai && !i.brands?.results?.some?.((r) => isNamed(i.name, r))));
    },
    read: () => {
      if (!items.length) throw new Error('Nothing left to add.');
      const missing = items.find((i) => !i.food);
      if (missing) throw new Error(`Tap “${missing.typed}” to find it or remove it.`);
      return items.map((i) => i.food);
    },
  };
}

// The one-line total on the Today screen.
export function foodLine(state, today, actions) {
  const totals = F.dayTotals(F.entriesFor(state, today));
  const targets = F.targetsFor(state, today);
  const part = (value, target, unit) => h('span', {}, h('b', {}, value), target === null ? ` ${unit}` : ` / ${target.toLocaleString()} ${unit}`);
  return h('button', { type: 'button', class: 'food-line', id: 'food-line', onclick: () => actions.showTab('food') },
    part(whole(totals.calories.total), targets.calories, 'cal'),
    part(whole(totals.protein.total), targets.protein, 'g protein'),
    h('span', { 'aria-hidden': 'true' }, '›'));
}

export function foodSummary(state, date) {
  const entries = F.entriesFor(state, date);
  if (!entries.length) return h('p', { class: 'hint' }, 'No food logged.');
  const totals = F.dayTotals(entries);
  const targets = F.targetsFor(state, date);
  const line = (label, n, unit) => h('p', { class: 'macro' }, h('span', {}, label),
    h('b', {}, totals[n].total === null ? 'Not listed' : (unit === 'cal' ? whole(totals[n].total) : show(totals[n].total)) + (targets[n] != null ? ` of ${targets[n].toLocaleString()}` : '') + ` ${unit}`));
  return h('div', {}, line('Calories', 'calories', 'cal'), line('Protein', 'protein', 'g'), line('Carbs', 'carbs', 'g'), line('Fat', 'fat', 'g'));
}

// The add and edit form. Returns { body, read }, where read() gives the values or
// throws a message to show.
//
// start: 'scan' or 'photo' opens that first, and 'search' looks up the name right away.
// lookedUp: the item's numbers came from a lookup, so they go if the name changes.
// pick: { found, usual }, a search result to start from, and the serving worked out for it.
// brands: { search(text), lookUp(code) }, the online databases. ai: as in mealCheck.
export function foodForm({ state, item, editing, chooseAi, start, brands, ai, pick, canStar = true, ...options }) {
  const text = (value) => (value === null || value === undefined ? '' : String(value));
  const number = (id, label) => h('label', { class: 'field' }, label,
    h('input', { type: 'text', inputmode: 'decimal', id: `form-${id}`, autocomplete: 'off', value: text(item?.[id]) }));

  const name = h('input', { type: 'text', id: 'form-name', autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'search', maxlength: F.MAX_NAME, value: text(item?.name) });
  const matches = h('div', { class: 'matches' });
  const searchButton = h('button', { type: 'button', class: 'button', id: 'form-search', onclick: () => search() }, 'Search');
  const amount = h('div', { class: 'amount' });
  const perServing = h('p', { class: 'hint' });
  let serving = item?.serving ?? null;
  let chosen = item?.name ?? '';
  let lookedUp = Boolean(options.lookedUp); // whether the numbers came from a search, scan or AI, not from typing
  const fields = Object.fromEntries(F.NUTRIENTS.map((n) => [n, number(n, FIELDS[n])]));
  const servingsField = h('input', { type: 'text', inputmode: 'decimal', id: 'form-servings', 'aria-label': 'Servings', autocomplete: 'off', value: text(item?.servings ?? 1) });
  const total = h('p', { class: 'total', 'aria-live': 'polite' });
  // Where the numbers came from, and what they were, to notice when they are changed by hand.
  let origin = { source: item?.source, barcode: item?.barcode ?? null };
  let alias = null; // the words that led to the food that was chosen
  let starred = item?.starred ?? (item ? F.findSaved(state, item)?.starred : false) ?? false;
  const star = h('button', { type: 'button', class: 'star wide', id: 'form-star', onclick: () => setStarred(!starred) }, icon('star'), 'Keep in My foods');
  const setStarred = (value) => { starred = value; star.setAttribute('aria-pressed', String(value)); };
  setStarred(starred);
  // The number boxes stay out of the way until there is something to type or change.
  const details = h('details', { open: !item || item.calories === undefined }, h('summary', {}, 'Calories and macros'),
    h('div', { class: 'stack' }, h('div', { class: 'pair' }, F.NUTRIENTS.map((n) => fields[n])), perServing));

  const input = (n) => fields[n].querySelector('input');
  const written = () => F.NUTRIENTS.map((n) => input(n).value.trim()).join('|');
  let filled = item ? written() : '';
  const readNumbers = () => ({
    ...Object.fromEntries(F.NUTRIENTS.map((n) => [n, F.parseNumber(input(n).value, FIELDS[n])])),
    servings: F.parseNumber(servingsField.value, 'Servings'),
  });
  const updateTotal = () => {
    let values;
    try { values = readNumbers(); } catch { values = null; }
    total.textContent = values && values.calories !== null && F.isValidServings(values.servings) ? `Total: ${numbers(values)}` : '';
  };
  const step = (by) => () => {
    let current;
    try { current = F.parseNumber(servingsField.value, 'Servings') ?? 0; } catch { current = 1; }
    const next = Math.round((current + by) * 100) / 100;
    if (F.isValidServings(next)) servingsField.value = String(next);
    updateTotal();
  };
  const setServing = (label) => {
    serving = label;
    perServing.textContent = `${label ? `Numbers are for ${label}` : 'For one serving'}. Leave anything you don’t know blank.`;
  };
  const fill = (values, label) => {
    for (const n of F.NUTRIENTS) input(n).value = text(values[n]);
    filled = written();
    setServing(label);
    updateTotal();
  };
  const clearMatches = () => { searches++; matches.replaceChildren(); searchButton.disabled = false; };

  // A saved food brings its own numbers and usual amount.
  const clearNumbers = () => {
    lookedUp = false;
    origin = { source: undefined, barcode: null };
    alias = null;
    amount.replaceChildren();
    fill({ calories: null, protein: null, carbs: null, fat: null }, null);
    details.open = true;
  };
  const useSaved = (food) => {
    clearMatches();
    amount.replaceChildren();
    lookedUp = false;
    name.value = chosen = food.name;
    origin = { source: food.source, barcode: food.barcode ?? null };
    if (food.starred !== undefined) setStarred(food.starred);
    servingsField.value = text(food.servings);
    fill(food, food.serving);
    details.open = false;
  };
  // A searched food lets you choose the serving, and the numbers follow it.
  const useFound = (food, usual) => {
    clearMatches();
    lookedUp = true;
    name.value = chosen = S.fullName(food);
    origin = { source: food.source, barcode: food.barcode ?? null };
    setStarred(F.findSaved(state, { name: chosen, barcode: food.barcode })?.starred ?? false);
    servingsField.value = text(usual?.servings ?? 1);
    const choices = [...(usual ? [usual] : []), ...S.servingChoices(food).filter((c) => c.label !== usual?.label)];
    const typed = h('input', { type: 'text', inputmode: 'decimal', id: 'form-amount', autocomplete: 'off', value: '100' });
    const typedField = h('label', { class: 'field', hidden: true }, food.unit === 'ml' ? 'Milliliters' : 'Grams', typed);
    const update = () => {
      const choice = choices[select.value];
      typedField.hidden = Boolean(choice);
      if (choice) return fill(S.forAmount(food, choice.amount), choice.label);
      let value = null;
      try { value = F.parseNumber(typed.value, 'Amount'); } catch { /* treated as blank */ }
      if (value > 0 && value <= S.MAX_AMOUNT) fill(S.forAmount(food, value), `${value} ${food.unit}`);
      else fill({ calories: null, protein: null, carbs: null, fat: null }, null);
    };
    const select = h('select', { id: 'form-serving', onchange: update }, choices.map((c, i) => h('option', { value: i }, c.label)),
      h('option', { value: 'other' }, food.unit === 'ml' ? 'Enter milliliters' : 'Enter grams'));
    typed.addEventListener('input', update);
    amount.replaceChildren(h('label', { class: 'field' }, 'Serving size', select), typedField, h('p', { class: 'hint' }, food.source !== S.PACKAGED
      ? 'Numbers from the USDA. Change any that don’t match yours.'
      : 'Numbers from Open Food Facts, which volunteers fill in. Check them against the label.'));
    update();
    details.open = food.per100.calories === null;
  };

  // `query` is what was typed, when it was a whole search and not half a word.
  const result = (query) => (found) => resultButton(found, () => {
    if (found.mine) useSaved(found.mine); else useFound(found.found);
    alias = query ?? null;
  });
  const local = async (query, limit) => S.searchLocal(state, await S.loadBasics().catch(() => []), query, limit);
  const group = (title, ...items) => [h('h3', {}, title), ...items];
  const note = (message) => h('p', { class: 'hint' }, message);

  // While typing: only what is already on the phone. Nothing is sent.
  let searches = 0;
  const suggest = async () => {
    const turn = ++searches;
    searchButton.disabled = false;
    // Starting a different name means the chosen serving no longer applies.
    if (name.value.trim()[0]?.toLowerCase() !== chosen[0]?.toLowerCase()) {
      if (lookedUp) clearNumbers();
      amount.replaceChildren();
      setServing(null);
      chosen = '';
    }
    const query = name.value;
    const results = (await local(query, 4)).filter((r) => !(r.mine && r.mine.name.toLowerCase() === query.trim().toLowerCase() && input('calories').value !== ''));
    if (turn === searches) matches.replaceChildren(...results.map(result()));
  };
  // The Search button: more from this phone, plus the brand databases.
  const search = async () => {
    const query = name.value;
    if (!query.trim()) return name.focus();
    const turn = ++searches;
    name.blur(); // puts the keyboard away so the results can be seen
    searchButton.disabled = true;
    const online = brands.search(query);
    const onPhone = await local(query, 6);
    if (turn !== searches) return;
    const status = h('div', { class: 'matches', role: 'status' }, note('Searching…'));
    matches.replaceChildren(...(onPhone.length ? group('On this phone', ...onPhone.map(result(query))) : []), h('h3', {}, 'Brands'), status);
    const { results, problems } = await online;
    if (turn !== searches) return;
    const guess = button('Estimate with AI', () => estimateTyped(query, guess));
    status.replaceChildren(...results.map((found) => result(query)({ found })),
      ...(!results.length && !problems.length ? [note('No brands found. Try the brand name, or enter it yourself below.')] : []),
      ...(problems.length ? [note(problemText(problems))] : []), guess);
    searchButton.disabled = false;
  };
  const useEstimate = (food, message, words) => {
    useSaved({ ...food, source: 'ai' });
    lookedUp = true;
    alias = words;
    amount.replaceChildren(note(message));
  };
  const estimateTyped = async (query, guess) => {
    if (!ai) {
      const food = await askAi(state.settings.aiApp, chooseAi, query);
      if (food) useEstimate(food, 'AI estimate. Change anything that looks wrong.', query);
      return;
    }
    const turn = searches;
    guess.disabled = true;
    guess.textContent = 'Estimating…';
    let problem = 'empty';
    let answer = null;
    try { [answer] = await ai.estimate([query]); } catch (err) { problem = err.message; }
    if (turn !== searches) return;
    if (answer) return useEstimate(answer.food, `AI estimate${answer.assumption ? ` (${answer.assumption})` : ''}. ${answer.odd ? 'Its calories don’t match its protein, carbs and fat. ' : ''}Change anything that looks wrong.`, query);
    guess.replaceWith(note(aiProblem(problem, ai.provider)));
  };
  // The camera button: finds the exact product from its barcode.
  const scan = async () => {
    const code = await scanBarcode();
    if (!code) return false;
    clearMatches();
    const turn = searches;
    const mine = state.foods.find((f) => f.barcode === code);
    if (mine) { useSaved(mine); return true; }
    // Never leave the last product's numbers under a new barcode.
    if (lookedUp) {
      name.value = chosen = '';
      servingsField.value = '1';
      clearNumbers();
    }
    matches.replaceChildren(note('Looking up the barcode…'));
    let message;
    try {
      const food = await brands.lookUp(code);
      if (turn !== searches) return true;
      if (food) { useFound(food); return true; }
      message = `No product is listed for barcode ${code}. Enter the numbers from its label below, and scanning it will find them next time.`;
    } catch {
      message = navigator.onLine === false
        ? 'You’re offline, so the barcode can’t be looked up. Enter the numbers from the label below, or scan again later.'
        : 'Barcode lookup isn’t answering right now. Scan again, or enter the numbers from the label below.';
    }
    if (turn === searches) { origin = { source: undefined, barcode: code }; matches.replaceChildren(note(message)); details.open = true; }
    return true;
  };
  const estimate = async () => {
    const answer = await askAi(state.settings.aiApp, chooseAi);
    if (!answer) return false;
    useSaved({ ...answer, source: 'ai' });
    lookedUp = true;
    amount.replaceChildren(note('Estimated from a photo. Portion size, oil and sauces are the likeliest to be off, so change anything that looks wrong.'));
    return true;
  };
  name.addEventListener('input', suggest);
  name.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); search(); } });
  for (const el of [...F.NUTRIENTS.map(input), servingsField]) el.addEventListener('input', updateTotal);
  setServing(serving);
  updateTotal();
  S.loadBasics().catch(() => {}); // ready before the first letter is typed
  if (pick) useFound(pick.found, pick.usual);

  return {
    body: [
      h('div', { class: 'find' }, h('label', { class: 'field' }, 'Food', name), searchButton),
      start === 'photo' ? button('Ask an AI again', estimate, '', { id: 'form-ask-ai' })
        : start && button(start === 'scan' ? 'Scan again' : 'Scan its barcode', scan, '', { id: 'form-scan' }),
      matches, amount, details,
      h('div', { class: 'servings' }, h('span', {}, 'Servings'),
        h('button', { type: 'button', class: 'chip', 'aria-label': 'Half a serving less', onclick: step(-0.5) }, '−'), servingsField,
        h('button', { type: 'button', class: 'chip', 'aria-label': 'Half a serving more', onclick: step(0.5) }, '+')),
      total,
      canStar && star,
    ],
    read: () => {
      try {
        const input = { name: name.value, serving, ...readNumbers(), barcode: origin.barcode, source: written() === filled ? origin.source : 'manual' };
        if (input.calories === null) details.open = true; // so the missing number can be seen
        if (alias) input.alias = alias;
        if (canStar) input.starred = starred;
        return input;
      } catch (err) { details.open = true; throw err; }
    },
    // Pass this to ask() as onOpen. Leaving the camera or AI steps empty-handed closes the form too.
    begin: start && (async (finish) => {
      if (start === 'search') return search();
      if (!await (start === 'scan' ? scan() : estimate())) finish(null);
    }),
  };
}

// Walks through asking an AI app about a photo, or about `meal` if it was typed. Resolves to the food from the pasted
// answer, or null. Safe to close and reopen part way: any copied answer still works.
export function askAi(current, chooseAi, meal = '') {
  const app = h('select', { id: 'ai-app' }, Object.entries(AI_APPS).map(([id, { name }]) => h('option', { value: id }, name)));
  app.value = current;
  const details = h('input', { type: 'text', id: 'ai-details', autocomplete: 'off', maxlength: 300, placeholder: 'About 2 cups, cooked in butter' });
  const copied = h('p', { class: 'hint', role: 'status' });
  const answer = h('textarea', { id: 'ai-answer', rows: 4, autocomplete: 'off', spellcheck: 'false' });
  const open = h('a', { class: 'button', id: 'ai-open', target: '_blank', rel: 'noopener noreferrer' });
  const say = h('p', {});
  const showApp = () => {
    const { name, url } = AI_APPS[app.value];
    open.href = url;
    open.textContent = `Open ${name}`;
    say.textContent = `In ${name}, ${meal ? '' : 'add your photo, '}paste the question and send it. Then copy the whole answer.`;
  };
  app.addEventListener('change', () => { showApp(); chooseAi(app.value); });
  showApp();

  const copy = async () => {
    const text = question(details.value, meal);
    try {
      await navigator.clipboard.writeText(text);
      copied.textContent = 'Copied.';
    } catch {
      copied.replaceChildren('Copying was blocked. Select this text and copy it:', h('textarea', { readonly: true, rows: 6, 'aria-label': 'Question to copy', value: text }));
    }
  };
  const paste = async () => {
    try { answer.value = await navigator.clipboard.readText(); } catch { answer.focus(); }
  };
  const step = (title, ...content) => h('li', {}, h('h3', {}, title), content);
  return ask({
    title: meal ? 'Ask an AI' : 'Ask an AI about a photo',
    body: [meal && h('p', { class: 'hint' }, 'To skip these steps, add an AI key in Settings.'), h('ol', { class: 'ask-steps' },
      step('1. Copy the question', h('label', { class: 'field' }, meal ? 'Anything else it should know (optional)' : 'Anything it can’t see (optional)', details), button('Copy question', copy, '', { id: 'ai-copy' }), copied),
      step(meal ? '2. Ask' : '2. Ask with your photo', h('label', { class: 'field' }, 'AI app', app), open, say,
        h('p', { class: 'hint' }, meal ? 'It goes to that company under your own account.' : 'Your photo goes to that company under your own account. This app never sees or sends it.')),
      step('3. Paste the answer', button('Paste answer', paste, '', { id: 'ai-paste' }), h('label', { class: 'field' }, 'Answer', answer)))],
    actions: [{ label: 'Use answer', kind: 'primary', value: () => {
      if (!answer.value.trim()) throw new Error('Paste the AI’s answer first.');
      return readAnswer(answer.value);
    } }, { label: 'Cancel' }],
    onOpen: () => {},
  });
}

export function targetsForm(current) {
  const field = (id, label) => h('label', { class: 'field' }, label,
    h('input', { type: 'text', inputmode: 'decimal', id: `target-${id}`, autocomplete: 'off', value: current[id] === null ? '' : String(current[id]) }));
  const fields = Object.fromEntries(F.NUTRIENTS.map((n) => [n, field(n, FIELDS[n])]));
  return {
    body: [h('div', { class: 'pair' }, F.NUTRIENTS.map((n) => fields[n])), h('p', { class: 'hint' }, 'Applies from today. Leave any blank for no target.')],
    read: () => Object.fromEntries(F.NUTRIENTS.map((n) => [n, F.parseNumber(fields[n].querySelector('input').value, FIELDS[n])])),
  };
}
