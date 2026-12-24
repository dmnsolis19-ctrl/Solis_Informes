# SOLIS Field Pro 3.25.0

Plataforma para informes técnicos, diagnósticos, evaluaciones de terreno, propuestas y seguimiento de intervenciones. Conserva el trabajo local y sincroniza con Cloudflare al recuperar conexión, con la aplicación abierta.

**Si ya está publicada, empieza por [ACTUALIZAR_v3.25.0.md](ACTUALIZAR_v3.25.0.md). Conserva tu `wrangler.jsonc` actual.** El ZIP de actualización lo excluye para proteger tu Worker y los identificadores de D1/R2.

Para una instalación nueva, copia `wrangler.example.jsonc` como `wrangler.jsonc` y sigue [docs/GITHUB_CLOUDFLARE.md](docs/GITHUB_CLOUDFLARE.md).

## Novedades 3.25.0

**Visita a terreno → Cotización (fase 1).** Botón «Nueva visita» en la Vista general: cliente, tipo de trabajo (circuito de iluminación, tablero nuevo o derivación), fotos con marcas, lo que pidió el cliente, preguntas con origen del dato (medido, informado, estimado, por verificar), lista de apoyo RIC editable (sin textos de norma), resumen que el cliente confirma con firma y propuesta en Borrador vinculada. Las partidas **«Por cotizar»** se distinguen de las gratuitas, no se muestran como $0 y bloquean la revisión, la aprobación y la emisión. Sin migraciones.

## Novedades 3.23.0

Versión industrial, 20 mejoras en una: **horómetro** (Planner «Por horómetro» y creación de visitas), **jerarquía de activos** (equipo padre e hijos, criticidad A/B/C), **repuestos e insumos** con movimientos y alerta de mínimo, **contratos y SLA**, **indicadores de confiabilidad** (MTBF, MTTR, cumplimiento, riesgo) con **metas y semáforo**, **gráficos combinados**, **instrumentos y calibraciones** (se agregan al informe), **permisos de trabajo y LOTO**, **comparar dos informes**, **importar mediciones desde Excel/CSV**, **hora y ubicación de llegada/salida**, **Ruta de hoy**, **portal de solo lectura para el cliente**, **resumen semanal por correo**, **exportar todo a Excel**, **guía de primeros pasos**, **estado de sincronización**, **búsqueda global** (Ctrl/⌘+K). Dos migraciones (0006, 0007) aplicadas por `deploy.mjs`.

## Novedades 3.22.0

- **Planner: botón «Ya se hizo»** en cada visita pendiente. Si la mantención se hizo y no quedó registrada, la marcas como realizada con la fecha real; el plan puede contar las próximas visitas desde esa fecha o mantener el calendario. Queda en el cumplimiento del Planner con esa fecha.

## Novedades 3.21.0

- **«Armar con Claude» se vincula al equipo del catálogo**: detecta el equipo por TAG o número de serie (o lo eliges a mano). El informe toma cliente e instalación del catálogo y, al emitirse, aparece en la ficha pública del QR.
- El JSON ahora acepta el **tipo de mantención** y el **estado y la resolución de cada hallazgo**.
- La **ficha pública del QR** muestra el horómetro de la última mantención y la **próxima mantención por horas** (con fecha estimada si hay uso diario).

## Novedades 3.20.2

- **Control por horómetro en cualquier plantilla:** horómetro actual, intervalo de mantenimiento y uso promedio, con el próximo mantenimiento y la fecha aproximada en el informe. Antes solo aparecía en Mantenimiento de grupo electrógeno. El JSON de «Armar con Claude» también los trae.

## Novedades 3.20.1

- **Informes con Claude:** ahora admite hasta 60 descripciones de foto (antes 24), para informes con muchas evidencias.

## Novedades 3.20.0

- **Ficha pública del equipo por QR:** quien escanee la etiqueta ve, sin iniciar sesión, una pantalla profesional con la marca de tu empresa: datos del equipo, última y próxima mantención, historial de servicios emitidos con su resultado y botones de WhatsApp, llamada y correo. No muestra cliente, instalación, técnicos, hallazgos, fotos ni precios. Si escanea alguien con sesión iniciada en tu plataforma, pasa directo al equipo dentro de la aplicación. Se activa por equipo (administrador o supervisor), se puede desactivar o regenerar. Incluye una migración D1 nueva (`0005`), que el script de despliegue aplica solo.

