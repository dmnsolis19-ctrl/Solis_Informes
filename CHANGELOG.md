# 3.27.0 · Avisos push de la agenda y contacto rápido · 29 de diciembre de 2026

- **Avisos push** (Web Push estándar con llaves VAPID propias, sin servicios de terceros ni costo): resumen de las citas de cada persona en la mañana y recordatorio antes de cada cita con hora. Se activan por dispositivo desde la Agenda, con aviso de prueba. Cifrado de extremo a extremo (RFC 8291) y firma VAPID; solo se envía a los servicios de avisos de los navegadores.
- Migración 0009 (`push_subscriptions`). `scripts/vapid.mjs` genera las llaves; se guardan con `wrangler secret put`. Un cron frecuente opcional (`*/15 * * * *`) manda solo recordatorios; el diario sigue igual.
- Botones **Llamar**, **WhatsApp** y **Cómo llegar** en las visitas con teléfono o dirección.

# 3.26.0 · Agenda de la empresa · 29 de diciembre de 2026

- **Agenda** multiusuario: agendar citas rápidas (fecha, hora, duración, tipo de trabajo, cliente o contacto, lugar, descripción, técnico), aviso de cruces de horario y de días llenos, y vista por persona o de toda la empresa.
- Pregunta de disponibilidad en lenguaje natural («¿tengo ocupado el 7 y el 8?») con días libres sugeridos y personas libres; sin IA, sin costo y sin conexión.
- Las citas son visitas (`workOrders`) marcadas `agenda`: aparecen en el Planner, se inician y reprograman igual; nuevos campos hora, duración, contacto, teléfono, lugar y tipo de trabajo. Sin migración.
- «Tu agenda» en la Vista general y hora/teléfono en el resumen diario por correo.

# 3.25.0 · Visita → Cotización completa: lista de precios, borrador con IA y audio · 24 de diciembre de 2026

- **Lista de precios** por empresa (nuevo tipo de registro `priceItems`, migración 0008): importación desde Excel/CSV con vista previa, aviso de precios de más de 60 días, costo y proveedor solo internos (no salen en PDF, enlace público, portal ni IA; los técnicos los reciben vacíos).
- Propuestas: «Agregar desde mi lista de precios»; el precio y la fecha se copian al agregar la partida.
- **Borrador de cotización** en la visita (`/api/ai/quote`, solo Workers AI): alcance, exclusiones, partidas y preguntas, con aceptar/editar/descartar. La IA nunca escribe precios (se buscan por código en la lista; código desconocido → «Por cotizar»), no dimensiona ni declara cumplimiento de normas, y todo se valida igual en servidor y cliente. Límite diario `AI_QUOTE_DAILY_LIMIT`. Ruta «Armar con Claude» sin costo.
- Sin conexión la IA queda pedida y se pide confirmación al volver la señal. **Notas de voz** de hasta 3 minutos con transcripción revisable (Workers AI) y elección de conservar o borrar el audio.
- Pruebas automáticas y de navegador ampliadas.

# 3.24.0 · Visita guiada a terreno (fase 1 de Visita → Cotización) · 23 de diciembre de 2026

- «Nueva visita»: levantamiento guiado en la tablet (cliente, trabajo, fotos con marcas, necesidad, datos con origen, lista RIC editable, resumen con confirmación firmada y propuesta en Borrador vinculada). Todo se guarda en la tablet y se puede continuar sin conexión.
- Partidas «Por cotizar»: distintas de una partida gratuita, no se muestran como $0 y bloquean el paso a revisión, aprobación y emisión (cliente y servidor).
- La propuesta creada desde una visita registra su origen en Borrador (`derivedFrom.via = 'visita'`); `deriveDocument` no cambia y exige origen aprobado o emitido como antes.
- Los documentos ya emitidos y los informes antiguos no cambian. Sin migraciones. 373 pruebas automáticas y 53 pruebas de navegador superadas.

# 3.23.0 · Gestión industrial completa · 19 de diciembre de 2026

- 20 mejoras: horómetro (pronóstico y visitas), jerarquía de activos y criticidad, repuestos con movimientos, contratos y SLA, indicadores de confiabilidad con metas, gráficos con varias series, instrumentos y calibraciones, permisos de trabajo/LOTO, comparación de informes, importación de mediciones Excel/CSV, hora y ubicación de llegada/salida, Ruta de hoy, portal del cliente, resumen semanal por correo, exportación a Excel, guía de primeros pasos, panel de sincronización, búsqueda global.
- Migraciones 0006 (portal del cliente) y 0007 (nuevos tipos de registro); `deploy.mjs` las aplica automáticamente.
- Límites conocidos: la disponibilidad % no se calcula; MTBF y MTTR son aproximaciones desde los informes; la ubicación es opcional; el correo semanal requiere el correo opcional ya configurado.
- 363 pruebas automáticas y 53 pruebas de navegador superadas.

# 3.22.0 · Planner: «Ya se hizo» · 19 de diciembre de 2026

- Cada visita Planificada tiene el botón **Ya se hizo**: eliges la fecha real (hasta un año atrás, no futura) y la visita queda Completada con la nota «Realizada el AAAA-MM-DD.». Si pertenece a un plan, eliges entre **contar desde esa fecha** (corre el calendario) o **mantener el calendario**.
- Los indicadores de cumplimiento y puntualidad del Planner usan esa fecha para las visitas cerradas a mano (antes quedaban «sin fecha de realización»).
- Sin migración. 339 pruebas automáticas superadas y 47 pruebas de navegador superadas.

