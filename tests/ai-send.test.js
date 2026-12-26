// Needs a browser. Fakes fetch, so nothing is sent.
import { estimate, testKey } from '../js/ai.js';
import { test, equal } from './harness.js';

const answer = (...foods) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ foods: foods.map((name, i) => ({ id: i + 1, name, amount: null, servings: 1, calories: 100, protein: 1, carbs: 1, fat: 1, confidence: 'high', assumption: null })) }) }] });
const reply = (status, body) => () => Promise.resolve(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));
async function withFetch(fake, fn) {
  const real = window.fetch;
  const calls = [];
  window.fetch = (...args) => { calls.push(args); return fake(...args); };
  try { return [await fn(), calls]; } catch (err) { return [err.message, calls]; } finally { window.fetch = real; }
}
const claude = { provider: 'claude', key: 'k' };

test('AI: several foods go in one request, and answers are kept', async () => {
  const [found, calls] = await withFetch(reply(200, answer('A', 'B')), () => estimate(claude, ['send a', 'send b', 'send a']));
  equal([found.map((f) => f.food.name), calls.length], [['A', 'B', 'A'], 1]);
  equal((await withFetch(reply(500, {}), () => estimate(claude, ['Send A'])))[1].length, 0);
  equal([calls[0][1].credentials, calls[0][1].referrerPolicy], ['omit', 'no-referrer']);
});
test('AI: a failure is asked once, explained, and not kept', async () => {
  const fail = async (fake, wait) => { const [message, calls] = await withFetch(fake, () => estimate(claude, ['send c'], wait)); return [message, calls.length]; };
  equal(await fail(reply(401, { error: { type: 'authentication_error' } })), ['key', 1]);
  equal(await fail(reply(429, {})), ['limit', 1]);
  equal(await fail(reply(529, '<html>')), ['down', 1]);
  equal(await fail(reply(200, '<html>')), ['unreadable', 1]);
  equal(await fail(reply(200, { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Sorry' }] })), ['unreadable', 1]);
  equal(await fail(() => Promise.reject(new TypeError('Failed to fetch'))), ['down', 1]);
  equal(await fail((_, { signal }) => new Promise((_, reject) => { signal.addEventListener('abort', () => reject(signal.reason)); }), 20), ['timeout', 1]);
  equal((await withFetch(reply(200, answer('C')), () => estimate(claude, ['send c'])))[0][0].food.name, 'C', 'it can be tried again');
});
test('AI: testing a key makes one request', async () => {
  equal((await withFetch(reply(200, answer('Banana')), () => testKey(claude)))[1].length, 1);
  equal((await withFetch(reply(401, {}), () => testKey(claude)))[0], 'key');
});
