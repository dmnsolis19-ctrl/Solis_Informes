import test from 'node:test';
import assert from 'node:assert/strict';
import {newCompany,newReport} from '../public/js/domain.js';
import {latestForEquipment,carryOver} from '../public/js/carry-over.js';
const c={...newCompany(),id:'c1',name:'SOLIS'};
const mk=(folio,date,extra={})=>Object.assign(newReport('generator',c,folio),{equipmentRef:'eq1',serviceDate:date,updatedAt:date+'T10:00:00Z'},extra);
test('toma la visita más reciente del mismo equipo y empresa',()=>{
 const a=mk('A','2026-01-10'),b=mk('B','2026-03-10'),other=Object.assign(mk('C','2026-05-01'),{equipmentRef:'eq2'}),del=Object.assign(mk('D','2026-06-01'),{_sync:{deleted:true}});
 assert.equal(latestForEquipment([a,b,other,del],'eq1','c1').folio,'B');assert.equal(latestForEquipment([a],'eq9','c1'),null);assert.equal(latestForEquipment([a],'eq1','otra'),null);
});
test('arrastra contactos y pendientes, pero nunca lecturas, textos, fotos ni firmas',()=>{
 const prev=mk('PREV','2026-03-10',{technician:'Juan',customerName:'María',customerEmail:'m@x.cl',site:'Planta',objective:'Objetivo viejo',conclusions:'Viejas',clientSignature:'data:image/png;base64,AAAA',photos:[{id:'p',dataUrl:'x',caption:'y'}],schedule:{hourmeter:'1200',interval:'250',avgDailyHours:'8'},findings:[{id:'f1',title:'Fuga de aceite',recommendation:'Cambiar sello',status:'Pendiente'},{id:'f2',title:'Cerrado',status:'Resuelto'}]});
 prev.measurements[0].value='230';
 const out=carryOver(prev);
 assert.equal(out.technician,'Juan');assert.equal(out.customerEmail,'m@x.cl');assert.deepEqual(out.schedule,{interval:'250',avgDailyHours:'8',hourmeter:''});
 assert.match(out.initialCondition,/PREV/);assert.match(out.initialCondition,/Fuga de aceite — Cambiar sello/);assert.doesNotMatch(out.initialCondition,/Cerrado/);
 for(const k of ['objective','conclusions','photos','measurements','clientSignature','technicianSignature','workPerformed','folio','id'])assert.equal(k in out,false,k);
 assert.deepEqual(carryOver(null),{});
});