# 3.21.0 · Informes de Claude ligados al equipo y ficha QR más completa · 19 de diciembre de 2026

- «Armar con Claude» tiene el selector **Equipo del catálogo**: por defecto detecta el equipo por TAG o serie del JSON; también puedes elegirlo o no vincular. Al vincular, cliente e instalación vienen del catálogo (el catálogo manda sobre el JSON; los datos extra del JSON se conservan) y el informe aparece en la ficha pública del equipo cuando se emite.
- El JSON acepta `maintenanceType` (si coincide con las opciones de la plantilla) y, por hallazgo, `status` (Pendiente, En curso, Resuelto) y `resolution`.
- La ficha pública del QR muestra las horas del horómetro en la última mantención y, si no hay orden de trabajo abierta, la próxima mantención por horómetro (fecha estimada si hay uso diario).
- Sin migración. 338 pruebas automáticas superadas y 46 pruebas de navegador superadas.

# 3.20.2 · Control por horómetro en cualquier plantilla · 19 de diciembre de 2026

- En «Equipos» del editor hay un bloque **Control por horómetro** para todas las plantillas: horómetro actual, intervalo de mantenimiento (250 h por defecto) y uso promedio (h/día). El informe y el PDF muestran el horómetro, el **próximo mantenimiento** (lectura + intervalo) y la **fecha estimada** (fecha del servicio + intervalo ÷ uso diario) cuando hay una lectura. Los informes ya creados no cambian ni se pierden datos.
- «Armar con Claude» acepta `schedule` (hourmeter, interval, avgDailyHours) y lo incluye en la estructura de Mantenimiento de grupo electrógeno.
- Sin migración y sin cambios en el Worker de datos.
- 335 pruebas automáticas superadas y 45 pruebas de navegador superadas.

# 3.20.1 · Más fotos en «Armar con Claude» · 19 de diciembre de 2026

- «Armar con Claude» acepta hasta 60 descripciones de foto por informe (antes 24). Solo cambia el cliente; no hay migración ni cambio en el Worker.
- 334 pruebas automáticas superadas y 44 pruebas de navegador superadas.

# 3.20.0 · Ficha pública del equipo por QR · 19 de diciembre de 2026

- **Ficha pública sin iniciar sesión** en `/e/<código>`: la abre quien escanee el QR de la etiqueta. Muestra la marca de la empresa (logo, colores, teléfono, correo, sitio web y dirección tomados de «Empresas y marca»), los datos del equipo, última y próxima mantención (con aviso si está vencida), cantidad de servicios, línea de tiempo de los informes **emitidos** (solo la última revisión de cada folio, con su resultado) y botones de WhatsApp (con mensaje prellenado con TAG, marca, modelo y serie), llamada y correo. Móvil primero, modo oscuro automático, sin scripts.
- **Si escanea alguien con sesión en la plataforma** (tú o tu equipo), la ficha pública no se muestra: la aplicación lo lleva directo al equipo, con su historial completo. Los demás ven solo la ficha pública y no tienen acceso a la aplicación.
- **Privacidad:** no muestra cliente, instalación, notas internas, técnicos, hallazgos, fotos ni precios; no se indexa en buscadores (`noindex`) y no se guarda en caché. Cada equipo tiene su propio código aleatorio de 256 bits que se activa, desactiva o regenera desde «Etiqueta QR» (solo administrador o supervisor, con registro de auditoría). Un código desactivado o regenerado responde «ficha no disponible».
- La etiqueta impresa usa la dirección pública cuando está activa; si no, sigue abriendo el equipo dentro de la plataforma con inicio de sesión. Hay que imprimir de nuevo las etiquetas después de activar la ficha.
- Migración D1 `0005_equipment_public.sql` (tabla nueva, no toca datos existentes); `scripts/deploy.mjs` la aplica. El Worker cambia, así que hay que desplegar.
- 333 pruebas automáticas superadas y 44 pruebas de navegador superadas.

# 3.19.0 · Eventos en los gráficos · 19 de diciembre de 2026

- **Marcar eventos sobre un gráfico de línea** («Marcar evento» en cada gráfico, en Mediciones): fecha y hora en la zona del gráfico y un texto de hasta 60 caracteres, por ejemplo «Arranque del generador», «Parada diurna» o «Cambio de filtro». Hasta 20 por gráfico, dentro del período graficado.
- Se ven como líneas verticales con su texto en pantalla, en el visor dinámico (siguen al zoom), en el enlace del cliente y en el PDF, que además los lista con su hora debajo del gráfico.
- Sirve para cualquier plantilla. Sin migración D1; el Worker valida los eventos igual que el resto del gráfico, así que hay que desplegar.
- 327 pruebas automáticas superadas y 43 pruebas de navegador superadas.

# 3.18.0 · Informes armados con IA o con Claude, gráficos dinámicos y entrega inmediata · 19 de diciembre de 2026

