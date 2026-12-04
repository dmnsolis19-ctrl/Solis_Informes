import test from 'node:test';
import assert from 'node:assert/strict';
import {sniffImage, decodeFailureMessage, decodeImage} from '../public/js/image-decode.js';

const bytes = (...a) => Uint8Array.from(a);
const ascii = s => [...s].map(c => c.charCodeAt(0));
const file = (data, name = 'IMG_0001.jpg', size = data.length) => ({name, size, slice: () => ({arrayBuffer: async () => Uint8Array.from(data).buffer})});
const heic = [0, 0, 0, 24, ...ascii('ftypheic'), 0, 0, 0, 0];

test('reconoce el formato real por los primeros bytes', () => {
  assert.equal(sniffImage(bytes(0xff, 0xd8, 0xff, 0xe0)), 'jpeg');
  assert.equal(sniffImage(bytes(0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10)), 'png');
  assert.equal(sniffImage(Uint8Array.from([...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WEBP')])), 'webp');
  assert.equal(sniffImage(Uint8Array.from(heic)), 'heic');
  assert.equal(sniffImage(Uint8Array.from([0, 0, 0, 24, ...ascii('ftypmif1'), 0, 0, 0, 0])), 'heic');
  assert.equal(sniffImage(Uint8Array.from([0, 0, 0, 24, ...ascii('ftypavif'), 0, 0, 0, 0])), 'avif');
  assert.equal(sniffImage(Uint8Array.from(ascii('GIF89a'))), 'gif');
  assert.equal(sniffImage(bytes()), 'unknown'); assert.equal(sniffImage(null), 'unknown'); assert.equal(sniffImage(bytes(1, 2, 3)), 'unknown');
});

test('los mensajes explican qué pasó y qué hacer, en español y sin culpar', () => {
  assert.match(decodeFailureMessage('heic', 'IMG_1.heic'), /HEIC.*JPG/);
  assert.match(decodeFailureMessage('unknown', 'x.jpg', true), /vacía.*descargado/);
  assert.match(decodeFailureMessage('unknown', 'x.jpg'), /No se pudo leer «x\.jpg».*nube/);
  assert.match(decodeFailureMessage('avif', 'x'), /JPG, PNG o WebP/);
  assert.ok(decodeFailureMessage('unknown', 'a'.repeat(300)).length < 400, 'recorta nombres largos');
  for (const k of ['heic', 'avif', 'gif', 'unknown']) assert.doesNotMatch(decodeFailureMessage(k, 'x'), /source image|could not|decode/i);
});

test('si el bitmap directo falla, reintenta reducido y devuelve esa imagen', async () => {
  const calls = [], ok = {width: 1400, height: 933};
  const env = {createImageBitmap: async (f, o) => { calls.push(o || null); if (!o) throw new Error('The source image could not be decoded.'); return ok; }};
  assert.equal(await decodeImage(file([0xff, 0xd8, 0xff]), {env}), ok);
  assert.deepEqual(calls, [null, {resizeWidth: 1400, resizeQuality: 'medium'}]);
});

test('si fallan los dos bitmaps usa la etiqueta <img>', async () => {
  const img = {width: 800, height: 600}; let revoked = 0;
  class FakeImage { set src(v) { setTimeout(() => this.onload()); } constructor() { Object.assign(this, img); } }
  const env = {createImageBitmap: async () => { throw new Error('nope'); }, Image: FakeImage, URL: {createObjectURL: () => 'blob:x', revokeObjectURL: () => { revoked++; }}};
  const out = await decodeImage(file([0xff, 0xd8, 0xff]), {env});
  assert.equal(out.width, 800); assert.equal(revoked, 1);
});

test('si nada funciona, el error dice el formato real (HEIC) y no el texto técnico del navegador', async () => {
  class BadImage { set src(v) { setTimeout(() => this.onerror()); } }
  const env = {createImageBitmap: async () => { throw new Error('The source image could not be decoded.'); }, Image: BadImage, URL: {createObjectURL: () => 'blob:x', revokeObjectURL: () => {}}};
  await assert.rejects(decodeImage(file(heic, 'IMG_9.jpg'), {env}), e => /HEIC/.test(e.message) && !/source image/.test(e.message));
  await assert.rejects(decodeImage(file([1, 2, 3, 4], 'raro.jpg'), {env}), e => /No se pudo leer «raro\.jpg»/.test(e.message));
});

test('un archivo vacío (foto sin descargar) da un mensaje propio; una imagen de 0 px no se acepta', async () => {
  await assert.rejects(decodeImage(file([], 'nube.jpg', 0), {env: {}}), /vacía/);
  const env = {createImageBitmap: async () => ({width: 0, height: 0}), Image: class { set src(v) { setTimeout(() => this.onerror()); } }, URL: {createObjectURL: () => 'b', revokeObjectURL: () => {}}};
  await assert.rejects(decodeImage(file([0xff, 0xd8, 0xff]), {env}), /No se pudo leer/);
});
