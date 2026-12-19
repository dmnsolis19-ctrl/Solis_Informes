// Reglas puras de firma para plantillas firmables (técnico responsable + cliente).
import {templates,safeImage} from './domain.js';
export const SIGN_PARTIES=['technician','client'];
export const isSignable=r=>Boolean(templates[r?.template]?.signable);
export const clientSigned=r=>Boolean(r?.clientSignature);
// La firma se captura con el informe Aprobado; al emitir queda sellada por la integridad.
export const canCaptureSignature=(r,party)=>isSignable(r)&&r.status==='Aprobado'&&SIGN_PARTIES.includes(party)&&!clientSigned(r);
export const canReturnToDraft=r=>!(isSignable(r)&&clientSigned(r));
export function signatureProblem(r,party,{signature,name}={}){
 if(!isSignable(r))return 'Esta plantilla no requiere firmas.';
 if(!SIGN_PARTIES.includes(party))return 'Firmante inválido.';
 if(r.status==='Emitido')return 'El informe está emitido y sellado. Crea una nueva revisión para firmar de nuevo.';
 if(r.status!=='Aprobado')return 'El informe debe estar Aprobado para firmarse.';
 if(clientSigned(r))return 'El cliente ya firmó. El informe no admite más cambios de firma; crea una nueva revisión.';
 if(!String(name||'').trim())return 'Ingresa el nombre del firmante.';
 if(String(name).length>120)return 'El nombre del firmante es demasiado largo.';
 if(!signature||!safeImage(signature)||!String(signature).startsWith('data:image/png'))return 'La firma debe ser un trazo dibujado (PNG).';
 if(String(signature).length>1000000)return 'La firma es demasiado grande.';
 return '';
}
// Devuelve una copia del informe con la firma aplicada; lanza Error si la regla no se cumple.
export function applySignature(r,party,{signature,name,role='',at=new Date().toISOString(),log=true}){
 const problem=signatureProblem(r,party,{signature,name});if(problem)throw new Error(problem);
 const copy=structuredClone(r),who=String(name).trim(),cargo=String(role||'').trim().slice(0,120);
 if(party==='technician'){copy.technicianSignature=signature;copy.technicianSignedAt=at;copy.technician=who;copy.technicianRole=cargo;}
 else{copy.clientSignature=signature;copy.clientSignedAt=at;copy.customerName=who;copy.customerRole=cargo;}
 copy.updatedAt=at;if(log)copy.history=[...(copy.history||[]),{at,action:`Firma ${party==='technician'?'del técnico responsable':'del cliente'}: ${who}`}];
 return copy;
}
