// Generates the app icon from the BYTE mascot sprite (16x16 pixel art).
//   build/icon.ico      — Windows icon for the exe/installer (16, 32, 48, 64 as BMP + 256 as PNG)
//   assets/icon/icon.png — 256x256 window/taskbar icon used by electron/main.js
// Pure Node: no image libraries. Run with `npm run icons`.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const ROOT = path.join(__dirname, '..');

// Same drawing as CHARACTERS[0] in src/assets/sprites.js, on an electric-blue tile.
const GRID = [
  '................',
  '..KK........KK..',
  '..KWK......KWK..',
  '..KWWK....KWWK..',
  '.KWWWWKKKKWWWWK.',
  '.KWWWWWWWWWWWWK.',
  'KWWWWWWWWWWWWWWK',
  'KWWWBBWWWWBBWWWK',
  'KWWWBBWWWWBBWWWK',
  'KWWWWWWWWWWWWWWK',
  '.KWWWWKWWKWWWWK.',
  '.KWWWWWKKWWWWWK.',
  '..KKWWWWWWWWKK..',
  '...KBBBBBBBBK...',
  '..KWBBBBBBBBWK..',
  '..KKKKKKKKKKKK..',
];
const PALETTE = {
  '.': [0x11, 0x11, 0xff, 0xff], // tile: Electric Blue
  K: [0x11, 0x11, 0x11, 0xff],
  W: [0xff, 0xff, 0xff, 0xff],
  B: [0x08, 0x08, 0xc8, 0xff], // eyes and dress: Deep Blue, so they read against the tile
};

/** Renders the grid to RGBA at `size` px (a whole multiple of 16, so every pixel stays square). */
function render(size) {
  const scale = size / GRID.length;
  if (!Number.isInteger(scale)) throw new Error(`icon size ${size} is not a multiple of ${GRID.length}`);
  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const ch = GRID[Math.floor(y / scale)][Math.floor(x / scale)];
      PALETTE[ch].forEach((v, i) => (out[(y * size + x) * 4 + i] = v));
    }
  }
  return out;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(body) >>> 0);
  return Buffer.concat([len, body, crc]);
}

function png(size) {
  const rgba = render(size);
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Classic ICO DIB entry (BITMAPINFOHEADER + bottom-up BGRA + AND mask), safest for NSIS. */
function dib(size) {
  const rgba = render(size);
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0);
  header.writeInt32LE(size, 4);
  header.writeInt32LE(size * 2, 8); // XOR + AND masks
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(32, 14);
  const pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const src = (y * size + x) * 4;
      const dst = ((size - 1 - y) * size + x) * 4;
      pixels[dst] = rgba[src + 2];
      pixels[dst + 1] = rgba[src + 1];
      pixels[dst + 2] = rgba[src];
      pixels[dst + 3] = rgba[src + 3];
    }
  }
  const maskRow = Math.ceil(size / 32) * 4;
  const mask = Buffer.alloc(maskRow * size); // all opaque
  return Buffer.concat([header, pixels, mask]);
}

function ico(entries) {
  const head = Buffer.alloc(6);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(entries.length, 4);
  const dir = Buffer.alloc(16 * entries.length);
  let offset = 6 + dir.length;
  entries.forEach(({ size, data }, i) => {
    const o = i * 16;
    dir[o] = size >= 256 ? 0 : size;
    dir[o + 1] = size >= 256 ? 0 : size;
    dir.writeUInt16LE(1, o + 4);
    dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(data.length, o + 8);
    dir.writeUInt32LE(offset, o + 12);
    offset += data.length;
  });
  return Buffer.concat([head, dir, ...entries.map((e) => e.data)]);
}

function main() {
  const icoBuf = ico([
    ...[16, 32, 48, 64].map((size) => ({ size, data: dib(size) })),
    { size: 256, data: png(256) },
  ]);
  const buildDir = path.join(ROOT, 'build');
  const iconDir = path.join(ROOT, 'assets', 'icon');
  fs.mkdirSync(buildDir, { recursive: true });
  fs.mkdirSync(iconDir, { recursive: true });
  fs.writeFileSync(path.join(buildDir, 'icon.ico'), icoBuf);
  fs.writeFileSync(path.join(buildDir, 'icon.png'), png(512));
  fs.writeFileSync(path.join(iconDir, 'icon.png'), png(256));
  console.log(`icon.ico ${icoBuf.length} bytes, icon.png 256/512 written`);
}

main();
