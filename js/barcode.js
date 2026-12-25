// Barcode numbers: checking them and turning them into the form Open Food Facts uses.

const checkDigit = (digits) => {
  let sum = 0;
  [...digits].reverse().forEach((d, i) => { sum += Number(d) * (i % 2 ? 1 : 3); });
  return String((10 - (sum % 10)) % 10);
};
const isValid = (code) => checkDigit(code.slice(0, -1)) === code.at(-1);

// Small packages use a shortened 8-digit code (UPC-E) that stands for a 12-digit one.
function expand(code) {
  const [n, a, b, c, d, e, f, check] = code;
  const middle = f <= '2' ? `${a}${b}${f}0000${c}${d}${e}` : f === '3' ? `${a}${b}${c}00000${d}${e}`
    : f === '4' ? `${a}${b}${c}${d}00000${e}` : `${a}${b}${c}${d}${e}0000${f}`;
  return n + middle + check;
}

// Returns 8 or 13 digits, or null if this isn't a real product barcode.
export function readBarcode(text) {
  const code = String(text).replace(/[\s-]/g, '');
  if (!/^\d+$/.test(code) || /^0+$/.test(code)) return null;
  if (code.length === 8) {
    if (code[0] <= '1' && isValid(expand(code))) return `0${expand(code)}`;
    return isValid(code) ? code : null;
  }
  if (code.length === 12) return isValid(code) ? `0${code}` : null;
  return code.length === 13 && isValid(code) ? code : null;
}
