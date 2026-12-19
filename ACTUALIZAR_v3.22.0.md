# Actualizar a SOLIS Field Pro 3.22.0

Planner: botón **Ya se hizo** para cerrar una visita que se realizó y no se registró. Sin migraciones; se conservan tus informes y tu `wrangler.jsonc`.

1. Descarga el ZIP de `main` en una carpeta nueva y copia tu `wrangler.jsonc` actual dentro.
2. `npm install`, luego `node scripts/ci.mjs` y `node scripts/deploy.mjs` (Node.js 24).
3. Abre la aplicación con conexión, ciérrala y vuelve a abrirla. Comprueba `Field Pro · v3.22.0`.

Uso: Planner → en la visita vencida, **Ya se hizo** → elige la fecha en que se hizo → «Contar desde la fecha en que se hizo» (recomendado) o «Mantener el calendario actual».
