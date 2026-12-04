# Actualizar de 3.15.0 a SOLIS Field Pro 3.16.0

Esta entrega agrega las marcas sobre fotografías y mejora la legibilidad. No hay migraciones de base de datos, no cambia la sincronización ni IndexedDB, y conserva tu `wrangler.jsonc` y los identificadores de D1/R2.

1. Descarga un respaldo de cada dispositivo con cambios pendientes.
2. Actualiza el repositorio conectado a Cloudflare con esta versión (fusiona el pull request o descarga el ZIP de `main`). Conserva tu `wrangler.jsonc` actual.
3. Compilación: `node scripts/ci.mjs`. Despliegue: `node scripts/deploy.mjs`. Usa Node.js 24.
4. Abre la aplicación con conexión, cierra y vuelve a abrir. Comprueba `Field Pro · v3.16.0`.

## Cómo marcar una fotografía

En el informe, pestaña **Evidencias** → **Marcar evidencia** en la foto:
- Elige la herramienta (Lápiz, Flecha, Círculo, Recuadro, Número, Texto), el color y el grosor.
- Arrastra para dibujar flechas, círculos y recuadros. Toca para poner un número o un texto (escribe y pulsa Enter).
- **Deshacer** / **Rehacer** corrigen errores; **Limpiar marcas** empieza de nuevo.
- Escribe una descripción de la copia y pulsa **Guardar copia anotada**. La foto original queda intacta y la copia anotada se agrega al informe.
