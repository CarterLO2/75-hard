// Asking an AI app to estimate a meal by copy and paste, from a photo or in words. It needs
// no key and nothing is sent from here. Estimates with a key are in ai.js.

import { LIMITS, MAX_NAME, MAX_SERVING } from './food.js';

export const AI_APPS = {
  claude: { name: 'Claude', url: 'https://claude.ai/new' },
  chatgpt: { name: 'ChatGPT', url: 'https://chatgpt.com/' },
  gemini: { name: 'Gemini', url: 'https://gemini.google.com/app' },
};
export const isAiApp = (id) => typeof id === 'string' && Object.hasOwn(AI_APPS, id);

// With `meal`, what was typed, it asks about that instead of a photo.
export function question(details = '', meal = '') {
  const known = details.replace(/\s+/g, ' ').trim();
  return [
    meal ? `Estimate the nutrition of this: ${meal.replace(/\s+/g, ' ').trim()}` : 'Estimate the nutrition of the meal in my photo.',
    `Work out each food and its portion first${meal ? '' : ', using the plate, cutlery or packaging for scale'}. Include likely cooking oil, butter, sauces and dressing. Then add everything up.`,
    known && `What I know about it: ${known}`,
    'Finish with one code block holding exactly these six lines, for the whole meal. Use one plain number for each amount, not a range. Write unknown if you can’t tell.',
    ['FOOD: short name', 'AMOUNT: portion, such as 2 cups or 450 g', 'CALORIES: number', 'PROTEIN: grams', 'CARBS: grams', 'FAT: grams'].join('\n'),
  ].filter(Boolean).join('\n\n');
}

const LINE = /^[\s>*_`#-]*(FOOD|AMOUNT|CALORIES|PROTEIN|CARBS|FAT)[\s*_`]*:[\s*_`]*(.*?)[\s*_`]*$/i;

// 'about 1,200 kcal' gives 1200. Ranges and anything unclear give null, never a guess.
function readAmount(text, limit) {
  const match = /^(?:about|approx\.?|approximately|around|roughly|~|≈)?\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s*(?:k?cal(?:ories)?|g|grams?)?\.?$/i.exec(text.trim());
  if (!match) return null;
  const value = Math.round(Number(match[1].replaceAll(',', '') + (match[2] ?? '')) * 10) / 10;
  return value <= limit ? value : null;
}

// Reads the pasted answer. Extra text around it is fine. If a label appears more than
// once, the last usable one wins, because the final answer comes last.
export function readAnswer(text) {
  const found = {};
  for (const line of String(text).split(/\r?\n/)) {
    const match = LINE.exec(line);
    if (!match) continue;
    const label = match[1].toLowerCase();
    const value = match[2].replace(/\s+/g, ' ').trim();
    if (label === 'food' || label === 'amount') {
      if (value && !/^(unknown|short name|portion, such as .*)$/i.test(value)) found[label] = value;
    } else {
      const number = readAmount(value, LIMITS[label]);
      if (number !== null) found[label] = number;
    }
  }
  if (found.calories === undefined) throw new Error('No calories found in that. Copy the AI’s whole answer, then paste it here.');
  return {
    name: (found.food ?? 'Meal from photo').slice(0, MAX_NAME).trim(),
    serving: found.amount?.slice(0, MAX_SERVING).trim() ?? null,
    servings: 1,
    calories: found.calories, protein: found.protein ?? null, carbs: found.carbs ?? null, fat: found.fat ?? null,
  };
}
