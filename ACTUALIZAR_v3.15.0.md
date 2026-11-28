# Actualizar de 3.14.0 a SOLIS Field Pro 3.15.0

Esta entrega agrega las etiquetas QR de equipos con el logo de la empresa. No hay migraciones de base de datos, no cambia la sincronización ni IndexedDB, y conserva tu `wrangler.jsonc` y los identificadores de D1/R2.

1. Descarga un respaldo de cada dispositivo con cambios pendientes.
2. Actualiza el repositorio conectado a Cloudflare con esta versión (fusiona el pull request o descarga el ZIP de `main`). Conserva tu `wrangler.jsonc` actual.
3. Compilación: `node scripts/ci.mjs`. Despliegue: `node scripts/deploy.mjs`. Usa Node.js 24.
4. Abre la aplicación con conexión, cierra y vuelve a abrir. Comprueba `Field Pro · v3.15.0`.

## Cómo generar e instalar las etiquetas

1. **Empresas y marca:** sube tu logo y revisa los colores (los usa la etiqueta).
2. **Equipos e historial:** crea o revisa cada equipo (TAG, nombre, marca, modelo).
3. **Muy importante:** genera las etiquetas abriendo la plataforma desde su **dirección definitiva** (la que usarás siempre). El QR guarda esa dirección; si luego cambia el dominio, habrá que reimprimir.
4. Etiqueta individual: abre el equipo → «Etiqueta QR» → «Imprimir etiqueta», «Descargar SVG» o «Descargar PNG». Hoja completa: «Imprimir etiquetas QR» (8 por hoja A4; en el diálogo de impresión elige escala 100 %, sin márgenes extra).
5. Imprime en vinilo o papel adhesivo resistente (idealmente laminado) y pégalo en una superficie limpia y seca del equipo.
6. Prueba con la cámara de un teléfono: debe abrir la plataforma con el historial del equipo (quien escanea necesita iniciar sesión y sincronizar la primera vez).
