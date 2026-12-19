// Informe armado con IA: bloques de revisión, lectura segura de la respuesta y aplicación al informe.
// La IA solo propone: nada se incorpora sin que una persona lo confirme bloque por bloque.
export const draftFields=[
 {key:'objective',label:'Objetivo'},{key:'scope',label:'Alcance'},{key:'initialCondition',label:'Condición inicial'},
 {key:'workPerformed',label:'Actividades / pruebas realizadas'},{key:'diagnosis',label:'Diagnóstico'},
 {key:'conclusions',label:'Conclusiones'},{key:'recommendations',label:'Recomendaciones'}
];
export const draftLimits={maxPhotos:8,maxText:6000,maxCaption:240,maxQuestions:8,maxContext:8000};
const clean=(v,max)=>typeof v==='string'?v.replace(/\r/g,'').replace(/<[^>]*>/g,'').trim().slice(0,max):'';
/** Extrae el primer objeto JSON de la respuesta del modelo y lo reduce a lo permitido. Nunca lanza. */
export function parseDraft(raw,{sectionTitles=[],photoIds=[]}={}){
 const out={fields:{},sections:{},captions:{},questions:[]};
 const text=String(raw||''),start=text.indexOf('{'),end=text.lastIndexOf('}');
 let data;try{data=start>=0&&end>start?JSON.parse(text.slice(start,end+1)):null;}catch{data=null;}
 if(!data||typeof data!=='object'||Array.isArray(data))return out;
 for(const {key} of draftFields){const v=clean(data[key],draftLimits.maxText);if(v)out.fields[key]=v;}
 if(data.sections&&typeof data.sections==='object'&&!Array.isArray(data.sections))for(const title of sectionTitles){const v=clean(data.sections[title],draftLimits.maxText);if(v)out.sections[title]=v;}
 if(data.captions&&typeof data.captions==='object'&&!Array.isArray(data.captions))for(const id of photoIds){const v=clean(data.captions[id],draftLimits.maxCaption);if(v)out.captions[id]=v;}
 if(Array.isArray(data.questions))out.questions=data.questions.map(q=>clean(q,240)).filter(Boolean).slice(0,draftLimits.maxQuestions);
 return out;
}
/** Pasos de revisión, en el orden del informe: campos, secciones de la plantilla, descripciones de fotos. */
export function planSteps(report,draft){
 const steps=[];
 for(const {key,label} of draftFields)if(draft.fields?.[key])steps.push({kind:'field',key,label,text:draft.fields[key],current:report[key]||''});
 for(const s of report.customSections||[])if(draft.sections?.[s.title])steps.push({kind:'section',key:s.id,label:s.title,text:draft.sections[s.title],current:s.content||''});
 const captions=(report.photos||[]).filter(p=>draft.captions?.[p.id]).map(p=>({id:p.id,text:draft.captions[p.id],current:p.caption||''}));
 if(captions.length)steps.push({kind:'captions',key:'captions',label:'Descripción de las fotografías',captions});
 return steps;
}
/** Devuelve una copia del informe con el bloque aplicado. mode: 'replace' | 'append'. */
export function applyStep(report,step,value,mode='replace',at=new Date().toISOString()){
 if(report.status!=='Borrador')throw new Error('Devuelve el informe a Borrador para incorporar cambios.');
 const r=structuredClone(report),join=(cur,add)=>mode==='append'&&cur?.trim()?cur.trim()+'\n\n'+add:add;
 if(step.kind==='field'){const v=clean(value,draftLimits.maxText);if(!v)return r;r[step.key]=join(r[step.key],v);}
 else if(step.kind==='section'){const s=r.customSections.find(x=>x.id===step.key);if(!s)throw new Error('La sección ya no existe.');const v=clean(value,draftLimits.maxText);if(!v)return r;s.content=join(s.content,v);}
 else if(step.kind==='captions'){const map=value&&typeof value==='object'?value:{};for(const p of r.photos){const v=clean(map[p.id],draftLimits.maxCaption);if(v&&(mode==='replace'||!p.caption?.trim()))p.caption=v;}}
 else throw new Error('Bloque desconocido.');
 r.history=[...(r.history||[]),{at,action:`Texto sugerido por IA y revisado: ${step.label}`}];
 return r;
}