- **Armar con IA** (botón en el editor, solo en Borrador): escribes el contexto y la IA propone objetivo, alcance, actividades, diagnóstico, conclusiones, recomendaciones, las secciones de la plantilla y la descripción de cada foto (se analizan hasta 8 fotos, reducidas antes de enviarlas). Se revisa **bloque por bloque**: usar, agregar al final, reemplazar u omitir; nada se incorpora sin confirmación y cada bloque queda en el historial. Usa solo la IA de Cloudflare (Workers AI); no hay proveedores de pago. Límite diario configurable (`AI_DRAFT_DAILY_LIMIT`, 10 por defecto) y análisis de fotos desactivable (`AI_VISION=off`).
- **Armar con Claude (sin costo)**: en Plantillas, copias las instrucciones con la estructura exacta de la plantilla, las pegas en tu conversación con Claude con tus notas y fotos, y pegas la respuesta en la aplicación. Se crea un borrador validado (solo textos y campos conocidos; nunca firmas, estados ni identificadores) y las descripciones de fotos se aplican en el mismo orden al agregarlas.
- **Gráficos dinámicos**: «Presentar gráficos al cliente» (toca un punto para ver valor y hora, arrastra para acercar, restablecer) y el mismo visor en el enlace compartido del cliente (política de seguridad con `script-src 'self'` solo cuando el informe tiene gráficos). El PDF conserva el gráfico fijo.
- **Gráfico de barras desde las mediciones** («Comparar mediciones»): compara lecturas de la misma unidad (por ejemplo, Modo 1 frente a Modo 2). Sirve para cualquier plantilla.
- **Entrega inmediata**: el enlace privado muestra un código QR para que el cliente lo escanee en el momento.
- **Nuevo informe desde un equipo** arrastra contacto, responsable, ubicación e intervalo de la visita anterior y recuerda los hallazgos pendientes.
- Requiere desplegar el Worker; sin migración D1.
- 326 pruebas automáticas superadas y 43 pruebas de navegador superadas.

# 3.17.0 · Informe firmable de sistema híbrido · 19 de diciembre de 2026

- Nueva plantilla **Puesta en marcha sistema híbrido (generador + paneles + baterías)** (folio `PH`, código `TEC-HIB-001`, grupo Electricidad). Precarga los equipos (3 × Victron MultiPlus-II 48/10000/140, Cerbo GX, 6 × Pylontech UP5000, generador con controlador PS0600, paneles), 24 mediciones en blanco con su unidad (Modo 1 solo generador, Modo 2 generador + paneles y parámetros del generador), el checklist de 10 puntos (Atención y No conforme exigen observación) y las 6 secciones de redacción (equipos, problema y solución, modos 1 y 2, lógica de arranque y parada por SOC, tiempo estimado de carga).
- **Firmas del técnico responsable y del cliente / representante**: nombre, cargo o RUT, fecha y hora y trazo táctil, con los campos existentes `technicianSignature`, `clientSignature` y `clientSignedAt` (nuevos: `technicianRole` y `technicianSignedAt`, sin cambiar `schemaVersion`; los respaldos v4 anteriores se importan igual).
- Las firmas se capturan con el informe **Aprobado** (flujo Borrador → En revisión → Aprobado → Emitido). Al emitir se exigen ambas y quedan selladas por la integridad. Cuando el cliente firma, el informe ya no admite cambios de firma ni vuelve a Borrador: solo se emite o se crea una nueva revisión (que parte sin firmas).
- Worker: nueva ruta `POST /api/reports/:id/sign` (fecha y hora puestas por el servidor, auditoría y cola sin conexión). Una firma no se puede falsificar por sincronización. Requiere desplegar el Worker.
- PDF/A4: bloque «Técnico responsable» y «Cliente / representante» con nombre, cargo, fecha, hora y folio, sin partirse entre páginas (comprobado con `node scripts/check-signature-print.mjs`).
- Los respaldos aceptan solicitudes de firma pendientes.
- Sin migración D1. Los gráficos del informe siguen siendo los de siempre (importación CSV e historial del equipo).
- 312 pruebas automáticas superadas y 40 pruebas de navegador superadas.

# 3.16.1 · Lectura robusta de fotografías · 5 de diciembre de 2026

- Al agregar evidencias, un error de lectura mostraba «The source image could not be decoded.» y dejaba sin dibujar las fotos ya agregadas. Ahora cada foto se procesa por separado: las legibles se agregan, y para la que falla se muestra un mensaje en español según su formato real (HEIC/HEIF, AVIF, archivo vacío por no estar descargado, o genérico), por ejemplo «Se agregaron 1 de 2 fotografías. «IMG_0007.jpg» está en formato HEIC/HEIF…».
- Nuevo módulo `public/js/image-decode.js`: detecta el formato real por los primeros bytes y decodifica en tres intentos (bitmap directo, bitmap reducido al decodificar para fotos muy grandes, y etiqueta `<img>`). Se usa también al subir el logo.
- El selector de archivos se vacía tras cada selección, así que se puede elegir otra vez la misma foto.
- Si no se puede leer la fecha o la ubicación de la foto, se agrega igual.
- Solo interfaz: sin migración D1, sin cambios en IndexedDB ni en la sincronización.
- 303 pruebas automáticas superadas y 39 pruebas de navegador superadas.

# 3.16.0 · Marcado de fotografías y legibilidad · 4 de diciembre de 2026

