# Actualizar a SOLIS Field Pro 3.19.0

Eventos sobre los gráficos. **Cambia el Worker** (valida los eventos), así que hay que desplegar. No hay migraciones y se conserva tu `wrangler.jsonc`.

1. Descarga el ZIP de `main` en una carpeta nueva y copia tu `wrangler.jsonc` actual dentro.
2. `npm install`, luego `node scripts/ci.mjs` y `node scripts/deploy.mjs` (Node.js 24).
3. Abre la aplicación con conexión, ciérrala y vuelve a abrirla. Comprueba `Field Pro · v3.19.0`.

Cómo se usa: en el informe, pestaña Mediciones, en un gráfico de línea pulsa **Marcar evento**, elige la hora y escribe qué pasó.
