-- What happened and when, one row each: no name, no address, no piece. The names of the events are WHAT in site/api/app.js, site/stats.py adds them up.
CREATE TABLE events (
  at INTEGER NOT NULL,          -- seconds since 1970
  what TEXT NOT NULL,
  lang TEXT NOT NULL            -- en or tr, the language of the page
);
CREATE INDEX events_at ON events(at);
