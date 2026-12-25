// The colors to choose from. The colors themselves are in css/style.css.
export const THEMES = { ember: 'Ember', pine: 'Pine', cobalt: 'Cobalt', plum: 'Plum', lime: 'Black and lime', coral: 'Teal and coral' };
export const isTheme = (id) => typeof id === 'string' && Object.hasOwn(THEMES, id);
