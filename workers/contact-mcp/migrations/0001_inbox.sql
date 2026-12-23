CREATE TABLE threads (
  id TEXT PRIMARY KEY,
  sender TEXT NOT NULL,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  sent INTEGER NOT NULL,
  reply TEXT,
  replied INTEGER
);
CREATE INDEX threads_sender ON threads(sender, sent);
CREATE INDEX threads_time ON threads(sent);
