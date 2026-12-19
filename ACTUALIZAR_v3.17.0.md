# Actualizar de 3.16.1 a SOLIS Field Pro 3.17.0

Nueva plantilla firmable de sistema híbrido. **Incluye un cambio en el Worker** (ruta de firmas), así que hay que desplegar. No hay migraciones de base de datos, no cambia IndexedDB y conserva tu `wrangler.jsonc`.

1. Descarga el ZIP de la rama en una carpeta nueva.
2. `npm install`, luego `node scripts/ci.mjs` y `node scripts/deploy.mjs` (Node.js 24).
3. Abre la aplicación con conexión, cierra y vuelve a abrir. Comprueba `Field Pro · v3.17.0`.

Cómo se usa: Nuevo informe → Puesta en marcha sistema híbrido. Completa el informe, envíalo a revisión y apruébalo. En la pestaña «Revisión» aparecen las firmas: primero el técnico y luego el cliente (con el dedo). Después se emite. Si hay que cambiar algo tras la firma del cliente, se crea una nueva revisión.
