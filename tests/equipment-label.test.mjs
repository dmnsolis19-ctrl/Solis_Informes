import test from 'node:test';
import assert from 'node:assert/strict';
import {labelSvg, labelQr, labelFileName, labelData, LABEL_MM} from '../public/js/equipment-label.js';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const base = {tag: 'EQ-001', name: 'Bomba principal', brand: 'Grundfos', model: 'CR 10', company: 'Solis Ingeniería', url: 'https://app.example.cl/#equipment=abc123'};

test('la etiqueta es un SVG de 90 × 55 mm con el TAG, el nombre y la empresa', () => {
  const svg = labelSvg(base);
  assert.match(svg, /^<svg [^>]*width="90mm" height="55mm"/);
  assert.deepEqual(LABEL_MM, {width: 90, height: 55});
  for (const text of ['EQ-001', 'Bomba principal', 'Grundfos · CR 10', 'SOLIS INGENIERÍA', 'Escanea para ver']) assert.ok(svg.includes(text), text);
});

test('el QR usa corrección de errores alta y cubre la dirección completa', () => {
  const high = labelQr(base.url), qr = labelQr('https://app.example.cl/#equipment=' + 'x'.repeat(10));
  assert.ok(high.size >= 29, 'la corrección alta exige una versión mayor que la media para esta dirección');
  assert.ok(high.path.startsWith('M'));
  assert.ok(qr.size >= 21);
});

test('el logo va al centro solo si es una imagen válida en data URL', () => {
  assert.match(labelSvg({...base, logo: PNG}), /<image href="data:image\/png;base64,/);
  for (const bad of ['', 'https://x.test/logo.png', '/api/assets/' + 'a'.repeat(64), 'data:image/svg+xml;base64,AAAA', 'javascript:alert(1)', 'data:image/png;base64,"><script>']) assert.doesNotMatch(labelSvg({...base, logo: bad}), /<image/, bad);
});

test('todo texto se escapa y los textos largos se recortan', () => {
  const svg = labelSvg({...base, tag: '<b>"X"&', name: '<script>alert(1)</script>' + 'n'.repeat(80), company: 'A&B <i>'});
  assert.doesNotMatch(svg, /<script|<b>|<i>/);
  assert.match(svg, /&lt;script&gt;/);
  assert.ok(svg.includes('…'));
});

test('los colores inválidos vuelven a los de la marca por defecto', () => {
  const svg = labelSvg({...base, color: 'red;"><x', accent: 'url(#x)'});
  assert.doesNotMatch(svg, /red|url\(#x\)|<x/);
  assert.match(svg, /#123f54/);
  assert.match(labelSvg({...base, color: '#0a3d62', accent: '#e17055'}), /#0a3d62/);
});

test('el nombre de archivo es seguro y labelData arma los datos desde el equipo y la empresa', () => {
  assert.equal(labelFileName('EQ 001/../x', 'svg'), 'Etiqueta_EQ_001_x.svg');
  assert.equal(labelFileName('', 'png'), 'Etiqueta_equipo.png');
  const data = labelData({tag: 'T1', name: 'N', brand: 'B', model: 'M'}, {tradeName: 'Marca', name: 'Razón', color: '#111111', accent: '#222222'}, 'https://u/#equipment=1', PNG);
  assert.deepEqual(data, {tag: 'T1', name: 'N', brand: 'B', model: 'M', company: 'Marca', logo: PNG, url: 'https://u/#equipment=1', color: '#111111', accent: '#222222'});
});

test('no muta ni depende del DOM', () => {
  const input = Object.freeze({...base});
  assert.equal(labelSvg(input), labelSvg(input));
});
