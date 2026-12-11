'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const created = [];

function makeTempDir(prefix = 'rpd-test-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  created.push(dir);
  return dir;
}

process.on('exit', () => {
  for (const dir of created) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      /* files may still be locked on Windows; temp dir is cleaned by the OS */
    }
  }
});

// Cheap scrypt parameters so the suite stays fast; production uses the defaults.
const FAST_KDF = { N: 1024, r: 8, p: 1 };

module.exports = { makeTempDir, FAST_KDF };
