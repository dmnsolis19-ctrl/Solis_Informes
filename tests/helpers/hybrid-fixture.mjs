// Informe sintético de sistema híbrido: sin datos reales de clientes ni credenciales.
import {newReport,uid} from '../../public/js/domain.js';
import {applySignature} from '../../public/js/signing.js';
export const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jTZkAAAAASUVORK5CYII=';
export function makeHybridFixture(company,folio='PH-2026-0001'){
 const r=newReport('hybrid',company,folio);
 Object.assign(r,{customerCompany:'Cliente de Prueba SpA',customerName:'María Soto',customerRole:'Administradora',site:'Predio de ejemplo, Región de Valparaíso',technician:'Juan Pérez',technicianRole:'Ingeniero de servicio',workOrder:'OT-DEMO-01',
  objective:'Poner en marcha el sistema híbrido y verificar la lógica de arranque y parada del generador.',
  scope:'Inversores, banco de baterías, generador diésel con controlador y paneles fotovoltaicos.',
  workPerformed:'Se configuraron los parámetros de sincronización, se ejecutaron las pruebas en Modo 1 (solo generador) y Modo 2 (generador y paneles).',
  conclusions:'El sistema opera de forma estable en ambos modos con los parámetros registrados.',result:'Con observaciones',serviceDate:'2026-05-01'});
 r.measurements.forEach((m,i)=>{m.value=String(10+i);});
 r.checklist.forEach(i=>{i.condition='Conforme';});r.checklist[2].condition='Atención';r.checklist[2].notes='Frecuencia en vacío ajustada a 52 Hz durante la prueba.';
 r.customSections.forEach((s,i)=>{s.content='Contenido de ejemplo '+(i+1)+'.';});
 r.photos=[1,2,3].map(n=>({id:'ph'+n,dataUrl:png,caption:'Fotografía de prueba '+n+'.',tag:'',takenAt:'',geo:''}));
 r.findings=[{id:'f1',title:'Ajuste de umbral nocturno',description:'El umbral de arranque nocturno quedó en 30 %.',priority:'Media',recommendation:'Revisar tras una semana de operación.',owner:'',dueDate:'',status:'Pendiente',resolution:'',equipmentTag:'',photoIds:['ph1']}];
 r.history=[{at:r.createdAt,action:'Informe creado'}];
 return r;
}
// Aplica las dos firmas con el informe Aprobado y lo devuelve en ese estado.
export function sign(r){r.status='Aprobado';let x=applySignature(r,'technician',{signature:png,name:r.technician,role:r.technicianRole,at:'2026-05-01T12:00:00.000Z'});x=applySignature(x,'client',{signature:png,name:r.customerName,role:r.customerRole,at:'2026-05-01T13:00:00.000Z'});return x;}