- Editor de marcas sobre evidencias (módulo `public/js/annotate.js`): lápiz, flecha, círculo, recuadro, marcador numerado (cuenta solo 1, 2, 3…), texto (hasta 60 caracteres, con contorno para leerse sobre cualquier fondo), 6 colores, 3 grosores, deshacer, rehacer (también Ctrl+Z / Ctrl+Mayús+Z), limpiar y descripción editable de la copia anotada. Las marcas son vectores que se dibujan sobre la imagen original, y se corrige el desfase del lápiz cuando la imagen se mostraba reducida en pantallas pequeñas. No se puede guardar sin marcas. La copia se agrega al informe y el original se conserva sin cambios.
- Legibilidad: se elimina el texto menor de 11 px en las pantallas principales (editor de informes, Plantillas, Inicio, Diagnóstico…); botones de 12,5 px. Medido con una auditoría automática a 375 px: el texto pequeño pasó de 5 a 38 elementos por pantalla a 0 a 1.
- Detalles: al abrir o crear un informe la pantalla vuelve arriba; la sombra del menú oculto ya no aparece en el borde en el celular; el aviso queda sobre la barra inferior; todos los controles muestran un anillo de foco claro con el teclado; respuesta táctil en botones (desactivada con «reducir movimiento»).
- Solo interfaz: sin migración D1, sin cambios en IndexedDB ni en la sincronización.
- 297 pruebas automáticas superadas y 38 pruebas de navegador superadas.

# 3.15.0 · Etiquetas QR de equipos · 28 de noviembre de 2026

- Etiqueta QR de 90 × 55 mm por equipo: QR con corrección de errores alta y el logo de la empresa al centro, TAG, nombre, marca y modelo, nombre de la empresa y el texto «Escanea para ver el historial del equipo». Colores de la marca de la empresa. Módulo puro `public/js/equipment-label.js` (todo texto escapado; solo se acepta un logo en data URL de imagen; los logos subidos a la nube se convierten antes para que el archivo sea autocontenido).
- Acciones: «Imprimir etiqueta», «Descargar SVG» y «Descargar PNG» (1063 × 650 px, 300 ppp). Nueva «Imprimir etiquetas QR» en «Equipos e historial»: hoja A4 con 8 etiquetas por página para los equipos elegidos.
- El QR apunta a la dirección desde la que se genera la etiqueta (`…/#equipment=ID`): hay que generarla desde la dirección definitiva de la plataforma. Se verifica en las pruebas que el QR con logo se lee con el mismo lector de la app.
- Al abrir un QR con la cámara del teléfono: si el equipo aún no está en el dispositivo, se espera la sincronización (hasta 20 s) y, si no aparece, se explica qué hacer (iniciar sesión o revisar la empresa).
- Ficha del equipo: nueva sección «Mantenimiento programado» con las próximas visitas y las últimas realizadas.
- Sin migración D1, sin cambios en IndexedDB ni en la sincronización.
- 288 pruebas automáticas superadas y 37 pruebas de navegador superadas.

# 3.14.0 · Vista general según el rol · 24 de noviembre de 2026

- Administrador, supervisor y modo local: panel «Qué requiere atención» con las visitas abiertas vencidas, las de hoy y las sin técnico en la semana (en ámbar cuando hay vencidas o sin técnico), las 3 más atrasadas y acceso al Planner.
- Técnico: panel «Mis visitas de hoy» con sus visitas de hoy y atrasadas (hasta 5) y botón «Iniciar visita». Los clientes no ven el panel. Sin visitas ni planes no se muestra nada.
- El rol guardado en el dispositivo se usa sin conexión (como en el resto del Planner).
- Solo interfaz: sin migración D1, sin cambios en IndexedDB ni en la sincronización.
- 281 pruebas automáticas superadas y 36 pruebas de navegador superadas.

# 3.13.0 · Navegación y tarjetas de visita en el celular · 14 de noviembre de 2026

- Barra de navegación inferior en pantallas de hasta 980 px: Inicio, Planner, Informes, Equipos y «Más» (abre el menú lateral); la opción activa se marca y se anuncia con `aria-current`. No aparece en el editor de informes.
- Iconos distintos para Planner, Órdenes y mantenimiento, Biblioteca técnica, Empresas y marca, Reglas de alertas y Equipo y servicios (antes se repetían).
- Tarjetas de visita del Planner en el celular: se ve la acción principal y el botón «Más acciones» (con `aria-expanded`) que muestra Reasignar, Reprogramar, Cancelar visita y Abrir / editar. En pantallas grandes no cambia nada.
- Solo interfaz: sin migración D1, sin cambios en IndexedDB ni en la sincronización.
- 281 pruebas automáticas superadas y 35 pruebas de navegador superadas.

# 3.12.0 · Inicio más claro y ordenado · 14 de noviembre de 2026

- Vista general: las cifras (borradores, en revisión, emitidos, acciones vencidas) pasan arriba, con el número grande sobre su etiqueta; los filtros quedan plegados bajo «Filtrar» (con el número de filtros activos, y abiertos si hay alguno); se elimina el titular repetido.
- Planner: sin planes no se muestran los filtros ni un segundo botón «Crear plan».
- Tablas del inicio: los encabezados ya no se parten a mitad de palabra.
- Solo interfaz: sin migración D1, sin cambios en IndexedDB ni en la sincronización.

# 3.11.0 · Reprogramar y cancelar visitas · 12 de noviembre de 2026

