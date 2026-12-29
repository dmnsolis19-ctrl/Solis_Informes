// Pantalla «Agenda»: citas rápidas de toda la empresa, disponibilidad por persona y respuesta a «¿tengo ocupado…?».
import {escapeHtml as e,localDate,fmtDate} from './domain.js';
import {newOperation,normalizeOperation} from './operations.js';
import {syncState,api,synchronize} from './sync.js';
import {visitCard} from './planner-ui.js';
import {entriesOf,dayState,nextFree,checkSlot,answerAvailability,describeAnswer,addDays,dayLabel,shortLabel,validDate,ownerKey,timeLabel,endLabel,minutesOf,durationLabel,STATUS_LABEL,DURATIONS,JOB_TYPES,DAY_MINUTES,isOpen} from './agenda.js';

const DAYS_SHOWN=[7,14,30];
const ui=state=>state.agenda||(state.agenda={scope:savedScope(),days:14,text:'',answer:null,opened:false});
function savedScope(){try{return localStorage.getItem('solis.agendaScope')||'all';}catch{return 'all';}}
const scoped=(state,k)=>(state[k]||[]).filter(x=>x.companyId===state.companyId&&!x._sync?.deleted);
const myKey=()=>syncState.user?.id||'';
const people=state=>(state.people||[]).filter(p=>p.role!=='client').map(p=>({id:p.id,name:p.name||p.email,email:p.email,role:p.role}));
const scopeKey=(state,scope)=>scope==='me'?(myKey()||'all'):scope;
const scopeName=(state,scope)=>scope==='all'?'toda la empresa':scope==='me'?'tú':people(state).find(p=>p.id===scope)?.name||scope;
let peopleFor='';
export async function ensureAgendaPeople(ctx){const key=ctx.state.companyId+'|'+(syncState.user?.id||'');if(!syncState.user||!navigator.onLine||key===peopleFor)return false;peopleFor=key;try{ctx.state.people=(await api('/api/people?companyId='+ctx.state.companyId)).users||[];}catch{ctx.state.people=ctx.state.people||[];}return true;}
// ---------- Avisos en el teléfono (push) ----------
const pushSupported=()=>'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
const keyBytes=text=>{const s=text.replace(/-/g,'+').replace(/_/g,'/');return Uint8Array.from(atob(s+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));};
let pushLoaded='';
export async function ensureAgendaPush(ctx){
  const key=(syncState.user?.id||'')+'|'+navigator.onLine;if(pushLoaded===key)return false;pushLoaded=key;const info={supported:pushSupported()};
  if(!syncState.user||!navigator.onLine){info.mode=syncState.user?'offline':'signedout';ctx.state.pushInfo=info;return true;}
  try{const r=await api('/api/push/status');Object.assign(info,{enabled:r.enabled,publicKey:r.publicKey,lead:r.leadMinutes,devices:r.devices});}catch{info.mode='error';}
  if(info.supported&&info.enabled){try{info.subscribed=!!(await (await navigator.serviceWorker.ready).pushManager.getSubscription());}catch{info.subscribed=false;}info.permission=Notification.permission;}
  ctx.state.pushInfo=info;return true;
}
function pushCard(state){
  const i=state.pushInfo;if(!i)return '';
  let text='',buttons='';
  if(i.mode==='signedout')return '';
  if(i.mode==='offline')text='Conéctate a internet para administrar los avisos de este dispositivo.';
  else if(i.mode==='error')text='No pude consultar los avisos. Intenta de nuevo más tarde.';
  else if(!i.enabled)text=['admin'].includes(syncState.user?.role)?'Los avisos todavía no están activados en el servidor. Las instrucciones están en ACTUALIZAR_v3.27.0.md (llaves VAPID).':'Los avisos todavía no están activados en el servidor. Pídele al administrador que los active.';
  else if(!i.supported)text='Este navegador no permite avisos. En iPhone, instala la app primero: Compartir → «Agregar a inicio», y ábrela desde el ícono.';
  else if(i.permission==='denied')text='Bloqueaste las notificaciones de este navegador. Actívalas en los ajustes del navegador o del teléfono y vuelve aquí.';
  else if(i.subscribed){text=`Los avisos están activos en este dispositivo: resumen de tus citas cada mañana${i.lead?` y un recordatorio ${i.lead} min antes de cada cita con hora`:''}.`;buttons='<button class="btn secondary small" data-action="agenda-push-test">Enviar aviso de prueba</button><button class="btn secondary small" data-action="agenda-push-off">Desactivar</button>';}
  else{text='Recibe un aviso en este dispositivo con tus citas del día y un recordatorio antes de cada una.';buttons='<button class="btn primary small" data-action="agenda-push-on">Activar avisos</button>';}
  return `<div class="agenda-push" role="region" aria-label="Avisos en este dispositivo"><p>${e(text)}</p>${buttons?`<div class="button-row">${buttons}</div>`:''}</div>`;
}
async function pushOn(ctx){
  const i=ctx.state.pushInfo;if(!i?.enabled||!pushSupported())throw new Error('Este dispositivo no puede recibir avisos.');
  const perm=await Notification.requestPermission();if(perm!=='granted'){i.permission=perm;ctx.render();throw new Error('No diste permiso para las notificaciones.');}
  const reg=await navigator.serviceWorker.ready;let sub=await reg.pushManager.getSubscription();
  if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyBytes(i.publicKey)});
  const j=sub.toJSON();await api('/api/push/subscribe',{endpoint:j.endpoint,keys:j.keys});i.subscribed=true;i.permission='granted';ctx.render();ctx.toast('Avisos activados en este dispositivo.');
}
async function pushOff(ctx){
  const reg=await navigator.serviceWorker.ready,sub=await reg.pushManager.getSubscription();
  if(sub){try{await api('/api/push/unsubscribe',{endpoint:sub.endpoint});}catch{}await sub.unsubscribe();}
  ctx.state.pushInfo.subscribed=false;ctx.render();ctx.toast('Avisos desactivados en este dispositivo.');
}
const canAssign=()=>['admin','supervisor'].includes(syncState.user?.role||'');

