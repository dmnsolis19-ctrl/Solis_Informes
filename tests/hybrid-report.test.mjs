import test from 'node:test';
import assert from 'node:assert/strict';
import {makeEnvironment} from '../scripts/local-bindings.mjs';
import worker from '../worker/index.js';
import {newCompany,newReport,validateReport,reviseReport,templates,templateOrder,uid} from '../public/js/domain.js';
import {templateGroup} from '../public/js/specialties.js';
import {isSignable,canCaptureSignature,canReturnToDraft,applySignature,signatureProblem} from '../public/js/signing.js';
import {normalizeBackup} from '../public/js/recovery.js';
import {validateReportData} from '../worker/validation.js';
import {renderDocument} from '../public/js/render.js';
import {newCatalog} from '../public/js/catalogs.js';
import {makeHybridFixture,png,sign} from './helpers/hybrid-fixture.mjs';

const company=()=>({...newCompany(),id:'c-hib',name:'SOLIS Ingeniería'});
function complete(){const r=makeHybridFixture(company());return r;}

test('la plantilla híbrida existe, tiene prefijo PH único y precarga equipos, mediciones y checklist',()=>{
 const t=templates.hybrid;assert.ok(t&&t.signable);assert.equal(t.prefix,'PH');
 assert.equal(Object.values(templates).filter(x=>x.prefix==='PH').length,1);assert.equal(Object.values(templates).filter(x=>x.code===t.code).length,1);
 assert.ok(templateOrder.includes('hybrid'));assert.equal(templateGroup('hybrid'),'electrical');
 const r=newReport('hybrid',company(),'PH-2026-0001');
 assert.equal(r.template,'hybrid');assert.equal(r.status,'Borrador');assert.equal(r.equipment.brand,'Victron Energy');assert.match(r.equipment.model,/MultiPlus-II 48\/10000\/140/);assert.equal(r.equipment.controller,'PS0600');
 assert.ok(r.assets.some(a=>/Pylontech UP5000/.test(a.model)&&/6 ×/.test(a.model)));assert.ok(r.assets.some(a=>/Cerbo GX/.test(a.model)));
 assert.equal(r.customSections.length,6);assert.deepEqual(r.customSections.map(s=>s.title),['Equipos del sistema','Problema inicial y solución','Modo 1 · Solo generador','Modo 2 · Paneles y generador','Lógica de arranque y parada por SOC','Tiempo estimado de carga']);
 assert.ok(r.customSections.every(s=>s.required===false&&s.content===''&&/^[A-Za-z0-9_-]{1,100}$/.test(s.id)));
 assert.equal(r.checklist.length,10);assert.ok(r.checklist.every(i=>i.condition===''));
 assert.ok(r.measurements.every(m=>m.value===''&&m.reference===''));
 const find=l=>r.measurements.find(m=>m.label===l);
 assert.equal(find('Modo 1 · Potencia del generador').unit,'W');assert.equal(find('Modo 2 · Carga de baterías').unit,'kW');assert.equal(find('Generador · Velocidad').unit,'rpm');assert.equal(find('Generador · Horas de motor').unit,'h');
 assert.ok(r.measurements.length>=20);
 // datos independientes entre informes
 const b=newReport('hybrid',company(),'PH-2');r.assets[0].name='X';r.customSections[0].content='Y';assert.notEqual(b.assets[0].name,'X');assert.equal(b.customSections[0].content,'');assert.notEqual(r.customSections[0].id,b.customSections[0].id);
 // las demás plantillas no cambian
 assert.deepEqual(newReport('general',company()).customSections,[]);assert.equal(newReport('general',company()).assets.length,0);
});

