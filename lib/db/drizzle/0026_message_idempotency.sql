-- Retry-safe message creation. NULL keys preserve compatibility with older clients.
ALTER TABLE messages ADD COLUMN IF NOT EXISTS client_message_id text;

CREATE UNIQUE INDEX IF NOT EXISTS messages_sender_match_client_id_uidx
  ON messages (sender_id, match_id, client_message_id)
  WHERE client_message_id IS NOT NULL;
