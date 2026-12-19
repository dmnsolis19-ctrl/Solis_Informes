// QR de equipos: administración del enlace (autenticada) y ficha pública que se abre al escanearlo.
import {requireCompany,requireStaff,logEvent} from './enterprise.js';
import {fail,idValid,jsonBody} from './validation.js';
import {json,baseHeaders,entity} from './http.js';
import {randomToken,rateLimit} from './auth.js';
import {equipmentCard,equipmentPageHtml,notFoundPage} from './equipment-page.js';
const tokenPattern=/^[A-Za-z0-9_-]{43}$/;
const urlFor=(origin,token)=>`${origin}/e/${token}`;
export async function equipmentQrRoute(req,env,user,url){
 if(url.pathname!=='/api/equipment-qr')return null;
 requireStaff(user);
 const id=req.method==='GET'?url.searchParams.get('equipmentId'):null;
 if(req.method==='GET'){
  const byToken=url.searchParams.get('token');
  if(byToken){if(!tokenPattern.test(byToken))fail(400,'Código QR inválido.');const row=await env.DB.prepare('SELECT equipment_id FROM equipment_public WHERE workspace_id=? AND token=?').bind(user.workspaceId,byToken).first();if(!row)fail(404,'Este código QR no corresponde a un equipo de tu espacio de trabajo.');const item=await entity(env,user,'equipment',row.equipment_id);if(!item||item.deleted)fail(404,'Equipo no encontrado.');requireCompany(user,JSON.parse(item.data).companyId);return json({equipmentId:row.equipment_id});}
  if(!idValid(id))fail(400,'Equipo inválido.');
  const item=await entity(env,user,'equipment',id);if(!item||item.deleted)fail(404,'Equipo no encontrado.');requireCompany(user,JSON.parse(item.data).companyId);
  const row=await env.DB.prepare('SELECT token,enabled FROM equipment_public WHERE workspace_id=? AND equipment_id=?').bind(user.workspaceId,id).first();
  return json({enabled:Boolean(row?.enabled),url:row?urlFor(url.origin,row.token):''});
 }
 if(req.method!=='POST')return null;
 const b=await jsonBody(req,2000);if(!idValid(b.equipmentId)||!['enable','disable','rotate'].includes(b.action))fail(400,'Solicitud inválida.');
 if(!['admin','supervisor'].includes(user.role))fail(403,'Solo un administrador o supervisor puede activar la ficha pública.');
 const item=await entity(env,user,'equipment',b.equipmentId);if(!item||item.deleted)fail(404,'Equipo no encontrado.');const data=JSON.parse(item.data);requireCompany(user,data.companyId);
 const now=new Date().toISOString(),row=await env.DB.prepare('SELECT token,enabled FROM equipment_public WHERE workspace_id=? AND equipment_id=?').bind(user.workspaceId,b.equipmentId).first();
 let token=row?.token||'',enabled=Boolean(row?.enabled);
 if(b.action==='disable'){if(row)await env.DB.prepare('UPDATE equipment_public SET enabled=0 WHERE workspace_id=? AND equipment_id=?').bind(user.workspaceId,b.equipmentId).run();enabled=false;}
 else if(!row){token=randomToken();enabled=true;await env.DB.prepare('INSERT INTO equipment_public(token,workspace_id,equipment_id,enabled,created_by,created_at) VALUES(?,?,?,1,?,?)').bind(token,user.workspaceId,b.equipmentId,user.id,now).run();}
 else if(b.action==='rotate'){token=randomToken();enabled=true;await env.DB.prepare('UPDATE equipment_public SET token=?,enabled=1,rotated_at=? WHERE workspace_id=? AND equipment_id=?').bind(token,now,user.workspaceId,b.equipmentId).run();}
 else{enabled=true;await env.DB.prepare('UPDATE equipment_public SET enabled=1 WHERE workspace_id=? AND equipment_id=?').bind(user.workspaceId,b.equipmentId).run();}
 await logEvent(env,user,data.companyId,b.equipmentId,{enable:'Ficha pública del equipo activada',disable:'Ficha pública del equipo desactivada',rotate:'Enlace QR del equipo regenerado'}[b.action],data.tag||'');
 return json({enabled,url:token&&enabled?urlFor(url.origin,token):token?urlFor(url.origin,token):''});
}
const htmlHeaders={...baseHeaders,'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"};
export async function publicEquipmentPage(req,env,url){
 const match=url.pathname.match(/^\/e\/([A-Za-z0-9_-]{43})\/?$/);
 if(!match||!tokenPattern.test(match[1]))return new Response(notFoundPage('El código QR no es válido.'),{status:404,headers:htmlHeaders});
 if(!env.DB)return new Response(notFoundPage('El servicio no está configurado.'),{status:503,headers:htmlHeaders});
 if(!(await rateLimit(env,'equipment-public:'+req.headers.get('CF-Connecting-IP'),120)))return new Response(notFoundPage('Demasiadas solicitudes. Intenta más tarde.'),{status:429,headers:htmlHeaders});
 const link=await env.DB.prepare('SELECT * FROM equipment_public WHERE token=?').bind(match[1]).first();
 if(!link||!link.enabled)return new Response(notFoundPage('Esta ficha ya no está disponible. Pide a tu proveedor un código nuevo.'),{status:410,headers:htmlHeaders});
 const row=await env.DB.prepare("SELECT data FROM entities WHERE workspace_id=? AND kind='equipment' AND id=? AND deleted=0").bind(link.workspace_id,link.equipment_id).first();
 if(!row)return new Response(notFoundPage('Este equipo ya no está registrado.'),{status:404,headers:htmlHeaders});
 const equipment=JSON.parse(row.data),companyRow=await env.DB.prepare("SELECT data FROM entities WHERE workspace_id=? AND kind='companies' AND id=? AND deleted=0").bind(link.workspace_id,equipment.companyId).first();
 const company=companyRow?JSON.parse(companyRow.data):{name:'Servicio técnico'};
 const reports=(await env.DB.prepare("SELECT data FROM entities WHERE workspace_id=? AND kind='reports' AND deleted=0 AND json_extract(data,'$.status')='Emitido' AND json_extract(data,'$.equipmentRef')=? ORDER BY json_extract(data,'$.serviceDate') DESC LIMIT 200").bind(link.workspace_id,link.equipment_id).all()).results.map(r=>JSON.parse(r.data));
 const orders=(await env.DB.prepare("SELECT data FROM entities WHERE workspace_id=? AND kind='workOrders' AND deleted=0 AND json_extract(data,'$.equipmentId')=? LIMIT 200").bind(link.workspace_id,link.equipment_id).all()).results.map(r=>JSON.parse(r.data));
 return new Response(equipmentPageHtml(equipmentCard({equipment,company,reports,orders}),link.equipment_id),{headers:htmlHeaders});
}
