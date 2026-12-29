// Agenda de la empresa: citas rápidas (visitas sueltas) y disponibilidad por persona. Lógica pura: no toca pantalla ni base de datos.
// Una cita es una visita (registro workOrders) marcada agenda:'1'; las del Planner (con planId) cuentan igual al calcular la carga.
export const DAY_MINUTES = 480, DEFAULT_MINUTES = 240, OPEN = ['Planificada', 'En curso'];
export const DURATIONS = [[30, '30 min'], [60, '1 hora'], [90, '1 h 30'], [120, '2 horas'], [180, '3 horas'], [240, '4 horas (media jornada)'], [480, 'Día completo']];
export const JOB_TYPES = ['Visita técnica', 'Cotización en terreno', 'Circuito de iluminación', 'Tablero nuevo o derivación', 'Mantención', 'Reparación', 'Instalación', 'Otro'];
const ISO = /^\d{4}-\d{2}-\d{2}$/, TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const num = iso => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8)) / 864e5;
const iso = n => new Date(n * 864e5).toISOString().slice(0, 10);
export const validDate = s => ISO.test(s || '') && iso(num(s)) === s;
export const addDays = (s, n) => iso(num(s) + n);
export const weekdayOf = s => new Date(num(s) * 864e5).getUTCDay();
export const dayLabel = s => `${WEEKDAYS[weekdayOf(s)]} ${+s.slice(8)} de ${MONTHS[+s.slice(5, 7) - 1]}`;
export const shortLabel = s => `${WEEKDAYS[weekdayOf(s)].slice(0, 3)} ${+s.slice(8)}/${s.slice(5, 7)}`;
export const isWeekend = s => [0, 6].includes(weekdayOf(s));
const fold = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export const ownerKey = v => v.ownerId || String(v.owner || '').trim().toLowerCase();
export const isOpen = v => v && v.type !== 'Plan de mantenimiento' && OPEN.includes(v.status) && validDate(v.dueDate) && !v._sync?.deleted;
export const minutesOf = v => { const n = Number(v.durationMinutes); return Number.isInteger(n) && n > 0 ? Math.min(n, 1440) : DEFAULT_MINUTES; };
export const startMinutes = v => TIME.test(v.startTime || '') ? Number(v.startTime.slice(0, 2)) * 60 + Number(v.startTime.slice(3)) : null;
export const timeLabel = v => v.startTime && TIME.test(v.startTime) ? v.startTime : '';
export function endLabel(v) { const s = startMinutes(v); if (s === null) return ''; const t = Math.min(s + minutesOf(v), 1439); return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); }
export const durationLabel = m => m >= 480 ? 'día completo' : m % 60 === 0 ? `${m / 60} h` : m > 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;

/** Citas abiertas de la empresa, por fecha y hora. scope: 'all' o la clave de una persona. */
export function entriesOf(workOrders, companyId, scope = 'all') {
  return workOrders.filter(v => v.companyId === companyId && isOpen(v) && (scope === 'all' || ownerKey(v) === scope))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || (startMinutes(a) ?? 1e4) - (startMinutes(b) ?? 1e4) || a.name.localeCompare(b.name, 'es'));
}
/** Estado de un día para una lista de citas ya filtrada por persona. */
export function dayState(list, date) {
  const items = list.filter(v => v.dueDate === date), used = items.reduce((n, v) => n + minutesOf(v), 0);
  return {date, items, used, free: Math.max(0, DAY_MINUTES - used), status: !items.length ? 'free' : used >= DAY_MINUTES ? 'full' : 'partial'};
}
export const STATUS_LABEL = {free: 'Libre', partial: 'Parcial', full: 'Ocupado'};
/** Próximos días con espacio para `need` minutos (por omisión sin fines de semana). */
export function nextFree(list, from, {need = 60, count = 5, weekends = false, horizon = 60} = {}) {
  const out = [];
  for (let i = 0; i < horizon && out.length < count; i++) { const d = addDays(from, i); if (!weekends && isWeekend(d)) continue; const s = dayState(list, d); if (s.free >= Math.min(need, DAY_MINUTES)) out.push(s); }
  return out;
}
/** Choques de horario de una cita nueva (misma persona, mismo día, horas que se pisan) y aviso si el día queda lleno. */
export function checkSlot(workOrders, companyId, cand) {
  const out = {overlaps: [], full: false, used: 0};
  if (!validDate(cand.dueDate)) return out;
  const key = ownerKey(cand), mine = entriesOf(workOrders, companyId, key || 'all').filter(v => v.dueDate === cand.dueDate && v.id !== cand.id && (key || !ownerKey(v)));
  out.used = mine.reduce((n, v) => n + minutesOf(v), 0) + minutesOf(cand); out.full = out.used > DAY_MINUTES;
  const s = startMinutes(cand);
  if (s !== null) { const e = s + minutesOf(cand); out.overlaps = mine.filter(v => { const vs = startMinutes(v); return vs !== null && vs < e && s < vs + minutesOf(v); }); }
  return out;
}

