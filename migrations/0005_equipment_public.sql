-- 0005 · Ficha pública de equipos (QR). Solo agrega una tabla: no modifica ni elimina datos existentes.
-- El token es el secreto del enlace impreso en la etiqueta; se puede desactivar o regenerar sin tocar el equipo.
CREATE TABLE equipment_public (
  token TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  equipment_id TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  rotated_at TEXT
);
CREATE UNIQUE INDEX equipment_public_equipment ON equipment_public(workspace_id, equipment_id);
