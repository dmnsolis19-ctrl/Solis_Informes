// Pantallas de gestión industrial: confiabilidad, horómetro, repuestos, instrumentos, contratos, comparación, ruta del día,
// importación y exportación a Excel, primeros pasos y estado de sincronización.
import {escapeHtml as e,fmtDate,localDate,uid,money} from './domain.js';
import {syncState,api} from './sync.js';
import {newCatalog} from './catalogs.js';
import * as I from './insights.js';
import {writeXlsx,rowsFromFile,measurementsFromRows} from './xlsx.js';
import {complianceStats} from './planner.js';
import {priceAge,isStale} from './pricing.js';
const mine=(state,k)=>(state[k]||[]).filter(x=>x.companyId===state.companyId&&!x._sync?.deleted);
const pill=(text,tone='neutral')=>`<span class="pill ${tone}">${e(text)}</span>`;
const company=state=>(state.companies||[]).find(c=>c.id===state.companyId)||{};
const visitsOf=state=>mine(state,'workOrders').filter(w=>w.planId&&w.type!=='Plan de mantenimiento');
const label=q=>q?(q.tag?q.tag+' · ':'')+q.name:'';
const XLSX_TYPE='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const toneClass={ok:'kpi-ok',warn:'kpi-near',bad:'kpi-warn',none:''};
const stateTone={'Vigente':'green','Al día':'green','Operativo':'green','Por vencer':'amber','Próximo':'amber','Por iniciar':'neutral','Vencida':'red','Vencido':'red','Cancelado':'neutral','Sin fecha':'neutral','Fuera de servicio':'red'};

/** Ubicación y hora de llegada/salida de una visita (opcional: si no hay permiso, solo se guarda la hora). */
export function captureLocation(timeout=6000){return new Promise(resolve=>{let done=false;const finish=v=>{if(!done){done=true;resolve(v);}};
 try{if(!navigator.geolocation)return finish('');navigator.geolocation.getCurrentPosition(p=>finish(`${p.coords.latitude.toFixed(6)},${p.coords.longitude.toFixed(6)},${Math.round(p.coords.accuracy||0)}`),()=>finish(''),{enableHighAccuracy:true,timeout,maximumAge:60000});}catch{finish('');}
 setTimeout(()=>finish(''),timeout+500);});}
export const mapUrl=geo=>{const [lat,lng]=String(geo||'').split(',');return lat&&lng?`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(lat+','+lng)}`:'';};
const clock=iso=>{const d=new Date(iso);return Number.isFinite(d.getTime())?d.toLocaleTimeString('es-CL',{hour:'2-digit',minute:'2-digit'}):'';};

// ---------- Vista general: alertas y primeros pasos ----------
const HIDE_KEY='solis.onboardingHidden';
const hidden=()=>{try{return localStorage.getItem(HIDE_KEY)==='1';}catch{return false;}};
export function industrialAlerts(state,today=localDate()){
 const calib=I.instrumentAlerts(mine(state,'instruments'),today),low=I.lowParts(mine(state,'parts')),visits=visitsOf(state),reports=mine(state,'reports');
 const contracts=mine(state,'contracts').map(c=>({c,...I.contractStatus(c,reports,visits,today)})).filter(x=>['Por vencer','Vencido'].includes(x.state)),
  hours=I.hourForecast(mine(state,'equipment'),reports,today).filter(x=>['Vencido','Próximo'].includes(x.state));
 return [
  calib.length&&{text:`${calib.length} ${calib.length===1?'calibración por atender':'calibraciones por atender'}`,view:'instruments',tone:calib.some(x=>x.state==='Vencida')?'red':'amber'},
  low.length&&{text:`${low.length} ${low.length===1?'repuesto bajo el mínimo':'repuestos bajo el mínimo'}`,view:'parts',tone:'red'},
  contracts.length&&{text:`${contracts.length} ${contracts.length===1?'contrato por vencer o vencido':'contratos por vencer o vencidos'}`,view:'contracts',tone:contracts.some(x=>x.state==='Vencido')?'red':'amber'},
  hours.length&&{text:`${hours.length} ${hours.length===1?'equipo próximo a mantención por horas':'equipos próximos a mantención por horas'}`,view:'reliability',tone:hours.some(x=>x.state==='Vencido')?'red':'amber'}].filter(Boolean);
}
export function industrialHome(state){
 if(syncState.user?.role==='client')return '';
 const today=localDate(),alerts=industrialAlerts(state,today),steps=I.onboardingSteps({...state,signedIn:Boolean(syncState.user)}),done=steps.filter(s=>s.done).length,complete=done===steps.length;
 const guide=complete||hidden()?(complete?'':`<p class="muted"><button class="text-btn" data-action="onboarding-show">Mostrar la guía de primeros pasos (${done} de ${steps.length})</button></p>`):`<section class="panel onboarding" aria-labelledby="onb-title"><div class="panel-heading"><div><h2 id="onb-title">Primeros pasos</h2><p>${done} de ${steps.length} listos. Cada paso se marca solo cuando ya tienes los datos.</p></div><button class="text-btn" data-action="onboarding-hide">Ocultar guía</button></div><div class="onb-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${steps.length}" aria-valuenow="${done}"><i style="width:${Math.round(done/steps.length*100)}%"></i></div><ol class="onb-steps">${steps.map(s=>`<li class="${s.done?'done':''}"><span class="onb-check" aria-hidden="true">${s.done?'✓':''}</span><div><b>${e(s.label)}</b><small>${e(s.detail)}</small></div>${s.done?'':`<button class="btn secondary small" data-action="onboarding-go" ${s.view?`data-view="${s.view}"`:''} ${s.action?`data-do="${s.action}"`:''}>Ir</button>`}</li>`).join('')}</ol></section>`;
 const strip=alerts.length?`<section class="alert-strip" aria-label="Avisos de gestión">${alerts.map(a=>`<button class="alert-chip ${a.tone}" data-action="nav" data-view="${a.view}">${e(a.text)}</button>`).join('')}</section>`:'';
 return strip+guide;
}

