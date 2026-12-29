-- 0009 · Avisos push de la agenda: un registro por dispositivo suscrito. No toca datos existentes.
CREATE TABLE push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  user_id TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_ok_at TEXT
);
CREATE INDEX push_subscriptions_user ON push_subscriptions(user_id);
CREATE INDEX push_subscriptions_workspace ON push_subscriptions(workspace_id);
