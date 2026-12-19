// Nuevo informe desde un equipo: arrastra lo que no cambia entre visitas y recuerda lo pendiente.
export function latestForEquipment(reports,equipmentId,companyId){
 return reports.filter(r=>r.equipmentRef===equipmentId&&(!companyId||r.companyId===companyId)&&!r._sync?.deleted)
  .sort((a,b)=>String(b.serviceDate||'').localeCompare(String(a.serviceDate||''))||String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')))[0]||null;
}
/** Campos para el informe nuevo a partir de la visita anterior. No copia lecturas, fotos, textos ni firmas. */
export function carryOver(previous){
 if(!previous)return {};
 const out={};
 for(const key of ['technician','reviewer','customerName','customerEmail','customerPhone','customerRole','customerCompany','site'])if(String(previous[key]||'').trim())out[key]=previous[key];
 if(previous.schedule)out.schedule={interval:previous.schedule.interval||'',avgDailyHours:previous.schedule.avgDailyHours||'',hourmeter:''};
 const open=(previous.findings||[]).filter(f=>f.status!=='Resuelto'&&f.title?.trim()).slice(0,10);
 const lines=open.map(f=>`• ${f.title.trim()}${f.recommendation?.trim()?` — ${f.recommendation.trim()}`:''}`);
 if(lines.length)out.initialCondition=`Pendientes de la visita anterior (${previous.folio}):\n${lines.join('\n')}`;
 return out;
}
