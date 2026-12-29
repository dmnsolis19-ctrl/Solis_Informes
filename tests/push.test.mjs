import test from 'node:test';
import assert from 'node:assert/strict';
import {createECDH, createPublicKey, verify, hkdfSync, createDecipheriv, generateKeyPairSync, randomBytes} from 'node:crypto';
import worker from '../worker/index.js';
import {makeEnvironment} from '../scripts/local-bindings.mjs';
import {createSession, hashPassword, randomToken} from '../worker/auth.js';
import {b64u, encryptPayload, vapidHeader, vapidReady, validEndpoint, sendPush, runAgendaPush} from '../worker/push.js';
import {isFrequentCron, runScheduled} from '../worker/scheduled.js';
import {newOperation} from '../public/js/operations.js';
import {newCompany, uid} from '../public/js/domain.js';

function vapidKeys() {
  const {publicKey, privateKey} = generateKeyPairSync('ec', {namedCurve: 'prime256v1'}), pub = publicKey.export({format: 'jwk'}), priv = privateKey.export({format: 'jwk'});
  return {VAPID_PUBLIC_KEY: Buffer.concat([Buffer.from([4]), Buffer.from(pub.x, 'base64url'), Buffer.from(pub.y, 'base64url')]).toString('base64url'), VAPID_PRIVATE_KEY: priv.d};
}
function browser() { const ecdh = createECDH('prime256v1'); ecdh.generateKeys(); const auth = randomBytes(16); return {ecdh, auth, sub: {endpoint: 'https://fcm.googleapis.com/fcm/send/ficticio', p256dh: ecdh.getPublicKey().toString('base64url'), auth: auth.toString('base64url')}}; }
/** Lo que hace el navegador al recibir: descifra el mensaje con su llave privada (RFC 8291). */
function decrypt(b, body) {
  const salt = body.subarray(0, 16), idlen = body[20], asPublic = body.subarray(21, 21 + idlen), cipher = body.subarray(21 + idlen);
  const secret = b.ecdh.computeSecret(asPublic), uaPublic = b.ecdh.getPublicKey();
  const ikm = Buffer.from(hkdfSync('sha256', secret, b.auth, Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]), 32));
  const cek = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: aes128gcm\0', 16)), nonce = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: nonce\0', 12));
  const d = createDecipheriv('aes-128-gcm', cek, nonce); d.setAuthTag(cipher.subarray(-16));
  const plain = Buffer.concat([d.update(cipher.subarray(0, -16)), d.final()]); assert.equal(plain.at(-1), 2, 'relleno de último bloque');
  return plain.subarray(0, -1).toString('utf8');
}