// ---------- Confiabilidad ----------
const fmtN=n=>n===null||n===undefined?'—':String(n).replace('.',',');
function kpiCard(labelText,value,note,tone='none'){return `<article class="kpi-card ${toneClass[tone]||''}"><h3 class="kpi-label">${e(labelText)}</h3><p class="kpi-value">${e(value)}</p><p class="kpi-note">${e(note)}</p></article>`;}
function hoursTableHtml(forecast){
return forecast.length?`<div class="kpi-wrap" role="region" aria-label="Mantenimiento por horómetro" tabindex="0"><table class="kpi-table"><thead><tr><th scope="col" class="kpi-name">Equipo</th><th scope="col">Horas hoy (est.)</th><th scope="col">Próxima mantención</th><th scope="col">Faltan</th><th scope="col">Fecha estimada</th><th scope="col">Estado</th><th scope="col"></th></tr></thead><tbody>${forecast.map(f=>`<tr><th scope="row" class="kpi-name" title="${e(label(f.equipment))}">${e(label(f.equipment))}</th><td>${fmtN(f.current)}</td><td>${fmtN(f.nextHours)} h</td><td>${f.remaining<=0?'0 h':fmtN(f.remaining)+' h'}</td><td>${f.date?e(fmtDate(f.date)):'Sin uso diario'}</td><td>${pill(f.state,stateTone[f.state])}</td><td><button class="btn secondary small" data-action="hour-visit" data-id="${e(f.equipment.id)}">Crear visita</button></td></tr>`).join('')}</tbody></table></div><p class="muted">Las horas de hoy se estiman con la última lectura y el uso diario. Actualiza el horómetro del equipo en «Equipos» para afinar la fecha.</p>`:'<p class="catalog-empty">Sin equipos con control por horómetro. Define el horómetro y el intervalo en la ficha del equipo o en el informe, pestaña «Equipos».</p>';
}
export function reliabilityView(state){
 const today=localDate(),co=company(state),equipment=mine(state,'equipment'),reports=mine(state,'reports'),visits=visitsOf(state),tasks=mine(state,'tasks');
 const rel=I.reliability(equipment,reports,tasks,visits,today),stats=complianceStats(visits,reports,today,90,[],{},equipment),forecast=I.hourForecast(equipment,reports,today);
 const closed=tasks.filter(t=>t.status==='Resuelta'&&t.createdAt&&t.updatedAt),avgClose=closed.length?Math.round(closed.reduce((s,t)=>s+Math.max(0,(Date.parse(t.updatedAt)-Date.parse(t.createdAt))/864e5),0)/closed.length*10)/10:null;
 const calib=I.instrumentAlerts(mine(state,'instruments'),today),low=I.lowParts(mine(state,'parts'));
 const cards=[kpiCard('Cumplimiento del plan',stats.compliancePct===null?'—':stats.compliancePct+' %',`Meta ${co.goalCompliance||90} % · últimos 90 días`,I.tone(stats.compliancePct,co.goalCompliance||90)),
  kpiCard('Puntualidad',stats.punctualityPct===null?'—':stats.punctualityPct+' %',`Meta ${co.goalPunctuality||85} %`,I.tone(stats.punctualityPct,co.goalPunctuality||85)),
  kpiCard('Cierre de acciones',avgClose===null?'—':fmtN(avgClose)+' días',`Meta ${co.goalCloseDays||30} días · promedio histórico`,I.tone(avgClose,co.goalCloseDays||30,false)),
  kpiCard('Instrumentos y repuestos',`${calib.length} · ${low.length}`,'Calibraciones por atender · repuestos bajo el mínimo',calib.length||low.length?'bad':'ok')].join('');
 const table=rel.length?`<div class="kpi-wrap" role="region" aria-label="Ranking de confiabilidad" tabindex="0"><table class="kpi-table"><thead><tr><th scope="col" class="kpi-name">Equipo</th><th scope="col">Crit.</th><th scope="col">Servicios 12 m</th><th scope="col">Correctivos</th><th scope="col">MTBF (días)</th><th scope="col">Resolución (días)</th><th scope="col">Cumpl. plan</th><th scope="col">Abiertos</th><th scope="col">Último servicio</th></tr></thead><tbody>${rel.slice(0,60).map(x=>`<tr><th scope="row" class="kpi-name" title="${e(label(x.equipment))}">${e(label(x.equipment))}</th><td>${e(x.equipment.criticality||'—')}</td><td>${x.services}</td><td>${x.correctives?`<b>${x.correctives}</b>`:0}</td><td>${fmtN(x.mtbfDays)}</td><td>${fmtN(x.mttrDays)}</td><td>${x.compliancePct===null?'—':x.compliancePct+' %'}</td><td>${x.openTasks+x.openFindings}</td><td>${x.lastServiceDate?e(fmtDate(x.lastServiceDate)):'—'}</td></tr>`).join('')}</tbody></table></div><p class="muted">MTBF: días promedio entre servicios correctivos o de emergencia (necesita al menos dos). Resolución: días promedio para cerrar las acciones del equipo. Los equipos con más fallas y pendientes aparecen primero.</p>`:'<p class="catalog-empty">Aún no hay equipos registrados.</p>';
 const hoursTable=hoursTableHtml(forecast);
 const tree=I.assetTree(equipment),treeHtml=tree.length?`<ul class="asset-tree">${tree.map(({equipment:q,level})=>`<li style="margin-left:${Math.min(level,6)*18}px"><b>${e(label(q))}</b>${q.criticality?pill('Crit. '+q.criticality,q.criticality==='A'?'red':q.criticality==='B'?'amber':'neutral'):''}<small>${e([q.brand,q.model,q.location].filter(Boolean).join(' · '))}</small><button class="text-btn" data-action="catalog-history" data-id="${e(q.id)}">Historial</button></li>`).join('')}</ul>`:'<p class="catalog-empty">Sin equipos.</p>';
 return `<div class="reliability"><section class="panel"><div class="panel-heading"><div><h2>Indicadores contra tus metas</h2><p>Verde: en meta · ámbar: cerca · rojo: bajo la meta. Las metas se cambian en «Empresas y marca».</p></div><button class="btn secondary" data-action="export-xlsx">Exportar todo a Excel</button></div><div class="kpi-cards">${cards}</div></section>
 <section class="panel"><div class="panel-heading"><div><h2>Mantenimiento por horómetro</h2><p>Qué equipos llegan a su mantención según horas de uso, no solo por calendario.</p></div></div>${hoursTable}</section>
 <section class="panel"><div class="panel-heading"><div><h2>Confiabilidad por equipo</h2><p>Últimos 12 meses, ordenados por riesgo.</p></div></div>${table}</section>
 <section class="panel"><div class="panel-heading"><div><h2>Árbol de activos</h2><p>Equipos principales y sus componentes. Define «Forma parte de» en la ficha de cada equipo.</p></div></div>${treeHtml}</section></div>`;
}

