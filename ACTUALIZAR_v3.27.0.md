# Actualizar a SOLIS Field Pro 3.27.0

Avisos en el teléfono para la Agenda, y botones **Llamar**, **WhatsApp** y **Cómo llegar** en cada cita. **Hay una migración (0009, dispositivos con avisos)**: `node scripts/deploy.mjs` la aplica sola y conserva tus datos.

1. Descarga el ZIP de `main` en una carpeta nueva y copia tu `wrangler.jsonc` actual dentro.
2. `npm install`, luego `node scripts/ci.mjs` y `node scripts/deploy.mjs` (Node.js 24).
3. Abre la aplicación con conexión, ciérrala y vuelve a abrirla. Comprueba `Field Pro · v3.27.0`.

Los botones Llamar, WhatsApp y Cómo llegar funcionan desde ya. Para los **avisos** falta un paso de una sola vez:

## Activar los avisos (una sola vez, solo el administrador)
Los avisos usan llaves propias de tu aplicación (estándar «VAPID»; sin costo ni servicios de terceros).

1. En la carpeta del proyecto: `node scripts/vapid.mjs`. Muestra dos valores: `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY`.
2. Guarda cada uno como secreto de Cloudflare (te pide pegar el valor; **no se los pegues a nadie ni los subas a GitHub**):
   - `npx wrangler secret put VAPID_PUBLIC_KEY`
   - `npx wrangler secret put VAPID_PRIVATE_KEY`
3. Vuelve a ejecutar `node scripts/deploy.mjs` (o espera: los secretos se aplican de inmediato).
4. En cada teléfono o tablet: abre la **Agenda** → «Activar avisos» → acepta el permiso → «Enviar aviso de prueba».

En **iPhone/iPad** primero hay que instalar la app (Safari → Compartir → «Agregar a inicio») y abrirla desde el ícono; si no, el sistema no permite avisos. En Android funciona desde el navegador o instalada.

## Qué avisa
- **Cada mañana** (con el cron diario que ya tienes): «Hoy tienes N citas» con las horas y nombres. Cada persona recibe solo las suyas.
- **Recordatorio antes de cada cita con hora** (por omisión 60 minutos antes). Requiere un segundo horario en tu `wrangler.jsonc`, dentro de `triggers.crons`, así:
  ```
  "crons": ["0 11 * * *", "*/15 * * * *"]
  ```
  El horario nuevo solo manda recordatorios; el correo diario y las copias de respaldo siguen saliendo una vez al día. Para cambiar la anticipación agrega la variable `PUSH_LEAD_MINUTES` (entre 10 y 240). Si no agregas el segundo horario, recibes solo el resumen de la mañana.

## Límites que conviene conocer
- Los avisos dependen de que el sistema del teléfono los entregue: con el ahorro de batería muy agresivo pueden llegar tarde.
- Un dispositivo que deja de recibir (app desinstalada, permiso retirado) se borra solo al primer aviso fallido.
- Solo se avisan las citas asignadas a la persona; las citas «sin técnico» no avisan a nadie.
