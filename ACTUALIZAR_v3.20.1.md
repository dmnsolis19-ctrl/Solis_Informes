# Actualizar a SOLIS Field Pro 3.20.1

Ajuste menor: «Armar con Claude» acepta hasta 60 descripciones de foto. Sin migraciones y se conserva tu `wrangler.jsonc`.

1. Descarga el ZIP de `main` en una carpeta nueva y copia tu `wrangler.jsonc` actual dentro.
2. `npm install`, luego `node scripts/ci.mjs` y `node scripts/deploy.mjs` (Node.js 24).
3. Abre la aplicación con conexión, ciérrala y vuelve a abrirla. Comprueba `Field Pro · v3.20.1`.
