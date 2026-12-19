// Gráficos dinámicos: toca un punto para ver su valor y hora, arrastra para acercar y restablece con un botón.
// Se usa en la aplicación (modo presentación) y en el enlace compartido con el cliente. El PDF conserva el gráfico fijo.
import {chartSvg, chartMargins, chartWindow, chartSummary, formatDateTime} from './charts.js';
const W = 720, H = 260;
const fmt = new Intl.NumberFormat('es-CL', {maximumFractionDigits: 2});
function parse(figure) {
  try { const d = JSON.parse(figure.dataset.chart); if (!Array.isArray(d.points) || d.points.length < 2) return null; return {title: String(d.title || ''), unit: String(d.unit || ''), tz: String(d.tz || 'UTC'), points: d.points.map(([t, v]) => ({t, v})), events: Array.isArray(d.events) ? d.events.filter(ev => Number.isFinite(ev?.t) && typeof ev.label === 'string').map(ev => ({t: ev.t, label: ev.label.slice(0, 60)})) : []}; } catch { return null; }
}
export function enhanceChart(figure) {
  if (figure.dataset.live) return;
  const chart = parse(figure), old = figure.querySelector('svg');
  if (!chart || !old) return;
  figure.dataset.live = '1';
  const box = document.createElement('div');box.className = 'chart-live';
  const tip = document.createElement('div');tip.className = 'chart-tip';tip.hidden = true;
  const hint = document.createElement('p');hint.className = 'chart-hint';hint.textContent = 'Toca un punto para ver su valor · arrastra a lo ancho para acercar';
  const reset = document.createElement('button');reset.type = 'button';reset.className = 'chart-reset';reset.textContent = 'Restablecer zoom';reset.hidden = true;
  let view = null;
  const draw = () => {
    box.querySelector('svg')?.remove();box.insertAdjacentHTML('afterbegin', chartSvg(chart, {width: W, height: H, from: view?.[0], to: view?.[1]}));
    const svg = box.querySelector('svg');svg.style.touchAction = 'pan-y';svg.style.display = 'block';tip.hidden = true;reset.hidden = !view;
    const pts = chartWindow(chart.points, view?.[0], view?.[1]), t0 = pts[0].t, span = Math.max(1, pts.at(-1).t - t0), m = chartMargins, w = W - m.l - m.r;
    const toT = clientX => { const r = svg.getBoundingClientRect(), x = (clientX - r.left) * W / r.width; return t0 + Math.min(1, Math.max(0, (x - m.l) / w)) * span; };
    const nearest = t => pts.reduce((a, b) => Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a);
    const vals = pts.map(p => p.v), lo = Math.min(...vals), hi = Math.max(...vals);
    const xy = p => { const sc = (hi === lo) ? 0.5 : (p.v - lo) / (hi - lo); return [m.l + ((p.t - t0) / span) * w, m.t + (H - m.t - m.b) * (1 - sc * 0.8 - 0.1)]; };
    let down = null, sel = null;
    const show = p => {
      svg.querySelectorAll('.chart-mark').forEach(n => n.remove());
      const r = svg.getBoundingClientRect(), [sx] = xy(p);
      svg.insertAdjacentHTML('beforeend', `<line class="chart-mark" x1="${sx}" x2="${sx}" y1="${m.t}" y2="${H - m.b}" stroke="#d9822b" stroke-width="1.5" stroke-dasharray="4 3"/>`);
      tip.textContent = `${fmt.format(p.v)}${chart.unit ? ' ' + chart.unit : ''} · ${formatDateTime(p.t, chart.tz)}`;tip.hidden = false;
      const left = Math.min(Math.max(8, sx / W * r.width - 70), Math.max(8, r.width - 190));tip.style.left = left + 'px';
    };
    svg.addEventListener('pointerdown', ev => { down = {x: ev.clientX, t: toT(ev.clientX), moved: false}; svg.setPointerCapture?.(ev.pointerId); });
    svg.addEventListener('pointermove', ev => {
      if (!down) { if (ev.pointerType === 'mouse') show(nearest(toT(ev.clientX))); return; }
      if (Math.abs(ev.clientX - down.x) > 8) { down.moved = true; sel = [Math.min(down.t, toT(ev.clientX)), Math.max(down.t, toT(ev.clientX))];
        svg.querySelectorAll('.chart-sel').forEach(n => n.remove());const a = m.l + ((sel[0] - t0) / span) * w, b = m.l + ((sel[1] - t0) / span) * w;
        svg.insertAdjacentHTML('beforeend', `<rect class="chart-sel" x="${a}" y="${m.t}" width="${Math.max(1, b - a)}" height="${H - m.t - m.b}" fill="#129e85" fill-opacity=".18"/>`); }
      else show(nearest(toT(ev.clientX)));
    });
    svg.addEventListener('pointerup', ev => {
      if (!down) return;
      if (down.moved && sel && chartWindow(chart.points, sel[0], sel[1]).length >= 3 && chartWindow(chart.points, sel[0], sel[1]) !== chart.points) { view = sel; down = null; sel = null; draw(); return; }
      if (!down.moved) show(nearest(toT(ev.clientX)));
      down = null; sel = null;
    });
    svg.addEventListener('pointercancel', () => { down = null; sel = null; });
    svg.addEventListener('pointerleave', ev => { if (ev.pointerType === 'mouse' && !down) tip.hidden = true; });
  };
  reset.addEventListener('click', () => { view = null; draw(); });
  old.replaceWith(box);box.append(tip);figure.append(hint);figure.append(reset);draw();
}
export function enhanceCharts(root = document) { root.querySelectorAll('figure.doc-chart[data-chart]').forEach(enhanceChart); }
if (typeof document !== 'undefined' && document.querySelector('figure.doc-chart[data-chart]') && document.documentElement.dataset.liveCharts !== 'off') enhanceCharts();
