// Visita guiada a terreno: de las fotos y la conversación con el cliente a un resumen confirmado y una propuesta en borrador.
// Todo se guarda en el propio levantamiento (informe «survey» en Borrador), así que se puede cerrar la app y seguir después.
import {escapeHtml as e,safeImage,uid,localDate,fmtDate} from './domain.js';
import {selectCustomer,selectSite,newCatalog} from './catalogs.js';
import {proposalFromSurvey} from './operations.js';
import {bindPad} from './signature-ui.js';
import {ORIGINS,RIC_STATES,UNKNOWN,VISIT_STEPS,jobTypes,jobType,defaultRic,newFieldVisit,normalizeFieldVisit,answerRows,pendingItems,formatAnswer,summaryText,digest,confirmationState,pickedPhotos,emptyStateHint} from './visit-types.js';

const originLabel=v=>ORIGINS.find(o=>o[0]===v)?.[1]||'';
const MAX_PHOTOS=24;
const visitOf=r=>r?.fieldVisit||null;
const isVisit=r=>r?.template==='survey'&&Boolean(r.fieldVisit);

/** ¿Hay una visita en curso en esta empresa? Sirve para el aviso de la vista general. */
export function openVisits(state){return state.reports.filter(r=>r.companyId===state.companyId&&isVisit(r)&&r.status==='Borrador'&&!r._sync?.deleted&&!r.fieldVisit.finished&&!state.reports.some(o=>o.folio===r.folio&&(o.revision||0)>(r.revision||0))).sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt)));}

export function visitHome(state){
  const list=openVisits(state);
  return `<section class="panel visit-home" aria-labelledby="visit-home-title"><div class="panel-heading"><div><h2 id="visit-home-title">Visita a terreno</h2><p>Saca fotos, anota lo que necesita el cliente y sal con el resumen y la propuesta en borrador.</p></div><button class="btn primary big" data-action="visit-new">Nueva visita</button></div>${list.length?`<div class="visit-open-list"><b>Visitas en curso</b>${list.slice(0,4).map(r=>`<button class="visit-open" data-action="visit-open" data-id="${e(r.id)}"><span><b>${e(r.customerCompany||'Cliente por definir')}</b><small>${e(r.folio)} · ${e(visitStepName(r.fieldVisit.step))} · ${e(fmtDate(r.serviceDate))}</small></span><i>Continuar</i></button>`).join('')}</div>`:''}</section>`;
}
const visitStepName=i=>VISIT_STEPS[i]?.[1]||'Cliente';

export function visitView(state){
  const r=state.report;
  if(!isVisit(r))return `<section class="panel"><h2>No hay una visita abierta</h2><p class="muted">Inicia una visita nueva o continúa una en curso desde la vista general.</p><button class="btn primary" data-action="visit-new">Nueva visita</button></section>`;
  return `<section class="visit" id="visit-root">${visitBody(state)}</section>`;
}
function visitBody(state){
  const r=state.report,v=visitOf(r),step=v.step,[key]=VISIT_STEPS[step];
  const stepper=`<ol class="visit-steps" aria-label="Pasos de la visita">${VISIT_STEPS.map(([k,label],i)=>`<li><button class="visit-step ${i===step?'on':''} ${i<step?'done':''}" data-action="visit-step" data-step="${i}" ${i===step?'aria-current="step"':''}><b>${i+1}</b><span>${e(label)}</span></button></li>`).join('')}</ol>`;
  const body={cliente:stepClient,trabajo:stepJobs,fotos:stepPhotos,necesidad:stepNeed,datos:stepData,resumen:stepSummary,propuesta:stepProposal}[key](state,r,v);
  const last=step===VISIT_STEPS.length-1;
  return `<header class="visit-head"><div><span class="eyebrow">Folio ${e(r.folio)}</span><h2>${e(r.customerCompany||'Cliente por definir')}</h2></div><div class="visit-head-actions"><span class="muted" id="save-status">Guardado en este dispositivo</span><button class="btn secondary" data-action="visit-exit">Salir y seguir después</button></div></header>${stepper}<div class="visit-card">${body}</div><footer class="visit-nav"><button class="btn secondary big" data-action="visit-prev" ${step===0?'disabled':''}>Atrás</button>${last?`<button class="btn primary big" data-action="visit-finish">Terminar visita</button>`:`<button class="btn primary big" data-action="visit-next">Siguiente</button>`}</footer>`;
}

