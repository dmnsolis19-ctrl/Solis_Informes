# Actualizar a SOLIS Field Pro 3.23.0

Versión «integradores industriales»: 20 mejoras juntas (horómetro, repuestos, contratos, instrumentos, confiabilidad, ruta del día, portal del cliente y más). Trae **2 migraciones de base de datos (0006 y 0007)** que `scripts/deploy.mjs` aplica solas. Se conservan tus informes y tu `wrangler.jsonc`.

1. Descarga el ZIP de `main` en una carpeta nueva y copia tu `wrangler.jsonc` actual dentro.
2. `npm install`, luego `node scripts/ci.mjs` y `node scripts/deploy.mjs` (Node.js 24).
3. Abre la aplicación con conexión, ciérrala y vuelve a abrirla. Comprueba `Field Pro · v3.23.0`.
4. Actualiza todos los dispositivos (la app guarda datos nuevos; un teléfono con versión vieja no verá repuestos, contratos ni instrumentos hasta actualizar).

## Dónde está cada cosa

- **Vista general**: avisos (calibraciones, repuestos bajo mínimo, contratos por vencer, hallazgos) y la guía «Primeros pasos».
- **Confiabilidad**: indicadores con metas y semáforo, mantención por horómetro (botón «Crear visita»), ranking de equipos, árbol de activos y «Exportar todo a Excel».
- **Repuestos e insumos · Instrumentos y calibración · Contratos y SLA**: menú lateral. En repuestos usa «Registrar movimiento» (entrada, salida, ajuste).
- **Planner**: vistas «Ruta de hoy» y «Por horómetro»; al iniciar una visita se guarda hora y ubicación (opcional) y hay «Registrar salida».
- **Informe**: bloque de Seguridad y permiso de trabajo (LOTO), Instrumentos usados, importar mediciones desde Excel/CSV (pestaña Mediciones), comparar con otro informe, combinar gráficos.
- **Clientes → Portal del cliente**: crea un enlace de solo lectura (sin hallazgos internos, fotos ni precios); se puede desactivar o cambiar.
- **Ctrl/⌘ + K**: búsqueda global. **Sincronización**: estado de tus datos.
- **Empresas y marca → Metas de indicadores**: cumplimiento, puntualidad y días para cerrar.
- El resumen semanal por correo (lunes) usa el correo opcional que ya tengas configurado; si no, no se envía nada.
