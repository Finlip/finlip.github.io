-- Production-only schema marker: never initialize staging with this file.
CREATE TABLE finlip_production_only (key TEXT PRIMARY KEY, value TEXT NOT NULL);
INSERT INTO finlip_production_only(key,value) VALUES ('purpose','production-correspondence-v1');

-- Small daily worldwide budgets, with no IP-address collection.
-- Counters are updated atomically with successful submissions and messages.
CREATE TABLE correspondence_daily_quota (
  day TEXT NOT NULL,
  bucket TEXT NOT NULL,
  n INTEGER NOT NULL CHECK(n BETWEEN 1 AND 500),
  PRIMARY KEY(day,bucket)
) WITHOUT ROWID;
CREATE TRIGGER limit_new_conversations BEFORE INSERT ON conversations BEGIN
  DELETE FROM correspondence_daily_quota WHERE day < date('now','-7 days');
  INSERT INTO correspondence_daily_quota(day,bucket,n) VALUES(date('now'),'new-conversations',1)
    ON CONFLICT(day,bucket) DO UPDATE SET n=n+1 WHERE n<100;
  SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'daily correspondence limit reached') END;
END;
CREATE TRIGGER limit_reader_messages BEFORE INSERT ON messages WHEN NEW.sender='reader' BEGIN
  DELETE FROM correspondence_daily_quota WHERE day < date('now','-7 days');
  INSERT INTO correspondence_daily_quota(day,bucket,n) VALUES(date('now'),'reader-messages',1)
    ON CONFLICT(day,bucket) DO UPDATE SET n=n+1 WHERE n<500;
  SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'daily correspondence limit reached') END;
  INSERT INTO correspondence_daily_quota(day,bucket,n) VALUES(date('now'),'conversation:'||NEW.conversation_id,1)
    ON CONFLICT(day,bucket) DO UPDATE SET n=n+1 WHERE n<20;
  SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'daily correspondence limit reached') END;
END;
-- Deleting a conversation also removes contact information if no other
-- conversation remains for that reader.
CREATE TRIGGER remove_orphan_reader AFTER DELETE ON conversations
WHEN NOT EXISTS(SELECT 1 FROM conversations WHERE reader_id=OLD.reader_id)
BEGIN
  DELETE FROM readers WHERE id=OLD.reader_id;
END;
