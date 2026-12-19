import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';
import {makeEnvironment} from '../scripts/local-bindings.mjs';
import {newCompany,newReport,uid} from '../public/js/domain.js';
import {newCatalog} from '../public/js/catalogs.js';
import {newOperation} from '../public/js/operations.js';
import {equipmentCard,equipmentPageHtml,waNumber} from '../worker/equipment-page.js';
const req=(path,body,cookie='',method=body===undefined?'GET':'POST',extra={})=>new Request('https://solis.test'+path,{method,headers:{'Content-Type':'application/json','X-Solis-Client':'6',...(cookie?{Cookie:cookie}:{}),...extra},body:body===undefined?undefined:JSON.stringify(body)});
async function call(env,path,body,cookie='',method,extra){const response=await worker.fetch(req(path,body,cookie,method,extra),env,{waitUntil(){}});const type=response.headers.get('content-type')||'';return {response,status:response.status,value:type.includes('json')?await response.json():await response.text()};}
const push=(env,cookie,kind,data,baseVersion=0)=>call(env,'/api/sync/push',{kind,id:data.id,data,baseVersion,mutationId:uid(),deleted:false},cookie);
async function setup(){const env=makeEnvironment(),r=await call(env,'/api/setup',{email:'qr@example.test',password:'qr-password-123456',setupToken:env.SETUP_TOKEN});assert.equal(r.status,201);const cookie=r.response.headers.get('Set-Cookie').split(';')[0];
 const company={...newCompany(),name:'Solis Ingeniería SpA',tradeName:'Solis Ingeniería',phone:'+56 9 7603 8420',email:'contacto@solisingenieria.cl',website:'solisingenieria.cl',address:'San Pedro de Atacama',color:'#0a3a5c',accent:'#0062dd'};
 const customer={...newCatalog('customers',company.id),name:'Cliente Secreto Ltda'},site={...newCatalog('sites',company.id),name:'Planta Confidencial',customerId:customer.id};
 const equipment={...newCatalog('equipment',company.id),name:'Generador principal',tag:'GEN-01',type:'Grupo electrógeno',brand:'Cummins',model:'C100',serial:'SN-777',location:'Sala de máquinas',notes:'Nota interna reservada',customerId:customer.id,siteId:site.id};
 for(const [k,d] of [['companies',company],['customers',customer],['sites',site],['equipment',equipment]])assert.equal((await push(env,cookie,k,d)).status,200);
 return {env,cookie,company,equipment};}
