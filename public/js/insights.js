// Cálculos puros para gestión industrial: horómetro, confiabilidad, contratos, repuestos, instrumentos, comparación de informes,
// metas, búsqueda global, primeros pasos y hojas de exportación. No tocan el DOM ni la red.
import {latestReports} from './operations.js';
import {fmtDate} from './domain.js';
const ISO=/^\d{4}-\d{2}-\d{2}$/,num=v=>{const n=Number(String(v??'').trim().replace(',','.'));return String(v??'').trim()!==''&&Number.isFinite(n)?n:null;};
const dayNum=iso=>Math.round(Date.UTC(+iso.slice(0,4),+iso.slice(5,7)-1,+iso.slice(8,10))/864e5);
export const isoOfDay=n=>new Date(n*864e5).toISOString().slice(0,10);
export const daysBetween=(a,b)=>dayNum(b)-dayNum(a);
export const addDaysIso=(iso,n)=>isoOfDay(dayNum(iso)+n);
export const canon=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
const emitted=reports=>latestReports(reports.filter(r=>!r._sync?.deleted&&r.status==='Emitido'&&ISO.test(r.serviceDate||'')));
const forEquipment=(reports,id)=>emitted(reports).filter(r=>r.equipmentRef===id).sort((a,b)=>b.serviceDate.localeCompare(a.serviceDate));

/** Próximo mantenimiento por horas de cada equipo (lectura del catálogo o del último informe emitido con horómetro). */
export function hourForecast(equipment,reports,today){
 const out=[];
 for(const q of equipment){if(q._sync?.deleted)continue;const list=forEquipment(reports,q.id),withHours=list.find(r=>num(r.schedule?.hourmeter)!==null),last=withHours;
  const interval=num(q.hourInterval)??num(last?.schedule?.interval)??null,avg=num(q.avgDailyHours)??num(last?.schedule?.avgDailyHours)??null;
  if(!interval||interval<=0)continue;
  const lastServiceHours=last?num(last.schedule.hourmeter):null,reading=num(q.hourmeter),readingDate=ISO.test(q.hourmeterDate||'')?q.hourmeterDate:'';
  if(lastServiceHours===null&&reading===null)continue;
  const base=lastServiceHours??reading,nextHours=Math.round((base+interval)*100)/100;
  let current=null,source='';
  if(reading!==null&&readingDate&&(!last||readingDate>=last.serviceDate)){current=reading+(avg?avg*Math.max(0,daysBetween(readingDate,today)):0);source='lectura del catálogo';}
  else if(last){current=lastServiceHours+(avg?avg*Math.max(0,daysBetween(last.serviceDate,today)):0);source='último informe';}
  else{current=reading+(avg&&readingDate?avg*Math.max(0,daysBetween(readingDate,today)):0);source='lectura del catálogo';}
  current=Math.round(current*10)/10;const remaining=Math.round((nextHours-current)*10)/10,daysLeft=avg>0?Math.ceil(remaining/avg):null,date=daysLeft!==null?addDaysIso(today,Math.max(daysLeft,0)):'';
  const state=remaining<=0?'Vencido':daysLeft!==null&&daysLeft<=30?'Próximo':remaining<=interval*0.1?'Próximo':'Al día';
  out.push({equipment:q,current,nextHours,remaining,daysLeft,date,interval,avg,state,source,lastServiceDate:last?.serviceDate||''});}
 return out.sort((a,b)=>({'Vencido':0,'Próximo':1,'Al día':2}[a.state]-({'Vencido':0,'Próximo':1,'Al día':2}[b.state]))||((a.daysLeft??1e9)-(b.daysLeft??1e9)));
}
const CORRECTIVE=/correctiv|emergencia|reparaci/i;
export const isCorrective=r=>CORRECTIVE.test(r.maintenanceType||'');
/** Indicadores de confiabilidad por equipo. `visits` son las visitas del Planner, `tasks` las acciones. */
export function reliability(equipment,reports,tasks,visits,today,days=365){
 const from=addDaysIso(today,-days),latest=emitted(reports);
 return equipment.filter(q=>!q._sync?.deleted).map(q=>{
  const all=latest.filter(r=>r.equipmentRef===q.id).sort((a,b)=>a.serviceDate.localeCompare(b.serviceDate)),inWindow=all.filter(r=>r.serviceDate>=from),corr=inWindow.filter(isCorrective);
  const gaps=[];for(let i=1;i<corr.length;i++)gaps.push(daysBetween(corr[i-1].serviceDate,corr[i].serviceDate));
  const mtbf=gaps.length?Math.round(gaps.reduce((a,b)=>a+b,0)/gaps.length):(corr.length===1?null:null);
  const closed=tasks.filter(t=>t.equipmentId===q.id&&t.status==='Resuelta'&&!t._sync?.deleted&&t.createdAt&&t.updatedAt),mttrDays=closed.length?Math.round(closed.reduce((s,t)=>s+Math.max(0,(Date.parse(t.updatedAt)-Date.parse(t.createdAt))/864e5),0)/closed.length*10)/10:null;
  const openTasks=tasks.filter(t=>t.equipmentId===q.id&&['Pendiente','En curso'].includes(t.status)&&!t._sync?.deleted),openFindings=(all.at(-1)?.findings||[]).filter(f=>f.status!=='Resuelto').length;
  const v=visits.filter(x=>x.equipmentId===q.id&&!x._sync?.deleted&&x.dueDate>=from&&x.dueDate<=today&&x.type!=='Plan de mantenimiento'),done=v.filter(x=>x.status==='Completada').length,overdue=v.filter(x=>['Planificada','En curso'].includes(x.status)).length,measured=done+overdue;
  const last=all.at(-1);
  return {equipment:q,services:inWindow.length,correctives:corr.length,preventives:inWindow.length-corr.length,mtbfDays:mtbf,mttrDays,openTasks:openTasks.length,openFindings,compliancePct:measured?Math.round(done/measured*100):null,lastServiceDate:last?.serviceDate||'',daysSinceService:last?daysBetween(last.serviceDate,today):null,risk:corr.length*3+overdue*2+openTasks.length+openFindings+(q.criticality==='A'?2:q.criticality==='B'?1:0)};
 }).sort((a,b)=>b.risk-a.risk||String(a.equipment.tag).localeCompare(String(b.equipment.tag)));
}
/** Semáforo contra una meta. higher=true si un valor más alto es mejor. */
export function tone(value,goal,higher=true){const v=num(value),g=num(goal);if(v===null||g===null)return 'none';if(higher)return v>=g?'ok':v>=g*0.9?'warn':'bad';return v<=g?'ok':v<=g*1.2?'warn':'bad';}
export const toneLabel={ok:'En meta',warn:'Cerca de la meta',bad:'Bajo la meta',none:'Sin meta'};

