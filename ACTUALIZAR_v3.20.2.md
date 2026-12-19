# Actualizar a SOLIS Field Pro 3.20.2

Control por horómetro (horómetro actual, próximo mantenimiento y fecha aproximada) disponible en cualquier plantilla. Sin migraciones; se conservan tus informes y tu `wrangler.jsonc`.

1. Descarga el ZIP de `main` en una carpeta nueva y copia tu `wrangler.jsonc` actual dentro.
2. `npm install`, luego `node scripts/ci.mjs` y `node scripts/deploy.mjs` (Node.js 24).
3. Abre la aplicación con conexión, ciérrala y vuelve a abrirla. Comprueba `Field Pro · v3.20.2`.

Uso: en tu informe, pestaña **Equipos**, bloque **Control por horómetro**.