// ---------- Tarjetas de repuestos, instrumentos y contratos ----------
export function operationBadge(kind,r,state){
 const today=localDate();
 if(kind==='parts'){const low=I.lowParts([r]).length>0;return `${pill(`${r.stock||0} ${r.unit||'un'}`,low?'red':'green')}${r.minStock?` <small>mínimo ${e(r.minStock)}</small>`:''}${low?' '+pill('Reponer','red'):''}`;}
 if(kind==='priceItems'){const age=priceAge(r.priceDate,today),stale=isStale(r.priceDate,today);return `${pill(money(Number(r.price)||0,state.companies?.find(c=>c.id===state.companyId)?.currency||'CLP'),'green')} <small>${e(r.code)} · ${e(r.unit||'un')}${r.priceDate?` · precio del ${e(fmtDate(r.priceDate))}`:''}</small>${stale?' '+pill(`Precio de hace ${age} días`,'amber'):''}${r.status==='Inactivo'?' '+pill('Inactivo','neutral'):''}`;}
 if(kind==='instruments'){const s=I.calibrationState(r,today);return `${pill(s.state,stateTone[s.state]||'neutral')}${r.calibrationDue?` <small>hasta ${e(fmtDate(r.calibrationDue))}</small>`:''}`;}
 if(kind==='contracts'){const s=I.contractStatus(r,mine(state,'reports'),visitsOf(state),today),cust=(state.customers||[]).find(c=>c.id===r.customerId);return `${pill(s.state,stateTone[s.state]||'neutral')} <small>${e(cust?.name||'')}${s.committed?` · ${s.delivered} de ${s.committed} visitas del año`:''}${s.responseHours?` · respuesta ${s.responseHours} h`:''}${s.daysLeft!==null&&s.daysLeft>=0?` · vence en ${s.daysLeft} días`:''}</small>`;}
 if(kind==='workOrders'&&(r.arrivalAt||r.departureAt))return `<small>${r.arrivalAt?`Llegada ${e(clock(r.arrivalAt))}${r.arrivalGeo?` · <a href="${e(mapUrl(r.arrivalGeo))}" target="_blank" rel="noopener noreferrer">ver ubicación</a>`:''}`:''}${r.departureAt?` · Salida ${e(clock(r.departureAt))}`:''}</small>`;
 return '';
}
export const operationExtraButtons=(kind,r)=>kind==='parts'?`<button class="btn secondary small" data-action="part-move" data-id="${e(r.id)}">Registrar movimiento</button>`:'';
export const operationSubtitle=kind=>({parts:'Existencias, mínimos y consumo. El stock baja al registrar una salida y avisa cuando hay que reponer.',contracts:'Vigencia, visitas comprometidas y tiempo de respuesta por cliente. Avisa antes de que venza.',priceItems:'Precios de venta que se copian a las propuestas. El costo y el proveedor son internos: nunca salen en el PDF ni en la propuesta. Avisa si un precio tiene más de 60 días.',instruments:'Calibración de cada instrumento. Avisa antes del vencimiento y queda anotado en los informes.'})[kind]||'';

