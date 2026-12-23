# Actualizar a SOLIS Field Pro 3.24.0

Fase 1 de «Visita a terreno → Cotización»: visita guiada con la tablet, resumen que el cliente confirma y propuesta en borrador con partidas «Por cotizar». **Sin migraciones**; se conservan tus informes y tu `wrangler.jsonc`.

1. Descarga el ZIP en una carpeta nueva y copia tu `wrangler.jsonc` actual dentro.
2. `npm install`, luego `node scripts/ci.mjs` y `node scripts/deploy.mjs` (Node.js 24).
3. Abre la aplicación con conexión, ciérrala y vuelve a abrirla. Comprueba `Field Pro · v3.24.0`.

## Cómo usarla en la tablet
1. Vista general → **Nueva visita**. Elige un cliente guardado o crea uno con nombre y teléfono.
2. Pasos: Cliente → Trabajo (iluminación, tablero, o ambos) → Fotos (cámara; **Marcar** para dibujar con el dedo) → Qué necesita → Datos (cada respuesta guarda su origen: medido, informado, estimado o por verificar) → Resumen → Propuesta.
3. En **Resumen**, el cliente revisa lo que se entendió y firma con el dedo. Si cambias algo después, la app avisa que hay que confirmar de nuevo.
4. **Crear propuesta** genera un borrador vinculado al levantamiento, con una partida «Por cotizar» por trabajo. Una partida por cotizar no es gratis: no se puede enviar a revisión hasta ponerle precio.
5. Puedes salir en cualquier momento («Salir y seguir después»): la visita se continúa desde la Vista general, también sin conexión.

Todavía no incluye lista de precios, IA ni audio dentro de la visita (fases 2, 3 y 4).