// ---------- Pasos ----------
function stepClient(state,r){
  const sites=state.sites.filter(s=>s.companyId===r.companyId&&(!r.customerRef||s.customerId===r.customerRef));
  return `<h3>¿Con quién estás?</h3><p class="muted">Estos datos pasan a la propuesta. Si el cliente es nuevo, basta con el nombre y un teléfono.</p><div class="form-grid"><label class="field wide"><span>Cliente</span><input data-visit="client:customerCompany" value="${e(r.customerCompany)}" autocomplete="off" inputmode="text"></label><label class="field"><span>Persona de contacto</span><input data-visit="client:customerName" value="${e(r.customerName)}" autocomplete="off"></label><label class="field"><span>Teléfono / WhatsApp</span><input data-visit="client:customerPhone" value="${e(r.customerPhone)}" inputmode="tel" autocomplete="off"></label><label class="field wide"><span>Instalación guardada (opcional)</span><select data-visit-site><option value="">Escribir el lugar a mano</option>${sites.map(s=>`<option value="${e(s.id)}" ${s.id===r.siteRef?'selected':''}>${e(s.name)}${s.city?' · '+e(s.city):''}</option>`).join('')}</select></label><label class="field wide"><span>Lugar de la visita</span><input data-visit="client:site" value="${e(r.site)}" autocomplete="off"></label></div>`;
}
function stepJobs(state,r,v){
  return `<h3>¿Qué trabajo hay que cotizar?</h3><p class="muted">Puedes elegir los dos. Según lo que elijas, te haré las preguntas que corresponden.</p><div class="visit-jobs">${jobTypes.map(t=>`<button class="visit-job ${v.jobTypes.includes(t.id)?'on':''}" data-action="visit-job" data-id="${t.id}" aria-pressed="${v.jobTypes.includes(t.id)}"><b>${e(t.label)}</b><small>${e(t.detail)}</small></button>`).join('')}</div>`;
}
function stepPhotos(state,r,v){
  const left=MAX_PHOTOS-r.photos.length,full=left<=0,near=left>0&&left<=4;
  return `<h3>Fotos de la visita</h3><p class="muted">${r.photos.length} de ${MAX_PHOTOS} fotos.${near?` <b>Te quedan ${left}.</b>`:''}${full?' <b>Llegaste al máximo.</b>':''} Marca con el dedo lo importante.</p><div class="visit-camera-row"><label class="btn primary big ${full?'disabled':''}">Tomar foto<input type="file" accept="image/*" capture="environment" hidden data-visit-photos ${full?'disabled':''}></label><label class="btn secondary big ${full?'disabled':''}">Elegir de la galería<input type="file" accept="image/png,image/jpeg,image/webp" multiple hidden data-visit-photos ${full?'disabled':''}></label></div><div class="visit-photos">${r.photos.map((p,i)=>`<figure class="visit-photo"><img src="${safeImage(p.dataUrl)}" alt="Foto ${i+1}"><figcaption><label class="field"><span>Qué muestra</span><input data-visit="photoCaption:${e(p.id)}" value="${e(p.caption)}" maxlength="240"></label><div class="visit-photo-actions"><button class="btn secondary" data-action="photo-annotate" data-index="${i}">Marcar</button><label class="check big"><input type="checkbox" data-visit-pick="${e(p.id)}" ${pickedPhotos(r,v).some(x=>x.id===p.id)?'checked':''}> Usar en la propuesta</label><button class="btn danger-ghost" data-action="visit-photo-remove" data-id="${e(p.id)}">Quitar</button></div></figcaption></figure>`).join('')||'<p class="muted">Aún no hay fotos.</p>'}</div>`;
}
function stepNeed(state,r,v){
  return `<h3>¿Qué necesita el cliente?</h3><p class="muted">Escribe o dicta con el micrófono del teclado de la tablet. Cuenta lo que pidió con tus palabras.</p><label class="field"><span>Lo que pidió el cliente</span><textarea class="visit-need" rows="9" maxlength="8000" data-visit="needs" placeholder="Ejemplo: cotización para un circuito de iluminación y una derivación a tablero nuevo.">${e(v.needs)}</textarea></label><p class="muted">La grabación de audio dentro de la visita llega en una próxima versión.</p>`;
}
function answerControl(q,a){
  const sel=a.origin!=='verificar'&&a.value!=='';
  if(q.kind==='choice')return `<div class="visit-choices">${q.options.map(o=>`<button class="visit-choice ${sel&&a.value===o?'on':''}" data-action="visit-choice" data-key="${q.key}" data-value="${e(o)}">${e(o)}</button>`).join('')}<button class="visit-choice unknown ${a.origin==='verificar'?'on':''}" data-action="visit-choice" data-key="${q.key}" data-value="${e(UNKNOWN)}">${e(UNKNOWN)}</button></div>`;
  const input=q.kind==='number'?`<input data-visit="answer:${q.key}" value="${e(a.origin==='verificar'?'':a.value)}" inputmode="decimal" autocomplete="off" aria-label="${e(q.label)}">${q.unit?`<span class="visit-unit">${e(q.unit)}</span>`:''}`:`<input data-visit="answer:${q.key}" value="${e(a.origin==='verificar'?'':a.value)}" placeholder="${e(q.hint||'')}" autocomplete="off" aria-label="${e(q.label)}">`;
  return `<div class="visit-input">${input}<button class="visit-choice unknown ${a.origin==='verificar'?'on':''}" data-action="visit-choice" data-key="${q.key}" data-value="${e(UNKNOWN)}">${e(UNKNOWN)}</button></div>`;
}
function originRow(q,a){
  if(a.value===''||a.origin==='verificar')return '';
  return `<div class="visit-origin" role="group" aria-label="Origen del dato">${ORIGINS.filter(o=>o[0]!=='verificar').map(([k,l])=>`<button class="chip ${(a.origin||'informado')===k?'on':''}" data-action="visit-origin" data-key="${q.key}" data-origin="${k}">${e(l)}</button>`).join('')}</div>`;
}
function stepData(state,r,v){
  if(!v.jobTypes.length)return `<h3>Datos que faltan</h3><p class="muted">Primero elige el tipo de trabajo.</p><button class="btn secondary big" data-action="visit-step" data-step="1">Elegir el trabajo</button>`;
  const groups=v.jobTypes.map(id=>jobType(id)).filter(Boolean).map(t=>`<section class="visit-group"><h4>${e(t.label)}</h4>${t.questions.map(q=>{const a=v.answers[q.key]||{value:'',origin:''};return `<div class="visit-q ${a.value===''&&a.origin!=='verificar'?'open':''}"><label>${e(q.label)}</label>${answerControl(q,a)}${originRow(q,a)}</div>`;}).join('')}</section>`).join('');
  return `<h3>Datos que faltan</h3><p class="muted">Responde lo que sepas. Cada dato guarda de dónde viene. Lo que no sepas, déjalo como «${e(UNKNOWN)}»: queda en la lista de pendientes.</p>${groups}${ricBlock(v)}`;
}
function ricBlock(v){
  return `<section class="visit-group"><h4>Lista de apoyo RIC</h4><p class="muted">Puntos para revisar en terreno. Es una ayuda tuya: completa la referencia (pliego o artículo) cuando la confirmes. La app no cita la norma.</p>${v.ric.map(p=>`<div class="visit-ric"><input class="visit-ric-label" data-visit="ricLabel:${e(p.id)}" value="${e(p.label)}" aria-label="Punto de verificación" maxlength="200"><div class="visit-choices">${RIC_STATES.map(s=>`<button class="visit-choice small ${p.state===s?'on':''}" data-action="visit-ric" data-id="${e(p.id)}" data-state="${e(s)}">${e(s)}</button>`).join('')}<button class="btn danger-ghost" data-action="visit-ric-remove" data-id="${e(p.id)}" aria-label="Quitar punto">Quitar</button></div><input data-visit="ricRef:${e(p.id)}" value="${e(p.ref)}" placeholder="Referencia (la completas tú)" maxlength="200" aria-label="Referencia"></div>`).join('')}<button class="btn secondary" data-action="visit-ric-add">Agregar punto</button></section>`;
}
function stepSummary(state,r,v){
  const state2=confirmationState(r),pend=pendingItems(v),c=v.confirmation;
  const note=state2==='ok'?`<p class="visit-ok">Confirmado por ${e(c.name)} el ${e(new Date(c.at).toLocaleString('es-CL',{dateStyle:'short',timeStyle:'short'}))}.</p>`:state2==='stale'?`<p class="visit-warn"><b>Cambió algo después de la confirmación.</b> Muestra el resumen otra vez y pide una nueva firma.</p>`:'<p class="muted">Muéstrale este resumen al cliente para que confirme que se entendió bien.</p>';
  return `<h3>Resumen de la visita</h3>${note}${summaryHtml(r,v,{compact:true})}<div class="visit-actions"><button class="btn primary big" data-action="visit-confirm">${c?'Pedir nueva confirmación':'Confirmar con el cliente'}</button><button class="btn secondary big" data-action="visit-summary-print">Ver / imprimir resumen</button></div>${pend.length?'':'<p class="muted">No quedan datos pendientes.</p>'}`;
}
function stepProposal(state,r,v){
  const hint=emptyStateHint(v),p=v.proposal,exists=p&&state.reports.some(x=>x.id===p.id&&!x._sync?.deleted);
  const warn=confirmationState(r)==='ok'?'':'<p class="visit-warn">El cliente aún no confirmó el resumen. Puedes crear la propuesta igual.</p>';
  return `<h3>Propuesta</h3><p class="muted">Se crea una propuesta en Borrador con el cliente, el alcance, las fotos elegidas y una partida «Por cotizar» por cada trabajo. Tú pones los precios y la revisas.</p>${warn}${hint?`<p class="visit-warn">${e(hint)}</p>`:''}${exists?`<p class="visit-ok">Ya creaste la propuesta <b>${e(p.folio)}</b>.</p><button class="btn primary big" data-action="open" data-id="${e(p.id)}">Abrir la propuesta</button>`:`<button class="btn primary big" data-action="visit-make-proposal" ${hint?'disabled':''}>Crear propuesta</button>`}`;
}