- Botones «Reprogramar» y «Cancelar visita» en la tarjeta de toda visita Planificada (vistas Lista, Calendario y Carga). Solo administrador, supervisor o modo local; los técnicos no los ven y el manejador de la acción también lo comprueba.
- «Reprogramar»: diálogo con «Nueva fecha» (foco inicial en el campo), aviso al instante cuando ese día el mismo responsable ya tiene visitas abiertas («Ese día el técnico ya tiene 2 visitas.») y validación en español: «Elige una fecha válida.», «Sin cambios: elige una fecha distinta.» y «Elige una fecha entre <desde> y <hasta>.» (hoy − 365 días a hoy + 730 días, con aritmética UTC entera). El id de la visita no cambia, así que el generador no recrea una visita en la fecha original. En Calendario la visita pasa al nuevo día y se conserva el día seleccionado; en Carga cambia de semana.
- «Cancelar visita»: diálogo con motivo opcional (hasta 200 caracteres) y confirmación con nombre explícito. La visita queda `Cancelada` con `closedReason='visita cancelada'` y una línea «Visita cancelada el AAAA-MM-DD: motivo» añadida a las notas (sin pisar las anteriores y respetando el límite de 20000). No se vuelve a generar y deja de verse en el Planner; se puede restaurar desde «Órdenes y mantenimiento» → «Abrir / editar» → Estado.
- Protecciones: ambas acciones dejan `manualEdit='1'` (protegida de «Correr calendario» y de los cambios del plan), guardan el objeto del estado con su control de conflictos (si cambió en otro dispositivo, fue borrada o ya no está Planificada, avisa sin escribir), bloquean el doble clic y se guardan con Enter sin recargar la página.
- Las visitas canceladas no cuentan como medibles en «Indicadores», y reprogramar una visita cambia su fecha de referencia para esa medición (documentado en `docs/USO_V3.md`).
- Botones de la tarjeta con objetivo táctil de al menos 40 px en móvil, sin desbordamiento horizontal a 375 px y tema oscuro.
- Sin migración D1 ni campos de datos nuevos (se usan `dueDate`, `status`, `closedReason`, `manualEdit` y `notes`); sin cambios en IndexedDB ni en la sincronización.
- 281 pruebas automáticas superadas y 34 pruebas de navegador superadas.

# 3.10.0 · Indicadores de cumplimiento del Planner · 11 de noviembre de 2026

- Cuarta vista del Planner, «Indicadores» (selector «Lista | Calendario | Carga | Indicadores», se recuerda en cada dispositivo): tarjetas de Cumplimiento, Puntualidad, Atraso promedio y Vencidas abiertas (con la más antigua), «Visitas medidas: N», tabla de cumplimiento por técnico (los peores primero) y evolución mensual con barras y el número siempre visible. Período «Últimos 30 días | 90 días | 180 días» (por defecto 90, no se guarda) y los mismos filtros que las otras vistas.
- Definiciones: medibles = visitas con fecha programada en el período, Completadas o abiertas (Planificada/En curso) ya vencidas, sin Canceladas ni futuras. Cumplimiento = completadas ÷ medibles. Puntualidad = completadas a tiempo ÷ completadas con fecha de realización conocida (fecha de servicio del informe vinculado). Atraso promedio = promedio de días de las completadas tardías. Sin datos se muestra «—», nunca «0 %».
- «Exportar CSV» con el detalle de las visitas medidas (separador «;», UTF-8 con BOM, celdas protegidas contra fórmulas); archivo `planner-indicadores-AAAA-MM-DD.csv`.
- Estado vacío claro, tabla con desplazamiento propio en móvil (sin desbordar la página) y tema oscuro.
- Sin migración D1, sin cambios en IndexedDB ni en la sincronización: todo se calcula en el cliente con las visitas y los informes existentes.
- 259 pruebas automáticas superadas y 24 pruebas de navegador superadas.

# 3.9.0 · Carga por técnico y reasignar · 9 de noviembre de 2026

- Vista «Carga» en el Planner (selector «Lista | Calendario | Carga», se recuerda en cada dispositivo): tabla de responsables por semanas con las visitas abiertas (Planificada o En curso). Columnas «Vencidas» y las 6 semanas que parten el lunes de la semana actual («Sem. 9 nov»); la intensidad de cada celda es relativa al máximo de la tabla y siempre muestra el número. Responsable por cuenta (correo) o nombre; sin ninguno, «Sin técnico». Respeta los filtros de técnico, cliente y equipo.
- Al pulsar una celda (o «Vencidas») se listan debajo sus visitas con las mismas tarjetas y acciones que la lista. En móvil la tabla se desplaza dentro de su contenedor con la primera columna fija; la página no desborda.
- «Reasignar» en cada visita Planificada (solo administrador, supervisor o modo local): elige una persona de la empresa, «Sin técnico» o escribe el responsable en modo local. La visita queda con edición manual (protegida de «Correr calendario» y de los cambios del plan). Si cambió en otro dispositivo o ya no está Planificada, avisa sin escribir; el botón se bloquea mientras guarda.
- Pendiente cerrado: un técnico que abre un plan lo ve en solo lectura (campos deshabilitados, próxima visita e historial de anclas) en lugar del error «Tu rol no permite administrar planes»; en las tarjetas de planes ve «Ver plan» sin pausar ni cerrar.
- Pendiente cerrado: al cerrar sesión se guarda el rol «none», de modo que un dispositivo compartido sin conexión ya no trata «sin sesión» como modo local del usuario anterior.
- Sin migración D1, sin cambios en IndexedDB ni en la sincronización.
- 236 pruebas automáticas superadas y 19 pruebas de navegador superadas.