async function emitReport(env,cookie,company,equipment,folio,serviceDate,extra={}){const r=Object.assign(newReport('general',company,folio),{schemaVersion:3,customerCompany:'Cliente Secreto Ltda',technician:'Pedro Técnico Privado',site:'Planta Confidencial',objective:'Mantención',scope:'Inspección',workPerformed:'Se hizo mantención con detalle interno.',conclusions:'Hallazgo confidencial',result:'No evaluado',equipmentRef:equipment.id,serviceDate,maintenanceType:'Mantención preventiva',observations:'Precio $999.999'},extra);assert.equal((await push(env,cookie,'reports',r)).status,200);r.status='Emitido';const em=await push(env,cookie,'reports',r,1);assert.equal(em.status,200,'emitir '+JSON.stringify(em.value));return r;}
const tokenOf=url=>new URL(url).pathname;
import {normalizeCharts, chartFigure} from '../public/js/charts.js';
import {validateReport, normalizeReport} from '../public/js/domain.js';
import {normalizeOperation} from '../public/js/operations.js';
import {normalizeCatalog} from '../public/js/catalogs.js';
const T0 = Date.UTC(2026, 0, 1);
test('el portal del cliente se activa, muestra solo lo permitido y se puede desactivar o regenerar', async () => {
  const {env, cookie, company, equipment} = await setup();
  const cust = (await call(env, '/api/sync/pull?protocol=4&since=0', undefined, cookie)).value;
  const customerId = equipment.customerId;
  await emitReport(env, cookie, company, equipment, 'M-0001', '2026-11-20', {customerRef: customerId, result: 'No evaluado', findings: []});
  const order = {...newOperation('workOrders', company.id), name: 'Visita de noviembre', type: 'Orden de trabajo', customerId, equipmentId: equipment.id, dueDate: '2027-01-15', status: 'Planificada', notes: 'NOTA INTERNA'};
  assert.equal((await push(env, cookie, 'workOrders', order)).status, 200);
  const contract = {...newOperation('contracts', company.id), name: 'Contrato anual', customerId, status: 'Vigente', startDate: '2026-02-01', endDate: '2027-06-30', visitsPerYear: '4', responseHours: '24'};
  assert.equal((await push(env, cookie, 'contracts', contract)).status, 200);
  assert.equal((await call(env, '/api/customer-portal?customerId=' + customerId, undefined, cookie)).value.enabled, false);
  const on = await call(env, '/api/customer-portal', {customerId, action: 'enable'}, cookie);
  assert.equal(on.status, 200); assert.match(on.value.url, /^https:\/\/solis\.test\/c\/[A-Za-z0-9_-]{43}$/);
  const page = await call(env, tokenOf(on.value.url));
  assert.equal(page.status, 200); assert.match(page.response.headers.get('content-type'), /text\/html/); assert.match(page.response.headers.get('x-robots-tag'), /noindex/);
  assert.match(page.value, /Cliente Secreto Ltda/); assert.match(page.value, /GEN-01/); assert.match(page.value, /M-0001/); assert.match(page.value, /Visita de noviembre/); assert.match(page.value, /Contrato anual/);
  for (const secret of ['NOTA INTERNA', 'Pedro Técnico Privado', 'Hallazgo confidencial', 'Precio $999.999', 'Nota interna reservada', 'SN-777']) assert.equal(page.value.includes(secret), false, secret);
  assert.equal((await call(env, '/api/customer-portal', {customerId, action: 'enable'})).status, 401);
  const rot = await call(env, '/api/customer-portal', {customerId, action: 'rotate'}, cookie);
  assert.notEqual(rot.value.url, on.value.url); assert.equal((await call(env, tokenOf(on.value.url))).status, 410); assert.equal((await call(env, tokenOf(rot.value.url))).status, 200);
  const off = await call(env, '/api/customer-portal', {customerId, action: 'disable'}, cookie); assert.equal(off.value.enabled, false);
  assert.equal((await call(env, tokenOf(rot.value.url))).status, 410);
  assert.equal((await call(env, '/c/corto')).status, 404);
  assert.equal((await call(env, '/api/customer-portal', {customerId: uid(), action: 'enable'}, cookie)).status, 404);
  void cust;
});
test('el equipo se resuelve desde el QR público para el personal autenticado', async () => {
  const {env, cookie, equipment} = await setup();
  const on = await call(env, '/api/equipment-qr', {equipmentId: equipment.id, action: 'enable'}, cookie), token = on.value.url.split('/').pop();
  const found = await call(env, '/api/equipment-qr?token=' + token, undefined, cookie);
  assert.equal(found.status, 200); assert.equal(found.value.equipmentId, equipment.id);
  assert.equal((await call(env, '/api/equipment-qr?token=' + 'a'.repeat(43), undefined, cookie)).status, 404);
  assert.equal((await call(env, '/api/equipment-qr?token=corto', undefined, cookie)).status, 400);
  assert.equal((await call(env, '/api/equipment-qr?token=' + token)).status, 401);
});
test('repuestos, contratos e instrumentos se sincronizan y se validan', async () => {
  const {env, cookie, company} = await setup();
  const part = {...newOperation('parts', company.id), name: 'Filtro de aceite', code: 'FA-1', stock: '4', minStock: '2', history: '[]'};
  assert.equal((await push(env, cookie, 'parts', part)).status, 200);
  assert.equal((await push(env, cookie, 'parts', {...part, id: uid(), stock: '-3'})).status, 400);
  assert.equal((await push(env, cookie, 'parts', {...part, id: uid(), history: 'no es json'})).status, 400);
  const inst = {...newOperation('instruments', company.id), name: 'Multímetro', calibrationDue: '2027-03-01'};
  assert.equal((await push(env, cookie, 'instruments', inst)).status, 200);
  assert.equal((await push(env, cookie, 'instruments', {...inst, id: uid(), calibrationDue: '01-03-2027'})).status, 400);
  assert.equal((await push(env, cookie, 'contracts', {...newOperation('contracts', company.id), name: 'C', startDate: '2026-05-01', endDate: '2026-01-01'})).status, 400);
  const pulled = (await call(env, '/api/sync/pull?protocol=4&since=0', undefined, cookie)).value;
  assert.ok(JSON.stringify(pulled).includes('Filtro de aceite'));
});
test('validaciones de modelo: equipo, visita y repuesto', () => {
  const eq = {id: 'e1', companyId: 'c1', name: 'Bomba', tag: 'B-1', customerId: 'k', siteId: 's'};
  assert.equal(normalizeCatalog('equipment', {...eq, parentId: 'e0', criticality: 'A', hourmeter: '1.234,5'.replace('.', '') }).criticality, 'A');
  assert.throws(() => normalizeCatalog('equipment', {...eq, parentId: 'e1'}), /sí mismo/);
  assert.throws(() => normalizeCatalog('equipment', {...eq, criticality: 'Z'}), /Criticidad/);
  assert.throws(() => normalizeCatalog('equipment', {...eq, hourmeter: 'abc'}), /Horómetro/);
  assert.throws(() => normalizeCatalog('equipment', {...eq, hourmeterDate: '5/12'}), /Fecha/);
  const v = {...newOperation('workOrders', 'c1'), name: 'Visita', arrivalAt: new Date().toISOString(), arrivalGeo: '-22.912345,-68.201234,12'};
  assert.equal(normalizeOperation('workOrders', v).arrivalGeo, '-22.912345,-68.201234,12');
  assert.throws(() => normalizeOperation('workOrders', {...v, arrivalGeo: 'aquí'}), /Ubicación/); assert.throws(() => normalizeOperation('workOrders', {...v, departureAt: 'ayer'}), /Hora/);
});
test('el permiso de trabajo es obligatorio solo cuando el trabajo es de riesgo', () => {
  const r = normalizeReport({...newReport('general', {id: 'c1', name: 'Solis'}, 'M-1'), objective: 'o', scope: 's', conclusions: 'c', workPerformed: 'w', customerCompany: 'C', technician: 'T', site: 'S'}, {id: 'c1', name: 'Solis'});
  assert.equal(validateReport(r).some(x => x.startsWith('Seguridad')), false);
  r.safety.required = 'Sí'; r.safety.loto = ''; const errors = validateReport(r).filter(x => x.startsWith('Seguridad'));
  assert.equal(errors.length, 4);
  Object.assign(r.safety, {permitNumber: 'PT-12', hazards: 'Altura', controls: 'Arnés', loto: 'Sí'}); assert.equal(validateReport(r).some(x => x.startsWith('Seguridad')), false);
  const old = normalizeReport({...newReport('general', {id: 'c1', name: 'Solis'}, 'M-2'), safety: undefined, instruments: undefined}, {id: 'c1', name: 'Solis'}); assert.equal(old.safety.required, 'No'); assert.deepEqual(old.instruments, []);
});
test('un informe emitido con trabajo de riesgo incompleto se rechaza y completo se acepta; los instrumentos viajan con el informe', async () => {
  const {env, cookie, company, equipment} = await setup();
  const base = Object.assign(newReport('general', company, 'M-0099'), {schemaVersion: 3, customerCompany: 'C', technician: 'T', site: 'S', objective: 'o', scope: 's', workPerformed: 'w', conclusions: 'c', result: 'No evaluado', equipmentRef: equipment.id, serviceDate: '2026-12-01'});
  base.safety = {...base.safety, required: 'Sí'}; base.instruments = [{id: uid(), instrumentId: 'i1', name: 'Multímetro', code: 'MM-1', serial: 'S1', calibrationDue: '2027-03-01'}];
  assert.equal((await push(env, cookie, 'reports', base)).status, 200);
  const emit = {...base, status: 'Emitido'}; const bad = await push(env, cookie, 'reports', emit, 1);
  assert.equal(bad.status, 422); assert.match(JSON.stringify(bad.value), /Seguridad/);
  const ok = {...emit, safety: {...base.safety, permitNumber: 'PT-1', hazards: 'Altura', controls: 'Arnés', loto: 'Sí'}}; assert.equal((await push(env, cookie, 'reports', ok, 1)).status, 200);
  const pulled = JSON.stringify((await call(env, '/api/sync/pull?protocol=4&since=0', undefined, cookie)).value); assert.ok(pulled.includes('Multímetro'));
});
test('gráficos combinados: se validan, se dibujan y rechazan datos inválidos', () => {
  const pts = n => Array.from({length: n}, (_, i) => ({t: T0 + i * 3600000, v: i * 2}));
  const chart = {id: 'g1', title: 'Presión y temperatura', unit: '%', kind: 'multi', normalize: true, series: [{label: 'Presión (bar)', points: pts(5)}, {label: 'Temperatura (°C)', points: pts(5)}]};
  const [c] = normalizeCharts([chart]); assert.equal(c.kind, 'multi'); assert.equal(c.series.length, 2); assert.equal(c.normalize, true);
  const html = chartFigure(c, 0); assert.match(html, /<svg/); assert.match(html, /Presión \(bar\)/); assert.match(html, /% de su rango/); assert.equal(html.includes('data-chart'), false);
  assert.throws(() => normalizeCharts([{...chart, series: [chart.series[0]]}]), /entre 2 y 6/);
  assert.throws(() => normalizeCharts([{...chart, series: [{label: '', points: pts(3)}, chart.series[1]]}]), /Serie/);
  assert.throws(() => normalizeCharts([{...chart, series: [{label: 'a', points: [{t: 1, v: 1}, {t: 2, v: 2}]}, chart.series[1]]}]), /Punto/);
});
