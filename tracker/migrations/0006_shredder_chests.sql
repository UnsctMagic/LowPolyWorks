-- Only a hash of the browser's session credential is stored.
CREATE TABLE shredder_chests (
  token_hash TEXT PRIMARY KEY,
  opened INTEGER NOT NULL DEFAULT 0
);
