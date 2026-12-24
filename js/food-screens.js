// Draws the Food tab and its forms.

import * as L from './logic.js';
import * as F from './food.js';
import { h, header, button, longDate } from './dom.js';

const FIELDS = { calories: 'Calories', protein: 'Protein (g)', carbs: 'Carbs (g)', fat: 'Fat (g)' };
const show = (value) => (value === null ? '–' : value.toLocaleString(undefined, { maximumFractionDigits: 1 }));
const whole = (value) => (value === null ? '–' : Math.round(value).toLocaleString());
const servingsLabel = (n) => `${show(n)} serving${n === 1 ? '' : 's'}`;

const numbers = (item) => {
  const parts = [`${whole(F.amountOf(item, 'calories'))} cal`];
  for (const n of ['protein', 'carbs', 'fat']) {
    if (item[n] !== null) parts.push(`${show(F.amountOf(item, n))} g ${n}`);
  }
  return parts.join(', ');
};

function meter(label, unit, total, target) {
  const left = target === null || total === null ? null : Math.round((target - total) * (unit === 'cal' ? 1 : 10)) / (unit === 'cal' ? 1 : 10);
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
            h('span', {}, e.name, h('small', {}, [e.servings !== 1 && servingsLabel(e.servings), e.protein !== null && `${show(F.amountOf(e, 'protein'))} g protein`].filter(Boolean).join(', '))),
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
            h('span', {}, f.name, h('small', {}, (f.servings !== 1 ? `${servingsLabel(f.servings)}, ` : '') + numbers(f)))),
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
export function foodForm({ state, item, editing }) {
  const text = (value) => (value === null || value === undefined ? '' : String(value));
  const number = (id, label) => h('label', { class: 'field' }, label,
    h('input', { type: 'text', inputmode: 'decimal', id: `form-${id}`, autocomplete: 'off', value: text(item?.[id]) }));

  const name = h('input', { type: 'text', id: 'form-name', autocomplete: 'off', autocapitalize: 'sentences', maxlength: F.MAX_NAME, value: text(item?.name) });
  const matches = h('div', { class: 'matches' });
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
  const suggest = () => {
    const typed = name.value.trim().toLowerCase();
    const found = F.matchFoods(state, name.value).filter((f) => f.name.toLowerCase() !== typed || input('calories').value === '');
    matches.replaceChildren(...found.map((f) => h('button', { type: 'button', class: 'match', onclick: () => {
      name.value = f.name;
      for (const n of F.NUTRIENTS) input(n).value = text(f[n]);
      servingsField.value = text(f.servings);
      matches.replaceChildren();
      updateTotal();
    } }, f.name, h('small', {}, `${whole(f.calories)} cal per serving`))));
  };
  name.addEventListener('input', suggest);
  for (const el of [...F.NUTRIENTS.map(input), servingsField]) el.addEventListener('input', updateTotal);
  updateTotal();

  return {
    body: [
      h('label', { class: 'field' }, 'Name', name), matches,
      h('div', { class: 'pair' }, F.NUTRIENTS.map((n) => fields[n])),
      h('p', { class: 'hint' }, 'For one serving. Leave anything you don’t know blank.'),
      h('div', { class: 'servings' }, h('span', {}, 'Servings'),
        h('button', { type: 'button', class: 'chip', 'aria-label': 'Half a serving less', onclick: step(-0.5) }, '−'), servingsField,
        h('button', { type: 'button', class: 'chip', 'aria-label': 'Half a serving more', onclick: step(0.5) }, '+')),
      total,
      h('label', { class: 'tick' }, save, editing ? 'Also save these numbers to My foods' : 'Save to My foods'),
    ],
    read: () => ({ input: { name: name.value, ...readNumbers() }, save: save.checked }),
  };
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
