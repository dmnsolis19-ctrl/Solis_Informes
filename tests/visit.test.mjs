import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';
import {makeEnvironment} from '../scripts/local-bindings.mjs';
import {newCompany,newReport,normalizeReport,validateReport,quotePending,proposalTotals,uid} from '../public/js/domain.js';
import {renderDocument} from '../public/js/render.js';
import {proposalFromSurvey} from '../public/js/operations.js';
import {newFieldVisit,normalizeFieldVisit,validateFieldVisit,defaultRic,answerRows,pendingItems,summaryText,digest,confirmationState,pickedPhotos,jobTypes,UNKNOWN} from '../public/js/visit-types.js';
import {validateReportData} from '../worker/validation.js';

const company = {...newCompany(), name: 'Empresa Ficticia SpA'};
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
function survey() {
  const r = Object.assign(newReport('survey', company, 'LV-0001'), {customerCompany: 'Cliente Ficticio', customerName: 'Ana', customerPhone: '+56 9 0000 0000', site: 'Bodega Norte', photos: [{id: 'p1', dataUrl: PNG, caption: 'Tablero', tag: '', takenAt: '', geo: ''}, {id: 'p2', dataUrl: PNG, caption: 'Pasillo', tag: '', takenAt: '', geo: ''}]});
  const v = newFieldVisit(); v.jobTypes = ['iluminacion', 'tablero']; v.needs = 'Cotizar iluminación y un tablero nuevo.'; v.ric = defaultRic(v.jobTypes);
  v.answers['ilu.cantidad'] = {value: '12', origin: 'estimado'}; v.answers['ilu.ambiente'] = {value: 'Interior', origin: 'informado'}; v.answers['ilu.altura'] = {value: '', origin: 'verificar'};
  r.fieldVisit = v; return r;
}

test('los tipos de trabajo son datos con preguntas y puntos RIC sin textos de norma', () => {
  assert.deepEqual(jobTypes.map(t => t.id), ['iluminacion', 'tablero']);
  const ric = defaultRic(['iluminacion', 'tablero']);
  assert.ok(ric.length >= 6 && new Set(ric.map(p => p.id)).size === ric.length);
  assert.ok(ric.every(p => p.state === 'Por verificar' && p.ref === ''), 'la referencia queda vacía para que la complete la persona');
  assert.ok(!JSON.stringify(jobTypes).match(/art[ií]culo|pliego\s*(n|N)|RIC\s*\d/), 'sin números de pliego ni artículos');
  assert.ok(jobTypes.every(t => t.questions.every(q => q.kind !== 'choice' || q.options.length >= 2)));
});

test('las respuestas guardan su origen y lo que falta queda como pendiente', () => {
  const v = survey().fieldVisit, rows = answerRows(v), light = rows.find(g => g.id === 'iluminacion');
  assert.equal(light.items.find(i => i.key === 'ilu.cantidad').estimated, true);
  assert.equal(light.items.find(i => i.key === 'ilu.altura').known, false);
  const pending = pendingItems(v);
  assert.ok(pending.includes('Circuito de iluminación: Altura de montaje') && pending.includes('Circuito de iluminación: Potencia por luminaria'));
  assert.ok(pending.some(p => p.startsWith('Lista RIC:')));
  assert.ok(!pending.includes('Circuito de iluminación: Cantidad de luminarias'));
});

test('el servidor revisa los datos de la visita y rechaza lo que no corresponde', () => {
  const ok = survey().fieldVisit; assert.equal(validateFieldVisit(ok).needs, ok.needs);
  assert.equal(validateFieldVisit(null), null);
  const bad = fn => assert.throws(() => validateFieldVisit(fn(structuredClone(ok))), /Visita|inválid/);
  bad(v => { v.answers['ilu.x'] = {value: 'a', origin: 'inventado'}; return v; });
  bad(v => { v.answers['Con Espacios'] = {value: 'a', origin: ''}; return v; });
  bad(v => { v.needs = 'x'.repeat(8001); return v; });
  bad(v => { v.ric[0].state = 'Cumple la norma'; return v; });
  bad(v => { v.confirmation = {name: 'A', at: 'ayer', signature: 'data:text/html;base64,AAAA', digest: 'abc'}; return v; });
  bad(v => { v.jobTypes = Array.from({length: 9}, (_, i) => 'a' + i); return v; });
  const clean = normalizeFieldVisit({needs: 5, answers: {'a.b': {value: 3, origin: 'x'}}, jobTypes: ['<script>'], ric: [{label: 'x', state: 'rara'}]});
  assert.equal(clean.needs, ''); assert.deepEqual(clean.jobTypes, []); assert.equal(clean.ric[0].state, 'Por verificar'); assert.deepEqual(clean.answers['a.b'], {value: '', origin: ''});
});

