// Marcas sobre fotografías de evidencia: lápiz, flecha, círculo, recuadro, número y texto, con deshacer y rehacer.
// Las marcas son datos (vector) y se vuelven a dibujar sobre la imagen original, así que se pueden deshacer sin perder calidad.

export const TOOLS = [['pen', 'Lápiz'], ['arrow', 'Flecha'], ['ellipse', 'Círculo'], ['rect', 'Recuadro'], ['num', 'Número'], ['text', 'Texto']];
export const COLORS = [['#e53935', 'Rojo'], ['#fdd835', 'Amarillo'], ['#1e88e5', 'Azul'], ['#43a047', 'Verde'], ['#ffffff', 'Blanco'], ['#212121', 'Negro']];
export const SIZES = [['thin', 'Fino', 0.6], ['mid', 'Medio', 1], ['thick', 'Grueso', 1.9]];
export const MAX_TEXT = 60, MIN_DRAG = 6;

const hex = v => /^#[0-9a-fA-F]{6}$/.test(String(v || '')) ? v : '#e53935';
/** Grosor base en píxeles de la imagen (proporcional a su ancho) por el factor del tamaño elegido. */
export const strokeWidth = (canvasWidth, size = 'mid') => Math.max(2, Math.round(Math.max(3, canvasWidth / 150) * (SIZES.find(s => s[0] === size)?.[2] || 1) * 10) / 10);
export const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
/** Siguiente número para el marcador numerado: uno más que el mayor ya puesto (los deshechos no cuentan). */
export const nextNumber = shapes => shapes.reduce((m, s) => s.t === 'num' ? Math.max(m, s.n) : m, 0) + 1;

/** Geometría de la flecha: dónde termina la línea y los tres vértices de la punta. */
export function arrowGeometry(a, b, width) {
  const len = distance(a, b) || 1, ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len, head = Math.min(len * 0.6, Math.max(16, width * 5.5)), half = head * 0.45;
  const base = [b[0] - ux * head, b[1] - uy * head];
  return {lineEnd: [b[0] - ux * head * 0.8, b[1] - uy * head * 0.8], head: [b, [base[0] - uy * half, base[1] + ux * half], [base[0] + uy * half, base[1] - ux * half]]};
}
/** Caja normalizada (x, y, ancho, alto) entre dos esquinas arrastradas, en cualquier dirección. */
export const boxOf = (a, b) => ({x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1])});
export const markerRadius = canvasWidth => Math.max(14, Math.round(canvasWidth / 36));
export const fontSize = canvasWidth => Math.max(18, Math.round(canvasWidth / 26));

/** ¿La marca recién dibujada es lo bastante grande para conservarla? Evita marcas fantasma por un toque suelto. */
export function keepShape(s) {
  if (s.t === 'pen') return s.pts.length > 1 && s.pts.some(p => distance(p, s.pts[0]) >= MIN_DRAG / 2);
  if (s.t === 'arrow' || s.t === 'ellipse' || s.t === 'rect') return distance(s.a, s.b) >= MIN_DRAG;
  if (s.t === 'text') return String(s.text || '').trim().length > 0;
  return s.t === 'num';
}

