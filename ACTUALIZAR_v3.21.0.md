# Actualizar a SOLIS Field Pro 3.21.0

«Armar con Claude» ahora se vincula al equipo del catálogo, acepta estado de hallazgos y tipo de mantención, y la ficha pública del QR muestra el horómetro y la próxima mantención por horas. Sin migraciones; se conservan tus informes y tu `wrangler.jsonc`.

1. Descarga el ZIP de `main` en una carpeta nueva y copia tu `wrangler.jsonc` actual dentro.
2. `npm install`, luego `node scripts/ci.mjs` y `node scripts/deploy.mjs` (Node.js 24).
3. Abre la aplicación con conexión, ciérrala y vuelve a abrirla. Comprueba `Field Pro · v3.21.0`.

Uso: al armar un informe con Claude, elige el **Equipo del catálogo** (o deja «Detectar por TAG o serie»). Para que se vea en el QR, emite el informe.
