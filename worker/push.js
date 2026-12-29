// Avisos push de la agenda (Web Push estándar, sin dependencias): cifrado RFC 8291 y firma VAPID RFC 8292 con WebCrypto.
// Requiere los secretos VAPID_PUBLIC_KEY y VAPID_PRIVATE_KEY (se generan con `node scripts/vapid.mjs`). Sin ellos, todo queda apagado.
import {fail,jsonBody} from './validation.js';
import {rateLimit} from './auth.js';
import {isOpen,startMinutes,timeLabel} from '../public/js/agenda.js';

const enc = new TextEncoder();
export const b64u = {
  encode: bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  decode: text => { const s = String(text || '').replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(s + '='.repeat((4 - s.length % 4) % 4)), c => c.charCodeAt(0)); }
};
const concat = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
export const vapidReady = env => /^[A-Za-z0-9_-]{86,90}$/.test(env.VAPID_PUBLIC_KEY || '') && /^[A-Za-z0-9_-]{42,46}$/.test(env.VAPID_PRIVATE_KEY || '');
// Solo se acepta enviar a los servicios de notificación de los navegadores (evita que una cuenta use el servidor para llamar a cualquier dirección).
const PUSH_HOSTS = [/(^|\.)googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/, /(^|\.)push\.apple\.com$/];
export function validEndpoint(value) {
  try { const u = new URL(value); return u.protocol === 'https:' && !u.port && !u.username && value.length <= 600 && PUSH_HOSTS.some(re => re.test(u.hostname)); } catch { return false; }
}
const hkdf = async (ikm, salt, info, bytes) => crypto.subtle.deriveBits({name: 'HKDF', hash: 'SHA-256', salt, info}, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), bytes * 8);