/** Estado de un contrato y cumplimiento de visitas del año contractual en curso. */
export function contractStatus(contract,reports,visits,today){
 const end=ISO.test(contract.endDate||'')?contract.endDate:'',start=ISO.test(contract.startDate||'')?contract.startDate:'';
 let state=contract.status==='Cancelado'?'Cancelado':end&&end<today?'Vencido':start&&start>today?'Por iniciar':'Vigente',daysLeft=end?daysBetween(today,end):null;
 if(state==='Vigente'&&daysLeft!==null&&daysLeft<=60)state='Por vencer';
 const yearStart=start&&today>=start?(()=>{let y=start;while(addDaysIso(y,365)<=today)y=addDaysIso(y,365);return y;})():addDaysIso(today,-365),yearEnd=addDaysIso(yearStart,364);
 const match=x=>x.customerId===contract.customerId&&(!contract.siteId||x.siteId===contract.siteId);
 const done=visits.filter(v=>match(v)&&v.status==='Completada'&&v.type!=='Plan de mantenimiento'&&v.dueDate>=yearStart&&v.dueDate<=yearEnd).length;
 const docs=emitted(reports).filter(r=>r.customerRef===contract.customerId&&(!contract.siteId||r.siteRef===contract.siteId)&&!isCorrective(r)&&r.serviceDate>=yearStart&&r.serviceDate<=yearEnd).length;
 const delivered=Math.max(done,docs),committed=num(contract.visitsPerYear);
 return {state,daysLeft,yearStart,yearEnd,delivered,committed,pct:committed?Math.min(100,Math.round(delivered/committed*100)):null,responseHours:num(contract.responseHours)};
}
/** Repuestos bajo el mínimo (o sin existencias). */
export const lowParts=parts=>parts.filter(p=>!p._sync?.deleted&&p.status!=='Descontinuado'&&num(p.minStock)!==null&&(num(p.stock)??0)<=num(p.minStock));
export function partMovements(part){try{const h=JSON.parse(part.history||'[]');return Array.isArray(h)?h:[];}catch{return [];}}
/** Registra una entrada, salida o ajuste. Devuelve una copia del repuesto; no deja existencias negativas. */
export function applyMovement(part,{type,qty,ref='',date,by=''}){
 const q=num(qty);if(!['Entrada','Salida','Ajuste'].includes(type))throw new Error('Tipo de movimiento inválido.');
 if(q===null||q<0||(type!=='Ajuste'&&q===0))throw new Error('Indica una cantidad válida.');
 const stock=num(part.stock)??0,next=type==='Entrada'?stock+q:type==='Salida'?stock-q:q;
 if(next<0)throw new Error('No hay existencias suficientes: quedan '+stock+'.');
 const history=[...partMovements(part),{date:ISO.test(date||'')?date:isoOfDay(Math.floor(Date.now()/864e5)),type,qty:q,stock:Math.round(next*1000)/1000,ref:String(ref).slice(0,120),by:String(by).slice(0,80)}].slice(-150);
 return {...part,stock:String(Math.round(next*1000)/1000),history:JSON.stringify(history)};
}
/** Estado de calibración de un instrumento. */
export function calibrationState(inst,today){
 if(inst.status==='Fuera de servicio')return {state:'Fuera de servicio',days:null};
 if(!ISO.test(inst.calibrationDue||''))return {state:'Sin fecha',days:null};
 const d=daysBetween(today,inst.calibrationDue);return {state:d<0?'Vencida':d<=30?'Por vencer':'Vigente',days:d};
}
/** Instrumentos que requieren atención (vencidos o por vencer). */
export const instrumentAlerts=(list,today)=>list.filter(i=>!i._sync?.deleted).map(i=>({inst:i,...calibrationState(i,today)})).filter(x=>['Vencida','Por vencer'].includes(x.state)).sort((a,b)=>a.days-b.days);
/** Instantánea de un instrumento para guardarla dentro del informe. */
export const instrumentSnapshot=i=>({instrumentId:i.id,name:i.name||'',code:i.code||'',serial:i.serial||'',calibrationDue:i.calibrationDue||''});

