# Actualizar a SOLIS Field Pro 3.25.0

«Visita a terreno → Cotización» completo: lista de precios, borrador de cotización con IA (o con Claude, sin costo) y notas de voz. **Hay una migración de base de datos (0008, lista de precios)**: `node scripts/deploy.mjs` la aplica sola y conserva todos tus datos. Tu `wrangler.jsonc` no cambia.

1. Descarga el ZIP en una carpeta nueva y copia tu `wrangler.jsonc` actual dentro.
2. `npm install`, luego `node scripts/ci.mjs` y `node scripts/deploy.mjs` (Node.js 24).
3. Abre la aplicación con conexión, ciérrala y vuelve a abrirla. Comprueba `Field Pro · v3.25.0`.

## Qué hay de nuevo
- **Lista de precios** (menú izquierdo): código, descripción, unidad, categoría, costo, precio de venta, proveedor, fecha del precio y estado. Importa desde Excel o CSV (con vista previa: nuevos, cambios y errores por fila). Solo administrador y supervisor la editan. El costo y el proveedor son internos: nunca salen en el PDF, el enlace público, el portal del cliente ni se envían a la IA. Los técnicos reciben la lista sin costo ni proveedor.
- **Propuestas**: botón «Agregar desde mi lista de precios». El precio se copia a la propuesta en ese momento (si luego cambias la lista, la propuesta no cambia). Avisa cuando un precio tiene más de 60 días.
- **Borrador de cotización** (nuevo paso «Borrador» en la visita): la IA de Cloudflare (Workers AI, sin costo extra) propone alcance, exclusiones, partidas y preguntas pendientes. Tú aceptas, editas o descartas cada cosa. **La IA nunca escribe precios**: las partidas toman el precio de tu lista por código; sin código quedan «Por cotizar». No inventa medidas, cantidades, marcas ni secciones, y no afirma cumplimiento de normas. Tiene límite diario por usuario (`AI_QUOTE_DAILY_LIMIT`, 10 por defecto).
- **Armar con Claude (sin costo)**: copias un texto, lo pegas en Claude, y pegas la respuesta de vuelta; pasa por las mismas validaciones.
- **Sin conexión**: el botón dice «Se generará cuando haya conexión». Al volver la señal la app te avisa y tú confirmas; no gasta IA por su cuenta.
- **Notas de voz** (paso «Qué necesita»): graba hasta 3 minutos (o carga un audio). Se guarda en la tablet; cuando tú lo pides se transcribe con Workers AI, revisas el texto antes de agregarlo, y la app te pregunta si **conservas o borras el audio**.

## Qué probar en la tablet
1. Lista de precios → «Importar desde Excel o CSV» con columnas Código, Descripción, Precio de venta (el resto es opcional).
2. Nueva visita → elige iluminación y tablero → graba una nota de voz → Transcribir → Agregar al texto → elige Borrarlo o Conservarlo.
3. Paso «Borrador» → Generar borrador con IA → acepta partidas → Resumen → Crear propuesta: verás los precios de tu lista y «Por cotizar» donde no hay código.
4. Apaga el internet, pide el borrador (queda anotado), vuelve a conectar y confirma «Generar ahora».

## Límites que conviene conocer
- El audio se guarda solo en la tablet (no se sincroniza a otros equipos) y máximo 6 notas por visita.
- La IA mira como máximo 8 fotos por borrador; la visita admite 24 fotos.
- Tu lista de precios puede quedar con precios antiguos: la app avisa a los 60 días, pero no los actualiza sola.