// ---------- Pregunta en lenguaje natural ----------
const WD = {domingo: 0, lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6};
function monthDay(today, day, month, year) {
  const ty = +today.slice(0, 4), tm = +today.slice(5, 7), td = +today.slice(8);
  const valid = (y, m, d) => { const s = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; return validDate(s) ? s : ''; };
  if (month) { let y = year || ty, s = valid(y, month, day); if (s && !year && s < today) s = valid(y + 1, month, day); return s; }
  for (let k = 0; k < 14; k++) { const m = ((tm - 1 + k) % 12) + 1, y = ty + Math.floor((tm - 1 + k) / 12), s = valid(y, m, day); if (s && s >= today) return s; }
  return '';
}
/** Fechas que menciona una pregunta como «¿tengo ocupado el 7 y el 8?» o «la próxima semana». Devuelve fechas ISO ordenadas y sin repetir. */
export function parseDates(text, today) {
  if (!validDate(today)) return [];
  let t = ' ' + fold(text).replace(/[¿?¡!.,;]/g, ' ').replace(/\s+/g, ' ') + ' ', found = [];
  const take = (re, fn) => { t = t.replace(re, (...m) => { const r = fn(m); if (r) found.push(...[].concat(r)); return ' '; }); };
  take(/ pasado manana /g, () => addDays(today, 2)); take(/ manana /g, () => addDays(today, 1)); take(/ hoy /g, () => today);
  take(/ en (\d{1,2}) dias? /g, m => +m[1] <= 90 ? addDays(today, +m[1]) : '');
  const week = (start) => [0, 1, 2, 3, 4].map(i => addDays(start, i)).filter(d => d >= today);
  const monday = d => addDays(d, -((weekdayOf(d) + 6) % 7));
  take(/ (la )?(proxima semana|semana (que viene|siguiente|proxima)) /g, () => week(addDays(monday(today), 7)));
  take(/ (esta semana|la semana) /g, () => week(monday(today)));
  const ids = Object.keys(WD).join('|');
  take(new RegExp(` (?:el |este |proximo |el proximo |este proximo )?(${ids}) `, 'g'), m => { let n = (WD[m[1]] - weekdayOf(today) + 7) % 7 || 7; return addDays(today, n); });
  const monthsRe = '';
  return resolveNumbers(t0(text), today, monthsRe, found);
}
const t0 = text => ' ' + fold(text).replace(/[¿?¡!.,;]/g, ' ').replace(/\s+/g, ' ') + ' ';
function resolveNumbers(full, today, monthsRe, base) {
  // quitar lo ya resuelto por palabras (hoy, mañana, semanas, días de la semana) y horas
  let t = full.replace(/ pasado manana | manana | hoy | en \d{1,2} dias? | (la )?(proxima semana|semana (que viene|siguiente|proxima)) | (esta semana|la semana) /g, ' ')
    .replace(new RegExp(` (?:el |este |proximo |el proximo )?(?:${Object.keys(WD).join('|')}) `, 'g'), ' ')
    .replace(/\b\d{1,2}:\d{2}\b|\b\d{1,2} ?(h|hr|hrs|horas?)\b|\ba las? \d{1,2}\b|\b\d+ (dias?|horas?|min|minutos|semanas?)\b/g, ' ');
  const out = [...base];
  const ym = /\b(\d{4})-(\d{2})-(\d{2})\b/g; let m;
  while ((m = ym.exec(t))) { if (validDate(m[0])) out.push(m[0]); }
  t = t.replace(ym, ' ');
  const dm = /\b(\d{1,2})[\/-](\d{1,2})(?:[\/-](\d{2,4}))?\b/g;
  while ((m = dm.exec(t))) { const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : 0, s = monthDay(today, +m[1], +m[2], y); if (s) out.push(s); }
  t = t.replace(dm, ' ');
  // lista de días con mes opcional al final: «7 y 8 de enero», «7, 8 y 9», «del 7 al 10»
  const mi = fold(MONTHS.join(' ')).split(' ');
  const tokens = t.split(' ').filter(w => w && !['el', 'la', 'los', 'dia', 'dias'].includes(w));
  let pending = [], range = null;
  const flush = month => { for (const d of pending) { if (d.range) { const a = monthDay(today, d.from, month, 0), b = monthDay(today, d.to, month, 0); if (a && b && b >= a && num(b) - num(a) <= 31) for (let n = num(a); n <= num(b); n++) out.push(iso(n)); else if (a) out.push(a); } else { const s = monthDay(today, d.day, month, 0); if (s) out.push(s); } } pending = []; };
  for (let i = 0; i < tokens.length; i++) {
    const w = tokens[i];
    if (/^\d{1,2}$/.test(w) && +w >= 1 && +w <= 31) {
      const next = tokens[i + 1], after = tokens[i + 2], prev = tokens[i - 1];
      if (['al', 'hasta'].includes(next) && /^\d{1,2}$/.test(after || '') && +after >= 1 && +after <= 31) { pending.push({range: true, from: +w, to: +after}); i += 2; if (['de'].includes(tokens[i + 1]) && mi.includes(tokens[i + 2])) { flush(mi.indexOf(tokens[i + 2]) + 1); i += 2; } else if (mi.includes(tokens[i + 1])) { flush(mi.indexOf(tokens[i + 1]) + 1); i += 1; } continue; }
      if (prev === 'entre' && next === 'y' && /^\d{1,2}$/.test(after || '')) { pending.push({range: true, from: +w, to: +after}); i += 2; continue; }
      pending.push({day: +w});
    } else if (mi.includes(w)) flush(mi.indexOf(w) + 1);
  }
  flush(0);
  return [...new Set(out)].sort().slice(0, 31);
}

