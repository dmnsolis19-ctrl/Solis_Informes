import test from 'node:test';
import assert from 'node:assert/strict';
import {newCompany,normalizeReport,templates} from '../public/js/domain.js';
import {claudeBrief,importClaudeReport,importLimits,matchEquipment} from '../public/js/claude-import.js';
import {validateReportData} from '../worker/validation.js';
const company={...newCompany(),id:'c1',name:'SOLIS Ingeniería'};
const skeleton=key=>JSON.parse(/```json\n([\s\S]*?)```/.exec(claudeBrief(key,company))[1]);
test('las instrucciones para Claude incluyen la plantilla, las reglas y una estructura JSON válida',()=>{
 for(const key of Object.keys(templates)){const brief=claudeBrief(key,company);assert.ok(brief.includes(templates[key].label));assert.match(brief,/No inventes/);const s=skeleton(key);assert.ok(Array.isArray(s.informe.checklist));assert.ok(Array.isArray(s.informe.photoCaptions));}
 const h=skeleton('hybrid').informe;assert.equal(h.measurements.length,24);assert.equal(h.checklist.length,10);assert.equal(h.customSections.length,6);assert.equal(h.equipment.brand,'Victron Energy');
});
const reply=`Aquí está el informe:\n\`\`\`json\n${JSON.stringify({informe:{title:'Puesta en marcha sistema híbrido',serviceDate:'2026-05-02',customerCompany:'Cliente SpA',site:'Predio',technician:'Juan Pérez',objective:'Poner en marcha el sistema.',scope:'Inversores y baterías.',workPerformed:'Se configuró y probó.<script>alert(1)</script>',conclusions:'Opera estable.',result:'Con observaciones',
 equipment:{serial:'SN-1',brand:'Victron Energy',hackme:'x'},
 measurements:[{label:'MODO 1 · potencia del generador',value:7000,unit:'W'},{label:'Medición extra',value:'12',unit:'V'},{label:'Sin valor',value:''}],
 checklist:[{label:'Sincronización generador–inversor',condition:'conforme'},{label:'Reloj del controlador',condition:'Atención',notes:''},{label:'Ítem inventado',condition:'Conforme'},{label:'Sensor de combustible',condition:'Perfecto'}],
 customSections:[{title:'Modo 1 · Solo generador',content:'Prueba con generador.'},{title:'Sección nueva',content:'Texto.'}],
 findings:[{title:'Umbral nocturno',description:'Quedó en 30 %.',recommendation:'Revisar en una semana.',priority:'alta',dueDate:'2026-06-01'},{title:'Incompleto',description:'x'}],
 photoCaptions:['Tablero abierto.','Pantalla del Cerbo.'],
 status:'Emitido',id:'robado',clientSignature:'data:image/png;base64,AAAA',folio:'X-1',integrity:{hash:'x'}}},null,2)}\n\`\`\`\nFalta el SOC de arranque.`;
test('importa el JSON de Claude como borrador, con coincidencia de etiquetas y sin campos peligrosos',()=>{
 const {report:r,captions,warnings,filled}=importClaudeReport(reply,{templateKey:'hybrid',company,folio:'PH-1'});
 assert.equal(r.status,'Borrador');assert.equal(r.template,'hybrid');assert.equal(r.folio,'PH-1');assert.notEqual(r.id,'robado');assert.equal(r.clientSignature,'');assert.equal(r.integrity,null);
 assert.equal(r.objective,'Poner en marcha el sistema.');assert.doesNotMatch(r.workPerformed,/<script>/);assert.equal(r.serviceDate,'2026-05-02');assert.equal(r.result,'Con observaciones');
 assert.equal(r.equipment.serial,'SN-1');assert.equal('hackme' in r.equipment,false);
 assert.equal(r.measurements.find(m=>m.label==='Modo 1 · Potencia del generador').value,'7000');assert.equal(r.measurements.find(m=>m.label==='Medición extra').value,'12');assert.equal(r.measurements.some(m=>m.label==='Sin valor'),false);
 assert.equal(r.checklist.find(c=>c.label.startsWith('Sincronización')).condition,'Conforme');assert.equal(r.checklist.find(c=>c.label==='Reloj del controlador').condition,'Atención');assert.equal(r.checklist.find(c=>c.label==='Sensor de combustible').condition,'');assert.equal(r.checklist.some(c=>c.label==='Ítem inventado'),false);
 assert.equal(r.customSections.find(s=>s.title==='Modo 1 · Solo generador').content,'Prueba con generador.');assert.ok(r.customSections.some(s=>s.title==='Sección nueva'));assert.equal(r.customSections.length,7);
 assert.equal(r.findings.length,1);assert.equal(r.findings[0].priority,'Alta');assert.equal(r.findings[0].status,'Pendiente');
 assert.deepEqual(captions,['Tablero abierto.','Pantalla del Cerbo.']);
 assert.ok(warnings.some(w=>/Ítem de checklist no reconocido/.test(w)));assert.ok(warnings.some(w=>/Falta la observación de «Reloj del controlador»/.test(w)));assert.ok(warnings.some(w=>/Condición no válida/.test(w)));assert.ok(warnings.some(w=>/Hallazgo incompleto/.test(w)));
 assert.ok(filled>10);assert.match(r.history.at(-1).action,/Claude/);
 // el resultado es aceptado por la normalización local y por la validación del servidor
 const copy=JSON.parse(JSON.stringify(r));assert.doesNotThrow(()=>normalizeReport(copy,company));assert.doesNotThrow(()=>validateReportData(structuredClone(r)));
});
test('acepta el objeto sin envoltorio, o con texto alrededor, y rechaza lo que no es utilizable',()=>{
 assert.equal(importClaudeReport('{"objective":"Solo objetivo"}',{templateKey:'general',company}).report.objective,'Solo objetivo');
 assert.equal(importClaudeReport('Claro: {"informe":{"scope":"Alcance"}} listo',{templateKey:'general',company}).report.scope,'Alcance');
 assert.throws(()=>importClaudeReport('sin json',{templateKey:'general',company}),/No encontré un JSON/);
 assert.throws(()=>importClaudeReport('{"informe":{"objective":"x"}',{templateKey:'general',company}),/incompleto/);
 assert.throws(()=>importClaudeReport('{"informe":{"status":"Emitido"}}',{templateKey:'general',company}),/no trae contenido/);
 assert.throws(()=>importClaudeReport('[1,2]',{templateKey:'general',company}),/No encontré|estructura/);
 assert.throws(()=>importClaudeReport('{"a":"'+'x'.repeat(importLimits.maxJson)+'"}',{templateKey:'general',company}),/demasiado largo/);
 const long=importClaudeReport(JSON.stringify({objective:'y'.repeat(50000),customerEmail:'a'.repeat(900)}),{templateKey:'general',company}).report;assert.equal(long.objective.length,importLimits.maxText);assert.equal(long.customerEmail.length,importLimits.maxShort);
});

