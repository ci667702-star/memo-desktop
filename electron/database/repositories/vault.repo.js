'use strict';

function createVaultRepo(db) {
  const getStmt = db.prepare('SELECT * FROM vault WHERE id = 1');
  const insertStmt = db.prepare(`
    INSERT INTO vault (id, verifier_hash, verifier_salt, kdf_salt, kdf_params, wrapped_key, created_at, updated_at)
    VALUES (1, @verifier_hash, @verifier_salt, @kdf_salt, @kdf_params, @wrapped_key, @now, @now)`);
  const updateStmt = db.prepare(`
    UPDATE vault SET verifier_hash = @verifier_hash, verifier_salt = @verifier_salt, kdf_salt = @kdf_salt,
      kdf_params = @kdf_params, wrapped_key = @wrapped_key, updated_at = @now
    WHERE id = 1`);

  return {
    get: () => getStmt.get(),
    insert: (row) => insertStmt.run(row),
    update: (row) => updateStmt.run(row),
  };
}

module.exports = { createVaultRepo };
