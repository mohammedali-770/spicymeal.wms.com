'use strict';
// E-signatures: a document someone uploads (a PDF or a picture) and the signatures drawn onto it (src/esign.js).
// The uploaded file is never changed: each signature is kept as its own picture with where it sits on which page,
// and the signed copy is drawn from the two whenever it is opened or downloaded.
const SQL = `
CREATE TABLE IF NOT EXISTS sign_docs (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  file_name TEXT NOT NULL,                     -- the original, unchanged, in the file store
  mime TEXT NOT NULL,                          -- application/pdf, image/jpeg or image/png
  size INTEGER NOT NULL,
  sha256 TEXT NOT NULL,                        -- fingerprint of the original file
  pages INTEGER,                               -- counted by the browser the first time it is opened
  note TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','DONE','CANCELLED')),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  done_at TEXT,
  done_by INTEGER REFERENCES users(id),
  cancelled_at TEXT,
  cancelled_by INTEGER REFERENCES users(id),
  cancel_reason TEXT
);
CREATE INDEX IF NOT EXISTS ix_sign_docs_by ON sign_docs(created_by, status);
-- Who was asked to sign a document, and whether they did.
CREATE TABLE IF NOT EXISTS sign_parties (
  id INTEGER PRIMARY KEY,
  doc_id INTEGER NOT NULL REFERENCES sign_docs(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  asked_by INTEGER NOT NULL REFERENCES users(id),
  asked_at TEXT NOT NULL,
  signed_at TEXT,
  declined_at TEXT,
  decline_reason TEXT,
  UNIQUE (doc_id, user_id)
);
CREATE INDEX IF NOT EXISTS ix_sign_parties_user ON sign_parties(user_id, signed_at);
-- Each signature (or date stamp) placed on a document. Where it sits is kept as fractions of the page's width and
-- height, so it lands in the same place at any size. The record is evidence: it is never changed or deleted.
CREATE TABLE IF NOT EXISTS sign_marks (
  id INTEGER PRIMARY KEY,
  doc_id INTEGER NOT NULL REFERENCES sign_docs(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('SIGNATURE','TEXT')),
  page INTEGER NOT NULL CHECK (page >= 1),
  x REAL NOT NULL CHECK (x >= 0 AND x < 1),
  y REAL NOT NULL CHECK (y >= 0 AND y < 1),
  w REAL NOT NULL CHECK (w > 0 AND w <= 1),
  h REAL NOT NULL CHECK (h > 0 AND h <= 1),
  image_name TEXT,                             -- the signature picture (PNG) in the file store
  text TEXT,                                   -- a date or a name stamp
  sha256 TEXT NOT NULL,                        -- fingerprint of the picture or the text
  signed_at TEXT NOT NULL,
  ip TEXT,
  agent TEXT,
  CHECK ((kind = 'SIGNATURE' AND image_name IS NOT NULL) OR (kind = 'TEXT' AND text IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS ix_sign_marks_doc ON sign_marks(doc_id, page);
CREATE TRIGGER IF NOT EXISTS sign_marks_no_update BEFORE UPDATE ON sign_marks BEGIN SELECT RAISE(ABORT, 'a signature is never changed'); END;
CREATE TRIGGER IF NOT EXISTS sign_marks_no_delete BEFORE DELETE ON sign_marks BEGIN SELECT RAISE(ABORT, 'a signature is never deleted'); END;
-- A person's own saved signature, drawn once and placed with one press after that.
CREATE TABLE IF NOT EXISTS sign_saved (
  user_id INTEGER PRIMARY KEY REFERENCES users(id),
  image_name TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
-- The company's stamps (a PNG with a see-through background), kept by the administrator. A stamp placed on a document
-- is a sign_mark with stamp_id set and its own copy of the picture, so removing the stamp here changes no document.
CREATE TABLE IF NOT EXISTS sign_stamps (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  image_name TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  removed_by INTEGER REFERENCES users(id),
  removed_at TEXT
);
-- Who may place each stamp (the administrator always may).
CREATE TABLE IF NOT EXISTS sign_stamp_users (
  stamp_id INTEGER NOT NULL REFERENCES sign_stamps(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  added_by INTEGER NOT NULL REFERENCES users(id),
  added_at TEXT NOT NULL,
  PRIMARY KEY (stamp_id, user_id)
);
`;

module.exports = { SQL };
