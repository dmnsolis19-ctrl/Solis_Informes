// Panel y diálogo de firma para plantillas firmables (técnico responsable + cliente).
import {escapeHtml as e,safeImage} from './domain.js';
import {isSignable,canCaptureSignature,clientSigned,signatureProblem} from './signing.js';
import {queueWorkflow} from './sync.js';
const labels={technician:'Técnico responsable',client:'Cliente / representante'};
const stamp=at=>{const t=Date.parse(at);return Number.isFinite(t)?new Date(t).toLocaleString('es-CL',{timeZone:'America/Santiago',dateStyle:'short',timeStyle:'short'}):'';};
function card(r,party){
 const t=party==='technician',image=t?r.technicianSignature:r.clientSignature,name=t?r.technician:r.customerName,role=t?r.technicianRole:r.customerRole,at=t?r.technicianSignedAt:r.clientSignedAt,signed=Boolean(safeImage(image)),can=canCaptureSignature(r,party);
 const hint=signed?'Firmado':r.status==='Emitido'?'Sin firma':r.status==='Aprobado'?'Pendiente de firma':'Disponible cuando el informe esté Aprobado';
 const action=can?`<button class="btn ${signed?'secondary':'primary'} small" data-action="sign-open" data-party="${party}">${signed?'Volver a firmar':`Firmar como ${t?'técnico responsable':'cliente'}`}</button>`:'';
 return `<article class="signature-card signature-box" data-party="${party}"><div><b>${labels[party]}</b><span class="pill ${signed?'green':''}">${hint}</span></div>${signed?`<img class="signature-preview" src="${safeImage(image)}" alt="Firma de ${e(labels[party])}">`:'<div class="signature-empty">Sin firma</div>'}<dl class="signature-meta"><div><dt>Nombre</dt><dd>${e(name||'Por completar')}</dd></div><div><dt>Cargo / RUT</dt><dd>${e(role||'—')}</dd></div><div><dt>Fecha y hora</dt><dd>${e(signed?stamp(at)||'—':'—')}</dd></div></dl>${action}</article>`;
}
export function signaturePanel(r){
 if(!isSignable(r))return '';
 const note=r.status==='Emitido'?'Informe emitido y sellado. Las firmas ya no pueden modificarse; crea una nueva revisión para cambiar el contenido.':clientSigned(r)?'El cliente ya firmó. No se admiten más cambios de firma; solo falta emitir el documento o crear una nueva revisión.':r.status==='Aprobado'?'Recoge primero la firma del técnico y luego la del cliente. Al firmar el cliente, el informe queda protegido contra cambios.':'Las firmas se capturan cuando el informe está Aprobado, antes de emitirlo.';
 return `<section class="signature-panel"><h3>Firmas</h3><div class="signature-grid">${card(r,'technician')}${card(r,'client')}</div><p class="muted">${e(note)}</p></section>`;
}
export function bindPad(canvas){
 const ctx=canvas.getContext('2d');let drawing=false;canvas.dataset.drawn='';
 const point=ev=>{const box=canvas.getBoundingClientRect();return [(ev.clientX-box.left)*canvas.width/box.width,(ev.clientY-box.top)*canvas.height/box.height];};
 canvas.addEventListener('pointerdown',ev=>{drawing=true;canvas.setPointerCapture?.(ev.pointerId);ctx.beginPath();ctx.moveTo(...point(ev));ctx.lineWidth=3;ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle='#173b50';});
 canvas.addEventListener('pointermove',ev=>{if(!drawing)return;ctx.lineTo(...point(ev));ctx.stroke();canvas.dataset.drawn='1';});
 const end=()=>{drawing=false;};canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',end);
}
export function signDialog(party,ctx){
 const {state}=ctx,r=state.report;
 if(!canCaptureSignature(r,party))throw new Error(r.status==='Aprobado'?'El cliente ya firmó este informe.':'El informe debe estar Aprobado para firmarse.');
 const t=party==='technician';
 ctx.modal(`Firma · ${labels[party]}`,`<div class="form-grid"><label class="field"><span>Nombre completo</span><input id="sign-name" maxlength="120" autocomplete="off" value="${e(t?r.technician:r.customerName)}"></label><label class="field"><span>Cargo / RUT</span><input id="sign-role" maxlength="120" autocomplete="off" value="${e(t?r.technicianRole:r.customerRole)}"></label></div><p class="muted">Dibuja la firma con el dedo, lápiz táctil o mouse.</p><canvas id="sign-canvas" class="sign-canvas" width="760" height="260" aria-label="Zona de firma"></canvas><div class="modal-actions"><button class="text-btn" data-action="sign-clear-pad">Limpiar</button><button class="btn secondary" data-action="close-modal">Cancelar</button><button class="btn primary" data-action="sign-submit" data-party="${party}">Firmar documento</button></div>`);
 bindPad(document.querySelector('#sign-canvas'));
}
export async function handleSignatureAction(button,ctx){
 const a=button.dataset.action;
 if(a==='sign-open'){const pending=await ctx.db.meta('workflow:'+ctx.state.report.id);if(pending?.state==='pending')throw new Error('Hay una solicitud pendiente de sincronizar. Espera a que termine antes de firmar.');signDialog(button.dataset.party,ctx);return true;}
 if(a==='sign-clear-pad'){const c=document.querySelector('#sign-canvas');c?.getContext('2d').clearRect(0,0,c.width,c.height);if(c)c.dataset.drawn='';return true;}
 if(a==='sign-submit'){
  const party=button.dataset.party,canvas=document.querySelector('#sign-canvas'),name=document.querySelector('#sign-name').value.trim(),role=document.querySelector('#sign-role').value.trim();
  if(!canvas?.dataset.drawn)throw new Error('Dibuja la firma antes de continuar.');
  const signature=canvas.toDataURL('image/png'),problem=signatureProblem(ctx.state.report,party,{signature,name});if(problem)throw new Error(problem);
  await queueWorkflow(ctx.state.report,ctx.state.report.status,'sign','',{party,signature,name,role});
  ctx.closeModal();await ctx.reload();const saved=await ctx.db.get('reports',ctx.state.report.id);if(saved)ctx.state.report=saved;ctx.render();
  ctx.toast('Firma registrada. El servidor la validará y la agregará al informe.');return true;
 }
 return false;
}
