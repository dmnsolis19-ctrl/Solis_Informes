import test from 'node:test';
import assert from 'node:assert/strict';
import {arrowGeometry, boxOf, createHistory, drawShape, keepShape, nextNumber, strokeWidth, distance, annotatorToolbar, TOOLS, COLORS, MIN_DRAG} from '../public/js/annotate.js';

const recorder = () => { const calls = []; const g = new Proxy({calls}, {get: (t, k) => k === 'calls' ? calls : (...a) => { calls.push([k, ...a]); }, set: (t, k, v) => { calls.push(['set', k, v]); return true; }}); return g; };
const names = g => g.calls.filter(c => c[0] !== 'set').map(c => c[0]);

test('la flecha termina en la punta y su cabeza apunta en la dirección del trazo', () => {
  const geo = arrowGeometry([0, 0], [100, 0], 4);
  assert.deepEqual(geo.head[0], [100, 0]);
  assert.ok(geo.lineEnd[0] < 100 && geo.lineEnd[0] > 70, 'la línea se detiene dentro de la cabeza');
  assert.ok(geo.head[1][0] < 100 && geo.head[2][0] < 100);
  assert.ok(geo.head[1][1] * geo.head[2][1] < 0, 'los vértices quedan a ambos lados de la línea');
  const diag = arrowGeometry([0, 0], [50, 50], 4);
  assert.ok(Math.abs(distance(diag.head[0], diag.head[1]) - distance(diag.head[0], diag.head[2])) < 1e-9, 'cabeza simétrica');
  assert.doesNotThrow(() => arrowGeometry([5, 5], [5, 5], 4), 'sin longitud no falla');
});

test('la caja se normaliza arrastrando hacia cualquier esquina', () => {
  assert.deepEqual(boxOf([10, 40], [30, 20]), {x: 10, y: 20, w: 20, h: 20});
  assert.deepEqual(boxOf([30, 20], [10, 40]), {x: 10, y: 20, w: 20, h: 20});
});

test('los marcadores numerados suman uno sobre el mayor y reutilizan el número tras deshacer', () => {
  const h = createHistory();
  assert.equal(nextNumber(h.shapes), 1);
  h.add({t: 'num', n: 1, p: [1, 1]}); h.add({t: 'arrow', a: [0, 0], b: [20, 20]}); h.add({t: 'num', n: 2, p: [2, 2]});
  assert.equal(nextNumber(h.shapes), 3);
  h.undo();
  assert.equal(nextNumber(h.shapes), 2);
});

test('deshacer, rehacer y limpiar; una marca nueva descarta lo rehacible', () => {
  const h = createHistory(), a = {t: 'num', n: 1, p: [0, 0]}, b = {t: 'num', n: 2, p: [1, 1]};
  assert.equal(h.undo(), false); assert.equal(h.redo(), false); assert.equal(h.clear(), false);
  h.add(a); h.add(b);
  assert.deepEqual([h.canUndo, h.canRedo], [true, false]);
  assert.equal(h.undo(), true); assert.deepEqual(h.shapes, [a]); assert.equal(h.canRedo, true);
  assert.equal(h.redo(), true); assert.deepEqual(h.shapes, [a, b]);
  h.undo(); h.add({t: 'num', n: 2, p: [9, 9]});
  assert.equal(h.canRedo, false, 'tras una marca nueva no se puede rehacer lo anterior');
  assert.equal(h.clear(), true); assert.equal(h.shapes.length, 0);
});

test('las marcas demasiado pequeñas o vacías no se conservan', () => {
  assert.equal(keepShape({t: 'pen', pts: [[1, 1]]}), false);
  assert.equal(keepShape({t: 'pen', pts: [[1, 1], [1, 1]]}), false);
  assert.equal(keepShape({t: 'pen', pts: [[1, 1], [1 + MIN_DRAG, 1]]}), true);
  for (const t of ['arrow', 'ellipse', 'rect']) { assert.equal(keepShape({t, a: [0, 0], b: [2, 2]}), false, t); assert.equal(keepShape({t, a: [0, 0], b: [40, 0]}), true, t); }
  assert.equal(keepShape({t: 'text', text: '   '}), false); assert.equal(keepShape({t: 'text', text: 'Fuga'}), true); assert.equal(keepShape({t: 'num', n: 1}), true);
});

test('cada marca se dibuja con las primitivas correctas', () => {
  const draw = s => { const g = recorder(); drawShape(g, s, 1000); return g; };
  assert.ok(names(draw({t: 'pen', c: '#e53935', pts: [[0, 0], [5, 5], [9, 3]]})).includes('stroke'));
  const arrow = draw({t: 'arrow', c: '#1e88e5', a: [0, 0], b: [80, 40]}); assert.ok(names(arrow).includes('stroke') && names(arrow).includes('fill'));
  assert.ok(names(draw({t: 'rect', c: '#43a047', a: [10, 10], b: [50, 60]})).includes('strokeRect'));
  const ellipse = draw({t: 'ellipse', c: '#fdd835', a: [10, 10], b: [50, 60]}); assert.ok(names(ellipse).includes('ellipse'));
  const num = draw({t: 'num', c: '#e53935', n: 7, p: [30, 30]}); assert.deepEqual(num.calls.find(c => c[0] === 'fillText').slice(1, 2), ['7']);
  const text = draw({t: 'text', c: '#ffffff', p: [5, 5], text: 'Fuga de aceite'}); assert.ok(names(text).includes('strokeText') && names(text).includes('fillText'));
  assert.equal(names(draw({t: 'pen', pts: [[1, 1]]})).filter(n => n === 'save').length, 1);
});

test('un color inválido cae al rojo y el texto largo se recorta', () => {
  const g = recorder(); drawShape(g, {t: 'rect', c: 'red;"><x', a: [0, 0], b: [9, 9]}, 800);
  assert.ok(g.calls.some(c => c[0] === 'set' && c[1] === 'strokeStyle' && c[2] === '#e53935'));
  const t = recorder(); drawShape(t, {t: 'text', c: '#e53935', p: [0, 0], text: 'x'.repeat(200)}, 800);
  assert.equal(t.calls.find(c => c[0] === 'fillText')[1].length, 60);
});

test('el grosor es proporcional al ancho y respeta el mínimo', () => {
  assert.ok(strokeWidth(1100, 'thick') > strokeWidth(1100, 'mid') && strokeWidth(1100, 'mid') > strokeWidth(1100, 'thin'));
  assert.ok(strokeWidth(100, 'thin') >= 2);
  assert.equal(strokeWidth(1100, 'desconocido'), strokeWidth(1100, 'mid'));
});

test('la barra ofrece todas las herramientas con nombre visible y estado accesible', () => {
  const html = annotatorToolbar();
  for (const [id, label] of TOOLS) assert.ok(html.includes(`data-annotate-tool="${id}"`) && html.includes(`>${label}<`), id);
  for (const [c, label] of COLORS) assert.ok(html.includes(`data-annotate-color="${c}"`) && html.includes(`aria-label="${label}"`), label);
  for (const word of ['Flecha', 'Círculo', 'Recuadro', 'Deshacer', 'Rehacer', 'Limpiar marcas']) assert.ok(html.includes(word), word);
  assert.match(html, /role="toolbar"/); assert.match(html, /aria-pressed="true"/);
});
