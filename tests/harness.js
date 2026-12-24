// A tiny test runner that works in both a browser and macOS's built-in jsc.
const tests = [];
export const test = (name, fn) => tests.push({ name, fn });

// Same text for the same data, whatever order the keys were added in.
const stable = (value) => JSON.stringify(value, (_, v) =>
  (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));

export function equal(actual, expected, note = '') {
  const a = stable(actual);
  const e = stable(expected);
  if (a !== e) throw new Error(`${note ? note + ': ' : ''}expected ${e}, got ${a}`);
}

export function throws(fn, pattern) {
  try { fn(); } catch (err) {
    if (!pattern.test(err.message)) throw new Error(`wrong error: ${err.message}`);
    return;
  }
  throw new Error('expected an error');
}

export async function run(log) {
  let failed = 0;
  for (const { name, fn } of tests) {
    try { await fn(); log(`ok    ${name}`); } catch (err) { failed++; log(`FAIL  ${name}\n      ${err.message}`); }
  }
  log(`${tests.length - failed} passed, ${failed} failed`);
  return failed;
}