// ---------- Planner: ruta del día y horómetro ----------
const CHECK_KEY='solis.routeChecks';
const readChecks=()=>{try{return JSON.parse(localStorage.getItem(CHECK_KEY)||'{}')||{};}catch{return {};}};
const writeChecks=v=>{try{localStorage.setItem(CHECK_KEY,JSON.stringify(v));}catch{}};
const lines=text=>String(text||'').split(/\r?\n|;/).map(x=>x.trim()).filter(Boolean).slice(0,40);
export function routeBody(state,today){
 const visits=visitsOf(state).filter(v=>['Planificada','En curso'].includes(v.status)&&v.dueDate<=today).sort((a,b)=>(a.dueDate<b.dueDate?-1:a.dueDate>b.dueDate?1:0)),checks=readChecks();
 if(!visits.length)return '<p class="catalog-empty">No tienes visitas para hoy ni atrasadas. Las visitas aparecen aquí el día que toca.</p>';
 const sites=new Map(mine(state,'sites').map(s=>[s.id,s])),customers=new Map(mine(state,'customers').map(c=>[c.id,c])),assets=new Map(mine(state,'equipment').map(q=>[q.id,q]));
 const ordered=[...visits].sort((a,b)=>String(sites.get(a.siteId)?.city||'').localeCompare(String(sites.get(b.siteId)?.city||''))||String(sites.get(a.siteId)?.name||'').localeCompare(String(sites.get(b.siteId)?.name||''))||a.dueDate.localeCompare(b.dueDate));
 return `<p class="muted">${ordered.length} ${ordered.length===1?'visita':'visitas'} ordenadas por ubicación. Marca los materiales a medida que los cargas.</p>${ordered.map((v,i)=>{const s=sites.get(v.siteId),c=customers.get(v.customerId),q=assets.get(v.equipmentId),addr=[s?.name,s?.address,s?.city].filter(Boolean).join(', '),phone=String(s?.phone||c?.phone||'').replace(/[^\d+]/g,''),done=new Set(checks[v.id]||[]),mats=lines(v.materials);
  return `<article class="catalog-card route-card" data-planner-visit="${e(v.id)}"><div class="catalog-card-copy"><span class="eyebrow">${i+1} · ${v.dueDate<today?'Atrasada desde '+e(fmtDate(v.dueDate)):'Hoy'} · ${e(v.priority||'Media')}</span><h3>${e(v.name)}</h3><p>${e([c?.name,q?label(q):'',addr].filter(Boolean).join(' · '))}</p>${mats.length?`<div class="route-materials"><b>Materiales y herramientas</b>${mats.map((m,k)=>`<label><input type="checkbox" data-route-check data-id="${e(v.id)}" data-index="${k}" ${done.has(k)?'checked':''}> ${e(m)}</label>`).join('')}</div>`:''}${v.arrivalAt?`<small>Llegada registrada ${e(clock(v.arrivalAt))}${v.arrivalGeo?' con ubicación':''}</small>`:''}</div><div class="catalog-card-actions">${addr?`<a class="btn secondary small" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}">Cómo llegar</a>`:''}${phone?`<a class="btn secondary small" href="tel:${e(phone)}">Llamar</a>`:''}<button class="btn primary small" data-action="planner-start" data-id="${e(v.id)}">${v.status==='En curso'?'Abrir informe':'Iniciar visita'}</button>${v.status==='En curso'&&!v.departureAt?`<button class="btn secondary small" data-action="visit-depart" data-id="${e(v.id)}">Registrar salida</button>`:''}</div></article>`;}).join('')}`;
}
export function hoursBody(state,today){return `<section class="planner-section">${hoursTableHtml(I.hourForecast(mine(state,'equipment'),mine(state,'reports'),today))}</section>`;}

// ---------- Informe: seguridad, instrumentos, importación y comparación ----------
export function safetyEditor(r,field){const s=r.safety||{};
 return `<div class="subheading"><h3>Seguridad y permisos de trabajo</h3></div><p class="muted">Para trabajos de riesgo (altura, espacios confinados, energía, caliente). Si marcas «Sí», el informe exige permiso, riesgos y medidas antes de emitirse.</p><div class="form-grid">${field('¿Es un trabajo de riesgo?','safety.required',s.required||'No',{options:['No','Sí']})}${field('N.º de permiso de trabajo (ART/PT)','safety.permitNumber',s.permitNumber||'')}${field('Bloqueo de energía (LOTO) aplicado','safety.loto',s.loto||'No aplica',{options:['No aplica','Sí','No']})}${field('EPP utilizado','safety.ppe',s.ppe||'')}${field('Riesgos identificados','safety.hazards',s.hazards||'',{wide:true,type:'textarea'})}${field('Medidas de control','safety.controls',s.controls||'',{wide:true,type:'textarea'})}</div>`;}
