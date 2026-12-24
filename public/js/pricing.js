// Lista de precios de venta: importación desde Excel/CSV, búsqueda, antigüedad y copia del precio a las partidas.
// Todo es puro. El costo, el margen y el proveedor son internos: aquí nunca pasan a una partida ni a lo que se envía a la IA.
import {uid} from './domain.js';
export const PRICE_CATEGORIES = ['Material', 'Mano de obra', 'Traslado', 'Otro'];
export const STALE_DAYS = 60;
const canon = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const iso = /^\d{4}-\d{2}-\d{2}$/;

/** «$1.250», «1.250,50», «1250.5», «1 250» → número, o null si no es un monto. */
export function parseMoney(value) {
  let t = String(value ?? '').replace(/[$\s\u00a0]|CLP/gi, '');
  if (t === '') return null;
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, '');
  else t = t.replace(',', '.');
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
/** Fecha de una celda: AAAA-MM-DD, DD-MM-AAAA, DD/MM/AAAA o número de serie de Excel. */
export function parseDate(value) {
  const t = String(value ?? '').trim(); if (!t) return '';
  if (iso.test(t.slice(0, 10)) && Number.isFinite(Date.parse(t.slice(0, 10)))) return t.slice(0, 10);
  let m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (m) { const d = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; return Number.isFinite(Date.parse(d)) && new Date(d + 'T12:00:00').getDate() === Number(m[1]) ? d : ''; }
  if (/^\d{5}$/.test(t)) { const d = new Date(Date.UTC(1899, 11, 30) + Number(t) * 86400000); return d.toISOString().slice(0, 10); }
  return '';
}
export const daysBetween = (from, to) => Math.round((Date.parse(to + 'T12:00:00Z') - Date.parse(from + 'T12:00:00Z')) / 86400000);
export const priceAge = (date, today) => iso.test(date || '') && iso.test(today || '') ? daysBetween(date, today) : null;
export const isStale = (date, today) => { const a = priceAge(date, today); return a !== null && a > STALE_DAYS; };

export const activePrices = (items, companyId) => items.filter(p => p.companyId === companyId && !p._sync?.deleted && (p.status || 'Activo') === 'Activo' && p.code && p.price !== '' && Number.isFinite(Number(p.price)));
export const lookupPrice = (items, code, companyId) => { const c = String(code || '').trim().toLowerCase(); return c ? activePrices(items, companyId).find(p => p.code.trim().toLowerCase() === c) || null : null; };
export function searchPrices(items, query, companyId, limit = 30) {
  const q = canon(query), pool = activePrices(items, companyId);
  if (!q) return pool.slice(0, limit);
  const words = q.split(' ');
  return pool.map(p => ({p, hay: canon(`${p.code} ${p.name} ${p.category}`)})).filter(x => words.every(w => x.hay.includes(w))).sort((a, b) => (canon(a.p.code) === q ? -1 : 0) - (canon(b.p.code) === q ? -1 : 0) || a.p.name.localeCompare(b.p.name, 'es')).slice(0, limit).map(x => x.p);
}
/** Partida nueva con el precio de este momento. Copia solo lo que puede verse en la propuesta: nada de costo, margen ni proveedor. */
export function itemFromPrice(price, quantity = '1') {
  return {id: uid(), description: price.name, quantity: String(quantity), unit: price.unit || 'un', price: String(price.price), code: price.code, priceDate: price.priceDate || '', pending: ''};
}
export const staleItems = (report, today) => (report.proposalItems || []).filter(i => i.pending !== '1' && i.code && isStale(i.priceDate, today));

