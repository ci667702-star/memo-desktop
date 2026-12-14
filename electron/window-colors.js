'use strict';
/** Window chrome values shared by main.js and the settings IPC; colours mirror src/styles/app.css. */
const CARD = { light: '#faf3e6', dark: '#25232b' };
/** Small enough to sit beside other windows like a sticky note. */
const MIN_SIZE = { width: 360, height: 420 };
/** Must match --topbar in src/styles/app.css. */
const TITLE_BAR_HEIGHT = 44;

function chromeColors({ theme } = {}) {
  const dark = theme === 'dark';
  return { color: dark ? CARD.dark : CARD.light, symbolColor: dark ? '#f4ede2' : '#111111' };
}

module.exports = { chromeColors, MIN_SIZE, TITLE_BAR_HEIGHT };
