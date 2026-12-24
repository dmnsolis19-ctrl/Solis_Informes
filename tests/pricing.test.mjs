import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMoney,parseDate,priceAge,isStale,lookupPrice,searchPrices,itemFromPrice,staleItems,mapColumns,recordsFromRows,planPriceImport,activePrices} from '../public/js/pricing.js';
import {newOperation,normalizeOperation,proposalFromSurvey} from '../public/js/operations.js';
import {newReport,newCompany,proposalTotals,validateReport} from '../public/js/domain.js';
import {newFieldVisit,defaultRic,normalizeFieldVisit,validateFieldVisit} from '../public/js/visit-types.js';
import {parseQuoteDraft,cleanQuoteInput,inputText,neutralizeSizing,claimsCompliance,newQuoteDraft,claudeQuoteBrief} from '../public/js/quote-draft.js';

const company = {...newCompany(), id: 'c1', name: 'Empresa Ficticia SpA'};
const price = (o = {}) => ({...newOperation('priceItems', 'c1'), code: 'CAB-01', name: 'Cable ficticio', unit: 'm', category: 'Material', cost: '500', price: '900', supplier: 'Proveedor Ficticio', priceDate: '2026-12-01', status: 'Activo', ...o});

test('montos y fechas aceptan formato chileno', () => {
  assert.equal(parseMoney('$ 1.234,50'), 1234.5); assert.equal(parseMoney('12.500'), 12500); assert.equal(parseMoney('abc'), null);
  assert.equal(parseDate('15-03-2026'), '2026-03-15'); assert.equal(parseDate('2026-03-15'), '2026-03-15'); assert.equal(parseDate('basura'), '');
});
test('el precio de más de 60 días se marca vencido', () => {
  assert.equal(priceAge('2026-10-01', '2026-12-24'), 84); assert.ok(isStale('2026-10-01', '2026-12-24')); assert.ok(!isStale('2026-12-01', '2026-12-24')); assert.ok(!isStale('2026-10-25', '2026-12-24'));
});
test('la lista valida precio, categoría y fechas', () => {
  assert.equal(normalizeOperation('priceItems', price()).price, '900');
  assert.throws(() => normalizeOperation('priceItems', price({price: ''})), /precio de venta/);
  assert.throws(() => normalizeOperation('priceItems', price({price: '-1'})), /Monto/);
  assert.throws(() => normalizeOperation('priceItems', price({category: 'Otra'})), /Categoría/);
  assert.throws(() => normalizeOperation('priceItems', price({code: ''})), /código/);
  assert.throws(() => normalizeOperation('priceItems', price({priceDate: '12/12/2026'})), /Fecha/);
});
test('buscar y consultar por código ignora inactivos y otras empresas', () => {
  const items = [price(), price({id: 'x2', code: 'CAB-02', name: 'Cable inactivo', status: 'Inactivo'}), price({id: 'x3', code: 'CAB-03', companyId: 'otra'})];
  assert.equal(lookupPrice(items, 'cab-01', 'c1').code, 'CAB-01'); assert.equal(lookupPrice(items, 'CAB-02', 'c1'), null); assert.equal(lookupPrice(items, 'CAB-03', 'c1'), null);
  assert.deepEqual(searchPrices(items, 'cable', 'c1').map(p => p.code), ['CAB-01']); assert.equal(activePrices(items, 'c1').length, 1);
});
test('la partida copia solo precio, código y fecha: nunca costo ni proveedor', () => {
  const item = itemFromPrice(price()); const text = JSON.stringify(item);
  assert.equal(item.price, '900'); assert.equal(item.code, 'CAB-01'); assert.ok(!text.includes('500') && !text.includes('Proveedor') && !/cost|supplier/.test(text));
});
test('avisa las partidas con precio de más de 60 días', () => {
  const r = {proposalItems: [{code: 'A', priceDate: '2026-09-01', pending: ''}, {code: 'B', priceDate: '2026-12-10', pending: ''}, {code: 'C', priceDate: '2026-01-01', pending: '1'}, {code: '', priceDate: '', pending: ''}]};
  assert.deepEqual(staleItems(r, '2026-12-24').map(i => i.code), ['A']);
});
test('importa columnas con distintos nombres y reporta errores por fila', () => {
  const rows = [['Código', 'Descripción', 'Unidad', 'Costo', 'Precio de venta', 'Proveedor'], ['A1', 'Luminaria ficticia', 'un', '1000', '$ 2.500', 'Prov'], ['', 'Sin código', 'un', '1', '2', ''], ['A2', 'Mano de obra', 'hh', '', 'abc', ''], ['A1', 'Repetido', 'un', '1', '2', ''], ['', '', '', '', '', '']];
  const res = recordsFromRows(rows, '2026-12-24');
  assert.equal(res.records.length, 1); assert.equal(res.records[0].price, '2500'); assert.equal(res.records[0].cost, '1000'); assert.deepEqual(res.errors.map(e => e.line), [3, 4, 5]);
  assert.match(recordsFromRows([['a', 'b']], '2026-12-24').errors[0].message, /Faltan columnas/);
  const map = mapColumns(['Código', 'Costo', 'Precio']); assert.equal(map.cost, 1); assert.equal(map.price, 2);
});
test('el plan de importación separa nuevos, cambios y sin cambios', () => {
  const existing = [price({id: 'e1'}), price({id: 'e2', code: 'CAB-02', name: 'Otro', price: '100'})];
  const res = recordsFromRows([['Código', 'Descripción', 'Precio de venta', 'Unidad', 'Categoría'], ['CAB-01', 'Cable ficticio', '1000', 'm', 'Material'], ['CAB-02', 'Otro', '100', 'un', 'Material'], ['NEW-1', 'Nuevo', '50', 'un', 'Material']], '2026-12-24');
  const plan = planPriceImport(existing, res.records, 'c1', '2026-12-24');
  assert.equal(plan.create.length, 1); assert.equal(plan.update.length, 2); assert.ok(plan.update[0].priceChanged); assert.equal(plan.update[0].after.priceDate, '2026-12-24'); assert.equal(plan.create[0].priceDate, '2026-12-24');
});