test('la confirmación del cliente avisa si el resumen cambió después', () => {
  const r = survey(); assert.equal(confirmationState(r), 'none');
  r.fieldVisit.confirmation = {name: 'Ana', at: new Date().toISOString(), signature: PNG, digest: digest(summaryText(r))};
  assert.equal(confirmationState(r), 'ok');
  r.fieldVisit.answers['ilu.cantidad'].value = '13'; assert.equal(confirmationState(r), 'stale');
  r.fieldVisit.answers['ilu.cantidad'].value = '12'; assert.equal(confirmationState(r), 'ok');
  r.fieldVisit.photoSkip = ['p2']; assert.equal(confirmationState(r), 'stale', 'cambiar las fotos también cambia lo confirmado');
});

test('una partida por cotizar no es gratuita, no se muestra como $0 y bloquea la propuesta', () => {
  const p = newReport('proposal', company, 'PR-1'); Object.assign(p, {serviceDate: '2026-12-01', taxRate: '19', proposalItems: [{id: uid(), description: 'Material', quantity: '2', unit: 'un', price: '1000', code: '', priceDate: '', pending: ''}, {id: uid(), description: 'Mano de obra', quantity: '1', unit: 'gl', price: '', code: '', priceDate: '', pending: '1'}]});
  assert.equal(quotePending(p).length, 1);
  assert.equal(proposalTotals(p).subtotal, 2000, 'la partida por cotizar no suma');
  assert.ok(validateReport(p).some(x => x.startsWith('Partidas por cotizar')));
  const html = renderDocument(p, '', {origin: 'https://x.test'});
  assert.match(html, /Por cotizar/); assert.match(html, /no incluye 1 partida por cotizar/);
  p.proposalItems[1].pending = ''; p.proposalItems[1].price = '0';
  assert.ok(!validateReport(p).some(x => x.startsWith('Partidas por cotizar')), 'precio 0 explícito sigue siendo una partida gratuita');
  p.proposalItems[1].price = ''; assert.ok(validateReport(p).includes('Cantidades y precios válidos'), 'precio vacío sin marcar no pasa');
  p.status = 'Emitido'; assert.ok(!validateReport(p).includes('Cantidades y precios válidos'), 'un documento ya emitido se valida como antes');
  const all = structuredClone(p); all.status = 'Borrador'; all.proposalItems.forEach(i => { i.pending = '1'; i.price = ''; });
  assert.doesNotMatch(renderDocument(all, '', {origin: 'https://x.test'}), /\$\s?0\b/);
});

test('crear la propuesta desde la visita copia cliente, alcance y fotos elegidas y deja todo por cotizar', () => {
  const s = survey(); s.fieldVisit.photoSkip = ['p2'];
  const p = proposalFromSurvey(s, company, 'PR-0001');
  assert.equal(p.template, 'proposal'); assert.equal(p.status, 'Borrador'); assert.equal(p.customerCompany, 'Cliente Ficticio');
  assert.deepEqual(p.derivedFrom, {id: s.id, folio: 'LV-0001', revision: 0, status: 'Borrador', via: 'visita'});
  assert.equal(p.photos.length, 1); assert.notEqual(p.photos[0].id, 'p1', 'las fotos se copian con identificador propio');
  assert.deepEqual(p.proposalItems.map(i => [i.pending, i.price]), [['1', ''], ['1', '']]);
  assert.match(p.scope, /Cantidad de luminarias: 12 un \(estimado\)/); assert.doesNotMatch(p.scope, /Altura de montaje/);
  assert.match(p.observations, /Altura de montaje/);
  assert.throws(() => proposalFromSurvey({...s, status: 'Aprobado'}, company, 'PR-2'), /Borrador/);
  assert.throws(() => proposalFromSurvey(Object.assign(newReport('general', company, 'X'), {}), company, 'PR-3'), /no se puede convertir/);
  assert.equal(normalizeReport(p, company).proposalItems[0].pending, '1');
});

test('los informes antiguos se abren igual: sin visita ni campos nuevos en las partidas', () => {
  const old = newReport('proposal', company, 'PR-OLD'); delete old.fieldVisit; old.proposalItems = [{id: 'a', description: 'X', quantity: '1', unit: 'un', price: '500'}];
  const n = normalizeReport(old, company);
  assert.equal(n.fieldVisit, null); assert.deepEqual([n.proposalItems[0].code, n.proposalItems[0].pending, n.proposalItems[0].price], ['', '', '500']);
});