/** Compara dos informes del mismo equipo: mediciones, inspección y hallazgos. */
export function compareReports(before,after){
 const key=m=>canon(m.label)+'|'+canon(m.unit),prev=new Map((before.measurements||[]).map(m=>[key(m),m])),seen=new Set(),rows=[];
 for(const m of after.measurements||[]){const p=prev.get(key(m));seen.add(key(m));const a=num(p?.value),b=num(m.value),delta=a!==null&&b!==null?Math.round((b-a)*1000)/1000:null;rows.push({label:m.label,unit:m.unit,before:p?.value??'',after:m.value,delta,pct:delta!==null&&a?Math.round(delta/Math.abs(a)*1000)/10:null,isNew:!p});}
 for(const [k,p] of prev)if(!seen.has(k))rows.push({label:p.label,unit:p.unit,before:p.value,after:'',delta:null,pct:null,removed:true});
 const checkBefore=new Map((before.checklist||[]).map(c=>[canon(c.label),c.condition])),checks=(after.checklist||[]).filter(c=>c.condition&&checkBefore.has(canon(c.label))&&checkBefore.get(canon(c.label))!==c.condition).map(c=>({label:c.label,before:checkBefore.get(canon(c.label))||'—',after:c.condition}));
 const fb=new Map((before.findings||[]).map(f=>[canon(f.title),f])),fa=new Map((after.findings||[]).map(f=>[canon(f.title),f]));
 const findings={new:[...fa].filter(([k])=>!fb.has(k)).map(([,f])=>f),closed:[...fb].filter(([k,f])=>f.status!=='Resuelto'&&(!fa.has(k)||fa.get(k).status==='Resuelto')).map(([,f])=>f),persistent:[...fa].filter(([k,f])=>fb.has(k)&&f.status!=='Resuelto'&&fb.get(k).status!=='Resuelto').map(([,f])=>f)};
 return {measurements:rows,checks,findings,days:ISO.test(before.serviceDate)&&ISO.test(after.serviceDate)?daysBetween(before.serviceDate,after.serviceDate):null};
}