test('la validación exige las firmas solo al aprobar o emitir y lo demás en toda la emisión',()=>{
 const r=complete();assert.deepEqual(validateReport(r),[]);
 for(const status of ['Borrador','En revisión']){r.status=status;assert.deepEqual(validateReport(r),[]);}
 r.status='Aprobado';let errors=validateReport(r);assert.ok(errors.includes('Firma del técnico responsable'));assert.ok(errors.includes('Firma del cliente'));
 r.status='Emitido';errors=validateReport(r);assert.ok(errors.includes('Firma del técnico responsable')&&errors.includes('Firma del cliente'));
 r.technicianSignature=png;r.technicianSignedAt=new Date().toISOString();errors=validateReport(r);assert.ok(!errors.includes('Firma del técnico responsable'));assert.ok(errors.includes('Firma del cliente'));
 r.clientSignature=png;r.clientSignedAt='';errors=validateReport(r);assert.ok(errors.includes('Fecha de firma del cliente'));
 r.clientSignedAt=new Date().toISOString();assert.deepEqual(validateReport(r),[]);
 r.customerName='';assert.ok(validateReport(r).includes('Nombre del cliente firmante'));r.customerName='Cliente';
 // el resto de requisitos de emisión siguen vigentes
 for(const [key,label] of [['customerCompany','Empresa cliente'],['site','Ubicación'],['objective','Objetivo'],['scope','Alcance'],['workPerformed','Actividades / pruebas realizadas'],['conclusions','Conclusiones']]){const x=structuredClone(r);x[key]='';assert.ok(validateReport(x).includes(label),label);}
 const p=structuredClone(r);p.photos=[{id:'p1',dataUrl:png,caption:'',tag:'',takenAt:'',geo:''}];assert.ok(validateReport(p).includes('Descripción de cada fotografía'));
 const k=structuredClone(r);k.checklist[0].condition='No conforme';assert.ok(validateReport(k).includes('Observaciones de ítems con hallazgos'));
 // otras plantillas no exigen firmas
 const g=Object.assign(newReport('general',company(),'IT-1'),{customerCompany:'A',site:'B',technician:'T',objective:'o',scope:'s',workPerformed:'w',conclusions:'c',status:'Emitido'});assert.ok(!validateReport(g).some(x=>/Firma/.test(x)));
});

test('reglas de firma: solo con el informe Aprobado, el cliente cierra los cambios',()=>{
 const r=complete();assert.ok(isSignable(r));
 for(const status of ['Borrador','En revisión','Emitido'])assert.equal(canCaptureSignature({...r,status},'client'),false);
 r.status='Aprobado';assert.equal(canCaptureSignature(r,'technician'),true);assert.equal(canCaptureSignature(r,'client'),true);assert.equal(canCaptureSignature(r,'otro'),false);
 assert.match(signatureProblem(complete(),'client',{signature:png,name:'A'}),/Aprobado/);
 assert.match(signatureProblem(r,'client',{signature:png,name:''}),/nombre/);
 assert.match(signatureProblem(r,'client',{signature:'data:image/jpeg;base64,AAAA',name:'A'}),/trazo/);
 assert.match(signatureProblem(r,'client',{signature:'<script>',name:'A'}),/trazo/);
 assert.match(signatureProblem(r,'client',{signature:'data:image/png;base64,'+'A'.repeat(1000001),name:'A'}),/grande/);
 const t=applySignature(r,'technician',{signature:png,name:' Juan Pérez ',role:'Ingeniero · 12.345.678-9',at:'2026-05-01T12:00:00.000Z'});
 assert.equal(t.technicianSignature,png);assert.equal(t.technician,'Juan Pérez');assert.equal(t.technicianRole,'Ingeniero · 12.345.678-9');assert.equal(t.technicianSignedAt,'2026-05-01T12:00:00.000Z');assert.equal(r.technicianSignature,'');assert.equal(canReturnToDraft(t),true);
 const c=applySignature(t,'client',{signature:png,name:'María Soto',role:'Administradora',at:'2026-05-01T13:00:00.000Z'});
 assert.equal(c.customerName,'María Soto');assert.equal(c.clientSignedAt,'2026-05-01T13:00:00.000Z');assert.equal(canReturnToDraft(c),false);assert.equal(canCaptureSignature(c,'technician'),false);
 assert.throws(()=>applySignature(c,'technician',{signature:png,name:'Otro'}),/cliente ya firmó/);
 assert.equal(c.history.at(-1).action.startsWith('Firma del cliente'),true);
});