test('el aviso viaja cifrado de extremo a extremo y solo el navegador puede leerlo', async () => {
  const b = browser(), body = await encryptPayload(b.sub, JSON.stringify({title: 'Hoy tienes 2 citas', body: 'ñandú 09:00'}));
  assert.deepEqual(JSON.parse(decrypt(b, Buffer.from(body))), {title: 'Hoy tienes 2 citas', body: 'ñandú 09:00'});
  assert.ok(!Buffer.from(body).includes(Buffer.from('citas')), 'el texto no aparece sin cifrar');
  const other = browser(); assert.throws(() => decrypt(other, Buffer.from(body)));
  await assert.rejects(() => encryptPayload({...b.sub, auth: 'AAAA'}, 'x'), /inválida/);
});
test('la firma VAPID es válida y apunta al servicio del navegador', async () => {
  const env = {...vapidKeys(), APP_URL: 'https://solis.example'}, h = await vapidHeader(env, 'https://fcm.googleapis.com/fcm/send/x', 1_800_000_000_000);
  const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(h); assert.equal(k, env.VAPID_PUBLIC_KEY);
  const [head, claims, sig] = jwt.split('.'), c = JSON.parse(Buffer.from(claims, 'base64url'));
  assert.equal(c.aud, 'https://fcm.googleapis.com'); assert.equal(c.sub, 'https://solis.example'); assert.ok(c.exp - 1_800_000_000 <= 24 * 3600);
  const pub = createPublicKey({key: {kty: 'EC', crv: 'P-256', x: b64u.encode(b64u.decode(k).slice(1, 33)), y: b64u.encode(b64u.decode(k).slice(33))}, format: 'jwk'});
  assert.ok(verify('sha256', Buffer.from(head + '.' + claims), {key: pub, dsaEncoding: 'ieee-p1363'}, Buffer.from(sig, 'base64url')));
});
test('solo se envía a los servicios de avisos de los navegadores y nunca sin llaves', async () => {
  assert.ok(validEndpoint('https://fcm.googleapis.com/fcm/send/abc')); assert.ok(validEndpoint('https://updates.push.services.mozilla.com/wpush/v2/abc')); assert.ok(validEndpoint('https://web.push.apple.com/abc'));
  for (const bad of ['http://fcm.googleapis.com/x', 'https://evil.example/x', 'https://169.254.169.254/x', 'https://fcm.googleapis.com.evil.example/x', 'https://u:p@fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x', 'nada']) assert.ok(!validEndpoint(bad), bad);
  assert.ok(!vapidReady({})); assert.ok(vapidReady(vapidKeys()));
  assert.equal(await sendPush({}, browser().sub, {title: 'x'}), 'error');
});
test('un 410 del servicio de avisos marca el dispositivo como perdido', async () => {
  const env = vapidKeys(), real = globalThis.fetch; let seen;
  globalThis.fetch = async (url, init) => { seen = {url, init}; return new Response('', {status: 410}); };
  try { assert.equal(await sendPush(env, browser().sub, {title: 't'}), 'gone'); assert.equal(seen.init.headers['Content-Encoding'], 'aes128gcm'); assert.match(seen.init.headers.Authorization, /^vapid t=/); } finally { globalThis.fetch = real; }
});
test('el cron frecuente solo manda recordatorios y el diario hace todo', () => {
  assert.ok(isFrequentCron('*/15 * * * *')); assert.ok(isFrequentCron('0 8,12 * * *')); assert.ok(!isFrequentCron('0 11 * * *')); assert.ok(!isFrequentCron('')); assert.ok(!isFrequentCron(undefined));
});