/** Jerarquía de activos: lista plana con nivel de sangría (principal → componentes). */
export function assetTree(equipment){
 const rows=equipment.filter(q=>!q._sync?.deleted),ids=new Set(rows.map(q=>q.id)),kids=new Map();
 for(const q of rows){const p=q.parentId&&ids.has(q.parentId)&&q.parentId!==q.id?q.parentId:'';(kids.get(p)||kids.set(p,[]).get(p)).push(q);}
 const out=[],seen=new Set(),walk=(parent,level)=>{for(const q of (kids.get(parent)||[]).sort((a,b)=>String(a.tag||a.name).localeCompare(String(b.tag||b.name)))){if(seen.has(q.id))continue;seen.add(q.id);out.push({equipment:q,level});walk(q.id,level+1);}};
 walk('',0);for(const q of rows)if(!seen.has(q.id)){seen.add(q.id);out.push({equipment:q,level:0});walk(q.id,1);}
 return out;
}
export const descendants=(equipment,id)=>{const out=new Set([id]);let grew=true;while(grew){grew=false;for(const q of equipment)if(q.parentId&&out.has(q.parentId)&&!out.has(q.id)){out.add(q.id);grew=true;}}out.delete(id);return out;};

/** Búsqueda global por folio, TAG, serie, cliente, hallazgo, repuesto, instrumento, contrato, etc. */
export function searchAll(state,query,limit=40){
 const needle=canon(query);if(needle.length<2)return [];const co=state.companyId,scope=k=>(state[k]||[]).filter(x=>x.companyId===co&&!x._sync?.deleted),out=[];
 const push=(group,label,detail,action,extra={})=>out.push({group,label,detail,action,...extra});
 const hit=(...vals)=>canon(vals.join(' ')).includes(needle);
 for(const r of scope('reports'))if(hit(r.folio,r.title,r.customerCompany,r.site,r.equipment?.assetTag,r.equipment?.serial,r.technician,r.workOrder))push('Informes',`${r.folio} · ${r.title}`,[r.status,r.customerCompany,r.serviceDate&&fmtDate(r.serviceDate)].filter(Boolean).join(' · '),'open',{id:r.id});
 for(const q of scope('equipment'))if(hit(q.tag,q.name,q.serial,q.model,q.brand,q.location))push('Equipos',`${q.tag?q.tag+' · ':''}${q.name}`,[q.brand,q.model,q.serial].filter(Boolean).join(' · ')||'Equipo','equipment',{id:q.id});
 for(const c of scope('customers'))if(hit(c.name,c.taxId,c.contact,c.email))push('Clientes',c.name,[c.taxId,c.contact].filter(Boolean).join(' · ')||'Cliente','customer',{id:c.id});
 for(const s of scope('sites'))if(hit(s.name,s.address,s.city))push('Instalaciones',s.name,[s.address,s.city].filter(Boolean).join(', ')||'Instalación','site',{id:s.id});
 for(const r of scope('reports'))for(const f of r.findings||[])if(f.status!=='Resuelto'&&hit(f.title,f.description,f.equipmentTag))push('Hallazgos abiertos',f.title,`${r.folio} · ${f.priority}`,'open',{id:r.id});
 for(const t of scope('tasks'))if(hit(t.name,t.owner,t.notes))push('Acciones',t.name,[t.status,t.owner,t.dueDate&&fmtDate(t.dueDate)].filter(Boolean).join(' · '),'nav',{view:'tasks'});
 for(const w of scope('workOrders'))if(w.type!=='Plan de mantenimiento'&&hit(w.name,w.owner,w.notes))push('Visitas y órdenes',w.name,[w.status,w.dueDate&&fmtDate(w.dueDate)].filter(Boolean).join(' · '),'nav',{view:w.planId?'planner':'workOrders'});
 for(const p of scope('parts'))if(hit(p.name,p.code,p.supplier,p.location))push('Repuestos',p.name,[p.code,'Existencias: '+(p.stock||0)].filter(Boolean).join(' · '),'nav',{view:'parts'});
 for(const i of scope('instruments'))if(hit(i.name,i.code,i.serial,i.certificate))push('Instrumentos',i.name,[i.code,i.calibrationDue&&'Calibración hasta '+fmtDate(i.calibrationDue)].filter(Boolean).join(' · '),'nav',{view:'instruments'});
 for(const c of scope('contracts'))if(hit(c.name,c.coverage))push('Contratos',c.name,[c.status,c.endDate&&'hasta '+fmtDate(c.endDate)].filter(Boolean).join(' · '),'nav',{view:'contracts'});
 return out.slice(0,limit);
}