test('una nueva revisión de un informe firmado limpia firmas y sello',()=>{
 const r=sign(complete());r.status='Emitido';r.integrity={code:'x',hash:'y'};
 const next=reviseReport(r);assert.equal(next.status,'Borrador');assert.equal(next.revision,1);assert.equal(next.technicianSignature,'');assert.equal(next.clientSignature,'');assert.equal(next.technicianSignedAt,'');assert.equal(next.clientSignedAt,'');assert.equal(next.integrity,null);assert.equal(next.template,'hybrid');
 assert.equal(r.clientSignature,png);
});

test('los respaldos v4 sin campos nuevos se importan y los firmados conservan sus firmas',()=>{
 const old=newReport('hybrid',company(),'PH-OLD');delete old.technicianRole;delete old.technicianSignedAt;old.schemaVersion=4;
 const parsed=normalizeBackup({application:'SOLIS Field',version:4,reports:[JSON.parse(JSON.stringify(old))]},company());
 assert.equal(parsed.entities.reports.length,1);assert.equal(parsed.entities.reports[0].technicianRole,'');assert.equal(parsed.entities.reports[0].technicianSignedAt,'');assert.equal(parsed.entities.reports[0].template,'hybrid');
 const signed=sign(complete());signed.status='Emitido';
 const again=normalizeBackup({application:'SOLIS Field',version:4,reports:[JSON.parse(JSON.stringify(signed))],reviewRequests:[{reportId:signed.id,action:'sign',status:'Aprobado',reason:''}]},company());
 assert.equal(again.entities.reports[0].clientSignature,png);assert.equal(again.entities.reports[0].customerName,'María Soto');assert.equal(again.reviewRequests.length,1);
 // informes anteriores a la plantilla y de otras plantillas siguen funcionando
 const gen=normalizeBackup({reports:[{folio:'IT-1',template:'generator'}]},company());assert.equal(gen.entities.reports[0].template,'generator');
 assert.throws(()=>normalizeBackup({reports:[{folio:'X',template:'hybrid',technicianRole:5}]},company()),/inválido/);
});

test('la validación del servidor acepta los campos de firma y rechaza imágenes o fechas inválidas',()=>{
 const r=sign(complete());r.status='Emitido';const out=validateReportData(structuredClone(r));assert.equal(out.technicianSignedAt,r.technicianSignedAt);assert.equal(out.technicianRole,r.technicianRole);
 const bad=structuredClone(r);bad.technicianSignature='javascript:alert(1)';assert.throws(()=>validateReportData(bad));
 const date=structuredClone(r);date.technicianSignedAt='no es fecha';assert.throws(()=>validateReportData(date));
 const unsigned=complete();unsigned.status='Emitido';assert.throws(()=>validateReportData(unsigned),e=>e.status===422&&/Firma/.test(e.message));
});

test('el documento A4 muestra ambas firmas, nombre, cargo, fecha y folio sin partir el bloque',()=>{
 const r=sign(complete()),html=renderDocument(r,'');
 assert.match(html,/TÉCNICO RESPONSABLE/);assert.match(html,/CLIENTE \/ REPRESENTANTE/);assert.match(html,/Juan Pérez/);assert.match(html,/María Soto/);assert.match(html,/Ingeniero de servicio/);assert.match(html,/Administradora/);assert.match(html,/doc-signatures-formal/);assert.match(html,/Firmado el/);assert.match(html,new RegExp('Folio '+r.folio));
 assert.equal((html.match(/alt="Firma"/g)||[]).length,2);
 const general=renderDocument(Object.assign(newReport('general',company(),'IT-9'),{technician:'A',customerName:'B'}),'');assert.doesNotMatch(general,/doc-signatures-formal/);assert.match(general,/RECEPCIÓN DEL CLIENTE/);
});

