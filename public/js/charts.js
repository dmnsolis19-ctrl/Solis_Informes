// Gráficos de líneas en SVG para el documento. Sin dependencias: se ejecutan igual en el navegador y en el Worker.
// Cada gráfico guarda sus puntos dentro del informe; así el documento emitido no cambia aunque cambien otros informes.
import {escapeHtml as e} from './domain.js';

export const chartLimits = {maxCharts: 12, maxPoints: 400, maxEvents: 20, maxEventLabel: 60, minTime: 946684800000, maxTime: 4102444800000};
export const chartSources = ['history', 'energy', 'manual'];
const idPattern = /^[A-Za-z0-9_-]{1,100}$/;
const finite = n => typeof n === 'number' && Number.isFinite(n);

export function validTimeZone(tz) {
  if (typeof tz !== 'string' || !tz || tz.length > 60) return false;
  try { new Intl.DateTimeFormat('es-CL', {timeZone: tz}); return true; } catch { return false; }
}

/** Reduce una serie a `max` puntos conservando su forma (Largest-Triangle-Three-Buckets). */
export function downsample(points, max = 240) {
  if (!Array.isArray(points) || points.length <= max || max < 3) return points.slice();
  const out = [points[0]], every = (points.length - 2) / (max - 2);
  let a = 0;
  for (let i = 0; i < max - 2; i++) {
    const start = Math.floor((i + 1) * every) + 1, end = Math.min(Math.floor((i + 2) * every) + 1, points.length);
    let avgT = 0, avgV = 0;
    for (let j = start; j < end; j++) { avgT += points[j].t; avgV += points[j].v; }
    const span = Math.max(1, end - start); avgT /= span; avgV /= span;
    const from = Math.floor(i * every) + 1, to = Math.floor((i + 1) * every) + 1;
    let best = -1, pick = from;
    for (let j = from; j < to; j++) {
      const area = Math.abs((points[a].t - avgT) * (points[j].v - points[a].v) - (points[a].t - points[j].t) * (avgV - points[a].v));
      if (area > best) { best = area; pick = j; }
    }
    out.push(points[pick]); a = pick;
  }
  out.push(points[points.length - 1]);
  return out;
}

export function chartSummary(points) {
  if (!points.length) return null;
  let min = Infinity, max = -Infinity, sum = 0;
  for (const p of points) { if (p.v < min) min = p.v; if (p.v > max) max = p.v; sum += p.v; }
  return {min, max, avg: sum / points.length, first: points[0].v, last: points.at(-1).v, count: points.length, from: points[0].t, to: points.at(-1).t};
}

/** Eventos marcados sobre un gráfico de línea («arranque del generador», «cambio de filtro»). Deben caer dentro del período graficado. */
export function normalizeEvents(list, points) {
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list) || list.length > chartLimits.maxEvents) throw new Error(`Máximo ${chartLimits.maxEvents} eventos por gráfico.`);
  const lo = points[0].t, hi = points.at(-1).t;
  return list.map(ev => {
    if (!ev || !Number.isInteger(ev.t) || typeof ev.label !== 'string') throw new Error('Evento de gráfico inválido.');
    const label = ev.label.replace(/<[^>]*>/g, '').trim();
    if (!label || label.length > chartLimits.maxEventLabel) throw new Error(`El texto del evento debe tener entre 1 y ${chartLimits.maxEventLabel} caracteres.`);
    if (ev.t < lo || ev.t > hi) throw new Error('El evento debe quedar dentro del período del gráfico.');
    return {t: ev.t, label};
  }).sort((a, b) => a.t - b.t);
}

