-- FINLIP Interactive: initial private correspondence schema.
-- Apply only to a staging database until authorization is implemented and tested.
CREATE TABLE readers (
  id TEXT PRIMARY KEY NOT NULL,
  contact_email TEXT,
  email_verified_at TEXT,
  identity_confirmed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (email_verified_at IS NULL OR contact_email IS NOT NULL)
);
CREATE TABLE reader_identities (
  provider TEXT NOT NULL,
  subject TEXT NOT NULL,
  reader_id TEXT NOT NULL REFERENCES readers(id) ON DELETE CASCADE,
  PRIMARY KEY (provider, subject)
);
CREATE TABLE conversations (
  id TEXT PRIMARY KEY NOT NULL,
  reader_id TEXT NOT NULL REFERENCES readers(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'correspondence' CHECK (kind IN ('correspondence','article')),
  source_path TEXT NOT NULL CHECK (substr(source_path,1,1)='/' AND instr(source_path,'?')=0 AND instr(source_path,'#')=0 AND instr(source_path,'//')=0),
  state TEXT NOT NULL DEFAULT 'new' CHECK (state IN ('new','open','archived')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX conversations_reader ON conversations(reader_id);
CREATE TABLE guest_access (
  token_digest TEXT PRIMARY KEY NOT NULL CHECK (length(token_digest)=64),
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX guest_access_conversation ON guest_access(conversation_id);
CREATE TABLE messages (
  id TEXT PRIMARY KEY NOT NULL,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender TEXT NOT NULL CHECK (sender IN ('reader','owner')),
  body TEXT NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 100000),
  title TEXT CHECK (title IS NULL OR length(trim(title)) BETWEEN 1 AND 300),
  permission TEXT NOT NULL DEFAULT 'private' CHECK (permission IN ('private','anonymous','attributed')),
  chosen_name TEXT CHECK (chosen_name IS NULL OR length(trim(chosen_name)) BETWEEN 1 AND 120),
  withdrawn_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (permission <> 'attributed' OR chosen_name IS NOT NULL),
  CHECK (sender <> 'owner' OR permission='private')
);
CREATE INDEX messages_conversation ON messages(conversation_id,created_at);
-- Deliberately curated public copy, not a projection of private message bodies.
CREATE TABLE publications (
  slug TEXT PRIMARY KEY NOT NULL CHECK (length(slug) BETWEEN 1 AND 100 AND slug NOT GLOB '*[^a-z0-9-]*'),
  message_id TEXT NOT NULL UNIQUE REFERENCES messages(id) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK (mode IN ('anonymous','attributed')),
  public_title TEXT NOT NULL CHECK (length(trim(public_title)) BETWEEN 1 AND 300),
  public_body TEXT NOT NULL CHECK (length(trim(public_body)) BETWEEN 1 AND 100000),
  owner_response TEXT,
  published_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TRIGGER publication_insert_consent BEFORE INSERT ON publications
WHEN NOT EXISTS (SELECT 1 FROM messages m WHERE m.id=NEW.message_id AND m.sender='reader' AND m.withdrawn_at IS NULL AND m.permission=NEW.mode)
BEGIN SELECT RAISE(ABORT,'publication consent required'); END;
CREATE TRIGGER publication_update_consent BEFORE UPDATE ON publications
WHEN NEW.message_id<>OLD.message_id OR NOT EXISTS (SELECT 1 FROM messages m WHERE m.id=NEW.message_id AND m.sender='reader' AND m.withdrawn_at IS NULL AND m.permission=NEW.mode)
BEGIN SELECT RAISE(ABORT,'publication consent required'); END;
-- Any change to consent, attribution or submitted content requires fresh moderation.
CREATE TRIGGER revoke_publication_after_message_change AFTER UPDATE ON messages
WHEN NEW.permission IS NOT OLD.permission OR NEW.withdrawn_at IS NOT OLD.withdrawn_at OR NEW.chosen_name IS NOT OLD.chosen_name OR NEW.body IS NOT OLD.body OR NEW.title IS NOT OLD.title OR NEW.sender IS NOT OLD.sender OR NEW.conversation_id IS NOT OLD.conversation_id
BEGIN DELETE FROM publications WHERE message_id=OLD.id; END;
-- Public API must select only from this view; owner authorization remains an API duty.
CREATE VIEW public_correspondence AS
SELECT p.slug, p.public_title, p.public_body, p.owner_response, p.published_at,
       CASE WHEN p.mode='attributed' THEN m.chosen_name ELSE 'Anonymous reader' END AS attribution,
       c.kind, c.source_path
FROM publications p JOIN messages m ON m.id=p.message_id JOIN conversations c ON c.id=m.conversation_id
WHERE m.sender='reader' AND m.withdrawn_at IS NULL AND m.permission=p.mode;