test('el límite de descripciones de foto admite informes con muchas evidencias',()=>{
 const caps=Array.from({length:29},(_,i)=>'Foto '+(i+1)),r=importClaudeReport(JSON.stringify({informe:{objective:'Mantenimiento',photoCaptions:caps}}),{templateKey:'general',company:{...newCompany()}});
 assert.equal(r.captions.length,29);assert.equal(r.captions[28],'Foto 29');
 assert.equal(importClaudeReport(JSON.stringify({informe:{objective:'x',photoCaptions:Array.from({length:80},(_,i)=>'F'+i)}}),{templateKey:'general',company:newCompany()}).captions.length,60);
});

test('el horómetro viaja en el JSON, se normaliza y el informe lo muestra en cualquier plantilla',async()=>{
 assert.deepEqual(skeleton('generator').informe.schedule,{hourmeter:'',interval:'250',avgDailyHours:''});assert.equal(skeleton('general').informe.schedule,undefined);
 const r=importClaudeReport(JSON.stringify({informe:{objective:'Mantención',schedule:{hourmeter:'1674,93',interval:250,avgDailyHours:'4'}}}),{templateKey:'general',company});
 assert.deepEqual(r.report.schedule,{hourmeter:'1674.93',interval:'250',avgDailyHours:'4'});
 const bad=importClaudeReport(JSON.stringify({informe:{objective:'x',schedule:{hourmeter:'abc',interval:'-5',avgDailyHours:'1e99'}}}),{templateKey:'general',company});
 assert.equal(bad.report.schedule.hourmeter,'');assert.equal(bad.report.schedule.interval,'250');assert.equal(bad.report.schedule.avgDailyHours,'');
 const {renderDocument}=await import('../public/js/render.js');r.report.serviceDate='2026-12-05';
 const html=renderDocument(r.report,'');assert.match(html,/Horómetro/);assert.match(html,/1674\.93 h/);assert.match(html,/1924\.93 h/);assert.match(html,/Fecha estimada/);assert.match(html,/06\/02\/2027|6 feb|2027/);
 const none=renderDocument(importClaudeReport(JSON.stringify({informe:{objective:'x'}}),{templateKey:'general',company}).report,'');assert.doesNotMatch(none,/Próximo mantenimiento/);
});

test('acepta tipo de mantención válido y estado/resolución de hallazgos',()=>{
 const text=JSON.stringify({informe:{title:'Mantención',maintenanceType:'preventivo',findings:[{title:'Fuga',description:'d',recommendation:'r',priority:'Alta',status:'resuelto',resolution:'Se cambió la manguera'},{title:'Ruido',description:'d',recommendation:'r',status:'resuelto'},{title:'Otro',description:'d',recommendation:'r',status:'inventado',resolution:'x'}]}});
 const {report}=importClaudeReport(text,{templateKey:'generator',company});
 assert.equal(report.maintenanceType,'Preventivo');
 assert.deepEqual(report.findings.map(f=>[f.status,f.resolution]),[['Resuelto','Se cambió la manguera'],['Pendiente',''],['Pendiente','']]);
 const other=importClaudeReport(JSON.stringify({informe:{title:'X',maintenanceType:'Cualquiera'}}),{templateKey:'generator',company}).report;
 assert.notEqual(other.maintenanceType,'Cualquiera');
 assert.match(skeleton('generator').informe.maintenanceType,/Preventivo/);
});
test('matchEquipment detecta el equipo por TAG o por serie sin distinguir formato',()=>{
 const list=[{id:'a',tag:'GE-01',serial:'S-100'},{id:'b',tag:'GE-02',serial:'XYZ 9'}];
 assert.equal(matchEquipment({equipment:{assetTag:'ge 01'}},list).id,'a');
 assert.equal(matchEquipment({equipment:{assetTag:'',serial:'xyz-9'}},list).id,'b');
 assert.equal(matchEquipment({equipment:{assetTag:'NO'}},list),null);
 assert.equal(matchEquipment({equipment:{}},list),null);
});
