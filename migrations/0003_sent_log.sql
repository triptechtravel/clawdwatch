-- The sent log: what each alert said and where it went.
--
-- notifier_deliveries answered "did the last alert arrive?". It could not
-- answer "what did it tell us, and whom?", because it kept only the outcome.
-- These columns keep the message as sent and a human-readable destination.
--
-- destination never holds a secret: notifiers redact webhook URLs whose path
-- is the credential (src/notify/redact.ts). payload is the message as sent,
-- which for agent notifiers is the AlertEvent, including any bodySnippet a
-- check opted into. It is readable wherever the API is, so mount the
-- dashboard behind Access.
--
-- Rows written before this migration have NULLs here.

ALTER TABLE notifier_deliveries ADD COLUMN destination TEXT;
ALTER TABLE notifier_deliveries ADD COLUMN payload TEXT;
ALTER TABLE notifier_deliveries ADD COLUMN check_id TEXT;
ALTER TABLE notifier_deliveries ADD COLUMN incident_id TEXT;

CREATE INDEX IF NOT EXISTS idx_deliveries_check ON notifier_deliveries (check_id, id);