export function instrumentsEditor(state,r){
 const mineI=mine(state,'instruments'),used=new Set((r.instruments||[]).map(x=>x.instrumentId)),today=localDate(),locked=r.status!=='Borrador';
 return `<div class="subheading"><h3>Instrumentos utilizados</h3></div><p class="muted">Deja constancia de los instrumentos con que se midió y su calibración vigente.</p>${(r.instruments||[]).map((x,i)=>{const live=mineI.find(y=>y.id===x.instrumentId),s=I.calibrationState({calibrationDue:x.calibrationDue},r.serviceDate||today);return `<div class="repeat-card"><div class="repeat-heading"><b>${e(x.name)}${x.code?' · '+e(x.code):''}</b>${locked?'':`<button class="text-btn" data-action="report-remove-instrument" data-index="${i}">Quitar</button>`}</div><small>${x.serial?'Serie '+e(x.serial)+' · ':''}Calibración hasta ${x.calibrationDue?e(fmtDate(x.calibrationDue)):'sin fecha'} ${pill(s.state==='Vencida'?'Vencida a la fecha del servicio':s.state,stateTone[s.state]||'neutral')}${live&&live.calibrationDue!==x.calibrationDue?' <small>(el catálogo tiene una calibración más nueva)</small>':''}</small></div>`;}).join('')||'<p class="catalog-empty">Sin instrumentos registrados en este informe.</p>'}${locked||!mineI.length?(!mineI.length&&!locked?'<p class="muted">Agrega tus instrumentos en «Instrumentos y calibración» para vincularlos aquí.</p>':''):`<div class="button-row"><select id="instrument-pick" aria-label="Instrumento">${mineI.filter(i=>!used.has(i.id)).map(i=>`<option value="${e(i.id)}">${e(i.name+(i.code?' · '+i.code:''))}</option>`).join('')}</select><button class="btn secondary small" data-action="report-add-instrument">Agregar instrumento</button></div>`}`;}
export function measurementTools(r){
 if(r.status!=='Borrador')return `<div class="button-row"><button class="btn secondary small" data-action="compare-open">Comparar con otro informe</button></div>`;
 return `<div class="button-row"><label class="btn secondary small">Importar desde Excel o CSV<input type="file" id="measure-file" accept=".xlsx,.csv,.txt,text/csv" hidden></label><button class="btn secondary small" data-action="compare-open">Comparar con otro informe</button></div><p class="muted">El archivo necesita una fila de títulos con «Parámetro» y «Valor» (opcional «Unidad» y «Referencia»).</p>`;}

let pendingImport=null;
const cmpClass=pct=>pct===null?'':Math.abs(pct)>=10?'cmp-big':Math.abs(pct)>=3?'cmp-mid':'';
function comparisonHtml(a,b){
 const c=I.compareReports(a,b),sign=n=>n>0?'+'+fmtN(n):fmtN(n);
 const meas=c.measurements.length?`<div class="kpi-wrap"><table class="kpi-table"><thead><tr><th scope="col" class="kpi-name">Medición</th><th scope="col">${e(a.folio)}</th><th scope="col">${e(b.folio)}</th><th scope="col">Cambio</th></tr></thead><tbody>${c.measurements.map(m=>`<tr class="${cmpClass(m.pct)}"><th scope="row" class="kpi-name">${e(m.label)}${m.unit?' ('+e(m.unit)+')':''}${m.isNew?' '+pill('nueva'):''}${m.removed?' '+pill('ya no se mide'):''}</th><td>${e(m.before||'—')}</td><td>${e(m.after||'—')}</td><td>${m.delta===null?'—':e(sign(m.delta))+(m.pct!==null?` (${sign(m.pct)} %)`:'')}</td></tr>`).join('')}</tbody></table></div>`:'<p class="muted">Ninguno de los dos informes tiene mediciones.</p>';
 const list=(t,rows)=>rows.length?`<h4>${t}</h4><ul>${rows.map(f=>`<li>${e(f.title||f.label)}${f.priority?' · '+e(f.priority):''}</li>`).join('')}</ul>`:'';
 const checks=c.checks.length?`<h4>Inspección que cambió</h4><ul>${c.checks.map(x=>`<li>${e(x.label)}: ${e(x.before)} → <b>${e(x.after)}</b></li>`).join('')}</ul>`:'';
 return `<p class="muted">${e(a.folio)} (${e(fmtDate(a.serviceDate))}) frente a ${e(b.folio)} (${e(fmtDate(b.serviceDate))})${c.days!==null?' · '+c.days+' días entre ambos':''}.</p>${meas}${checks}${list('Hallazgos nuevos',c.findings.new)}${list('Hallazgos cerrados',c.findings.closed)}${list('Hallazgos que siguen abiertos',c.findings.persistent)}${!c.checks.length&&!c.findings.new.length&&!c.findings.closed.length&&!c.findings.persistent.length?'<p class="muted">Sin cambios en inspección ni hallazgos.</p>':''}`;
}
function compareCandidates(state,r){return mine(state,'reports').filter(x=>x.id!==r.id&&x.folio!==r.folio).filter(x=>!r.equipmentRef||x.equipmentRef===r.equipmentRef).sort((a,b)=>String(b.serviceDate).localeCompare(String(a.serviceDate)));}
function openCompare(ctx){
 const {state}=ctx,r=state.report,list=compareCandidates(state,r);
 if(!list.length){ctx.toast('No hay otro informe para comparar'+(r.equipmentRef?' de este equipo.':'. Vincula el equipo del catálogo para comparar su historial.'),true);return;}
 const before=list.find(x=>x.serviceDate<=r.serviceDate)||list[0];
 ctx.modal('Comparar informes',`<label class="field"><span>Comparar con</span><select id="compare-with">${list.map(x=>`<option value="${e(x.id)}" ${x.id===before.id?'selected':''}>${e(x.folio+' · '+fmtDate(x.serviceDate)+' · '+x.title)}</option>`).join('')}</select></label><div id="compare-result">${comparisonHtml(before.serviceDate<=r.serviceDate?before:r,before.serviceDate<=r.serviceDate?r:before)}</div>`,{wide:true});
}