/** Primeros pasos: cada paso se marca solo cuando ya hay datos. */
export function onboardingSteps(state){
 const co=state.companyId,c=(state.companies||[]).find(x=>x.id===co),mine=k=>(state[k]||[]).filter(x=>x.companyId===co&&!x._sync?.deleted);
 const brand=Boolean(c&&c.name&&c.name!=='Mi empresa'&&(c.phone||c.email)),reports=mine('reports');
 return [
  {id:'company',label:'Completa los datos y la marca de tu empresa',detail:'Razón social, teléfono o correo y logo salen en cada informe.',done:brand,view:'companies'},
  {id:'customer',label:'Registra tu primer cliente e instalación',detail:'Así los informes toman los datos solos.',done:mine('customers').length>0&&mine('sites').length>0,view:'directory'},
  {id:'equipment',label:'Agrega un equipo con su TAG',detail:'Cada equipo tiene su historial y su código QR.',done:mine('equipment').length>0,view:'equipment'},
  {id:'report',label:'Crea tu primer informe',detail:'Elige una plantilla o arma el informe con Claude.',done:reports.length>0,action:'new'},
  {id:'issue',label:'Emite un informe',detail:'Firma y emite para que quede en el historial del equipo.',done:reports.some(r=>r.status==='Emitido'),view:'reports'},
  {id:'plan',label:'Crea un plan de mantenimiento',detail:'El Planner genera las visitas y avisa lo vencido.',done:mine('workOrders').some(w=>w.type==='Plan de mantenimiento'),view:'planner'},
  {id:'team',label:'Conecta la sincronización',detail:'Inicia sesión para respaldar y compartir con tu equipo.',done:Boolean(state.signedIn),view:'sync'}];
}

/** Resumen de sincronización para el panel de estado. */
export function syncSummary(rows){
 const pending=[],conflicts=[],errors=[];
 for(const [kind,list] of Object.entries(rows))for(const r of list){const s=r._sync;if(!s)continue;if(s.conflict)conflicts.push({kind,r});else if(s.error)errors.push({kind,r,message:s.error});else if(s.dirty&&!s.deleted)pending.push({kind,r});}
 return {pending,conflicts,errors};
}

