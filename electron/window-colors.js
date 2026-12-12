'use strict';
/** Window background and caption-button colours, mirrored from the card colour in src/styles/app.css. */
const CARD = { light: '#faf3e6', dark: '#25232b' };

function chromeColors({ theme } = {}) {
  const dark = theme === 'dark';
  return { color: dark ? CARD.dark : CARD.light, symbolColor: dark ? '#f4ede2' : '#111111' };
}

module.exports = { chromeColors };
