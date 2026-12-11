'use strict';
/** Desk colours, mirrored from src/styles/app.css, for the window background and caption buttons. */
const DESK = {
  light: { peach: '#f6cab0', mint: '#bfe6d3', sky: '#bfd9f2', lavender: '#d9cdf2' },
  dark: { peach: '#3b302e', mint: '#2b3a34', sky: '#2a3442', lavender: '#342e44' },
};

function chromeColors({ theme, accent } = {}) {
  const mode = theme === 'dark' ? 'dark' : 'light';
  return { color: DESK[mode][accent] || DESK[mode].peach, symbolColor: mode === 'dark' ? '#f4ede2' : '#111111' };
}

module.exports = { chromeColors };
