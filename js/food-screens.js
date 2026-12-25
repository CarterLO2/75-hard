// Draws the Food tab and its forms.

import * as L from './logic.js';
import * as F from './food.js';
import * as S from './food-search.js';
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

function meter(label, unit, total, target) {
  // Calories are shown whole, so what is left must be worked out from the whole number.
  const eaten = unit === 'cal' && total !== null ? Math.round(total) : total;
  const left = target === null || total === null ? null : Math.round((target - eaten) * 10) / 10;
  const note = left === null ? '' : left > 0 ? `${show(left)} ${unit} left` : left === 0 ? 'Target reached' : `${show(-left)} ${unit} over`;
  return h('div', { class: 'meter' },
    h('p', {}, label),
    h('p', { class: 'figure' }, h('strong', {}, unit === 'cal' ? whole(total) : show(total)), target === null ? unit : ` / ${target.toLocaleString()}${unit === 'g' ? ' g' : ''}`),
    target !== null && h('progress', { max: target, value: Math.min(total ?? 0, target), 'aria-label': `${label} progress` }),
    note && h('p', {}, note));
}

export function foodScreen({ state, today, date, showAll, macrosOpen, actions }) {
  const entries = F.entriesFor(state, date);
  const totals = F.dayTotals(entries);
  const targets = F.targetsFor(state, date);
  const foods = F.recentFoods(state);
  const shown = showAll ? foods : foods.slice(0, 5);
  const noProtein = totals.protein.missing;
  const arrow = (id, label, mark, to, disabled) => h('button', { type: 'button', class: 'arrow', id, 'aria-label': label, disabled, onclick: () => actions.showFoodDay(to) }, mark);

  return [
    header('Food',
      h('div', { class: 'day-nav' },
        arrow('food-previous', 'Previous day', '‹', L.addDays(date, -1), false),
        h('p', { 'aria-live': 'polite' }, date === today ? 'Today' : longDate(date)),
        arrow('food-next', 'Next day', '›', L.addDays(date, 1), date >= today)),
      h('div', { class: 'meters' },
        meter('Calories', 'cal', totals.calories.total, targets.calories),
        meter('Protein', 'g', totals.protein.total, targets.protein))),
    h('main', {},
      button('Add food', () => actions.addFood(date), 'primary', { id: 'add-food' }),
      date === today && targets.calories === null && targets.protein === null && h('section', { class: 'banner' },
        h('p', {}, 'Set daily targets to see how much you have left.'), button('Set targets', actions.changeTargets)),
      h('section', {}, h('h2', {}, date === today ? 'Eaten today' : 'Eaten this day'),
        entries.length ? h('ul', { class: 'foods' }, entries.map((e) => h('li', {},
          h('button', { type: 'button', class: 'food', id: `entry-${e.id}`, onclick: () => actions.editEntry(e.id) },
            h('span', {}, e.name, h('small', {}, [amountLabel(e), e.protein !== null && `${show(F.amountOf(e, 'protein'))} g protein`].filter(Boolean).join(' · '))),
            h('b', {}, `${whole(F.amountOf(e, 'calories'))} cal`)))))
          : h('p', { class: 'hint' }, 'Nothing logged yet.'),
        noProtein > 0 && h('p', { class: 'hint' }, `${noProtein === 1 ? '1 food has' : `${noProtein} foods have`} no protein listed, so the total may be low.`),
        entries.length > 0 && h('details', { open: macrosOpen, ontoggle: (event) => actions.keepMacrosOpen(event.currentTarget.open) },
          h('summary', {}, 'Carbs and fat'),
          ['carbs', 'fat'].map((n) => h('p', { class: 'macro' }, h('span', {}, n === 'carbs' ? 'Carbs' : 'Fat',
            totals[n].total !== null && totals[n].missing > 0 && h('small', {}, `Not listed for ${totals[n].missing}`)),
          h('b', {}, totals[n].total === null ? 'Not listed' : `${show(totals[n].total)} g`))))),
      foods.length > 0 && h('section', {}, h('h2', {}, 'My foods'),
        h('ul', { class: 'foods' }, shown.map((f) => h('li', {},
          h('button', { type: 'button', class: 'food', id: `food-${f.id}`, 'aria-label': `${f.name}, change the amount or numbers`, onclick: () => actions.addFood(date, f.id) },
            h('span', {}, f.name, h('small', {}, [amountLabel(f), numbers(f)].filter(Boolean).join(' · ')))),
          h('button', { type: 'button', class: 'chip', id: `quick-${f.id}`, 'aria-label': `Add ${f.name}`, onclick: () => actions.quickAdd(date, f.id) }, 'Add')))),
        foods.length > 5 && button(showAll ? 'Show fewer' : `Show all ${foods.length}`, actions.toggleAllFoods, '', { id: 'all-foods' }))),
  ];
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
export function foodForm({ state, item, editing, chooseAi }) {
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
  let lookedUp = false; // whether the numbers came from a search, scan or AI, not from typing
  const fields = Object.fromEntries(F.NUTRIENTS.map((n) => [n, number(n, FIELDS[n])]));
  const servingsField = h('input', { type: 'text', inputmode: 'decimal', id: 'form-servings', 'aria-label': 'Servings', autocomplete: 'off', value: text(item?.servings ?? 1) });
  const total = h('p', { class: 'total', 'aria-live': 'polite' });
  const save = h('input', { type: 'checkbox', id: 'form-save' });
  save.checked = !editing;

  const input = (n) => fields[n].querySelector('input');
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
    setServing(label);
    updateTotal();
  };
  const clearMatches = () => { searches++; matches.replaceChildren(); searchButton.disabled = false; };

  // A saved food brings its own numbers and usual amount.
  const useSaved = (food) => {
    clearMatches();
    amount.replaceChildren();
    lookedUp = false;
    name.value = chosen = food.name;
    servingsField.value = text(food.servings);
    fill(food, food.serving);
  };
  // A searched food lets you choose the serving, and the numbers follow it.
  const useFound = (food) => {
    clearMatches();
    lookedUp = true;
    name.value = chosen = S.fullName(food);
    servingsField.value = '1';
    const choices = S.servingChoices(food);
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
    amount.replaceChildren(h('label', { class: 'field' }, 'Serving size', select), typedField, h('p', { class: 'hint' }, food.source === S.USDA
      ? 'Numbers from the USDA. Change any that don’t match yours.'
      : 'Numbers from Open Food Facts, which volunteers fill in. Check them against the label.'));
    update();
  };

  const match = (title, detail, onclick) => h('button', { type: 'button', class: 'match', onclick }, title, h('small', {}, detail));
  const found = (food) => {
    const { label, amount: size } = S.servingChoices(food)[0];
    const { calories, protein } = S.forAmount(food, size);
    return match(S.fullName(food), [`${whole(calories)} cal`, protein !== null && `${show(protein)} g protein`, label].filter(Boolean).join(' · '), () => useFound(food));
  };
  const saved = () => {
    const typed = name.value.trim().toLowerCase();
    return F.matchFoods(state, name.value).filter((f) => f.name.toLowerCase() !== typed || input('calories').value === '')
      .map((f) => match(f.name, `My foods · ${numbers(f)}`, () => useSaved(f)));
  };
  const group = (title, ...items) => [h('h3', {}, title), ...items];
  const note = (message) => h('p', { class: 'hint' }, message);

  // While typing: only what is already on the phone. Nothing is sent.
  let searches = 0;
  const suggest = async () => {
    const turn = ++searches;
    searchButton.disabled = false;
    // Starting a different name means the chosen serving no longer applies.
    if (name.value.trim()[0]?.toLowerCase() !== chosen[0]?.toLowerCase()) { amount.replaceChildren(); setServing(null); chosen = ''; }
    const mine = saved();
    matches.replaceChildren(...mine);
    const basics = await S.loadBasics().catch(() => []);
    if (turn === searches) matches.replaceChildren(...mine, ...S.searchBasics(basics, name.value, 3).map(found));
  };
  // The Search button: more basic foods, plus packaged foods from the internet.
  const search = async () => {
    const query = name.value;
    if (!query.trim()) return name.focus();
    const turn = ++searches;
    name.blur(); // puts the keyboard away so the results can be seen
    searchButton.disabled = true;
    const packaged = S.searchPackaged(query).then((list) => (list.length ? list.map(found) : [note('No packaged foods found. Try the brand name, or enter it yourself below.')]),
      () => [note(navigator.onLine === false
        ? 'You’re offline, so packaged foods can’t be searched. You can still enter it yourself below.'
        : 'Packaged food search isn’t answering right now. Try again, or enter it yourself below.')]);
    const basics = S.searchBasics(await S.loadBasics().catch(() => []), query, 4).map(found);
    if (turn !== searches) return;
    const mine = saved();
    const local = [...(mine.length ? group('My foods', mine) : []), ...(basics.length ? group('Basic foods', basics) : [])].flat();
    const status = h('div', { class: 'matches', role: 'status' }, note('Searching…'));
    matches.replaceChildren(...local, h('h3', {}, 'Packaged foods'), status);
    const list = await packaged;
    if (turn !== searches) return;
    status.replaceChildren(...list);
    searchButton.disabled = false;
  };
  // The camera button: finds the exact product from its barcode.
  const scan = async () => {
    const code = await scanBarcode();
    if (!code) return;
    clearMatches();
    const turn = searches;
    // Never leave the last product's numbers under a new barcode.
    if (lookedUp) {
      lookedUp = false;
      name.value = chosen = '';
      servingsField.value = '1';
      amount.replaceChildren();
      fill({ calories: null, protein: null, carbs: null, fat: null }, null);
    }
    matches.replaceChildren(note('Looking up the barcode…'));
    let message;
    try {
      const food = await S.lookUpBarcode(code);
      if (turn !== searches) return;
      if (food) return useFound(food);
      message = `No product is listed for barcode ${code}. Enter the numbers from its label below, and it will be in My foods next time.`;
    } catch {
      message = navigator.onLine === false
        ? 'You’re offline, so the barcode can’t be looked up. Enter the numbers from the label below, or scan again later.'
        : 'Barcode lookup isn’t answering right now. Scan again, or enter the numbers from the label below.';
    }
    if (turn === searches) matches.replaceChildren(note(message));
  };
  const estimate = async () => {
    const answer = await askAi(state.settings.aiApp, chooseAi);
    if (!answer) return;
    useSaved(answer);
    lookedUp = true;
    amount.replaceChildren(note('Estimated from a photo. Portion size, oil and sauces are the likeliest to be off, so change anything that looks wrong.'));
  };
  name.addEventListener('input', suggest);
  name.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); search(); } });
  for (const el of [...F.NUTRIENTS.map(input), servingsField]) el.addEventListener('input', updateTotal);
  setServing(serving);
  updateTotal();
  S.loadBasics().catch(() => {}); // ready before the first letter is typed

  return {
    body: [
      h('div', { class: 'find' }, h('label', { class: 'field' }, 'Food', name), searchButton),
      h('div', { class: 'helpers' }, button('Scan barcode', scan, '', { id: 'form-scan' }), button('Ask an AI', estimate, '', { id: 'form-ask-ai' })),
      matches, amount,
      h('div', { class: 'pair' }, F.NUTRIENTS.map((n) => fields[n])),
      perServing,
      h('div', { class: 'servings' }, h('span', {}, 'Servings'),
        h('button', { type: 'button', class: 'chip', 'aria-label': 'Half a serving less', onclick: step(-0.5) }, '−'), servingsField,
        h('button', { type: 'button', class: 'chip', 'aria-label': 'Half a serving more', onclick: step(0.5) }, '+')),
      total,
      h('label', { class: 'tick' }, save, editing ? 'Also save these numbers to My foods' : 'Save to My foods'),
    ],
    read: () => ({ input: { name: name.value, serving, ...readNumbers() }, save: save.checked }),
  };
}

