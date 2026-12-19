import test from 'node:test';
import assert from 'node:assert/strict';
import {makeEnvironment} from '../scripts/local-bindings.mjs';
import worker from '../worker/index.js';
import {newCompany,newReport,uid} from '../public/js/domain.js';
import {parseDraft,planSteps,applyStep,draftLimits} from '../public/js/ai-draft.js';
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jTZkAAAAASUVORK5CYII=';
const company=()=>({...newCompany(),id:'c-ia',name:'SOLIS'});
async function call(env,path,body,cookie=''){const response=await worker.fetch(new Request('https://solis.test'+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json','X-Solis-Client':'6',Cookie:cookie},body:body===undefined?undefined:JSON.stringify(body)}),env,{waitUntil(){}});return {status:response.status,value:response.headers.get('Content-Type')?.includes('json')?await response.json():await response.text(),response};}
async function setup(){const env=makeEnvironment(),first=await call(env,'/api/setup',{email:'ia@test.test',password:'ia-password-123456',setupToken:env.SETUP_TOKEN});assert.equal(first.status,201);const cookie=first.response.headers.get('Set-Cookie').split(';')[0],c=company();assert.equal((await call(env,'/api/sync/push',{kind:'companies',id:c.id,data:c,baseVersion:0,mutationId:uid(),deleted:false},cookie)).status,200);return {env,cookie,c};}
const modelJson={objective:'Poner en marcha el sistema.',workPerformed:'Se configuró el sistema.<script>x</script>',conclusions:'Opera estable.',sections:{'Equipos del sistema':'Inversores y baterías.','Otra':'no pedida'},captions:{ph1:'Tablero con los inversores.',zzz:'foto inexistente'},questions:['¿Cuál era el SOC de arranque?'],extra:'ignorar'};

test('parseDraft reduce la respuesta a lo permitido, sin HTML ni claves desconocidas',()=>{
 const d=parseDraft('Aquí está:\n```json\n'+JSON.stringify(modelJson)+'\n```',{sectionTitles:['Equipos del sistema'],photoIds:['ph1']});
 assert.equal(d.fields.objective,'Poner en marcha el sistema.');assert.doesNotMatch(d.fields.workPerformed,/<script>/);assert.deepEqual(Object.keys(d.sections),['Equipos del sistema']);assert.deepEqual(Object.keys(d.captions),['ph1']);assert.equal(d.questions.length,1);assert.equal(d.fields.extra,undefined);
 for(const bad of ['','no es json','{"a":','[1,2]','null'])assert.deepEqual(parseDraft(bad),{fields:{},sections:{},captions:{},questions:[]});
 assert.equal(parseDraft(JSON.stringify({objective:'x'.repeat(20000)})).fields.objective.length,draftLimits.maxText);
 assert.deepEqual(parseDraft(JSON.stringify({objective:5,scope:{a:1}})).fields,{});
});

test('los bloques se revisan en orden y solo se aplican al confirmar, con historial',()=>{
 const r=newReport('hybrid',company(),'PH-1');r.photos=[{id:'ph1',dataUrl:png,caption:'',tag:'',takenAt:'',geo:''},{id:'ph2',dataUrl:png,caption:'Ya escrita',tag:'',takenAt:'',geo:''}];
 const d=parseDraft(JSON.stringify({...modelJson,captions:{ph1:'Nueva 1.',ph2:'Nueva 2.'}}),{sectionTitles:r.customSections.map(s=>s.title),photoIds:['ph1','ph2']});
 const steps=planSteps(r,d);assert.deepEqual(steps.map(s=>s.kind),['field','field','field','section','captions']);assert.equal(steps[0].key,'objective');
 assert.equal(r.objective,'');
 let x=applyStep(r,steps[0],'Objetivo revisado.');assert.equal(x.objective,'Objetivo revisado.');assert.equal(r.objective,'');assert.match(x.history.at(-1).action,/sugerido por IA y revisado: Objetivo/);
 x.objective='Texto previo';x=applyStep(x,steps[0],'Agregado.','append');assert.equal(x.objective,'Texto previo\n\nAgregado.');
 x=applyStep(x,steps[3],'Sección revisada.');assert.equal(x.customSections.find(s=>s.title==='Equipos del sistema').content,'Sección revisada.');
 x=applyStep(x,steps[4],{ph1:'Nueva 1.',ph2:'Nueva 2.'},'append');assert.equal(x.photos[0].caption,'Nueva 1.');assert.equal(x.photos[1].caption,'Ya escrita');
 x=applyStep(x,steps[4],{ph2:'Nueva 2.'},'replace');assert.equal(x.photos[1].caption,'Nueva 2.');
 const locked={...r,status:'En revisión'};assert.throws(()=>applyStep(locked,steps[0],'x'),/Borrador/);
 assert.equal(applyStep(r,steps[0],'   ').objective,'');
});

test('/api/ai/draft analiza fotos, redacta con Workers AI y devuelve un borrador revisable',async()=>{
 const {env,cookie,c}=await setup(),calls=[];
 env.AI={async run(model,input){calls.push({model,input});if(Array.isArray(input.messages[0].content))return {response:'Un tablero con inversores azules.'};return {response:JSON.stringify(modelJson)};}};
 const body={companyId:c.id,template:'hybrid',title:'Puesta en marcha',notes:'Se puso en marcha el sistema híbrido y se probaron ambos modos.',photos:[{id:'ph1',dataUrl:png},{id:'../x',dataUrl:png},{id:'ph3',dataUrl:'javascript:alert(1)'}],sectionTitles:['Equipos del sistema'],report:{customerCompany:'Cliente',measurements:[{label:'SOC',value:'80',unit:'%'},{label:'Vacía',value:'',unit:'W'}],checklist:[],findings:[],equipment:{brand:'Victron'}}};
 const r=await call(env,'/api/ai/draft',body,cookie);assert.equal(r.status,200,JSON.stringify(r.value));
 assert.equal(r.value.requiresReview,true);assert.equal(r.value.engine,'cloudflare');assert.equal(r.value.draft.fields.objective,'Poner en marcha el sistema.');assert.deepEqual(Object.keys(r.value.draft.captions),['ph1']);assert.equal(r.value.photoNotes.ph1,'Un tablero con inversores azules.');
 assert.equal(calls.filter(x=>Array.isArray(x.input.messages[0].content)).length,1,'solo una foto válida se envía a visión');
 const compose=calls.find(x=>!Array.isArray(x.input.messages[0].content));assert.match(compose.input.messages[0].content,/No inventes/);const sent=JSON.parse(compose.input.messages[1].content);assert.equal(sent.datos.measurements.length,1);assert.equal(sent.datos.photos[0].descripcionAutomatica,'Un tablero con inversores azules.');
 // validaciones
 assert.equal((await call(env,'/api/ai/draft',{...body,notes:'corto'},cookie)).status,400);
 assert.equal((await call(env,'/api/ai/draft',{...body,companyId:'../x'},cookie)).status,400);
 env.AI={async run(){return {response:'no hay json'};}};assert.equal((await call(env,'/api/ai/draft',{...body,photos:[]},cookie)).status,502);
});

test('/api/ai/draft nunca llama a proveedores externos de pago, aunque haya una clave en el entorno',async()=>{
 const {env,cookie,c}=await setup();env.ANTHROPIC_API_KEY='sk-ant-prueba-123456789';env.AI={async run(model,input){return Array.isArray(input.messages[0].content)?{response:'Inversores en un tablero.'}:{response:JSON.stringify(modelJson)};}};const real=globalThis.fetch,external=[];
 globalThis.fetch=async(url,init)=>{if(/anthropic|openai/.test(String(url))){external.push(String(url));throw new Error('sin proveedores externos');}return real(url,init);};
 try{const r=await call(env,'/api/ai/draft',{companyId:c.id,template:'hybrid',title:'T',notes:'Se puso en marcha el sistema híbrido correctamente.',photos:[{id:'ph1',dataUrl:png}],sectionTitles:[],report:{}},cookie);assert.equal(r.status,200,JSON.stringify(r.value));assert.equal(r.value.engine,'cloudflare');assert.deepEqual(external,[]);}finally{globalThis.fetch=real;}
});

test('/api/ai/draft permite desactivar el análisis de fotos para ahorrar uso',async()=>{
 const {env,cookie,c}=await setup(),calls=[];env.AI_VISION='off';env.AI={async run(model,input){calls.push(Array.isArray(input.messages[0].content));return {response:JSON.stringify(modelJson)};}};
 const r=await call(env,'/api/ai/draft',{companyId:c.id,template:'hybrid',title:'T',notes:'Se puso en marcha el sistema híbrido correctamente.',photos:[{id:'ph1',dataUrl:png}],sectionTitles:[],report:{}},cookie);
 assert.equal(r.status,200);assert.deepEqual(calls,[false]);assert.match(r.value.warnings.join(' '),/desactivado/);
});

test('/api/ai/draft respeta el límite diario',async()=>{
 const {env,cookie,c}=await setup();env.AI_DRAFT_DAILY_LIMIT='2';env.AI={async run(){return {response:JSON.stringify(modelJson)};}};
 const body={companyId:c.id,template:'general',title:'T',notes:'Contexto suficiente para el borrador del informe.',photos:[],sectionTitles:[],report:{}};
 assert.equal((await call(env,'/api/ai/draft',body,cookie)).status,200);assert.equal((await call(env,'/api/ai/draft',body,cookie)).status,200);assert.equal((await call(env,'/api/ai/draft',body,cookie)).status,429);
});