// ---------- Resumen (pantalla, confirmación e impresión) ----------
export function summaryHtml(r,v,{compact=false}={}){
  const rows=answerRows(v),pend=pendingItems(v),photos=pickedPhotos(r,v);
  return `<div class="visit-summary"><dl class="visit-facts"><div><dt>Cliente</dt><dd>${e(r.customerCompany||'—')}${r.customerName?' · '+e(r.customerName):''}</dd></div><div><dt>Lugar</dt><dd>${e(r.site||'—')}</dd></div><div><dt>Fecha</dt><dd>${e(fmtDate(r.serviceDate))}</dd></div><div><dt>Trabajos</dt><dd>${e(v.jobTypes.map(id=>jobType(id)?.label||id).join(' · ')||'—')}</dd></div></dl><h4>Lo que pidió el cliente</h4><p class="visit-need-text">${e(v.needs.trim()||'Sin detalle.').replace(/\n/g,'<br>')}</p>${rows.map(g=>`<h4>${e(g.title)}</h4><table class="visit-table"><tbody>${g.items.map(i=>`<tr class="${i.known?'':'unknown'}"><th scope="row">${e(i.label)}</th><td>${e(formatAnswer(i))}</td><td><span class="origin ${i.origin}">${i.estimated?'Estimado':e(originLabel(i.origin))}</span></td></tr>`).join('')}</tbody></table>`).join('')}${v.ric.length?`<h4>Lista de apoyo RIC</h4><table class="visit-table"><tbody>${v.ric.map(p=>`<tr><th scope="row">${e(p.label)}</th><td>${e(p.state)}</td><td>${e(p.ref)}</td></tr>`).join('')}</tbody></table>`:''}<h4>Pendiente por confirmar</h4>${pend.length?`<ul class="visit-pending">${pend.map(x=>`<li>${e(x)}</li>`).join('')}</ul>`:'<p>Nada pendiente.</p>'}${photos.length?`<h4>Fotografías</h4><div class="visit-thumbs">${photos.map((p,i)=>`<figure><img src="${safeImage(p.dataUrl)}" alt="Foto ${i+1}"><figcaption>${e(p.caption||'Foto '+(i+1))}</figcaption></figure>`).join('')}</div>`:''}${compact?'':''}</div>`;
}
const printStyles='body{font:14px/1.45 system-ui,sans-serif;color:#102a3a;margin:24px}h1{font-size:22px;margin:0}h4{margin:18px 0 6px;font-size:14px;text-transform:uppercase;letter-spacing:.04em}table{width:100%;border-collapse:collapse}th,td{border-bottom:1px solid #d6dee4;text-align:left;padding:5px 6px;vertical-align:top}th{font-weight:600;width:42%}.unknown td,.unknown th{color:#8a5a00}.visit-thumbs{display:flex;flex-wrap:wrap;gap:10px}figure{margin:0;width:150px}img{max-width:100%;border:1px solid #d6dee4}figcaption{font-size:12px}.sign img{height:70px}.facts div{margin:2px 0}.origin{font-size:12px;color:#456}';
export function visitSummaryDocument(r,v,company){
  const c=v.confirmation,stale=confirmationState(r)==='stale';
  return `<!doctype html><html lang="es"><meta charset="utf-8"><title>Resumen de la visita</title><style>${printStyles}</style><body><h1>${e(company?.tradeName||company?.name||'')}</h1><p>Resumen de la visita a terreno · ${e(r.folio)}</p>${summaryHtml(r,v)}<p>${c&&!stale?`<span class="sign"><b>Confirmado por el cliente:</b> ${e(c.name)} · ${e(new Date(c.at).toLocaleString('es-CL',{dateStyle:'short',timeStyle:'short'}))}<br><img src="${safeImage(c.signature)}" alt="Firma"></span>`:'Sin confirmación del cliente.'}</p><p style="font-size:12px;color:#456">Este resumen recoge lo conversado en terreno. Las partidas y precios van en la propuesta. Los datos estimados o por verificar no son un compromiso.</p></body></html>`;
}

