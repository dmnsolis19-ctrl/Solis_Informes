# Actualizar de 3.16.0 a SOLIS Field Pro 3.16.1

Corrección de la lectura de fotografías. No hay migraciones de base de datos, no cambia la sincronización ni IndexedDB, y conserva tu `wrangler.jsonc`.

1. Descarga el ZIP de `main` en una carpeta nueva.
2. `npm install`, luego `node scripts/ci.mjs` y `node scripts/deploy.mjs` (Node.js 24).
3. Abre la aplicación con conexión, cierra y vuelve a abrir. Comprueba `Field Pro · v3.16.1`.

Si una foto del teléfono no se puede agregar y el mensaje menciona HEIC: en la cámara del teléfono cambia el formato a «Más compatible» / JPG, o toma la foto desde el botón «Cámara / galería».