## Novedades 3.19.0

- **Eventos en los gráficos:** marca «Arranque del generador», «Parada», «Cambio de filtro» u otro hecho sobre el gráfico; aparece como línea vertical en pantalla, en el visor dinámico, en el enlace del cliente y en el PDF.

## Novedades 3.18.0

- **Informes armados con IA o con Claude, sin costo:** el botón «Armar con IA» propone el texto y tú lo revisas bloque por bloque; «Armar con Claude» entrega la estructura para llenarla en tu conversación con Claude y la importa como borrador. Ver [docs/INFORME_CON_CLAUDE.md](docs/INFORME_CON_CLAUDE.md).
- **Gráficos dinámicos para mostrar en terreno**, gráfico de barras para comparar mediciones y código QR del enlace del cliente.
- Requiere desplegar el Worker.

## Novedades 3.17.0

- **Informe firmable de sistema híbrido:** plantilla «Puesta en marcha sistema híbrido (generador + paneles + baterías)» con equipos, mediciones y checklist precargados, y firma táctil del técnico responsable y del cliente con el informe Aprobado. El PDF A4 muestra ambas firmas con nombre, cargo, fecha y folio. Requiere desplegar el Worker.

## Novedades 3.16.1

- **Fotografías que no se podían leer:** si una foto falla (por ejemplo, en formato HEIC o aún sin descargar de la nube), ya no se detiene todo ni aparece el mensaje técnico en inglés: se agregan las demás y se explica en español qué hacer con la que falló. La decodificación hace tres intentos antes de rendirse (también reduce fotos enormes al leerlas).

## Novedades 3.16.0

- **Marcado de fotografías:** flecha, círculo, recuadro, número (1, 2, 3…), texto y lápiz, con 6 colores, 3 grosores, deshacer, rehacer y descripción de la copia anotada. El original nunca se modifica.
- **Más legible y cómodo:** ningún texto baja de 11 px (antes había textos de 7 a 10 px en casi todas las pantallas), el informe nuevo abre arriba, la sombra del menú ya no se ve en el borde, el aviso no tapa la barra inferior y los botones táctiles responden al pulsar.
- Solo interfaz: sin migraciones ni cambios de sincronización.

## Novedades 3.15.0

- **Etiquetas QR de equipos con tu logo:** cada equipo genera una etiqueta de 90 × 55 mm (QR con el logo al centro, TAG, nombre, marca/modelo y empresa). Imprímela, descárgala en SVG o PNG, o imprime una hoja A4 con 8 etiquetas desde «Equipos e historial → Imprimir etiquetas QR».
- **Escanear abre el historial:** al escanear el QR con la cámara del teléfono se abre el equipo con sus informes, hallazgos, acciones y ahora su **mantenimiento programado** (próximas visitas y últimas realizadas). Si el equipo aún no está en el dispositivo, la app espera la sincronización y avisa qué hacer.
- Solo interfaz: sin migraciones ni cambios de sincronización.

## Novedades 3.14.0

- **Vista general según tu rol:** el administrador o supervisor ve arriba «Qué requiere atención» (visitas vencidas, de hoy y sin técnico, con las más atrasadas); el técnico ve «Mis visitas de hoy» con el botón «Iniciar visita». Los clientes no lo ven. Solo interfaz.

## Novedades 3.13.0

- **Navegación inferior en el celular:** Inicio, Planner, Informes, Equipos y «Más» (abre el menú completo). Cada opción del menú lateral tiene ahora su propio icono.
- **Visitas del Planner en el celular:** una acción principal visible y «Más acciones» para Reasignar, Reprogramar, Cancelar y Abrir / editar. En pantallas grandes todo se ve como antes.
- Solo interfaz: sin migraciones ni cambios de sincronización.

## Novedades 3.12.0

- **Inicio más claro:** cifras arriba, filtros plegados bajo «Filtrar», sin titular repetido y tablas sin encabezados cortados. Planner sin filtros ni botón duplicado cuando no hay planes. Solo interfaz.

## Novedades 3.11.0

- **Reprogramar visita:** los administradores y supervisores mueven una visita planificada a otra fecha desde el Planner, con aviso si ese día el técnico ya tiene visitas.
- **Cancelar visita:** con motivo opcional; la visita no se vuelve a generar y deja de contar en los indicadores.
- Ambas acciones protegen la visita de «Correr calendario» y de los cambios del plan.
- Sin migraciones ni cambios de sincronización.