// ---- Flujo completo contra el Worker ----
async function call(env,path,body,cookie=''){const response=await worker.fetch(new Request('https://solis.test'+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json','X-Solis-Client':'6',Cookie:cookie},body:body===undefined?undefined:JSON.stringify(body)}),env,{waitUntil(){}});const json=response.headers.get('Content-Type')?.includes('json');return {status:response.status,response,value:json?await response.json():await response.text()};}
const push=(env,cookie,kind,data,version=0)=>call(env,'/api/sync/push',{kind,id:data.id,data,baseVersion:version,mutationId:uid(),deleted:false},cookie);
async function setup(){const env=makeEnvironment(),first=await call(env,'/api/setup',{email:'admin@hibrido.test',password:'hibrido-password-123',setupToken:env.SETUP_TOKEN});assert.equal(first.status,201);const cookie=first.response.headers.get('Set-Cookie').split(';')[0];const c={...newCompany(),name:'Empresa Híbrida'},customer={...newCatalog('customers',c.id),name:'Cliente de Prueba SpA'};assert.equal((await push(env,cookie,'companies',c)).status,200);assert.equal((await push(env,cookie,'customers',customer)).status,200);return {env,cookie,c,customer};}
const move=(env,cookie,id,status,version)=>call(env,`/api/reports/${id}/transition`,{status,expectedVersion:version,requestId:uid()},cookie);
const signCall=(env,cookie,id,version,body)=>call(env,`/api/reports/${id}/sign`,{expectedVersion:version,requestId:uid(),...body},cookie);
const stored=async(env,id)=>JSON.parse((await env.DB.prepare("SELECT data FROM entities WHERE kind='reports' AND id=?").bind(id).first()).data);

test('Worker: ciclo completo borrador → firmas → emisión sellada con firmas inmutables',async()=>{
 const {env,cookie,c,customer}=await setup(),r=makeHybridFixture(c);r.customerRef=customer.id;
 r.technicianSignature=png;r.clientSignature=png;r.clientSignedAt=new Date().toISOString(); // intento de falsificar firmas por sincronización
 assert.equal((await push(env,cookie,'reports',r)).status,200);
 let s=await stored(env,r.id);assert.equal(s.technicianSignature,'');assert.equal(s.clientSignature,'');assert.equal(s.clientSignedAt,'');
 assert.equal((await move(env,cookie,r.id,'En revisión',1)).status,200);
 // aún no se puede firmar
 let x=await signCall(env,cookie,r.id,2,{party:'technician',signature:png,name:'Juan Pérez',role:'Ingeniero'});assert.equal(x.status,422);assert.match(x.value.error||x.value.message||JSON.stringify(x.value),/Aprobado/);
 assert.equal((await move(env,cookie,r.id,'Aprobado',2)).status,200);
 // no se puede emitir sin firmas
 x=await move(env,cookie,r.id,'Emitido',3);assert.equal(x.status,422);assert.match(JSON.stringify(x.value),/Firma del técnico responsable/);
 // firmas inválidas
 assert.equal((await signCall(env,cookie,r.id,3,{party:'tercero',signature:png,name:'A'})).status,422);
 assert.equal((await signCall(env,cookie,r.id,3,{party:'client',signature:'data:image/jpeg;base64,AAAA',name:'A'})).status,422);
 assert.equal((await signCall(env,cookie,r.id,3,{party:'client',signature:png,name:'  '})).status,422);
 assert.equal((await signCall(env,cookie,r.id,2,{party:'client',signature:png,name:'A'})).status,409);
 // firma del técnico
 x=await signCall(env,cookie,r.id,3,{party:'technician',signature:png,name:'Juan Pérez',role:'Ingeniero de servicio · 11.111.111-1'});assert.equal(x.status,200,JSON.stringify(x.value));
 s=await stored(env,r.id);assert.equal(s.status,'Aprobado');assert.equal(s.technicianSignature,png);assert.equal(s.technicianRole,'Ingeniero de servicio · 11.111.111-1');assert.ok(Date.parse(s.technicianSignedAt)>Date.now()-60000);assert.equal(s.clientSignature,'');
 // el técnico puede devolver a borrador antes de la firma del cliente y su firma se invalida
 const back=await call(env,`/api/reports/${r.id}/transition`,{status:'Borrador',expectedVersion:4,requestId:uid(),reason:'Corregir texto'},cookie);assert.equal(back.status,200,JSON.stringify(back.value));
 s=await stored(env,r.id);assert.equal(s.status,'Borrador');assert.equal(s.technicianSignature,'');assert.equal(s.technicianSignedAt,'');
 // vuelve a recorrer el flujo
 assert.equal((await move(env,cookie,r.id,'En revisión',5)).status,200);assert.equal((await move(env,cookie,r.id,'Aprobado',6)).status,200);
 assert.equal((await signCall(env,cookie,r.id,7,{party:'technician',signature:png,name:'Juan Pérez',role:'Ingeniero'})).status,200);
 x=await signCall(env,cookie,r.id,8,{party:'client',signature:png,name:'María Soto',role:'Administradora · 22.222.222-2'});assert.equal(x.status,200,JSON.stringify(x.value));
 s=await stored(env,r.id);assert.equal(s.customerName,'María Soto');assert.equal(s.customerRole,'Administradora · 22.222.222-2');assert.ok(s.clientSignedAt);
 // con la firma del cliente: no admite más firmas, ni devolución, ni ediciones por sincronización
 assert.equal((await signCall(env,cookie,r.id,9,{party:'technician',signature:png,name:'Otro'})).status,422);
 assert.equal((await signCall(env,cookie,r.id,9,{party:'client',signature:png,name:'Otro'})).status,422);
 const ret=await call(env,`/api/reports/${r.id}/transition`,{status:'Borrador',expectedVersion:9,requestId:uid(),reason:'Cambiar'},cookie);assert.equal(ret.status,423);
 const edit={...s,objective:'Modificado'};assert.equal((await push(env,cookie,'reports',edit,9)).status,423);
 // emisión: queda sellada con ambas firmas
 x=await move(env,cookie,r.id,'Emitido',9);assert.equal(x.status,200,JSON.stringify(x.value));
 s=await stored(env,r.id);assert.equal(s.status,'Emitido');assert.ok(s.integrity?.hash);assert.equal(s.technicianSignature,png);assert.equal(s.clientSignature,png);
 assert.equal((await signCall(env,cookie,r.id,10,{party:'client',signature:png,name:'Otro'})).status,423);
 assert.equal((await push(env,cookie,'reports',{...s,clientSignature:''},10)).status>=400,true);
 assert.equal((await stored(env,r.id)).clientSignature,png);
 // la nueva revisión parte sin firmas
 const next=reviseReport(s);assert.equal(next.clientSignature,'');assert.equal((await push(env,cookie,'reports',next)).status,200);
 const audit=await env.DB.prepare("SELECT action FROM audit_events WHERE entity_id=? ORDER BY seq").bind(r.id).all();assert.ok(audit.results.some(a=>/Firma del cliente: María Soto/.test(a.action)));assert.ok(audit.results.some(a=>/Firma del técnico responsable/.test(a.action)));
});

test('Worker: firmar no aplica a plantillas que no son firmables',async()=>{
 const {env,cookie,c,customer}=await setup(),r=Object.assign(newReport('general',c,'IT-F1'),{customerRef:customer.id,customerCompany:'X',site:'S',technician:'T',objective:'o',scope:'s',workPerformed:'w',conclusions:'c'});
 assert.equal((await push(env,cookie,'reports',r)).status,200);assert.equal((await move(env,cookie,r.id,'En revisión',1)).status,200);assert.equal((await move(env,cookie,r.id,'Aprobado',2)).status,200);
 const x=await signCall(env,cookie,r.id,3,{party:'client',signature:png,name:'A'});assert.equal(x.status,422);
});
