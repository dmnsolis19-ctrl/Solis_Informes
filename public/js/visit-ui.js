// Visita guiada a terreno: de las fotos y la conversación con el cliente a un resumen confirmado y una propuesta en borrador.
// Todo se guarda en el propio levantamiento (informe «survey» en Borrador), así que se puede cerrar la app y seguir después.
import {escapeHtml as e,safeImage,uid,localDate,fmtDate,money} from './domain.js';
import {selectCustomer,selectSite,newCatalog} from './catalogs.js';
import {proposalFromSurvey} from './operations.js';
import {bindPad} from './signature-ui.js';
import {api,syncState} from './sync.js';
import {recordAudio,stopCapture,blobData} from './field-tools.js';
import {activePrices,lookupPrice,searchPrices,isStale,priceAge} from './pricing.js';
import {parseQuoteDraft,newQuoteDraft,claudeQuoteBrief,quoteLimits,acceptedItems} from './quote-draft.js';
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
  const body={cliente:stepClient,trabajo:stepJobs,fotos:stepPhotos,necesidad:stepNeed,datos:stepData,borrador:stepDraft,resumen:stepSummary,propuesta:stepProposal}[key](state,r,v);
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
  return `<h3>¿Qué necesita el cliente?</h3><p class="muted">Escribe, dicta con el micrófono del teclado o graba una nota de voz (hasta 3 minutos). Cuenta lo que pidió con tus palabras.</p><label class="field"><span>Lo que pidió el cliente</span><textarea class="visit-need" rows="9" maxlength="8000" data-visit="needs" placeholder="Ejemplo: cotización para un circuito de iluminación y una derivación a tablero nuevo.">${e(v.needs)}</textarea></label><section class="visit-audio"><h4>Notas de voz</h4><div class="visit-camera-row"><button class="btn secondary big" data-action="visit-rec-start">Grabar audio</button><button class="btn secondary big" data-action="visit-rec-stop">Detener</button><label class="btn secondary big">Cargar un audio<input type="file" accept="audio/*" hidden data-visit-audio></label></div><p id="visit-rec-status" class="muted" role="status"></p><div id="visit-audio"></div></section>`;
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
const statusBtns=(kind,id,st)=>`<div class="visit-choices"><button class="visit-choice small ${st==='aceptado'?'on':''}" data-action="visit-draft-status" data-kind="${kind}" data-id="${e(id)}" data-status="aceptado">Aceptar</button><button class="visit-choice small ${st==='descartado'?'on unknown':''}" data-action="visit-draft-status" data-kind="${kind}" data-id="${e(id)}" data-status="descartado">Descartar</button></div>`;
const cls=st=>st==='aceptado'?'ok':st==='descartado'?'off':'';
function priceInfo(state,i){
  const hit=i.code?lookupPrice(state.priceItems,i.code,state.companyId):null,today=localDate();
  if(!hit)return `<span class="pill amber">Por cotizar</span>${i.code?'':' <small class="muted">sin código de tu lista</small>'}`;
  return `<span class="pill green">${e(money(Number(hit.price)||0,state.companies?.find(c=>c.id===state.companyId)?.currency||'CLP'))}</span> <small class="muted">${e(hit.code)}${hit.priceDate?' · precio del '+e(fmtDate(hit.priceDate)):''}</small>${isStale(hit.priceDate,today)?` <span class="pill amber">hace ${priceAge(hit.priceDate,today)} días</span>`:''}`;
}
function stepDraft(state,r,v){
  const qd=v.quoteDraft,online=navigator.onLine&&Boolean(syncState.user),prices=activePrices(state.priceItems,state.companyId);
  const banner=v.aiRequested&&online?`<div class="visit-banner" role="status"><b>Volvió la conexión.</b> Pediste generar el borrador con IA. <button class="btn primary" data-action="visit-ai-run">Generar ahora</button> <button class="btn secondary" data-action="visit-ai-cancel">Ahora no</button></div>`:'';
  const gen=online?`<button class="btn primary big" data-action="visit-ai-run">${qd&&qd.engine==='cloudflare'?'Generar de nuevo con IA':'Generar borrador con IA'}</button>`:`<button class="btn secondary big" data-action="visit-ai-request">${v.aiRequested?'Pedido: se generará cuando haya conexión':'Se generará cuando haya conexión'}</button>`;
  const head=`<h3>Borrador de la cotización</h3><p class="muted">La IA propone alcance, exclusiones, partidas y preguntas pendientes. Tú aceptas, editas o descartas cada una. <b>Nunca escribe precios:</b> los pone tu lista por código; si no hay código, la partida queda «Por cotizar». Con ${prices.length} precios activos en tu lista.</p>${banner}<div class="visit-actions">${gen}<button class="btn secondary big" data-action="visit-claude-open">Armar con Claude (sin costo)</button><button class="btn secondary big" data-action="visit-draft-add">Agregar partida a mano</button></div>${v.aiRequested&&!online?'<p class="visit-warn">Sin conexión: cuando vuelva la señal te aviso y tú confirmas. No gasta IA por su cuenta.</p>':''}`;
  if(!qd)return head+'<p class="muted">Todavía no hay borrador. Puedes generarlo, armarlo con Claude o seguir a mano: el resumen y la propuesta funcionan igual.</p>';
  const txt=(label,key,b)=>b?`<section class="visit-draft-block ${cls(b.status)}"><label class="field"><span>${label}</span><textarea rows="5" data-visit="${key}" maxlength="4000">${e(b.text)}</textarea></label>${statusBtns(key==='dscope'?'scope':'exclusions','x',b.status)}</section>`:'';
  const items=qd.items.map(i=>`<article class="visit-draft-block ${cls(i.status)}"><div class="form-grid"><label class="field wide"><span>Descripción</span><input data-visit="ditem-desc:${e(i.id)}" value="${e(i.description)}" maxlength="300"></label><label class="field"><span>Cantidad</span><input data-visit="ditem-qty:${e(i.id)}" value="${e(i.quantity)}" inputmode="decimal" placeholder="Falta definir"></label><label class="field"><span>Unidad</span><input data-visit="ditem-unit:${e(i.id)}" value="${e(i.unit)}" maxlength="20"></label><label class="field wide"><span>Código de tu lista de precios</span><select data-visit-code="${e(i.id)}"><option value="">Sin código (queda «Por cotizar»)</option>${prices.slice(0,400).map(p=>`<option value="${e(p.code)}" ${p.code===i.code?'selected':''}>${e(p.name)} · ${e(p.code)}</option>`).join('')}</select></label></div><p>${priceInfo(state,i)}${i.quantity===''?' <span class="pill amber">Falta la cantidad</span>':''}</p>${statusBtns('item',i.id,i.status)}</article>`).join('');
  const qs=qd.questions.map(q=>`<article class="visit-draft-block ${cls(q.status)}"><label class="field"><span>Pregunta pendiente</span><input data-visit="dq:${e(q.id)}" value="${e(q.text)}" maxlength="240"></label>${statusBtns('question',q.id,q.status)}</article>`).join('');
  const done=acceptedItems(v).length;
  return `${head}<p class="muted">Origen: ${qd.engine==='cloudflare'?'IA de Cloudflare':qd.engine==='claude'?'Claude':'a mano'}${qd.at?' · '+e(new Date(qd.at).toLocaleString('es-CL',{dateStyle:'short',timeStyle:'short'})):''}. Aceptadas: ${done} partidas.</p>${qd.notes?.length?`<p class="visit-warn">${qd.notes.map(e).join(' ')}</p>`:''}${txt('Alcance propuesto','dscope',qd.scope)}${txt('Exclusiones propuestas','dexcl',qd.exclusions)}<h4>Partidas propuestas</h4>${items||'<p class="muted">Sin partidas.</p>'}<h4>Preguntas pendientes</h4>${qs||'<p class="muted">Sin preguntas.</p>'}`;
}
function stepSummary(state,r,v){
  const state2=confirmationState(r),pend=pendingItems(v),c=v.confirmation;
  const note=state2==='ok'?`<p class="visit-ok">Confirmado por ${e(c.name)} el ${e(new Date(c.at).toLocaleString('es-CL',{dateStyle:'short',timeStyle:'short'}))}.</p>`:state2==='stale'?`<p class="visit-warn"><b>Cambió algo después de la confirmación.</b> Muestra el resumen otra vez y pide una nueva firma.</p>`:'<p class="muted">Muéstrale este resumen al cliente para que confirme que se entendió bien.</p>';
  return `<h3>Resumen de la visita</h3>${note}${summaryHtml(r,v,{compact:true})}<div class="visit-actions"><button class="btn primary big" data-action="visit-confirm">${c?'Pedir nueva confirmación':'Confirmar con el cliente'}</button><button class="btn secondary big" data-action="visit-summary-print">Ver / imprimir resumen</button></div>${pend.length?'':'<p class="muted">No quedan datos pendientes.</p>'}`;
}
function stepProposal(state,r,v){
  const hint=emptyStateHint(v),n=acceptedItems(v).length,p=v.proposal,exists=p&&state.reports.some(x=>x.id===p.id&&!x._sync?.deleted);
  const warn=confirmationState(r)==='ok'?'':'<p class="visit-warn">El cliente aún no confirmó el resumen. Puedes crear la propuesta igual.</p>';
  return `<h3>Propuesta</h3><p class="muted">Se crea una propuesta en Borrador con el cliente, el alcance, las fotos elegidas y ${n?`las ${n} partidas que aceptaste (con el precio de tu lista; las que no tienen código quedan «Por cotizar»)`:'una partida «Por cotizar» por cada trabajo'}. Tú revisas todo antes de enviar.</p>${warn}${hint?`<p class="visit-warn">${e(hint)}</p>`:''}${exists?`<p class="visit-ok">Ya creaste la propuesta <b>${e(p.folio)}</b>.</p><button class="btn primary big" data-action="open" data-id="${e(p.id)}">Abrir la propuesta</button>`:`<button class="btn primary big" data-action="visit-make-proposal" ${hint?'disabled':''}>Crear propuesta</button>`}`;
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
function refresh(ctx,{top=false}={}){const root=document.querySelector('#visit-root');if(root){root.innerHTML=visitBody(ctx.state);if(top)window.scrollTo(0,0);afterVisitRender(ctx);}else ctx.render();}
const stepKey=ctx=>VISIT_STEPS[ctx.state.report?.fieldVisit?.step]?.[0];
/** Después de dibujar la pantalla: las notas de voz viven aparte (solo en este dispositivo) y se cargan al final. */
export function afterVisitRender(ctx){if(ctx.state.view==='visit'&&stepKey(ctx)==='necesidad')void renderAudio(ctx);}
export function handleVisitOnline(ctx){if(ctx.state.view==='visit'&&isVisit(ctx.state.report))refresh(ctx);}

// ---------- Notas de voz (solo en este dispositivo; se transcriben cuando tú lo confirmas) ----------
const audioKey=id=>'visitAudio:'+id;
const audioList=async ctx=>(await ctx.db.meta(audioKey(ctx.state.report.id),[]))||[];
let audioChain=Promise.resolve();
const putAudio=(ctx,list)=>{const id=ctx.state.report.id;audioChain=audioChain.then(()=>ctx.db.setMeta(audioKey(id),list));return audioChain;};
const canTranscribe=()=>navigator.onLine&&Boolean(syncState.user);
async function renderAudio(ctx){
  const box=document.querySelector('#visit-audio');if(!box)return;
  const list=await audioList(ctx),waiting=list.filter(a=>a.audio&&!a.text);
  box.innerHTML=(waiting.length&&canTranscribe()?`<div class="visit-banner" role="status"><b>Hay ${waiting.length} ${waiting.length===1?'audio':'audios'} por transcribir.</b> <button class="btn primary" data-action="visit-tr-run" data-id="all">Transcribir ahora</button></div>`:'')+
  (list.map((a,i)=>`<article class="visit-draft-block" data-audio="${e(a.id)}"><p><b>Nota ${i+1}</b> <small class="muted">${e(new Date(a.at).toLocaleString('es-CL',{dateStyle:'short',timeStyle:'short'}))}</small></p>${a.audio?`<audio controls src="${e(a.audio)}"></audio>`:'<p class="muted">Audio borrado; queda el texto.</p>'}${a.text?`<label class="field"><span>Texto transcrito (revísalo antes de usarlo)</span><textarea rows="4" data-visit="atext:${e(a.id)}" maxlength="6000">${e(a.text)}</textarea></label><div class="visit-choices"><button class="btn primary" data-action="visit-tr-use" data-id="${e(a.id)}" ${a.used?'disabled':''}>${a.used?'Ya está en el texto':'Agregar al texto de la necesidad'}</button></div>${a.audio&&a.keep===null?`<p class="visit-warn">¿Qué hago con el audio? <button class="btn secondary" data-action="visit-tr-keep" data-id="${e(a.id)}" data-keep="1">Conservarlo</button> <button class="btn secondary" data-action="visit-tr-keep" data-id="${e(a.id)}" data-keep="0">Borrarlo</button></p>`:''}`:a.audio?(canTranscribe()?`<button class="btn secondary" data-action="visit-tr-run" data-id="${e(a.id)}">Transcribir</button>`:'<p class="muted">Se transcribirá cuando haya conexión; yo te aviso y tú confirmas.</p>'):''}<button class="btn danger-ghost" data-action="visit-tr-remove" data-id="${e(a.id)}">Quitar nota</button></article>`).join('')||'<p class="muted">Aún no hay notas de voz.</p>');
}
async function addAudio(ctx,audio){
  cur(ctx);const list=await audioList(ctx);if(list.length>=6)throw new Error('Llegaste al máximo de 6 notas de voz en esta visita.');
  list.push({id:uid(),audio,at:new Date().toISOString(),text:'',keep:null,used:false});await putAudio(ctx,list);await renderAudio(ctx);
  const st=document.querySelector('#visit-rec-status');if(st)st.textContent=canTranscribe()?'Nota guardada en la tablet. Pulsa «Transcribir» cuando quieras.':'Nota guardada en la tablet. Se transcribirá cuando haya conexión.';
}
async function transcribe(ctx,ids){
  if(!canTranscribe())throw new Error('Conecta internet e inicia sesión para transcribir. El audio queda guardado.');
  const r=cur(ctx);let list=await audioList(ctx),done=0;
  for(const a of list.filter(x=>x.audio&&!x.text&&(ids==='all'||x.id===ids))){
    ctx.toast('Transcribiendo… puede tardar un poco.');
    const res=await api('/api/transcribe',{companyId:r.companyId,audio:a.audio});a.text=String(res.text||'').trim()||'(No se entendió el audio. Graba de nuevo o escribe el texto.)';done++;
    list=list.map(x=>x.id===a.id?a:x);await putAudio(ctx,list);
  }
  await renderAudio(ctx);if(done)ctx.toast('Revisa el texto antes de usarlo.');
}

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
function quoteInput(ctx){
  const {state}=ctx,r=state.report,v=r.fieldVisit,rows=answerRows(v),words=[...new Set((v.needs+' '+v.jobTypes.join(' ')).toLowerCase().split(/[^a-záéíóúñ0-9]+/).filter(w=>w.length>3))];
  const codes=activePrices(state.priceItems,state.companyId).map(p=>({p,score:words.filter(w=>`${p.name} ${p.category}`.toLowerCase().includes(w)).length})).sort((a,b)=>b.score-a.score||a.p.name.localeCompare(b.p.name,'es')).slice(0,quoteLimits.maxCodes).map(x=>({code:x.p.code,description:x.p.name,unit:x.p.unit,category:x.p.category}));
  return {customer:r.customerCompany,site:r.site,needs:v.needs,jobs:v.jobTypes.map(id=>jobType(id)?.label||id),answers:rows.flatMap(g=>g.items.filter(i=>i.known).map(i=>({label:`${g.title} · ${i.label}`,value:formatAnswer(i),origin:i.origin}))),unknown:pendingItems(v),ric:v.ric.map(p=>({label:p.label,state:p.state})),codes};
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
      await ctx.persist();const company=ctx.company(),folio=await ctx.db.nextFolio('PR'),proposal=proposalFromSurvey(r,company,folio,ctx.state.priceItems.filter(x=>x.companyId===r.companyId),localDate());
      const saved=await ctx.db.saveEntity('reports',proposal);v.proposal={id:saved.id,folio:saved.folio};ctx.markDirty();await ctx.persist();await ctx.reload();
      ctx.toast('Propuesta creada en Borrador. Revisa las partidas y ponles precio.');await ctx.openReport(saved.id);ctx.state.tab=4;ctx.render();
    }finally{button.disabled=false;}
    return true;
  }
  if(a==='visit-rec-start'){const st=document.querySelector('#visit-rec-status');if(st)st.textContent='Grabando… se detiene sola a los 3 minutos.';await recordAudio(audio=>{void addAudio(ctx,audio).catch(err=>ctx.toast(err.message,true));},err=>{if(st)st.textContent='';ctx.toast(err.message,true);});return true;}
  if(a==='visit-rec-stop'){stopCapture();return true;}
  if(a==='visit-tr-run'){button.disabled=true;try{await transcribe(ctx,button.dataset.id);}finally{button.disabled=false;}return true;}
  if(a==='visit-tr-use'){const list=await audioList(ctx),n=list.find(x=>x.id===button.dataset.id);if(!n?.text)return true;v.needs=[v.needs.trim(),n.text.trim()].filter(Boolean).join('\n').slice(0,8000);n.used=true;await putAudio(ctx,list);ctx.markDirty();refresh(ctx);return true;}
  if(a==='visit-tr-keep'){const list=await audioList(ctx),n=list.find(x=>x.id===button.dataset.id);if(n){if(button.dataset.keep==='1')n.keep=true;else{n.audio='';n.keep=false;}await putAudio(ctx,list);await renderAudio(ctx);}return true;}
  if(a==='visit-tr-remove'){if(!window.confirm('¿Quitar esta nota de voz?'))return true;await putAudio(ctx,(await audioList(ctx)).filter(x=>x.id!==button.dataset.id));await renderAudio(ctx);return true;}
  if(a==='visit-ai-request'){v.aiRequested=!v.aiRequested;ctx.markDirty();refresh(ctx);return true;}
  if(a==='visit-ai-cancel'){v.aiRequested=false;ctx.markDirty();refresh(ctx);return true;}
  if(a==='visit-ai-run'){
    if(!canTranscribe())throw new Error('Necesitas conexión e iniciar sesión para usar la IA. Puedes pedirla para cuando vuelva la señal.');
    if(!v.needs.trim()&&!Object.keys(v.answers).length)throw new Error('Cuenta primero qué necesita el cliente.');
    if(acceptedItems(v).length&&!window.confirm('Ya aceptaste partidas. Generar de nuevo reemplaza el borrador. ¿Continuar?'))return true;
    button.disabled=true;ctx.toast('Generando borrador… puede tardar un minuto.');
    try{
      const input=quoteInput(ctx),photos=pickedPhotos(r,v).filter(p=>String(p.dataUrl).startsWith('data:image/')&&String(p.dataUrl).length<=700000).slice(0,quoteLimits.maxPhotos).map(p=>({id:p.id,dataUrl:p.dataUrl}));
      const res=await api('/api/ai/quote',{companyId:r.companyId,input,photos}),parsed=parseQuoteDraft(JSON.stringify(res.draft||{}),{codes:input.codes});parsed.notes.push(...(res.warnings||[]).slice(0,3));
      if(!parsed.items.length&&!parsed.scope&&!parsed.exclusions&&!parsed.questions.length)throw new Error('La IA no devolvió un borrador utilizable. Prueba con más detalle.');
      v.quoteDraft=newQuoteDraft(parsed,'cloudflare');v.aiRequested=false;ctx.markDirty();await ctx.persist();refresh(ctx);ctx.toast('Borrador listo. Revisa y acepta o descarta cada parte.');
    }finally{button.disabled=false;}
    return true;
  }
  if(a==='visit-claude-open'){
    const input=quoteInput(ctx),brief=claudeQuoteBrief(input,pickedPhotos(r,v).length);
    ctx.modal('Armar con Claude (sin costo)',`<p class="muted">1) Copia este texto y pégalo en una conversación con Claude (adjunta las fotos si quieres). 2) Pega abajo la respuesta de Claude. Tus precios y costos no van en el texto: solo los códigos de tu lista.</p><textarea id="claude-brief" rows="8" readonly>${e(brief)}</textarea><div class="modal-actions"><button class="btn secondary" data-action="visit-claude-copy">Copiar texto</button></div><label class="field"><span>Respuesta de Claude</span><textarea id="claude-reply" rows="8" placeholder="Pega aquí la respuesta completa"></textarea></label><div class="modal-actions"><button class="btn secondary" data-action="close-modal">Cancelar</button><button class="btn primary" data-action="visit-claude-apply">Usar la respuesta</button></div>`,{wide:true});
    return true;
  }
  if(a==='visit-claude-copy'){const t=document.querySelector('#claude-brief');try{await navigator.clipboard.writeText(t.value);ctx.toast('Texto copiado.');}catch{t.select();ctx.toast('Selecciona y copia el texto.');}return true;}
  if(a==='visit-claude-apply'){
    const reply=document.querySelector('#claude-reply')?.value||'';if(reply.length>400000)throw new Error('La respuesta es demasiado larga.');
    const input=quoteInput(ctx),parsed=parseQuoteDraft(reply,{codes:input.codes});
    if(!parsed.items.length&&!parsed.scope&&!parsed.exclusions&&!parsed.questions.length)throw new Error('No encontré un borrador en esa respuesta. Pega el JSON completo que entregó Claude.');
    v.quoteDraft=newQuoteDraft(parsed,'claude');ctx.markDirty();await ctx.persist();ctx.closeModal();refresh(ctx);ctx.toast('Borrador cargado. Revisa y acepta o descarta cada parte.');return true;
  }
  if(a==='visit-draft-add'){const q=v.quoteDraft||(v.quoteDraft={scope:null,exclusions:null,items:[],questions:[],notes:[],at:new Date().toISOString(),engine:'manual'});if(q.items.length>=60)throw new Error('Llegaste al máximo de partidas.');q.items.push({id:uid(),description:'Nueva partida',quantity:'1',unit:'un',code:'',status:'aceptado'});ctx.markDirty();refresh(ctx);return true;}
  if(a==='visit-draft-status'){const q=v.quoteDraft;if(!q)return true;const {kind,id,status}=button.dataset;const target=kind==='scope'?q.scope:kind==='exclusions'?q.exclusions:kind==='item'?q.items.find(x=>x.id===id):q.questions.find(x=>x.id===id);if(target)target.status=target.status===status?'nuevo':status;ctx.markDirty();refresh(ctx);return true;}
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
  else if(spec==='dscope'||spec==='dexcl'){const b=spec==='dscope'?v.quoteDraft?.scope:v.quoteDraft?.exclusions;if(b)b.text=t.value;}
  else if(kind==='ditem-desc'||kind==='ditem-qty'||kind==='ditem-unit'){const i=v.quoteDraft?.items.find(x=>x.id===key);if(i){if(kind==='ditem-desc')i.description=t.value;else if(kind==='ditem-qty')i.quantity=t.value.replace(',','.').slice(0,20);else i.unit=t.value.slice(0,20);}}
  else if(kind==='dq'){const q=v.quoteDraft?.questions.find(x=>x.id===key);if(q)q.text=t.value;}
  else if(kind==='atext'){const id=key;void audioList(ctx).then(l=>{const n=l.find(x=>x.id===id);if(n){n.text=t.value;n.used=false;return putAudio(ctx,l);}});return true;}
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
  if(t.matches?.('[data-visit-code]')){
    const r=cur(ctx),i=r.fieldVisit.quoteDraft?.items.find(x=>x.id===t.dataset.visitCode),hit=t.value?lookupPrice(ctx.state.priceItems,t.value,r.companyId):null;
    if(i){i.code=hit?hit.code:'';if(hit&&(!i.unit||i.unit==='un'))i.unit=hit.unit||i.unit;}ctx.markDirty();refresh(ctx);return true;
  }
  if(t.matches?.('[data-visit-audio]')){
    const f=t.files?.[0];t.value='';if(!f)return true;if(f.size>4000000)throw new Error('El audio supera 4 MB. Usa una nota más corta.');
    await addAudio(ctx,await blobData(f));return true;
  }
  if(t.id==='visit-customer'){document.querySelectorAll('[data-new-customer]').forEach(el=>{el.hidden=Boolean(t.value);});return true;}
  return false;
}