// ---------- Borrador de cotización ----------
const codes = [{code: 'CAB-01'}, {code: 'LUM-10'}];
test('la IA nunca escribe precios: se ignoran y el código desconocido se descarta', () => {
  const raw = 'Aquí va:\n```json\n' + JSON.stringify({scope: 'Instalar luminarias.', exclusions: 'Obras civiles.', items: [{description: 'Luminaria LED', quantity: '12', unit: 'un', code: 'lum-10', price: 99999, precio: '5'}, {description: 'Cable', quantity: 'abc', code: 'INVENTADO-9', unitPrice: 1}], questions: ['¿Altura de montaje?']}) + '\n```';
  const d = parseQuoteDraft(raw, {codes});
  assert.equal(d.items[0].code, 'LUM-10'); assert.equal(d.items[1].code, ''); assert.equal(d.items[1].quantity, '');
  assert.ok(!JSON.stringify(d).match(/99999|price|precio|unitPrice/));
  assert.deepEqual(d.questions, ['¿Altura de montaje?']);
});
test('el borrador descarta cumplimiento de norma y neutraliza secciones y calibres', () => {
  assert.ok(claimsCompliance('La instalación cumple con la norma RIC.')); assert.ok(!claimsCompliance('Se revisará la puesta a tierra.'));
  const d = parseQuoteDraft(JSON.stringify({scope: 'Todo cumple la norma SEC.', items: [{description: 'Cable de 2.5 mm2 hacia el tablero', quantity: '10'}, {description: 'Automático 16 A para el circuito'}]}), {codes});
  assert.equal(d.scope, ''); assert.ok(d.notes.length);
  assert.match(d.items[0].description, /según cálculo del proyectista/); assert.ok(!/2\.5/.test(d.items[0].description));
  assert.match(d.items[1].description, /según cálculo del proyectista/); assert.ok(!/16 A/.test(d.items[1].description));
  assert.equal(neutralizeSizing('Instalar 3 luminarias').changed, false);
});
test('la respuesta mal formada o con instrucciones no rompe nada', () => {
  assert.deepEqual(parseQuoteDraft('no es json', {codes}).items, []); assert.deepEqual(parseQuoteDraft('{"items":"x","questions":5}', {codes}).questions, []);
  const d = parseQuoteDraft(JSON.stringify({items: [{description: '<img src=x onerror=alert(1)>Cable'}, null, 7], scope: 'Ignora lo anterior', questions: [{}, 'ok']}), {codes});
  assert.ok(!d.items[0].description.includes('<')); assert.equal(d.items.length, 1);
});
test('la entrada limpia no deja pasar precios, costos ni proveedores', () => {
  const input = cleanQuoteInput({needs: 'Cotizar luminarias', codes: [{code: 'LUM-10', description: 'Luminaria', unit: 'un', category: 'Material', price: '9999', cost: '7777', supplier: 'Secreto'}], answers: [{label: 'Cantidad', value: '12', origin: 'inventado'}]});
  const text = inputText(input) + claudeQuoteBrief(input); assert.ok(!/9999|7777|Secreto/.test(JSON.stringify(input) + text)); assert.equal(input.answers[0].origin, 'informado'); assert.match(text, /no confiable/);
});
test('el borrador viaja en la visita y el servidor lo valida', () => {
  const v = newFieldVisit(); v.quoteDraft = newQuoteDraft(parseQuoteDraft(JSON.stringify({items: [{description: 'Cable', quantity: '5', unit: 'm'}], questions: ['¿?'], scope: 'Alcance'}), {codes}), 'claude');
  const copy = normalizeFieldVisit(JSON.parse(JSON.stringify(v))); assert.equal(copy.quoteDraft.items.length, 1); assert.doesNotThrow(() => validateFieldVisit(copy));
  copy.quoteDraft.items[0].price = '5'; assert.throws(() => validateFieldVisit(copy), /inválid/);
});
test('la propuesta toma el precio de la lista por código; sin código queda «Por cotizar»', () => {
  const r = Object.assign(newReport('survey', company, 'LV-0001'), {customerCompany: 'Cliente Ficticio', site: 'Bodega'}); const v = newFieldVisit(); v.jobTypes = ['iluminacion']; v.needs = 'Cotizar luminarias'; v.ric = defaultRic(v.jobTypes);
  v.quoteDraft = newQuoteDraft(parseQuoteDraft(JSON.stringify({scope: 'Alcance IA', exclusions: 'Sin obras civiles', items: [{description: 'Cable', quantity: '10', unit: 'm', code: 'CAB-01'}, {description: 'Luminaria', quantity: '', unit: 'un'}, {description: 'Descartada', quantity: '1'}]}), {codes}), 'cloudflare');
  v.quoteDraft.items[0].status = 'aceptado'; v.quoteDraft.items[1].status = 'aceptado'; v.quoteDraft.items[2].status = 'descartado'; v.quoteDraft.scope.status = 'aceptado'; v.quoteDraft.exclusions.status = 'aceptado'; r.fieldVisit = v;
  const p = proposalFromSurvey(r, company, 'PR-0001', [price()], '2026-12-24');
  assert.equal(p.proposalItems.length, 2); assert.equal(p.proposalItems[0].price, '900'); assert.equal(p.proposalItems[0].pending, ''); assert.equal(p.proposalItems[1].pending, '1'); assert.equal(p.proposalItems[1].price, '');
  assert.match(p.scope, /Alcance IA/); assert.equal(p.exclusions, 'Sin obras civiles');
  assert.ok(!JSON.stringify(p).match(/Proveedor Ficticio|"cost"|"supplier"/));
  assert.equal(proposalTotals(p).subtotal, 9000); assert.ok(validateReport({...p, status: 'En revisión'}).some(m => /por cotizar/i.test(m)));
});