# 3.8.0 · Calendario del Planner y ajustes · 9 de noviembre de 2026

- Vista de calendario en el Planner: cuadrícula mensual con la semana desde el lunes y los días de los meses vecinos atenuados. Cada día muestra hasta 3 visitas (nombre y TAG del equipo cuando caben) y «+N más»; las vencidas van en rojo, las en curso destacadas, las completadas en verde y las canceladas no se muestran. Respeta los filtros por técnico, cliente y equipo.
- Selector «Lista | Calendario» en la cabecera del Planner; la elección se recuerda en cada dispositivo (si el navegador no guarda datos, igual funciona y parte en Lista).
- Navegación por mes con «Mes anterior», «Mes siguiente» y «Hoy»; se puede ir a cualquier mes (los meses sin visitas se ven vacíos).
- Al pulsar un día se listan debajo todas sus visitas con las mismas tarjetas y acciones que la lista («Iniciar visita», «Abrir informe», «Abrir / editar»). Por defecto queda seleccionado hoy. Cada día es un botón con etiqueta accesible («9 de noviembre de 2026, 2 visitas») y se maneja con teclado.
- En móvil (hasta 600 px) las etiquetas se reemplazan por un contador por día y el detalle está en la lista del día elegido; sin desplazamiento horizontal.
- Corrección del diálogo «Crear plan»: los cuadros de selección de equipos salían enormes porque heredaban el estilo de los campos de texto; ahora miden 20 px y quedan junto a su nombre. La lista de equipos se ordena por TAG.
- Sin migración D1, sin cambios en IndexedDB ni en la sincronización: el calendario es otra vista de las mismas visitas y no cambia cuándo se generan o cierran.
- 217 pruebas automáticas superadas y 13 pruebas de navegador superadas.

# 3.7.0 · Planner de mantenimiento · 9 de noviembre de 2026

- Entrada «Planner» en el menú, antes de «Órdenes y mantenimiento»: visitas por urgencia en «Vencidos», «Hoy», «Esta semana» y «Próximos 30 días», con filtros por técnico, cliente y equipo, marca «Sin técnico» y aviso de planes en pausa.
- Planes de mantenimiento (órdenes de tipo «Plan de mantenimiento») con fecha ancla y periodicidad en días de calendario fijo, técnico por defecto, plantilla de informe y alcance. Un plan por equipo al aplicarlo a varios; se admiten varios planes por equipo. Acciones: crear, editar, pausar, reanudar y cerrar (un plan cerrado no se reabre). Al cerrar un plan se cancelan sus visitas futuras Planificadas sin edición manual (motivo «plan cerrado»; nunca se borran; En curso, Completadas, con edición manual y pasadas no se tocan); si una visita cambió en otro dispositivo se omite y se avisa.
- Las visitas se generan por adelantado (90 días desde hoy) como órdenes individuales con id determinista `visit-<plan>-<AAAAMMDD>`. La generación corre en el cliente al abrir el Planner y tras sincronizar, y solo para administrador o supervisor (o modo local sin cuenta conocida).
- «Iniciar visita» crea un informe de servicio prellenado (cliente, sitio, equipo, objetivo y alcance; plantilla del plan o «Informe técnico general») y deja la visita «En curso»; luego «Abrir informe».
- Cierre: al abrir el Planner un administrador o supervisor, las visitas cuyo informe está «Emitido» se cierran solas si fueron a tiempo (el calendario se mantiene). Si se hicieron con retraso, el diálogo «Esta visita se hizo con retraso» ofrece «Mantener calendario» o «Correr calendario desde esta visita»; esta última toma la fecha de servicio del informe como nueva ancla, cancela con motivo «calendario corrido» las visitas futuras planificadas sin edición manual (nunca las borra), las recrea desde la nueva ancla y conserva el historial de anclas en el plan. Escape deja la visita «En curso».
- Editar la ancla o la periodicidad de un plan activo regenera las visitas futuras igual; reanudar un plan pausado las reconcilia. Los guardados se protegen contra sobrescribir registros modificados en otro dispositivo.
- Sin migración D1, sin cambios en IndexedDB ni en el protocolo de sincronización. El botón «Programar siguiente» de «Órdenes y mantenimiento» no cambia. El resumen diario por correo ya lista las órdenes vencidas o de la semana y ahora incluye las visitas del Planner (los planes no aparecen).
- 199 pruebas automáticas superadas y 9 pruebas de navegador superadas.

# 3.6.0 · Gráficos, verificación y seguridad · 3 de noviembre de 2026