/** Valida y limpia la lista de gráficos. Lanza Error con un mensaje para el usuario. */
export function normalizeCharts(list) {
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list) || list.length > chartLimits.maxCharts) throw new Error(`Máximo ${chartLimits.maxCharts} gráficos por informe.`);
  const seen = new Set();
  return list.map(raw => {
    if (!raw || typeof raw !== 'object' || !idPattern.test(raw.id || '') || seen.has(raw.id)) throw new Error('Gráfico inválido o duplicado.');
    seen.add(raw.id);
    const text = (v, max) => { if (typeof v !== 'string' || v.length > max) throw new Error('Texto de gráfico demasiado extenso.'); return v; };
    const title = text(raw.title ?? '', 200).trim();
    if (!title) throw new Error('Cada gráfico necesita un título.');
    const source = raw.source ?? 'manual';
    if (!chartSources.includes(source)) throw new Error('Origen de gráfico inválido.');
    const tz = raw.tz ?? 'UTC';
    if (!validTimeZone(tz)) throw new Error('Zona horaria de gráfico inválida.');
    if (raw.kind === 'bars') {
      if (!Array.isArray(raw.bars) || raw.bars.length < 2 || raw.bars.length > 40) throw new Error('Un gráfico de barras necesita entre 2 y 40 barras.');
      const bars = raw.bars.map(b => { if (!b || typeof b.label !== 'string' || !b.label.trim() || b.label.length > 120 || !finite(b.v) || Math.abs(b.v) > 1e15) throw new Error('Barra de gráfico inválida.'); return {label: b.label.trim(), v: b.v}; });
      return {id: raw.id, title, unit: text(raw.unit ?? '', 30).trim(), source, note: text(raw.note ?? '', 500), tz, kind: 'bars', bars, points: []};
    }
    if (raw.kind === 'multi') {
      if (!Array.isArray(raw.series) || raw.series.length < 2 || raw.series.length > 6) throw new Error('Un gráfico combinado necesita entre 2 y 6 series.');
      const series = raw.series.map(se => {
        if (!se || typeof se.label !== 'string' || !se.label.trim() || se.label.length > 80 || !Array.isArray(se.points) || se.points.length < 2 || se.points.length > chartLimits.maxPoints) throw new Error('Serie de gráfico inválida.');
        return {label: se.label.trim(), points: se.points.map(p => { if (!p || !Number.isInteger(p.t) || p.t < chartLimits.minTime || p.t > chartLimits.maxTime || !finite(p.v) || Math.abs(p.v) > 1e15) throw new Error('Punto de gráfico inválido.'); return {t: p.t, v: p.v}; }).sort((x, y) => x.t - y.t)};
      });
      return {id: raw.id, title, unit: text(raw.unit ?? '', 30).trim(), source, note: text(raw.note ?? '', 500), tz, kind: 'multi', normalize: raw.normalize === true, series, points: []};
    }
    if (!Array.isArray(raw.points) || raw.points.length < 2 || raw.points.length > chartLimits.maxPoints) throw new Error(`Cada gráfico necesita entre 2 y ${chartLimits.maxPoints} puntos.`);
    const points = raw.points.map(p => {
      if (!p || !Number.isInteger(p.t) || p.t < chartLimits.minTime || p.t > chartLimits.maxTime || !finite(p.v) || Math.abs(p.v) > 1e15) throw new Error('Punto de gráfico inválido.');
      return {t: p.t, v: p.v};
    }).sort((x, y) => x.t - y.t);
    const events = normalizeEvents(raw.events, points);
    return {id: raw.id, title, unit: text(raw.unit ?? '', 30).trim(), source, note: text(raw.note ?? '', 500), tz, points, ...(events.length ? {events} : {})};
  });
}

const number = (v, digits = 2) => new Intl.NumberFormat('es-CL', {maximumFractionDigits: digits}).format(v);

