// Lista de precios en pantalla: importación con vista previa y buscador para agregar partidas a una propuesta.
import {escapeHtml as e,fmtDate,localDate,money} from './domain.js';
import {normalizeOperation,newOperation} from './operations.js';
import {rowsFromFile} from './xlsx.js';
import {synchronize} from './sync.js';
import {recordsFromRows,planPriceImport,searchPrices,itemFromPrice,isStale,priceAge} from './pricing.js';

let pending=null;
const currency=ctx=>ctx.company()?.currency||'CLP';
const mine=ctx=>ctx.state.priceItems.filter(p=>p.companyId===ctx.state.companyId);

function importDialog(ctx,file,res,plan){
  const rows=[...plan.create.slice(0,6).map(r=>`<tr><th scope="row" class="kpi-name">${e(r.code)}</th><td>${e(r.name)}</td><td>${e(money(Number(r.price),currency(ctx)))}</td><td><span class="pill green">Nuevo</span></td></tr>`),...plan.update.slice(0,6).map(u=>`<tr><th scope="row" class="kpi-name">${e(u.after.code)}</th><td>${e(u.after.name)}</td><td>${u.priceChanged?`${e(money(Number(u.before.price),currency(ctx)))} → ${e(money(Number(u.after.price),currency(ctx)))}`:e(money(Number(u.after.price),currency(ctx)))}</td><td><span class="pill amber">Se actualiza</span></td></tr>`)].join('');
  ctx.modal('Importar lista de precios',`<p><b>${plan.create.length}</b> nuevos · <b>${plan.update.length}</b> por actualizar · <b>${plan.same.length}</b> sin cambios${res.errors.length?` · <b>${res.errors.length}</b> con error`:''} en «${e(file.name)}».</p><p class="muted">Se compara por código. Si el precio cambia, la fecha del precio pasa a hoy. Las propuestas que ya creaste no cambian.</p>${rows?`<div class="kpi-wrap"><table class="kpi-table"><thead><tr><th scope="col" class="kpi-name">Código</th><th scope="col">Descripción</th><th scope="col">Precio de venta</th><th scope="col">Qué pasa</th></tr></thead><tbody>${rows}</tbody></table></div>`:''}${plan.create.length+plan.update.length>12?`<p class="muted">…y ${plan.create.length+plan.update.length-12} más.</p>`:''}${res.errors.length?`<details open><summary>Filas que no se importan</summary><ul>${res.errors.slice(0,8).map(x=>`<li>Fila ${x.line}: ${e(x.message)}</li>`).join('')}${res.errors.length>8?`<li>…y ${res.errors.length-8} más.</li>`:''}</ul></details>`:''}<div class="modal-actions"><button class="btn secondary" data-action="close-modal">Cancelar</button><button class="btn primary" data-action="price-import-apply" ${plan.create.length+plan.update.length?'':'disabled'}>Guardar ${plan.create.length+plan.update.length} precios</button></div>`);
}
function resultsHtml(ctx,q,today){
  const found=searchPrices(ctx.state.priceItems,q,ctx.state.companyId,25),cur=currency(ctx);
  if(!found.length)return `<p class="muted">${mine(ctx).length?'No encontré precios con eso. Prueba con otra palabra o el código.':'Tu lista está vacía. Impórtala desde Excel o CSV en «Lista de precios».'}</p>`;
  return found.map(p=>`<button class="price-hit" data-action="price-add" data-id="${e(p.id)}"><span><b>${e(p.name)}</b><small>${e(p.code)} · ${e(p.category)} · por ${e(p.unit||'un')}${p.priceDate?` · precio del ${e(fmtDate(p.priceDate))}`:''}</small></span><i>${e(money(Number(p.price)||0,cur))}${isStale(p.priceDate,today)?`<em class="pill amber">hace ${priceAge(p.priceDate,today)} días</em>`:''}</i></button>`).join('');
}
export async function handlePricingChange(event,ctx){
  const t=event.target;if(t.id!=='price-file'||!t.files?.[0])return false;
  const file=t.files[0];t.value='';
  if(file.size>5000000){ctx.toast('El archivo es demasiado grande (máximo 5 MB).',true);return true;}
  try{
    const rows=await rowsFromFile(file),res=recordsFromRows(rows,localDate());
    if(!res.records.length){ctx.toast(res.errors[0]?.message||'No encontré precios en el archivo.',true);return true;}
    const plan=planPriceImport(ctx.state.priceItems,res.records,ctx.state.companyId,localDate());pending={plan,companyId:ctx.state.companyId};importDialog(ctx,file,res,plan);
  }catch(error){ctx.toast(error.message||'No se pudo leer el archivo.',true);}
  return true;
}
export function handlePricingInput(event,ctx){
  if(event.target.id!=='price-q')return false;
  const box=document.querySelector('#price-results');if(box)box.innerHTML=resultsHtml(ctx,event.target.value,localDate());return true;
}
export async function handlePricingAction(button,ctx){
  const a=button.dataset.action;if(!a?.startsWith('price-'))return false;
  const {state}=ctx;
  if(a==='price-import-apply'){
    if(!pending||pending.companyId!==state.companyId)return true;button.disabled=true;
    try{
      const {plan}=pending;let saved=0;
      for(const r of plan.create){const rec=normalizeOperation('priceItems',{...newOperation('priceItems',state.companyId),code:r.code,name:r.name,unit:r.unit,category:r.category,cost:r.cost,price:r.price,supplier:r.supplier,priceDate:r.priceDate,status:r.status});await ctx.db.saveEntity('priceItems',rec);saved++;}
      for(const u of plan.update){const rec=normalizeOperation('priceItems',u.after);await ctx.db.saveEntity('priceItems',{...rec,_sync:u.before._sync});saved++;}
      pending=null;ctx.closeModal();await ctx.reload();ctx.render();ctx.toast(`${saved} precios guardados.`);void synchronize();
    }finally{button.disabled=false;}
    return true;
  }
  if(a==='price-pick'){
    const r=state.report;if(!r||r.status!=='Borrador'||r.template!=='proposal')throw new Error('Abre una propuesta en Borrador para agregar partidas.');
    ctx.modal('Agregar desde tu lista de precios',`<label class="field"><span>Buscar por descripción o código</span><input id="price-q" autocomplete="off" autofocus></label><div id="price-results" class="price-results">${resultsHtml(ctx,'',localDate())}</div><p class="muted">Se copia el precio de hoy. Si cambias la lista después, esta propuesta no cambia.</p>`);
    return true;
  }
  if(a==='price-add'){
    const r=state.report,p=state.priceItems.find(x=>x.id===button.dataset.id&&x.companyId===r?.companyId);
    if(!r||r.status!=='Borrador'||!p)throw new Error('No se pudo agregar el precio.');
    if(r.proposalItems.length>=300)throw new Error('La propuesta llegó al máximo de partidas.');
    r.proposalItems.push(itemFromPrice(p));ctx.markDirty();await ctx.persist();ctx.closeModal();ctx.render();ctx.toast('Partida agregada. Ajusta la cantidad.');return true;
  }
  return false;
}
