# Actualizar a SOLIS Field Pro 3.26.0

Nueva **Agenda** para toda la empresa. **Sin migraciones**: usa las visitas que ya existen, se conservan tus datos y tu `wrangler.jsonc`.

1. Descarga el ZIP de `main` en una carpeta nueva y copia tu `wrangler.jsonc` actual dentro.
2. `npm install`, luego `node scripts/ci.mjs` y `node scripts/deploy.mjs` (Node.js 24).
3. Abre la aplicación con conexión, ciérrala y vuelve a abrirla. Comprueba `Field Pro · v3.26.0`.

## Cómo usarla
- Menú **Agenda** → **Agendar**: fecha, hora (opcional), duración, tipo de trabajo, cliente (guardado, o nombre y teléfono si te llaman), lugar, descripción y técnico responsable. Si se cruza con otra cita de la misma persona o el día queda pasado de 8 horas, te avisa antes de guardar.
- **Pregunta de disponibilidad**: escribe «¿tengo ocupado el 7 y el 8?», «del 7 al 10», «mañana», «el lunes» o «la próxima semana». Responde qué hay esos días, quién está libre y los próximos días con espacio, con botón para agendar ahí. Funciona sin conexión y no usa IA.
- **Varias personas**: ves toda la empresa, solo tu agenda o la de otro técnico. El administrador y el supervisor asignan la cita a cualquier técnico; un técnico agenda para sí mismo.
- Cada cita es una visita: se ve también en el Planner, se inicia con «Iniciar visita» (crea el informe) y se puede reprogramar, reasignar o cancelar como las demás.
- La Vista general muestra «Tu agenda» con lo de hoy y mañana (con teléfono para llamar), y el resumen diario por correo (si lo tienes activado) incluye la hora y el teléfono.

## Límites que conviene conocer
- Una cita sin duración cuenta como media jornada (4 h) y la jornada se calcula de 8 h.
- Los avisos son al abrir la app y por el correo diario; todavía no hay notificación push en el teléfono.
- La respuesta de disponibilidad reconoce los modos de decir fechas más comunes; si no entiende, lo dice y no inventa.