/** Dibuja una marca en un contexto 2D (también sirve con un contexto simulado en las pruebas). */
export function drawShape(g, s, canvasWidth) {
  const color = hex(s.c);
  g.save(); g.strokeStyle = color; g.fillStyle = color; g.lineWidth = s.w || strokeWidth(canvasWidth); g.lineCap = 'round'; g.lineJoin = 'round';
  if (s.t === 'pen') { g.beginPath(); s.pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); if (s.pts.length === 1) g.lineTo(s.pts[0][0] + 0.01, s.pts[0][1]); g.stroke(); }
  else if (s.t === 'arrow') { const geo = arrowGeometry(s.a, s.b, g.lineWidth); g.beginPath(); g.moveTo(s.a[0], s.a[1]); g.lineTo(geo.lineEnd[0], geo.lineEnd[1]); g.stroke(); g.beginPath(); geo.head.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill(); }
  else if (s.t === 'rect') { const b = boxOf(s.a, s.b); g.strokeRect(b.x, b.y, b.w, b.h); }
  else if (s.t === 'ellipse') { const b = boxOf(s.a, s.b); g.beginPath(); g.ellipse(b.x + b.w / 2, b.y + b.h / 2, Math.max(1, b.w / 2), Math.max(1, b.h / 2), 0, 0, Math.PI * 2); g.stroke(); }
  else if (s.t === 'num') { const r = markerRadius(canvasWidth); g.beginPath(); g.arc(s.p[0], s.p[1], r, 0, Math.PI * 2); g.fill(); g.lineWidth = Math.max(2, r / 7); g.strokeStyle = '#ffffff'; g.stroke(); g.fillStyle = luminance(color) > 0.6 ? '#212121' : '#ffffff'; g.font = `700 ${Math.round(r * 1.15)}px Arial,Helvetica,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(s.n), s.p[0], s.p[1] + r * 0.05); }
  else if (s.t === 'text') { const size = fontSize(canvasWidth); g.font = `700 ${size}px Arial,Helvetica,sans-serif`; g.textBaseline = 'top'; g.textAlign = 'left'; g.lineWidth = Math.max(3, size / 5); g.strokeStyle = luminance(color) > 0.6 ? '#212121' : '#ffffff'; g.strokeText(String(s.text).slice(0, MAX_TEXT), s.p[0], s.p[1]); g.fillText(String(s.text).slice(0, MAX_TEXT), s.p[0], s.p[1]); }
  g.restore();
}
function luminance(color) { const n = parseInt(hex(color).slice(1), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255; return 0.2126 * r + 0.7152 * g + 0.0722 * b; }

/** Pila de marcas con deshacer y rehacer. Cualquier marca nueva descarta lo que se podía rehacer. */
export function createHistory() {
  const shapes = [], undone = [];
  return {
    shapes,
    add(s) { shapes.push(s); undone.length = 0; },
    undo() { const s = shapes.pop(); if (s) undone.push(s); return !!s; },
    redo() { const s = undone.pop(); if (s) shapes.push(s); return !!s; },
    clear() { if (!shapes.length) return false; undone.length = 0; shapes.length = 0; return true; },
    get canUndo() { return shapes.length > 0; },
    get canRedo() { return undone.length > 0; }
  };
}

/** HTML de la barra de herramientas (solo atributos propios; los botones se conectan en `mountAnnotator`). */
export function annotatorToolbar() {
  const tool = ([id, label], i) => `<button type="button" class="annotate-btn${i === 0 ? ' active' : ''}" data-annotate-tool="${id}" aria-pressed="${i === 0}">${label}</button>`;
  const color = ([c, label], i) => `<button type="button" class="annotate-color${i === 0 ? ' active' : ''}" data-annotate-color="${c}" aria-label="${label}" aria-pressed="${i === 0}" style="--swatch:${c}"></button>`;
  const size = ([id, label], i) => `<button type="button" class="annotate-btn${i === 1 ? ' active' : ''}" data-annotate-size="${id}" aria-pressed="${i === 1}">${label}</button>`;
  return `<div class="annotate-bar" role="toolbar" aria-label="Herramientas de marcado"><div class="annotate-group" role="group" aria-label="Herramienta">${TOOLS.map(tool).join('')}</div><div class="annotate-group" role="group" aria-label="Color">${COLORS.map(color).join('')}</div><div class="annotate-group" role="group" aria-label="Grosor">${SIZES.map(size).join('')}</div><div class="annotate-group" role="group" aria-label="Historial"><button type="button" class="annotate-btn" data-annotate-act="undo" disabled>Deshacer</button><button type="button" class="annotate-btn" data-annotate-act="redo" disabled>Rehacer</button><button type="button" class="annotate-btn" data-annotate-act="clear" disabled>Limpiar marcas</button></div></div>`;
}

let current = null;
export const currentAnnotator = () => current;

/** Conecta la barra, el lienzo y los gestos. `root` contiene la barra y el lienzo `#annotation-canvas` dentro de `.annotation-canvas-wrap`. */
export function mountAnnotator(root, image, {onChange = () => {}} = {}) {
  const canvas = root.querySelector('#annotation-canvas'), wrap = root.querySelector('.annotation-canvas-wrap'), g = canvas.getContext('2d'), history = createHistory();
  const scale = Math.min(1, 1100 / image.width, 650 / image.height);
  canvas.width = Math.round(image.width * scale); canvas.height = Math.round(image.height * scale);
  const state = {tool: 'pen', color: COLORS[0][0], size: 'mid', draft: null, input: null};
  const point = ev => { const r = canvas.getBoundingClientRect(); return [Math.max(0, Math.min(canvas.width, (ev.clientX - r.left) * canvas.width / r.width)), Math.max(0, Math.min(canvas.height, (ev.clientY - r.top) * canvas.height / r.height))]; };
  const paint = () => { g.clearRect(0, 0, canvas.width, canvas.height); g.drawImage(image, 0, 0, canvas.width, canvas.height); for (const s of history.shapes) drawShape(g, s, canvas.width); if (state.draft) drawShape(g, state.draft, canvas.width); };
  const refresh = () => { const set = (act, on) => { const b = root.querySelector(`[data-annotate-act=${act}]`); if (b) b.disabled = !on; }; set('undo', history.canUndo); set('redo', history.canRedo); set('clear', history.canUndo); paint(); onChange({count: history.shapes.length}); };
  const closeInput = () => { if (state.input) { state.input.remove(); state.input = null; } };
  const commit = s => { if (keepShape(s)) { history.add(s); refresh(); } else { state.draft = null; paint(); } };
  const openText = p => {
    closeInput();
    const r = canvas.getBoundingClientRect(), input = document.createElement('input');
    input.className = 'annotation-text'; input.maxLength = MAX_TEXT; input.setAttribute('aria-label', 'Texto de la marca'); input.placeholder = 'Escribe y pulsa Enter';
    input.style.left = (p[0] * r.width / canvas.width) + 'px'; input.style.top = (p[1] * r.height / canvas.height) + 'px'; input.style.color = state.color;
    let done = false;
    const finish = save => { if (done) return; done = true; const text = input.value.trim(); closeInput(); if (save && text) commit({t: 'text', c: state.color, p, text}); };
    input.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); finish(true); } else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); finish(false); } });
    input.addEventListener('blur', () => finish(true));
    wrap.appendChild(input); state.input = input; setTimeout(() => input.focus(), 0);
  };
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', ev => {
    if (ev.button > 0) return; ev.preventDefault(); closeInput();
    const p = point(ev), w = strokeWidth(canvas.width, state.size);
    if (state.tool === 'num') { commit({t: 'num', c: state.color, n: nextNumber(history.shapes), p}); return; }
    if (state.tool === 'text') { openText(p); return; }
    canvas.setPointerCapture(ev.pointerId);
    state.draft = state.tool === 'pen' ? {t: 'pen', c: state.color, w, pts: [p]} : {t: state.tool, c: state.color, w, a: p, b: p};
    paint();
  });
  canvas.addEventListener('pointermove', ev => { const d = state.draft; if (!d) return; const p = point(ev); if (d.t === 'pen') d.pts.push(p); else d.b = p; paint(); });
  const end = ev => { const d = state.draft; if (!d) return; state.draft = null; const p = point(ev); if (d.t === 'pen') d.pts.push(p); else d.b = p; commit(d); };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', () => { state.draft = null; paint(); });
  const pick = (attr, key) => root.querySelectorAll(`[${attr}]`).forEach(b => b.addEventListener('click', () => { state[key] = b.getAttribute(attr); root.querySelectorAll(`[${attr}]`).forEach(x => { const on = x === b; x.classList.toggle('active', on); x.setAttribute('aria-pressed', String(on)); }); if (key === 'tool') closeInput(); }));
  pick('data-annotate-tool', 'tool'); pick('data-annotate-color', 'color'); pick('data-annotate-size', 'size');
  const act = {undo: () => history.undo(), redo: () => history.redo(), clear: () => history.clear()};
  root.querySelectorAll('[data-annotate-act]').forEach(b => b.addEventListener('click', () => { closeInput(); act[b.dataset.annotateAct]?.(); refresh(); }));
  const key = ev => { if (!root.isConnected) { document.removeEventListener('keydown', key); return; } if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z' && !state.input) { ev.preventDefault(); (ev.shiftKey ? history.redo() : history.undo()); refresh(); } };
  document.addEventListener('keydown', key);
  refresh();
  current = {count: () => history.shapes.length, toDataURL: (type = 'image/jpeg', quality = 0.88) => { closeInput(); state.draft = null; paint(); return canvas.toDataURL(type, quality); }, history};
  return current;
}
