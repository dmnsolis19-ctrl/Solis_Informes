# Actualizar a SOLIS Field Pro 3.18.0

Incluye todo lo de 3.16.0, 3.16.1 y 3.17.0 si aún no las desplegaste. **Hay cambios en el Worker**, así que hay que desplegar. No hay migraciones de base de datos y se conserva tu `wrangler.jsonc`.

1. Descarga el ZIP de `main` en una carpeta nueva y copia tu `wrangler.jsonc` actual dentro.
2. `npm install`, luego `node scripts/ci.mjs` y `node scripts/deploy.mjs` (Node.js 24).
3. Abre la aplicación con conexión, ciérrala y vuelve a abrirla. Comprueba `Field Pro · v3.18.0`.

## IA sin costo adicional

- «Armar con IA» usa Workers AI de tu cuenta de Cloudflare (el enlace `"ai"` ya está en tu `wrangler.jsonc`). Workers AI incluye un uso diario gratuito; revisa tu consumo en el panel de Cloudflare (Workers AI) para confirmar que no pasas del plan que tienes. Para gastar menos: pon `"AI_VISION": "off"` en `vars` (no analiza fotos) o baja `AI_DRAFT_DAILY_LIMIT`.
- «Armar con Claude» no usa ninguna API: usas tu propia conversación con Claude y pegas el resultado en la aplicación.
