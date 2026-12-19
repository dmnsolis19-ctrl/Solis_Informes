-- 0006 · Portal del cliente (enlace público de solo lectura). Solo agrega una tabla: no modifica ni elimina datos existentes.
-- El token es el secreto del enlace que se entrega al cliente; se puede desactivar o regenerar sin tocar el cliente.
CREATE TABLE customer_portal (
  token TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  rotated_at TEXT
);
CREATE UNIQUE INDEX customer_portal_customer ON customer_portal(workspace_id, customer_id);
