import * as L from '../js/logic.js';
import * as A from '../js/ask-ai.js';
import { readBarcode } from '../js/barcode.js';
import { readScanned, forAmount } from '../js/food-search.js';
import { createBackup, parseBackup } from '../js/backup.js';
import { test, equal, throws } from './harness.js';

test('barcodes: real ones are accepted in one form', () => {
  equal(readBarcode('5449000000996'), '5449000000996');
  equal(readBarcode('0 49000-00634 6'), '0049000006346', 'UPC-A gains a 0');
  equal(readBarcode('04904403'), '0049000000443', 'UPC-E is expanded');
  equal(readBarcode('96385074'), '96385074', 'EAN-8 stays short');
});
test('barcodes: wrong or partial ones are refused', () => {
  for (const bad of ['', '5449000000997', '544900000099', '123', 'abc', '0000000000000', '00000000']) equal(readBarcode(bad), null, bad);
});
test('scanned products: found, incomplete and not listed', () => {
  const product = { product_name: 'Cola', brands: 'Coca-Cola, Other', serving_size: '330 ml', serving_quantity: '330', serving_quantity_unit: 'ml', nutriments: { 'energy-kcal_100g': 44, fat_100g: 0 } };
  const cola = readScanned({ status: 1, product });
  equal([cola.name, cola.brand, cola.servings[0].label], ['Cola', 'Coca Cola', '330 ml']);
  equal(forAmount(cola, 330), { calories: 145, protein: null, carbs: null, fat: 0 });
  equal(readScanned({ status: 1, product: { product_name: 'Bare' } }).per100.calories, null, 'unknown calories stay blank');
  equal([readScanned({ status: 0 }), readScanned({ status: 1, product: {} })], [null, null]);
  throws(() => readScanned({}), /unexpected/);
});

const REPLY = 'FOOD: Chicken burrito bowl\nAMOUNT: about 2 cups, 450 g\nCALORIES: 640\nPROTEIN: 45.5\nCARBS: 60\nFAT: 22';
test('AI answers: the expected format is read', () => {
  equal(A.readAnswer(REPLY), { name: 'Chicken burrito bowl', serving: 'about 2 cups, 450 g', servings: 1, calories: 640, protein: 45.5, carbs: 60, fat: 22 });
});
test('AI answers: extra text and formatting are fine', () => {
  const messy = `Here is my estimate!\n\n\`\`\`\n- **FOOD:** Pasta\n**Calories**: ~1,150 kcal\nProtein: 40g\n* Carbs: about 120 grams\nFAT: unknown\n\`\`\`\nEnjoy.`;
  equal(A.readAnswer(messy), { name: 'Pasta', serving: null, servings: 1, calories: 1150, protein: 40, carbs: 120, fat: null });
});
test('AI answers: ranges and impossible numbers stay blank', () => {
  const answer = A.readAnswer('CALORIES: 500\nPROTEIN: 30-40\nCARBS: 99999\nFAT: a lot');
  equal([answer.name, answer.protein, answer.carbs, answer.fat], ['Meal from photo', null, null, null]);
  throws(() => A.readAnswer('CALORIES: 500-700'), /No calories/);
  throws(() => A.readAnswer('Looks tasty'), /No calories/);
});
test('AI answers: copying the whole chat still finds the answer', () => {
  throws(() => A.readAnswer(A.question('big plate')), /No calories/, 'the question alone is not an answer');
  equal(A.readAnswer(`${A.question()}\n${REPLY}`).name, 'Chicken burrito bowl');
  equal(A.readAnswer(`${REPLY}\n${REPLY.replace('640', '700')}`).calories, 700, 'a corrected answer wins');
});
test('the question includes what you typed, on one line', () => {
  equal(A.question(' cooked in\n butter ').includes('What I know about it: cooked in butter'), true);
  equal(A.question().includes('What I know'), false);
});
test('the AI choice starts as Claude, and backups keep it', () => {
  const s = L.startChallenge(L.emptyState(), '2027-01-04', '2027-01-04');
  equal(s.settings.aiApp, 'claude');
  const now = new Date(2027, 0, 5);
  const file = JSON.parse(createBackup({ ...s, settings: { ...s.settings, aiApp: 'gemini' } }, now));
  equal(parseBackup(JSON.stringify(file)).state.settings.aiApp, 'gemini');
  file.data.settings.aiApp = 'toString';
  throws(() => parseBackup(JSON.stringify(file)), /damaged/);
  file.schemaVersion = 3;
  delete file.data.settings.aiApp;
  equal(parseBackup(JSON.stringify(file)).state.settings.aiApp, 'claude', 'a Phase 3 backup');
});
