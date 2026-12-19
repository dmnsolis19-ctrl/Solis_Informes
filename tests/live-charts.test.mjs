import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';
import {makeEnvironment} from '../scripts/local-bindings.mjs';
import {newCompany,newReport,uid} from '../public/js/domain.js';
import {hashPassword,randomToken,createSession} from '../worker/auth.js';
function request(path,body,cookie='',method=body===undefined?'GET':'POST',extra={}){return new Request('https://solis.test'+path,{method,headers:{'Content-Type':'application/json','X-Solis-Client':'6',...(cookie?{Cookie:cookie}:{}),...extra},body:body===undefined?undefined:JSON.stringify(body)});}
async function call(env,path,body,cookie='',method,extra){const response=await worker.fetch(request(path,body,cookie,method,extra),env,{waitUntil(){}});const type=response.headers.get('content-type')||'';return {response,status:response.status,value:type.includes('json')?await response.json():await response.text()};}
async function setup(){const env=makeEnvironment();const result=await call(env,'/api/setup',{email:'admin@example.test',password:'testing-password-123',setupToken:env.SETUP_TOKEN});assert.equal(result.status,201,JSON.stringify(result.value));const cookie=result.response.headers.get('Set-Cookie').split(';')[0];return {env,cookie};}
function reportFixture(){const c={...newCompany(),name:'Integración de pruebas'},r=newReport('general',c,'IG-2026-001-TEST');Object.assign(r,{schemaVersion:3,customerCompany:'Cliente de prueba',technician:'Técnico',site:'Instalación',objective:'Registrar resultados',scope:'Inspección visual',workPerformed:'Se efectuó inspección visual.',conclusions:'Se registran los hallazgos de la inspección.',result:'No evaluado'});return {r,c};}
const push=(env,cookie,r,baseVersion=0,mutationId=uid(),deleted=false)=>call(env,'/api/sync/push',{kind:'reports',id:r.id,data:r,baseVersion,mutationId,deleted},cookie);
import {normalizeCharts,chartFigure,chartWindow,chartSvg} from '../public/js/charts.js';
const t0=Date.UTC(2026,4,1,12);const line=(id='l1')=>({id,title:'SOC durante la carga',unit:'%',source:'manual',tz:'America/Santiago',points:Array.from({length:12},(_,i)=>({t:t0+i*600000,v:30+i*4}))});
const bars=()=>({id:'b1',kind:'bars',title:'Potencia por modo',unit:'W',source:'manual',bars:[{label:'Modo 1 · Generador',v:7000},{label:'Modo 2 · <b>Solar</b>',v:4200}]});
test('gráfico de barras: se valida, se escapa y convive con los gráficos de línea',()=>{
 const list=normalizeCharts([line(),bars()]);assert.equal(list[1].kind,'bars');assert.equal(list[0].kind,undefined);
 const html=chartFigure(list[1],1);assert.match(html,/Modo 1 · Generador/);assert.doesNotMatch(html,/<b>Solar/);assert.match(html,/&lt;b&gt;Solar/);assert.doesNotMatch(html,/data-chart/);
 assert.throws(()=>normalizeCharts([{...bars(),bars:[{label:'solo una',v:1}]}]),/entre 2 y 40/);assert.throws(()=>normalizeCharts([{...bars(),bars:[{label:'a',v:1},{label:'b',v:'x'}]}]),/inválida/);assert.throws(()=>normalizeCharts([{...bars(),bars:Array.from({length:41},(_,i)=>({label:'b'+i,v:i}))}]),/entre 2 y 40/);
});
test('el gráfico de línea lleva sus datos para el visor dinámico y el zoom recorta la ventana',()=>{
 const [c]=normalizeCharts([line()]),html=chartFigure(c,0);const m=/data-chart="([^"]+)"/.exec(html);assert.ok(m);const data=JSON.parse(m[1].replaceAll('&quot;','"').replaceAll('&amp;','&'));assert.equal(data.points.length,12);assert.equal(data.points[0][0],t0);
 const sub=chartWindow(c.points,t0+2*600000,t0+6*600000);assert.equal(sub.length,5);assert.equal(chartWindow(c.points,t0+1,t0+2),c.points);assert.equal(chartWindow(c.points,undefined,undefined),c.points);
 assert.notEqual(chartSvg(c,{from:t0+2*600000,to:t0+6*600000}),chartSvg(c));
});
test('el enlace compartido con gráficos carga el visor dinámico con una política que solo permite scripts propios',async()=>{
 const {env,cookie}=await setup(),{r}=reportFixture();r.charts=normalizeCharts([line(),bars()]);await push(env,cookie,r);r.status='Emitido';assert.equal((await push(env,cookie,r,1)).status,200);
 const share=await call(env,'/api/shares',{reportId:r.id,expiresDays:7},cookie);assert.equal(share.status,201);const open=await call(env,new URL(share.value.url).pathname);
 assert.equal(open.status,200);assert.match(open.value,/<script type="module" src="\/js\/chart-view\.js"><\/script>/);const csp=open.response.headers.get('Content-Security-Policy');assert.match(csp,/script-src 'self'/);assert.equal(csp.split(';').map(x=>x.trim()).find(x=>x.startsWith('script-src')),"script-src 'self'");assert.match(csp,/default-src 'none'/);
 const plain=reportFixture().r;plain.folio='IG-2026-002-TEST';await push(env,cookie,plain);plain.status='Emitido';await push(env,cookie,plain,1);const share2=await call(env,'/api/shares',{reportId:plain.id,expiresDays:7},cookie);const open2=await call(env,new URL(share2.value.url).pathname);assert.doesNotMatch(open2.value,/chart-view/);assert.doesNotMatch(open2.response.headers.get('Content-Security-Policy'),/script-src/);
 env.DB.close();
});