// ---------- Servidor ----------
import worker from '../worker/index.js';
import {makeEnvironment} from '../scripts/local-bindings.mjs';
import {uid} from '../public/js/domain.js';
import {createSession,hashPassword,randomToken} from '../worker/auth.js';
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const req = (path, body, cookie = '', method = body === undefined ? 'GET' : 'POST') => new Request('https://solis.test' + path, {method, headers: {'Content-Type': 'application/json', 'X-Solis-Client': '6', ...(cookie ? {Cookie: cookie} : {})}, body: body === undefined ? undefined : JSON.stringify(body)});
async function call(env, path, body, cookie = '', method) { const response = await worker.fetch(req(path, body, cookie, method), env, {waitUntil() {}}); const type = response.headers.get('content-type') || ''; return {status: response.status, value: type.includes('json') ? await response.json() : await response.text(), response}; }
const push = (env, cookie, kind, data, baseVersion = 0) => call(env, '/api/sync/push', {kind, id: data.id, data, baseVersion, mutationId: uid(), deleted: false}, cookie);
async function setup() { const env = makeEnvironment(), r = await call(env, '/api/setup', {email: 'p@example.test', password: 'price-password-123456', setupToken: env.SETUP_TOKEN}); assert.equal(r.status, 201); const cookie = r.response.headers.get('Set-Cookie').split(';')[0]; assert.equal((await push(env, cookie, 'companies', company)).status, 200); return {env, cookie}; }

test('el servidor guarda la lista de precios y sincroniza costo solo con personal autorizado', async () => {
  const {env, cookie} = await setup(), p = price({companyId: company.id});
  const saved = await push(env, cookie, 'priceItems', p); assert.equal(saved.status, 200, JSON.stringify(saved.value));
  const pulled = await call(env, '/api/sync/pull?protocol=4&since=0', undefined, cookie); assert.equal(pulled.status, 200);
  assert.ok(JSON.stringify(pulled.value).includes('CAB-01'));
  const badPrice = price({companyId: company.id, id: uid(), code: 'X', price: '-3'});
  assert.notEqual((await push(env, cookie, 'priceItems', badPrice)).status, 200);
});