## Novedades 3.10.0

- **Indicadores del Planner:** nueva vista «Indicadores» con cumplimiento, puntualidad, atraso promedio y vencidas abiertas de los últimos 30, 90 o 180 días, tabla por técnico y evolución mensual.
- **Exportar CSV** con el detalle de las visitas medidas.
- Sin migraciones ni cambios de sincronización.

## Novedades 3.9.0

- **Carga por técnico:** nueva vista «Carga» en el Planner con las visitas abiertas por responsable y por semana (más «Vencidas»); al elegir una celda se listan sus visitas.
- **Reasignar:** los administradores y supervisores cambian el responsable de una visita planificada; la visita queda protegida de «Correr calendario».
- **Pendientes cerrados:** los técnicos ven los planes en solo lectura y cerrar sesión ya no deja el dispositivo en modo local.
- Sin migraciones ni cambios de sincronización.

## Novedades 3.8.0

- **Calendario del Planner:** además de la lista por urgencia, las visitas se ven en un calendario mensual (semana desde el lunes) con filtros, navegación por mes y la lista de visitas del día elegido. La vista se recuerda en cada dispositivo; en móvil cada día muestra un contador.
- **Crear plan:** los cuadros de selección de equipos vuelven a su tamaño normal, junto al nombre, y la lista va ordenada por TAG.
- Sin migraciones ni cambios de sincronización.

## Novedades 3.7.0 · Planner de mantenimiento