- Cinco plantillas nuevas (18 en total): `plcFat`, `plcSat`, `waterPlant`, `bess` y `switchboard`; grupo «Agua y procesos». Sin lecturas ni límites inventados.
- Gráficos de línea en SVG (`public/js/charts.js`) guardados en el informe (`charts`, hasta 12 con 400 puntos), con zona horaria, resumen estadístico y reducción LTTB. Origen: historial del equipo o CSV importado (`energy-import.js`: separadores, coma decimal, formatos de fecha, fecha y hora separadas, energía integrada en kWh).
- Verificación pública: migración 0004 (`document_integrity`), huella SHA-256 canónica calculada por el servidor al emitir (`integrity`), página `/v/<código>` sin contenido del informe, QR en el documento y fecha de firma del cliente (`clientSignedAt`).
- Tarea diaria (`worker/scheduled.js`, 11:00 UTC): limpieza de sesiones y de copias de enlaces caducados hace más de 30 días, respaldo JSON por espacio en R2 (o `BACKUP_BUCKET`, 14 días) y resumen de pendientes por correo (Resend) una vez al día por usuario.
- Fotografías con hora y ubicación opcionales (`takenAt`, `geo`) y dictado por voz con el reconocimiento del navegador.
- Verificación en dos pasos TOTP (RFC 6238) con secreto cifrado (AES-GCM), ventana de ±30 s, sin reutilizar códigos, 8 códigos de recuperación y límite de intentos. Registro de errores de los dispositivos (`/api/client-errors`).
- Modelo de IA por defecto `@cf/meta/llama-3.3-70b-instruct-fp8-fast` (configurable con `AI_MODEL`) y contexto acotado a 36.000 caracteres.
- `worker/index.js` dividido en `http`, `files`, `documents`, `sync-routes`, `ai`, `security`, `integrity`, `totp` y `scheduled`.
- El cliente declara capacidad de escritura 6; el servidor rechaza (426) ediciones de clientes anteriores sobre registros con gráficos, fecha de firma o datos de fotografía.
- Pruebas de navegador `e2e/` (sin conexión, importación y vista previa, doble factor, plantillas). 136 pruebas automáticas y 4 pruebas de navegador superadas.
- `[hidden]` ya oculta elementos con estilos propios; la política de permisos admite ubicación del mismo origen.

# 3.5.1 · Despliegue seguro, endurecimiento y PWA · 2 de noviembre de 2026

- `scripts/deploy.mjs` ejecuta el build antes de publicar; `scripts/build.mjs` excluye las capturas del precaché y funciona con rutas de Windows.
- `rateLimit` usa una sola sentencia atómica (`INSERT … ON CONFLICT … RETURNING`).
- Cabeceras `Strict-Transport-Security` y `Permissions-Policy` en la API y en los archivos estáticos.
- Lectura y vinculación de archivos privados mediante `file_access`; los archivos anteriores se autorizan una vez por referencia y quedan indexados. Fotografías y archivos se procesan en paralelo (6 a la vez) conservando el orden.
- Eliminada la ruta heredada `/api/users` (creaba cuentas `editor` con acceso a todas las empresas) y su código inactivo en el cliente.
- Manifest con íconos `any` y `maskable` separados, `description`, `lang`, `display_override`, categorías y capturas; ícono de 180 px y metas para iOS.
- Sin datos de empresa incluidos en el código: empresa inicial neutra que debe completarse antes de crear documentos.
- `.gitignore`, `.editorconfig`, configuración de Prettier y flujo de GitHub Actions (`node scripts/ci.mjs` y comprobación de `sw.js`).
- Documentación histórica movida a `docs/releases/`.
- Sin migraciones D1 ni cambios en IndexedDB ni en el protocolo de sincronización. 100 pruebas automáticas superadas.

# 3.5.0 · Estructura personalizada y productividad · 28 de octubre de 2026

- Actualización sobre el ZIP 3.4.0 entregado por el usuario; conserva sus trece bases, copias resguardadas, recuperación y control de guardados entre pestañas.
- Estructura de documento guardada en cada informe: títulos, orden, secciones opcionales, saltos y hasta 20 secciones propias de párrafos o listas.
- Formatos de orden Técnico, Ejecutivo e Inspección; espaciado y presentación de fotos, encabezado y pie.
- Plantillas nuevas reutilizables desde la estructura, sin arrastrar contenido ni resultados del informe de origen.
- Favoritos por empresa/dispositivo, búsqueda rápida con informes recientes de la empresa activa y atajos de navegación/guardado.
- Apariencia Claro/Oscuro/Dispositivo en interfaz y portal; impresión independiente.
- Validación compartida de estructuras, escape de texto, conservación en respaldos/revisiones y protección de escrituras antiguas que perderían el diseño.
- Se conservan IndexedDB v4, migraciones D1 0001–0003 y protocolo de lectura 4. El cliente declara capacidad de escritura 5 para proteger las estructuras nuevas.
- 95 pruebas automáticas superadas y revisión local de interfaz; servicios reales pendientes de comprobación en la nube del usuario.

# 3.4.0 · Borradores protegidos y servicios multiespecialidad · 24 de octubre de 2026

- Recuperación de las cuatro bases multiespecialidad descritas para 3.3.0 sobre el código verificado de 3.2.0. El ZIP 3.3.0 no estuvo disponible para comparación literal.
- Trece bases documentales y filtros por especialidad/servicio, sin restringir las plantillas propias.
- Comparación de mutaciones y versiones en la transacción local de guardado; impide reemplazar registros modificados por otra pestaña.
- Los borradores de informe que pierden la carrera se guardan como copias recuperables, sin modificar la edición ya guardada.
- Recuperación idempotente como informe nuevo, sin firmas ni autorizaciones heredadas, y respaldo/importación de las copias.
- Captura del borrador al ejecutar el guardado en cola, después de terminar el anterior, para evitar falsos conflictos propios.
- Una actualización remota no adelanta la versión de un formulario con cambios sin guardar.
- Recorrido documental y siguiente paso visible en el editor.
- El PDF conserva su nombre tanto en la generación inicial como desde la caché privada.
- El script de despliegue admite comentarios y comas finales en wrangler.jsonc.
- Sin nuevas dependencias, migraciones ni servicios externos.

