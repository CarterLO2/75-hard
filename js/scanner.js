// The barcode camera. Pictures are read on the phone and never saved or sent.

import { h, ask } from './dom.js';
import { readBarcode } from './barcode.js';

let reader = null;
function loadReader() {
  reader ??= import('../vendor/zxing-wasm/reader/index.js').then(async (zxing) => {
    const wasm = new URL('../vendor/zxing-wasm/reader/zxing_reader.wasm', import.meta.url).href;
    await zxing.prepareZXingModule({ overrides: { locateFile: () => wasm }, fireImmediately: true });
    return zxing;
  }).catch((err) => { reader = null; throw err; });
  return reader;
}

// The product number in a picture, or null.
export async function findBarcode(image) {
  const { readBarcodes } = await loadReader();
  const found = await readBarcodes(image, { formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE'], maxNumberOfSymbols: 1 });
  return found.length ? readBarcode(found[0].text) : null;
}

const cameraProblem = (err) => (err?.name === 'NotAllowedError'
  ? 'The camera is blocked. Allow it when asked, or in Settings on your iPhone. You can also type the number.'
  : 'The camera couldn’t be opened. You can type the number instead.');

// Opens the camera and resolves to a barcode number, or null if cancelled.
export async function scanBarcode() {
  const video = h('video', { class: 'camera', playsinline: true, muted: true, autoplay: true, 'aria-label': 'Camera view' });
  video.muted = true;
  const status = h('p', { class: 'hint', role: 'status' }, 'Starting the camera…');
  const typed = h('input', { type: 'text', inputmode: 'numeric', id: 'barcode-number', autocomplete: 'off' });
  let open = true;
  let stream = null;
  let starting = false;
  let finish;

  const stopCamera = () => {
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    video.srcObject = null;
  };
  const startCamera = async () => {
    if (!open || stream || starting) return;
    starting = true;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera');
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
      if (!open) return stopCamera(); // closed while the phone was asking for permission
      video.srcObject = stream;
      video.hidden = false;
      status.textContent = 'Point at the barcode, about a hand’s length away.';
      await video.play();
    } catch (err) {
      // Playing can be interrupted by a pop-up. Only a camera that never opened is a problem.
      if (open && !stream) { status.textContent = cameraProblem(err); video.hidden = true; }
    } finally { starting = false; }
  };

  const watch = async () => {
    startCamera();
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    let last = null;
    while (open) {
      if (stream && video.videoWidth) {
        const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        let code;
        try { code = await findBarcode(context.getImageData(0, 0, canvas.width, canvas.height)); } catch {
          status.textContent = 'The barcode reader couldn’t start. You can type the number instead.';
          return stopCamera();
        }
        if (code && code === last && open) return finish(code); // the same answer twice, to be sure
        if (code) last = code;
      }
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
  };

  // Turns the camera off while the app is in the background, and back on afterwards.
  const followVisibility = () => {
    if (document.visibilityState === 'visible') startCamera();
    else if (!starting) stopCamera();
  };
  document.addEventListener('visibilitychange', followVisibility);
  try {
    return await ask({
      title: 'Scan barcode',
      body: [video, status, h('details', {}, h('summary', {}, 'Type the number instead'), h('label', { class: 'field' }, 'Number under the barcode', typed))],
      actions: [{ label: 'Look up', kind: 'primary', value: () => {
        if (!typed.value.trim()) throw new Error('Scan a barcode, or type its number.');
        const code = readBarcode(typed.value);
        if (!code) throw new Error('That isn’t a full product barcode. Check the digits, including the small ones at each end.');
        return code;
      } }, { label: 'Cancel' }],
      onOpen: (close) => { finish = close; watch(); },
    });
  } finally {
    open = false;
    document.removeEventListener('visibilitychange', followVisibility);
    stopCamera();
  }
}
