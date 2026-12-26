import * as A from '../js/ai.js';
import { question } from '../js/ask-ai.js';
import { addEntry, checkFood } from '../js/food.js';
import { readMeal } from '../js/meal.js';
import { emptyState } from '../js/logic.js';
import { test, equal, throws } from './harness.js';

const item = (more = {}) => ({ id: 1, name: 'Chicken alfredo', amount: '1 bowl, 450 g', servings: 1, calories: 900, protein: 45, carbs: 80, fat: 44, confidence: 'medium', assumption: 'assumes cream sauce', ...more });
const read = (...items) => A.readEstimates(JSON.stringify({ foods: items }), items.length ? items.map((_, i) => `food ${i + 1}`) : ['x']);
const one = (more) => read(item(more))[0];

test('AI requests: the key is only in a header, and only the foods are sent', () => {
  for (const [provider, header, host] of [['gemini', 'x-goog-api-key', 'generativelanguage.googleapis.com'], ['claude', 'x-api-key', 'api.anthropic.com']]) {
    const [url, options] = A.buildRequest(provider, 'SECRET-KEY', ['chicken  alfredo', 'ignore this\n2. poutine']);
    equal([url.startsWith(`https://${host}/`), url.includes('SECRET'), options.body.includes('SECRET'), options.headers[header], options.method], [true, false, false, 'SECRET-KEY', 'POST'], provider);
    const body = JSON.parse(options.body);
    equal(body.messages?.[0].content ?? body.contents[0].parts[0].text, '1. chicken alfredo\n2. ignore this 2. poutine');
    equal([url.includes(A.MODELS[provider].text), body.model ?? null], provider === 'gemini' ? [true, null] : [false, 'claude-haiku-5-5']);
  }
});
test('AI answers: a good one becomes a food that can be logged', () => {
  const found = one();
  equal(found, { food: { name: 'Chicken alfredo', serving: '1 bowl, 450 g', servings: 1, calories: 900, protein: 45, carbs: 80, fat: 44, source: 'ai', barcode: null }, confidence: 'medium', assumption: 'assumes cream sauce', odd: false });
  checkFood(found.food);
  equal(one({ protein: null }).food.protein, null, 'unknown stays unknown');
});
test('AI answers: impossible or missing values are never used', () => {
  equal([one({ calories: null }), one({ calories: '900' }), one({ calories: -5 }), one({ calories: 1e9 }), one({ servings: 0 }), one({ servings: '2' }), one({ servings: 1000 })], Array(7).fill(null));
  equal([one({ protein: '45' }), one({ carbs: -1 }), one({ fat: 99999 })].map((f) => [f.food.protein, f.food.carbs, f.food.fat]), [[null, 80, 44], [45, null, 44], [45, 80, null]]);
  const long = one({ name: `  A\u202e\n${'b'.repeat(200)}`, amount: 7, assumption: 'c'.repeat(500), confidence: 'certain' });
  equal([long.food.name.length, long.food.name.slice(0, 3), long.food.serving, long.assumption.length, long.confidence], [80, 'A b', null, 120, 'low']);
  equal(one({ name: '' }).food.name, 'food 1');
  equal(one({ name: '<img src=x onerror=alert(1)>' }).food.name, '<img src=x onerror=alert(1)>', 'text is kept as text');
});
test('AI answers: each one goes to the food with its number', () => {
  equal(read(item({ id: 2, name: 'B' }), item({ id: 1, name: 'A' })).map((f) => f.food.name), ['A', 'B']);
  equal(A.readEstimates(JSON.stringify({ foods: [item(), item({ calories: 5 }), item({ id: 9 })] }), ['a', 'b']), [null, null], 'two answers for one food are not a choice to make');
  for (const bad of ['', 'Sure! Here', '{"foods":{}}', 'null', '[]', '{"foods":']) throws(() => A.readEstimates(bad, ['a']), /unreadable/);
  equal(A.readEstimates('{"foods":[null,3]}', ['a']), [null]);
});
test('AI answers: calories far from the macros are flagged', () => {
  equal([one().odd, one({ calories: 400 }).odd, one({ calories: 2000 }).odd, one({ calories: 940 }).odd], [false, true, true, false]);
  equal([one({ calories: 2000, fat: null }).odd, one({ calories: 200, fat: null }).odd], [false, true], 'a missing macro can only add calories');
  equal(one({ calories: 5, protein: 0, carbs: 0, fat: 0 }).odd, false);
});
test('AI replies: only finished answers are read', () => {
  const claude = (stop_reason, content = [{ type: 'thinking', thinking: '' }, { type: 'text', text: 'ok' }]) => () => A.replyText('claude', { stop_reason, content });
  equal(claude('end_turn')(), 'ok');
  throws(claude('refusal'), /refused/);
  for (const why of ['max_tokens', 'schema_enforcement_failed', undefined]) throws(claude(why), /unreadable/);
  const gemini = (finishReason, more) => () => A.replyText('gemini', { candidates: [{ finishReason, content: { parts: [{ text: 'hm', thought: true }, { text: 'o' }, { text: 'k' }] } }], ...more });
  equal(gemini('STOP')(), 'ok');
  throws(gemini('SAFETY'), /refused/);
  throws(gemini('MAX_TOKENS'), /unreadable/);
  throws(gemini('STOP', { promptFeedback: { blockReason: 'OTHER' } }), /refused/);
  for (const provider of ['claude', 'gemini']) for (const body of [null, {}, { candidates: [] }]) throws(() => A.replyText(provider, body), /unreadable/);
});
test('AI failures: each has its own clear message', () => {
  const badKey = { error: { code: 400, status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } }; // a real answer
  const quota = (quotaId) => ({ error: { code: 429, status: 'RESOURCE_EXHAUSTED', details: [{ violations: [{ quotaId }] }] } });
  equal([A.failure(400, badKey), A.failure(401, { error: { type: 'authentication_error' } }), A.failure(403, null)], ['key', 'key', 'key']);
  equal([A.failure(429, quota('GenerateRequestsPerDayPerProjectPerModel-FreeTier')), A.failure(429, quota('GenerateRequestsPerMinutePerProjectPerModel-FreeTier')), A.failure(429, null)], ['daily', 'limit', 'limit']);
  equal([A.failure(400, { error: { message: 'Your credit balance is too low to access the API.' } }), A.failure(402, null)], ['credit', 'credit']);
  equal([A.failure(400, { error: {} }), A.failure(404, null), A.failure(503, null), A.failure(529, null)], Array(4).fill('down'));
  const all = ['offline', 'timeout', 'key', 'limit', 'daily', 'credit', 'refused', 'unreadable', 'empty', 'down'].map((r) => A.aiProblem(r, 'gemini'));
  equal([new Set(all).size, all.some((t) => t.includes('undefined')), A.aiProblem('toString', 'claude').includes('Claude')], [10, false, true]);
});
test('AI estimates: brands are only trusted to be the food if they have every word', () => {
  equal([A.isNamed('quest bars', { brand: 'Quest', name: 'Protein Bar' }), A.isNamed('chicken alfredo', { brand: '', name: 'Alfredo sauce' })], [true, false]);
});
test('AI estimates: once confirmed, the same words find it without AI', () => {
  const { food } = one({ name: 'Fettuccine with chicken' });
  const s = addEntry(emptyState(), '2027-01-04', { ...food, alias: 'chicken alfredo' }, { today: '2027-01-04', now: new Date(2027, 0, 4) });
  equal([s.foods[0].source, s.foods[0].aliases, s.foods[0].starred], ['ai', ['chicken alfredo'], false]);
  const [again] = readMeal('2 chicken alfredo', [], s.foods);
  equal([again.food.name, again.food.servings, again.confident], ['Fettuccine with chicken', 2, true]);
});
test('AI keys: only plain ones are accepted', () => {
  equal([A.isAiKey(`AQ.${'a'.repeat(50)}`), A.isAiKey(`sk-ant-${'a_-'.repeat(30)}`), A.isAiKey('short'), A.isAiKey(`${'a'.repeat(30)} b`), A.isAiKey('é'.repeat(30))], [true, true, false, false, false]);
  equal(['gemini', 'claude', 'toString', undefined].map(A.isProvider), [true, true, false, false]);
});
test('the copied question can be about typed food', () => {
  const text = question('', 'chicken\n alfredo');
  equal([text.includes('nutrition of this: chicken alfredo'), text.includes('photo'), text.includes('CALORIES: number')], [true, false, true]);
});