// ---------- Importación ----------
const columns = {
  code: ['codigo', 'cod', 'sku', 'code', 'ref', 'referencia', 'item'], name: ['descripcion', 'detalle', 'nombre', 'producto', 'articulo', 'description'],
  unit: ['unidad', 'un', 'und', 'unit', 'u m', 'medida'], category: ['categoria', 'tipo', 'rubro', 'category'], cost: ['costo', 'costo unitario', 'cost', 'costo neto', 'precio costo', 'precio de costo'],
  price: ['precio venta', 'precio de venta', 'venta', 'precio', 'pvp', 'price', 'precio unitario', 'precio neto'], supplier: ['proveedor', 'supplier'], priceDate: ['fecha precio', 'fecha del precio', 'fecha', 'actualizado', 'vigencia precio', 'price date'], status: ['estado', 'status']
};
export function mapColumns(header) {
  const heads = header.map(canon), map = {};
  for (const [field, names] of Object.entries(columns)) {
    let idx = heads.findIndex(h => names.includes(h));
    if (idx < 0 && field !== 'price') idx = heads.findIndex(h => names.some(n => n.length > 3 && h.startsWith(n)));
    map[field] = idx;
  }
  // «precio» a secas no debe tomar la columna del costo.
  if (map.price >= 0 && map.price === map.cost) map.price = heads.findIndex((h, i) => i !== map.cost && names('price').includes(h));
  return map;
}
const names = f => columns[f];
const normCategory = v => { const c = canon(v); return PRICE_CATEGORIES.find(x => canon(x) === c) || (/mano|obra|hh|horas|servicio/.test(c) ? 'Mano de obra' : /traslado|viatico|transporte|flete/.test(c) ? 'Traslado' : c === '' ? 'Material' : /material|insumo|producto|repuesto/.test(c) ? 'Material' : 'Otro'); };
/** Filas del archivo → registros limpios y errores por fila. La primera fila son los encabezados. */
export function recordsFromRows(rows, today) {
  const errors = [], records = [];
  if (!rows.length) return {records, errors: [{line: 0, message: 'El archivo no tiene filas.'}], columns: {}};
  const map = mapColumns(rows[0]);
  if (map.code < 0 || map.name < 0 || map.price < 0) return {records, errors: [{line: 1, message: 'Faltan columnas. Necesito al menos «Código», «Descripción» y «Precio de venta» en la primera fila.'}], columns: map};
  const seen = new Set();
  rows.slice(1).forEach((row, i) => {
    const line = i + 2, cell = k => map[k] >= 0 ? String(row[map[k]] ?? '').trim() : '';
    if (row.every(c => String(c ?? '').trim() === '')) return;
    const code = cell('code').slice(0, 60), name = cell('name').slice(0, 300), price = parseMoney(cell('price')), cost = cell('cost') === '' ? '' : parseMoney(cell('cost'));
    const problem = !code ? 'Falta el código.' : !name ? 'Falta la descripción.' : price === null || price < 0 ? 'El precio de venta no es un monto válido.' : cost !== '' && (cost === null || cost < 0) ? 'El costo no es un monto válido.' : seen.has(code.toLowerCase()) ? 'El código está repetido en el archivo.' : '';
    if (problem) { errors.push({line, message: problem}); return; }
    seen.add(code.toLowerCase());
    const dateText = cell('priceDate'), date = parseDate(dateText);
    if (dateText && !date) { errors.push({line, message: 'La fecha del precio no se entiende; usa AAAA-MM-DD o DD-MM-AAAA.'}); return; }
    const status = canon(cell('status')); 
    records.push({line, code, name, unit: cell('unit').slice(0, 20) || 'un', category: normCategory(cell('category')), cost: cost === '' ? '' : String(cost), price: String(price), supplier: cell('supplier').slice(0, 200), priceDate: date, status: /inactiv|descontinu|baja/.test(status) ? 'Inactivo' : 'Activo'});
  });
  return {records: records.slice(0, 2000), errors, columns: map, truncated: records.length > 2000};
}
/** Qué haría la importación: crear, actualizar (por código) o dejar igual. No guarda nada. */
export function planPriceImport(existing, records, companyId, today) {
  const byCode = new Map(existing.filter(p => p.companyId === companyId && !p._sync?.deleted).map(p => [p.code.trim().toLowerCase(), p]));
  const create = [], update = [], same = [];
  for (const r of records) {
    const prior = byCode.get(r.code.toLowerCase());
    if (!prior) { create.push({...r, priceDate: r.priceDate || today}); continue; }
    const priceChanged = Number(prior.price) !== Number(r.price), next = {...prior, name: r.name, unit: r.unit, category: r.category, cost: r.cost !== '' ? r.cost : prior.cost, price: r.price, supplier: r.supplier || prior.supplier, status: r.status, priceDate: r.priceDate || (priceChanged ? today : prior.priceDate)};
    const changed = ['name', 'unit', 'category', 'cost', 'price', 'supplier', 'status', 'priceDate'].some(k => String(next[k] ?? '') !== String(prior[k] ?? ''));
    (changed ? update : same).push(changed ? {before: prior, after: next, priceChanged} : prior);
  }
  return {create, update, same};
}