function niceStep(range, ticks) {
  const raw = range / Math.max(1, ticks), pow = 10 ** Math.floor(Math.log10(raw)), frac = raw / pow;
  return (frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 5 ? 5 : 10) * pow;
}
function niceScale(min, max, ticks = 5) {
  if (min === max) { const pad = Math.abs(min) * 0.05 || 1; min -= pad; max += pad; }
  const step = niceStep(max - min, ticks), lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step, values = [];
  for (let v = lo; v <= hi + step / 2; v += step) values.push(Number(v.toFixed(10)));
  return {lo, hi, values};
}
function dateParts(t, tz) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('es-CL', {timeZone: tz, day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false}).formatToParts(new Date(t)).map(p => [p.type, p.value]));
  return parts;
}
export function formatTime(t, tz, span) {
  const p = dateParts(t, tz), hour = p.hour === '24' ? '00' : p.hour;
  if (span <= 2 * 86400000) return `${p.day}/${p.month} ${hour}:${p.minute}`;
  if (span <= 400 * 86400000) return `${p.day}/${p.month}/${p.year}`;
  return `${p.month}/${p.year}`;
}
export const formatDateTime = (t, tz) => { const p = dateParts(t, tz); return `${p.day}/${p.month}/20${p.year} ${p.hour === '24' ? '00' : p.hour}:${p.minute}`; };

/** SVG de un gráfico de líneas. Todo el texto pasa por escapeHtml. */
export const chartMargins = {l: 58, r: 16, t: 14, b: 34};
export function chartWindow(points, from, to) {
  if (!Number.isFinite(from) || !Number.isFinite(to)) return points;
  const sub = points.filter(p => p.t >= from && p.t <= to);
  return sub.length >= 2 ? sub : points;
}
export function chartSvg(chart, {width = 720, height = 260, from, to} = {}) {
  const m = chartMargins, w = width - m.l - m.r, h = height - m.t - m.b, pts = chartWindow(chart.points, from, to);
  const values = pts.map(p => p.v), scale = niceScale(Math.min(...values), Math.max(...values));
  const t0 = pts[0].t, t1 = pts.at(-1).t, span = Math.max(1, t1 - t0);
  const x = t => m.l + ((t - t0) / span) * w, y = v => m.t + h - ((v - scale.lo) / (scale.hi - scale.lo)) * h;
  const r1 = n => Math.round(n * 10) / 10;
  const grid = scale.values.map(v => `<line x1="${m.l}" x2="${m.l + w}" y1="${r1(y(v))}" y2="${r1(y(v))}" stroke="#d5dde2" stroke-width="1"/><text x="${m.l - 6}" y="${r1(y(v)) + 3.5}" text-anchor="end" font-size="10" fill="#41555f">${e(number(v))}</text>`).join('');
  const xs = Array.from({length: 5}, (_, i) => t0 + (span * i) / 4);
  const xLabels = xs.map((t, i) => `<line x1="${r1(x(t))}" x2="${r1(x(t))}" y1="${m.t + h}" y2="${m.t + h + 4}" stroke="#6b7c86"/><text x="${r1(x(t))}" y="${m.t + h + 17}" text-anchor="${i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}" font-size="10" fill="#41555f">${e(formatTime(t, chart.tz, span))}</text>`).join('');
  const line = pts.map(p => `${r1(x(p.t))},${r1(y(p.v))}`).join(' ');
  const marks = pts.length <= 40 ? pts.map(p => `<circle cx="${r1(x(p.t))}" cy="${r1(y(p.v))}" r="3" fill="var(--doc-primary,#123f54)"/>`).join('') : '';
  const evs = (chart.events || []).filter(ev => ev.t >= t0 && ev.t <= t1).map((ev, i) => { const xx = r1(x(ev.t)), row = i % 2, anchor = xx > m.l + w - 90 ? 'end' : 'start', tx = anchor === 'end' ? xx - 3 : xx + 3; return `<line x1="${xx}" x2="${xx}" y1="${m.t}" y2="${m.t + h}" stroke="#d9822b" stroke-width="1.4" stroke-dasharray="4 3"/><text x="${tx}" y="${m.t + 11 + row * 12}" text-anchor="${anchor}" font-size="10" font-weight="bold" fill="#9a5410" stroke="#fff" stroke-width="3" paint-order="stroke">${e(ev.label)}</text>`; }).join('');
  const unit = chart.unit ? `<text x="${m.l}" y="9" font-size="10" fill="#41555f">${e(chart.unit)}</text>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="${e('Gráfico: ' + chart.title)}" font-family="Arial,Helvetica,sans-serif"><title>${e(chart.title)}</title><rect width="${width}" height="${height}" fill="#fff"/>${grid}<line x1="${m.l}" x2="${m.l}" y1="${m.t}" y2="${m.t + h}" stroke="#6b7c86"/><line x1="${m.l}" x2="${m.l + w}" y1="${m.t + h}" y2="${m.t + h}" stroke="#6b7c86"/>${unit}${xLabels}<polyline points="${line}" fill="none" stroke="var(--doc-primary,#123f54)" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>${marks}${evs}</svg>`;
}


