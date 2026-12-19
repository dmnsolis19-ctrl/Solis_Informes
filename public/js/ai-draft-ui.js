// Asistente "Armar informe con IA": contexto + fotos → borrador → revisión bloque por bloque.
import {escapeHtml as e,safeImage} from './domain.js';
import {draftLimits,planSteps,applyStep} from './ai-draft.js';
import {api,syncState} from './sync.js';
let session=null;
export const aiDraftButton=r=>r.status==='Borrador'?'<button class="btn ai-btn small" data-action="ai-draft-open">Armar con IA</button>':'';
// Reduce la foto antes de enviarla: menos datos móviles y menos costo de análisis.
export function shrinkPhoto(dataUrl,max=768){
 return new Promise(resolve=>{const img=new Image();img.onload=()=>{try{const k=Math.min(1,max/Math.max(img.width,img.height)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(img.width*k));c.height=Math.max(1,Math.round(img.height*k));c.getContext('2d').drawImage(img,0,0,c.width,c.height);resolve(c.toDataURL('image/jpeg',.7));}catch{resolve('');}};img.onerror=()=>resolve('');img.src=dataUrl;});
}
function intro(ctx){
 const r=ctx.state.report,n=(r.photos||[]).filter(p=>safeImage(p.dataUrl)).length,used=Math.min(n,draftLimits.maxPhotos);
 ctx.modal('Armar el informe con IA',`<p class="muted">Cuéntale a la IA qué pasó, como se lo contarías a un colega. Ella propone el texto del informe y tú lo revisas <b>bloque por bloque</b>; nada se incorpora sin tu confirmación.</p><label class="field"><span>Contexto del trabajo</span><textarea id="ai-notes" rows="9" maxlength="${draftLimits.maxContext}" placeholder="Qué problema había, qué hiciste, qué probaste, qué resultado obtuviste, qué queda pendiente…">${e(session?.notes||'')}</textarea></label><label class="check"><input type="checkbox" id="ai-photos" ${n?'checked':'disabled'}> Incluir las fotografías de Evidencias (${n?`se analizan ${used} de ${n}`:'aún no hay fotos agregadas'})</label><p class="muted">Las lecturas que ya registraste en Mediciones y el checklist también se usan. La IA no inventa valores: si falta un dato, te lo pregunta.</p><div class="modal-actions"><button class="btn secondary" data-action="close-modal">Cancelar</button><button class="btn ai-btn" data-action="ai-draft-run">Generar borrador</button></div>`);
}
function stepView(ctx){
 const {steps,index}=session,step=steps[index];
 if(!step)return finish(ctx);
 const head=`<p class="eyebrow">Bloque ${index+1} de ${steps.length}</p><h3>${e(step.label)}</h3>`;
 let body;
 if(step.kind==='captions')body=`<p class="muted">Se aplican a las fotos; las que ya tienen descripción solo se cambian si eliges «Reemplazar».</p>${step.captions.map(c=>`<label class="field"><span>${e((ctx.state.report.photos.findIndex(p=>p.id===c.id)+1)?'Foto '+(ctx.state.report.photos.findIndex(p=>p.id===c.id)+1):'Foto')}${c.current?' · ya tiene descripción':''}</span><input data-ai-caption="${e(c.id)}" maxlength="${draftLimits.maxCaption}" value="${e(c.text)}"></label>`).join('')}`;
 else body=`${step.current?`<details class="muted"><summary>Texto actual del informe</summary><p>${e(step.current).replaceAll('\n','<br>')}</p></details>`:''}<label class="field"><span>Propuesta de la IA · edítala si hace falta</span><textarea id="ai-step-text" rows="10">${e(step.text)}</textarea></label>`;
 const hasCurrent=step.kind==='captions'?step.captions.some(c=>c.current):Boolean(step.current?.trim());
 ctx.modal('Revisar propuesta de la IA',`${head}${body}<div class="modal-actions"><button class="text-btn" data-action="ai-step-skip">Omitir este bloque</button>${hasCurrent&&step.kind!=='captions'?'<button class="btn secondary" data-action="ai-step-use" data-mode="append">Agregar al final</button>':''}<button class="btn primary" data-action="ai-step-use" data-mode="replace">${hasCurrent?'Reemplazar y continuar':'Usar y continuar'}</button></div>`,{wide:true});
}
function finish(ctx){
 const n=session.applied;session=null;
 ctx.modal('Borrador listo',`<p>${n?`Incorporaste ${n} bloque${n===1?'':'s'} al informe.`:'No incorporaste ningún bloque.'} Revisa el informe completo antes de enviarlo a revisión: la IA puede equivocarse.</p><div class="modal-actions"><button class="btn primary" data-action="close-modal">Cerrar</button></div>`);
 ctx.render();
}
export async function handleAiDraftAction(button,ctx){
 const a=button.dataset.action;if(!a.startsWith('ai-draft')&&!a.startsWith('ai-step'))return false;
 const r=ctx.state.report;
 if(a==='ai-draft-open'){
  if(!navigator.onLine||!syncState.user)throw new Error('Conéctate e inicia sesión para armar el informe con IA.');
  await ctx.persist();session={notes:session?.notes||''};intro(ctx);return true;
 }
 if(a==='ai-draft-run'){
  const notes=document.querySelector('#ai-notes').value.trim();if(notes.length<20)throw new Error('Cuéntale a la IA qué pasó: escribe al menos una o dos frases.');
  const withPhotos=document.querySelector('#ai-photos')?.checked;session={notes};button.disabled=true;button.textContent='Preparando…';
  document.querySelector('.modal-body').insertAdjacentHTML('beforeend','<p class="muted" role="status">La IA está leyendo tus datos y fotografías. Puede tardar un minuto.</p>');
  try{
   const photos=[];if(withPhotos)for(const p of (r.photos||[]).filter(p=>safeImage(p.dataUrl)).slice(0,draftLimits.maxPhotos)){const small=await shrinkPhoto(p.dataUrl);if(small&&small.length<=700000)photos.push({id:p.id,dataUrl:small});}
   const result=await api('/api/ai/draft',{companyId:r.companyId,template:r.template,title:r.title,notes,photos,sectionTitles:(r.customSections||[]).map(s=>s.title),report:{customerCompany:r.customerCompany,site:r.site,serviceDate:r.serviceDate,equipment:r.equipment,measurements:r.measurements,checklist:r.checklist,findings:r.findings}});
   const steps=planSteps(r,result.draft);if(!steps.length)throw new Error('La IA no propuso texto nuevo. Agrega más contexto e inténtalo de nuevo.');
   session={notes,steps,index:0,applied:0,questions:result.draft.questions||[],warnings:result.warnings||[]};
   const extra=[...session.warnings,...(session.questions.length?['La IA necesita saber:',...session.questions.map(q=>'• '+q)]:[])];
   if(extra.length){ctx.modal('Antes de revisar',`<p>${extra.map(x=>e(x)).join('<br>')}</p><p class="muted">Puedes cerrar este aviso, completar esos datos y volver a generar, o seguir con lo propuesto.</p><div class="modal-actions"><button class="btn secondary" data-action="ai-draft-open">Volver al contexto</button><button class="btn primary" data-action="ai-step-start">Revisar propuestas</button></div>`);}else stepView(ctx);
  }catch(error){session={notes};intro(ctx);throw error;}
  return true;
 }
 if(!session?.steps)return true;
 if(a==='ai-step-start'){stepView(ctx);return true;}
 if(a==='ai-step-skip'){session.index++;stepView(ctx);return true;}
 if(a==='ai-step-use'){
  const step=session.steps[session.index];let value;
  if(step.kind==='captions'){value={};document.querySelectorAll('[data-ai-caption]').forEach(i=>{value[i.dataset.aiCaption]=i.value;});}else value=document.querySelector('#ai-step-text').value;
  ctx.state.report=applyStep(ctx.state.report,step,value,button.dataset.mode||'replace');ctx.markDirty();await ctx.persist();session.applied++;session.index++;stepView(ctx);return true;
 }
 return false;
}
