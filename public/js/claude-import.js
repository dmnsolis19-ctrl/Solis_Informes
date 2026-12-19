// Informe armado con Claude sin costo: la aplicación entrega la estructura, Claude (en una conversación aparte) la llena
// y la persona pega el resultado aquí. Se aceptan solo textos y campos conocidos; nada de firmas, estados ni identificadores.
import {newReport,templates,uid} from './domain.js';
export const importLimits={maxText:8000,maxShort:300,maxFindings:50,maxSections:20,maxCaptions:60,maxJson:400000};
const canon=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const clean=(v,max)=>typeof v==='string'||typeof v==='number'?String(v).replace(/\r/g,'').replace(/<[^>]*>/g,'').trim().slice(0,max):'';
const conditions=['Conforme','Atención','No conforme','No aplica'],priorities=['Baja','Media','Alta','Crítica'],results=['No evaluado','Conforme','Con observaciones','No conforme','Inspección parcial'];
const textFields=['objective','scope','initialCondition','workPerformed','diagnosis','observations','conclusions','recommendations','materials','exclusions'];
const shortFields=['title','customerCompany','customerName','customerRole','customerEmail','customerPhone','site','workOrder','technician','technicianRole','reviewer'];
const equipmentFields=['equipmentType','brand','model','serial','assetTag','year','location','service','range','signal','supply','protocol','fuel','phase','ratedPower','ratedVoltage','controller','engine','alternator','ats'];
/** Texto para pegar en una conversación con Claude: instrucciones + estructura vacía de la plantilla elegida. */
export function claudeBrief(templateKey,company){
 const t=templates[templateKey]||templates.general,base=newReport(templateKey,company,'');
 const skeleton={informe:{title:base.title,serviceDate:'AAAA-MM-DD',maintenanceType:(t.serviceOptions||[]).join(' | '),customerCompany:'',customerName:'',customerRole:'',site:'',workOrder:'',technician:'',
  objective:'',scope:'',initialCondition:'',workPerformed:'',diagnosis:'',conclusions:'',recommendations:'',result:results.join(' | '),
  equipment:Object.fromEntries(Object.entries(base.equipment).filter(([k,v])=>equipmentFields.includes(k)&&v!==''&&k!=='fuel'&&k!=='phase').slice(0,8)),
  ...(templateKey==='generator'?{schedule:{hourmeter:'',interval:base.schedule.interval,avgDailyHours:''}}:{}),
  measurements:base.measurements.map(m=>({label:m.label,value:'',unit:m.unit})),
  checklist:base.checklist.map(c=>({label:c.label,condition:conditions.join(' | '),notes:''})),
  customSections:base.customSections.map(s=>({title:s.title,content:''})),
  findings:[{title:'',description:'',recommendation:'',priority:priorities.join(' | '),status:'Pendiente | En curso | Resuelto',resolution:'(solo si está Resuelto: qué se hizo)',owner:'',dueDate:'AAAA-MM-DD'}],
  photoCaptions:['Descripción de la foto 1','Descripción de la foto 2']}};
 return `Eres un asistente que redacta informes técnicos en español de Chile para SOLIS Field Pro. Voy a darte el contexto del trabajo (notas, mediciones y fotografías). Con eso llena la estructura JSON de abajo para la plantilla «${t.label}».

Reglas:
- Usa solo hechos que yo te di o que se ven claramente en las fotos. No inventes mediciones, valores, marcas, fechas, normas ni conclusiones de seguridad.
- Si falta un dato, deja el campo vacío ("") y al final de tu respuesta, fuera del JSON, haz una lista corta de lo que falta.
- Redacta en tono profesional y en pasado. No uses HTML ni formato Markdown dentro de los textos.
- En "measurements" y "checklist" conserva exactamente los textos de "label". En "condition" usa solo uno de los valores indicados. Elimina los ítems de measurements que no tengan valor.
- En "photoCaptions" escribe una descripción breve por foto, en el mismo orden en que te las di.
- Responde con un único bloque de código JSON válido, sin comentarios.

Estructura:
\`\`\`json
${JSON.stringify(skeleton,null,2)}
\`\`\`

Contexto del trabajo:
(escribe aquí lo que pasó y adjunta las fotos)`;
}
function extractJson(text){
 const raw=String(text||'');if(raw.length>importLimits.maxJson)throw new Error('El texto es demasiado largo para importarlo.');
 const fenced=/```(?:json)?\s*([\s\S]*?)```/i.exec(raw),body=fenced?fenced[1]:raw,a=body.indexOf('{'),b=body.lastIndexOf('}');
 if(a<0||b<=a)throw new Error('No encontré un JSON en el texto pegado. Copia la respuesta completa de Claude, incluido el bloque con llaves { }.');
 try{return JSON.parse(body.slice(a,b+1));}catch{throw new Error('El JSON está incompleto o tiene errores. Pídele a Claude: «devuélveme el JSON completo y válido, en un solo bloque».');}
}
/** Busca en el catálogo el equipo del informe por TAG o por número de serie (sin distinguir mayúsculas). */
export function matchEquipment(report,list){const tag=canon(report?.equipment?.assetTag),serial=canon(report?.equipment?.serial);if(!tag&&!serial)return null;
 return list.find(x=>tag&&canon(x.tag)===tag)||list.find(x=>serial&&canon(x.serial)===serial)||null;}