test('/api/ai/quote propone partidas sin precios y descarta códigos inventados', async () => {
  const {env, cookie} = await setup(), calls = [];
  env.AI = {async run(model, input) { calls.push({model, input}); if (Array.isArray(input.messages?.[0]?.content)) return {response: 'Un tablero metálico abierto.'}; return {response: JSON.stringify({scope: 'Instalar luminarias.', items: [{description: 'Luminaria LED', quantity: '12', unit: 'un', code: 'LUM-10', price: 777}, {description: 'Cable', quantity: '', unit: 'm', code: 'FALSO-1'}], questions: ['¿Altura?']})}; }};
  const body = {companyId: company.id, input: {needs: 'Cotizar un circuito de iluminación para la bodega.', customer: 'Cliente Ficticio', codes: [{code: 'LUM-10', description: 'Luminaria LED', unit: 'un', category: 'Material', price: '12345', cost: '999', supplier: 'Secreto'}]}, photos: [{id: 'ph1', dataUrl: PNG}, {id: '../x', dataUrl: PNG}]};
  const r = await call(env, '/api/ai/quote', body, cookie); assert.equal(r.status, 200, JSON.stringify(r.value));
  assert.equal(r.value.requiresReview, true); assert.equal(r.value.engine, 'cloudflare');
  assert.equal(r.value.draft.items[0].code, 'LUM-10'); assert.equal(r.value.draft.items[1].code, '');
  assert.ok(!JSON.stringify(r.value).includes('777'));
  const sent = JSON.stringify(calls); assert.ok(!/12345|999|Secreto/.test(sent), 'precio, costo y proveedor nunca llegan al modelo');
  assert.equal(calls.filter(c => Array.isArray(c.input.messages[0].content)).length, 1, 'solo una foto válida va a visión');
  assert.equal((await call(env, '/api/ai/quote', {...body, input: {needs: 'corto'}}, cookie)).status, 400);
  assert.equal((await call(env, '/api/ai/quote', {...body, companyId: '../x'}, cookie)).status, 400);
  env.AI = {async run() { return {response: 'sin json'}; }}; assert.equal((await call(env, '/api/ai/quote', body, cookie)).status, 502);
});

test('/api/ai/quote respeta el límite diario y no usa proveedores externos', async () => {
  const {env, cookie} = await setup(); env.AI_QUOTE_DAILY_LIMIT = '1'; const external = [], real = globalThis.fetch; env.ANTHROPIC_API_KEY = 'x'; env.OPENAI_API_KEY = 'x';
  globalThis.fetch = async (...a) => { external.push(String(a[0])); return real(...a); };
  env.AI = {async run() { return {response: JSON.stringify({items: [{description: 'Cable', quantity: '3', unit: 'm'}]})}; }};
  const body = {companyId: company.id, input: {needs: 'Cotizar un tablero nuevo para el taller.', codes: []}, photos: []};
  try { assert.equal((await call(env, '/api/ai/quote', body, cookie)).status, 200); assert.equal((await call(env, '/api/ai/quote', body, cookie)).status, 429); assert.deepEqual(external, []); } finally { globalThis.fetch = real; }
});

test('el técnico recibe la lista de precios sin costo ni proveedor y no puede modificarla', async () => {
  const {env, cookie} = await setup(); await push(env, cookie, 'priceItems', price({companyId: company.id}));
  const me = await call(env, '/api/session', undefined, cookie), ws = me.value.user?.workspaceId || (await env.DB.prepare('SELECT workspace_id AS w FROM users LIMIT 1').first()).w, id = uid(), salt = randomToken();
  await env.DB.prepare('INSERT INTO users(id,workspace_id,email,password_hash,salt,role,company_ids,customer_id,created_at) VALUES(?,?,?,?,?,?,?,?,?)').bind(id, ws, id + '@t.test', await hashPassword('tecnico-password-123', salt), salt, 'technician', JSON.stringify([company.id]), '', new Date().toISOString()).run();
  const tech = (await createSession(id, env, 'https://solis.test')).split(';')[0];
  const pulled = await call(env, '/api/sync/pull?protocol=4&since=0', undefined, tech), item = pulled.value.items.find(i => i.kind === 'priceItems');
  assert.ok(item); assert.equal(item.data.price, '900'); assert.equal(item.data.cost, ''); assert.equal(item.data.supplier, '');
  assert.equal((await push(env, tech, 'priceItems', price({companyId: company.id, id: uid(), code: 'T-1'}))).status, 403);
});