// ---------- Acciones ----------
async function download(ctx,bytes,name){ctx.download(new Blob([bytes],{type:XLSX_TYPE}),name);}
function partMoveDialog(ctx,id){
 const p=ctx.state.parts.find(x=>x.id===id&&x.companyId===ctx.state.companyId);if(!p)throw new Error('Repuesto no encontrado.');
 const folios=mine(ctx.state,'reports').slice(0,40).map(r=>r.folio);
 ctx.modal('Registrar movimiento',`<form id="part-move-form" data-id="${e(p.id)}"><p><b>${e(p.name)}</b> · existencias ${e(p.stock||0)} ${e(p.unit||'')}</p><div class="form-grid"><label class="field"><span>Tipo</span><select name="type"><option>Salida</option><option>Entrada</option><option>Ajuste</option></select></label><label class="field"><span>Cantidad</span><input name="qty" inputmode="decimal" required></label><label class="field"><span>Informe, OT o motivo</span><input name="ref" list="part-refs" maxlength="120"></label><datalist id="part-refs">${folios.map(f=>`<option value="${e(f)}">`).join('')}</datalist><label class="field"><span>Fecha</span><input name="date" type="date" value="${localDate()}" max="${localDate()}"></label></div><p id="part-move-error" class="field-error" role="alert"></p><p class="muted">Salida descuenta, Entrada suma y Ajuste fija las existencias en esa cantidad.</p></form><div class="modal-actions"><button class="btn primary" data-action="part-move-save">Guardar movimiento</button><button class="btn secondary" data-action="close-modal">Cancelar</button></div>`);
 document.querySelector('#part-move-form [name=qty]').focus();
}
function hourVisit(ctx,id){
 const {state}=ctx,today=localDate(),f=I.hourForecast(mine(state,'equipment'),mine(state,'reports'),today).find(x=>x.equipment.id===id);if(!f)throw new Error('Este equipo no tiene control por horómetro.');
 const q=f.equipment,row=Object.assign(newCatalog('workOrders',state.companyId),{name:`Mantención por horómetro · ${q.tag||q.name}`,type:'Orden de trabajo',customerId:q.customerId||'',siteId:q.siteId||'',equipmentId:q.id,dueDate:f.date||today,priority:f.state==='Vencido'?'Alta':'Media',status:'Planificada',scope:`Mantención cada ${fmtN(f.interval)} h. Próxima a las ${fmtN(f.nextHours)} h (horas estimadas hoy: ${fmtN(f.current)}).`});
 return ctx.db.saveEntity('workOrders',row).then(async()=>{await ctx.reload();ctx.render();ctx.toast('Visita creada para el '+fmtDate(row.dueDate)+'. La encuentras en «Órdenes y mantenimiento».');});
}
export async function handleIndustrialAction(button,ctx){
 const a=button.dataset.action,{state}=ctx;
 if(a==='export-xlsx'){const today=localDate();await download(ctx,writeXlsx(I.exportSheets(state,today)),`solis-datos-${today}.xlsx`);ctx.toast('Excel generado con equipos, informes, hallazgos, visitas, repuestos, instrumentos y contratos.');return true;}
 if(a==='hour-visit'){await hourVisit(ctx,button.dataset.id);return true;}
 if(a==='part-move'){partMoveDialog(ctx,button.dataset.id);return true;}
 if(a==='part-move-save'){
  const form=document.querySelector('#part-move-form'),err=document.querySelector('#part-move-error');if(!form)return true;
  const p=state.parts.find(x=>x.id===form.dataset.id);if(!p)return true;
  try{const live=await ctx.db.get('parts',p.id),next=I.applyMovement(live||p,{type:form.elements.type.value,qty:form.elements.qty.value,ref:form.elements.ref.value,date:form.elements.date.value,by:syncState.user?.email||'local'});await ctx.db.saveEntity('parts',{...next,createdAt:(live||p).createdAt,_sync:(live||p)._sync});}
  catch(error){if(err)err.textContent=error.message;return true;}
  ctx.closeModal();await ctx.reload();ctx.render();ctx.toast('Movimiento registrado.');return true;}
 if(a==='portal-open'||a==='portal-enable'||a==='portal-disable'||a==='portal-rotate'||a==='portal-copy'){return portalAction(a,button,ctx);}
 if(a==='onboarding-hide'){try{localStorage.setItem(HIDE_KEY,'1');}catch{}ctx.render();return true;}
 if(a==='onboarding-show'){try{localStorage.removeItem(HIDE_KEY);}catch{}ctx.render();return true;}
 if(a==='onboarding-go'){if(button.dataset.do==='new'){document.querySelector('[data-action="new"]')?.click();return true;}if(button.dataset.view){await ctx.navigate(button.dataset.view);}return true;}
 if(a==='report-add-instrument'){const id=document.querySelector('#instrument-pick')?.value,i=mine(state,'instruments').find(x=>x.id===id);if(!i||!state.report||state.report.status!=='Borrador')return true;if(!(state.report.instruments||[]).some(x=>x.instrumentId===i.id)){state.report.instruments=[...(state.report.instruments||[]),{id:uid(),...I.instrumentSnapshot(i)}];ctx.markDirty();ctx.render();}return true;}
 if(a==='report-remove-instrument'){if(state.report?.status!=='Borrador')return true;state.report.instruments=(state.report.instruments||[]).filter((_,i)=>i!==Number(button.dataset.index));ctx.markDirty();ctx.render();return true;}
 if(a==='compare-open'){await ctx.persist();openCompare(ctx);return true;}
 if(a==='measure-import-apply'){
  if(!pendingImport||state.report?.status!=='Borrador')return true;const replace=document.querySelector('#measure-replace')?.checked;
  const added=pendingImport.measurements.map(m=>({id:uid(),...m}));state.report.measurements=replace?added:[...state.report.measurements.filter(m=>m.label||m.value),...added];pendingImport=null;ctx.markDirty();ctx.closeModal();ctx.render();ctx.toast(`${added.length} mediciones agregadas. Revísalas antes de continuar.`);return true;}
 if(a==='visit-depart'){
  const v=state.workOrders.find(x=>x.id===button.dataset.id&&x.companyId===state.companyId);if(!v||v.departureAt)return true;
  button.disabled=true;const geo=await captureLocation(),live=await ctx.db.get('workOrders',v.id);
  await ctx.db.saveEntity('workOrders',{...live,departureAt:new Date().toISOString(),departureGeo:geo});await ctx.reload();ctx.render();ctx.toast(geo?'Salida registrada con la hora y tu ubicación.':'Salida registrada con la hora.');return true;}
 return false;
}
/** Cambios de formulario: archivos y selectores del módulo. */
export async function handleIndustrialChange(event,ctx){
 const t=event.target;
 if(t.id==='measure-file'&&t.files?.[0]){
  const file=t.files[0];t.value='';
  if(file.size>5000000){ctx.toast('El archivo es demasiado grande (máximo 5 MB).',true);return true;}
  try{const rows=await rowsFromFile(file),res=measurementsFromRows(rows);
   if(!res.measurements.length){ctx.toast(res.warnings[0]||'No encontré mediciones en el archivo.',true);return true;}
   pendingImport=res;
   ctx.modal('Importar mediciones',`<p><b>${res.measurements.length}</b> ${res.measurements.length===1?'medición encontrada':'mediciones encontradas'} en «${e(file.name)}».</p><div class="kpi-wrap"><table class="kpi-table"><thead><tr><th scope="col" class="kpi-name">Parámetro</th><th scope="col">Valor</th><th scope="col">Unidad</th><th scope="col">Referencia</th></tr></thead><tbody>${res.measurements.slice(0,12).map(m=>`<tr><th scope="row" class="kpi-name">${e(m.label)}</th><td>${e(m.value)}</td><td>${e(m.unit)}</td><td>${e(m.reference)}</td></tr>`).join('')}</tbody></table></div>${res.measurements.length>12?`<p class="muted">…y ${res.measurements.length-12} más.</p>`:''}${res.warnings.length?`<p class="muted">${e(res.warnings.join(' '))}</p>`:''}<label class="check-row"><input type="checkbox" id="measure-replace"> Reemplazar las mediciones actuales (si no, se agregan al final)</label><div class="modal-actions"><button class="btn primary" data-action="measure-import-apply">Agregar mediciones</button><button class="btn secondary" data-action="close-modal">Cancelar</button></div>`,{wide:true});
  }catch(error){ctx.toast(error.message||'No se pudo leer el archivo.',true);}
  return true;}
 if(t.id==='compare-with'){
  const b=ctx.state.report,a=ctx.state.reports.find(x=>x.id===t.value);if(!a)return true;
  const [older,newer]=a.serviceDate<=b.serviceDate?[a,b]:[b,a];document.querySelector('#compare-result').innerHTML=comparisonHtml(older,newer);return true;}
 if(t.matches?.('[data-route-check]')){const checks=readChecks(),set=new Set(checks[t.dataset.id]||[]);t.checked?set.add(Number(t.dataset.index)):set.delete(Number(t.dataset.index));checks[t.dataset.id]=[...set];writeChecks(checks);return true;}
 return false;
}