/** Hojas para exportar todo a Excel. */
export function exportSheets(state,today){
 const co=state.companyId,mine=k=>(state[k]||[]).filter(x=>x.companyId===co&&!x._sync?.deleted),name=(k,id)=>{const x=(state[k]||[]).find(y=>y.id===id);return x?(x.tag?x.tag+' · ':'')+(x.name||''):'';};
 const sheet=(title,head,rows)=>({name:title,rows:[head,...rows]});
 const all=mine("reports");
 const findings=[];for(const r of latestReports(all))for(const f of r.findings||[])findings.push([r.folio,r.serviceDate,r.customerCompany,f.equipmentTag||r.equipment?.assetTag||'',f.title,f.priority,f.status,f.owner,f.dueDate,f.description,f.recommendation,f.resolution]);
 const rel=reliability(mine('equipment'),all,mine('tasks'),mine('workOrders'),today);
 return [
  sheet('Equipos',['TAG','Nombre','Tipo','Marca','Modelo','Serie','Cliente','Instalación','Ubicación','Equipo superior','Criticidad','Horómetro (h)','Fecha lectura','Uso h/día','Mantención cada (h)'],mine('equipment').map(q=>[q.tag,q.name,q.type,q.brand,q.model,q.serial,name('customers',q.customerId),name('sites',q.siteId),q.location,name('equipment',q.parentId),q.criticality,q.hourmeter,q.hourmeterDate,q.avgDailyHours,q.hourInterval])),
  sheet('Informes',['Folio','Revisión','Título','Estado','Fecha de servicio','Cliente','Instalación','Equipo (TAG)','Tipo de mantención','Resultado','Responsable','Horómetro','Hallazgos','Emitido'],latestReports(all).map(r=>[r.folio,r.revision,r.title,r.status,r.serviceDate,r.customerCompany,r.site,r.equipment?.assetTag,r.maintenanceType,r.result,r.technician,r.schedule?.hourmeter,(r.findings||[]).length,r.issuedAt?.slice(0,10)||''])),
  sheet('Hallazgos',['Folio','Fecha','Cliente','Equipo (TAG)','Hallazgo','Prioridad','Estado','Responsable','Fecha objetivo','Descripción','Recomendación','Resolución'],findings),
  sheet('Visitas',['Visita','Fecha programada','Estado','Equipo','Cliente','Responsable','Prioridad','Llegada','Salida','Notas'],mine('workOrders').filter(w=>w.type!=='Plan de mantenimiento').map(w=>[w.name,w.dueDate,w.status,name('equipment',w.equipmentId),name('customers',w.customerId),w.owner,w.priority,w.arrivalAt,w.departureAt,w.notes])),
  sheet('Planes',['Plan','Equipo','Cada (días)','Fecha ancla','Estado','Responsable'],mine('workOrders').filter(w=>w.type==='Plan de mantenimiento').map(w=>[w.name,name('equipment',w.equipmentId),w.intervalDays,w.anchorDate||w.dueDate,w.planState||'Activo',w.owner])),
  sheet('Acciones',['Acción','Equipo','Estado','Prioridad','Responsable','Fecha objetivo','Resolución'],mine('tasks').map(t=>[t.name,name('equipment',t.equipmentId),t.status,t.priority,t.owner,t.dueDate,t.resolution])),
  sheet('Repuestos',['Código','Repuesto','Unidad','Existencias','Mínimo','Bodega','Proveedor','Costo unitario','Estado'],mine('parts').map(p=>[p.code,p.name,p.unit,num(p.stock)??'',num(p.minStock)??'',p.location,p.supplier,num(p.cost)??'',p.status])),
  sheet('Instrumentos',['Código','Instrumento','Marca','Modelo','Serie','Última calibración','Próxima calibración','Certificado','Estado de calibración'],mine('instruments').map(i=>[i.code,i.name,i.brand,i.model,i.serial,i.calibrationDate,i.calibrationDue,i.certificate,calibrationState(i,today).state])),
  sheet('Contratos',['Contrato','Cliente','Instalación','Inicio','Término','Visitas por año','Respuesta (h)','Estado','Visitas entregadas'],mine('contracts').map(c=>{const s=contractStatus(c,all,mine('workOrders'),today);return [c.name,name('customers',c.customerId),name('sites',c.siteId),c.startDate,c.endDate,c.visitsPerYear,c.responseHours,s.state,s.delivered];})),
  sheet('Confiabilidad',['TAG','Equipo','Criticidad','Servicios (12 m)','Correctivos','Preventivos','MTBF (días)','Resolución media (días)','Cumplimiento plan %','Acciones abiertas','Hallazgos abiertos','Último servicio'],rel.map(x=>[x.equipment.tag,x.equipment.name,x.equipment.criticality,x.services,x.correctives,x.preventives,x.mtbfDays??'',x.mttrDays??'',x.compliancePct??'',x.openTasks,x.openFindings,x.lastServiceDate]))];
}
