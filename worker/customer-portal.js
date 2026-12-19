// Portal del cliente: administración del enlace (autenticada) y página pública de solo lectura.
import {requireCompany,requireStaff,logEvent} from './enterprise.js';
import {fail,idValid,jsonBody} from './validation.js';
import {json,baseHeaders,entity} from './http.js';
import {randomToken,rateLimit} from './auth.js';
import {portalCard,portalHtml} from './customer-portal-page.js';
import {notFoundPage} from './equipment-page.js';
const tokenPattern=/^[A-Za-z0-9_-]{43}$/;
const urlFor=(origin,token)=>`${origin}/c/${token}`;
export async function customerPortalRoute(req,env,user,url){
 if(url.pathname!=='/api/customer-portal')return null;
 requireStaff(user);
 if(req.method==='GET'){
  const id=url.searchParams.get('customerId');if(!idValid(id))fail(400,'Cliente inválido.');
  const item=await entity(env,user,'customers',id);if(!item||item.deleted)fail(404,'Cliente no encontrado.');requireCompany(user,JSON.parse(item.data).companyId);
  const row=await env.DB.prepare('SELECT token,enabled FROM customer_portal WHERE workspace_id=? AND customer_id=?').bind(user.workspaceId,id).first();
  return json({enabled:Boolean(row?.enabled),url:row?urlFor(url.origin,row.token):''});
 }
 if(req.method!=='POST')return null;
 const b=await jsonBody(req,2000);if(!idValid(b.customerId)||!['enable','disable','rotate'].includes(b.action))fail(400,'Solicitud inválida.');
 if(!['admin','supervisor'].includes(user.role))fail(403,'Solo un administrador o supervisor puede activar el portal del cliente.');
 const item=await entity(env,user,'customers',b.customerId);if(!item||item.deleted)fail(404,'Cliente no encontrado.');const data=JSON.parse(item.data);requireCompany(user,data.companyId);
 const now=new Date().toISOString(),row=await env.DB.prepare('SELECT token,enabled FROM customer_portal WHERE workspace_id=? AND customer_id=?').bind(user.workspaceId,b.customerId).first();
 let token=row?.token||'',enabled=Boolean(row?.enabled);
 if(b.action==='disable'){if(row)await env.DB.prepare('UPDATE customer_portal SET enabled=0 WHERE workspace_id=? AND customer_id=?').bind(user.workspaceId,b.customerId).run();enabled=false;}
 else if(!row){token=randomToken();enabled=true;await env.DB.prepare('INSERT INTO customer_portal(token,workspace_id,customer_id,enabled,created_by,created_at) VALUES(?,?,?,1,?,?)').bind(token,user.workspaceId,b.customerId,user.id,now).run();}
 else if(b.action==='rotate'){token=randomToken();enabled=true;await env.DB.prepare('UPDATE customer_portal SET token=?,enabled=1,rotated_at=? WHERE workspace_id=? AND customer_id=?').bind(token,now,user.workspaceId,b.customerId).run();}
 else{enabled=true;await env.DB.prepare('UPDATE customer_portal SET enabled=1 WHERE workspace_id=? AND customer_id=?').bind(user.workspaceId,b.customerId).run();}
 await logEvent(env,user,data.companyId,b.customerId,{enable:'Portal del cliente activado',disable:'Portal del cliente desactivado',rotate:'Enlace del portal del cliente regenerado'}[b.action],data.name||'');
 return json({enabled,url:token?urlFor(url.origin,token):''});
}
const htmlHeaders={...baseHeaders,'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"};
const rowsOf=async(env,sql,...args)=>(await env.DB.prepare(sql).bind(...args).all()).results.map(r=>JSON.parse(r.data));
export async function publicCustomerPortal(req,env,url){
 const match=url.pathname.match(/^\/c\/([A-Za-z0-9_-]{43})\/?$/);
 if(!match||!tokenPattern.test(match[1]))return new Response(notFoundPage('El enlace no es válido.'),{status:404,headers:htmlHeaders});
 if(!env.DB)return new Response(notFoundPage('El servicio no está configurado.'),{status:503,headers:htmlHeaders});
 if(!(await rateLimit(env,'customer-portal:'+req.headers.get('CF-Connecting-IP'),120)))return new Response(notFoundPage('Demasiadas solicitudes. Intenta más tarde.'),{status:429,headers:htmlHeaders});
 const link=await env.DB.prepare('SELECT * FROM customer_portal WHERE token=?').bind(match[1]).first();
 if(!link||!link.enabled)return new Response(notFoundPage('Este portal ya no está disponible. Pide a tu proveedor un enlace nuevo.'),{status:410,headers:htmlHeaders});
 const ws=link.workspace_id,crow=await env.DB.prepare("SELECT data FROM entities WHERE workspace_id=? AND kind='customers' AND id=? AND deleted=0").bind(ws,link.customer_id).first();
 if(!crow)return new Response(notFoundPage('Este cliente ya no está registrado.'),{status:404,headers:htmlHeaders});
 const customer={...JSON.parse(crow.data),id:link.customer_id},companyRow=await env.DB.prepare("SELECT data FROM entities WHERE workspace_id=? AND kind='companies' AND id=? AND deleted=0").bind(ws,customer.companyId).first(),company=companyRow?JSON.parse(companyRow.data):{name:'Servicio técnico'};
 const equipment=(await env.DB.prepare("SELECT id,data FROM entities WHERE workspace_id=? AND kind='equipment' AND deleted=0 AND json_extract(data,'$.customerId')=? LIMIT 300").bind(ws,link.customer_id).all()).results.map(r=>({...JSON.parse(r.data),id:r.id}));
 const reports=await rowsOf(env,"SELECT data FROM entities WHERE workspace_id=? AND kind='reports' AND deleted=0 AND json_extract(data,'$.status')='Emitido' AND (json_extract(data,'$.customerRef')=? ) ORDER BY json_extract(data,'$.serviceDate') DESC LIMIT 300",ws,link.customer_id);
 const orders=await rowsOf(env,"SELECT data FROM entities WHERE workspace_id=? AND kind='workOrders' AND deleted=0 AND json_extract(data,'$.customerId')=? LIMIT 500",ws,link.customer_id);
 const contracts=await rowsOf(env,"SELECT data FROM entities WHERE workspace_id=? AND kind='contracts' AND deleted=0 AND json_extract(data,'$.customerId')=? LIMIT 50",ws,link.customer_id);
 const tokens={};for(const t of (await env.DB.prepare('SELECT token,equipment_id FROM equipment_public WHERE workspace_id=? AND enabled=1').bind(ws).all()).results)tokens[t.equipment_id]=`${url.origin}/e/${t.token}`;
 const own=Object.fromEntries(equipment.map(q=>[q.id,tokens[q.id]]).filter(x=>x[1]));
 return new Response(portalHtml(portalCard({customer,company,equipment,reports,orders,contracts,publicTokens:own})),{headers:htmlHeaders});
}