function selector(state,u){
  const opts=[['all','Toda la empresa'],...(myKey()?[['me','Solo yo']]:[]),...people(state).filter(p=>p.id!==myKey()).map(p=>[p.id,p.name])];
  return `<label class="field"><span>Ver agenda de</span><select data-agenda="scope">${opts.map(([v,l])=>`<option value="${e(v)}" ${v===u.scope?'selected':''}>${e(l)}</option>`).join('')}</select></label>`;
}
function dayBlock(state,list,date,today,visitsAll){
  const s=dayState(list,date),mine=s.items,pill=`<span class="pill ${s.status==='free'?'green':s.status==='full'?'red':'amber'}">${STATUS_LABEL[s.status]}</span>`;
  return `<section class="agenda-day" aria-label="${e(dayLabel(date))}"><header><h3>${e(dayLabel(date))}${date===today?' · hoy':''}</h3>${pill}<small class="muted">${s.status==='free'?'Sin citas':`${durationLabel(s.used)} ocupadas`}</small><button class="btn secondary small" data-action="agenda-new" data-date="${e(date)}">Agendar aquí</button></header>${mine.map(v=>visitCard(v,state,today)).join('')}</section>`;
}
export function agendaView(state){
  const u=ui(state),today=localDate(),key=scopeKey(state,u.scope),list=entriesOf(state.workOrders||[],state.companyId,key),ans=u.answer;
  const overdue=list.filter(v=>v.dueDate<today);
  const dates=Array.from({length:u.days},(_,i)=>addDays(today,i));
  const withItems=dates.filter(d=>list.some(v=>v.dueDate===d)),next=nextFree(list,today,{count:3});
  const answerBox=ans?`<div class="agenda-answer" role="status"><b>Respuesta</b><p>${e(describeAnswer(ans.data,ans.who)).replace(/\n/g,'<br>')}</p>${ans.data.suggestions.length?`<div class="button-row">${ans.data.suggestions.slice(0,4).map(d=>`<button class="btn secondary small" data-action="agenda-new" data-date="${e(d)}">Agendar el ${e(shortLabel(d))}</button>`).join('')}</div>`:''}</div>`:'';
  return `<section class="panel agenda-panel"><div class="panel-heading"><div><h2>Agenda</h2><p>Citas de ${e(scopeName(state,u.scope))}. Se guardan en este equipo y se sincronizan cuando hay conexión.</p></div><button class="btn primary big" data-action="agenda-new">Agendar</button></div>
  ${pushCard(state)}
  <form class="agenda-ask" data-agenda-form="ask" novalidate><label class="field wide"><span>Pregunta de disponibilidad</span><input id="agenda-ask" name="q" value="${e(u.text)}" placeholder="Ejemplo: ¿tengo ocupado el 7 y el 8?" autocomplete="off" maxlength="200"></label><button class="btn primary" data-action="agenda-ask" type="submit">Consultar</button></form>${answerBox}
  <div class="agenda-tools">${selector(state,u)}<div class="seg" role="group" aria-label="Días a mostrar">${DAYS_SHOWN.map(n=>`<button class="seg-btn" data-action="agenda-days" data-n="${n}" aria-pressed="${n===u.days}">${n} días</button>`).join('')}</div></div>
  ${next.length?`<p class="muted">Próximos días libres: ${next.map(s=>`<button class="link-btn" data-action="agenda-new" data-date="${e(s.date)}">${e(shortLabel(s.date))}</button>`).join(' · ')}</p>`:''}
  ${overdue.length?`<section class="agenda-day"><header><h3>Atrasadas</h3><span class="pill red">${overdue.length}</span></header>${overdue.map(v=>visitCard(v,state,today)).join('')}</section>`:''}
  ${withItems.length?withItems.map(d=>dayBlock(state,list,d,today)).join(''):`<p class="catalog-empty">No hay citas en los próximos ${u.days} días. Pulsa «Agendar» para crear la primera.</p>`}
  ${list.some(v=>v.dueDate>dates.at(-1))?`<button class="btn secondary" data-action="agenda-days" data-n="${Math.min(60,u.days*2)}">Ver más días</button>`:''}</section>`;
}