- **Planner:** nueva entrada del menú con las visitas por urgencia (vencidos, hoy, esta semana, próximos 30 días) y filtros por técnico, cliente y equipo.
- **Planes con calendario fijo:** fecha ancla y periodicidad en días; las visitas se generan 90 días por adelantado y se inician como informe prellenado.
- **Correr calendario:** si una visita se hizo con retraso, se puede mantener el calendario o correrlo desde la fecha real. «Órdenes y mantenimiento» conserva «Programar siguiente».
- Detalle en [docs/USO_V3.md](docs/USO_V3.md#planner-de-mantenimiento).

## Novedades 3.6.0

- **Plantillas nuevas (18 en total):** FAT y SAT de PLC/SCADA, planta de tratamiento de agua (PTAP), almacenamiento con baterías y gestión de energía, y tableros con termografía. Lecturas y criterios de aceptación siguen vacíos: los define el responsable.
- **Gráficos en el documento:** tendencias de un parámetro del equipo entre visitas e importación de CSV (SOLIS Energy, Node-RED, registradores) con zona horaria, energía integrada en kWh y reducción de series largas. Aparecen en «Mediciones y pruebas», en pantalla y en el PDF.
- **Verificación pública:** al emitir se calcula una huella SHA-256; el documento lleva un QR hacia `/v/<código>`, que indica si está vigente, reemplazado o alterado sin mostrar su contenido. La firma del cliente guarda su fecha y hora.
- **Avisos y respaldos diarios:** resumen de pendientes por correo, respaldo de datos a R2 (con destino aparte opcional) y limpieza de enlaces caducados.
- **Fotografías y dictado:** hora y ubicación opcionales por fotografía y dictado por voz en los campos de texto.
- **Seguridad:** verificación en dos pasos (TOTP) con códigos de recuperación, registro de errores de los dispositivos y modelo de IA Llama 3.3 70B por defecto.
- **Calidad:** servidor dividido en módulos, pruebas de navegador (`npm run e2e`) y 100+ pruebas automáticas.

## Novedades 3.5.1

- Despliegue: `npm run deploy` ejecuta primero el build, para que los equipos instalados reciban siempre los archivos nuevos.
- Servidor: límite de intentos atómico, cabeceras HSTS y Permissions-Policy, acceso a archivos mediante `file_access` indexado y fotografías procesadas en paralelo. Se retiró la ruta heredada `/api/users`; el equipo se administra en `/api/team`.
- PWA: íconos `any` y `maskable` separados, ícono de iOS de 180 px, manifest completo con capturas e instrucciones de instalación.
- Privacidad: la aplicación ya no incluye datos de ninguna empresa; la primera empresa es neutra («Mi empresa») y se completa en *Empresas y marca*.
- Repositorio: `.gitignore`, integración continua en GitHub Actions, configuración de formato y documentación histórica en `docs/releases/`.
- 100 pruebas automáticas superadas.

## Novedades 3.5.0

- Estructura independiente por informe: orden, títulos, visibilidad opcional, saltos de página y hasta 20 secciones propias con párrafos o listas.
- Formatos rápidos Técnico, Ejecutivo e Inspección; espaciado normal/compacto, una/dos fotos por fila y textos de encabezado/pie.
- Guardar estructura como plantilla nueva de la empresa, conservando bloques y requisitos de origen, sin copiar datos del cliente ni el texto de las secciones propias.
- Plantillas favoritas por empresa y dispositivo, filtro de favoritas y buscador rápido de secciones e informes recientes.
- Atajos Ctrl/⌘+K para buscar y Ctrl/⌘+S para guardar; controles visibles equivalentes.
- Modo Claro, Oscuro o Dispositivo con preferencia conservada; el documento exportado mantiene su fondo de papel.

Base exacta: ZIP 3.4.0 proporcionado por el usuario. Se mantienen las trece bases, copias resguardadas y mejoras de sincronización. Consulta [docs/releases/REVISION_3.5.md](docs/releases/REVISION_3.5.md).

## Funciones conservadas de 3.4.0

- Bases de climatización, electricidad, automatización industrial y fotovoltaica; se conservan instrumentación, puesta en marcha, diagnósticos, fallas y servicios generales.
- Buscador por servicio y filtro por especialidad, conservando las plantillas propias para futuros trabajos.
- Protección contra guardados obsoletos entre pestañas: el informe ya guardado no se reemplaza y el borrador alternativo queda en **Copias resguardadas**.
- Recuperación como informe independiente, con nuevo folio, revisión y firmas propias; las copias también se incluyen en los respaldos.
- Recorrido documental Preparar → Revisar → Aprobar → Entregar con acceso al siguiente paso.
- Corrección del nombre del PDF descargado desde caché y lectura de configuración JSONC con comentarios y comas finales.

Consulta [docs/releases/REVISION_3.4.md](docs/releases/REVISION_3.4.md) para la procedencia de esta entrega y su validación.

## Novedades anteriores: 3.2.0

- Respaldo después de guardar el borrador y lectura consistente de todos los almacenes en una transacción.
- Vista previa de importación con recuentos, comprobación de referencias y protección contra IDs, TAG y folios duplicados.
- Recuperación de solicitudes de revisión como pendientes de revisión humana, sin enviarlas automáticamente.
- Lista de cambios pendientes por empresa y estado, con errores por registro y solicitudes de estado.
- Un registro rechazado no bloquea los demás envíos; las solicitudes simultáneas esperan la misma sincronización.
- Espacio estimado y persistencia real del navegador. Diagnóstico basado en la respuesta del servidor.

Consulta [docs/releases/REVISION_3.2.md](docs/releases/REVISION_3.2.md) para la revisión y los límites de la validación.

## Funciones

- Trece bases documentales y plantillas propias por empresa, con marca, logo, colores, estructura, encabezado y pie. Cada informe conserva una copia de su empresa y plantilla.
- Diseñador de bloques: texto, número, fecha, selección, tabla, fotografía y firma; orden configurable, condiciones de visibilidad y obligatoriedad. Historial central de versiones de plantilla.
- Directorio de clientes, instalaciones y equipos; historial por activo, fotografías, materiales y tendencias de mediciones con la misma variable y unidad.
- Panel de operaciones con filtros, estados, actividad por técnico, próximos trabajos y alertas por umbral, recurrencia o vencimiento.
- Hallazgos con prioridad, responsable, fecha, evidencia de cierre y referencias a fotografías. Tareas independientes para seguir pendientes sin modificar el documento emitido.
- Órdenes y planes derivados de documentos aprobados o emitidos. Planificación periódica mediante «Programar siguiente», sin duplicar una intervención ya programada.
- Flujo de servidor: Borrador → En revisión → Aprobado → Emitido. Revisión técnica, devolución motivada y auditoría. Emitidos bloqueados; cambios posteriores mediante revisión.
- Usuarios con roles administrador, técnico, supervisor, aprobador y cliente; empresas autorizadas por cuenta y organizaciones con espacios de datos separados.
- Portal restringido al cliente: sus documentos emitidos, anexos PDF, acciones y comentarios registrados.
- Etiquetas QR locales, lectura por cámara o imagen y búsqueda por TAG. Notas de voz guardadas en el dispositivo y transcripción revisable mediante Workers AI.
- Biblioteca de documentos autorizados, importación de texto, PDF original privado, conversión PDF a texto con Workers AI y consultas que muestran las fuentes utilizadas.
- IA para redactar con los datos del informe y revisión de coherencia basada en reglas. Las propuestas requieren aceptación del responsable.
- Documento A4, anexos PDF privados, impresión offline y PDF de servidor con páginas numeradas. Caché privada de PDF emitidos.
- Enlaces temporales revocables, WhatsApp, correo del dispositivo y entrega desde servidor mediante Resend configurado.
- PWA adaptable a teléfono, tablet y escritorio, sin CDN; guardado automático, respaldo, papelera, importación y conflictos visibles. Sincronización con reintentos, referencias ordenadas y control de cambios concurrentes.

[docs/USO_V3.md](docs/USO_V3.md) explica los recorridos y condiciones de cada función. [docs/VERIFICACION.md](docs/VERIFICACION.md) diferencia las pruebas realizadas de la validación pendiente en tu nube.

## Desarrollo y comprobación

Node.js 22.13 o superior; recomendado Node.js 24. Sin dependencias de ejecución instaladas con npm.

```bash
node scripts/dev.mjs
```

Abre `http://localhost:4173`. Windows: `INICIAR_APP.bat`.

El servidor de desarrollo usa SQLite y archivos locales. Para la primera instalación local, el código es `solis-local-installation-2026`; no funciona en Cloudflare. Usa un correo de prueba y contraseña de al menos 12 caracteres. Sus datos quedan en `.local-data/`, excluido del paquete. IA, transcripción, conversión PDF, correo y PDF de servidor necesitan sus servicios reales y no están simulados en la interfaz.

```bash
node scripts/ci.mjs
```

Las pruebas usan SQLite real mediante un adaptador D1, R2 en memoria y dobles para servicios externos. No consumen IA, envían correo ni despliegan recursos del usuario.

## Arquitectura

| Carpeta | Contenido |
|---|---|
| `public/` | Interfaz, reglas de dominio, IndexedDB y service worker |
| `worker/` | API por módulos (sincronización, documentos, seguridad, verificación, tareas diarias), sesiones y permisos |
| `migrations/` | Migraciones D1 0001 a 0004; historial, auditoría, verificación y seguridad |
| `scripts/` | Servidor local, CI, caché y despliegue |
| `tests/` | Dominio, migración, API, permisos, sincronización y offline |
| `e2e/` | Pruebas de navegador con Playwright (`npm run e2e`) |
| `docs/` | Instalación, uso y verificación; `docs/releases/` conserva las guías históricas |
| `.github/` | Integración continua |

Los QR usan bibliotecas locales con licencias incluidas en `THIRD_PARTY_NOTICES.md`.

## Conservación de datos y límites

Se conserva la base IndexedDB `solis-generator-maintenance` y sus registros al abrir en el mismo origen y perfil. Si cambias de dirección, navegador o dispositivo, exporta e importa un respaldo. Publicar código en GitHub no traslada datos locales. Las migraciones D1 conservan documentos, versiones e historial existentes.

Cada cuenta que trabaje offline debe usar un perfil propio del navegador. La sincronización se vincula a esa cuenta y organización. Los datos locales no se cifran por la aplicación; cerrar sesión conserva el trabajo del dispositivo. Cambiar permisos en el servidor evita nuevos accesos, pero no borra copias descargadas previamente.

Se necesita una primera apertura con internet para preparar la PWA. Las actualizaciones se activan después de guardar el borrador; esperan si hay un formulario abierto. La sincronización necesita sesión y aplicación abierta; no se garantiza con el navegador cerrado. Las solicitudes de aprobación offline permanecen pendientes hasta que el servidor comprueba permisos y versión.

Las alertas se calculan al consultar el panel. Esta entrega no envía avisos programados de forma desatendida. «Programar siguiente» genera la próxima intervención con una acción del usuario. Las firmas dibujadas son imágenes y no firmas digitales certificadas. La IA requiere revisión técnica; los servicios Cloudflare/Resend necesitan configuración y sus límites de consumo. No incluye facturación de suscripciones SaaS ni automatización de WhatsApp Business.
