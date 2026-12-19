// Pantalla "Armar con Claude (sin costo)": copiar instrucciones → pegar respuesta → revisar el borrador.
import {escapeHtml as e,templates,templateOrder} from './domain.js';
import {claudeBrief,importClaudeReport,matchEquipment} from './claude-import.js';
export const claudeEntry=()=>`<section class="panel claude-entry"><div><span class="eyebrow">SIN COSTO</span><h3>Armar el informe con Claude</h3><p class="muted">Copia las instrucciones, pégalas en tu conversación con Claude junto con tus notas y fotos, y pega aquí su respuesta. Se crea un borrador que tú revisas.</p></div><button class="btn primary" data-action="claude-open">Armar con Claude</button></section>`;
const options=(selected)=>templateOrder.map(k=>`<option value="${e(k)}" ${k===selected?'selected':''}>${e(templates[k].label)}</option>`).join('');
const equipmentSelect=ctx=>{const list=(ctx.state.equipment||[]).filter(x=>x.companyId===ctx.company()?.id&&!x._sync?.deleted);
 return list.length?`<label class="field"><span>Equipo del catálogo</span><select id="claude-equipment"><option value="auto">Detectar por TAG o serie</option><option value="">No vincular a ningún equipo</option>${list.map(x=>`<option value="${e(x.id)}">${e([x.tag,x.name||x.type,x.brand].filter(Boolean).join(' · '))}</option>`).join('')}</select><small class="muted">Al vincularlo, el informe toma cliente e instalación del catálogo y aparece en la ficha pública del equipo cuando se emita.</small></label>`:'';};
export async function handleClaudeAction(button,ctx){
 const a=button.dataset.action;if(!a?.startsWith('claude-'))return false;
 if(a==='claude-open'){
  ctx.modal('Armar el informe con Claude',`<ol class="steps"><li><b>Elige la plantilla</b> y copia las instrucciones.</li><li><b>Pégalas en Claude</b> (claude.ai o la app), escribe lo que pasó y adjunta las fotos.</li><li><b>Pega aquí</b> la respuesta de Claude y crea el borrador. Después agrega las mismas fotos en Evidencias, en el mismo orden.</li></ol><label class="field"><span>Plantilla</span><select id="claude-template">${options('general')}</select></label><div class="button-row"><button class="btn secondary" data-action="claude-copy">Copiar instrucciones para Claude</button></div>${equipmentSelect(ctx)}<label class="field"><span>Respuesta de Claude</span><textarea id="claude-text" rows="9" placeholder="Pega aquí el bloque JSON que te devolvió Claude"></textarea></label><div class="modal-actions"><button class="btn secondary" data-action="close-modal">Cancelar</button><button class="btn primary" data-action="claude-create">Crear borrador</button></div>`,{wide:true});
  return true;
 }
 if(a==='claude-copy'){
  const key=document.querySelector('#claude-template').value,text=claudeBrief(key,ctx.company());
  try{await navigator.clipboard.writeText(text);ctx.toast('Instrucciones copiadas. Pégalas en tu conversación con Claude.');}
  catch{const box=document.querySelector('#claude-text');box.value=text;box.select();ctx.toast('No se pudo copiar automáticamente: el texto quedó en el cuadro, cópialo y luego bórralo.',true);}
  return true;
 }
 if(a==='claude-create'){
  const key=document.querySelector('#claude-template').value,text=document.querySelector('#claude-text').value;
  const {report,captions,warnings}=importClaudeReport(text,{templateKey:key,company:ctx.company(),folio:''});
  const prefill=Object.fromEntries(Object.entries(report).filter(([k])=>!['id','folio','createdAt','updatedAt','companyId','companySnapshot','status','revision','parentId','schemaVersion','template','integrity','clientSignature','technicianSignature','clientSignedAt','technicianSignedAt'].includes(k)));
  const choice=document.querySelector('#claude-equipment')?.value??'';
  const list=(ctx.state.equipment||[]).filter(x=>x.companyId===ctx.company()?.id&&!x._sync?.deleted);
  const linked=choice==='auto'?matchEquipment(report,list):list.find(x=>x.id===choice)||null;
  const created=await ctx.createReport(key,null,linked?.id||'',prefill);
  if(created&&captions.length){ctx.state.pendingCaptions={reportId:created.id,list:[...captions]};ctx.state.tab=5;ctx.render();}
  ctx.toast(linked&&!warnings.length?`Borrador creado y vinculado al equipo ${linked.tag||linked.name}.`:warnings.length?`Borrador creado. Revisa ${warnings.length} aviso${warnings.length===1?'':'s'}: ${warnings[0]}`:'Borrador creado. Revísalo bloque por bloque antes de enviarlo a revisión.',Boolean(warnings.length));
  return true;
 }
 return false;
}
