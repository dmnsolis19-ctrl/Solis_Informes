// Visita a terreno → cotización: tipos de trabajo como datos, preguntas, lista de apoyo RIC y resumen para el cliente.
// Todo es puro (sin DOM) para usarse igual en la tablet y en el servidor. Los tipos de trabajo se agregan sumando datos aquí.
export const ORIGINS = [['medido', 'Medido'], ['informado', 'Informado por el cliente'], ['estimado', 'Estimado'], ['verificar', 'Por verificar']];
export const RIC_STATES = ['Revisado', 'Por verificar', 'No aplica'];
export const UNKNOWN = 'No lo sé / por verificar';
export const VISIT_STEPS = [['cliente', 'Cliente'], ['trabajo', 'Trabajo'], ['fotos', 'Fotos'], ['necesidad', 'Qué necesita'], ['datos', 'Datos'], ['borrador', 'Borrador'], ['resumen', 'Resumen'], ['propuesta', 'Propuesta']];
export const DRAFT_STATUS = ['nuevo', 'aceptado', 'descartado'];
export const visitLimits = {needs: 8000, answer: 500, ric: 40, photoSkip: 24, answers: 80, jobTypes: 8};

// Puntos de apoyo editables. Sin textos de la norma: la referencia (pliego, artículo) la completa cada persona.
const RIC_POINTS = {
  diferencial: 'Protección diferencial', tierra: 'Puesta a tierra', rotulado: 'Rotulado de circuitos', reserva: 'Espacio de reserva',
  canalizacion: 'Canalización', caida: 'Caída de tensión', sec: 'Necesidad de declaración ante la SEC'
};

export const jobTypes = [
  {id: 'iluminacion', label: 'Circuito de iluminación', short: 'Iluminación', detail: 'Luminarias, comando y canalización',
   ric: ['diferencial', 'tierra', 'rotulado', 'canalizacion', 'caida', 'sec'],
   questions: [
     {key: 'ilu.ambiente', label: 'Ubicación', kind: 'choice', options: ['Interior', 'Exterior']},
     {key: 'ilu.cantidad', label: 'Cantidad de luminarias', kind: 'number', unit: 'un'},
     {key: 'ilu.tipo', label: 'Tipo de luminaria', kind: 'text', hint: 'Por ejemplo: panel LED, proyector, hermética'},
     {key: 'ilu.potencia', label: 'Potencia por luminaria', kind: 'number', unit: 'W'},
     {key: 'ilu.altura', label: 'Altura de montaje', kind: 'number', unit: 'm'},
     {key: 'ilu.comando', label: 'Tipo de comando', kind: 'choice', options: ['Interruptor', 'Sensor', 'Fotocelda', 'Horario']},
     {key: 'ilu.canalizacion', label: 'Canalización', kind: 'choice', options: ['A la vista', 'Embutida']},
     {key: 'ilu.metros', label: 'Metros aproximados de recorrido', kind: 'number', unit: 'm'},
     {key: 'ilu.tablero', label: 'Tablero de origen', kind: 'text', hint: 'Nombre o ubicación del tablero'},
     {key: 'ilu.espacio', label: 'Espacio disponible en el tablero', kind: 'choice', options: ['Sí', 'No']}
   ]},
  {id: 'tablero', label: 'Tablero nuevo o derivación', short: 'Tablero / derivación', detail: 'Tablero nuevo o derivación desde uno existente',
   ric: ['diferencial', 'tierra', 'rotulado', 'reserva', 'canalizacion', 'caida', 'sec'],
   questions: [
     {key: 'tab.fases', label: 'Sistema', kind: 'choice', options: ['Monofásico', 'Trifásico']},
     {key: 'tab.origen', label: 'Tablero de origen', kind: 'text', hint: 'Nombre o ubicación del tablero'},
     {key: 'tab.proteccion', label: 'Protección existente en el origen', kind: 'text', hint: 'Lo que se ve; si no se ve, déjalo por verificar'},
     {key: 'tab.reserva', label: 'Espacio de reserva en el origen', kind: 'choice', options: ['Sí', 'No']},
     {key: 'tab.distancia', label: 'Distancia aproximada del alimentador', kind: 'number', unit: 'm'},
     {key: 'tab.ruta', label: 'Ruta del alimentador', kind: 'text', hint: 'Por dónde pasaría'},
     {key: 'tab.cargas', label: 'Cargas previstas', kind: 'text', hint: 'Qué se va a conectar'},
     {key: 'tab.ambiente', label: 'Ubicación', kind: 'choice', options: ['Interior', 'Exterior']},
     {key: 'tab.tierra', label: 'Puesta a tierra visible', kind: 'choice', options: ['Se ve en buen estado', 'Se ve con dudas', 'No se ve']},
     {key: 'tab.corte', label: '¿Se puede cortar la energía?', kind: 'choice', options: ['Sí', 'No']},
     {key: 'tab.horario', label: 'Horario posible de corte', kind: 'text', hint: 'Días y horas'}
   ]}
];
export const jobType = id => jobTypes.find(t => t.id === id);

