'use strict';
/** Window chrome values shared by main.js and the settings IPC; colours mirror src/styles/app.css. */
const CARD = { light: '#faf3e6', dark: '#25232b' };
/** Small enough to sit beside other windows like a sticky note. */
const MIN_SIZE = { width: 300, height: 340 };
/** The whole page is drawn at this zoom (CSS sizes are designed at 1.0). */
const ZOOM = 0.65;
/** Native caption-button strip, in screen pixels: the 44 CSS px top bar after zoom. */
const TITLE_BAR_HEIGHT = Math.round(44 * ZOOM);

function chromeColors({ theme } = {}) {
  const dark = theme === 'dark';
  return { color: dark ? CARD.dark : CARD.light, symbolColor: dark ? '#f4ede2' : '#111111' };
}

module.exports = { chromeColors, MIN_SIZE, TITLE_BAR_HEIGHT, ZOOM };
