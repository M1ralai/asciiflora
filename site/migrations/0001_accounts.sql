-- Accounts without e-mail: a name, a password that never reaches us, and a recovery code.
CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  salt TEXT NOT NULL,
  proof TEXT NOT NULL,          -- hash of what the browser made of the password
  recovery TEXT NOT NULL,       -- hash of the recovery code
  created INTEGER NOT NULL
);
CREATE TABLE sessions (
  token TEXT PRIMARY KEY,       -- hash of the cookie
  user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user);
CREATE TABLE pieces (
  id TEXT PRIMARY KEY,
  user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  data TEXT NOT NULL,           -- the recipe as JSON
  cover TEXT NOT NULL DEFAULT '',
  shared INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL
);
CREATE INDEX pieces_user ON pieces(user, updated);
-- How often something was tried. The key is a hash with a salt that is thrown away after a day, so no address can be read from it.
CREATE TABLE tries (key TEXT PRIMARY KEY, n INTEGER NOT NULL, until INTEGER NOT NULL);
CREATE TABLE salts (day INTEGER PRIMARY KEY, salt TEXT NOT NULL);