test('eventos del gráfico: se validan, se limpian, se dibujan y viajan al visor dinámico',()=>{
 const base=line(),ev=(n,label='Evento')=>({t:t0+n*600000,label});
 const [c]=normalizeCharts([{...base,events:[ev(5,'Parada'),ev(2,'Arranque <b>generador</b>')]}]);
 assert.deepEqual(c.events.map(x=>x.label),['Arranque generador','Parada']);assert.ok(c.events[0].t<c.events[1].t);
 assert.equal(normalizeCharts([base])[0].events,undefined);
 const svg=chartSvg(c);assert.match(svg,/Arranque generador/);assert.match(svg,/stroke-dasharray="4 3"/);
 const html=chartFigure(c,0);assert.match(html,/doc-chart-events/);assert.match(html,/Parada/);
 const data=JSON.parse(/data-chart="([^"]+)"/.exec(html)[1].replaceAll('&quot;','"').replaceAll('&amp;','&'));assert.equal(data.events.length,2);
 // fuera del zoom no se dibuja
 assert.doesNotMatch(chartSvg(c,{from:t0+6*600000,to:t0+11*600000}),/Arranque generador/);
 assert.throws(()=>normalizeCharts([{...base,events:[ev(-1)]}]),/dentro del período/);assert.throws(()=>normalizeCharts([{...base,events:[ev(99)]}]),/dentro del período/);
 assert.throws(()=>normalizeCharts([{...base,events:[{t:t0,label:''}]}]),/entre 1 y 60/);assert.throws(()=>normalizeCharts([{...base,events:[{t:t0,label:'x'.repeat(61)}]}]),/entre 1 y 60/);
 assert.throws(()=>normalizeCharts([{...base,events:Array.from({length:21},()=>ev(1))}]),/Máximo 20/);assert.throws(()=>normalizeCharts([{...base,events:[{t:'x',label:'a'}]}]),/inválido/);
 assert.throws(()=>normalizeCharts([{...base,events:'no'}]),/Máximo|inválido/);
});
