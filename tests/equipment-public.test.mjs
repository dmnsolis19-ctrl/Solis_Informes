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
test('activar, desactivar y regenerar la ficha pública deja el enlace correcto',async()=>{
 const {env,cookie,equipment}=await setup();
 const off=await call(env,'/api/equipment-qr?equipmentId='+equipment.id,undefined,cookie);assert.equal(off.status,200);assert.deepEqual(off.value,{enabled:false,url:''});
 const on=await call(env,'/api/equipment-qr',{equipmentId:equipment.id,action:'enable'},cookie);assert.equal(on.status,200);assert.equal(on.value.enabled,true);assert.match(on.value.url,/^https:\/\/solis\.test\/e\/[A-Za-z0-9_-]{43}$/);
 const again=await call(env,'/api/equipment-qr',{equipmentId:equipment.id,action:'enable'},cookie);assert.equal(again.value.url,on.value.url,'activar dos veces conserva el enlace');
 assert.equal((await call(env,tokenOf(on.value.url))).status,200);
 const rot=await call(env,'/api/equipment-qr',{equipmentId:equipment.id,action:'rotate'},cookie);assert.notEqual(rot.value.url,on.value.url);
 assert.equal((await call(env,tokenOf(on.value.url))).status,410,'el enlace anterior deja de funcionar');assert.equal((await call(env,tokenOf(rot.value.url))).status,200);
 const dis=await call(env,'/api/equipment-qr',{equipmentId:equipment.id,action:'disable'},cookie);assert.equal(dis.value.enabled,false);
 const gone=await call(env,tokenOf(rot.value.url));assert.equal(gone.status,410);assert.match(gone.value,/Esta ficha ya no está disponible/);
 assert.equal((await call(env,'/api/equipment-qr',{equipmentId:equipment.id,action:'enable'},cookie)).value.url,rot.value.url,'reactivar recupera el mismo enlace');
 assert.equal((await call(env,'/api/equipment-qr',{equipmentId:equipment.id,action:'borrar'},cookie)).status,400);assert.equal((await call(env,'/api/equipment-qr',{equipmentId:'../x',action:'enable'},cookie)).status,400);
 assert.equal((await call(env,'/api/equipment-qr',{equipmentId:uid(),action:'enable'},cookie)).status,404);assert.equal((await call(env,'/api/equipment-qr',{equipmentId:equipment.id,action:'enable'})).status,401);
 env.DB.close();
});
test('la ficha pública muestra el historial emitido y no filtra datos internos',async()=>{
 const {env,cookie,company,equipment}=await setup();
 await emitReport(env,cookie,company,equipment,'IG-2026-0001-QR','2026-03-10');await emitReport(env,cookie,company,equipment,'IG-2026-0002-QR','2026-09-02',{maintenanceType:'Mantención correctiva'});
 const draft=Object.assign(newReport('general',company,'IG-2026-0003-QR'),{schemaVersion:3,equipmentRef:equipment.id,serviceDate:'2026-10-01',maintenanceType:'Borrador no visible'});assert.equal((await push(env,cookie,'reports',draft)).status,200);
 const order=Object.assign(newOperation('workOrders',company.id),{equipmentId:equipment.id,status:'Planificada',dueDate:'2099-03-01',name:'Mantención anual'});assert.equal((await push(env,cookie,'workOrders',order)).status,200,'orden');
 const link=(await call(env,'/api/equipment-qr',{equipmentId:equipment.id,action:'enable'},cookie)).value.url,page=await call(env,tokenOf(link));
 assert.equal(page.status,200);const html=page.value;
 for(const text of ['GEN-01','Generador principal','Cummins','C100','SN-777','Sala de máquinas','Solis Ingeniería','Mantención preventiva','Mantención correctiva','IG-2026-0001-QR','Historial de servicios','wa.me/56976038420','contacto@solisingenieria.cl','https://solisingenieria.cl'])assert.ok(html.includes(text),'falta '+text);
 for(const text of ['Cliente Secreto','Planta Confidencial','Pedro Técnico','Nota interna','confidencial','999.999','Borrador no visible','IG-2026-0003-QR'])assert.ok(!html.includes(text),'filtra '+text);
 assert.match(html,/Servicios registrados<\/small><b>2</);assert.match(html,/Próxima mantención/);assert.match(html,/Mantención anual/);
 const h=page.response.headers;assert.match(h.get('Content-Security-Policy'),/default-src 'none'/);assert.match(h.get('Content-Security-Policy'),/script-src 'self'/);assert.match(html,new RegExp('data-eq="'+equipment.id+'"'));assert.match(html,/src="\/js\/equipment-redirect\.js"/);assert.match(h.get('X-Robots-Tag'),/noindex/);assert.equal(h.get('Cache-Control'),'no-store');assert.match(html,/<meta name="robots" content="noindex,nofollow">/);
 env.DB.close();
});
test('una revisión nueva reemplaza a la anterior del mismo folio y los tokens inválidos no revelan nada',async()=>{
 const {env,cookie,company,equipment}=await setup();
 const r=await emitReport(env,cookie,company,equipment,'IG-2026-0009-QR','2026-05-05');
 const link=(await call(env,'/api/equipment-qr',{equipmentId:equipment.id,action:'enable'},cookie)).value.url;
 assert.equal((await call(env,tokenOf(link))).value.match(/class="timeline"/g).length,1);
 for(const bad of ['/e/corto','/e/'+'a'.repeat(43)+'x','/e/'+'a'.repeat(43)]){const x=await call(env,bad);assert.ok([404,410].includes(x.status),bad);assert.doesNotMatch(String(x.value),/GEN-01|Cummins/);}
 env.DB.close();
});
test('la ficha escapa HTML, ignora colores y enlaces peligrosos y muestra un estado vacío amable',()=>{
 const card=equipmentCard({equipment:{tag:'<img src=x onerror=alert(1)>',name:'"><script>x</script>',brand:'B&B'},company:{name:'<b>Empresa</b>',color:'red;}</style><script>',accent:'#12',website:'javascript:alert(1)',phone:'12',email:'a"b@x.cl'},reports:[],orders:[]});
 const html=equipmentPageHtml(card);assert.doesNotMatch(html,/<script(?! type="module" src="\/js\/equipment-redirect)|<img|href="javascript:/);assert.match(html,/Aún no hay servicios registrados/);assert.match(html,/--p:#123f54/);assert.match(html,/Sin registro/);
 assert.equal(waNumber('+56 9 7603 8420'),'56976038420');assert.equal(waNumber('976038420'),'56976038420');assert.equal(waNumber('12'),'');
});
test('el resultado de cada servicio se muestra como etiqueta de color',()=>{
 const base={folio:'F-1',serviceDate:'2026-01-02',maintenanceType:'Preventiva',revision:0};
 const html=equipmentPageHtml(equipmentCard({equipment:{tag:'T'},company:{name:'E'},orders:[],reports:[{...base,result:'Conforme'},{...base,folio:'F-2',serviceDate:'2026-02-02',result:'No conforme'},{...base,folio:'F-3',serviceDate:'2026-03-02',result:'Con observaciones'},{...base,folio:'F-1',revision:1,result:'Con observaciones',serviceDate:'2026-01-02'}]}));
 assert.match(html,/chip bad">No conforme/);assert.match(html,/chip warn">Con observaciones/);assert.doesNotMatch(html,/chip ok/,'la revisión más reciente de F-1 reemplaza a la original');
});
test('una mantención vencida se avisa y solo cuentan las órdenes abiertas',()=>{
 const card=equipmentCard({equipment:{tag:'T'},company:{name:'E'},reports:[],orders:[{status:'Completada',dueDate:'2020-01-01',name:'vieja'},{status:'Planificada',dueDate:'2026-01-01',name:'atrasada'},{status:'Planificada',dueDate:'2027-01-01',name:'futura'}]},'2026-06-01');
 assert.equal(card.next.name,'atrasada');assert.equal(card.next.overdue,true);assert.match(equipmentPageHtml(card),/está pendiente/);
});

test('la ficha pública muestra la próxima mantención por horómetro y las horas de la última',()=>{
 const base={equipment:{tag:'GE-1',name:'Grupo'},company:{name:'Solis'},orders:[]};
 const rep={...newReport('generator',{...newCompany(),id:'c'},'M-1'),folio:'M-1',status:'Emitido',serviceDate:'2026-12-05',revision:0,schedule:{hourmeter:'1674,93',interval:'250',avgDailyHours:'10'}};
 const card=equipmentCard({...base,reports:[rep]},'2026-12-19');
 assert.equal(card.next.hours,1924.93);assert.equal(card.next.date,'2026-12-30');assert.equal(card.services[0].hours,1674.93);
 const html=equipmentPageHtml(card,'e1');assert.match(html,/1674\.93 h/);assert.match(html,/A las 1924\.93 h/);
 const noDaily=equipmentCard({...base,reports:[{...rep,schedule:{...rep.schedule,avgDailyHours:''}}]},'2026-12-19');
 assert.equal(noDaily.next.date,'');assert.match(equipmentPageHtml(noDaily,'e1'),/<b>1924\.93 h<\/b>/);
 const withOrder=equipmentCard({...base,reports:[rep],orders:[{status:'Planificada',dueDate:'2027-01-10',name:'Plan'}]},'2026-12-19');assert.equal(withOrder.next.date,'2027-01-10');
 assert.equal(equipmentCard({...base,reports:[{...rep,schedule:{hourmeter:'',interval:'250',avgDailyHours:''}}]},'2026-12-19').next,null);
});
