import test from 'node:test';
import assert from 'node:assert/strict';
import {hourForecast, reliability, tone, contractStatus, lowParts, applyMovement, partMovements, calibrationState, instrumentAlerts, compareReports, assetTree, descendants, searchAll, onboardingSteps, syncSummary, exportSheets, addDaysIso, daysBetween, isCorrective} from '../public/js/insights.js';
import {writeXlsx, readXlsx} from '../public/js/xlsx.js';
const TODAY = '2026-12-19';
const rep = (o = {}) => ({id: 'r' + Math.random(), companyId: 'c1', folio: 'M-' + Math.random(), revision: 0, status: 'Emitido', serviceDate: '2026-12-05', equipmentRef: 'e1', maintenanceType: 'Preventivo', schedule: {hourmeter: '1674,93', interval: '250', avgDailyHours: '10'}, findings: [], measurements: [], checklist: [], ...o});
const eq = (o = {}) => ({id: 'e1', companyId: 'c1', tag: 'GE-01', name: 'Grupo', ...o});

test('hourForecast usa el último informe, estima horas actuales y la fecha del próximo mantenimiento', () => {
  const [f] = hourForecast([eq()], [rep()], TODAY);
  assert.equal(f.nextHours, 1924.93); assert.equal(f.current, 1814.9); assert.equal(f.remaining, 110); assert.equal(f.daysLeft, 11); assert.equal(f.date, '2026-12-30'); assert.equal(f.state, 'Próximo');
  const vencido = hourForecast([eq({hourmeter: '1950', hourmeterDate: TODAY, avgDailyHours: '8'})], [rep()], TODAY)[0];
  assert.equal(vencido.state, 'Vencido'); assert.equal(vencido.date, TODAY); assert.equal(vencido.source, 'lectura del catálogo');
  assert.equal(hourForecast([eq()], [], TODAY).length, 0);
  const soloCatalogo = hourForecast([eq({hourmeter: '100', hourmeterDate: TODAY, hourInterval: '500', avgDailyHours: '5'})], [], TODAY)[0];
  assert.equal(soloCatalogo.nextHours, 600); assert.equal(soloCatalogo.state, 'Al día');
});
test('reliability calcula correctivos, MTBF, resolución y cumplimiento', () => {
  const reports = [rep({serviceDate: '2026-03-01', maintenanceType: 'Correctivo'}), rep({serviceDate: '2026-05-01', maintenanceType: 'Correctivo'}), rep({serviceDate: '2026-09-01', maintenanceType: 'Emergencia'}), rep({serviceDate: '2026-12-01', findings: [{title: 'x', status: 'Pendiente'}]}), rep({serviceDate: '2024-01-01', maintenanceType: 'Correctivo'})];
  const tasks = [{equipmentId: 'e1', status: 'Resuelta', createdAt: '2026-06-01T00:00:00Z', updatedAt: '2026-06-11T00:00:00Z'}, {equipmentId: 'e1', status: 'Pendiente'}];
  const visits = [{equipmentId: 'e1', status: 'Completada', dueDate: '2026-10-01', type: 'Orden de trabajo'}, {equipmentId: 'e1', status: 'Planificada', dueDate: '2026-11-01', type: 'Orden de trabajo'}];
  const [r] = reliability([eq(), eq({id: 'e2', tag: 'B'})], reports, tasks, visits, TODAY);
  assert.equal(r.equipment.id, 'e1'); assert.equal(r.services, 4); assert.equal(r.correctives, 3); assert.equal(r.preventives, 1);
  assert.equal(r.mtbfDays, Math.round((daysBetween('2026-03-01', '2026-05-01') + daysBetween('2026-05-01', '2026-09-01')) / 2));
  assert.equal(r.mttrDays, 10); assert.equal(r.openTasks, 1); assert.equal(r.openFindings, 1); assert.equal(r.compliancePct, 50); assert.equal(r.daysSinceService, 18);
  assert.ok(isCorrective({maintenanceType: 'Reparación'}));
});
test('tone compara contra la meta', () => {
  assert.equal(tone(95, 90), 'ok'); assert.equal(tone(82, 90), 'warn'); assert.equal(tone(50, 90), 'bad'); assert.equal(tone(null, 90), 'none');
  assert.equal(tone(25, 30, false), 'ok'); assert.equal(tone(34, 30, false), 'warn'); assert.equal(tone(60, 30, false), 'bad');
});
test('contractStatus detecta vencimiento y cuenta las visitas entregadas del año contractual', () => {
  const c = {customerId: 'k1', siteId: '', status: 'Vigente', startDate: '2026-02-01', endDate: '2027-06-30', visitsPerYear: '4', responseHours: '24'};
  const visits = [{customerId: 'k1', status: 'Completada', dueDate: '2026-04-01', type: 'Orden de trabajo'}, {customerId: 'k1', status: 'Completada', dueDate: '2026-08-01', type: 'Orden de trabajo'}, {customerId: 'k2', status: 'Completada', dueDate: '2026-08-01', type: 'Orden de trabajo'}];
  const s = contractStatus(c, [], visits, TODAY);
  assert.equal(s.state, 'Vigente'); assert.equal(s.delivered, 2); assert.equal(s.pct, 50); assert.equal(s.committed, 4);
  assert.equal(contractStatus({...c, endDate: '2027-01-10'}, [], [], TODAY).state, 'Por vencer');
  assert.equal(contractStatus({...c, endDate: '2026-12-01'}, [], [], TODAY).state, 'Vencido');
  assert.equal(contractStatus({...c, status: 'Cancelado'}, [], [], TODAY).state, 'Cancelado');
  assert.equal(contractStatus({...c, startDate: '2027-02-01', endDate: '2028-01-01'}, [], [], TODAY).state, 'Por iniciar');
});
test('repuestos: bajo mínimo y movimientos que no dejan existencias negativas', () => {
  const p = {id: 'p1', name: 'Filtro', stock: '3', minStock: '2', status: 'Activo', history: ''};
  assert.equal(lowParts([p]).length, 0); assert.equal(lowParts([{...p, stock: '2'}]).length, 1); assert.equal(lowParts([{...p, stock: '0', status: 'Descontinuado'}]).length, 0);
  const out = applyMovement(p, {type: 'Salida', qty: '2', ref: 'M-001', date: TODAY, by: 'Ana'});
  assert.equal(out.stock, '1'); assert.equal(partMovements(out)[0].ref, 'M-001'); assert.equal(partMovements(out)[0].stock, 1);
  assert.equal(applyMovement(out, {type: 'Entrada', qty: '4', date: TODAY}).stock, '5'); assert.equal(applyMovement(out, {type: 'Ajuste', qty: '0', date: TODAY}).stock, '0');
  assert.throws(() => applyMovement(p, {type: 'Salida', qty: '5'}), /suficientes/); assert.throws(() => applyMovement(p, {type: 'Salida', qty: 'x'}), /cantidad/); assert.throws(() => applyMovement(p, {type: 'Otro', qty: '1'}), /inválido/);
  let q = p; for (let i = 0; i < 200; i++) q = applyMovement({...q, stock: '10'}, {type: 'Entrada', qty: '1', date: TODAY}); assert.equal(partMovements(q).length, 150);
});
test('instrumentos: estado de calibración y alertas', () => {
  assert.equal(calibrationState({calibrationDue: '2026-12-01'}, TODAY).state, 'Vencida'); assert.equal(calibrationState({calibrationDue: '2027-01-10'}, TODAY).state, 'Por vencer');
  assert.equal(calibrationState({calibrationDue: '2027-06-10'}, TODAY).state, 'Vigente'); assert.equal(calibrationState({}, TODAY).state, 'Sin fecha'); assert.equal(calibrationState({status: 'Fuera de servicio', calibrationDue: '2030-01-01'}, TODAY).state, 'Fuera de servicio');
  assert.deepEqual(instrumentAlerts([{name: 'a', calibrationDue: '2026-12-01'}, {name: 'b', calibrationDue: '2028-01-01'}, {name: 'c', calibrationDue: '2027-01-05'}], TODAY).map(x => x.inst.name), ['a', 'c']);
});
test('compareReports resalta variaciones, cambios de inspección y hallazgos nuevos/cerrados', () => {
  const a = {serviceDate: '2026-06-01', measurements: [{label: 'Tensión L1', unit: 'V', value: '220'}, {label: 'Presión', unit: 'bar', value: '4'}, {label: 'Solo antes', unit: 'x', value: '1'}], checklist: [{label: 'Filtro', condition: 'Atención'}], findings: [{title: 'Fuga de aceite', status: 'Pendiente'}, {title: 'Ruido', status: 'Pendiente'}]};
  const b = {serviceDate: '2026-12-05', measurements: [{label: 'tensión l1', unit: 'v', value: '231'}, {label: 'Presión', unit: 'bar', value: 'n/d'}, {label: 'Nueva', unit: 'x', value: '2'}], checklist: [{label: 'Filtro', condition: 'Conforme'}], findings: [{title: 'Fuga de aceite', status: 'Resuelto'}, {title: 'Batería baja', status: 'Pendiente'}, {title: 'Ruido', status: 'Pendiente'}]};
  const c = compareReports(a, b);
  assert.equal(c.days, 187); assert.equal(c.measurements[0].delta, 11); assert.equal(c.measurements[0].pct, 5); assert.equal(c.measurements[1].delta, null);
  assert.ok(c.measurements.find(m => m.label === 'Nueva').isNew); assert.ok(c.measurements.find(m => m.label === 'Solo antes').removed);
  assert.deepEqual(c.checks, [{label: 'Filtro', before: 'Atención', after: 'Conforme'}]);
  assert.deepEqual([c.findings.new.map(f => f.title), c.findings.closed.map(f => f.title), c.findings.persistent.map(f => f.title)], [['Batería baja'], ['Fuga de aceite'], ['Ruido']]);
});
test('assetTree ordena principales y componentes, y tolera ciclos y padres inexistentes', () => {
  const list = [{id: 'c', tag: 'C', parentId: 'b'}, {id: 'a', tag: 'A'}, {id: 'b', tag: 'B', parentId: 'a'}, {id: 'x', tag: 'X', parentId: 'zzz'}, {id: 'y', tag: 'Y', parentId: 'z'}, {id: 'z', tag: 'Z', parentId: 'y'}];
  const t = assetTree(list);
  assert.deepEqual(t.slice(0, 3).map(r => [r.equipment.id, r.level]), [['a', 0], ['b', 1], ['c', 2]]); assert.equal(t.length, 6); assert.equal(new Set(t.map(r => r.equipment.id)).size, 6);
  assert.deepEqual([...descendants(list, 'a')].sort(), ['b', 'c']);
});
test('searchAll encuentra por folio, TAG, serie, hallazgo, repuesto e instrumento sin distinguir tildes', () => {
  const state = {companyId: 'c1', reports: [{id: 'r1', companyId: 'c1', folio: 'M-0007', title: 'Mantención', customerCompany: 'Minera Ñuble', status: 'Emitido', serviceDate: TODAY, findings: [{title: 'Fuga de combustible', status: 'Pendiente', priority: 'Alta'}], equipment: {}}, {id: 'r2', companyId: 'c2', folio: 'M-0007', title: 'Otra empresa', findings: []}],
    equipment: [{id: 'e1', companyId: 'c1', tag: 'GE-01', name: 'Grupo', serial: 'S-99'}], customers: [], sites: [], tasks: [], workOrders: [], parts: [{id: 'p', companyId: 'c1', name: 'Filtro de aceite', code: 'FA-1'}], instruments: [{id: 'i', companyId: 'c1', name: 'Multímetro', code: 'MM-1'}], contracts: []};
  assert.deepEqual(searchAll(state, 'm-0007').map(r => r.id), ['r1']); assert.equal(searchAll(state, 'ge-01')[0].group, 'Equipos'); assert.equal(searchAll(state, 's-99')[0].action, 'equipment');
  assert.equal(searchAll(state, 'combustible')[0].group, 'Hallazgos abiertos'); assert.equal(searchAll(state, 'nuble')[0].group, 'Informes'); assert.equal(searchAll(state, 'fa-1')[0].group, 'Repuestos'); assert.equal(searchAll(state, 'multimetro')[0].group, 'Instrumentos'); assert.deepEqual(searchAll(state, 'a'), []);
});
test('onboardingSteps marca solo lo que ya existe', () => {
  const base = {companyId: 'c1', companies: [{id: 'c1', name: 'Solis', phone: '1'}], reports: [], customers: [], sites: [], equipment: [], workOrders: []};
  assert.deepEqual(onboardingSteps(base).filter(s => s.done).map(s => s.id), ['company']);
  const full = {...base, signedIn: true, customers: [{companyId: 'c1'}], sites: [{companyId: 'c1'}], equipment: [{companyId: 'c1'}], reports: [{companyId: 'c1', status: 'Emitido'}], workOrders: [{companyId: 'c1', type: 'Plan de mantenimiento'}]};
  assert.equal(onboardingSteps(full).every(s => s.done), true);
});
test('syncSummary separa pendientes, conflictos y errores', () => {
  const s = syncSummary({reports: [{id: 1, _sync: {dirty: true}}, {id: 2, _sync: {conflict: true}}, {id: 3, _sync: {error: 'x', dirty: true}}, {id: 4, _sync: {dirty: true, deleted: true}}, {id: 5}]});
  assert.deepEqual([s.pending.length, s.conflicts.length, s.errors.length], [1, 1, 1]);
});
test('exportSheets genera todas las hojas y se puede escribir y leer como Excel', async () => {
  const state = {companyId: 'c1', reports: [rep()], equipment: [eq({parentId: ''})], customers: [], sites: [], tasks: [], workOrders: [], parts: [{id: 'p', companyId: 'c1', name: 'Filtro', stock: '3', minStock: '2'}], instruments: [], contracts: []};
  const sheets = exportSheets(state, TODAY); assert.deepEqual(sheets.map(s => s.name), ['Equipos', 'Informes', 'Hallazgos', 'Visitas', 'Planes', 'Acciones', 'Repuestos', 'Instrumentos', 'Contratos', 'Confiabilidad']);
  const back = await readXlsx(writeXlsx(sheets)); assert.equal(back[0].rows[1][0], 'GE-01'); assert.equal(back[6].rows[1][1], 'Filtro'); assert.equal(back.length, 10);
  assert.equal(addDaysIso('2026-12-31', 1), '2027-01-01');
});