// ---------- Acciones ----------
function refresh(ctx,{top=false}={}){const root=document.querySelector('#visit-root');if(root){root.innerHTML=visitBody(ctx.state);if(top)window.scrollTo(0,0);}else ctx.render();}
function cur(ctx){const r=ctx.state.report;if(!isVisit(r))throw new Error('Abre una visita para continuar.');if(r.status!=='Borrador')throw new Error('La visita ya no está en Borrador.');return r;}
function setStep(ctx,i){const r=cur(ctx);r.fieldVisit.step=Math.max(0,Math.min(VISIT_STEPS.length-1,i));ctx.markDirty();refresh(ctx,{top:true});}
async function openVisit(ctx,id){
  await ctx.persist();const r=await ctx.db.get('reports',id);if(!r||r._sync?.deleted||!r.fieldVisit)throw new Error('No se encontró la visita.');
  ctx.state.report=structuredClone(r);ctx.state.report.fieldVisit=normalizeFieldVisit(r.fieldVisit);ctx.state.companyId=r.companyId;ctx.state.view='visit';ctx.render();window.scrollTo(0,0);
}
function newVisitDialog(ctx){
  const {state}=ctx,customers=state.customers.filter(c=>c.companyId===state.companyId).sort((a,b)=>a.name.localeCompare(b.name,'es'));
  ctx.modal('Nueva visita',`<p class="muted">Elige un cliente guardado o crea uno nuevo con su nombre y teléfono.</p><div class="form-grid"><label class="field wide"><span>Cliente guardado</span><select id="visit-customer"><option value="">Cliente nuevo</option>${customers.map(c=>`<option value="${e(c.id)}">${e(c.name)}</option>`).join('')}</select></label><label class="field wide" data-new-customer><span>Nombre del cliente</span><input id="visit-new-name" autocomplete="off" maxlength="200"></label><label class="field wide" data-new-customer><span>Teléfono / WhatsApp</span><input id="visit-new-phone" inputmode="tel" autocomplete="off" maxlength="60"></label></div><div class="modal-actions"><button class="btn secondary" data-action="close-modal">Cancelar</button><button class="btn primary big" data-action="visit-create">Empezar visita</button></div>`);
}
async function createVisit(ctx){
  const {state}=ctx,companyId=state.companyId,company=ctx.company();let id=document.querySelector('#visit-customer')?.value||'',customer=state.customers.find(c=>c.id===id&&c.companyId===companyId);
  if(!customer){
    const name=document.querySelector('#visit-new-name')?.value.trim(),phone=document.querySelector('#visit-new-phone')?.value.trim()||'';
    if(!name)throw new Error('Escribe el nombre del cliente.');
    customer=Object.assign(newCatalog('customers',companyId),{name,phone});await ctx.db.saveEntity('customers',customer);
  }
  ctx.closeModal();
  const r=await ctx.createReport('survey');
  selectCustomer(r,customer);r.title='Visita a terreno · '+customer.name;r.fieldVisit=newFieldVisit();
  ctx.markDirty();await ctx.persist();await ctx.reload();
  state.view='visit';ctx.render();window.scrollTo(0,0);
}
const setAnswer=(v,key,value,origin)=>{v.answers[key]={value,origin};};
export async function handleVisitAction(button,ctx){
  const a=button.dataset.action;if(!a?.startsWith('visit-'))return false;
  if(a==='visit-new'){await ctx.persist();newVisitDialog(ctx);return true;}
  if(a==='visit-create'){button.disabled=true;try{await createVisit(ctx);}finally{button.disabled=false;}return true;}
  if(a==='visit-open'){ctx.closeModal();await openVisit(ctx,button.dataset.id);return true;}
  if(a==='visit-exit'){await ctx.persist();ctx.state.view='dashboard';ctx.render();window.scrollTo(0,0);ctx.toast('La visita queda guardada. Puedes continuarla desde la vista general.');return true;}
  if(a==='visit-step'){setStep(ctx,Number(button.dataset.step));return true;}
  if(a==='visit-next'){const r=cur(ctx);setStep(ctx,r.fieldVisit.step+1);return true;}
  if(a==='visit-prev'){const r=cur(ctx);setStep(ctx,r.fieldVisit.step-1);return true;}
  const r=cur(ctx),v=r.fieldVisit;
  if(a==='visit-job'){
    const id=button.dataset.id;
    if(v.jobTypes.includes(id)){v.jobTypes=v.jobTypes.filter(x=>x!==id);const keep=new Set(defaultRic(v.jobTypes).map(p=>p.id)),mine=new Set(defaultRic([id]).map(p=>p.id));v.ric=v.ric.filter(p=>keep.has(p.id)||!mine.has(p.id)||p.state!=='Por verificar'||p.ref);}
    else{v.jobTypes=[...v.jobTypes,id];for(const p of defaultRic([id]))if(!v.ric.some(x=>x.id===p.id))v.ric.push(p);}
    ctx.markDirty();refresh(ctx);return true;
  }
  if(a==='visit-choice'){const {key,value}=button.dataset;if(value===UNKNOWN)setAnswer(v,key,'','verificar');else setAnswer(v,key,value,v.answers[key]?.origin&&v.answers[key].origin!=='verificar'?v.answers[key].origin:'informado');ctx.markDirty();refresh(ctx);return true;}
  if(a==='visit-origin'){const {key,origin}=button.dataset,cur2=v.answers[key];if(cur2)setAnswer(v,key,cur2.value,origin);ctx.markDirty();refresh(ctx);return true;}
  if(a==='visit-ric'){const p=v.ric.find(x=>x.id===button.dataset.id);if(p)p.state=button.dataset.state;ctx.markDirty();refresh(ctx);return true;}
  if(a==='visit-ric-add'){if(v.ric.length>=40)throw new Error('Llegaste al máximo de puntos.');v.ric.push({id:'ric-'+uid().slice(0,8),label:'Nuevo punto',state:'Por verificar',ref:''});ctx.markDirty();refresh(ctx);return true;}
  if(a==='visit-ric-remove'){v.ric=v.ric.filter(x=>x.id!==button.dataset.id);ctx.markDirty();refresh(ctx);return true;}
  if(a==='visit-photo-remove'){if(!window.confirm('¿Quitar esta fotografía de la visita?'))return true;const id=button.dataset.id;r.photos=r.photos.filter(p=>p.id!==id);v.photoSkip=v.photoSkip.filter(x=>x!==id);ctx.markDirty();refresh(ctx);return true;}
  if(a==='visit-summary-print'){await ctx.persist();ctx.modal('Resumen de la visita',`<div class="preview-tools"><p>Se puede imprimir o guardar como PDF.</p><button class="btn primary" data-action="print-frame">Imprimir / Guardar como PDF</button></div><iframe id="report-preview" title="Resumen de la visita" sandbox="allow-same-origin allow-modals"></iframe>`,{wide:true});document.querySelector('#report-preview').srcdoc=visitSummaryDocument(r,v,ctx.company());return true;}
  if(a==='visit-confirm'){
    ctx.modal('Confirmación del cliente',`<p class="muted">El cliente revisó el resumen y confirma que refleja lo que se entendió. Los datos «Por verificar» siguen pendientes.</p><label class="field"><span>Nombre de quien confirma</span><input id="visit-confirm-name" maxlength="120" autocomplete="off" value="${e(v.confirmation?.name||r.customerName||'')}"></label><canvas id="visit-sign" class="signature-pad" width="900" height="300" aria-label="Firma del cliente"></canvas><div class="modal-actions"><button class="btn secondary" data-action="visit-sign-clear">Borrar firma</button><button class="btn secondary" data-action="close-modal">Cancelar</button><button class="btn primary big" data-action="visit-confirm-save">Confirmar</button></div>`);
    bindPad(document.querySelector('#visit-sign'));return true;
  }
  if(a==='visit-sign-clear'){const c=document.querySelector('#visit-sign');c?.getContext('2d').clearRect(0,0,c.width,c.height);if(c)c.dataset.drawn='';return true;}
  if(a==='visit-confirm-save'){
    const canvas=document.querySelector('#visit-sign'),name=document.querySelector('#visit-confirm-name')?.value.trim();
    if(!name)throw new Error('Escribe el nombre de quien confirma.');if(!canvas?.dataset.drawn)throw new Error('Pide al cliente que dibuje su firma.');
    v.confirmation={name,at:new Date().toISOString(),signature:canvas.toDataURL('image/png'),digest:digest(summaryText(r))};
    ctx.markDirty();await ctx.persist();ctx.closeModal();refresh(ctx);ctx.toast('Confirmación del cliente guardada.');return true;
  }
  if(a==='visit-make-proposal'){
    const hint=emptyStateHint(v);if(hint)throw new Error(hint);
    button.disabled=true;
    try{
      await ctx.persist();const company=ctx.company(),folio=await ctx.db.nextFolio('PR'),proposal=proposalFromSurvey(r,company,folio);
      const saved=await ctx.db.saveEntity('reports',proposal);v.proposal={id:saved.id,folio:saved.folio};ctx.markDirty();await ctx.persist();await ctx.reload();
      ctx.toast('Propuesta creada en Borrador. Revisa las partidas y ponles precio.');await ctx.openReport(saved.id);ctx.state.tab=4;ctx.render();
    }finally{button.disabled=false;}
    return true;
  }
  if(a==='visit-finish'){v.finished=true;ctx.markDirty();await ctx.persist();ctx.state.view='dashboard';ctx.render();window.scrollTo(0,0);ctx.toast('Visita terminada. Queda en tus informes como levantamiento.');return true;}
  return false;
}
/** Escritura en los campos: se guarda sin redibujar para no perder el cursor. */
export function handleVisitInput(event,ctx){
  const t=event.target,spec=t.dataset?.visit;if(!spec)return false;
  const r=ctx.state.report;if(!isVisit(r)||r.status!=='Borrador')return true;const v=r.fieldVisit,[kind,...rest]=spec.split(':'),key=rest.join(':');
  if(kind==='client'&&['customerCompany','customerName','customerPhone','site'].includes(key))r[key]=t.value;
  else if(spec==='needs')v.needs=t.value;
  else if(kind==='answer'){const prior=v.answers[key];if(t.value.trim()==='')v.answers[key]={value:'',origin:''};else v.answers[key]={value:t.value.slice(0,500),origin:prior&&prior.origin&&prior.origin!=='verificar'?prior.origin:'informado'};
   const box=t.closest('.visit-q'),q=jobTypes.flatMap(x=>x.questions).find(x=>x.key===key);if(box&&q){box.querySelector('.visit-origin')?.remove();box.querySelector('.visit-choice.unknown')?.classList.remove('on');box.querySelector('.visit-input')?.insertAdjacentHTML('afterend',originRow(q,v.answers[key]));box.classList.toggle('open',t.value.trim()==='');}}
  else if(kind==='ricLabel'){const p=v.ric.find(x=>x.id===key);if(p)p.label=t.value;}
  else if(kind==='ricRef'){const p=v.ric.find(x=>x.id===key);if(p)p.ref=t.value;}
  else if(kind==='photoCaption'){const p=r.photos.find(x=>x.id===key);if(p)p.caption=t.value;}
  ctx.markDirty();return true;
}
/** Fotos nuevas, selección de fotos para la propuesta e instalación guardada. */
export async function handleVisitChange(event,ctx){
  const t=event.target;
  if(t.matches?.('[data-visit-photos]')){
    const r=cur(ctx),files=[...t.files];t.value='';if(!files.length)return true;
    if(r.photos.length+files.length>MAX_PHOTOS)throw new Error(`Una visita admite hasta ${MAX_PHOTOS} fotos. Te quedan ${Math.max(0,MAX_PHOTOS-r.photos.length)}.`);
    ctx.toast('Preparando fotografías…');const {imageData,readPhotoMeta,defaultPhotoMeta}=ctx.photoTools,failed=[];
    for(const file of files){try{const meta=await readPhotoMeta(file,ctx.state.photoMeta||defaultPhotoMeta).catch(()=>({})),dataUrl=await imageData(file),id=uid();r.photos.push({id,dataUrl,caption:'',tag:'',...meta});ctx.markDirty();await ctx.persist();}catch(error){failed.push(error.message);}}
    refresh(ctx);if(failed.length)ctx.toast(failed[0],true);else{const left=MAX_PHOTOS-r.photos.length;ctx.toast(left<=4?`Foto guardada. Te quedan ${left}.`:'Foto guardada.');}
    return true;
  }
  if(t.matches?.('[data-visit-pick]')){
    const r=cur(ctx),v=r.fieldVisit,id=t.dataset.visitPick,skip=new Set(v.photoSkip);t.checked?skip.delete(id):skip.add(id);v.photoSkip=[...skip];ctx.markDirty();return true;
  }
  if(t.matches?.('[data-visit-site]')){
    const r=cur(ctx),site=ctx.state.sites.find(s=>s.id===t.value);
    if(site)selectSite(r,site,ctx.state.customers);else{r.siteRef='';}
    ctx.markDirty();refresh(ctx);return true;
  }
  if(t.id==='visit-customer'){document.querySelectorAll('[data-new-customer]').forEach(el=>{el.hidden=Boolean(t.value);});return true;}
  return false;
}