function newDialog(ctx,date=''){
  const {state}=ctx,today=localDate(),customers=scoped(state,'customers'),ppl=people(state),assign=canAssign()&&ppl.length;
  const first=date&&validDate(date)?date:nextFree(entriesOf(state.workOrders||[],state.companyId,scopeKey(state,ui(state).scope)),today,{count:1})[0]?.date||today;
  ctx.modal('Agendar',`<form id="agenda-form" novalidate class="form-grid">
  <label class="field"><span>Fecha</span><input type="date" name="dueDate" value="${e(first)}" required></label>
  <label class="field"><span>Hora de inicio (opcional)</span><input type="time" name="startTime"></label>
  <label class="field"><span>Duración estimada</span><select name="durationMinutes">${DURATIONS.map(([m,l])=>`<option value="${m}" ${m===120?'selected':''}>${l}</option>`).join('')}</select></label>
  <label class="field"><span>Tipo de trabajo</span><input name="jobType" list="agenda-jobs" placeholder="Elige o escribe" maxlength="120" autocomplete="off"><datalist id="agenda-jobs">${JOB_TYPES.map(j=>`<option value="${e(j)}">`).join('')}</datalist></label>
  <label class="field wide"><span>Cliente guardado</span><select name="customerId"><option value="">Otro (escribir nombre y teléfono)</option>${customers.map(c=>`<option value="${e(c.id)}" data-phone="${e(c.phone||'')}" data-address="${e(c.address||'')}">${e(c.name)}</option>`).join('')}</select></label>
  <label class="field"><span>Nombre del contacto</span><input name="contactName" maxlength="120" autocomplete="off"></label>
  <label class="field"><span>Teléfono</span><input name="contactPhone" inputmode="tel" maxlength="40" autocomplete="off"></label>
  <label class="field wide"><span>Lugar o dirección</span><input name="place" maxlength="300" autocomplete="off"></label>
  ${assign?`<label class="field wide"><span>Técnico responsable</span><select name="ownerId"><option value="">Sin técnico</option>${ppl.map(p=>`<option value="${e(p.id)}" ${p.id===myKey()?'selected':''}>${e(p.name)}</option>`).join('')}</select></label>`:''}
  <label class="field wide"><span>Descripción del trabajo</span><textarea name="scope" rows="3" maxlength="2000" placeholder="Qué pidió el cliente, detalles del trabajo, qué llevar…"></textarea></label>
  <p class="field wide agenda-hint" id="agenda-hint" role="status"></p></form>
  <div class="modal-actions"><button class="btn primary" data-action="agenda-save">Guardar cita</button><button class="btn secondary" data-action="close-modal">Cancelar</button></div>`,{wide:true});
  hint(ctx);
}
function formData(ctx){
  const form=document.querySelector('#agenda-form');if(!form)return null;const f=Object.fromEntries(new FormData(form)),{state}=ctx,cust=scoped(state,'customers').find(c=>c.id===f.customerId),ppl=people(state);
  const user=syncState.user,ownerId=f.ownerId!==undefined?f.ownerId:(user?.id||''),person=ppl.find(p=>p.id===ownerId),owner=person?.name||(ownerId&&ownerId===user?.id?user.email:'');
  const jobType=(f.jobType||'').trim(),who=cust?.name||(f.contactName||'').trim()||'Cliente',name=[jobType||'Visita',who].join(' · ').slice(0,200);
  return {name,dueDate:f.dueDate,startTime:f.startTime||'',durationMinutes:String(f.durationMinutes||''),jobType,customerId:f.customerId||'',contactName:(f.contactName||'').trim(),contactPhone:(f.contactPhone||'').trim(),place:(f.place||'').trim(),scope:(f.scope||'').trim(),ownerId,owner};
}
function hint(ctx){
  const box=document.querySelector('#agenda-hint'),d=formData(ctx);if(!box||!d)return;
  const r=checkSlot(ctx.state.workOrders||[],ctx.state.companyId,{...d,id:''}),msgs=[];
  if(r.overlaps.length)msgs.push(`Se cruza con ${r.overlaps.map(v=>`«${v.name}» (${timeLabel(v)}–${endLabel(v)})`).join(', ')}.`);
  if(r.full)msgs.push(`Ese día quedaría con más de ${durationLabel(DAY_MINUTES)} ocupadas.`);
  box.className='field wide agenda-hint'+(msgs.length?' warn':'');box.textContent=msgs.length?'Ojo: '+msgs.join(' '):'';
}
async function saveNew(ctx,button){
  const d=formData(ctx);if(!d)return;if(!validDate(d.dueDate))throw new Error('Elige una fecha válida.');
  if(!d.customerId&&!d.contactName)throw new Error('Indica el cliente: elige uno guardado o escribe el nombre del contacto.');
  const {state}=ctx,cust=scoped(state,'customers').find(c=>c.id===d.customerId);
  const row=Object.assign(newOperation('workOrders',state.companyId),{...d,agenda:'1',type:'Orden de trabajo',status:'Planificada',priority:'Media',reportTemplate:'general',contactPhone:d.contactPhone||cust?.phone||'',place:d.place||cust?.address||'',notes:'Agendada desde la Agenda.'});
  const rec=normalizeOperation('workOrders',row);button.disabled=true;
  try{await ctx.db.saveEntity('workOrders',rec);ctx.closeModal();await ctx.reload();ctx.render();ctx.toast(`Cita agendada para el ${fmtDate(rec.dueDate)}.`);void synchronize();}finally{button.disabled=false;}
}
function ask(ctx){
  const u=ui(ctx.state),input=document.querySelector('#agenda-ask'),text=(input?.value||u.text||'').trim();u.text=text;
  if(!text)throw new Error('Escribe qué días quieres consultar, por ejemplo: «el 7 y el 8».');
  const key=scopeKey(ctx.state,u.scope),data=answerAvailability(ctx.state.workOrders||[],ctx.state.companyId,text,localDate(),{scope:key,people:ctx.state.people||[]});
  u.answer={data,who:scopeName(ctx.state,u.scope)};ctx.render();
}
export async function handleAgendaAction(a,button,ctx){
  if(!a?.startsWith('agenda-'))return false;const u=ui(ctx.state);
  if(a==='agenda-new'){await ensureAgendaPeople(ctx);newDialog(ctx,button.dataset.date||'');return true;}
  if(a==='agenda-save'){await saveNew(ctx,button);return true;}
  if(a==='agenda-ask'){ask(ctx);return true;}
  if(a==='agenda-push-on'){button.disabled=true;try{await pushOn(ctx);}finally{button.disabled=false;}return true;}
  if(a==='agenda-push-off'){await pushOff(ctx);return true;}
  if(a==='agenda-push-test'){button.disabled=true;try{await api('/api/push/test',{});ctx.toast('Aviso enviado: debería llegar en unos segundos.');}finally{button.disabled=false;}return true;}
  if(a==='agenda-days'){u.days=Math.max(7,Math.min(60,Number(button.dataset.n)||14));ctx.render();return true;}
  return false;
}
export function handleAgendaInput(ev,ctx){
  const t=ev.target;
  if(t.closest?.('#agenda-form')){if(t.name==='customerId'){const o=t.selectedOptions[0],f=t.form;if(t.value){if(!f.elements.contactPhone.value)f.elements.contactPhone.value=o.dataset.phone||'';if(!f.elements.place.value)f.elements.place.value=o.dataset.address||'';}}hint(ctx);return true;}
  if(t.id==='agenda-ask'){ui(ctx.state).text=t.value;return true;}
  return false;
}
export function handleAgendaChange(ev,ctx){
  const t=ev.target;
  if(t.dataset?.agenda==='scope'){const u=ui(ctx.state);u.scope=t.value;u.answer=null;try{localStorage.setItem('solis.agendaScope',t.value);}catch{}ctx.render();return true;}
  return handleAgendaInput(ev,ctx);
}
export function handleAgendaSubmit(ev,ctx){
  if(ev.target?.dataset?.agendaForm==='ask'){ev.preventDefault();try{ask(ctx);}catch(error){ctx.toast(error.message,true);}return true;}
  return false;
}
/** Resumen de hoy y mañana para la Vista general. */
export function agendaHome(state){
  const today=localDate(),user=syncState.user,key=user?user.id:'all',list=entriesOf(state.workOrders||[],state.companyId,key),tomorrow=addDays(today,1);
  const t=list.filter(v=>v.dueDate===today),m=list.filter(v=>v.dueDate===tomorrow),late=list.filter(v=>v.dueDate<today);
  if(!t.length&&!m.length&&!late.length)return '';
  const row=v=>`<li>${timeLabel(v)?`<b>${e(timeLabel(v))}</b> `:''}${e(v.name)}${v.contactPhone?` · <a href="tel:${e(v.contactPhone.replace(/[^\d+]/g,''))}">${e(v.contactPhone)}</a>`:''}</li>`;
  return `<section class="panel agenda-home" aria-labelledby="agenda-home-title"><div class="panel-heading"><div><h2 id="agenda-home-title">${user?'Tu agenda':'Agenda'}</h2><p>${late.length?`${late.length} atrasada${late.length===1?'':'s'} · `:''}${t.length} para hoy · ${m.length} para mañana</p></div><button class="btn secondary" data-action="nav" data-view="agenda">Abrir agenda</button></div>${t.length?`<h3>Hoy</h3><ul class="agenda-list">${t.map(row).join('')}</ul>`:''}${m.length?`<h3>Mañana</h3><ul class="agenda-list">${m.map(row).join('')}</ul>`:''}</section>`;
}
