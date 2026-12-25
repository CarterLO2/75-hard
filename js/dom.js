// Small helpers for building the page. Text is always set as text, never as HTML.

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'value') el.value = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

export const button = (label, onclick, kind = '', props = {}) => h('button', { type: 'button', class: `button ${kind}`, onclick, ...props }, label);
export const header = (title, ...rest) => h('header', {}, h('div', { class: 'inner' }, h('h1', { tabindex: '-1' }, title), rest));

// Opens a dialog. Each action is { label, kind, value }, where value may be a function
// that reads the form and may throw a message to show. Resolves to null if dismissed.
// onOpen, if given, receives a function that closes the dialog with a result.
export function ask({ title, body = [], actions, onOpen }) {
  return new Promise((resolve) => {
    // Finishes at once: browsers can deliver the dialog's own 'close' event late.
    let done = false;
    const finish = (result) => { if (done) return; done = true; dialog.close(); dialog.remove(); resolve(result); };
    const error = h('p', { class: 'error', role: 'alert' });
    const buttons = actions.map(({ label, kind = '', value = null }, i) => h('button', {
      type: i === 0 ? 'submit' : 'button',
      class: `button ${kind}`,
      onclick: (event) => {
        event.preventDefault();
        try {
          finish(typeof value === 'function' ? value() : value);
        } catch (err) { error.textContent = err.message; }
      },
    }, label));
    const dialog = h('dialog', { 'aria-labelledby': 'dialog-title', oncancel: (event) => { event.preventDefault(); finish(null); } },
      h('form', { method: 'dialog' }, h('h2', { id: 'dialog-title', tabindex: '-1' }, title), body, error, h('div', { class: 'actions' }, buttons)));
    document.body.append(dialog);
    dialog.showModal();
    // With nothing to type, start at the top instead of jumping to the first button.
    if (onOpen || !dialog.querySelector('input')) { dialog.querySelector('h2').focus(); dialog.scrollTop = 0; }
    onOpen?.(finish);
  });
}

let toastTimer;
export function toast(message, action) {
  document.getElementById('toast')?.remove();
  document.getElementById('notices').append(h('div', { id: 'toast', class: 'toast' }, message,
    action && h('button', { type: 'button', onclick: () => { document.getElementById('toast')?.remove(); action.run(); } }, action.label)));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => document.getElementById('toast')?.remove(), action ? 8000 : 4000);
}

const asDate = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};
const format = (options) => (key) => asDate(key).toLocaleDateString(undefined, options);
export const longDate = format({ weekday: 'long', month: 'long', day: 'numeric' });
export const shortDate = format({ month: 'short', day: 'numeric', year: 'numeric' });
export const monthName = format({ month: 'long', year: 'numeric' });
export const timeLabel = (minutes) =>
  new Date(2027, 0, 4, Math.floor(minutes / 60), minutes % 60).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