# 3.2.0 · Recuperación y visibilidad de sincronización · 24 de octubre de 2026

- El respaldo espera el guardado del borrador y lee todas las entidades y notas en una transacción.
- Incluye solicitudes de revisión; al importarlas quedan por revisar, sin autorización implícita de envío.
- Vista previa de importación con recuentos de registros nuevos, existentes y archivados.
- Valida listas, versiones, empresas, referencias, TAG por empresa y folio/revisión antes de escribir; repite la validación dentro de la transacción de importación.
- Conserva íntegramente los registros existentes y sus notas. Revierte toda la importación si un guardado falla.
- Tabla de cambios pendientes de la empresa activa con filtros y detalle de errores persistidos por registro.
- Los rechazos de contenido o permisos no interrumpen el resto de envíos. Los fallos de sesión, red o servidor siguen interrumpiendo la operación.
- Las llamadas simultáneas a sincronizar esperan el mismo trabajo en curso.
- Indica el espacio estimado, la persistencia del navegador y la última descarga de respaldo solicitada.
- Diagnóstico de servicios según respuesta real de /api/status; distingue declaración de configuración y prueba funcional.
- Dos módulos de recuperación independientes; sin nuevas dependencias de ejecución ni migraciones D1/IndexedDB.

# 3.0.0 · Operación, revisión y conocimiento

- Panel operativo, filtros, actividad técnica, tendencias y alertas configurables.
- Diseñador de bloques, tablas, fotos, firmas, condiciones y versiones de plantilla.
- Tareas independientes, órdenes y mantenimiento periódico derivado de documentos aprobados.
- Roles y acceso por empresa, organizaciones independientes, portal por cliente y comentarios.
- Revisión, aprobación y emisión verificadas por servidor, devolución motivada, auditoría e idempotencia.
- QR local, notas de voz, transcripción revisable, documentos autorizados y consultas con fuentes.
- PDF adjunto privado y disponible offline; descarga autorizada por cliente y caché de PDF emitido.
- Migración 0003 preserva datos e historial; IndexedDB v4, respaldo de operaciones/voz y sincronización protocolo 4 ordenada por referencias.
- Archivos privados protegidos por empresa, incluidos los utilizados para generar PDF.

# 2.1.0 — 23 de octubre de 2026

- Clientes, instalaciones y equipos por empresa; búsqueda, edición, archivado y restauración.
- Selección de datos guardados en informes y relación de activos adicionales con el historial.
- Historial por ID de equipo, incluyendo revisiones y hallazgos de las intervenciones.
- Hallazgos con condición observada, prioridad, recomendación, responsable, plazo, estado, cierre y referencias fotográficas estables.
- Plantillas propias con base técnica/comercial, código, título, textos iniciales, verificaciones, mediciones, orden documental, campos adicionales obligatorios y secciones propias.
- Copias de datos y plantillas en cada informe para conservar su contexto histórico.
- Migración IndexedDB 3 y D1 0002 que conserva documentos, versiones y auditoría.
- Sincronización de seis tipos de entidad, compatibilidad de lectura v2 y protección contra escrituras antiguas que perderían los campos nuevos.
- TAG único por empresa en cliente y servidor; relaciones validadas dentro del espacio de trabajo.
- Respaldo 3 con catálogos, plantillas y registros archivados; admite respaldos anteriores.
- Nuevos módulos incluidos en caché offline y formularios adaptables a teléfono y tableta.
- 38 pruebas automáticas y recorrido funcional en navegador.

# 2.0.0 · 2026-10-23

- Plataforma de documentos para múltiples perfiles de empresa.
- Nueve categorías de informe, campos narrativos y propuestas económicas.
- Editor modular, autoguardado, folios por dispositivo y conservación de revisiones.
- Migración de registros IndexedDB v1.2 y compatibilidad con su respaldo JSON.
- PDF corporativo A4, evidencias sin recorte y firmas opcionales.
- PWA con assets locales y caché versionada; actualización con guardado previo.
- API Cloudflare con D1/R2, sesiones, validación, sincronización incremental y control de concurrencia.
- Carga individual de imágenes antes de sincronizar para evitar documentos JSON de gran tamaño.
- Enlaces temporales revocables, WhatsApp, menú de compartir y correo mediante proveedor configurable.
- Asistente de redacción mediante Workers AI.
- Ajustes de escritorio, teléfonos y tablets.
- Pruebas automatizadas y flujo GitHub → Cloudflare documentado.


## 3.1.0 — Diagnóstico y evidencias
- Nueva pantalla «Configuración y diagnóstico» con estado local, sesión, cambios pendientes y guía de bindings/secrets.
- El diagnóstico distingue las condiciones visibles del dispositivo de las pruebas reales de servicios remotos; no transmite informes automáticamente.
- Editor de evidencias: permite dibujar marcas sobre una copia de la fotografía y añade la copia anotada como nueva evidencia, conservando el original.
- Diseño adaptable para pantallas pequeñas.