// Walks through asking an AI app about a photo. Resolves to the food from the pasted
// answer, or null. Safe to close and reopen part way: any copied answer still works.
function askAi(current, chooseAi) {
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
    say.textContent = `In ${name}, add your photo, paste the question and send it. Then copy the whole answer.`;
  };
  app.addEventListener('change', () => { showApp(); chooseAi(app.value); });
  showApp();

  const copy = async () => {
    const text = question(details.value);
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
    title: 'Ask an AI about a photo',
    body: h('ol', { class: 'ask-steps' },
      step('1. Copy the question', h('label', { class: 'field' }, 'Anything it can’t see (optional)', details), button('Copy question', copy, '', { id: 'ai-copy' }), copied),
      step('2. Ask with your photo', h('label', { class: 'field' }, 'AI app', app), open, say,
        h('p', { class: 'hint' }, 'Your photo goes to that company under your own account. This app never sees or sends it.')),
      step('3. Paste the answer', button('Paste answer', paste, '', { id: 'ai-paste' }), h('label', { class: 'field' }, 'Answer', answer))),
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
  const calories = field('calories', FIELDS.calories);
  const protein = field('protein', FIELDS.protein);
  return {
    body: [h('div', { class: 'pair' }, calories, protein), h('p', { class: 'hint' }, 'Applies from today. Leave one blank for no target.')],
    read: () => ({
      calories: F.parseNumber(calories.querySelector('input').value, 'Calories'),
      protein: F.parseNumber(protein.querySelector('input').value, 'Protein'),
    }),
  };
}