// ---------- Sincronización: pendientes, conflictos y errores ----------
export function syncStatusPanel(state){
 const sum=I.syncSummary({reports:state.reports,customers:state.customers,sites:state.sites,equipment:state.equipment,tasks:state.tasks,workOrders:state.workOrders,parts:state.parts,contracts:state.contracts,instruments:state.instruments,manuals:state.manuals,alertRules:state.alertRules,reportTemplates:state.reportTemplates}),name=(kind,r)=>r.folio||r.name||r.title||kind;
 const kindLabel={reports:'Informe',customers:'Cliente',sites:'Instalación',equipment:'Equipo',tasks:'Acción',workOrders:'Visita u orden',parts:'Repuesto',contracts:'Contrato',instruments:'Instrumento',manuals:'Documento',alertRules:'Regla',reportTemplates:'Plantilla'};
 const row=(x,note)=>`<li><b>${e(name(x.kind,x.r))}</b> <small>${e(kindLabel[x.kind]||x.kind)}${note?' · '+e(note):''}</small></li>`;
 const when=syncState.lastSync?new Date(syncState.lastSync).toLocaleString('es-CL'):'';
 const block=(title,items,empty,tone)=>`<div class="sync-block"><h3>${title} ${pill(String(items.length),items.length?tone:'green')}</h3>${items.length?`<ul>${items.slice(0,15).map(x=>row(x,x.message)).join('')}${items.length>15?`<li class="muted">…y ${items.length-15} más</li>`:''}</ul>`:`<p class="muted">${empty}</p>`}</div>`;
 return `<section class="panel settings-panel" id="sync-status"><div class="panel-heading"><div><h2>Estado de tus datos</h2><p>${navigator.onLine?'Hay conexión.':'Sin conexión: todo se guarda en este dispositivo.'}${syncState.user?' Sesión: '+e(syncState.user.email||'')+'.':' Aún no iniciaste sesión: nada se respalda en la nube.'}${when?' Última sincronización: '+e(when)+'.':''}</p></div>${syncState.user?'<button class="btn secondary" data-action="sync-now">Sincronizar ahora</button>':''}</div><div class="sync-blocks">${block('Pendientes de enviar',sum.pending,'Todo lo que escribiste ya está sincronizado.','amber')}${block('Conflictos',sum.conflicts,'Sin conflictos. Si alguien edita lo mismo en otro dispositivo, aparecerá aquí.','red')}${block('Con error',sum.errors,'Ningún registro con error.','red')}</div></section>`;
}