/** Respuesta completa a «¿tengo ocupado…?»: filas por día, personas libres y próximos días con espacio. */
export function answerAvailability(workOrders, companyId, text, today, {scope = 'all', people = [], need = 60} = {}) {
  const dates = parseDates(text, today).filter(d => d >= today);
  const list = entriesOf(workOrders, companyId, scope), all = entriesOf(workOrders, companyId, 'all');
  const keyed = people.filter(p => p.role !== 'client').map(p => ({key: p.id, name: p.name || p.email}));
  const rows = dates.map(d => {
    const s = dayState(list, d), free = scope === 'all' && keyed.length ? keyed.filter(p => dayState(all.filter(v => ownerKey(v) === p.key), d).status !== 'full').map(p => p.name) : null;
    return {...s, freePeople: free};
  });
  const from = dates.length ? addDays(dates.at(-1), 1) : today;
  const suggestions = nextFree(list, from > today ? from : today, {need, count: 4}).map(s => s.date).filter(d => !dates.includes(d));
  return {dates, rows, suggestions};
}
const joinEs = a => a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' y ' + a.at(-1);
export function describeAnswer(ans, scopeName = '') {
  if (!ans.dates.length) return 'No entendí qué días consultas. Escribe, por ejemplo: «¿tengo ocupado el 7 y el 8?» o «la próxima semana».';
  const who = scopeName ? ` (${scopeName})` : '';
  const lines = ans.rows.map(r => {
    const what = r.status === 'free' ? 'libre' : r.items.map(v => `${timeLabel(v) ? timeLabel(v) + ' ' : ''}${v.name}`).join('; ');
    return `${dayLabel(r.date)}: ${r.status === 'free' ? 'libre' : (r.status === 'full' ? 'ocupado todo el día' : 'ocupado en parte')} — ${what === 'libre' ? 'sin citas' : what}${r.freePeople?.length ? `. Libres: ${joinEs(r.freePeople)}` : ''}`;
  });
  const sug = ans.suggestions.length ? `Próximos días libres${who}: ${joinEs(ans.suggestions.map(d => `${shortLabel(d)}`))}.` : 'No encontré días libres en los próximos dos meses.';
  return lines.join('\n') + '\n' + sug;
}
