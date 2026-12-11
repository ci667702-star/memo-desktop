'use strict';

// Append new migrations here with an increasing `version`. Never edit a shipped one.
const MIGRATIONS = [require('./001_initial')];

const LATEST_SCHEMA_VERSION = Math.max(...MIGRATIONS.map((m) => m.version));

module.exports = { MIGRATIONS, LATEST_SCHEMA_VERSION };