// ---------- Servidor ----------
const req = (path, body, cookie = '') => new Request('https://solis.test' + path, {method: body === undefined ? 'GET' : 'POST', headers: {'Content-Type': 'application/json', 'X-Solis-Client': '6', ...(cookie ? {Cookie: cookie} : {})}, body: body === undefined ? undefined : JSON.stringify(body)});
async function call(env, path, body, cookie = '') { const response = await worker.fetch(req(path, body, cookie), env, {waitUntil() {}}); const type = response.headers.get('content-type') || ''; return {status: response.status, value: type.includes('json') ? await response.json() : await response.text(), response}; }
async function setup(withKeys = true) {
  const env = makeEnvironment(); if (withKeys) Object.assign(env, vapidKeys());
  const r = await call(env, '/api/setup', {email: 'p@example.test', password: 'push-password-123456', setupToken: env.SETUP_TOKEN}); assert.equal(r.status, 201);
  const cookie = r.response.headers.get('Set-Cookie').split(';')[0], me = (await env.DB.prepare('SELECT id,workspace_id FROM users LIMIT 1').first());
  return {env, cookie, userId: me.id, ws: me.workspace_id};
}
test('los avisos se suscriben, se consultan y se desactivan; sin llaves todo queda apagado', async () => {
  const off = await setup(false); assert.deepEqual((await call(off.env, '/api/push/status', undefined, off.cookie)).value.enabled, false);
  assert.equal((await call(off.env, '/api/push/subscribe', {endpoint: 'https://fcm.googleapis.com/x', keys: {}}, off.cookie)).status, 503);
  const {env, cookie} = await setup(), status = (await call(env, '/api/push/status', undefined, cookie)).value; assert.equal(status.enabled, true); assert.equal(status.devices, 0); assert.ok(status.publicKey);
  const b = browser();
  assert.equal((await call(env, '/api/push/subscribe', {endpoint: 'https://evil.example/x', keys: {p256dh: b.sub.p256dh, auth: b.sub.auth}}, cookie)).status, 400);
  assert.equal((await call(env, '/api/push/subscribe', {endpoint: b.sub.endpoint, keys: {p256dh: 'corto', auth: b.sub.auth}}, cookie)).status, 400);
  assert.equal((await call(env, '/api/push/subscribe', {endpoint: b.sub.endpoint, keys: {p256dh: b.sub.p256dh, auth: b.sub.auth}}, cookie)).status, 200);
  assert.equal((await call(env, '/api/push/status', undefined, cookie)).value.devices, 1);
  assert.equal((await call(env, '/api/push/unsubscribe', {endpoint: b.sub.endpoint}, cookie)).status, 200);
  assert.equal((await call(env, '/api/push/status', undefined, cookie)).value.devices, 0);
  assert.equal((await call(env, '/api/push/status')).status, 401, 'sin sesión no hay acceso');
});
test('el aviso de prueba llega al dispositivo de la persona y se limita', async () => {
  const {env, cookie} = await setup(), b = browser(), real = globalThis.fetch, got = [];
  await call(env, '/api/push/subscribe', {endpoint: b.sub.endpoint, keys: {p256dh: b.sub.p256dh, auth: b.sub.auth}}, cookie);
  globalThis.fetch = async (url, init) => { got.push(decrypt(b, Buffer.from(init.body))); return new Response('', {status: 201}); };
  try { const r = await call(env, '/api/push/test', {}, cookie); assert.equal(r.status, 200); assert.match(JSON.parse(got[0]).title, /Prueba/); } finally { globalThis.fetch = real; }
  globalThis.fetch = async () => new Response('', {status: 410});
  try { assert.equal((await call(env, '/api/push/test', {}, cookie)).status, 409); assert.equal((await call(env, '/api/push/status', undefined, cookie)).value.devices, 0, 'el dispositivo caído se borra'); } finally { globalThis.fetch = real; }
});
test('cada persona recibe el resumen de la mañana y el recordatorio de sus citas, una sola vez', async () => {
  const {env, cookie, userId, ws} = await setup(), b = browser(), real = globalThis.fetch, msgs = [];
  await call(env, '/api/push/subscribe', {endpoint: b.sub.endpoint, keys: {p256dh: b.sub.p256dh, auth: b.sub.auth}}, cookie);
  const company = {...newCompany(), id: 'cc1'}, day = '2026-12-30';
  const put = async (v, owner) => env.DB.prepare('INSERT INTO entities(workspace_id,kind,id,version,mutation_id,deleted,folio,revision,data,updated_at,updated_by) VALUES(?,?,?,?,?,0,NULL,0,?,?,?)').bind(ws, 'workOrders', v.id, 1, uid(), JSON.stringify(v), new Date().toISOString(), userId).run();
  const cita = (o) => ({...newOperation('workOrders', 'cc1'), agenda: '1', type: 'Orden de trabajo', status: 'Planificada', dueDate: day, ownerId: userId, ...o});
  await put(cita({name: 'Tablero · Cliente Uno', startTime: '09:00', place: 'Bodega Norte'}));
  await put(cita({name: 'Visita · Cliente Dos', startTime: '15:00'}));
  await put(cita({name: 'De otra persona', ownerId: 'otro', startTime: '09:30'}));
  await put(cita({name: 'Cancelada', status: 'Cancelada'}));
  globalThis.fetch = async (url, init) => { msgs.push(JSON.parse(decrypt(b, Buffer.from(init.body)))); return new Response('', {status: 201}); };
  try {
    const at = h => new Date(`${day}T${h}:00-03:00`);
    const morning = await runAgendaPush(env, at('08:00'), {morning: true}); assert.equal(morning.sent, 1);
    assert.equal(msgs[0].title, 'Hoy tienes 2 citas'); assert.match(msgs[0].body, /09:00 Tablero · Cliente Uno · 15:00 Visita · Cliente Dos/); assert.ok(!/otra persona|Cancelada/.test(msgs[0].body));
    assert.equal((await runAgendaPush(env, at('08:05'), {morning: true})).sent, 0, 'no se repite el mismo día');
    assert.equal((await runAgendaPush(env, at('08:10'), {morning: false})).sent, 1, 'a 50 min de la cita de las 9 ya avisa');
    assert.match(msgs[1].title, /^En 50 min: Tablero/); assert.match(msgs[1].body, /Bodega Norte/);
    assert.equal((await runAgendaPush(env, at('08:20'), {morning: false})).sent, 0, 'el recordatorio no se repite');
    assert.equal((await runAgendaPush(env, at('13:00'), {morning: false})).sent, 0, 'la de las 15 aún está lejos');
    const viaCron = await runScheduled(env, at('14:15'), '*/15 * * * *'); assert.equal(viaCron.push.sent, 1); assert.ok(!('digests' in viaCron), 'el cron frecuente no manda el correo diario');
  } finally { globalThis.fetch = real; }
});