// ---------- Portal del cliente ----------
async function portalDialog(ctx,customer,status,note=''){
 const url=status.url&&status.enabled?status.url:'',wa=url?`https://wa.me/?text=${encodeURIComponent('Portal de '+customer.name+': '+url)}`:'';
 ctx.modal('Portal del cliente',`<p><b>${e(customer.name)}</b></p><p class="muted">Un enlace de solo lectura donde tu cliente ve sus equipos, próximas visitas e informes emitidos. No muestra hallazgos, fotos, precios ni técnicos. Cualquiera que tenga el enlace puede verlo: compártelo solo con tu cliente y regéneralo si se filtra.</p>${note?`<p class="notice">${e(note)}</p>`:''}${url?`<label class="field"><span>Enlace del portal</span><input id="portal-url" value="${e(url)}" readonly onfocus="this.select()"></label><div class="button-row"><button class="btn primary" data-action="portal-copy">Copiar enlace</button><a class="btn secondary" target="_blank" rel="noopener noreferrer" href="${e(wa)}">Enviar por WhatsApp</a><button class="btn secondary" data-action="portal-rotate" data-id="${e(customer.id)}">Regenerar enlace</button><button class="btn destructive" data-action="portal-disable" data-id="${e(customer.id)}">Desactivar</button></div>`:`<p>El portal está desactivado.</p><div class="button-row"><button class="btn primary" data-action="portal-enable" data-id="${e(customer.id)}">Activar portal</button></div>`}<div class="modal-actions"><button class="btn secondary" data-action="close-modal">Cerrar</button></div>`);
}
async function portalAction(a,button,ctx){
 if(a==='portal-copy'){const input=document.querySelector('#portal-url');try{await navigator.clipboard.writeText(input.value);ctx.toast('Enlace copiado.');}catch{input.select();ctx.toast('Copia el enlace seleccionado.',true);}return true;}
 const id=button.dataset.id,customer=ctx.state.customers.find(c=>c.id===id);if(!customer)return true;
 if(!syncState.user||!navigator.onLine)throw new Error('Conéctate e inicia sesión para administrar el portal del cliente.');
 if(a==='portal-open'){await portalDialog(ctx,customer,await api('/api/customer-portal?customerId='+encodeURIComponent(id)));return true;}
 if(a==='portal-disable'&&!confirm('El cliente dejará de ver su portal con el enlace actual. ¿Desactivarlo?'))return true;
 if(a==='portal-rotate'&&!confirm('El enlace anterior dejará de funcionar. ¿Generar uno nuevo?'))return true;
 const status=await api('/api/customer-portal',{customerId:id,action:a.slice(7)});
 await portalDialog(ctx,customer,status,a==='portal-rotate'?'Enlace nuevo generado. Envíaselo a tu cliente.':a==='portal-disable'?'Portal desactivado.':'Portal activado.');return true;
}
