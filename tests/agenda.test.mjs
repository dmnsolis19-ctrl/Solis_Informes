import test from 'node:test';
import assert from 'node:assert/strict';
import {parseDates,entriesOf,dayState,nextFree,checkSlot,answerAvailability,describeAnswer,minutesOf,DAY_MINUTES,addDays,dayLabel} from '../public/js/agenda.js';
import {newOperation,normalizeOperation} from '../public/js/operations.js';

const today = '2026-12-29'; // martes
const cita = (o = {}) => ({...newOperation('workOrders', 'c1'), agenda: '1', type: 'Orden de trabajo', status: 'Planificada', name: 'Visita · Cliente Ficticio', dueDate: '2027-01-07', ownerId: 'u1', owner: 'ana@ficticia.test', ...o});

test('entiende fechas escritas como las diría una persona', () => {
  const q = t => parseDates(t, today);
  assert.deepEqual(q('¿Tengo ocupado el 7 y el 8?'), ['2027-01-07', '2027-01-08']);
  assert.deepEqual(q('7, 8 y 9 de enero'), ['2027-01-07', '2027-01-08', '2027-01-09']);
  assert.deepEqual(q('del 7 al 10'), ['2027-01-07', '2027-01-08', '2027-01-09', '2027-01-10']);
  assert.deepEqual(q('entre el 12 y el 14'), ['2027-01-12', '2027-01-13', '2027-01-14']);
  assert.deepEqual(q('mañana'), ['2026-12-30']); assert.deepEqual(q('pasado mañana'), ['2026-12-31']); assert.deepEqual(q('en 3 días'), ['2027-01-01']);
  assert.deepEqual(q('el lunes'), ['2027-01-04']); assert.deepEqual(q('15/01'), ['2027-01-15']); assert.deepEqual(q('el 3 de febrero'), ['2027-02-03']);
  assert.equal(q('la próxima semana').length, 5); assert.equal(q('la próxima semana')[0], '2027-01-04');
  assert.deepEqual(q('a las 9 el 15'), ['2027-01-15'], 'la hora no se confunde con un día');
  assert.deepEqual(q('hola, ¿cómo estás?'), []);
});
test('la duración y el estado del día se calculan por persona', () => {
  const list = [cita({durationMinutes: '120', startTime: '09:00'}), cita({id: 'x2', durationMinutes: '', name: 'Sin duración'})];
  assert.equal(minutesOf(list[1]), 240, 'sin duración cuenta media jornada');
  const s = dayState(list, '2027-01-07'); assert.equal(s.used, 360); assert.equal(s.status, 'partial'); assert.equal(dayState(list, '2027-01-08').status, 'free');
  list.push(cita({id: 'x3', durationMinutes: '240'})); assert.equal(dayState(list, '2027-01-07').status, 'full');
});
test('solo cuentan las citas abiertas de la empresa, filtradas por persona', () => {
  const rows = [cita(), cita({id: 'b', ownerId: 'u2'}), cita({id: 'c', status: 'Cancelada'}), cita({id: 'd', companyId: 'otra'}), cita({id: 'e', type: 'Plan de mantenimiento'}), cita({id: 'f', _sync: {deleted: true}})];
  assert.deepEqual(entriesOf(rows, 'c1').map(v => v.id).sort(), ['b', rows[0].id].sort());
  assert.deepEqual(entriesOf(rows, 'c1', 'u2').map(v => v.id), ['b']);
});
test('sugiere los próximos días libres saltando fines de semana y días llenos', () => {
  const full = cita({durationMinutes: '480', dueDate: '2027-01-08'});
  const free = nextFree([full], '2027-01-07', {count: 3}).map(s => s.date);
  assert.deepEqual(free, ['2027-01-07', '2027-01-11', '2027-01-12'], 'el 8 está lleno y 9-10 es fin de semana');
});
test('avisa si la cita nueva se cruza con otra de la misma persona', () => {
  const rows = [cita({startTime: '09:00', durationMinutes: '120'})];
  const base = {dueDate: '2027-01-07', ownerId: 'u1', durationMinutes: '60'};
  assert.equal(checkSlot(rows, 'c1', {...base, startTime: '10:00'}).overlaps.length, 1);
  assert.equal(checkSlot(rows, 'c1', {...base, startTime: '11:00'}).overlaps.length, 0);
  assert.equal(checkSlot(rows, 'c1', {...base, startTime: '10:00', ownerId: 'u2'}).overlaps.length, 0, 'otra persona no se cruza');
  assert.ok(checkSlot(rows, 'c1', {...base, durationMinutes: '480'}).full);
});
test('responde «¿tengo ocupado el 7 y el 8?» con los días libres y quiénes están disponibles', () => {
  const rows = [cita({startTime: '09:00', durationMinutes: '480', name: 'Tablero · Cliente A'}), cita({id: 'o', ownerId: 'u2', dueDate: '2027-01-08', name: 'Visita · Cliente B', durationMinutes: '60'})];
  const people = [{id: 'u1', email: 'ana@ficticia.test', role: 'technician'}, {id: 'u2', email: 'luis@ficticia.test', role: 'technician'}];
  const mine = answerAvailability(rows, 'c1', '¿tengo ocupado el 7 y el 8?', today, {scope: 'u1', people});
  assert.deepEqual(mine.rows.map(r => r.status), ['full', 'free']); assert.equal(mine.suggestions[0], '2027-01-11');
  const text = describeAnswer(mine, 'Ana'); assert.match(text, /jueves 7 de enero: ocupado todo el día/); assert.match(text, /viernes 8 de enero: libre/); assert.match(text, /Próximos días libres/);
  const all = answerAvailability(rows, 'c1', 'el 7', today, {scope: 'all', people}); assert.deepEqual(all.rows[0].freePeople, ['luis@ficticia.test']);
  assert.match(describeAnswer(answerAvailability(rows, 'c1', 'hola', today)), /No entendí/);
  assert.equal(dayLabel('2027-01-07'), 'jueves 7 de enero'); assert.equal(addDays('2027-01-31', 1), '2027-02-01');
});
test('la cita valida hora, duración y largos antes de guardarse', () => {
  assert.equal(normalizeOperation('workOrders', cita({startTime: '09:30', durationMinutes: '90'})).startTime, '09:30');
  for (const bad of [{startTime: '25:00'}, {startTime: '9:3'}, {durationMinutes: '2'}, {durationMinutes: 'abc'}, {durationMinutes: '5000'}, {agenda: 'si'}, {contactPhone: 'x'.repeat(41)}]) assert.throws(() => normalizeOperation('workOrders', cita(bad)), /inválid|largo/i);
});