/** Crea un informe nuevo (Borrador) con lo que trae el JSON. Devuelve {report, captions, warnings, filled}. */
export function importClaudeReport(text,{templateKey='general',company,folio=''}={}){
 const data=extractJson(text),src=data&&typeof data==='object'&&!Array.isArray(data)?(data.informe&&typeof data.informe==='object'?data.informe:data):null;
 if(!src)throw new Error('El JSON no tiene la estructura esperada.');
 const r=newReport(templateKey,company,folio),warnings=[];let filled=0;
 for(const k of textFields)if(clean(src[k],importLimits.maxText)){r[k]=clean(src[k],importLimits.maxText);filled++;}
 for(const k of shortFields)if(clean(src[k],importLimits.maxShort)){r[k]=clean(src[k],importLimits.maxShort);filled++;}
 if(/^\d{4}-\d{2}-\d{2}$/.test(String(src.serviceDate||''))&&!Number.isNaN(Date.parse(src.serviceDate)))r.serviceDate=src.serviceDate;
 if(results.includes(src.result))r.result=src.result;
 if(clean(src.maintenanceType,60)&&(templates[templateKey]?.serviceOptions||[]).some(x=>canon(x)===canon(src.maintenanceType)))r.maintenanceType=templates[templateKey].serviceOptions.find(x=>canon(x)===canon(src.maintenanceType));
 if(src.schedule&&typeof src.schedule==='object')for(const k of ['hourmeter','interval','avgDailyHours']){const n=Number(String(src.schedule[k]??'').replace(',','.'));if(String(src.schedule[k]??'').trim()!==''&&Number.isFinite(n)&&n>=0&&n<=10000000){r.schedule[k]=String(n);filled++;}}
 if(src.equipment&&typeof src.equipment==='object')for(const k of equipmentFields){const v=clean(src.equipment[k],200);if(v){r.equipment[k]=v;filled++;}}
 if(Array.isArray(src.measurements)){
  for(const m of src.measurements.slice(0,200)){const label=clean(m?.label,200),value=clean(m?.value,40);if(!label||!value)continue;
   const hit=r.measurements.find(x=>canon(x.label)===canon(label));
   if(hit){hit.value=value;if(clean(m.unit,20))hit.unit=clean(m.unit,20);if(clean(m.reference,100))hit.reference=clean(m.reference,100);}
   else if(r.measurements.length<200)r.measurements.push({id:uid(),label,value,unit:clean(m.unit,20),reference:clean(m.reference,100)});
   filled++;}
 }
 if(Array.isArray(src.checklist)){
  for(const c of src.checklist.slice(0,300)){const label=clean(c?.label,300),hit=r.checklist.find(x=>canon(x.label)===canon(label));if(!hit){if(label)warnings.push(`Ítem de checklist no reconocido: «${label.slice(0,60)}».`);continue;}
   const cond=conditions.find(x=>canon(x)===canon(c.condition));if(!cond){if(clean(c.condition,40))warnings.push(`Condición no válida en «${label.slice(0,60)}».`);continue;}
   hit.condition=cond;hit.notes=clean(c.notes,500);filled++;}
  for(const c of r.checklist)if(['Atención','No conforme'].includes(c.condition)&&!c.notes.trim())warnings.push(`Falta la observación de «${c.label.slice(0,60)}» (obligatoria para Atención / No conforme).`);
 }
 if(Array.isArray(src.customSections)){
  for(const s of src.customSections.slice(0,importLimits.maxSections)){const title=clean(s?.title,200),content=clean(s?.content,importLimits.maxText);if(!title||!content)continue;
   const hit=r.customSections.find(x=>canon(x.title)===canon(title));
   if(hit)hit.content=content;else if(r.customSections.length<importLimits.maxSections)r.customSections.push({id:uid(),title,content,required:false});filled++;}
 }
 if(Array.isArray(src.findings)){
  for(const f of src.findings.slice(0,importLimits.maxFindings)){const title=clean(f?.title,200),description=clean(f?.description,2000),recommendation=clean(f?.recommendation,2000);if(!title||!description||!recommendation){if(title)warnings.push(`Hallazgo incompleto omitido: «${title.slice(0,60)}».`);continue;}
   const findingStatus=['Pendiente','En curso','Resuelto'].find(x=>canon(x)===canon(f.status))||'Pendiente',resolution=findingStatus==='Resuelto'?clean(f.resolution,2000):'',priority=priorities.find(x=>canon(x)===canon(f.priority))||'Media',due=/^\d{4}-\d{2}-\d{2}$/.test(String(f.dueDate||''))?f.dueDate:'';
   r.findings.push({id:uid(),title,description,priority,recommendation,owner:clean(f.owner,200),dueDate:due,status:findingStatus==='Resuelto'&&!resolution?'Pendiente':findingStatus,resolution,equipmentTag:r.equipment.assetTag||'',photoIds:[]});filled++;}
 }
 const captions=Array.isArray(src.photoCaptions)?src.photoCaptions.slice(0,importLimits.maxCaptions).map(c=>clean(c,240)):[];
 if(!filled)throw new Error('El JSON no trae contenido de informe que pueda usar. Revisa que sea la estructura de la plantilla.');
 r.history=[...r.history,{at:new Date().toISOString(),action:'Borrador importado desde un texto generado con Claude; pendiente de revisión humana'}];
 return {report:r,captions,warnings,filled};
}