/** Cifra el mensaje para un navegador (aes128gcm). `sub` = {p256dh, auth} en base64url. */
export async function encryptPayload(sub, text) {
  const uaPublic = b64u.decode(sub.p256dh), authSecret = b64u.decode(sub.auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4 || authSecret.length !== 16) throw new Error('Suscripción inválida.');
  const pair = await crypto.subtle.generateKey({name: 'ECDH', namedCurve: 'P-256'}, true, ['deriveBits']), asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, {name: 'ECDH', namedCurve: 'P-256'}, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({name: 'ECDH', public: uaKey}, pair.privateKey, 256));
  const ikm = new Uint8Array(await hkdf(secret, authSecret, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(ikm, salt, enc.encode('Content-Encoding: aes128gcm\0'), 16), nonce = new Uint8Array(await hkdf(ikm, salt, enc.encode('Content-Encoding: nonce\0'), 12));
  const data = enc.encode(text); if (data.length > 3500) throw new Error('Mensaje demasiado largo.');
  const body = new Uint8Array(await crypto.subtle.encrypt({name: 'AES-GCM', iv: nonce}, await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']), concat(data, new Uint8Array([2]))));
  return concat(salt, new Uint8Array([0, 0, 16, 0, 65]), asPublic, body);
}
/** Cabecera VAPID firmada (ES256) para el servicio de notificaciones de ese navegador. */
export async function vapidHeader(env, endpoint, now = Date.now()) {
  const pub = b64u.decode(env.VAPID_PUBLIC_KEY);
  const key = await crypto.subtle.importKey('jwk', {kty: 'EC', crv: 'P-256', x: b64u.encode(pub.slice(1, 33)), y: b64u.encode(pub.slice(33, 65)), d: env.VAPID_PRIVATE_KEY, ext: true}, {name: 'ECDSA', namedCurve: 'P-256'}, false, ['sign']);
  const head = b64u.encode(enc.encode(JSON.stringify({typ: 'JWT', alg: 'ES256'}))), claims = b64u.encode(enc.encode(JSON.stringify({aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: /^(mailto:|https:\/\/)/.test(env.VAPID_SUBJECT || '') ? env.VAPID_SUBJECT : (env.APP_URL?.startsWith('https://') ? env.APP_URL : 'mailto:admin@example.invalid')})));
  const sig = new Uint8Array(await crypto.subtle.sign({name: 'ECDSA', hash: 'SHA-256'}, key, enc.encode(head + '.' + claims)));
  return `vapid t=${head}.${claims}.${b64u.encode(sig)}, k=${env.VAPID_PUBLIC_KEY}`;
}
/** Envía un aviso. Devuelve 'ok', 'gone' (la suscripción ya no existe) o 'error'. */
export async function sendPush(env, sub, message, {ttl = 3600, urgency = 'normal'} = {}) {
  if (!vapidReady(env) || !validEndpoint(sub.endpoint)) return 'error';
  try {
    const body = await encryptPayload(sub, JSON.stringify(message));
    const response = await fetch(sub.endpoint, {method: 'POST', headers: {Authorization: await vapidHeader(env, sub.endpoint), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(ttl), Urgency: urgency}, body});
    if (response.status === 404 || response.status === 410) return 'gone';
    return response.ok ? 'ok' : 'error';
  } catch { return 'error'; }
}
const cut = (t, n) => { const s = String(t || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
async function subsOf(env, userId) { return (await env.DB.prepare('SELECT endpoint,p256dh,auth FROM push_subscriptions WHERE user_id=?').bind(userId).all()).results; }
export async function pushToUser(env, userId, message, options) {
  let ok = 0;
  for (const s of await subsOf(env, userId)) {
    const r = await sendPush(env, s, message, options);
    if (r === 'ok') { ok++; await env.DB.prepare('UPDATE push_subscriptions SET last_ok_at=? WHERE endpoint=?').bind(new Date().toISOString(), s.endpoint).run(); }
    else if (r === 'gone') await env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint=?').bind(s.endpoint).run();
  }
  return ok;
}

// ---------- Rutas ----------
export async function pushRoute(req, env, user, url) {
  const path = url.pathname;
  if (!path.startsWith('/api/push/')) return null;
  if (user.role === 'client') fail(403, 'Los avisos de agenda son solo para el personal.');
  if (path === '/api/push/status' && req.method === 'GET') {
    const mine = (await env.DB.prepare('SELECT COUNT(*) AS n FROM push_subscriptions WHERE user_id=?').bind(user.id).first()).n;
    return Response.json({enabled: vapidReady(env), publicKey: vapidReady(env) ? env.VAPID_PUBLIC_KEY : '', devices: mine, leadMinutes: leadMinutes(env)});
  }
  if (!vapidReady(env)) fail(503, 'Los avisos no están configurados en el servidor.');
  if (path === '/api/push/subscribe' && req.method === 'POST') {
    const b = await jsonBody(req, 4000), endpoint = String(b.endpoint || ''), p = String(b.keys?.p256dh || ''), a = String(b.keys?.auth || '');
    if (!validEndpoint(endpoint)) fail(400, 'Este navegador no ofrece un servicio de avisos compatible.');
    try { if (b64u.decode(p).length !== 65 || b64u.decode(a).length !== 16) throw new Error(); } catch { fail(400, 'Suscripción inválida.'); }
    const count = (await env.DB.prepare('SELECT COUNT(*) AS n FROM push_subscriptions WHERE user_id=? AND endpoint!=?').bind(user.id, endpoint).first()).n;
    if (count >= 10) fail(400, 'Llegaste al máximo de 10 dispositivos con avisos. Desactiva alguno.');
    await env.DB.prepare('INSERT INTO push_subscriptions(endpoint,workspace_id,user_id,p256dh,auth,created_at) VALUES(?,?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET workspace_id=excluded.workspace_id,user_id=excluded.user_id,p256dh=excluded.p256dh,auth=excluded.auth').bind(endpoint, user.workspaceId, user.id, p, a, new Date().toISOString()).run();
    return Response.json({ok: true});
  }
  if (path === '/api/push/unsubscribe' && req.method === 'POST') {
    const b = await jsonBody(req, 2000); await env.DB.prepare('DELETE FROM push_subscriptions WHERE user_id=? AND endpoint=?').bind(user.id, String(b.endpoint || '')).run();
    return Response.json({ok: true});
  }
  if (path === '/api/push/test' && req.method === 'POST') {
    if (!(await rateLimit(env, 'pushtest:' + user.id, 5, 3600000))) fail(429, 'Ya enviaste varios avisos de prueba. Espera un rato.');
    const sent = await pushToUser(env, user.id, {title: 'Prueba de avisos', body: 'Si ves esto, la agenda te avisará en este dispositivo.', tag: 'solis-test', url: '/'}, {ttl: 300, urgency: 'high'});
    if (!sent) fail(409, 'No pude entregar el aviso. Activa los avisos en este dispositivo e inténtalo de nuevo.');
    return Response.json({sent});
  }
  return null;
}

// ---------- Avisos de la agenda ----------
export const leadMinutes = env => Math.max(10, Math.min(240, Number(env.PUSH_LEAD_MINUTES) || 60));
const zoned = (date, timeZone) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(date).map(x => [x.type, x.value])); return {day: `${p.year}-${p.month}-${p.day}`, minutes: +p.hour * 60 + +p.minute}; };
const claim = async (env, userId, day, kind, now) => (await env.DB.prepare('INSERT OR IGNORE INTO notification_log(user_id,day,kind,sent_at) VALUES(?,?,?,?)').bind(userId, day, kind, now.toISOString()).run()).meta.changes > 0;
const release = (env, userId, day, kind) => env.DB.prepare('DELETE FROM notification_log WHERE user_id=? AND day=? AND kind=?').bind(userId, day, kind).run();

/** Modo diario: resumen de la mañana. Modo frecuente (cron cada pocos minutos): recordatorio previo a cada cita con hora. Cada persona recibe solo lo suyo. */
export async function runAgendaPush(env, now = new Date(), {morning = true, timeZone = 'America/Santiago'} = {}) {
  if (!env.DB || !vapidReady(env)) return {sent: 0, skipped: 'avisos no configurados'};
  const {day, minutes} = zoned(now, timeZone), lead = leadMinutes(env);
  let sent = 0;
  for (const {id: workspaceId} of (await env.DB.prepare('SELECT DISTINCT workspace_id AS id FROM push_subscriptions').all()).results) {
    const orders = (await env.DB.prepare("SELECT data FROM entities WHERE workspace_id=? AND kind='workOrders' AND deleted=0 LIMIT 5000").bind(workspaceId).all()).results.map(r => JSON.parse(r.data));
    const users = (await env.DB.prepare('SELECT DISTINCT user_id FROM push_subscriptions WHERE workspace_id=?').bind(workspaceId).all()).results;
    for (const {user_id: userId} of users) {
      const todays = orders.filter(v => v.ownerId === userId && v.dueDate === day && isOpen(v)).sort((a, b) => (startMinutes(a) ?? 1e4) - (startMinutes(b) ?? 1e4));
      if (morning && todays.length && await claim(env, userId, day, 'push-morning', now)) {
        const line = v => `${timeLabel(v) ? timeLabel(v) + ' ' : ''}${v.name}`;
        const ok = await pushToUser(env, userId, {title: todays.length === 1 ? 'Hoy tienes 1 cita' : `Hoy tienes ${todays.length} citas`, body: cut(todays.map(line).join(' · '), 180), tag: 'solis-agenda-' + day, url: '/'});
        if (ok) sent++; else await release(env, userId, day, 'push-morning');
      }
      if (morning) continue; // el resumen de la mañana ya cubre las citas del día; los recordatorios los manda el cron frecuente
      for (const v of todays) {
        const start = startMinutes(v); if (start === null) continue;
        const wait = start - minutes; if (wait <= 0 || wait > lead) continue;
        const kind = 'push-r:' + String(v.id).slice(0, 40);
        if (!(await claim(env, userId, day, kind, now))) continue;
        const ok = await pushToUser(env, userId, {title: `En ${wait} min: ${cut(v.name, 70)}`, body: cut([timeLabel(v) && `A las ${timeLabel(v)}`, v.place, v.contactPhone].filter(Boolean).join(' · ') || 'Revisa los detalles en la agenda.', 160), tag: 'solis-r-' + v.id, url: '/'}, {ttl: 1800, urgency: 'high'});
        if (ok) sent++; else await release(env, userId, day, kind);
      }
    }
  }
  return {sent};
}