export function defaultRic(ids = []) {
  const keys = [...new Set(ids.flatMap(id => jobType(id)?.ric || []))];
  return keys.map(k => ({id: 'ric-' + k, label: RIC_POINTS[k], state: 'Por verificar', ref: ''}));
}
export function newFieldVisit() {
  return {version: 1, step: 0, jobTypes: [], needs: '', answers: {}, ric: [], photoSkip: [], confirmation: null, proposal: null, finished: false, aiRequested: false, quoteDraft: null};
}
const str = (v, max) => typeof v === 'string' ? v.slice(0, max) : '';
/** Copia segura de lo guardado: nunca lanza; descarta lo que no reconoce. */
export function normalizeFieldVisit(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = newFieldVisit();
  out.step = Number.isInteger(raw.step) && raw.step >= 0 && raw.step < VISIT_STEPS.length ? raw.step : 0;
  out.jobTypes = Array.isArray(raw.jobTypes) ? [...new Set(raw.jobTypes.filter(x => typeof x === 'string' && /^[a-z0-9-]{1,40}$/.test(x)))].slice(0, visitLimits.jobTypes) : [];
  out.needs = str(raw.needs, visitLimits.needs);
  if (raw.answers && typeof raw.answers === 'object' && !Array.isArray(raw.answers)) {
    for (const [k, v] of Object.entries(raw.answers).slice(0, visitLimits.answers)) {
      if (!/^[a-z0-9.-]{1,60}$/.test(k) || !v || typeof v !== 'object') continue;
      out.answers[k] = {value: str(v.value, visitLimits.answer), origin: ORIGINS.some(o => o[0] === v.origin) ? v.origin : ''};
    }
  }
  out.ric = (Array.isArray(raw.ric) ? raw.ric : []).slice(0, visitLimits.ric).filter(p => p && typeof p === 'object').map(p => ({id: typeof p.id === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(p.id) ? p.id : 'ric-' + Math.random().toString(36).slice(2, 10), label: str(p.label, 200), state: RIC_STATES.includes(p.state) ? p.state : 'Por verificar', ref: str(p.ref, 200)}));
  out.photoSkip = Array.isArray(raw.photoSkip) ? raw.photoSkip.filter(x => typeof x === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(x)).slice(0, visitLimits.photoSkip) : [];
  const c = raw.confirmation;
  out.confirmation = c && typeof c === 'object' && typeof c.signature === 'string' && c.signature.startsWith('data:image/') ? {name: str(c.name, 120), at: str(c.at, 40), signature: c.signature, digest: str(c.digest, 16)} : null;
  const p = raw.proposal;
  out.proposal = p && typeof p === 'object' && /^[A-Za-z0-9_-]{1,100}$/.test(p.id || '') ? {id: p.id, folio: str(p.folio, 150)} : null;
  out.finished = raw.finished === true;
  out.aiRequested = raw.aiRequested === true;
  out.quoteDraft = normalizeQuoteDraft(raw.quoteDraft);
  return out;
}
const okId = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(v);
const blockOf = b => b && typeof b === 'object' && typeof b.text === 'string' && b.text.trim() ? {text: b.text.slice(0, 4000), status: DRAFT_STATUS.includes(b.status) ? b.status : 'nuevo'} : null;
/** Borrador de cotización (IA, Claude o manual): solo campos conocidos. Nunca lleva precios. */
export function normalizeQuoteDraft(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const st = v => DRAFT_STATUS.includes(v) ? v : 'nuevo';
  return {scope: blockOf(raw.scope), exclusions: blockOf(raw.exclusions),
    items: (Array.isArray(raw.items) ? raw.items : []).slice(0, 60).filter(i => i && typeof i === 'object').map(i => ({id: okId(i.id) ? i.id : 'q-' + Math.random().toString(36).slice(2, 10), description: str(i.description, 300), quantity: str(i.quantity, 20), unit: str(i.unit, 20) || 'un', code: str(i.code, 60), status: st(i.status)})).filter(i => i.description.trim()),
    questions: (Array.isArray(raw.questions) ? raw.questions : []).slice(0, 30).filter(q => q && typeof q === 'object').map(q => ({id: okId(q.id) ? q.id : 'q-' + Math.random().toString(36).slice(2, 10), text: str(q.text, 240), status: st(q.status)})).filter(q => q.text.trim()),
    notes: (Array.isArray(raw.notes) ? raw.notes : []).slice(0, 6).map(n => str(n, 300)).filter(Boolean), at: str(raw.at, 40), engine: ['cloudflare', 'claude', 'manual'].includes(raw.engine) ? raw.engine : 'manual'};
}
/** Validación estricta del servidor: lanza con un mensaje claro si algo no corresponde. */
export function validateFieldVisit(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Datos de la visita inválidos.');
  const fail = m => { throw new Error('Visita: ' + m); };
  if (raw.jobTypes !== undefined && (!Array.isArray(raw.jobTypes) || raw.jobTypes.length > visitLimits.jobTypes || raw.jobTypes.some(x => typeof x !== 'string' || !/^[a-z0-9-]{1,40}$/.test(x)))) fail('tipos de trabajo inválidos.');
  if (typeof raw.needs !== 'string' || raw.needs.length > visitLimits.needs) fail('el texto de lo que necesita el cliente es demasiado largo.');
  if (!raw.answers || typeof raw.answers !== 'object' || Array.isArray(raw.answers) || Object.keys(raw.answers).length > visitLimits.answers) fail('respuestas inválidas.');
  for (const [k, v] of Object.entries(raw.answers)) {
    if (!/^[a-z0-9.-]{1,60}$/.test(k) || !v || typeof v.value !== 'string' || v.value.length > visitLimits.answer) fail('respuesta inválida.');
    if (v.origin !== '' && !ORIGINS.some(o => o[0] === v.origin)) fail('origen de dato inválido.');
  }
  if (!Array.isArray(raw.ric) || raw.ric.length > visitLimits.ric) fail('lista de verificación inválida.');
  for (const p of raw.ric) if (!p || typeof p.label !== 'string' || p.label.length > 200 || typeof p.ref !== 'string' || p.ref.length > 200 || !RIC_STATES.includes(p.state)) fail('punto de verificación inválido.');
  if (raw.photoSkip !== undefined && (!Array.isArray(raw.photoSkip) || raw.photoSkip.length > visitLimits.photoSkip || raw.photoSkip.some(x => typeof x !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(x)))) fail('selección de fotografías inválida.');
  const c = raw.confirmation;
  if (c !== null && c !== undefined && (typeof c !== 'object' || typeof c.name !== 'string' || c.name.length > 120 || !Number.isFinite(Date.parse(c.at)) || typeof c.signature !== 'string' || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$|^\/api\/files\/[a-f0-9]{64}$/.test(c.signature) || c.signature.length > 1000000 || typeof c.digest !== 'string' || c.digest.length > 16)) fail('confirmación del cliente inválida.');
  const qd = raw.quoteDraft;
  if (qd !== null && qd !== undefined) {
    if (typeof qd !== 'object' || Array.isArray(qd) || !Array.isArray(qd.items) || qd.items.length > 60 || !Array.isArray(qd.questions) || qd.questions.length > 30) fail('borrador de cotización inválido.');
    for (const i of qd.items) if (!i || typeof i.description !== 'string' || i.description.length > 300 || typeof i.quantity !== 'string' || i.quantity.length > 20 || typeof i.unit !== 'string' || i.unit.length > 20 || typeof i.code !== 'string' || i.code.length > 60 || !DRAFT_STATUS.includes(i.status) || Object.keys(i).some(k => !['id', 'description', 'quantity', 'unit', 'code', 'status'].includes(k))) fail('partida del borrador inválida.');
    for (const q of qd.questions) if (!q || typeof q.text !== 'string' || q.text.length > 240 || !DRAFT_STATUS.includes(q.status)) fail('pregunta del borrador inválida.');
    for (const b of [qd.scope, qd.exclusions]) if (b !== null && b !== undefined && (typeof b !== 'object' || typeof b.text !== 'string' || b.text.length > 4000 || !DRAFT_STATUS.includes(b.status))) fail('texto del borrador inválido.');
  }
  const p = raw.proposal;
  if (p !== null && p !== undefined && (typeof p !== 'object' || !/^[A-Za-z0-9_-]{1,100}$/.test(p.id || '') || typeof p.folio !== 'string' || p.folio.length > 150)) fail('vínculo con la propuesta inválido.');
  const out = normalizeFieldVisit({...raw, confirmation: c ?? null, proposal: p ?? null});
  return out;
}