// ---- Servidor ----
const req = (path, body, cookie = '', method = body === undefined ? 'GET' : 'POST') => new Request('https://solis.test' + path, {method, headers: {'Content-Type': 'application/json', 'X-Solis-Client': '6', ...(cookie ? {Cookie: cookie} : {})}, body: body === undefined ? undefined : JSON.stringify(body)});
async function call(env, path, body, cookie = '', method) { const response = await worker.fetch(req(path, body, cookie, method), env, {waitUntil() {}}); const type = response.headers.get('content-type') || ''; return {status: response.status, value: type.includes('json') ? await response.json() : await response.text(), response}; }
const push = (env, cookie, kind, data, baseVersion = 0) => call(env, '/api/sync/push', {kind, id: data.id, data, baseVersion, mutationId: uid(), deleted: false}, cookie);
async function setup() { const env = makeEnvironment(), r = await call(env, '/api/setup', {email: 'v@example.test', password: 'visit-password-123456', setupToken: env.SETUP_TOKEN}); assert.equal(r.status, 201); const cookie = r.response.headers.get('Set-Cookie').split(';')[0]; assert.equal((await push(env, cookie, 'companies', company)).status, 200); return {env, cookie}; }

test('el servidor guarda la visita y su propuesta vinculada, y rechaza orígenes falsos', async () => {
  const {env, cookie} = await setup(), s = survey(); s.companyId = company.id; s.companySnapshot = company;
  const saved = await push(env, cookie, 'reports', s); assert.equal(saved.status, 200, JSON.stringify(saved.value));
  const p = proposalFromSurvey(s, company, 'PR-0001'); p.companyId = company.id;
  {const rr = await push(env, cookie, 'reports', p); assert.equal(rr.status, 200, JSON.stringify(rr.value));}
  const fake = structuredClone(p); fake.id = uid(); fake.folio = 'PR-0002'; fake.derivedFrom.status = 'Borrador'; delete fake.derivedFrom.via;
  const r1 = await push(env, cookie, 'reports', fake); assert.equal(r1.status, 400, 'sin la marca de visita, un origen en Borrador sigue siendo inválido');
  const badVisit = structuredClone(s); badVisit.id = uid(); badVisit.folio = 'LV-0002'; badVisit.fieldVisit.answers['ilu.x'] = {value: 'a', origin: 'mentira'};
  assert.equal((await push(env, cookie, 'reports', badVisit)).status, 400);
  const bad = structuredClone(p); bad.id = uid(); bad.folio = 'PR-0003'; bad.derivedFrom = null; bad.proposalItems[0].pending = 'sí';
  assert.equal((await push(env, cookie, 'reports', bad)).status, 400);
});

test('una propuesta con partidas por cotizar no pasa a revisión en el servidor', async () => {
  const {env, cookie} = await setup(), s = survey(), p = proposalFromSurvey(s, company, 'PR-0001');
  Object.assign(p, {companyId: company.id, companySnapshot: company, technician: 'Téc', customerEmail: 'a@b.cl'});
  const pushed = await push(env, cookie, 'reports', p); assert.equal(pushed.status, 200);
  const blocked = await call(env, `/api/reports/${p.id}/transition`, {status: 'En revisión', expectedVersion: 1, requestId: uid()}, cookie);
  assert.equal(blocked.status, 422); assert.match(blocked.value.error || JSON.stringify(blocked.value), /por cotizar/i);
  const priced = structuredClone(p); priced.proposalItems.forEach(i => { i.pending = ''; i.price = '1500'; });
  const again = await push(env, cookie, 'reports', priced, 1); assert.equal(again.status, 200, JSON.stringify(again.value));
  const ok = await call(env, `/api/reports/${p.id}/transition`, {status: 'En revisión', expectedVersion: 2, requestId: uid()}, cookie);
  assert.equal(ok.status, 200, JSON.stringify(ok.value));
});

test('un vínculo «desde visita» no puede apuntar a un documento de otro tipo ni de otra empresa', async () => {
  const {env, cookie} = await setup(), other = Object.assign(newReport('general', company, 'M-0001'), {companyId: company.id, companySnapshot: company});
  assert.equal((await push(env, cookie, 'reports', other)).status, 200);
  const p = proposalFromSurvey(survey(), company, 'PR-0009'); Object.assign(p, {companyId: company.id}); p.derivedFrom = {id: other.id, folio: other.folio, revision: 0, status: 'Borrador', via: 'visita'};
  assert.equal((await push(env, cookie, 'reports', p)).status, 400);
  const later = proposalFromSurvey(survey(), company, 'PR-0010'); later.companyId = company.id;
  assert.equal((await push(env, cookie, 'reports', later)).status, 200, 'si el levantamiento aún no llegó (sin conexión), la propuesta igual se guarda');
});
