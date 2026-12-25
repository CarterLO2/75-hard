// Needs a real browser: draws barcodes and reads them back with the app's own reader.
import { findBarcode } from '../js/scanner.js';
import { test, equal } from './harness.js';

const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const flip = (s) => s.replace(/./g, (c) => (c === '0' ? '1' : '0'));
const R = L.map(flip);
const G = R.map((s) => [...s].reverse().join(''));
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
const UPCE = ['GGGLLL', 'GGLGLL', 'GGLLGL', 'GGLLLG', 'GLGGLL', 'GLLGGL', 'GLLLGG', 'GLGLGL', 'GLGLLG', 'GLLGLG'];
const encode = (digits, parity) => [...digits].map((d, i) => (parity[i] === 'L' ? L : G)[d]).join('');
const ean13 = (c) => `101${encode(c.slice(1, 7), PARITY[c[0]])}01010${[...c.slice(7)].map((d) => R[d]).join('')}101`;
const upce = (c) => `101${encode(c.slice(1, 7), UPCE[c[7]])}010101`;

function draw(bars, { width = 3, angle = 0, blur = 0 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 720;
  const c = canvas.getContext('2d');
  c.fillStyle = '#ddd';
  c.fillRect(0, 0, 960, 720);
  c.filter = blur ? `blur(${blur}px)` : 'none';
  c.translate(480, 360);
  c.rotate((angle * Math.PI) / 180);
  const left = (-bars.length * width) / 2;
  c.fillStyle = '#fff';
  c.fillRect(left - 40, -100, bars.length * width + 80, 200);
  c.fillStyle = '#111';
  [...bars].forEach((bar, i) => { if (bar === '1') c.fillRect(left + i * width, -80, width, 160); });
  return c.getImageData(0, 0, 960, 720);
}

test('scanner: reads normal, tilted, sideways and slightly blurred barcodes', async () => {
  const bars = ean13('5449000000996');
  for (const how of [{}, { angle: 12 }, { angle: 90 }, { angle: 180 }, { width: 2 }, { blur: 1.5 }]) {
    equal(await findBarcode(draw(bars, how)), '5449000000996', JSON.stringify(how));
  }
});
test('scanner: reads US barcodes, long and short', async () => {
  equal(await findBarcode(draw(ean13('0049000006346'))), '0049000006346');
  equal(await findBarcode(draw(upce('04904403'))), '0049000000443');
});
test('scanner: finds nothing in a picture without a barcode', async () => {
  equal(await findBarcode(draw('')), null);
});