const origin = v => ORIGINS.find(o => o[0] === v)?.[1] || '';
/** Respuestas de un tipo de trabajo: valor mostrado, origen y si es estimación. */
export function answerRows(visit) {
  const rows = [];
  for (const id of visit.jobTypes) {
    const t = jobType(id); if (!t) continue;
    const items = t.questions.map(q => {
      const a = visit.answers[q.key] || {value: '', origin: ''}, known = a.value !== '' && a.origin !== 'verificar';
      return {key: q.key, label: q.label, unit: q.unit || '', value: known ? a.value : '', origin: known ? (a.origin || 'informado') : 'verificar', estimated: known && a.origin === 'estimado', known};
    });
    rows.push({id, title: t.label, items});
  }
  return rows;
}
/** Lo que falta confirmar: preguntas sin respuesta o marcadas por verificar, y puntos RIC por verificar. */
export function pendingItems(visit) {
  const out = [];
  for (const g of answerRows(visit)) for (const i of g.items) if (!i.known) out.push(`${g.title}: ${i.label}`);
  for (const p of visit.ric) if (p.state === 'Por verificar') out.push(`Lista RIC: ${p.label}`);
  for (const q of visit.quoteDraft?.questions || []) if (q.status === 'aceptado') out.push(`Pregunta pendiente: ${q.text}`);
  return out;
}
export function formatAnswer(item) { return item.known ? item.value + (item.unit ? ' ' + item.unit : '') : 'Por verificar'; }
/** Texto estable del resumen: lo que el cliente confirma. Cambia si cambia algo relevante. */
export function summaryText(report) {
  const v = normalizeFieldVisit(report.fieldVisit) || newFieldVisit(), lines = [];
  lines.push('Cliente: ' + (report.customerCompany || report.customerName || ''), 'Lugar: ' + (report.site || ''), 'Trabajos: ' + v.jobTypes.map(id => jobType(id)?.label || id).join(' · '), 'Necesidad: ' + v.needs.trim());
  for (const g of answerRows(v)) for (const i of g.items) lines.push(`${g.title} · ${i.label}: ${formatAnswer(i)} (${origin(i.origin)})`);
  for (const p of v.ric) lines.push(`RIC · ${p.label}: ${p.state}${p.ref ? ' · ' + p.ref : ''}`);
  const picked = pickedPhotos(report, v);
  lines.push('Fotografías: ' + picked.length);
  return lines.join('\n');
}
/** Resumen corto (32 bits) para saber si algo cambió después de la confirmación del cliente. No es un sello de seguridad. */
export function digest(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}
export const confirmationState = report => {
  const v = normalizeFieldVisit(report.fieldVisit); if (!v?.confirmation) return 'none';
  return v.confirmation.digest === digest(summaryText(report)) ? 'ok' : 'stale';
};
/** Fotografías elegidas para la propuesta (por defecto todas). */
export function pickedPhotos(report, visit = normalizeFieldVisit(report.fieldVisit)) {
  const photos = report.photos || [];
  return visit?.photoSkip?.length ? photos.filter(p => !visit.photoSkip.includes(p.id)) : photos;
}
export function emptyStateHint(visit) {
  if (!visit.jobTypes.length) return 'Elige al menos un tipo de trabajo.';
  if (!visit.needs.trim()) return 'Cuenta qué necesita el cliente.';
  return '';
}