export const seriesColors = ['#123f54', '#d9822b', '#149a86', '#a23b72', '#5b6ee1', '#7a8b2b'];
/** SVG con varias series sobre el mismo eje de tiempo. Con «normalize», cada serie se muestra de 0 a 100 % de su propio rango. */
export function multiSvg(chart, {width = 720, height = 280} = {}) {
  const m = {...chartMargins, t: 30}, w = width - m.l - m.r, h = height - m.t - m.b, r1 = n => Math.round(n * 10) / 10;
  const all = chart.series.flatMap(se => se.points), t0 = Math.min(...all.map(p => p.t)), t1 = Math.max(...all.map(p => p.t)), span = Math.max(1, t1 - t0);
  const ranges = chart.series.map(se => { const vs = se.points.map(p => p.v); return [Math.min(...vs), Math.max(...vs)]; });
  const val = (i, v) => chart.normalize ? ((ranges[i][1] === ranges[i][0]) ? 50 : (v - ranges[i][0]) / (ranges[i][1] - ranges[i][0]) * 100) : v;
  const values = chart.series.flatMap((se, i) => se.points.map(p => val(i, p.v))), scale = niceScale(Math.min(...values), Math.max(...values));
  const x = t => m.l + ((t - t0) / span) * w, y = v => m.t + h - ((v - scale.lo) / (scale.hi - scale.lo)) * h;
  const grid = scale.values.map(v => `<line x1="${m.l}" x2="${m.l + w}" y1="${r1(y(v))}" y2="${r1(y(v))}" stroke="#d5dde2"/><text x="${m.l - 6}" y="${r1(y(v)) + 3.5}" text-anchor="end" font-size="10" fill="#41555f">${e(number(v))}${chart.normalize ? ' %' : ''}</text>`).join('');
  const xLabels = Array.from({length: 5}, (_, i) => t0 + (span * i) / 4).map((t, i) => `<text x="${r1(x(t))}" y="${m.t + h + 17}" text-anchor="${i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}" font-size="10" fill="#41555f">${e(formatTime(t, chart.tz, span))}</text>`).join('');
  const lines = chart.series.map((se, i) => `<polyline points="${se.points.map(p => `${r1(x(p.t))},${r1(y(val(i, p.v)))}`).join(' ')}" fill="none" stroke="${seriesColors[i]}" stroke-width="2" stroke-linejoin="round"/>`).join('');
  const legend = chart.series.map((se, i) => `<g transform="translate(${m.l + i * Math.floor(w / chart.series.length)},12)"><rect width="10" height="10" y="-8" fill="${seriesColors[i]}"/><text x="14" font-size="10" fill="#243844">${e(se.label.length > 22 ? se.label.slice(0, 21) + '…' : se.label)}</text></g>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="${e('Gráfico combinado: ' + chart.title)}" font-family="Arial,Helvetica,sans-serif"><title>${e(chart.title)}</title><rect width="${width}" height="${height}" fill="#fff"/>${grid}<line x1="${m.l}" x2="${m.l}" y1="${m.t}" y2="${m.t + h}" stroke="#6b7c86"/><line x1="${m.l}" x2="${m.l + w}" y1="${m.t + h}" y2="${m.t + h}" stroke="#6b7c86"/>${xLabels}${lines}${legend}</svg>`;
}

/** SVG de barras horizontales: compara lecturas del mismo informe (por ejemplo, Modo 1 frente a Modo 2). */
export function barsSvg(chart, {width = 720} = {}) {
  const bars = chart.bars, rowH = 30, m = {l: 230, r: 70, t: 8, b: 8}, height = m.t + m.b + bars.length * rowH, w = width - m.l - m.r;
  const max = Math.max(...bars.map(b => Math.abs(b.v)), 0) || 1, r1 = n => Math.round(n * 10) / 10;
  const short = t => t.length > 38 ? t.slice(0, 37) + '…' : t;
  const rows = bars.map((b, i) => { const y = m.t + i * rowH, len = Math.max(1, Math.abs(b.v) / max * w); return `<text x="${m.l - 8}" y="${y + 18}" text-anchor="end" font-size="11" fill="#243844">${e(short(b.label))}</text><rect x="${m.l}" y="${y + 5}" width="${r1(len)}" height="18" rx="2" fill="var(--doc-primary,#123f54)" fill-opacity="${b.v < 0 ? .45 : .9}"/><text x="${r1(m.l + len + 6)}" y="${y + 18}" font-size="11" font-weight="bold" fill="#243844">${e(number(b.v))}</text>`; }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="${e('Gráfico de barras: ' + chart.title)}" font-family="Arial,Helvetica,sans-serif"><title>${e(chart.title)}</title><rect width="${width}" height="${height}" fill="#fff"/><line x1="${m.l}" x2="${m.l}" y1="${m.t}" y2="${height - m.b}" stroke="#6b7c86"/>${rows}</svg>`;
}

export function chartFigure(chart, index) {
  if (chart.kind === 'multi') return `<figure class="doc-chart"><figcaption><b>Gráfico ${index + 1}. </b>${e(chart.title)}${chart.unit ? ` <span>(${e(chart.unit)})</span>` : ''}${chart.normalize ? ' <span>· cada serie en % de su rango</span>' : ''}</figcaption>${multiSvg(chart)}${chart.note ? `<p class="doc-chart-note">${e(chart.note)}</p>` : ''}</figure>`;
  if (chart.kind === 'bars') return `<figure class="doc-chart"><figcaption><b>Gráfico ${index + 1}. </b>${e(chart.title)}${chart.unit ? ` <span>(${e(chart.unit)})</span>` : ''}</figcaption>${barsSvg(chart)}${chart.note ? `<p class="doc-chart-note">${e(chart.note)}</p>` : ''}</figure>`;
  const s = chartSummary(chart.points), unit = chart.unit ? ' ' + chart.unit : '';
  const origin = {history: 'Historial del equipo', energy: 'Datos importados', manual: 'Registro manual'}[chart.source];
  return `<figure class="doc-chart" data-chart="${e(JSON.stringify({title: chart.title, unit: chart.unit, tz: chart.tz, points: chart.points.map(p => [p.t, p.v]), events: (chart.events || []).map(ev => ({t: ev.t, label: ev.label}))}))}"><figcaption><b>Gráfico ${index + 1}. </b>${e(chart.title)}${chart.unit ? ` <span>(${e(chart.unit)})</span>` : ''}</figcaption>${chartSvg(chart)}<table class="doc-chart-stats"><thead><tr><th>Mínimo</th><th>Máximo</th><th>Promedio</th><th>Primero</th><th>Último</th><th>Muestras</th></tr></thead><tbody><tr><td>${e(number(s.min) + unit)}</td><td>${e(number(s.max) + unit)}</td><td>${e(number(s.avg) + unit)}</td><td>${e(number(s.first) + unit)}</td><td>${e(number(s.last) + unit)}</td><td>${s.count}</td></tr></tbody></table>${chart.events?.length ? `<ol class="doc-chart-events">${chart.events.map(ev => `<li><b>${e(formatDateTime(ev.t, chart.tz))}</b> · ${e(ev.label)}</li>`).join('')}</ol>` : ''}<p class="doc-note">${e(origin)} · ${e(formatDateTime(s.from, chart.tz))} a ${e(formatDateTime(s.to, chart.tz))} (${e(chart.tz)})${chart.note ? ' · ' + e(chart.note) : ''}</p></figure>`;
}
export const renderCharts = list => list?.length ? `<div class="doc-charts">${list.map(chartFigure).join('')}</div>` : '';
