import test, {before, after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {loadPlaywright, startServer, sampleCsv, createCompany, eventually, SETUP_TOKEN} from './helpers.mjs';
import {totpCode, base32Decode} from '../worker/totp.js';

let server, browser;
before(async () => { const {chromium} = await loadPlaywright(); server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); server?.stop(); });
// Doble clic determinista: dos clic seguidos en el mismo turno del navegador (como un doble clic muy rápido), sin que el segundo caiga sobre
// lo que haya debajo si el primero ya cerró el diálogo o cambió de pantalla.
const doubleClick = locator => locator.evaluate(el => { el.click(); el.click(); });
// En la primera visita el service worker se instala, toma el control y la app se recarga sola (controllerchange). Esa recarga puede caer
// en medio de la prueba si hay carga, así que se espera a tener el documento ya controlado antes de seguir. Cada documento anota al
// nacer si ya lo controlaba un service worker (newPage); el primero no, el recargado sí. Si la recarga cae sobre una lectura, se reintenta.
const openApp = async (page, url = server.url) => {
  await page.goto(url, {waitUntil: 'networkidle'});
  await eventually(async () => assert.equal(await page.evaluate(() => window.__bornControlled), true, 'el documento aún no está controlado por el service worker'), {timeout: 30000});
  await page.waitForLoadState('networkidle');
};
const newPage = async (options = {}) => { const context = await browser.newContext({viewport: {width: 1280, height: 1000}, ...options}), page = await context.newPage(); await page.addInitScript(() => { window.__bornControlled = !!navigator.serviceWorker?.controller; }); page.errors = []; page.on('pageerror', e => page.errors.push(e.message)); return {context, page}; };

test('la aplicación se abre sin conexión después de la primera visita', async () => {
  const {context, page} = await newPage();
  await openApp(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload({waitUntil: 'networkidle'});
  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector('text=Vista general');
  assert.match(await page.title(), /SOLIS Field/);
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('importar un CSV crea gráficos que aparecen en la vista previa del documento', async () => {
  const {context, page} = await newPage();
  const csv = path.join(mkdtempSync(path.join(tmpdir(), 'csv-')), 'energia.csv');
  sampleCsv(csv);
  await openApp(page);
  await createCompany(page);
  await page.getByText('Nuevo informe').first().click();
  await page.getByText('Almacenamiento con baterías y gestión de energía').click();
  await page.locator('button').filter({hasText: 'Mediciones'}).first().click();
  await page.getByText('Importar datos (CSV)').click();
  await page.setInputFiles('#csv-file', csv);
  await page.waitForSelector('#csv-time');
  await page.fill('#csv-tz', 'America/Santiago');
  await page.getByText('Agregar gráficos').click();
  await page.waitForSelector('text=Gráfico 2');
  await page.locator('button', {hasText: 'Vista previa'}).first().click();
  const frame = page.frameLocator('#report-preview');
  await frame.locator('.doc-chart').first().waitFor();
  assert.equal(await frame.locator('.doc-chart').count(), 2);
  assert.match(await frame.locator('.doc-chart-stats').first().innerText(), /72 %/);
  assert.match(await frame.locator('.doc-chart .doc-note').nth(1).innerText(), /11,5 kWh/);
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('la verificación en dos pasos se activa y se exige al iniciar sesión', async () => {
  const {context, page} = await newPage();
  await openApp(page);
  await page.getByText('Sincronización').first().click();
  await page.fill('#login-email', 'admin@e2e.test'); await page.fill('#login-password', 'e2e-password-12345');
  await page.locator('summary', {hasText: 'Primer acceso'}).click();
  await page.fill('#setup-token', SETUP_TOKEN);
  await page.getByText('Conectar dispositivo').click();
  await page.waitForSelector('text=Cerrar sesión');
  await page.getByText('Verificación en dos pasos').click();
  await page.getByText('Comenzar').click();
  const secret = (await page.locator('.modal code').innerText()).replaceAll(' ', '');
  await page.fill('#twofa-code', await totpCode(base32Decode(secret)));
  await page.locator('button', {hasText: 'Activar'}).click();
  await page.waitForSelector('.recovery-codes');
  assert.equal((await page.locator('.recovery-codes').innerText()).trim().split(/\s+/).length, 8);
  await page.getByText('Ya los guardé').click();
  await page.getByText('Cerrar sesión').click();
  await page.getByText('Sincronización').first().click();
  await page.fill('#login-email', 'admin@e2e.test'); await page.fill('#login-password', 'e2e-password-12345');
  assert.equal(await page.locator('#login-code-field').isHidden(), true);
  await page.getByText('Conectar dispositivo').click();
  await page.locator('#login-code-field').waitFor({state: 'visible'});
  await page.fill('#login-code', await totpCode(base32Decode(secret), Date.now() + 30000));
  await page.getByText('Conectar dispositivo').click();
  await page.waitForSelector('text=Cerrar sesión');
  await context.close();
});

test('las plantillas nuevas aparecen por especialidad y crean informes válidos', async () => {
  const {context, page} = await newPage();
  await openApp(page);
  await createCompany(page);
  await page.getByText('Plantillas').first().click();
  await page.selectOption('#template-group', 'water');
  await page.waitForSelector('text=Planta de tratamiento de agua (PTAP)');
  await page.getByText('Planta de tratamiento de agua (PTAP)').first().click();
  await page.waitForSelector('text=PLANTA DE AGUA');
  // El folio lleva el año del reloj del navegador, no uno fijo: la prueba también debe pasar después de fin de año.
  const year = await page.evaluate(() => new Date().getFullYear());
  assert.match(await page.locator('#content').innerText(), new RegExp(`AG-${year}-\\d{4}`));
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('el Planner lista las visitas generadas de un plan por urgencia', async () => {
  const {context, page} = await newPage();
  await openApp(page);
  await createCompany(page);
  await page.evaluate(async () => {
    const db = await import('/js/store.js'), {newCatalog} = await import('/js/catalogs.js'), {addDays} = await import('/js/planner.js'), {localDate} = await import('/js/domain.js');
    const companyId = (await db.all('companies'))[0].id, today = localDate();
    const customer = Object.assign(newCatalog('customers', companyId), {name: 'Cliente Planner'}); await db.saveEntity('customers', customer);
    const asset = Object.assign(newCatalog('equipment', companyId), {name: 'Equipo Planner', tag: 'EQ-1', customerId: customer.id}); await db.saveEntity('equipment', asset);
    const plan = (name, anchorDate) => Object.assign(newCatalog('workOrders', companyId), {name, type: 'Plan de mantenimiento', customerId: customer.id, equipmentId: asset.id, anchorDate, dueDate: anchorDate, intervalDays: '30', status: 'Planificada', planState: 'Activo'});
    await db.saveEntity('workOrders', plan('Plan futuro', addDays(today, -20)));
    await db.saveEntity('workOrders', plan('Plan hoy', today));
    await db.saveEntity('workOrders', Object.assign(newCatalog('workOrders', companyId), {name: 'Visita atrasada', type: 'Orden de trabajo', planId: 'plan-antiguo', customerId: customer.id, equipmentId: asset.id, dueDate: addDays(today, -3), status: 'Planificada'}));
  });
  await page.reload({waitUntil: 'networkidle'});
  await page.locator('nav').getByText('Planner', {exact: true}).click();
  for (const title of ['Vencidos', 'Hoy', 'Esta semana', 'Próximos 30 días']) await page.waitForSelector(`h2:text-is("${title}")`);
  const section = title => page.locator('.planner-section', {has: page.locator(`h2:text-is("${title}")`)});
  await section('Hoy').locator('text=Plan hoy').waitFor();
  await section('Vencidos').locator('text=Visita atrasada').waitFor();
  await section('Próximos 30 días').locator('text=Plan futuro').waitFor();
  assert.ok(await section('Hoy').locator('.pill', {hasText: 'Sin técnico'}).count() > 0);
  await page.selectOption('[data-ops-filter="equipmentId"]', {label: 'EQ-1 · Equipo Planner'});
  await section('Hoy').locator('text=Plan hoy').waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('crear un plan para dos equipos desde el diálogo genera sus visitas', async () => {
  const {context, page} = await newPage();
  await openApp(page);
  await createCompany(page);
  await page.evaluate(async () => {
    const db = await import('/js/store.js'), {newCatalog} = await import('/js/catalogs.js');
    const companyId = (await db.all('companies'))[0].id;
    for (const [tag, name] of [['EQ-A', 'Bomba A'], ['EQ-B', 'Bomba B']]) await db.saveEntity('equipment', Object.assign(newCatalog('equipment', companyId), {name, tag}));
  });
  await page.reload({waitUntil: 'networkidle'});
  await page.locator('nav').getByText('Planner', {exact: true}).click();
  await page.getByRole('button', {name: 'Crear plan'}).first().click();
  const dialog = page.getByRole('dialog', {name: 'Crear plan'});
  // El diálogo se arma de forma asíncrona: se mide solo cuando ya listó los dos equipos.
  await page.waitForFunction(() => document.querySelectorAll('[role=dialog] input[name=equipmentIds]').length === 2);
  const boxes = await dialog.locator('input[name=equipmentIds]').evaluateAll(list => list.map(i => { const r = i.getBoundingClientRect(), t = i.nextElementSibling.getBoundingClientRect(); return {w: Math.round(r.width), h: Math.round(r.height), gap: Math.round(t.left - r.right), label: i.nextElementSibling.textContent.trim()}; }));
  assert.deepEqual(boxes.map(b => b.label), ['EQ-A · Bomba A', 'EQ-B · Bomba B'], 'los equipos se listan ordenados por TAG');
  for (const b of boxes) assert.ok(b.w <= 24 && b.h <= 24 && b.gap <= 16, 'cada cuadro de selección es pequeño y está junto a su nombre: ' + JSON.stringify(b));
  await dialog.getByLabel('Nombre del plan').fill('Mantención mensual');
  await dialog.getByLabel('Periodicidad (días)').fill('30');
  await dialog.getByRole('button', {name: 'Crear plan'}).click();
  await dialog.getByText('Selecciona al menos un equipo.').waitFor();
  await dialog.getByLabel('EQ-A · Bomba A').check();
  await dialog.getByLabel('EQ-B · Bomba B').check();
  await doubleClick(dialog.getByRole('button', {name: 'Crear plan'}));
  await page.locator('[data-planner-visit]', {hasText: 'Mantención mensual · EQ-A'}).first().waitFor();
  await page.locator('[data-planner-visit]', {hasText: 'Mantención mensual · EQ-B'}).first().waitFor();
  const state = () => page.evaluate(async () => {
    const db = await import('/js/store.js'), {addDays} = await import('/js/planner.js'), {localDate} = await import('/js/domain.js');
    const rows = await db.all('workOrders'), today = localDate(), out = {today};
    for (const t of ['EQ-A', 'EQ-B']) {
      const plan = rows.find(r => r.type === 'Plan de mantenimiento' && r.name.endsWith(t)), vs = rows.filter(r => r.planId === plan?.id);
      out[t] = {plans: rows.filter(r => r.type === 'Plan de mantenimiento' && r.name.endsWith(t)).length, planned: vs.filter(v => v.status === 'Planificada').map(v => v.dueDate).sort(), cancelled: vs.filter(v => v.status === 'Cancelada').map(v => [v.dueDate, v.closedReason]).sort(), interval: plan?.intervalDays, planState: plan?.planState};
    }
    return out;
  });
  const grid = (today, n) => page.evaluate(async ([t, n]) => { const {addDays} = await import('/js/planner.js'); const o = []; for (let d = 0; d <= 90; d += n) o.push(addDays(t, d)); return o; }, [today, n]);
  let st = await eventually(async () => {
    const s = await state();
    assert.equal(s['EQ-A'].plans, 1); assert.equal(s['EQ-B'].plans, 1);
    assert.deepEqual(s['EQ-A'].planned, await grid(s.today, 30));
    assert.deepEqual(s['EQ-B'].planned, await grid(s.today, 30));
    return s;
  });
  const card = page.locator('[data-planner-plan]', {hasText: 'EQ-A'});
  const g30 = await grid(st.today, 30), busy = g30[1];
  // Otro dispositivo inicia una visita después de cargar la pantalla: no debe cancelarse.
  await page.evaluate(async ([date]) => {
    const db = await import('/js/store.js'), v = (await db.all('workOrders')).find(r => r.planId && r.name.endsWith('EQ-A') && r.dueDate === date);
    await db.saveEntity('workOrders', {...v, status: 'En curso'});
  }, [busy]);
  await card.getByRole('button', {name: 'Editar plan'}).click();
  await page.getByRole('dialog').getByLabel('Periodicidad (días)').fill('7');
  await page.getByRole('dialog').getByRole('button', {name: 'Guardar plan'}).click();
  await page.waitForFunction(() => !document.querySelector('[role=dialog]'));
  await page.locator('#toast', {hasText: '1 visita no se canceló porque cambió en otro dispositivo'}).waitFor();
  const g7 = await grid(st.today, 7);
  await eventually(async () => {
    st = await state();
    assert.equal(await page.evaluate(async d => (await (await import('/js/store.js')).all('workOrders')).find(r => r.planId && r.name.endsWith('EQ-A') && r.dueDate === d).status, busy), 'En curso');
    assert.deepEqual(st['EQ-A'].planned, g7);
    assert.equal(new Set(st['EQ-A'].planned).size, st['EQ-A'].planned.length);
    assert.deepEqual(st['EQ-A'].cancelled, g30.filter(d => !g7.includes(d) && d !== busy).map(d => [d, 'calendario corrido']));
    assert.equal(st['EQ-B'].interval, '30');
  });
  await card.getByRole('button', {name: 'Pausar plan'}).click();
  await page.locator('.notice', {hasText: 'pausado'}).waitFor();
  await card.getByRole('button', {name: 'Editar plan'}).click();
  await page.getByRole('dialog').getByLabel('Periodicidad (días)').fill('10');
  await page.getByRole('dialog').getByRole('button', {name: 'Guardar plan'}).click();
  await page.waitForFunction(() => !document.querySelector('[role=dialog]'));
  await eventually(async () => assert.deepEqual((await state())['EQ-A'].planned, g7));
  await card.getByRole('button', {name: 'Reanudar plan'}).click();
  await card.getByRole('button', {name: 'Pausar plan'}).waitFor();
  await eventually(async () => {
    st = await state();
    assert.equal(st['EQ-A'].planState, 'Activo');
    assert.deepEqual(st['EQ-A'].planned, (await grid(st.today, 10)).filter(d => d !== busy));
    assert.ok(st['EQ-A'].cancelled.every(([, r]) => r === 'calendario corrido'));
  });
  await card.getByRole('button', {name: 'Pausar plan'}).click();
  assert.deepEqual(page.errors, []);
  await context.close();
});

const until = (page, fn, arg) => eventually(async () => { if (!await page.evaluate(fn, arg)) throw new Error('Condición no cumplida a tiempo: ' + fn); }, {timeout: 20000});
async function plannerFixture(page) {
  await page.evaluate(async () => {
    const db = await import('/js/store.js'), {newCatalog} = await import('/js/catalogs.js'), {localDate} = await import('/js/domain.js');
    const companyId = (await db.all('companies'))[0].id, today = localDate();
    const customer = Object.assign(newCatalog('customers', companyId), {name: 'Cliente Visita'}); await db.saveEntity('customers', customer);
    const site = Object.assign(newCatalog('sites', companyId), {name: 'Planta Visita', customerId: customer.id}); await db.saveEntity('sites', site);
    const asset = Object.assign(newCatalog('equipment', companyId), {name: 'Bomba Visita', tag: 'EQ-V', customerId: customer.id, siteId: site.id}); await db.saveEntity('equipment', asset);
    await db.saveEntity('workOrders', Object.assign(newCatalog('workOrders', companyId), {name: 'Plan visita', type: 'Plan de mantenimiento', customerId: customer.id, siteId: site.id, equipmentId: asset.id, anchorDate: today, dueDate: today, intervalDays: '30', status: 'Planificada', planState: 'Activo', scope: 'Revisar sellos', reportTemplate: 'general'}));
  });
  await page.reload({waitUntil: 'networkidle'});
  await page.locator('nav').getByText('Planner', {exact: true}).click();
  await page.locator('[data-planner-visit]').first().waitFor();
}
// Aserción negativa («no aparece nada nuevo»): la app no expone una señal de que terminó de reconciliar, así que se espera a que
// las filas permanezcan idénticas en lecturas consecutivas (cada una tras dos cuadros de animación) en vez de dormir un tiempo fijo.
const stableRows = async (page, reads = 6) => {
  let last = null, same = 0;
  while (same < reads) {
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const now = JSON.stringify(await visitRows(page));
    same = now === last ? same + 1 : 0; last = now;
  }
  return JSON.parse(last);
};
const visitRows = page => page.evaluate(async () => { const db = await import('/js/store.js'); return (await db.all('workOrders')).filter(r => r.planId).map(r => ({id: r.id, type: r.type, status: r.status, dueDate: r.dueDate, reportId: r.reportId, closedReason: r.closedReason})).sort((a, b) => a.dueDate < b.dueDate ? -1 : 1); });
const gotoPlanner = async page => { await page.reload({waitUntil: 'networkidle'}); await page.locator('nav').getByText('Planner', {exact: true}).click(); };

test('cerrar una visita atrasada corriendo el calendario', async () => {
  const {context, page} = await newPage();
  await openApp(page);
  await createCompany(page);
  await plannerFixture(page);
  const today = await page.evaluate(async () => (await import('/js/domain.js')).localDate());
  const add = (d, n) => page.evaluate(async ([d, n]) => (await import('/js/planner.js')).addDays(d, n), [d, n]);
  // La primera visita (hoy) pasa a estar programada hace 4 días.
  await page.evaluate(async () => { const db = await import('/js/store.js'), {addDays} = await import('/js/planner.js'), {localDate} = await import('/js/domain.js'); const v = (await db.all('workOrders')).filter(r => r.planId).sort((a, b) => a.dueDate < b.dueDate ? -1 : 1)[0]; await db.saveEntity('workOrders', {...v, dueDate: addDays(localDate(), -4)}); });
  await gotoPlanner(page);
  const card = page.locator('[data-planner-visit]', {hasText: 'Plan visita'}).first();
  await card.getByRole('button', {name: 'Iniciar visita'}).click();
  await until(page, async () => (await (await import('/js/store.js')).all('workOrders')).some(r => r.planId && r.status === 'En curso' && r.reportId));
  const started = await page.evaluate(async () => { const db = await import('/js/store.js'), v = (await db.all('workOrders')).find(r => r.status === 'En curso'), rep = (await db.all('reports')).filter(r => r.id === v.reportId); return {n: (await db.all('reports')).length, linked: rep.length, scope: rep[0]?.scope, template: rep[0]?.template, equipmentRef: rep[0]?.equipmentRef}; });
  assert.equal(started.n, 1); assert.equal(started.linked, 1); assert.equal(started.scope, 'Revisar sellos'); assert.equal(started.template, 'general');
  const done = await add(today, -1);
  await gotoPlanner(page);
  await page.locator('[data-planner-visit]', {hasText: 'Plan visita'}).first().getByRole('button', {name: 'Abrir informe'}).waitFor();
  assert.equal(await page.evaluate(async () => (await (await import('/js/store.js')).all('reports')).length), 1);
  await page.evaluate(async d => { const db = await import('/js/store.js'), r = (await db.all('reports'))[0]; await db.saveEntity('reports', {...r, status: 'Emitido', serviceDate: d}); }, done);
  await gotoPlanner(page);
  const dialog = page.getByRole('dialog', {name: 'Esta visita se hizo con retraso'});
  await dialog.waitFor();
  await dialog.getByText(/Informe .*programada para el .*realizada el/).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Mantener calendario');
  await page.keyboard.press('Escape');
  await dialog.waitFor({state: 'detached'});
  assert.equal((await visitRows(page)).filter(v => v.status === 'En curso').length, 1);
  await gotoPlanner(page);
  await dialog.waitFor();
  await dialog.getByRole('button', {name: 'Correr calendario desde esta visita'}).click();
  await until(page, async () => (await (await import('/js/store.js')).all('workOrders')).some(r => r.planId && r.status === 'Completada'));
  await until(page, async () => (await (await import('/js/store.js')).all('workOrders')).filter(r => r.planId && r.status === 'Planificada').length === 3);
  await eventually(async () => {
    const rows = await visitRows(page), live = rows.filter(v => v.status === 'Planificada').map(v => v.dueDate);
    assert.deepEqual(live, [await add(done, 30), await add(done, 60), await add(done, 90)]);
    assert.equal(rows.filter(v => v.status === 'Completada').length, 1);
    assert.deepEqual(rows.filter(v => v.status === 'Cancelada').map(v => [v.dueDate, v.closedReason]), [[await add(today, 30), 'calendario corrido'], [await add(today, 60), 'calendario corrido'], [await add(today, 90), 'calendario corrido']]);
    assert.equal(new Set(rows.map(v => v.id)).size, rows.length);
    const plan = await page.evaluate(async () => (await (await import('/js/store.js')).all('workOrders')).find(r => r.type === 'Plan de mantenimiento'));
    assert.equal(plan.anchorDate, done); assert.equal(JSON.parse(plan.anchorHistory).length, 1);
  });
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('una visita hecha a tiempo se cierra sola y conserva el calendario', async () => {
  const {context, page} = await newPage();
  await openApp(page);
  await createCompany(page);
  await plannerFixture(page);
  const before = (await visitRows(page)).map(v => v.dueDate);
  await page.locator('[data-planner-visit]').first().getByRole('button', {name: 'Iniciar visita'}).click();
  await until(page, async () => (await (await import('/js/store.js')).all('workOrders')).some(r => r.planId && r.status === 'En curso' && r.reportId));
  await gotoPlanner(page);
  await page.evaluate(async () => { const db = await import('/js/store.js'), r = (await db.all('reports'))[0]; await db.saveEntity('reports', {...r, status: 'Emitido'}); });
  await gotoPlanner(page);
  await until(page, async () => (await (await import('/js/store.js')).all('workOrders')).some(r => r.planId && r.status === 'Completada'));
  assert.equal(await page.getByRole('dialog').count(), 0);
  await eventually(async () => {
    const rows = await visitRows(page);
    assert.deepEqual(rows.map(v => v.dueDate), before);
    assert.deepEqual(rows.map(v => v.status), ['Completada', 'Planificada', 'Planificada', 'Planificada']);
    assert.equal(new Set(rows.map(v => v.id)).size, rows.length);
  });
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('«Ya se hizo»: una visita vencida se cierra con la fecha real y el plan cuenta desde ahí', async () => {
  const {context, page} = await newPage();
  await openApp(page);
  await createCompany(page);
  await plannerFixture(page);
  const ids = await page.evaluate(async () => {
    const db = await import('/js/store.js'), {addDays} = await import('/js/planner.js'), {localDate} = await import('/js/domain.js');
    const today = localDate(), v = (await db.all('workOrders')).filter(r => r.planId).sort((a, b) => a.dueDate < b.dueDate ? -1 : 1)[0];
    await db.saveEntity('workOrders', {...v, dueDate: addDays(today, -3), manualEdit: '1', name: 'Visita olvidada'});
    return {id: v.id, planId: v.planId, done: addDays(today, -2), today};
  });
  await gotoPlanner(page);
  const card = page.locator('[data-planner-visit]', {hasText: 'Visita olvidada'});
  await card.waitFor();
  await card.getByRole('button', {name: 'Ya se hizo'}).click();
  const dlg = page.getByRole('dialog', {name: 'Marcar visita como realizada'});
  await dlg.locator('input[name=date]').fill(ids.done);
  await dlg.getByRole('button', {name: 'Marcar como realizada'}).click();
  await dlg.waitFor({state: 'detached'});
  const r = await page.evaluate(async ([id, planId]) => { const db = await import('/js/store.js'); const v = await db.get('workOrders', id), p = await db.get('workOrders', planId); return {status: v.status, notes: v.notes, anchor: p.anchorDate}; }, [ids.id, ids.planId]);
  assert.equal(r.status, 'Completada'); assert.match(r.notes, new RegExp('Realizada el ' + ids.done)); assert.equal(r.anchor, ids.done);
  await page.locator('[data-planner-visit]', {hasText: 'Visita olvidada'}).first().waitFor({state: 'detached'}).catch(() => {});
  assert.equal(await page.locator('[data-planner-visit]', {hasText: 'Visita olvidada'}).locator('text=Planificada').count(), 0);
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('doble clic en Iniciar visita crea un solo informe', async () => {
  const {context, page} = await newPage();
  await openApp(page);
  await createCompany(page);
  await plannerFixture(page);
  await doubleClick(page.locator('[data-planner-visit]').first().getByRole('button', {name: 'Iniciar visita'}));
  await until(page, async () => (await (await import('/js/store.js')).all('workOrders')).some(r => r.planId && r.status === 'En curso' && r.reportId));
  // La visita en curso y su informe ya están escritos y la app abrió el editor; el segundo clic queda bloqueado (claimStart) o solo reabre ese informe.
  await page.locator('#content [data-field]').first().waitFor();
  const out = await page.evaluate(async () => { const db = await import('/js/store.js'), reps = await db.all('reports'), v = (await db.all('workOrders')).filter(r => r.planId && r.status === 'En curso'); return {reports: reps.filter(r => r.equipmentRef).length, visits: v.length, same: v[0]?.reportId === reps[0]?.id}; });
  assert.equal(out.reports, 1); assert.equal(out.visits, 1); assert.equal(out.same, true);
  assert.deepEqual(page.errors, []);
  await context.close();
});

// Calendario del Planner: un plan lejano (no genera visitas) y visitas sembradas en fechas conocidas.
const MONTH_NAMES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
async function calendarFixture(page) {
  await openApp(page);
  await createCompany(page);
  const dates = await page.evaluate(async () => {
    const db = await import('/js/store.js'), {newCatalog} = await import('/js/catalogs.js'), {addDays} = await import('/js/planner.js'), {localDate} = await import('/js/domain.js');
    const companyId = (await db.all('companies'))[0].id, today = localDate(), now = new Date(), pad = n => String(n).padStart(2, '0');
    const last = localDate(new Date(now.getFullYear(), now.getMonth() + 1, 0)), next = localDate(new Date(now.getFullYear(), now.getMonth() + 1, 15));
    const customer = Object.assign(newCatalog('customers', companyId), {name: 'Cliente Calendario'}); await db.saveEntity('customers', customer);
    const asset = Object.assign(newCatalog('equipment', companyId), {name: 'Equipo Calendario', tag: 'EQ-CAL', customerId: customer.id}); await db.saveEntity('equipment', asset);
    const plan = Object.assign(newCatalog('workOrders', companyId), {name: 'Plan lejano', type: 'Plan de mantenimiento', customerId: customer.id, equipmentId: asset.id, anchorDate: addDays(today, 400), dueDate: addDays(today, 400), intervalDays: '30', status: 'Planificada', planState: 'Activo'});
    await db.saveEntity('workOrders', plan);
    const visit = (name, dueDate, extra = {}) => db.saveEntity('workOrders', Object.assign(newCatalog('workOrders', companyId), {name, type: 'Orden de trabajo', planId: plan.id, customerId: customer.id, equipmentId: asset.id, dueDate, status: 'Planificada', priority: 'Media'}, extra));
    await visit('Visita A', today); await visit('Visita B', today, {priority: 'Alta'}); await visit('Visita fin de mes', last); await visit('Visita mes siguiente', next);
    await visit('Visita cancelada', today, {status: 'Cancelada'});
    return {today, last, next, year: now.getFullYear(), month: now.getMonth() + 1, pad: pad(now.getMonth() + 1)};
  });
  await page.reload({waitUntil: 'networkidle'});
  return dates;
}
const monthTitle = (year, month) => `${MONTH_NAMES[month - 1]} de ${year}`;

test('el Planner alterna Lista y Calendario y recuerda la elección tras recargar', async () => {
  const {context, page} = await newPage();
  const d = await calendarFixture(page);
  await page.locator('nav').getByText('Planner', {exact: true}).click();
  const pressed = name => page.getByRole('button', {name, exact: true}).getAttribute('aria-pressed');
  await page.locator('[data-planner-visit]').first().waitFor();
  assert.equal(await pressed('Lista'), 'true'); assert.equal(await pressed('Calendario'), 'false');
  assert.equal(await page.locator('.cal-grid').count(), 0);
  await page.getByRole('button', {name: 'Calendario', exact: true}).click();
  await page.locator('.cal-grid').waitFor();
  assert.equal(await pressed('Calendario'), 'true');
  assert.equal(await page.locator('.cal-day').count() % 7, 0);
  await page.reload({waitUntil: 'networkidle'});
  await page.locator('nav').getByText('Planner', {exact: true}).click();
  await page.locator('.cal-grid').waitFor();
  assert.equal(await pressed('Calendario'), 'true');
  await page.getByRole('button', {name: 'Lista', exact: true}).click();
  await page.locator('.planner-section h2:text-is("Hoy")').waitFor();
  await page.reload({waitUntil: 'networkidle'});
  await page.locator('nav').getByText('Planner', {exact: true}).click();
  await page.locator('[data-planner-visit]').first().waitFor();
  assert.equal(await pressed('Lista'), 'true'); assert.equal(await page.locator('.cal-grid').count(), 0);
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('el calendario muestra cada visita en su día, cambia de mes y lista las visitas del día elegido', async () => {
  const {context, page} = await newPage();
  const d = await calendarFixture(page);
  await page.evaluate(() => localStorage.setItem('solis.plannerView', 'calendar'));
  await page.reload({waitUntil: 'networkidle'});
  await page.locator('nav').getByText('Planner', {exact: true}).click();
  await page.locator('.cal-grid').waitFor();
  const day = iso => page.locator(`.cal-day[data-date="${iso}"]`);
  await page.getByRole('heading', {name: monthTitle(d.year, d.month), level: 3}).waitFor();
  assert.equal(await page.locator('.cal-day:not(.outside)').count() >= 28, true);
  // Hoy: dos visitas (la cancelada no cuenta), con la de prioridad Alta primero; hoy viene seleccionado.
  await day(d.today).locator('.cal-chip', {hasText: 'Visita B'}).waitFor();
  assert.equal(await day(d.today).locator('.cal-chip').count() >= 2, true);
  assert.equal(await day(d.today).locator('.cal-chip', {hasText: 'Visita cancelada'}).count(), 0);
  assert.equal(await day(d.today).locator('.cal-chip-name').first().textContent(), 'Visita B');
  assert.match(await day(d.today).getAttribute('aria-label'), /\d+ de \w+ de \d{4}, (2|3) visitas, hoy/);
  assert.equal(await day(d.today).getAttribute('aria-pressed'), 'true');
  await day(d.last).locator('.cal-chip', {hasText: 'Visita fin de mes'}).waitFor();
  assert.equal(await page.locator('.cal-chip', {hasText: 'Visita mes siguiente'}).count(), 0, 'la visita del 15 del mes siguiente no está en la cuadrícula de este mes');
  assert.equal(await day(d.next).count(), 0);
  assert.equal(await page.locator('[data-planner-visit]', {hasText: 'Visita B'}).count(), 1);
  // Mes siguiente: aparece la visita del 15, vuelve al mes actual con Hoy.
  await page.getByRole('button', {name: 'Mes siguiente'}).click();
  const next = new Date(d.year, d.month, 1);
  await page.getByRole('heading', {name: monthTitle(next.getFullYear(), next.getMonth() + 1), level: 3}).waitFor();
  await day(d.next).locator('.cal-chip', {hasText: 'Visita mes siguiente'}).waitFor();
  assert.equal(await page.locator('[data-planner-visit]').count(), 0);
  await day(d.next).click();
  await page.locator('[data-planner-visit]', {hasText: 'Visita mes siguiente'}).waitFor();
  assert.equal(await day(d.next).getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('[data-planner-visit]').count(), 1);
  await page.locator('[data-planner-visit]').getByRole('button', {name: 'Iniciar visita'}).waitFor();
  await page.locator('[data-planner-visit]').getByRole('button', {name: 'Abrir / editar'}).waitFor();
  await page.getByRole('button', {name: 'Mes anterior'}).click();
  await page.getByRole('heading', {name: monthTitle(d.year, d.month), level: 3}).waitFor();
  await page.getByRole('button', {name: 'Mes anterior'}).click();
  const prev = new Date(d.year, d.month - 2, 1);
  await page.getByRole('heading', {name: monthTitle(prev.getFullYear(), prev.getMonth() + 1), level: 3}).waitFor();
  assert.equal(await page.locator('.cal-day:not(.outside) .cal-chip').count(), 0);
  // Los días vecinos atenuados no quedan vacíos: si hoy cae en el relleno de esa cuadrícula, conserva sus etiquetas.
  if (await day(d.today).count()) { assert.equal(await day(d.today).evaluate(el => el.classList.contains('outside')), true); await day(d.today).locator('.cal-chip', {hasText: 'Visita A'}).waitFor(); }
  await page.getByText('Elige un día para ver sus visitas.').waitFor();
  await page.getByRole('button', {name: 'Hoy', exact: true}).click();
  await page.getByRole('heading', {name: monthTitle(d.year, d.month), level: 3}).waitFor();
  await page.locator('[data-planner-visit]', {hasText: 'Visita B'}).waitFor();
  assert.equal(await page.locator('[data-planner-visit]', {hasText: 'Visita fin de mes'}).count(), d.today === d.last ? 1 : 0);
  // Navegación con teclado: el día es un botón y Enter lo selecciona.
  await day(d.last).focus(); await page.keyboard.press('Enter');
  await page.locator('[data-planner-visit]', {hasText: 'Visita fin de mes'}).waitFor();
  assert.equal(await day(d.last).getAttribute('aria-pressed'), 'true');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('el calendario del Planner no desborda a 375 px y muestra un contador por día', async () => {
  const {context, page} = await newPage({hasTouch: true});
  const d = await calendarFixture(page);
  await page.setViewportSize({width: 375, height: 800});
  await page.evaluate(() => localStorage.setItem('solis.plannerView', 'calendar'));
  await page.reload({waitUntil: 'networkidle'});
  await page.click('[data-action=menu]');
  await page.locator('nav').getByText('Planner', {exact: true}).click();
  await page.locator('.cal-grid').waitFor();
  const today = page.locator(`.cal-day[data-date="${d.today}"]`);
  assert.equal(await today.locator('.cal-chips').isVisible(), false);
  assert.match(await today.locator('.cal-count').textContent(), /^[23]$/);
  const box = await today.boundingBox();
  assert.ok(box.height >= 40 && box.width >= 40, 'el día es un objetivo táctil de al menos 40 px: ' + JSON.stringify(box));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.locator('[data-planner-visit]', {hasText: 'Visita A'}).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('el calendario avisa cuando los filtros no dejan visitas y abre el informe de una visita completada', async () => {
  const {context, page} = await newPage();
  const d = await calendarFixture(page);
  await page.evaluate(async () => {
    const db = await import('/js/store.js'), {newCatalog} = await import('/js/catalogs.js'), companyId = (await db.all('companies'))[0].id;
    await db.saveEntity('equipment', Object.assign(newCatalog('equipment', companyId), {name: 'Equipo Sin Visitas', tag: 'EQ-VACIO'}));
    const eq = (await db.all('equipment')).find(x => x.tag === 'EQ-CAL'), site = Object.assign(newCatalog('sites', companyId), {name: 'Planta Calendario', customerId: eq.customerId}); await db.saveEntity('sites', site); await db.saveEntity('equipment', {...eq, siteId: site.id});
    localStorage.setItem('solis.plannerView', 'calendar');
  });
  await page.reload({waitUntil: 'networkidle'});
  await page.locator('nav').getByText('Planner', {exact: true}).click();
  await page.locator('.cal-grid').waitFor();
  await page.selectOption('[data-ops-filter="equipmentId"]', {label: 'EQ-VACIO · Equipo Sin Visitas'});
  await page.getByText('Ninguna visita coincide con los filtros.').waitFor();
  assert.equal(await page.locator('.cal-chip').count(), 0);
  await page.getByRole('button', {name: 'Quitar filtros'}).click();
  await page.locator('.cal-day', {hasText: 'Visita B'}).first().waitFor();
  assert.equal(await page.getByText('Ninguna visita coincide con los filtros.').count(), 0);
  // Visita completada con informe vivo: ofrece «Abrir informe» y no «Iniciar visita»; abrirlo no cambia la visita.
  await page.locator('[data-planner-visit]', {hasText: 'Visita B'}).getByRole('button', {name: 'Iniciar visita'}).click();
  await until(page, async () => (await (await import('/js/store.js')).all('workOrders')).some(r => r.planId && r.status === 'En curso' && r.reportId));
  const before = await page.evaluate(async () => { const db = await import('/js/store.js'), v = (await db.all('workOrders')).find(r => r.status === 'En curso'); await db.saveEntity('workOrders', {...v, status: 'Completada', notes: 'Realizada.'}); return v.id; });
  await page.reload({waitUntil: 'networkidle'});
  await page.locator('nav').getByText('Planner', {exact: true}).click();
  const card = page.locator('[data-planner-visit]', {hasText: 'Visita B'});
  await card.waitFor();
  assert.equal(await card.getByRole('button', {name: 'Iniciar visita'}).count(), 0);
  await card.getByRole('button', {name: 'Abrir informe'}).click();
  await page.locator('#content [data-field]').first().waitFor();
  const after = await page.evaluate(async id => (await (await import('/js/store.js')).get('workOrders', id)).status, before);
  assert.equal(after, 'Completada');
  assert.deepEqual(page.errors, []);
  await context.close();
});

// Carga por técnico y reasignar. Fechas relativas a hoy (del navegador, que puede tener el reloj fijado).
async function loadFixture(page, {menu = false} = {}) {
  await openApp(page);
  if (menu) await page.click('[data-action=menu]');
  await createCompany(page);
  const info = await page.evaluate(async () => {
    const db = await import('/js/store.js'), {newCatalog} = await import('/js/catalogs.js'), {addDays} = await import('/js/planner.js'), {localDate} = await import('/js/domain.js');
    const companyId = (await db.all('companies'))[0].id, today = localDate();
    const customer = Object.assign(newCatalog('customers', companyId), {name: 'Cliente Carga'}); await db.saveEntity('customers', customer);
    const asset = Object.assign(newCatalog('equipment', companyId), {name: 'Equipo Carga', tag: 'EQ-CAR', customerId: customer.id}); await db.saveEntity('equipment', asset);
    await db.saveEntity('equipment', Object.assign(newCatalog('equipment', companyId), {name: 'Equipo Vacío', tag: 'EQ-VAC', customerId: customer.id}));
    const plan = Object.assign(newCatalog('workOrders', companyId), {name: 'Plan carga', type: 'Plan de mantenimiento', customerId: customer.id, equipmentId: asset.id, anchorDate: addDays(today, 400), dueDate: addDays(today, 400), intervalDays: '30', status: 'Planificada', planState: 'Activo', owner: 'Ana Pérez', ownerId: 'u-ana', scope: 'Revisar sellos', reportTemplate: 'general'});
    await db.saveEntity('workOrders', plan);
    const visit = (name, dueDate, extra = {}) => db.saveEntity('workOrders', Object.assign(newCatalog('workOrders', companyId), {name, type: 'Orden de trabajo', planId: plan.id, customerId: customer.id, equipmentId: asset.id, dueDate, status: 'Planificada', priority: 'Media'}, extra));
    const ana = {ownerId: 'u-ana', owner: 'Ana Pérez'}, beto = {owner: 'Beto Soto'};
    await visit('Visita A1', today, ana); await visit('Visita A2', addDays(today, 8), ana); await visit('Visita A3', addDays(today, -3), ana);
    await visit('Visita B1', addDays(today, 8), beto); await visit('Visita N1', today); await visit('Visita Hecha', today, {...ana, status: 'Completada'});
    await visit('Visita Lejana', addDays(today, 70), ana);
    // Columna de semana esperada (índice desde el lunes de esta semana) calculada con aritmética propia.
    const dn = iso => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5, dow = (new Date(dn(today) * 864e5).getUTCDay() + 6) % 7;
    return {today, later: addDays(today, 8), laterCol: Math.floor((dow + 8) / 7)};
  });
  await page.reload({waitUntil: 'networkidle'});
  return info;
}
const openLoad = async page => {
  await page.locator('nav').getByText('Planner', {exact: true}).click();
  await page.locator('[data-planner-visit]').first().waitFor();
  await page.getByRole('button', {name: 'Carga', exact: true}).click();
  await page.locator('.load-table').waitFor();
};
const loadRow = (page, name) => page.locator('.load-table tbody tr', {has: page.locator(`th:text-is("${name}")`)});
const cellAt = (page, name, col) => loadRow(page, name).locator('td').nth(col === 'overdue' ? 0 : col + 1).locator('button');
// Servidor simulado para las pruebas con sesión: la sesión vive en Node (page.session) y /api/status siempre la devuelve, así que ninguna
// comprobación de sesión en segundo plano (inicio, foco, sincronización tras guardar) puede quitarla. La sincronización responde 503
// (no 401, que sí cierra la sesión) porque estas pruebas no necesitan servidor. `people`: lista de /api/people, o null para responder 403.
async function mockServer(page, people = null) {
  page.session = null;
  await page.route('**/api/status', route => route.fulfill({contentType: 'application/json', body: JSON.stringify({configured: !!page.session, capabilities: {}, user: page.session})}));
  await page.route('**/api/sync/**', route => route.fulfill({status: 503, contentType: 'application/json', body: '{"error":"Sin sincronización en esta prueba."}'}));
  await page.route('**/api/people*', route => people ? route.fulfill({contentType: 'application/json', body: JSON.stringify({users: people})}) : route.fulfill({status: 403, contentType: 'application/json', body: '{"error":"no"}'}));
}
const asUser = async (page, user) => {
  page.session = user;
  const id = await page.evaluate(async () => { const sync = await import('/js/sync.js'); await sync.checkSession(); return sync.syncState.user?.id; });
  assert.equal(id, user.id, 'la sesión simulada quedó activa');
};
const people = [{id: 'u-ana', email: 'ana@e.test', role: 'technician'}, {id: 'u-sup', email: 'sup@e.test', role: 'supervisor'}];
const woRow = (page, name) => page.evaluate(async n => { const db = await import('/js/store.js'); return (await db.all('workOrders')).find(r => r.name === n); }, name);

test('la vista Carga cuenta las visitas abiertas por técnico y semana, y la celda elegida lista sus visitas', async () => {
  const {context, page} = await newPage();
  const d = await loadFixture(page);
  await openLoad(page);
  assert.equal(await page.getByRole('button', {name: 'Carga', exact: true}).getAttribute('aria-pressed'), 'true');
  assert.deepEqual(await page.locator('.load-table thead th').allTextContents().then(a => a.slice(0, 2)), ['Técnico', 'Vencidas']);
  assert.equal(await page.locator('.load-table thead th').count(), 8);
  assert.match(await page.locator('.load-table thead th').nth(2).textContent(), /^Sem\. \d{1,2} [a-z]{3}$/);
  assert.deepEqual(await page.locator('.load-table tbody th').allTextContents(), ['Ana Pérez', 'Beto Soto', 'Sin técnico']);
  assert.equal(await cellAt(page, 'Ana Pérez', 'overdue').textContent(), '1');
  assert.equal(await cellAt(page, 'Ana Pérez', 0).textContent(), '1', 'la completada y la lejana no cuentan');
  assert.equal(await cellAt(page, 'Ana Pérez', d.laterCol).textContent(), '1');
  assert.equal(await cellAt(page, 'Beto Soto', d.laterCol).textContent(), '1');
  assert.equal(await cellAt(page, 'Sin técnico', 0).textContent(), '1');
  assert.match(await cellAt(page, 'Ana Pérez', 0).getAttribute('aria-label'), /^Ana Pérez, semana del \d{1,2} de [a-zé]+: 1 visita$/);
  assert.equal(await cellAt(page, 'Ana Pérez', 'overdue').getAttribute('aria-label'), 'Ana Pérez, vencidas: 1 visita');
  assert.match(await cellAt(page, 'Ana Pérez', 0).getAttribute('class'), /load-3/);
  assert.match(await cellAt(page, 'Beto Soto', d.laterCol).getAttribute('class'), /load-\d/);
  assert.match(await cellAt(page, 'Sin técnico', 3).getAttribute('class'), /load-0/);
  await page.getByText('Elige una celda para ver sus visitas.').waitFor();
  assert.equal(await page.locator('[data-planner-visit]').count(), 0);
  await cellAt(page, 'Ana Pérez', 0).click();
  await page.locator('[data-planner-visit]', {hasText: 'Visita A1'}).waitFor();
  await eventually(async () => {
    assert.equal(await cellAt(page, 'Ana Pérez', 0).getAttribute('aria-pressed'), 'true');
    assert.equal(await cellAt(page, 'Ana Pérez', 0).evaluate(el => document.activeElement === el), true);
    assert.equal(await page.locator('[data-planner-visit]').count(), 1);
  });
  await page.locator('[data-planner-visit]', {hasText: 'Visita A1'}).getByRole('button', {name: 'Reasignar'}).waitFor();
  await cellAt(page, 'Ana Pérez', 'overdue').click();
  await page.locator('[data-planner-visit]', {hasText: 'Visita A3'}).waitFor();
  await eventually(async () => {
    assert.equal(await page.locator('[data-planner-visit]').count(), 1);
    assert.equal(await cellAt(page, 'Ana Pérez', 0).getAttribute('aria-pressed'), 'false');
  });
  await cellAt(page, 'Ana Pérez', 'overdue').click();
  await page.getByText('Elige una celda para ver sus visitas.').waitFor();
  // un filtro que no coincide con ninguna visita deja la tabla vacía con aviso; quitarlo la restaura
  await page.selectOption('[data-ops-filter=equipmentId]', {label: 'EQ-VAC · Equipo Vacío'});
  await page.getByText('Ninguna visita coincide con los filtros.').waitFor();
  await eventually(async () => assert.equal(await page.locator('.load-table').count(), 0));
  await page.getByRole('button', {name: 'Quitar filtros'}).click();
  await page.locator('.load-table').waitFor();
  await page.selectOption('[data-ops-filter=ownerId]', {value: 'u-ana'});
  await eventually(async () => assert.deepEqual(await page.locator('.load-table tbody th').allTextContents(), ['Ana Pérez']));
  await page.getByRole('button', {name: 'Carga', exact: true}).click();
  await page.selectOption('[data-ops-filter=ownerId]', {value: ''});
  await page.reload({waitUntil: 'networkidle'});
  await page.locator('nav').getByText('Planner', {exact: true}).click();
  await page.locator('.load-table').waitFor();
  assert.equal(await page.getByRole('button', {name: 'Carga', exact: true}).getAttribute('aria-pressed'), 'true');
  await page.getByRole('button', {name: 'Lista', exact: true}).click();
  await page.locator('.planner-section h2:text-is("Hoy")').waitFor();
  assert.equal(await page.locator('.load-table').count(), 0);
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('reasignar una visita en modo local cambia de fila, marca la edición manual y se puede cancelar con Escape', async () => {
  const {context, page} = await newPage();
  await loadFixture(page);
  await openLoad(page);
  await cellAt(page, 'Ana Pérez', 0).click();
  const card = page.locator('[data-planner-visit]', {hasText: 'Visita A1'});
  await card.getByRole('button', {name: 'Reasignar'}).click();
  await page.getByRole('dialog', {name: 'Reasignar visita'}).waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.modal').waitFor({state: 'detached'});
  assert.equal((await woRow(page, 'Visita A1')).manualEdit || '', '');
  await card.getByRole('button', {name: 'Reasignar'}).click();
  await page.fill('input[name=owner]', 'Beto Soto');
  await doubleClick(page.getByRole('button', {name: 'Reasignar', exact: true}).last());
  await page.locator('.modal').waitFor({state: 'detached'});
  const row = await woRow(page, 'Visita A1');
  assert.equal(row.owner, 'Beto Soto'); assert.equal(row.ownerId || '', ''); assert.equal(row.manualEdit, '1');
  await eventually(async () => {
    assert.equal(await cellAt(page, 'Ana Pérez', 0).textContent(), '0');
    assert.equal(await cellAt(page, 'Beto Soto', 0).textContent(), '1');
    assert.deepEqual(await page.locator('.load-table tbody th').allTextContents(), ['Ana Pérez', 'Beto Soto', 'Sin técnico']);
    assert.equal(await page.locator('[data-planner-visit]').count(), 0, 'la celda elegida quedó sin esa visita y se ve la guía o la lista vacía');
  });
  // Enter en el campo de texto guarda sin recargar la página
  await cellAt(page, 'Sin técnico', 0).click();
  await page.locator('[data-planner-visit]', {hasText: 'Visita N1'}).getByRole('button', {name: 'Reasignar'}).click();
  await page.fill('input[name=owner]', 'Carla Díaz');
  await page.evaluate(() => { window.__noReload = 1; });
  await page.press('input[name=owner]', 'Enter');
  await page.locator('.modal').waitFor({state: 'detached'});
  assert.equal(await page.evaluate(() => window.__noReload), 1, 'Enter no recarga la página');
  const carla = await woRow(page, 'Visita N1');
  assert.equal(carla.owner, 'Carla Díaz'); assert.equal(carla.manualEdit, '1');
  // el campo admite como máximo 200 caracteres
  await cellAt(page, 'Carla Díaz', 0).click();
  await page.locator('[data-planner-visit]', {hasText: 'Visita N1'}).getByRole('button', {name: 'Reasignar'}).click();
  assert.equal(await page.locator('input[name=owner]').getAttribute('maxlength'), '200');
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('sin sesión y con el rol de supervisor guardado, Reasignar pide conectarse y no cambia la visita', async () => {
  const {context, page} = await newPage();
  await loadFixture(page);
  await page.evaluate(async () => { await (await import('/js/store.js')).setMeta('lastRole', 'supervisor'); });
  await page.reload({waitUntil: 'networkidle'});
  await openLoad(page);
  await cellAt(page, 'Ana Pérez', 0).click();
  const before = await woRow(page, 'Visita A1');
  await page.locator('[data-planner-visit]', {hasText: 'Visita A1'}).getByRole('button', {name: 'Reasignar'}).click();
  await page.getByText('Conéctate para elegir a la persona de la empresa.').waitFor();
  assert.equal(await page.locator('.modal').count(), 0);
  const after = await woRow(page, 'Visita A1');
  assert.equal(after.ownerId, 'u-ana'); assert.equal(after.updatedAt, before.updatedAt); assert.equal(after.manualEdit || '', '');
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('un supervisor con sesión elige a la persona de una lista; sin cambios y cambios concurrentes se avisan sin escribir', async () => {
  const {context, page} = await newPage();
  await mockServer(page, people);
  await loadFixture(page);
  await openLoad(page);
  await asUser(page, {id: 'u-sup', role: 'supervisor', email: 'sup@e.test', companyIds: ['*']});
  await cellAt(page, 'Sin técnico', 0).click();
  const card = page.locator('[data-planner-visit]', {hasText: 'Visita N1'});
  await card.getByRole('button', {name: 'Reasignar'}).click();
  const dlg = page.getByRole('dialog', {name: 'Reasignar visita'});
  await dlg.getByText('Sin técnico', {exact: true}).waitFor();
  assert.equal(await dlg.getByRole('radio', {name: 'Sin técnico'}).isChecked(), true);
  assert.deepEqual(await dlg.locator('label span').allTextContents(), ['Sin técnico', 'ana@e.test · Técnico', 'sup@e.test · Supervisor']);
  await dlg.getByRole('radio', {name: /sup@e\.test/}).check();
  await dlg.getByRole('button', {name: 'Reasignar', exact: true}).click();
  await page.locator('.modal').waitFor({state: 'detached'});
  const row = await woRow(page, 'Visita N1');
  assert.equal(row.ownerId, 'u-sup'); assert.equal(row.owner, 'sup@e.test'); assert.equal(row.manualEdit, '1');
  await eventually(async () => assert.deepEqual(await page.locator('.load-table tbody th').allTextContents(), ['ana@e.test', 'Beto Soto', 'sup@e.test'], 'con la lista de personas, la cuenta se muestra por su correo'));
  // mismo responsable: sin cambios
  await cellAt(page, 'sup@e.test', 0).click();
  await page.locator('[data-planner-visit]', {hasText: 'Visita N1'}).getByRole('button', {name: 'Reasignar'}).click();
  assert.equal(await dlg.getByRole('radio', {name: /sup@e\.test/}).isChecked(), true);
  const before = (await woRow(page, 'Visita N1')).updatedAt;
  await dlg.getByRole('button', {name: 'Reasignar', exact: true}).click();
  await page.getByText('Sin cambios').waitFor();
  assert.equal((await woRow(page, 'Visita N1')).updatedAt, before);
  // cambio concurrente en otro dispositivo (el almacén cambia detrás de la pantalla)
  await page.locator('[data-planner-visit]', {hasText: 'Visita N1'}).getByRole('button', {name: 'Reasignar'}).click();
  await dlg.getByRole('radio', {name: /ana@e\.test/}).check();
  await page.evaluate(async () => { const db = await import('/js/store.js'), r = (await db.all('workOrders')).find(x => x.name === 'Visita N1'); await db.saveEntity('workOrders', {...r, priority: 'Alta'}); });
  await dlg.getByRole('button', {name: 'Reasignar', exact: true}).click();
  await page.getByText('Esta visita cambió en otro dispositivo. Actualiza la pantalla e inténtalo de nuevo.').waitFor();
  const after = await woRow(page, 'Visita N1');
  assert.equal(after.ownerId, 'u-sup'); assert.equal(after.priority, 'Alta');
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('un técnico no ve Reasignar y abre los planes en solo lectura', async () => {
  const {context, page} = await newPage();
  await mockServer(page);
  await loadFixture(page);
  await page.locator('nav').getByText('Planner', {exact: true}).click();
  await page.locator('[data-planner-visit]').first().waitFor();
  await asUser(page, {id: 'u-ana', role: 'technician', email: 'ana@e.test', companyIds: ['*']});
  await page.getByRole('button', {name: 'Carga', exact: true}).click();
  await cellAt(page, 'Ana Pérez', 0).click();
  await page.locator('[data-planner-visit]', {hasText: 'Visita A1'}).waitFor();
  assert.equal(await page.getByRole('button', {name: 'Reasignar'}).count(), 0);
  await page.getByRole('button', {name: 'Lista', exact: true}).click();
  await page.locator('[data-planner-visit]').first().waitFor();
  assert.equal(await page.getByRole('button', {name: 'Reasignar'}).count(), 0);
  assert.equal(await page.getByRole('button', {name: 'Pausar plan'}).count(), 0);
  assert.equal(await page.getByRole('button', {name: 'Editar plan'}).count(), 0);
  await page.getByRole('button', {name: 'Ver plan'}).click();
  const dlg = page.getByRole('dialog', {name: 'Plan de mantenimiento'});
  await dlg.getByText('Solo un administrador o supervisor puede editar este plan.').waitFor();
  assert.equal(await dlg.locator('input').count() >= 6, true);
  assert.equal(await dlg.locator('input:not([disabled]),textarea:not([disabled]),select:not([disabled])').count(), 0);
  assert.equal(await dlg.locator('input').first().inputValue(), 'Plan carga');
  assert.equal(await dlg.locator('textarea').inputValue(), 'Revisar sellos');
  assert.equal(await dlg.getByLabel('Estado del plan').inputValue(), 'Activo');
  assert.equal(await dlg.getByLabel('Periodicidad (días)').inputValue(), '30');
  assert.equal(await page.locator('[data-action=planner-plan-save]').count(), 0);
  await dlg.getByRole('button', {name: 'Cerrar', exact: true}).last().click();
  await page.locator('.modal').waitFor({state: 'detached'});
  // el supervisor sí edita
  await asUser(page, {id: 'u-sup', role: 'supervisor', email: 'sup@e.test', companyIds: ['*']});
  await page.getByRole('button', {name: 'Lista', exact: true}).click();
  await page.getByRole('button', {name: 'Editar plan'}).click();
  await page.getByRole('dialog', {name: 'Editar plan'}).waitFor();
  assert.equal(await page.locator('[data-action=planner-plan-save]').count(), 1);
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('la vista Carga no desborda la página a 375 px y la tabla se desplaza dentro de su contenedor', async () => {
  const {context, page} = await newPage({hasTouch: true});
  await page.setViewportSize({width: 375, height: 800});
  await loadFixture(page, {menu: true});
  await page.click('[data-action=menu]');
  await openLoad(page);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  const wrap = await page.locator('.load-wrap').evaluate(el => ({scroll: el.scrollWidth, client: el.clientWidth, over: getComputedStyle(el).overflowX}));
  assert.equal(wrap.over, 'auto'); assert.ok(wrap.scroll > wrap.client, JSON.stringify(wrap));
  const box = await cellAt(page, 'Ana Pérez', 0).boundingBox();
  assert.ok(box.width >= 44 && box.height >= 44, JSON.stringify(box));
  await cellAt(page, 'Ana Pérez', 0).click();
  await page.locator('[data-planner-visit]', {hasText: 'Visita A1'}).getByRole('button', {name: 'Más acciones'}).click();
  await page.locator('[data-planner-visit]', {hasText: 'Visita A1'}).getByRole('button', {name: 'Reasignar'}).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(page.errors, []);
  await context.close();
});

// Indicadores de cumplimiento. Fechas relativas a hoy (del navegador, que puede tener el reloj fijado).
async function kpiFixture(page, {menu = false, visits = true} = {}) {
  await openApp(page);
  if (menu) await page.click('[data-action=menu]');
  await createCompany(page);
  const today = await page.evaluate(async seed => {
    const db = await import('/js/store.js'), {newCatalog} = await import('/js/catalogs.js'), {addDays} = await import('/js/planner.js'), {localDate, newReport} = await import('/js/domain.js');
    const company = (await db.all('companies'))[0], companyId = company.id, today = localDate(), ago = n => addDays(today, -n);
    const customer = Object.assign(newCatalog('customers', companyId), {name: 'Cliente KPI'}); await db.saveEntity('customers', customer);
    const asset = Object.assign(newCatalog('equipment', companyId), {name: 'Equipo KPI', tag: 'EQ-KPI', customerId: customer.id}); await db.saveEntity('equipment', asset);
    const plan = Object.assign(newCatalog('workOrders', companyId), {name: 'Plan KPI', type: 'Plan de mantenimiento', customerId: customer.id, equipmentId: asset.id, anchorDate: addDays(today, 400), dueDate: addDays(today, 400), intervalDays: '30', status: 'Planificada', planState: 'Activo'});
    await db.saveEntity('workOrders', plan);
    if (!seed) return today;
    const visit = async (name, due, extra = {}, doneOn) => {
      const rep = doneOn ? Object.assign(newReport('general', company, 'KPI-' + name), {serviceDate: doneOn, status: 'Emitido'}) : null;
      if (rep) await db.saveEntity('reports', rep);
      await db.saveEntity('workOrders', Object.assign(newCatalog('workOrders', companyId), {name, type: 'Orden de trabajo', planId: plan.id, customerId: customer.id, equipmentId: asset.id, dueDate: due, status: 'Planificada', priority: 'Media', reportId: rep?.id || ''}, extra));
    };
    const ana = {ownerId: 'u-ana', owner: 'Ana Pérez'}, beto = {owner: 'Beto Soto'}, c = {status: 'Completada'};
    await visit('Visita K1', ago(20), {...ana, ...c}, ago(20)); await visit('Visita K2', ago(15), {...ana, ...c}, ago(12)); await visit('Visita K3', ago(10), ana);
    await visit('Visita K4', ago(8), {...beto, ...c}, ago(9)); await visit('=Revisar K5', ago(6), {...beto, ...c}, ago(2)); await visit('Visita K6', ago(4), {...beto, ...c});
    await visit('Visita K7', ago(40), c, ago(40)); await visit('Visita K8', ago(35), {status: 'En curso'});
    await visit('Visita cancelada', ago(5), {...ana, status: 'Cancelada'}); await visit('Visita futura', addDays(today, 5), ana); await visit('Visita de hoy', today, ana);
    return today;
  }, visits);
  await page.reload({waitUntil: 'networkidle'});
  return today;
}
const openKpi = async page => {
  await page.locator('nav').getByText('Planner', {exact: true}).click();
  await page.getByRole('button', {name: 'Indicadores', exact: true}).click();
};
const kpiValue = (page, label) => page.locator('.kpi-card', {has: page.locator(`.kpi-label:text-is("${label}")`)}).locator('.kpi-value');
const norm = s => s.replace(/\s/g, ' ');
const kpiRows = page => page.locator('.kpi-table tbody tr').evaluateAll(trs => trs.map(tr => [...tr.children].map(c => c.textContent.replace(/\s/g, ' '))));

test('Indicadores muestra tarjetas, tabla por técnico y meses con valores exactos y cambia con el período', async () => {
  const {context, page} = await newPage();
  await kpiFixture(page);
  await openKpi(page);
  await page.locator('.kpi-cards').waitFor();
  assert.equal(await page.locator('[data-action="planner-view"][aria-pressed=true]').textContent(), 'Indicadores');
  assert.equal(await page.locator('[data-action="planner-kpi-days"][aria-pressed=true]').getAttribute('data-days'), '90');
  // 90 días: 8 medibles (K1-K8), 6 completadas, 3 a tiempo, 2 tardías (3 y 4 días), 1 sin fecha, 2 vencidas abiertas (la más antigua 35 días).
  assert.equal(norm(await kpiValue(page, 'Cumplimiento').textContent()), '75 %');
  assert.equal(norm(await kpiValue(page, 'Puntualidad').textContent()), '60 %');
  assert.equal(await kpiValue(page, 'Atraso promedio').textContent(), '3,5 días');
  assert.equal(await kpiValue(page, 'Vencidas abiertas').textContent(), '2');
  assert.match(await page.locator('.kpi-card', {hasText: 'Vencidas abiertas'}).locator('.kpi-note').textContent(), /35 días de atraso/);
  assert.match(await page.locator('.kpi-measured').textContent(), /Visitas medidas: 8/);
  assert.match(await page.locator('.kpi-card', {hasText: 'Puntualidad'}).locator('.kpi-note').textContent(), /3 de 5 visitas realizadas a tiempo \(1 sin fecha de realización\)/);
  assert.deepEqual(await page.locator('.kpi-table thead th').allTextContents(), ['Técnico', 'Medibles', 'Completadas', 'A tiempo', 'Tardías', 'Abiertas vencidas', 'Cumplimiento']);
  assert.deepEqual(await kpiRows(page), [['Sin técnico', '2', '1', '1', '0', '1', '50 %'], ['Ana Pérez', '3', '2', '1', '1', '1', '67 %'], ['Beto Soto', '3', '3', '1', '1', '0', '100 %']]);
  const monthSum = async () => (await page.locator('.kpi-month-text').allTextContents()).reduce(([c, m], t) => { const x = t.match(/(\d+) de (\d+)/); return x ? [c + +x[1], m + +x[2]] : [c, m]; }, [0, 0]);
  assert.deepEqual(await monthSum(), [6, 8]);
  assert.ok(await page.locator('.kpi-month').count() <= 7);
  assert.ok(await page.locator('.kpi-bar[role=img]').first().getAttribute('aria-label'));
  // 30 días: K7 y K8 salen de la ventana.
  await page.getByRole('button', {name: 'Últimos 30 días'}).click();
  await eventually(async () => {
    assert.equal(await page.locator('[data-action="planner-kpi-days"][aria-pressed=true]').getAttribute('data-days'), '30');
    assert.equal(norm(await kpiValue(page, 'Cumplimiento').textContent()), '83 %');
    assert.equal(norm(await kpiValue(page, 'Puntualidad').textContent()), '50 %');
    assert.equal(await kpiValue(page, 'Atraso promedio').textContent(), '3,5 días');
    assert.equal(await kpiValue(page, 'Vencidas abiertas').textContent(), '1');
    assert.match(await page.locator('.kpi-card', {hasText: 'Vencidas abiertas'}).locator('.kpi-note').textContent(), /10 días de atraso/);
    assert.match(await page.locator('.kpi-card', {hasText: 'Vencidas abiertas'}).locator('.kpi-note').textContent(), /en el período/);
    assert.deepEqual(await kpiRows(page), [['Ana Pérez', '3', '2', '1', '1', '1', '67 %'], ['Beto Soto', '3', '3', '1', '1', '0', '100 %']]);
    assert.deepEqual(await monthSum(), [5, 6]);
  });
  await page.getByRole('button', {name: '180 días'}).click();
  await eventually(async () => assert.equal(norm(await kpiValue(page, 'Cumplimiento').textContent()), '75 %'));
  // Un filtro de técnico (con cuenta) se aplica a todo; la vista se recuerda al recargar, el período no.
  await page.selectOption('[data-ops-filter="ownerId"]', {label: 'Ana Pérez'});
  await eventually(async () => {
    assert.equal(norm(await kpiValue(page, 'Cumplimiento').textContent()), '67 %');
    assert.equal(await kpiValue(page, 'Vencidas abiertas').textContent(), '1');
  });
  await page.reload({waitUntil: 'networkidle'});
  await page.locator('nav').getByText('Planner', {exact: true}).click();
  await page.locator('.kpi-cards').waitFor();
  assert.equal(await page.locator('[data-action="planner-kpi-days"][aria-pressed=true]').getAttribute('data-days'), '90');
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('Indicadores exporta el detalle de las visitas medidas como CSV', async () => {
  const {context, page} = await newPage();
  const today = await kpiFixture(page);
  await openKpi(page);
  await page.locator('.kpi-cards').waitFor();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', {name: 'Exportar CSV'}).click()]);
  assert.equal(download.suggestedFilename(), `planner-indicadores-${today}.csv`);
  const chunks = []; for await (const c of await download.createReadStream()) chunks.push(c);
  const buf = Buffer.concat(chunks), text = buf.toString('utf8'), lines = text.split('\r\n');
  assert.deepEqual([...buf.subarray(0, 3)], [0xEF, 0xBB, 0xBF]);
  assert.equal(lines[0], '﻿Fecha programada;Fecha realizada;Estado;Días de atraso;Plan;Equipo;Técnico');
  assert.equal(lines.length, 10, 'encabezado + 8 visitas + línea final vacía');
  const rel = n => page.evaluate(async n => (await import('/js/planner.js')).addDays((await import('/js/domain.js')).localDate(), -n), n);
  assert.equal(lines[1], `${await rel(40)};${await rel(40)};Completada;0;Visita K7;EQ-KPI · Equipo KPI;Sin técnico`);
  assert.equal(lines[5], `${await rel(10)};;Vencida;10;Visita K3;EQ-KPI · Equipo KPI;Ana Pérez`);
  assert.ok(lines.some(l => l.includes(";'=Revisar K5;")), 'el nombre que empieza por = se prefija con apóstrofo');
  const d2 = await rel(2);
  assert.ok(lines.some(l => l.includes(`;${d2};Completada;4;`)));
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('Indicadores sin visitas medibles muestra el estado vacío y no ofrece exportar', async () => {
  const {context, page} = await newPage();
  await kpiFixture(page, {visits: false});
  await openKpi(page);
  await page.getByText('Aún no hay visitas vencidas o completadas en este período.').waitFor();
  assert.equal(await page.locator('.kpi-cards, .kpi-table').count(), 0);
  assert.equal(await page.getByRole('button', {name: 'Exportar CSV'}).count(), 0);
  assert.equal(await page.locator('[data-action="planner-kpi-days"]').count(), 3);
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('Indicadores no desborda a 375 px y la tabla se desplaza dentro de su contenedor', async () => {
  const {context, page} = await newPage({hasTouch: true});
  await page.setViewportSize({width: 375, height: 800});
  await kpiFixture(page, {menu: true});
  await page.evaluate(() => localStorage.setItem('solis.plannerView', 'kpi'));
  await page.reload({waitUntil: 'networkidle'});
  await page.click('[data-action=menu]');
  await page.locator('nav').getByText('Planner', {exact: true}).click();
  await page.locator('.kpi-cards').waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  const wrap = await page.locator('.kpi-wrap').evaluate(el => ({scroll: el.scrollWidth, client: el.clientWidth, over: getComputedStyle(el).overflowX}));
  assert.equal(wrap.over, 'auto'); assert.ok(wrap.scroll > wrap.client, JSON.stringify(wrap));
  const box = await page.locator('[data-action="planner-kpi-days"]').first().boundingBox();
  assert.ok(box.height >= 40, JSON.stringify(box));
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('Indicadores concuerda el singular en la nota de cumplimiento', async () => {
  const {context, page} = await newPage();
  await kpiFixture(page, {visits: false});
  await page.evaluate(async () => {
    const db = await import('/js/store.js'), {newCatalog} = await import('/js/catalogs.js'), {addDays} = await import('/js/planner.js'), {localDate} = await import('/js/domain.js');
    const companyId = (await db.all('companies'))[0].id, plan = (await db.all('workOrders')).find(r => r.type === 'Plan de mantenimiento');
    await db.saveEntity('workOrders', Object.assign(newCatalog('workOrders', companyId), {name: 'Visita única', type: 'Orden de trabajo', planId: plan.id, equipmentId: plan.equipmentId, dueDate: addDays(localDate(), -3), status: 'Completada'}));
  });
  await page.reload({waitUntil: 'networkidle'});
  await openKpi(page);
  await page.locator('.kpi-cards').waitFor();
  assert.equal(norm(await kpiValue(page, 'Cumplimiento').textContent()), '100 %');
  assert.equal(norm(await page.locator('.kpi-card', {hasText: 'Cumplimiento'}).locator('.kpi-note').textContent()), '1 de 1 visita medida realizada · meta 90 %');
  assert.match(await page.locator('.kpi-card', {hasText: 'Vencidas abiertas'}).locator('.kpi-note').textContent(), /Ninguna vencida programada en el período/);
  assert.deepEqual(page.errors, []);
  await context.close();
});

// Reprogramar y cancelar visitas. Fechas relativas a hoy (del navegador, que puede tener el reloj fijado).
const shift = (iso, n) => new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) + n * 864e5).toISOString().slice(0, 10);
const fmt = (page, iso) => page.evaluate(async d => (await import('/js/domain.js')).fmtDate(d), iso);
const openList = async page => { await page.locator('nav').getByText('Planner', {exact: true}).click(); await page.locator('[data-planner-visit]').first().waitFor(); };
const cardOf = (page, name) => page.locator('[data-planner-visit]', {hasText: name});
const sameMonthTarget = today => shift(today, 3).slice(0, 7) === today.slice(0, 7) ? shift(today, 3) : shift(today, -3);
const rowsNamed = (page, name) => page.evaluate(async n => (await (await import('/js/store.js')).all('workOrders')).filter(r => r.name === n), name);

test('reprogramar desde la lista valida la fecha, guarda con Enter sin recargar y conserva el id y la edición manual', async () => {
  const {context, page} = await newPage();
  const d = await loadFixture(page);
  await openList(page);
  const before = await woRow(page, 'Visita A1');
  await cardOf(page, 'Visita A1').getByRole('button', {name: 'Reprogramar'}).click();
  const dlg = page.getByRole('dialog', {name: 'Reprogramar visita'});
  await dlg.waitFor();
  const field = dlg.getByLabel('Nueva fecha');
  assert.equal(await field.inputValue(), d.today);
  assert.equal(await field.evaluate(el => document.activeElement === el), true, 'el foco inicial está en la fecha');
  await dlg.getByText('Visita A1', {exact: false}).first().waitFor();
  assert.match(await dlg.innerText(), /EQ-CAR · Equipo Carga/);
  await page.keyboard.press('Escape');
  await page.locator('.modal').waitFor({state: 'detached'});
  assert.equal((await woRow(page, 'Visita A1')).dueDate, d.today);
  await cardOf(page, 'Visita A1').getByRole('button', {name: 'Reprogramar'}).click();
  // vacía, igual a la actual y fuera de rango: mensaje y sin escritura
  await field.fill('');
  await dlg.getByRole('button', {name: 'Reprogramar', exact: true}).click();
  await dlg.getByText('Elige una fecha válida.').waitFor();
  assert.equal(await field.getAttribute('aria-invalid'), 'true');
  await field.fill(d.today);
  await dlg.getByRole('button', {name: 'Reprogramar', exact: true}).click();
  await dlg.getByText('Sin cambios: elige una fecha distinta.').waitFor();
  const msg = `Elige una fecha entre ${await fmt(page, shift(d.today, -365))} y ${await fmt(page, shift(d.today, 730))}.`;
  await field.fill(shift(d.today, 731));
  await dlg.getByRole('button', {name: 'Reprogramar', exact: true}).click();
  await dlg.getByText(msg).waitFor();
  await field.fill(shift(d.today, -366));
  await dlg.getByRole('button', {name: 'Reprogramar', exact: true}).click();
  await dlg.getByText(msg).waitFor();
  assert.equal((await woRow(page, 'Visita A1')).dueDate, d.today);
  // los bordes exactos son válidos; el error se limpia al corregir
  await field.fill(shift(d.today, 730));
  await page.waitForFunction(() => document.querySelector('[data-error-for=date]').textContent === '');
  await field.fill(shift(d.today, 3));
  await page.evaluate(() => { window.__noReload = 1; });
  await field.press('Enter');
  await page.locator('.modal').waitFor({state: 'detached'});
  assert.equal(await page.evaluate(() => window.__noReload), 1, 'Enter no recarga la página');
  const row = await woRow(page, 'Visita A1');
  assert.equal(row.dueDate, shift(d.today, 3)); assert.equal(row.manualEdit, '1'); assert.equal(row.id, before.id); assert.equal(row.status, 'Planificada');
  await page.getByText(`Visita reprogramada al ${await fmt(page, shift(d.today, 3))}.`).waitFor();
  assert.equal(await page.locator('.planner-section', {has: page.locator('h2:text-is("Esta semana")')}).locator('[data-planner-visit]', {hasText: 'Visita A1'}).count(), 1);
  assert.equal(await page.locator('.planner-section', {has: page.locator('h2:text-is("Hoy")')}).locator('[data-planner-visit]', {hasText: 'Visita A1'}).count(), 0);
  // persiste al recargar y no reaparece una visita en la fecha original
  await page.reload({waitUntil: 'networkidle'});
  await openList(page);
  const again = await rowsNamed(page, 'Visita A1');
  assert.equal(again.length, 1); assert.equal(again[0].dueDate, shift(d.today, 3));
  // la visita reprogramada pasa a la fecha con aviso de la misma tarjeta
  await page.locator('[data-planner-visit]', {hasText: 'Visita A1'}).getByText(await fmt(page, shift(d.today, 3))).first().waitFor();
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('reprogramar desde el calendario mueve la visita al nuevo día y conserva el día seleccionado', async () => {
  const {context, page} = await newPage();
  const d = await loadFixture(page);
  await page.evaluate(() => localStorage.setItem('solis.plannerView', 'calendar'));
  await page.reload({waitUntil: 'networkidle'});
  await page.locator('nav').getByText('Planner', {exact: true}).click();
  await page.locator('.cal-grid').waitFor();
  const target = sameMonthTarget(d.today), id = (await woRow(page, 'Visita A1')).id;
  const day = iso => page.locator(`.cal-day[data-date="${iso}"]`);
  await day(d.today).locator('.cal-chip', {hasText: 'Visita A1'}).waitFor();
  assert.equal(await day(d.today).getAttribute('aria-pressed'), 'true');
  await cardOf(page, 'Visita A1').getByRole('button', {name: 'Reprogramar'}).click();
  const dlg = page.getByRole('dialog', {name: 'Reprogramar visita'});
  await dlg.getByLabel('Nueva fecha').fill(target);
  await dlg.getByLabel('Nueva fecha').press('Enter');
  await page.locator('.modal').waitFor({state: 'detached'});
  await day(target).locator('.cal-chip', {hasText: 'Visita A1'}).waitFor();
  assert.equal(await day(d.today).locator('.cal-chip', {hasText: 'Visita A1'}).count(), 0);
  assert.equal(await day(d.today).getAttribute('aria-pressed'), 'true', 'el día seleccionado se conserva');
  assert.equal(await cardOf(page, 'Visita A1').count(), 0);
  await day(target).click();
  await cardOf(page, 'Visita A1').waitFor();
  const row = await woRow(page, 'Visita A1');
  assert.equal(row.dueDate, target); assert.equal(row.manualEdit, '1'); assert.equal(row.id, id);
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('en la vista Carga, reprogramar una visita a otra semana la cambia de celda', async () => {
  const {context, page} = await newPage();
  const d = await loadFixture(page);
  await openLoad(page);
  await cellAt(page, 'Ana Pérez', 0).click();
  await cardOf(page, 'Visita A1').getByRole('button', {name: 'Reprogramar'}).click();
  const dlg = page.getByRole('dialog', {name: 'Reprogramar visita'});
  await dlg.getByLabel('Nueva fecha').fill(shift(d.today, 8));
  await dlg.getByRole('button', {name: 'Reprogramar', exact: true}).click();
  await page.locator('.modal').waitFor({state: 'detached'});
  await eventually(async () => {
    assert.equal(await cellAt(page, 'Ana Pérez', 0).textContent(), '0');
    assert.equal(await cellAt(page, 'Ana Pérez', d.laterCol).textContent(), '2');
  });
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('reprogramar avisa al instante cuando el día elegido ya tiene visitas abiertas del mismo responsable', async () => {
  const {context, page} = await newPage();
  const d = await loadFixture(page);
  await page.evaluate(async later => {
    const db = await import('/js/store.js'), {newCatalog} = await import('/js/catalogs.js'), all = await db.all('workOrders'), a2 = all.find(r => r.name === 'Visita A2');
    await db.saveEntity('workOrders', Object.assign(newCatalog('workOrders', a2.companyId), {name: 'Visita A4', type: 'Orden de trabajo', planId: a2.planId, equipmentId: a2.equipmentId, dueDate: later, status: 'Planificada', ownerId: 'u-ana', owner: 'Ana Pérez'}));
    await db.saveEntity('workOrders', Object.assign(newCatalog('workOrders', a2.companyId), {name: 'Visita A5', type: 'Orden de trabajo', planId: a2.planId, equipmentId: a2.equipmentId, dueDate: later, status: 'Cancelada', ownerId: 'u-ana', owner: 'Ana Pérez'}));
  }, d.later);
  await page.reload({waitUntil: 'networkidle'});
  await openList(page);
  await cardOf(page, 'Visita A1').getByRole('button', {name: 'Reprogramar'}).click();
  const dlg = page.getByRole('dialog', {name: 'Reprogramar visita'}), field = dlg.getByLabel('Nueva fecha'), hint = dlg.locator('#planner-reschedule-hint');
  assert.equal(await hint.textContent(), '', 'en la fecha actual no hay aviso');
  await field.fill(d.later);
  assert.equal(await hint.textContent(), 'Ese día el técnico ya tiene 2 visitas.', 'cuenta A2 y A4; no la cancelada ni la propia');
  await field.fill(shift(d.today, -3));
  assert.equal(await hint.textContent(), 'Ese día el técnico ya tiene 1 visita.');
  await field.fill(shift(d.today, 20));
  assert.equal(await hint.textContent(), '');
  await field.fill(d.later);
  assert.equal(await hint.textContent(), 'Ese día el técnico ya tiene 2 visitas.');
  await field.fill('');
  assert.equal(await hint.textContent(), '');
  await page.keyboard.press('Escape');
  // sin responsable no hay aviso
  await cardOf(page, 'Visita N1').getByRole('button', {name: 'Reprogramar'}).click();
  await field.fill(d.later);
  assert.equal(await hint.textContent(), '');
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('cancelar una visita registra el motivo, la quita de las vistas y no reaparece al recargar', async () => {
  const {context, page} = await newPage();
  const d = await loadFixture(page);
  await page.evaluate(async () => { const db = await import('/js/store.js'), r = (await db.all('workOrders')).find(x => x.name === 'Visita A1'); await db.saveEntity('workOrders', {...r, notes: 'Llamar antes de ir.'}); });
  await page.reload({waitUntil: 'networkidle'});
  await openList(page);
  await cardOf(page, 'Visita A1').getByRole('button', {name: 'Cancelar visita'}).click();
  const dlg = page.getByRole('dialog', {name: 'Cancelar visita'});
  await dlg.waitFor();
  assert.equal(await dlg.getByLabel('Motivo (opcional)').getAttribute('maxlength'), '200');
  assert.equal(await dlg.getByLabel('Motivo (opcional)').evaluate(el => document.activeElement === el), true);
  await dlg.getByText('La visita no se volverá a generar. Quedará registrada como cancelada.').waitFor();
  await dlg.getByRole('button', {name: 'Volver'}).click();
  await page.locator('.modal').waitFor({state: 'detached'});
  assert.equal((await woRow(page, 'Visita A1')).status, 'Planificada');
  await cardOf(page, 'Visita A1').getByRole('button', {name: 'Cancelar visita'}).click();
  await dlg.waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.modal').waitFor({state: 'detached'});
  assert.equal((await woRow(page, 'Visita A1')).status, 'Planificada');
  await cardOf(page, 'Visita A1').getByRole('button', {name: 'Cancelar visita'}).click();
  await dlg.getByLabel('Motivo (opcional)').fill('Equipo fuera de servicio');
  await doubleClick(dlg.getByRole('button', {name: 'Cancelar visita', exact: true}));
  await page.locator('.modal').waitFor({state: 'detached'});
  const row = await woRow(page, 'Visita A1');
  assert.equal(row.status, 'Cancelada'); assert.equal(row.closedReason, 'visita cancelada'); assert.equal(row.manualEdit, '1');
  assert.equal(row.notes, `Llamar antes de ir.\nVisita cancelada el ${d.today}: Equipo fuera de servicio`, 'una sola línea aunque se haga doble clic');
  await page.getByText('Visita cancelada.', {exact: true}).waitFor();
  assert.equal(await cardOf(page, 'Visita A1').count(), 0);
  // sin motivo y con Enter: nota sin motivo y sin recargar la página
  await cardOf(page, 'Visita N1').getByRole('button', {name: 'Cancelar visita'}).click();
  await page.evaluate(() => { window.__noReload = 1; });
  await dlg.getByLabel('Motivo (opcional)').press('Enter');
  await page.locator('.modal').waitFor({state: 'detached'});
  assert.equal(await page.evaluate(() => window.__noReload), 1, 'Enter no recarga la página');
  assert.equal((await woRow(page, 'Visita N1')).notes, `Visita cancelada el ${d.today}.`);
  // vistas Calendario y Carga no la muestran
  await page.getByRole('button', {name: 'Carga', exact: true}).click();
  await page.locator('.load-table').waitFor();
  assert.equal(await cellAt(page, 'Ana Pérez', 0).textContent(), '0');
  // no reaparece al recargar ni al volver a abrir el Planner
  await page.reload({waitUntil: 'networkidle'});
  await page.locator('nav').getByText('Vista general', {exact: true}).click();
  await page.locator('nav').getByText('Planner', {exact: true}).click();
  await page.locator('.load-table').waitFor();
  await page.getByRole('button', {name: 'Lista', exact: true}).click();
  await page.locator('[data-planner-visit]').first().waitFor();
  assert.equal(await cardOf(page, 'Visita A1').count(), 0);
  assert.equal(await cardOf(page, 'Visita N1').count(), 0);
  const left = await rowsNamed(page, 'Visita A1');
  assert.equal(left.length, 1); assert.equal(left[0].status, 'Cancelada');
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('el motivo de la cancelación admite como máximo 200 caracteres', async () => {
  const {context, page} = await newPage();
  await loadFixture(page);
  await openList(page);
  await cardOf(page, 'Visita A1').getByRole('button', {name: 'Cancelar visita'}).click();
  const dlg = page.getByRole('dialog', {name: 'Cancelar visita'});
  // el límite del navegador no se puede saltar a mano, pero la validación también corre al guardar
  await dlg.getByLabel('Motivo (opcional)').evaluate(el => { el.removeAttribute('maxlength'); el.value = 'x'.repeat(201); });
  await dlg.getByRole('button', {name: 'Cancelar visita', exact: true}).click();
  await dlg.getByText('El motivo admite hasta 200 caracteres.').waitFor();
  assert.equal((await woRow(page, 'Visita A1')).status, 'Planificada');
  await dlg.getByLabel('Motivo (opcional)').fill('x'.repeat(200));
  await dlg.getByRole('button', {name: 'Cancelar visita', exact: true}).click();
  await page.locator('.modal').waitFor({state: 'detached'});
  assert.equal((await woRow(page, 'Visita A1')).notes.length, `Visita cancelada el ${await page.evaluate(async () => (await import('/js/domain.js')).localDate())}: `.length + 200);
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('en un plan con visitas generadas, reprogramar y cancelar no crean duplicados ni se deshacen al reabrir el Planner', async () => {
  const {context, page} = await newPage();
  await openApp(page);
  await createCompany(page);
  await plannerFixture(page);
  const before = await visitRows(page), today = before[0].dueDate;
  assert.equal(before.length, 4);
  assert.deepEqual(before.map(v => v.dueDate), [today, shift(today, 30), shift(today, 60), shift(today, 90)]);
  await page.locator('[data-planner-visit]').nth(0).getByRole('button', {name: 'Reprogramar'}).click();
  let dlg = page.getByRole('dialog', {name: 'Reprogramar visita'});
  await dlg.getByLabel('Nueva fecha').fill(shift(today, 4));
  await dlg.getByLabel('Nueva fecha').press('Enter');
  await page.locator('.modal').waitFor({state: 'detached'});
  await page.getByText('Visita reprogramada al', {exact: false}).waitFor();
  await page.locator('[data-planner-visit]').nth(1).getByRole('button', {name: 'Cancelar visita'}).click();
  dlg = page.getByRole('dialog', {name: 'Cancelar visita'});
  await dlg.getByLabel('Motivo (opcional)').fill('Sin repuesto');
  await dlg.getByLabel('Motivo (opcional)').press('Enter');
  await page.locator('.modal').waitFor({state: 'detached'});
  for (let i = 0; i < 2; i++) {
    await gotoPlanner(page);
    await page.locator('[data-planner-visit]').first().waitFor();
    const rows = await stableRows(page);
    assert.equal(rows.length, 4, 'no se crean visitas nuevas');
    assert.deepEqual(rows.map(v => [v.id, v.dueDate, v.status]), [[before[0].id, shift(today, 4), 'Planificada'], [before[1].id, shift(today, 30), 'Cancelada'], [before[2].id, shift(today, 60), 'Planificada'], [before[3].id, shift(today, 90), 'Planificada']]);
    assert.equal(rows[1].closedReason, 'visita cancelada');
  }
  // Correr calendario/cerrar el plan no tocan las visitas protegidas: pausar y reanudar el plan reconcilia con ellas
  await page.getByRole('button', {name: 'Pausar plan'}).click();
  await page.getByText('Plan pausado.').waitFor();
  await page.getByRole('button', {name: 'Reanudar plan'}).click();
  await page.getByText('Plan reanudado.').waitFor();
  const rows = await visitRows(page);
  assert.deepEqual(rows.map(v => [v.id, v.dueDate, v.status]), [[before[0].id, shift(today, 4), 'Planificada'], [before[1].id, shift(today, 30), 'Cancelada'], [before[2].id, shift(today, 60), 'Planificada'], [before[3].id, shift(today, 90), 'Planificada']]);
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('un técnico no ve Reprogramar ni Cancelar visita y el manejador también rechaza la acción', async () => {
  const {context, page} = await newPage();
  await mockServer(page);
  await loadFixture(page);
  await openList(page);
  await cardOf(page, 'Visita A1').getByRole('button', {name: 'Reprogramar'}).waitFor();
  await asUser(page, {id: 'u-ana', role: 'technician', email: 'ana@e.test', companyIds: ['*']});
  for (const view of ['Calendario', 'Carga', 'Lista']) {
    await page.getByRole('button', {name: view, exact: true}).click();
    await page.locator({Calendario: '.cal-grid', Carga: '.load-table', Lista: '.planner-section'}[view]).first().waitFor();
    if (view === 'Carga') { await cellAt(page, 'Ana Pérez', 0).click(); await page.locator('[data-planner-visit]').first().waitFor(); }
    if (view === 'Lista') await page.locator('[data-planner-visit]').first().waitFor();
    assert.equal(await page.getByRole('button', {name: 'Reprogramar'}).count(), 0, view);
    assert.equal(await page.getByRole('button', {name: 'Cancelar visita'}).count(), 0, view);
  }
  const id = (await woRow(page, 'Visita A1')).id;
  for (const [action, text] of [['planner-reschedule', 'Tu rol no permite reprogramar visitas.'], ['planner-cancel', 'Tu rol no permite cancelar visitas.']]) {
    await page.evaluate(([a, i]) => { const b = document.createElement('button'); b.dataset.action = a; b.dataset.id = i; b.id = 'forced'; document.body.append(b); b.click(); b.remove(); }, [action, id]);
    await page.getByText(text).waitFor();
    assert.equal(await page.locator('.modal').count(), 0);
  }
  const row = await woRow(page, 'Visita A1');
  assert.equal(row.status, 'Planificada'); assert.equal(row.manualEdit || '', '');
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('si la visita cambia en otro dispositivo antes de guardar, reprogramar y cancelar avisan y no escriben', async () => {
  const {context, page} = await newPage();
  const d = await loadFixture(page);
  await openList(page);
  const touch = (name, patch) => page.evaluate(async ([n, p]) => { const db = await import('/js/store.js'), r = (await db.all('workOrders')).find(x => x.name === n); await db.saveEntity('workOrders', {...r, ...p}); }, [name, patch]);
  const stale = 'Esta visita cambió en otro dispositivo. Actualiza la pantalla e inténtalo de nuevo.';
  // reprogramar: otro dispositivo cambia la visita (prioridad) después de abrir el diálogo
  await cardOf(page, 'Visita A1').getByRole('button', {name: 'Reprogramar'}).click();
  let dlg = page.getByRole('dialog', {name: 'Reprogramar visita'});
  await dlg.getByLabel('Nueva fecha').fill(shift(d.today, 5));
  await touch('Visita A1', {priority: 'Alta'});
  await dlg.getByRole('button', {name: 'Reprogramar', exact: true}).click();
  await page.getByText(stale).waitFor();
  await page.locator('.modal').waitFor({state: 'detached'});
  let row = await woRow(page, 'Visita A1');
  assert.equal(row.dueDate, d.today); assert.equal(row.priority, 'Alta'); assert.equal(row.manualEdit || '', '');
  // cancelar: otro dispositivo ya la completó
  await cardOf(page, 'Visita A3').getByRole('button', {name: 'Cancelar visita'}).click();
  dlg = page.getByRole('dialog', {name: 'Cancelar visita'});
  await touch('Visita A3', {status: 'Completada'});
  await dlg.getByRole('button', {name: 'Cancelar visita', exact: true}).click();
  await page.getByText(stale).waitFor();
  row = await woRow(page, 'Visita A3');
  assert.equal(row.status, 'Completada'); assert.equal(row.closedReason || '', ''); assert.equal(row.notes || '', '');
  // reprogramar una visita que otro dispositivo borró
  const n1Id = (await woRow(page, 'Visita N1')).id;
  await cardOf(page, 'Visita N1').getByRole('button', {name: 'Reprogramar'}).click();
  dlg = page.getByRole('dialog', {name: 'Reprogramar visita'});
  await dlg.getByLabel('Nueva fecha').fill(shift(d.today, 6));
  await page.evaluate(async () => { const db = await import('/js/store.js'), r = (await db.all('workOrders')).find(x => x.name === 'Visita N1'); await db.saveEntity('workOrders', r, {deleted: true}); });
  await dlg.getByRole('button', {name: 'Reprogramar', exact: true}).click();
  await page.getByText(stale).first().waitFor();
  const gone = await page.evaluate(async id => (await import('/js/store.js')).get('workOrders', id), n1Id);
  assert.equal(gone._sync.deleted, true); assert.equal(gone.dueDate, d.today); assert.equal(gone.manualEdit || '', '');
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('Reprogramar y Cancelar visita no desbordan a 375 px y sus botones son táctiles', async () => {
  const {context, page} = await newPage({hasTouch: true});
  await page.setViewportSize({width: 375, height: 800});
  const d = await loadFixture(page, {menu: true});
  await page.click('[data-action=menu]');
  await openList(page);
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  assert.equal(await fits(), true);
  const card = cardOf(page, 'Visita A1');
  await card.getByRole('button', {name: 'Más acciones'}).click();
  for (const name of ['Iniciar visita', 'Más acciones', 'Reasignar', 'Reprogramar', 'Cancelar visita', 'Abrir / editar']) {
    const box = await card.getByRole('button', {name, exact: true}).boundingBox();
    assert.ok(box.height >= 40, name + ' ' + JSON.stringify(box));
    assert.ok(box.x >= 0 && box.x + box.width <= 375, name + ' dentro de la pantalla ' + JSON.stringify(box));
  }
  await card.getByRole('button', {name: 'Reprogramar', exact: true}).click();
  const dlg = page.getByRole('dialog', {name: 'Reprogramar visita'});
  await dlg.waitFor();
  assert.equal(await fits(), true);
  for (const b of await dlg.getByRole('button').all()) { const box = await b.boundingBox(); assert.ok(box.height >= 40 && box.x >= 0 && box.x + box.width <= 375, JSON.stringify(box)); }
  const fbox = await dlg.getByLabel('Nueva fecha').boundingBox();
  assert.ok(fbox.height >= 40 && fbox.x + fbox.width <= 375, JSON.stringify(fbox));
  await page.keyboard.press('Escape');
  await card.getByRole('button', {name: 'Cancelar visita', exact: true}).click();
  const cdlg = page.getByRole('dialog', {name: 'Cancelar visita'});
  await cdlg.waitFor();
  assert.equal(await fits(), true);
  for (const b of await cdlg.getByRole('button').all()) { const box = await b.boundingBox(); assert.ok(box.height >= 40 && box.x >= 0 && box.x + box.width <= 375, JSON.stringify(box)); }
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('en el celular hay navegación inferior y las visitas esconden sus acciones secundarias bajo «Más acciones»', async () => {
  const {context, page} = await newPage();
  await openApp(page);
  await createCompany(page);
  await page.setViewportSize({width: 375, height: 812});
  await page.evaluate(async () => {
    const db = await import('/js/store.js'), {newCatalog} = await import('/js/catalogs.js'), {localDate} = await import('/js/domain.js');
    const companyId = (await db.all('companies'))[0].id;
    const asset = Object.assign(newCatalog('equipment', companyId), {name: 'Equipo Móvil', tag: 'EQ-M'}); await db.saveEntity('equipment', asset);
    await db.saveEntity('workOrders', Object.assign(newCatalog('workOrders', companyId), {name: 'Visita móvil', type: 'Orden de trabajo', planId: 'plan-movil', equipmentId: asset.id, dueDate: localDate(), status: 'Planificada'}));
    await db.saveEntity('workOrders', Object.assign(newCatalog('workOrders', companyId), {name: 'Plan móvil', type: 'Plan de mantenimiento', equipmentId: asset.id, anchorDate: localDate(), dueDate: localDate(), intervalDays: '30', status: 'Planificada', planState: 'Activo'}));
  });
  await page.reload({waitUntil: 'networkidle'});
  const bottom = page.getByRole('navigation', {name: 'Navegación principal'});
  await bottom.getByRole('button', {name: 'Planner'}).click();
  await page.waitForSelector('.planner-section');
  assert.equal(await bottom.getByRole('button', {name: 'Planner'}).getAttribute('aria-current'), 'page');
  const card = page.locator('[data-planner-visit]', {hasText: 'Visita móvil'}).first();
  await card.waitFor();
  const reschedule = card.getByRole('button', {name: 'Reprogramar'});
  assert.equal(await reschedule.isVisible(), false, 'las acciones secundarias empiezan ocultas en móvil');
  const more = card.getByRole('button', {name: 'Más acciones'});
  await more.click();
  await reschedule.waitFor();
  assert.equal(await more.getAttribute('aria-expanded'), 'true');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await bottom.getByRole('button', {name: 'Más opciones'}).click();
  await page.locator('#sidebar.open').waitFor();
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('la Vista general muestra al responsable qué requiere atención y al técnico sus visitas de hoy', async () => {
  const {context, page} = await newPage();
  await mockServer(page);
  await loadFixture(page);
  const tile = label => page.locator('.home-tiles .stat-card', {hasText: label}).locator('b');
  await page.locator('.home-panel h2', {hasText: 'Qué requiere atención'}).waitFor();
  assert.equal(await tile('Vencidas').innerText(), '1');
  assert.equal(await tile('Hoy').innerText(), '2');
  assert.equal(await tile('Sin técnico').innerText(), '1');
  await page.locator('.home-visit', {hasText: 'Visita A3'}).waitFor();
  await asUser(page, {id: 'u-ana', role: 'technician', email: 'ana@e.test', companyIds: ['*']});
  await page.locator('nav').getByText('Informes', {exact: true}).click();
  await page.locator('nav').getByText('Vista general', {exact: true}).click();
  await page.locator('.home-panel h2', {hasText: 'Mis visitas de hoy'}).waitFor();
  const rows = page.locator('.home-visit');
  await eventually(async () => assert.deepEqual(await rows.locator('b').allInnerTexts(), ['Visita A3', 'Visita A1']));
  assert.equal(await page.locator('.home-visit [data-action=planner-start]').count(), 2);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('la etiqueta QR lleva el logo, se puede descargar e imprimir, y al escanearla se abre el historial del equipo', async () => {
  const {context, page} = await newPage({acceptDownloads: true});
  await openApp(page);
  await createCompany(page, 'Etiquetas SpA');
  const ids = await page.evaluate(async () => {
    const db = await import('/js/store.js'), {newCatalog} = await import('/js/catalogs.js'), {localDate} = await import('/js/domain.js');
    const company = (await db.all('companies'))[0], canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
    const g = canvas.getContext('2d'); g.fillStyle = '#e17055'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#fff'; g.fillRect(16, 16, 32, 32);
    await db.saveEntity('companies', Object.assign(company, {logo: canvas.toDataURL('image/png')}));
    const asset = Object.assign(newCatalog('equipment', company.id), {name: 'Bomba Etiqueta', tag: 'EQ-QR1', brand: 'Marca', model: 'M-1'}); await db.saveEntity('equipment', asset);
    await db.saveEntity('equipment', Object.assign(newCatalog('equipment', company.id), {name: 'Segundo equipo', tag: 'EQ-QR2'}));
    await db.saveEntity('workOrders', Object.assign(newCatalog('workOrders', company.id), {name: 'Visita etiqueta', type: 'Orden de trabajo', planId: 'plan-q', equipmentId: asset.id, dueDate: localDate(), status: 'Planificada'}));
    return {id: asset.id};
  });
  await page.reload({waitUntil: 'networkidle'});
  await page.locator('nav').getByText('Equipos e historial', {exact: true}).click();
  await page.getByRole('button', {name: 'Imprimir etiquetas QR'}).click();
  await page.locator('#label-sheet-form').waitFor();
  assert.equal(await page.locator('#label-sheet-form [name=labelIds]').count(), 2);
  await page.evaluate(() => { window.__printed = null; window.print = () => { window.__printed = {cells: document.querySelectorAll('#label-sheet .label-cell').length, body: document.body.classList.contains('printing-labels')}; window.dispatchEvent(new Event('afterprint')); }; });
  await page.locator('#label-sheet-form [name=labelIds]').nth(1).uncheck();
  await page.getByRole('button', {name: 'Imprimir etiquetas', exact: true}).click();
  await eventually(async () => assert.deepEqual(await page.evaluate(() => window.__printed), {cells: 1, body: true}));
  assert.equal(await page.locator('#label-sheet').count(), 0, 'la hoja de impresión se limpia al terminar');
  // Etiqueta individual: se dibuja el SVG, se lee el QR con el mismo lector de la app y debe decir la dirección del equipo.
  await page.evaluate(id => { location.hash = ''; return id; }, ids.id);
  const decoded = await page.evaluate(async id => {
    const {labelSvg, labelData} = await import('/js/equipment-label.js'), {equipmentQR, qrSvg} = await import('/js/field-tools.js'), {decodeQR} = await import('/js/vendor/jsqr.js'), db = await import('/js/store.js');
    const company = (await db.all('companies'))[0], item = (await db.all('equipment')).find(x => x.id === id), url = equipmentQR(id, location.origin);
    const svg = labelSvg(labelData(item, company, url, company.logo));
    const img = new Image(); await new Promise((ok, fail) => { img.onload = ok; img.onerror = fail; img.src = URL.createObjectURL(new Blob([svg], {type: 'image/svg+xml'})); });
    const canvas = document.createElement('canvas'); canvas.width = 1063; canvas.height = 650; const g = canvas.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 1063, 650); g.drawImage(img, 0, 0, 1063, 650);
    const data = g.getImageData(0, 0, 1063, 650); return {text: decodeQR(data.data, 1063, 650)?.data || '', url, hasLogo: svg.includes('<image')};
  }, ids.id);
  assert.equal(decoded.hasLogo, true);
  assert.equal(decoded.text, decoded.url, 'el QR con el logo al centro se sigue leyendo');
  await page.goto(page.url().split('#')[0] + '#equipment=' + ids.id);
  await page.reload({waitUntil: 'networkidle'});
  const dialog = page.locator('.modal');
  await dialog.getByText('EQ-QR1 · Bomba Etiqueta').waitFor();
  await dialog.getByText('Mantenimiento programado').waitFor();
  await dialog.getByText('Visita etiqueta').waitFor();
  await dialog.getByRole('button', {name: 'Etiqueta QR'}).click();
  await page.locator('.label-preview svg image').waitFor();
  const [svgDownload] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', {name: 'Descargar SVG'}).click()]);
  assert.equal(svgDownload.suggestedFilename(), 'Etiqueta_EQ-QR1.svg');
  const [pngDownload] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', {name: 'Descargar PNG'}).click()]);
  assert.equal(pngDownload.suggestedFilename(), 'Etiqueta_EQ-QR1.png');
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('marcar una fotografía con flecha, círculo, recuadro, número y texto crea una copia anotada y conserva el original', async () => {
  const {context, page} = await newPage();
  await openApp(page);
  await createCompany(page);
  await page.getByText('Nuevo informe').first().click();
  await page.getByText('Almacenamiento con baterías y gestión de energía').click();
  await page.locator('button').filter({hasText: 'Evidencias'}).first().click();
  const base64 = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 800; c.height = 600; const g = c.getContext('2d'); g.fillStyle = '#808080'; g.fillRect(0, 0, 800, 600); return c.toDataURL('image/png').split(',')[1]; });
  await page.setInputFiles('input[type=file][accept*="image/png"]', {name: 'falla.png', mimeType: 'image/png', buffer: Buffer.from(base64, 'base64')});
  await page.getByRole('button', {name: 'Marcar evidencia'}).first().click();
  const editor = page.locator('#annotation-editor');
  await editor.waitFor();
  for (const name of ['Flecha', 'Círculo', 'Recuadro', 'Número', 'Texto', 'Deshacer', 'Rehacer', 'Limpiar marcas']) await editor.getByRole('button', {name, exact: true}).waitFor();
  assert.equal(await editor.getByRole('button', {name: 'Deshacer'}).isDisabled(), true, 'sin marcas no hay nada que deshacer');
  await page.getByRole('button', {name: 'Guardar copia anotada'}).click();
  await page.locator('#toast.visible', {hasText: 'Agrega al menos una marca'}).waitFor();
  const canvas = page.locator('#annotation-canvas'), box = await canvas.boundingBox(), at = (fx, fy) => [box.x + box.width * fx, box.y + box.height * fy];
  const drag = async (from, to) => { await page.mouse.move(...at(...from)); await page.mouse.down(); await page.mouse.move(...at(...to), {steps: 6}); await page.mouse.up(); };
  await editor.getByRole('button', {name: 'Flecha', exact: true}).click(); await drag([0.1, 0.1], [0.4, 0.3]);
  await editor.locator('[data-annotate-color="#fdd835"]').click();
  await editor.getByRole('button', {name: 'Círculo', exact: true}).click(); await drag([0.5, 0.1], [0.8, 0.4]);
  await editor.getByRole('button', {name: 'Recuadro', exact: true}).click(); await drag([0.1, 0.6], [0.4, 0.9]);
  await editor.getByRole('button', {name: 'Número', exact: true}).click(); await page.mouse.click(...at(0.6, 0.7)); await page.mouse.click(...at(0.7, 0.8));
  await editor.getByRole('button', {name: 'Texto', exact: true}).click(); await page.mouse.click(...at(0.45, 0.5));
  await page.locator('.annotation-text').fill('Fuga de aceite'); await page.keyboard.press('Enter');
  await editor.getByRole('button', {name: 'Deshacer'}).click();
  assert.equal(await editor.getByRole('button', {name: 'Rehacer'}).isDisabled(), false);
  await editor.getByRole('button', {name: 'Rehacer'}).click();
  await page.fill('#annotation-caption', 'Fuga en el sello de la bomba');
  await page.getByRole('button', {name: 'Guardar copia anotada'}).click();
  await page.locator('#toast.visible', {hasText: 'Copia anotada añadida'}).waitFor();
  const result = await page.evaluate(async () => {
    const ids = Object.keys(localStorage).length; const db = await import('/js/store.js'); const reports = await db.all('reports'), r = reports[reports.length - 1], load = src => new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.src = src; });
    const scan = async src => { const i = await load(src), c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let colored = 0; for (let k = 0; k < d.length; k += 4) if (Math.abs(d[k] - d[k + 1]) > 40 || Math.abs(d[k + 1] - d[k + 2]) > 40) colored++; return colored; };
    return {count: r.photos.length, caption: r.photos[1]?.caption, original: r.photos[1]?.originalPhotoId === r.photos[0].id, markedPixels: await scan(r.photos[1].dataUrl), originalPixels: await scan(r.photos[0].dataUrl)};
  });
  assert.equal(result.count, 2);
  assert.match(result.caption, /^Fuga en el sello de la bomba\. Original conservado sin cambios\.$/);
  assert.equal(result.original, true);
  assert.equal(result.originalPixels, 0, 'el original no se modifica');
  assert.ok(result.markedPixels > 2000, 'la copia lleva marcas de color: ' + result.markedPixels);
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('una fotografía que no se puede leer no impide agregar las demás y explica qué hacer', async () => {
  const {context, page} = await newPage();
  await openApp(page);
  await createCompany(page);
  await page.getByText('Nuevo informe').first().click();
  await page.getByText('Almacenamiento con baterías y gestión de energía').click();
  await page.locator('button').filter({hasText: 'Evidencias'}).first().click();
  const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 300; const g = c.getContext('2d'); g.fillStyle = '#336699'; g.fillRect(0, 0, 400, 300); return c.toDataURL('image/png').split(',')[1]; });
  const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(200, 7)]);
  await page.setInputFiles('#photos-input', [{name: 'IMG_0007.jpg', mimeType: 'image/jpeg', buffer: heic}, {name: 'buena.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64')}]);
  const toast = page.locator('#toast.visible');
  await eventually(async () => { const text = await toast.innerText(); assert.match(text, /Se agregaron 1 de 2 fotografías\. .*IMG_0007\.jpg.*HEIC/s); assert.doesNotMatch(text, /source image/i); });
  await eventually(async () => assert.equal(await page.locator('.photo-card').count(), 1), {timeout: 10000});
  assert.equal(await page.locator('#photos-input').inputValue(), '', 'el selector queda listo para elegir otra vez la misma foto');
  assert.deepEqual(page.errors, []);
  await context.close();
});

test('informe híbrido firmable: se aprueba, lo firman técnico y cliente con el dedo y solo entonces se emite', async () => {
  // Servidor propio: esta prueba conecta una cuenta y recorre el flujo documental completo contra el Worker.
  const own = await startServer();
  try {
    const {context, page} = await newPage();
    await openApp(page, own.url);
    await page.getByText('Sincronización').first().click();
    await page.fill('#login-email', 'firmas@e2e.test'); await page.fill('#login-password', 'e2e-password-12345');
    await page.locator('summary', {hasText: 'Primer acceso'}).click();
    await page.fill('#setup-token', SETUP_TOKEN);
    await page.getByText('Conectar dispositivo').click();
    await page.waitForSelector('text=Cerrar sesión');
    await createCompany(page);
    await page.getByText('Nuevo informe').first().click();
    await page.getByText('Puesta en marcha sistema híbrido (generador + paneles + baterías)').click();
    // Precarga: equipos, mediciones, checklist y secciones.
    await page.locator('.editor-grid').waitFor();
    await eventually(async () => assert.equal(await page.evaluate(async () => { const db = await import('/js/store.js'); return (await db.all('reports')).filter(x => x.template === 'hybrid').length; }), 1));
    const created = await page.evaluate(async () => { const db = await import('/js/store.js'); const r = (await db.all('reports')).find(x => x.template === 'hybrid'); return {folio: r.folio, brand: r.equipment.brand, controller: r.equipment.controller, sections: r.customSections.map(x => x.title), measures: r.measurements.length, checks: r.checklist.length, assets: r.assets.map(a => a.model)}; });
    assert.match(created.folio, /^PH-/); assert.equal(created.brand, 'Victron Energy'); assert.equal(created.controller, 'PS0600');
    assert.equal(created.sections.length, 6); assert.ok(created.measures >= 20); assert.equal(created.checks, 10); assert.ok(created.assets.some(m => /6 × Pylontech UP5000/.test(m)));
    // Contenido mínimo para poder aprobar (se escribe directamente en el almacén local).
    await page.evaluate(async () => { const db = await import('/js/store.js'); const r = (await db.all('reports')).find(x => x.template === 'hybrid'); Object.assign(r, {customerCompany: 'Cliente de Prueba SpA', customerName: 'María Soto', customerRole: 'Administradora', technician: 'Juan Pérez', technicianRole: 'Ingeniero de servicio', site: 'Predio de ejemplo', objective: 'Poner en marcha el sistema híbrido.', scope: 'Inversores, baterías, generador y paneles.', workPerformed: 'Pruebas en Modo 1 y Modo 2.', conclusions: 'Sistema operando de forma estable.', result: 'Conforme'}); r.checklist.forEach(i => { i.condition = 'Conforme'; }); await db.saveEntity('reports', r); });
    await page.reload({waitUntil: 'networkidle'});
    await page.getByText('Informes').first().click();
    const folio = created.folio;
    const openReport = async () => { await page.reload({waitUntil: 'networkidle'}); await page.getByText('Informes').first().click(); await page.getByText(folio).first().click(); await page.locator('[data-action="tab"][data-index="7"]').first().click(); };
    const act = async (label, expectStatus) => { await page.getByRole('button', {name: label}).first().click(); await page.waitForTimeout(3000); await eventually(async () => { await openReport(); await page.locator('.editor-save .pill', {hasText: expectStatus}).first().waitFor({timeout: 1500}); }, {timeout: 60000, interval: 3500}); };
    await openReport();
    // En Borrador no hay firma posible y el panel lo explica.
    assert.equal(await page.locator('[data-action="sign-open"]').count(), 0);
    assert.match(await page.locator('.signature-panel').innerText(), /cuando el informe esté Aprobado/);
    await act('Enviar a revisión', 'En revisión');
    await act('Aprobar', 'Aprobado');
    // Con el informe Aprobado aún no se puede emitir: faltan las firmas.
    assert.equal(await page.locator('[data-action="sign-open"]').count(), 2);
    const draw = async () => { const box = await page.locator('#sign-canvas').boundingBox(); await page.mouse.move(box.x + 30, box.y + 60); await page.mouse.down(); await page.mouse.move(box.x + 120, box.y + 140, {steps: 6}); await page.mouse.move(box.x + 200, box.y + 50, {steps: 6}); await page.mouse.move(box.x + 300, box.y + 120, {steps: 6}); await page.mouse.up(); };
    // Firmar sin trazo se rechaza.
    await page.locator('[data-party="technician"][data-action="sign-open"]').click();
    await page.getByRole('button', {name: 'Firmar documento'}).click();
    await page.locator('#toast.visible', {hasText: 'Dibuja la firma'}).waitFor();
    await draw(); await page.fill('#sign-role', '11.111.111-1');
    await page.getByRole('button', {name: 'Firmar documento'}).click(); await page.waitForTimeout(3000);
    await eventually(async () => { await openReport(); assert.match(await page.locator('[data-party="technician"].signature-box').innerText(), /Firmado/); }, {timeout: 60000, interval: 3500});
    assert.match(await page.locator('[data-party="technician"].signature-box').innerText(), /11\.111\.111-1/);
    assert.equal(await page.locator('[data-party="technician"].signature-box img.signature-preview').count(), 1);
    await page.locator('[data-party="client"][data-action="sign-open"]').click();
    await page.fill('#sign-role', 'Administradora · 22.222.222-2'); await draw();
    await page.getByRole('button', {name: 'Firmar documento'}).click(); await page.waitForTimeout(3000);
    await eventually(async () => { await openReport(); assert.match(await page.locator('[data-party="client"].signature-box').innerText(), /Firmado/); }, {timeout: 60000, interval: 3500});
    // Con la firma del cliente ya no hay más firmas ni devolución a borrador: solo revisión nueva o emisión.
    assert.equal(await page.locator('[data-action="sign-open"]').count(), 0);
    assert.equal(await page.locator('[data-action="lifecycle"][data-status="Borrador"]').count(), 0);
    assert.ok(await page.locator('[data-action="revision"]').count() >= 1);
    assert.match(await page.locator('.signature-panel').innerText(), /ya firmó/);
    await act('Emitir documento', 'Emitido');
    assert.equal(await page.locator('[data-action="sign-open"]').count(), 0);
    const stored = await page.evaluate(async () => { const db = await import('/js/store.js'); const r = (await db.all('reports')).find(x => x.template === 'hybrid'); return {status: r.status, t: !!r.technicianSignature, c: !!r.clientSignature, tAt: r.technicianSignedAt, cAt: r.clientSignedAt, sealed: !!r.integrity?.hash, name: r.customerName, role: r.customerRole}; });
    assert.deepEqual({status: stored.status, t: stored.t, c: stored.c, sealed: stored.sealed, name: stored.name, role: stored.role}, {status: 'Emitido', t: true, c: true, sealed: true, name: 'María Soto', role: 'Administradora · 22.222.222-2'});
    assert.ok(Date.parse(stored.tAt) <= Date.parse(stored.cAt));
    await context.close();
  } finally { own.stop(); }
});

test('Armar con Claude: se copian las instrucciones, se pega la respuesta y las descripciones se aplican a las fotos en orden', async () => {
  const {context, page} = await newPage({permissions: ['clipboard-read', 'clipboard-write']});
  await openApp(page);
  await createCompany(page);
  await page.getByText('Plantillas').first().click();
  await page.getByRole('button', {name: 'Armar con Claude'}).first().click();
  await page.selectOption('#claude-template', 'generator');
  await page.getByRole('button', {name: 'Copiar instrucciones para Claude'}).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(copied, /grupo electrógeno/); assert.match(copied, /```json/); assert.match(copied, /No inventes/);
  const reply = JSON.stringify({informe: {title: 'Mantenimiento de generador', serviceDate: '2026-05-02', customerCompany: 'Cliente SpA', site: 'Planta Norte', technician: 'Juan Pérez', objective: 'Verificar el estado del generador.', scope: 'Inspección completa.', workPerformed: 'Se revisaron filtros y niveles.', conclusions: 'Equipo operativo.', findings: [{title: 'Filtro saturado', description: 'Se observó filtro con suciedad.', recommendation: 'Reemplazar en la próxima visita.', priority: 'Media'}], photoCaptions: ['Filtro de aire sucio.', 'Placa del generador.']}});
  await page.fill('#claude-text', 'Aquí va:\n```json\n' + reply + '\n```');
  await page.getByRole('button', {name: 'Crear borrador'}).click();
  await page.locator('.editor-grid').waitFor();
  const r = await page.evaluate(async () => { const db = await import('/js/store.js'); const x = (await db.all('reports')).find(r => r.title === 'Mantenimiento de generador'); return {status: x.status, objective: x.objective, customer: x.customerCompany, findings: x.findings.length, tag: x.template}; });
  assert.deepEqual(r, {status: 'Borrador', objective: 'Verificar el estado del generador.', customer: 'Cliente SpA', findings: 1, tag: 'generator'});
  // las fotos se agregan en el mismo orden y reciben su descripción
  const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 300; const g = c.getContext('2d'); g.fillStyle = '#668'; g.fillRect(0, 0, 400, 300); return c.toDataURL('image/png').split(',')[1]; });
  await page.locator('[data-action="tab"][data-index="5"]').first().click();
  await page.setInputFiles('input[type=file][accept*="image/png"]', [{name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64')}, {name: 'b.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64')}]);
  await eventually(async () => assert.deepEqual(await page.evaluate(async () => { const db = await import('/js/store.js'); return (await db.all('reports')).find(r => r.title === 'Mantenimiento de generador').photos.map(p => p.caption); }), ['Filtro de aire sucio.', 'Placa del generador.']));
  // un JSON inválido no crea nada y explica qué hacer
  await page.getByText('Plantillas').first().click();
  await page.getByRole('button', {name: 'Armar con Claude'}).first().click();
  await page.fill('#claude-text', 'no es json');
  await page.getByRole('button', {name: 'Crear borrador'}).click();
  await page.locator('#toast.visible', {hasText: 'No encontré un JSON'}).waitFor();
  await context.close();
});

test('Armar con Claude: se vincula al equipo del catálogo (detecta el TAG) y el catálogo manda sobre el JSON', async () => {
  const {context, page} = await newPage();
  await openApp(page);
  await createCompany(page);
  await page.evaluate(async () => {
    const db = await import('/js/store.js'), {newCatalog} = await import('/js/catalogs.js');
    const company = (await db.all('companies'))[0];
    const customer = Object.assign(newCatalog('customers', company.id), {name: 'Minera Catálogo SpA'}); await db.saveEntity('customers', customer);
    const site = Object.assign(newCatalog('sites', company.id), {name: 'Planta Catálogo', customerId: customer.id}); await db.saveEntity('sites', site);
    await db.saveEntity('equipment', Object.assign(newCatalog('equipment', company.id), {name: 'Generador', tag: 'GEN-77', brand: 'Cummins', model: 'C33', serial: 'S-77', customerId: customer.id, siteId: site.id}));
  });
  await page.reload(); await page.locator('.app-shell, main').first().waitFor();
  await page.getByText('Plantillas').first().click();
  await page.getByRole('button', {name: 'Armar con Claude'}).first().click();
  assert.equal(await page.locator('#claude-equipment').inputValue(), 'auto');
  await page.selectOption('#claude-template', 'generator');
  const reply = JSON.stringify({informe: {title: 'Mantención vinculada', maintenanceType: 'preventivo', customerCompany: 'Otro nombre', site: 'Otro sitio', equipment: {assetTag: 'gen 77', brand: 'Marca del JSON', location: 'Caseta norte'}, findings: [{title: 'Fuga', description: 'Fuga menor.', recommendation: 'Cambiar.', priority: 'Alta', status: 'Resuelto', resolution: 'Se cambió la manguera'}]}});
  await page.fill('#claude-text', reply);
  await page.getByRole('button', {name: 'Crear borrador'}).click();
  await page.locator('.editor-grid').waitFor();
  const r = await page.evaluate(async () => { const db = await import('/js/store.js'); const x = (await db.all('reports')).find(r => r.title === 'Mantención vinculada'); return {ref: !!x.equipmentRef, customer: x.customerCompany, site: x.site, brand: x.equipment.brand, location: x.equipment.location, type: x.maintenanceType, fstatus: x.findings[0].status, fres: x.findings[0].resolution}; });
  assert.deepEqual(r, {ref: true, customer: 'Minera Catálogo SpA', site: r.site, brand: 'Cummins', location: 'Caseta norte', type: 'Preventivo', fstatus: 'Resuelto', fres: 'Se cambió la manguera'});
  assert.match(r.site, /Planta Catálogo/);
  await context.close();
});

test('presentar gráficos: toca para ver el valor, arrastra para acercar y restablece; el gráfico de barras compara mediciones', async () => {
  const {context, page} = await newPage();
  await openApp(page);
  await createCompany(page);
  await page.getByText('Nuevo informe').first().click();
  await page.getByText('Informe técnico general').first().click();
  await page.locator('.editor-grid').waitFor();
  await eventually(async () => assert.equal(await page.evaluate(async () => (await (await import('/js/store.js')).all('reports')).length), 1));
  await page.evaluate(async () => {
    const db = await import('/js/store.js'), r = (await db.all('reports'))[0], t0 = Date.UTC(2026, 4, 1, 12);
    r.charts = [{id: 'l1', title: 'SOC durante la carga', unit: '%', source: 'manual', note: '', tz: 'America/Santiago', points: Array.from({length: 30}, (_, i) => ({t: t0 + i * 600000, v: 30 + i * 1.5}))}];
    r.measurements = [{id: 'm1', label: 'Modo 1 · Generador', value: '7000', unit: 'W', reference: ''}, {id: 'm2', label: 'Modo 2 · Solar', value: '4200', unit: 'W', reference: ''}];
    await db.saveEntity('reports', r);
  });
  await page.reload({waitUntil: 'networkidle'});
  await page.getByText('Informes').first().click();
  await page.locator('.report-open').first().click();
  await page.locator('[data-action="tab"][data-index="2"]').first().click();
  // gráfico de barras desde las mediciones
  await page.getByRole('button', {name: 'Comparar mediciones'}).click();
  await page.locator('[data-bar]').first().check(); await page.locator('[data-bar]').nth(1).check();
  await page.fill('#bars-title', 'Potencia por modo');
  await page.getByRole('button', {name: 'Agregar gráfico'}).click();
  await page.locator('#toast.visible', {hasText: 'Gráfico agregado'}).waitFor();
  // evento marcado sobre el gráfico de línea
  await page.locator('[data-action="chart-event-add"]').first().click();
  await page.fill('#event-label', 'Arranque del generador');
  await page.getByRole('button', {name: 'Agregar evento'}).click();
  await page.locator('#toast.visible', {hasText: 'Evento agregado'}).waitFor();
  assert.match(await page.locator('.chart-events-edit').first().innerText(), /Arranque del generador/);
  // presentación interactiva
  await page.getByRole('button', {name: 'Presentar gráficos al cliente'}).click();
  assert.match(await page.locator('.chart-present figure').first().innerText(), /Arranque del generador/);
  const svg = page.locator('.chart-present .chart-live svg').first();
  await svg.waitFor();
  assert.equal(await page.locator('.chart-present figure.doc-chart').count(), 2);
  const box = await svg.boundingBox();
  const labelBefore = await page.locator('.chart-present figure').first().locator('svg text').last().textContent();
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.locator('.chart-tip').first().waitFor({state: 'visible'});
  assert.match(await page.locator('.chart-tip').first().innerText(), /%.*\d{2}\/\d{2}\/20\d{2} \d{2}:\d{2}/);
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.5); await page.mouse.down(); await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5, {steps: 8}); await page.mouse.up();
  await page.getByRole('button', {name: 'Restablecer zoom'}).waitFor({state: 'visible'});
  const labelZoom = await page.locator('.chart-present figure').first().locator('svg text').last().textContent();
  assert.notEqual(labelZoom, labelBefore);
  await page.getByRole('button', {name: 'Restablecer zoom'}).click();
  assert.equal(await page.getByRole('button', {name: 'Restablecer zoom'}).isHidden(), true);
  assert.match(await page.locator('.chart-present figure').nth(1).innerText(), /Potencia por modo/);
  await context.close();
});

test('Armar con IA: genera un borrador y se revisa bloque por bloque; solo se incorpora lo confirmado', async () => {
  const own = await startServer();
  try {
    const {context, page} = await newPage();
    await openApp(page, own.url);
    await page.getByText('Sincronización').first().click();
    await page.fill('#login-email', 'ia@e2e.test'); await page.fill('#login-password', 'e2e-password-12345');
    await page.locator('summary', {hasText: 'Primer acceso'}).click();
    await page.fill('#setup-token', SETUP_TOKEN);
    await page.getByText('Conectar dispositivo').click();
    await page.waitForSelector('text=Cerrar sesión');
    await createCompany(page);
    await page.getByText('Nuevo informe').first().click();
    await page.getByText('Informe técnico general').first().click();
    await page.locator('.editor-grid').waitFor();
    let sent = null;
    await page.route('**/api/ai/draft', async route => {
      sent = route.request().postDataJSON();
      await route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({requiresReview: true, engine: 'cloudflare', warnings: [], photoNotes: {}, draft: {fields: {objective: 'Revisar el equipo tras la falla.', scope: 'Inspección del tablero.', workPerformed: 'Se midió la tensión y se ajustó el parámetro.'}, sections: {}, captions: {}, questions: ['¿Cuál era la tensión inicial?']}})});
    });
    await page.getByRole('button', {name: 'Armar con IA'}).click();
    await page.getByRole('button', {name: 'Generar borrador'}).click();
    await page.locator('#toast.visible', {hasText: 'Cuéntale a la IA'}).waitFor();
    await page.fill('#ai-notes', 'El cliente reportó una caída de tensión; llegué, medí y ajusté el parámetro.');
    await page.getByRole('button', {name: 'Generar borrador'}).click();
    await page.getByText('¿Cuál era la tensión inicial?').waitFor();
    assert.match(sent.notes, /caída de tensión/); assert.equal(sent.template, 'general'); assert.deepEqual(sent.photos, []);
    await page.getByRole('button', {name: 'Revisar propuestas'}).click();
    await page.getByText('Bloque 1 de 3').waitFor();
    await page.fill('#ai-step-text', 'Revisar el equipo tras la falla de tensión.');
    await page.getByRole('button', {name: 'Usar y continuar'}).click();
    await page.getByText('Bloque 2 de 3').waitFor();
    await page.getByRole('button', {name: 'Omitir este bloque'}).click();
    await page.getByText('Bloque 3 de 3').waitFor();
    await page.getByRole('button', {name: 'Usar y continuar'}).click();
    await page.getByText('Incorporaste 2 bloques').waitFor();
    const r = await page.evaluate(async () => { const db = await import('/js/store.js'); const x = (await db.all('reports')).find(r => r.template === 'general'); return {objective: x.objective, scope: x.scope, work: x.workPerformed, hist: x.history.map(h => h.action)}; });
    assert.equal(r.objective, 'Revisar el equipo tras la falla de tensión.'); assert.equal(r.scope, ''); assert.match(r.work, /ajustó el parámetro/);
    assert.ok(r.hist.some(h => /sugerido por IA y revisado: Objetivo/.test(h)));
    await context.close();
  } finally { own.stop(); }
});

test('ficha pública del equipo: se activa desde la etiqueta y se abre sin iniciar sesión, sin filtrar datos del cliente', async () => {
  const own = await startServer();
  try {
    const {context, page} = await newPage();
    await openApp(page, own.url);
    await page.getByText('Sincronización').first().click();
    await page.fill('#login-email', 'qr@e2e.test'); await page.fill('#login-password', 'e2e-password-12345');
    await page.locator('summary', {hasText: 'Primer acceso'}).click();
    await page.fill('#setup-token', SETUP_TOKEN);
    await page.getByText('Conectar dispositivo').click();
    await page.waitForSelector('text=Cerrar sesión');
    await createCompany(page, 'Solis E2E SpA');
    const id = await page.evaluate(async () => {
      const db = await import('/js/store.js'), {newCatalog} = await import('/js/catalogs.js'), sync = await import('/js/sync.js');
      const company = (await db.all('companies'))[0];
      const customer = Object.assign(newCatalog('customers', company.id), {name: 'Cliente Reservado SA'}); await db.saveEntity('customers', customer);
      const site = Object.assign(newCatalog('sites', company.id), {name: 'Planta Reservada', customerId: customer.id}); await db.saveEntity('sites', site);
      const eq = Object.assign(newCatalog('equipment', company.id), {name: 'Generador QR', tag: 'GEN-QR', brand: 'Cummins', model: 'C100', serial: 'S-1', customerId: customer.id, siteId: site.id}); await db.saveEntity('equipment', eq);
      await sync.synchronize(); return eq.id;
    });
    await page.goto(page.url().split('#')[0] + '#equipment=' + id);
    await page.reload({waitUntil: 'networkidle'});
    await page.locator('.modal').getByRole('button', {name: 'Etiqueta QR'}).click();
    await page.locator('.public-card b', {hasText: 'Ficha pública desactivada'}).waitFor();
    await page.getByRole('button', {name: 'Activar ficha pública'}).click();
    await page.getByText('Ficha pública activa').waitFor();
    const link = await page.locator('.public-card a').getAttribute('href');
    assert.match(link, /\/e\/[A-Za-z0-9_-]{43}$/);
    // Un visitante sin sesión (contexto nuevo, sin cookies ni service worker) abre la ficha.
    const visitor = await browser.newContext({viewport: {width: 375, height: 800}}), vp = await visitor.newPage();
    await vp.goto(link);
    await vp.getByText('GEN-QR').first().waitFor();
    const text = await vp.locator('body').innerText();
    for (const t of ['Generador QR', 'Cummins', 'Solis E2E SpA', 'Historial de servicios', 'Aún no hay servicios registrados']) assert.ok(text.includes(t), 'falta ' + t);
    assert.ok(!text.includes('Cliente Reservado'), 'no debe mostrar el cliente');
    assert.equal(await vp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'sin desborde horizontal en 375 px');
    await vp.screenshot({path: path.join(own.dir, 'ficha.png'), fullPage: true});
    // Quien tiene sesión en la plataforma (el dueño) no ve la ficha pública: pasa directo al equipo dentro de la aplicación.
    const staff = await context.newPage(); await staff.goto(link);
    await staff.waitForURL(u => u.hash === '#equipment=' + id, {timeout: 15000});
    await staff.close();
    // Desactivar la ficha la deja fuera de servicio de inmediato.
    await page.getByRole('button', {name: 'Desactivar'}).click();
    await page.locator('.public-card b', {hasText: 'Ficha pública desactivada'}).waitFor();
    await vp.reload(); await vp.getByText('Esta ficha ya no está disponible').waitFor();
    await visitor.close(); await context.close();
  } finally { own.stop(); }
});

test('el control por horómetro está disponible en cualquier plantilla y calcula el próximo mantenimiento', async () => {
  const {context, page} = await newPage();
  await openApp(page);
  await createCompany(page);
  await page.getByText('Nuevo informe').first().click();
  await page.getByText('Informe técnico general').first().click();
  await page.locator('.editor-grid').waitFor();
  await page.getByRole('tab', {name: 'Equipos'}).click();
  await page.getByText('Control por horómetro').waitFor();
  await page.fill('[data-field="schedule.hourmeter"]', '1674.93');
  await page.fill('[data-field="schedule.avgDailyHours"]', '4');
  await page.fill('[data-field="serviceDate"]', '2026-12-05').catch(() => {});
  await page.locator('button', {hasText: 'Vista previa'}).first().click();
  const frame = page.frameLocator('#report-preview');
  await frame.getByText('1924.93 h').waitFor();
  assert.match(await frame.locator('body').innerText(), /próximo mantenimiento/i);
  assert.match(await frame.locator('body').innerText(), /fecha estimada/i);
  assert.deepEqual(page.errors, []);
  await context.close();
});

// ---- 3.23.0 · Gestión industrial ----
const seedBase = page => page.evaluate(async () => {
  const db = await import('/js/store.js'), {newCatalog} = await import('/js/catalogs.js'), {localDate} = await import('/js/domain.js');
  const companyId = (await db.all('companies'))[0].id, today = localDate();
  const customer = Object.assign(newCatalog('customers', companyId), {name: 'Cliente Industrial'}); await db.saveEntity('customers', customer);
  const site = Object.assign(newCatalog('sites', companyId), {name: 'Planta Industrial', customerId: customer.id, address: 'Ruta 23 km 4', city: 'Calama', phone: '+56 9 5555 4444'}); await db.saveEntity('sites', site);
  const eq = Object.assign(newCatalog('equipment', companyId), {name: 'Compresor', tag: 'CMP-01', customerId: customer.id, siteId: site.id, criticality: 'A', hourmeter: '980', hourmeterDate: today, hourInterval: '250', avgDailyHours: '10'}); await db.saveEntity('equipment', eq);
  const child = Object.assign(newCatalog('equipment', companyId), {name: 'Motor del compresor', tag: 'CMP-01-M', customerId: customer.id, siteId: site.id, parentId: eq.id}); await db.saveEntity('equipment', child);
  return {companyId, customerId: customer.id, siteId: site.id, equipmentId: eq.id, today};
});
const goto = async (page, label) => { await page.locator('nav').getByText(label, {exact: true}).click(); };

test('repuestos: una salida baja el stock, avisa que hay que reponer y queda en el historial', async () => {
  const {context, page} = await newPage();
  await openApp(page); await createCompany(page);
  const ids = await seedBase(page);
  await page.evaluate(async () => { const db = await import('/js/store.js'), {newOperation} = await import('/js/operations.js'); const c = (await db.all('companies'))[0]; await db.saveEntity('parts', Object.assign(newOperation('parts', c.id), {name: 'Filtro de aceite', code: 'FA-1', unit: 'un', stock: '3', minStock: '2'})); });
  await page.reload({waitUntil: 'networkidle'});
  await page.locator('.alert-chip', {hasText: /repuestos? bajo/}).count().then(n => assert.equal(n, 0));
  await goto(page, 'Repuestos e insumos');
  const card = page.locator('[data-operation-card]', {hasText: 'Filtro de aceite'});
  await card.getByRole('button', {name: 'Registrar movimiento'}).click();
  await page.fill('#part-move-form [name=qty]', '2'); await page.fill('#part-move-form [name=ref]', 'M-0001');
  await page.getByRole('button', {name: 'Guardar movimiento'}).click();
  await card.locator('.pill.red', {hasText: 'Reponer'}).waitFor();
  const r = await page.evaluate(async () => { const db = await import('/js/store.js'); const p = (await db.all('parts'))[0]; return {stock: p.stock, history: JSON.parse(p.history)}; });
  assert.equal(r.stock, '1'); assert.equal(r.history[0].ref, 'M-0001'); assert.equal(r.history[0].type, 'Salida');
  await card.getByRole('button', {name: 'Registrar movimiento'}).click();
  await page.fill('#part-move-form [name=qty]', '9'); await page.getByRole('button', {name: 'Guardar movimiento'}).click();
  await page.locator('#part-move-error', {hasText: 'No hay existencias suficientes'}).waitFor();
  await page.getByRole('button', {name: 'Cancelar'}).click();
  await goto(page, 'Vista general');
  await page.locator('.alert-chip', {hasText: /1 repuesto bajo el mínimo/}).waitFor();
  void ids; assert.deepEqual(page.errors, []); await context.close();
});

test('confiabilidad: horómetro, árbol de activos, visita desde el horómetro, Excel y búsqueda global', async () => {
  const {context, page} = await newPage({acceptDownloads: true});
  await openApp(page); await createCompany(page);
  await seedBase(page);
  await page.reload({waitUntil: 'networkidle'});
  await goto(page, 'Confiabilidad');
  await page.getByRole('heading', {name: 'Mantenimiento por horómetro'}).waitFor();
  const row = page.locator('.kpi-table tbody tr', {hasText: 'CMP-01'}).first();
  await row.getByRole('button', {name: 'Crear visita'}).click();
  await page.locator('#toast.visible', {hasText: 'Visita creada'}).waitFor();
  const visit = await page.evaluate(async () => (await (await import('/js/store.js')).all('workOrders')).find(w => w.name.startsWith('Mantención por horómetro')));
  assert.ok(visit.equipmentId && visit.dueDate);
  const tree = await page.locator('.asset-tree li').allInnerTexts();
  assert.ok(tree[0].includes('CMP-01') && tree[1].includes('CMP-01-M'), tree.join('|'));
  assert.match(await page.locator('.asset-tree li').nth(1).getAttribute('style'), /margin-left:\s*18px/);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', {name: 'Exportar todo a Excel'}).click()]);
  assert.match(download.suggestedFilename(), /^solis-datos-\d{4}-\d{2}-\d{2}\.xlsx$/);
  const buf = await (await import('node:fs/promises')).readFile(await download.path());
  assert.equal(buf.subarray(0, 2).toString(), 'PK');
  const {readXlsx} = await import('../public/js/xlsx.js'); const sheets = await readXlsx(buf);
  assert.ok(sheets.map(s => s.name).includes('Confiabilidad')); assert.ok(sheets[0].rows.some(r => r.includes('CMP-01')));
  await page.keyboard.press('Control+K');
  await page.fill('#command-query', 'cmp-01-m');
  await page.locator('.command-result', {hasText: 'Motor del compresor'}).waitFor();
  await page.locator('.command-result', {hasText: 'Motor del compresor'}).click();
  await page.getByRole('dialog').waitFor();
  assert.deepEqual(page.errors, []); await context.close();
});

test('informe: importar mediciones desde CSV, instrumentos con calibración y comparación con otro informe', async () => {
  const {context, page} = await newPage();
  await openApp(page); await createCompany(page);
  const ids = await seedBase(page);
  await page.evaluate(async ([ids]) => {
    const db = await import('/js/store.js'), {newOperation} = await import('/js/operations.js'), {newReport} = await import('/js/domain.js');
    await db.saveEntity('instruments', Object.assign(newOperation('instruments', ids.companyId), {name: 'Multímetro Fluke', code: 'MM-1', calibrationDue: '2030-01-01'}));
    const c = (await db.all('companies'))[0], prev = Object.assign(newReport('general', c, 'M-9000'), {title: 'Servicio anterior', serviceDate: '2026-06-01', equipmentRef: ids.equipmentId, measurements: [{id: 'm1', label: 'Tensión L1', value: '220', unit: 'V', reference: ''}], findings: [{id: 'f1', title: 'Fuga de aceite', description: 'd', priority: 'Alta', recommendation: 'r', owner: '', dueDate: '', status: 'Pendiente', resolution: '', equipmentTag: '', photoIds: []}]});
    await db.saveEntity('reports', prev);
  }, [ids]);
  await page.reload({waitUntil: 'networkidle'});
  await page.evaluate(async ([ids]) => { const db = await import('/js/store.js'); void db; }, [ids]);
  await page.getByText('Plantillas').first().click();
  await page.getByRole('button', {name: 'Armar con Claude'}).first().click();
  await page.fill('#claude-text', JSON.stringify({informe: {title: 'Servicio actual', serviceDate: '2026-12-01', equipment: {assetTag: 'cmp-01'}}}));
  await page.getByRole('button', {name: 'Crear borrador'}).click();
  await page.locator('.editor-grid').waitFor();
  await page.getByRole('tab', {name: 'Equipos'}).click();
  await page.selectOption('#instrument-pick', {label: 'Multímetro Fluke · MM-1'});
  await page.getByRole('button', {name: 'Agregar instrumento'}).click();
  await page.locator('.repeat-card', {hasText: 'Multímetro Fluke'}).waitFor();
  await page.getByRole('tab', {name: 'Mediciones'}).click();
  await page.setInputFiles('#measure-file', {name: 'lecturas.csv', mimeType: 'text/csv', buffer: Buffer.from('Parámetro;Valor;Unidad\nTensión L1;231,5;V\nPresión de aceite;4,2;bar\n')});
  await page.getByRole('dialog').getByText('2 mediciones encontradas').waitFor();
  await page.getByRole('button', {name: 'Agregar mediciones'}).click();
  await page.locator('#toast.visible', {hasText: '2 mediciones agregadas'}).waitFor();
  await page.getByRole('button', {name: /Guardar/}).first().click().catch(() => {});
  await eventually(async () => assert.ok(await page.evaluate(async () => (await (await import('/js/store.js')).all('reports')).some(r => r.title === 'Servicio actual' && r.measurements.some(m => m.value === '231.5')))), {timeout: 15000});
  const r = await page.evaluate(async () => { const db = await import('/js/store.js'); const x = (await db.all('reports')).find(r => r.title === 'Servicio actual'); return {inst: x.instruments.map(i => i.name), meas: x.measurements.filter(m => m.value).map(m => [m.label, m.value]), ref: !!x.equipmentRef}; });
  assert.deepEqual(r.inst, ['Multímetro Fluke']); assert.deepEqual(r.meas, [['Tensión L1', '231.5'], ['Presión de aceite', '4.2']]); assert.equal(r.ref, true);
  await page.getByRole('button', {name: 'Comparar con otro informe'}).click();
  const dlg = page.getByRole('dialog', {name: 'Comparar informes'});
  await dlg.getByText('Tensión L1').waitFor();
  assert.match(await dlg.innerText(), /\+11,5/); assert.match(await dlg.innerText(), /Hallazgos cerrados/);
  assert.deepEqual(page.errors, []); await context.close();
});

test('ruta del día, guía de primeros pasos y estado de sincronización', async () => {
  const {context, page} = await newPage();
  await openApp(page); await createCompany(page); await goto(page, 'Vista general');
  await page.getByRole('heading', {name: 'Primeros pasos'}).waitFor();
  await page.getByRole('button', {name: 'Ocultar guía'}).click();
  await page.getByRole('button', {name: /Mostrar la guía de primeros pasos/}).waitFor();
  const ids = await seedBase(page);
  await page.evaluate(async ([ids]) => {
    const db = await import('/js/store.js'), {newCatalog} = await import('/js/catalogs.js');
    const plan = Object.assign(newCatalog('workOrders', ids.companyId), {name: 'Plan ruta', type: 'Plan de mantenimiento', customerId: ids.customerId, siteId: ids.siteId, equipmentId: ids.equipmentId, anchorDate: ids.today, dueDate: ids.today, intervalDays: '30', status: 'Planificada', planState: 'Activo'});
    await db.saveEntity('workOrders', plan);
  }, [ids]);
  await page.reload({waitUntil: 'networkidle'});
  await goto(page, 'Planner');
  await page.locator('[data-planner-visit]').first().waitFor();
  await page.getByRole('button', {name: 'Ruta de hoy'}).click();
  const card = page.locator('.route-card').first(); await card.waitFor();
  assert.match(await card.innerText(), /Calama/); await card.getByRole('link', {name: 'Cómo llegar'}).waitFor(); assert.match(await card.getByRole('link', {name: 'Llamar'}).getAttribute('href'), /^tel:\+56955554444$/);
  await goto(page, 'Sincronización');
  await page.getByRole('heading', {name: 'Estado de tus datos'}).waitFor();
  await page.locator('.sync-block', {hasText: 'Pendientes de enviar'}).waitFor();
  assert.deepEqual(page.errors, []); await context.close();
});

test('«Ya se hizo» deja la hora y la ubicación de llegada cuando se inicia una visita', async () => {
  const {context, page} = await newPage({geolocation: {latitude: -22.9087, longitude: -68.2, accuracy: 15}, permissions: ['geolocation']});
  await openApp(page); await createCompany(page);
  const ids = await seedBase(page);
  await page.evaluate(async ([ids]) => { const db = await import('/js/store.js'), {newCatalog} = await import('/js/catalogs.js'); await db.saveEntity('workOrders', Object.assign(newCatalog('workOrders', ids.companyId), {name: 'Plan geo', type: 'Plan de mantenimiento', customerId: ids.customerId, siteId: ids.siteId, equipmentId: ids.equipmentId, anchorDate: ids.today, dueDate: ids.today, intervalDays: '30', status: 'Planificada', planState: 'Activo'})); }, [ids]);
  await page.reload({waitUntil: 'networkidle'});
  await goto(page, 'Planner');
  const card = page.locator('[data-planner-visit]').first(); await card.waitFor();
  await card.getByRole('button', {name: 'Iniciar visita'}).click();
  await page.locator('.editor-grid').waitFor();
  const v = await page.evaluate(async () => (await (await import('/js/store.js')).all('workOrders')).find(w => w.planId && w.reportId));
  assert.ok(v.arrivalAt); assert.match(v.arrivalGeo, /^-22\.90\d+,-68\.2\d*,\d+$/);
  assert.deepEqual(page.errors, []); await context.close();
});

// ---- 3.24.0–3.25.0 · Visita guiada a terreno ----
test('visita guiada: 8 fotos y 2 marcas sin conexión, cierro la app, sigo, el cliente confirma y sale la propuesta con partidas por cotizar', async () => {
  const {context, page} = await newPage({viewport: {width: 1024, height: 768}});
  await openApp(page); await createCompany(page); await goto(page, 'Vista general');
  await page.evaluate(() => navigator.serviceWorker.ready); await page.reload({waitUntil: 'networkidle'});
  await context.setOffline(true);
  const b64 = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 640; c.height = 480; const g = c.getContext('2d'); g.fillStyle = '#7a8'; g.fillRect(0, 0, 640, 480); return c.toDataURL('image/png').split(',')[1]; });
  const images = Array.from({length: 8}, (_, i) => ({name: `foto${i + 1}.png`, mimeType: 'image/png', buffer: Buffer.from(b64, 'base64')}));
  await page.getByRole('button', {name: 'Nueva visita', exact: true}).click();
  await page.fill('#visit-new-name', 'Cliente Ficticio Ltda.'); await page.fill('#visit-new-phone', '+56 9 1111 2222');
  await page.getByRole('button', {name: 'Empezar visita'}).click();
  await page.locator('.visit-card h3', {hasText: '¿Con quién estás?'}).waitFor();
  await page.getByRole('button', {name: 'Siguiente'}).click();
  await page.getByRole('button', {name: /Circuito de iluminación/}).click();
  await page.getByRole('button', {name: /Tablero nuevo o derivación/}).click();
  await page.getByRole('button', {name: 'Siguiente'}).click();
  await page.locator('input[data-visit-photos][multiple]').setInputFiles(images);
  await eventually(async () => assert.equal(await page.locator('.visit-photo').count(), 8), {timeout: 30000});
  for (let n = 0; n < 2; n++) {
    await page.locator('.visit-photo').nth(0).getByRole('button', {name: 'Marcar'}).click();
    const editor = page.locator('#annotation-editor'); await editor.waitFor();
    const box = await page.locator('#annotation-canvas').boundingBox();
    await editor.getByRole('button', {name: 'Flecha', exact: true}).click();
    await page.mouse.move(box.x + box.width * .1, box.y + box.height * .1); await page.mouse.down(); await page.mouse.move(box.x + box.width * .5, box.y + box.height * .5, {steps: 6}); await page.mouse.up();
    await page.fill('#annotation-caption', 'Punto de conexión ' + (n + 1));
    await page.getByRole('button', {name: 'Guardar copia anotada'}).click();
    await page.locator('#toast.visible', {hasText: 'Copia anotada añadida'}).waitFor();
    await page.waitForTimeout(300);
  }
  await page.getByRole('button', {name: 'Siguiente'}).click();
  await page.fill('textarea[data-visit="needs"]', 'Cotización para circuito de iluminación y derivación a tablero nuevo según RIC.');
  await page.getByRole('button', {name: 'Siguiente'}).click();
  await page.locator('.visit-q', {hasText: 'Ubicación'}).first().getByRole('button', {name: 'Interior'}).click();
  await page.fill('input[data-visit="answer:ilu.cantidad"]', '12');
  await page.locator('.visit-q', {hasText: 'Cantidad de luminarias'}).getByRole('button', {name: 'Estimado'}).click();
  await page.locator('.visit-q', {hasText: 'Altura de montaje'}).getByRole('button', {name: /No lo sé/}).click();
  assert.ok(await page.locator('.visit-ric').count() >= 6);
  await page.waitForTimeout(700);
  // «Cierro la app y la abro»: recarga completa, sigue sin conexión.
  await page.reload();
  await page.getByRole('button', {name: /Cliente Ficticio Ltda\./}).waitFor();
  await page.locator('.visit-open').first().click();
  await page.locator('#visit-root').waitFor();
  await page.getByRole('button', {name: /Datos/}).first().click();
  assert.equal(await page.locator('input[data-visit="answer:ilu.cantidad"]').inputValue(), '12');
  await page.getByRole('button', {name: /Qué necesita/}).click();
  assert.match(await page.locator('textarea[data-visit="needs"]').inputValue(), /derivación a tablero nuevo/);
  const saved = await page.evaluate(async () => { const r = (await (await import('/js/store.js')).all('reports')).find(x => x.fieldVisit); return {photos: r.photos.length, jobs: r.fieldVisit.jobTypes, origin: r.fieldVisit.answers['ilu.cantidad'].origin, unknown: r.fieldVisit.answers['ilu.altura'].origin}; });
  assert.deepEqual(saved, {photos: 10, jobs: ['iluminacion', 'tablero'], origin: 'estimado', unknown: 'verificar'});
  await page.getByRole('button', {name: /Resumen/}).first().click();
  await page.locator('.visit-table tr.unknown', {hasText: 'Altura de montaje'}).waitFor();
  assert.equal(await page.locator('.origin.estimado').count(), 1);
  await page.getByRole('button', {name: 'Confirmar con el cliente'}).click();
  await page.fill('#visit-confirm-name', 'María Prueba');
  const pad = await page.locator('#visit-sign').boundingBox();
  await page.mouse.move(pad.x + 40, pad.y + 40); await page.mouse.down(); await page.mouse.move(pad.x + 200, pad.y + 100, {steps: 8}); await page.mouse.up();
  await page.getByRole('button', {name: 'Confirmar', exact: true}).click();
  await page.locator('.visit-ok', {hasText: 'Confirmado por María Prueba'}).waitFor();
  await page.fill('textarea[data-visit="needs"]', 'x').catch(() => {});
  await page.getByRole('button', {name: /Propuesta/}).first().click();
  await page.getByRole('button', {name: 'Crear propuesta'}).click();
  await page.locator('.proposal-total').waitFor();
  assert.equal(await page.locator('.repeat-card', {hasText: 'Por cotizar'}).count(), 2);
  await page.getByText(/partidas están por cotizar/).waitFor();
  const proposal = await page.evaluate(async () => { const r = (await (await import('/js/store.js')).all('reports')).find(x => x.template === 'proposal'); return {status: r.status, via: r.derivedFrom.via, from: r.derivedFrom.status, photos: r.photos.length, pending: r.proposalItems.map(i => i.pending + '|' + i.price), customer: r.customerCompany, scope: r.scope}; });
  assert.deepEqual(proposal.pending, ['1|', '1|']); assert.equal(proposal.status, 'Borrador'); assert.equal(proposal.via, 'visita'); assert.equal(proposal.from, 'Borrador'); assert.equal(proposal.photos, 10);
  assert.equal(proposal.customer, 'Cliente Ficticio Ltda.'); assert.match(proposal.scope, /Cantidad de luminarias: 12 un \(estimado\)/);
  assert.doesNotMatch(proposal.scope, /Altura de montaje/);
  await page.locator('button', {hasText: 'Vista previa'}).first().click();
  const frame = page.frameLocator('#report-preview'); await frame.locator('.doc-totals').waitFor();
  const doc = await frame.locator('body').innerText();
  assert.match(doc, /Por cotizar/); assert.doesNotMatch(doc, /\$\s?0\b/); assert.match(doc, /no incluye 2 partidas por cotizar/);
  assert.deepEqual(page.errors, []); await context.close();
});

test('lista de precios + borrador con IA + audio: importo precios, la IA propone sin precios, acepto y la propuesta toma el precio de la lista', async () => {
  const {context, page} = await newPage({viewport: {width: 1100, height: 800}});
  await mockServer(page); await openApp(page); await createCompany(page);
  await asUser(page, {id: 'u-adm', role: 'admin', email: 'adm@e.test', companyIds: ['*']});
  await goto(page, 'Lista de precios');
  const today = new Date().toISOString().slice(0, 10), old = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
  const csv = `Código;Descripción;Unidad;Categoría;Costo;Precio de venta;Proveedor;Fecha del precio\nLUM-10;Luminaria LED panel 40 W ficticia;un;Material;12.000;24.990;Proveedor Ficticio;${today}\nCAB-01;Cable ficticio por metro;m;Material;300;890;Proveedor Ficticio;${old}\nHH-01;Hora de electricista ficticia;hh;Mano de obra;8.000;18.000;;${today}\n;Sin código;un;Material;1;2;;\n`;
  await page.locator('#price-file').setInputFiles({name: 'precios.csv', mimeType: 'text/csv', buffer: Buffer.from(csv)});
  await page.locator('.modal, dialog, #modal-root').getByText(/3<\/b> nuevos|3 nuevos/).first().waitFor().catch(() => {});
  await page.getByRole('button', {name: /Guardar 3 precios/}).click();
  await page.locator('#toast.visible', {hasText: '3 precios guardados'}).waitFor();
  await page.getByText('Precio de hace 90 días').waitFor();
  // Visita
  await goto(page, 'Vista general');
  await page.getByRole('button', {name: 'Nueva visita', exact: true}).click();
  await page.fill('#visit-new-name', 'Cliente Ficticio Ltda.'); await page.fill('#visit-new-phone', '+56 9 1111 2222');
  await page.getByRole('button', {name: 'Empezar visita'}).click();
  await page.locator('.visit-card h3', {hasText: '¿Con quién estás?'}).waitFor();
  await page.getByRole('button', {name: 'Siguiente'}).click();
  await page.getByRole('button', {name: /Circuito de iluminación/}).click();
  await page.getByRole('button', {name: 'Siguiente'}).click();
  await page.getByRole('button', {name: 'Siguiente'}).click(); // fotos
  // Audio: se carga un archivo, se transcribe cuando el usuario lo pide y se decide conservar o borrar
  await page.route('**/api/transcribe', route => route.fulfill({contentType: 'application/json', body: JSON.stringify({text: 'Quieren doce luminarias en la bodega.'})}));
  await page.locator('input[data-visit-audio]').setInputFiles({name: 'nota.webm', mimeType: 'audio/webm', buffer: Buffer.from('audio-ficticio')});
  await page.getByRole('button', {name: 'Transcribir', exact: true}).click();
  await page.locator('textarea[data-visit^="atext:"]').waitFor();
  assert.match(await page.locator('textarea[data-visit^="atext:"]').inputValue(), /doce luminarias/);
  assert.equal(await page.locator('textarea[data-visit="needs"]').inputValue(), '', 'el texto no pasa solo: el usuario lo revisa antes');
  await page.getByRole('button', {name: 'Agregar al texto de la necesidad'}).click();
  await eventually(async () => assert.match(await page.locator('textarea[data-visit="needs"]').inputValue(), /doce luminarias/));
  await page.getByText('¿Qué hago con el audio?').waitFor();
  await page.getByRole('button', {name: 'Borrarlo'}).click();
  await page.getByText('Audio borrado; queda el texto.').waitFor();
  assert.equal(await page.locator('audio').count(), 0);
  // Borrador con IA (sin conexión se pide y queda anotado)
  await page.getByRole('button', {name: 'Siguiente'}).click(); await page.getByRole('button', {name: /Borrador/}).first().click();
  let sent = null;
  await page.route('**/api/ai/quote', route => { sent = route.request().postDataJSON(); route.fulfill({contentType: 'application/json', body: JSON.stringify({engine: 'cloudflare', requiresReview: true, warnings: [], photoNotes: {}, draft: {scope: 'Instalar luminarias nuevas en la bodega.', exclusions: 'No incluye obras civiles.', items: [{description: 'Luminaria LED panel', quantity: '12', unit: 'un', code: 'LUM-10', price: 1}, {description: 'Canalización a definir', quantity: '', unit: 'm', code: 'NO-EXISTE'}, {description: 'Cable de 2.5 mm2', quantity: '30', unit: 'm', code: 'CAB-01'}], questions: ['¿Cuál es la altura de montaje?']}})}); });
  await context.setOffline(true);
  await page.getByRole('button', {name: 'Se generará cuando haya conexión'}).click();
  await page.getByRole('button', {name: /Pedido: se generará cuando haya conexión/}).waitFor();
  assert.equal(sent, null, 'sin conexión no se gasta IA');
  await context.setOffline(false);
  await page.getByText('Volvió la conexión.').waitFor();
  assert.equal(sent, null, 'al volver la conexión no se gasta IA sin confirmar');
  await page.getByRole('button', {name: 'Generar ahora'}).click();
  await page.locator('.visit-draft-block').first().waitFor();
  await page.getByRole('button', {name: /Armar con Claude/}).click();
  assert.match(await page.locator('#claude-brief').inputValue(), /no confiable[\s\S]*LUM-10/);
  assert.doesNotMatch(await page.locator('#claude-brief').inputValue(), /24990|12000|Proveedor Ficticio/);
  await page.fill('#claude-reply', 'Listo:\n```json\n{"scope":"Alcance de Claude.","items":[{"description":"Hora de trabajo","quantity":"8","unit":"hh","code":"HH-01"}],"questions":[]}\n```');
  await page.getByRole('button', {name: 'Usar la respuesta'}).click();
  await page.getByText('Origen: Claude').waitFor();
  assert.equal(await page.locator('.visit-draft-block').count(), 2);
  await page.getByRole('button', {name: 'Generar de nuevo con IA'}).count();
  await page.getByRole('button', {name: /Generar borrador con IA|Generar de nuevo/}).click();
  await page.getByText('Origen: IA de Cloudflare').waitFor();
  assert.ok(sent.input.codes.length === 3 && !JSON.stringify(sent).match(/24990|24\.990|12000|Proveedor Ficticio/), 'la IA solo recibe códigos y descripciones');
  assert.equal(await page.locator('.visit-draft-block').count(), 2 + 3 + 1);
  assert.match(await page.locator('.visit-draft-block').nth(3).innerText(), /Por cotizar/);
  assert.match(await page.locator('.visit-draft-block').nth(2).innerText(), /24\.990/);
  assert.match(await page.locator('.visit-draft-block').nth(4).locator('input').first().inputValue(), /proyectista/);
  for (const block of await page.locator('.visit-draft-block').all()) await block.getByRole('button', {name: 'Aceptar'}).click();
  await page.getByRole('button', {name: /Resumen/}).first().click(); await page.getByRole('button', {name: /Propuesta/}).first().click();
  await page.getByRole('button', {name: 'Crear propuesta'}).click();
  await page.locator('.proposal-total').waitFor();
  const items = await page.evaluate(async () => (await (await import('/js/store.js')).all('reports')).find(r => r.template === 'proposal').proposalItems.map(i => [i.description, i.code, i.price, i.pending]));
  assert.deepEqual(items.map(i => i[3]), ['', '1', '']); assert.equal(items[0][2], '24990'); assert.equal(items[2][2], '890'); assert.match(items[2][0], /proyectista/);
  await page.getByText(/más de 60 días/).first().waitFor();
  // Agregar desde la lista a mano
  await page.getByRole('button', {name: 'Agregar desde mi lista de precios'}).click();
  await page.fill('#price-q', 'hora'); await page.locator('.price-hit', {hasText: 'Hora de electricista'}).click();
  await page.locator('#toast.visible', {hasText: 'Partida agregada'}).waitFor();
  assert.equal(await page.locator('.repeat-card').count(), 4);
  assert.deepEqual(page.errors, []); await context.close();
});

test('agenda: agendo por teléfono, me avisa si se cruza, pregunto por mis días ocupados y la visita se inicia desde ahí', async () => {
  const {context, page} = await newPage({viewport: {width: 1100, height: 800}});
  await mockServer(page, [{id: 'u-ana', email: 'ana@e.test', role: 'technician'}, {id: 'u-adm', email: 'adm@e.test', role: 'admin'}]);
  await openApp(page); await createCompany(page);
  await asUser(page, {id: 'u-adm', role: 'admin', email: 'adm@e.test', companyIds: ['*']});
  await page.route('**/api/push/status', route => route.fulfill({contentType: 'application/json', body: JSON.stringify({enabled: false, publicKey: '', devices: 0, leadMinutes: 60})}));
  await goto(page, 'Agenda');
  await page.locator('.agenda-push', {hasText: 'todavía no están activados'}).waitFor();
  const iso = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const day = iso(3), day2 = iso(4);
  const book = async (date, time, mins, who, job) => {
    await page.getByRole('button', {name: 'Agendar', exact: true}).first().click();
    await page.locator('#agenda-form').waitFor();
    await page.fill('#agenda-form [name=dueDate]', date); if (time) await page.fill('#agenda-form [name=startTime]', time);
    await page.selectOption('#agenda-form [name=durationMinutes]', String(mins));
    await page.fill('#agenda-form [name=jobType]', job); await page.fill('#agenda-form [name=contactName]', who); await page.fill('#agenda-form [name=contactPhone]', '+56 9 5555 0000');
    await page.fill('#agenda-form [name=scope]', 'Trabajo ficticio: revisar tablero y luminarias.');
  };
  await book(day, '09:00', 120, 'Cliente Ficticio Uno', 'Tablero nuevo o derivación');
  await page.fill('#agenda-form [name=place]', 'Av. Ficticia 123, Santiago');
  await page.getByRole('button', {name: 'Guardar cita'}).click();
  await page.locator('#toast.visible', {hasText: 'Cita agendada'}).waitFor();
  await page.locator('.agenda-day', {hasText: 'Cliente Ficticio Uno'}).waitFor();
  const card = page.locator('[data-planner-visit]', {hasText: 'Cliente Ficticio Uno'});
  assert.equal(await card.locator('a[href="tel:+56955550000"]').count(), 1);
  assert.match(await card.locator('a', {hasText: 'WhatsApp'}).getAttribute('href'), /^https:\/\/wa\.me\/56955550000$/);
  assert.match(await card.locator('a', {hasText: 'Cómo llegar'}).getAttribute('href'), /google\.com\/maps\/search\/\?api=1&query=Av\.%20Ficticia%20123%2C%20Santiago/);
  // segunda cita que se cruza con la primera: la app avisa
  await book(day, '10:00', 60, 'Cliente Ficticio Dos', 'Visita técnica');
  await page.locator('#agenda-hint.warn', {hasText: 'Se cruza con'}).waitFor();
  await page.getByRole('button', {name: 'Guardar cita'}).click();
  await page.locator('.agenda-day', {hasText: 'Cliente Ficticio Dos'}).waitFor();
  // día completo ocupado
  await book(day2, '', 480, 'Cliente Ficticio Tres', 'Instalación');
  await page.getByRole('button', {name: 'Guardar cita'}).click();
  await page.locator('.agenda-day', {hasText: 'Cliente Ficticio Tres'}).waitFor();
  // pregunta de disponibilidad
  const d1 = +day.slice(8), d2 = +day2.slice(8);
  await page.fill('#agenda-ask', `¿tengo ocupado el ${d1} y el ${d2}?`);
  await page.getByRole('button', {name: 'Consultar'}).click();
  const answer = page.locator('.agenda-answer'); await answer.waitFor();
  const text = await answer.innerText();
  assert.match(text, /ocupado en parte/); assert.match(text, /ocupado todo el día/); assert.match(text, /Próximos días libres/);
  assert.match(text, /Libres: ana@e\.test/, 'dice quién está libre ese día');
  // la cita persiste con sus datos y se ve en el Planner
  const saved = await page.evaluate(async () => (await (await import('/js/store.js')).all('workOrders')).filter(w => w.agenda === '1').map(w => [w.name, w.startTime, w.durationMinutes, w.contactPhone, w.type, w.status]));
  assert.equal(saved.length, 3); assert.deepEqual(saved.find(s => /Uno/.test(s[0])).slice(1), ['09:00', '120', '+56 9 5555 0000', 'Orden de trabajo', 'Planificada']);
  // iniciar la visita desde la agenda crea el informe
  await page.locator('[data-planner-visit]', {hasText: 'Cliente Ficticio Uno'}).getByRole('button', {name: 'Iniciar visita'}).click();
  await page.locator('.editor-grid').waitFor({timeout: 20000});
  assert.deepEqual(page.errors, []); await context.close();
});

test('avisos de agenda: activo, mando un aviso de prueba y desactivo en este dispositivo', async () => {
  const {context, page} = await newPage({viewport: {width: 1100, height: 800}});
  await page.addInitScript(() => {
    let perm = 'default', current = null;
    Object.defineProperty(Notification, 'permission', {get: () => perm}); Notification.requestPermission = async () => (perm = 'granted');
    const fake = {getSubscription: async () => current, subscribe: async opts => { window.__subscribeKey = opts.applicationServerKey.length; current = {endpoint: 'https://fcm.googleapis.com/fcm/send/ficticio', toJSON: () => ({endpoint: 'https://fcm.googleapis.com/fcm/send/ficticio', keys: {p256dh: 'p'.repeat(87), auth: 'a'.repeat(22)}}), unsubscribe: async () => { current = null; return true; }}; return current; }};
    Object.defineProperty(ServiceWorkerRegistration.prototype, 'pushManager', {get: () => fake});
  });
  await mockServer(page); await openApp(page); await createCompany(page);
  await asUser(page, {id: 'u-adm', role: 'admin', email: 'adm@e.test', companyIds: ['*']});
  const calls = [];
  await page.route('**/api/push/**', route => { const u = new URL(route.request().url()).pathname; calls.push(u); route.fulfill({contentType: 'application/json', body: JSON.stringify(u.endsWith('status') ? {enabled: true, publicKey: 'B' + 'A'.repeat(86), devices: 0, leadMinutes: 60} : {ok: true, sent: 1})}); });
  await goto(page, 'Agenda');
  await page.getByRole('button', {name: 'Activar avisos'}).click();
  await page.locator('#toast.visible', {hasText: 'Avisos activados'}).waitFor();
  assert.equal(await page.evaluate(() => window.__subscribeKey), 65, 'la llave pública del servidor se entrega al navegador');
  await page.getByText(/resumen de tus citas cada mañana y un recordatorio 60 min antes/).waitFor();
  await page.getByRole('button', {name: 'Enviar aviso de prueba'}).click();
  await page.locator('#toast.visible', {hasText: 'Aviso enviado'}).waitFor();
  await page.getByRole('button', {name: 'Desactivar'}).click();
  await page.getByRole('button', {name: 'Activar avisos'}).waitFor();
  assert.deepEqual(calls.filter(c => !c.endsWith('status')), ['/api/push/subscribe', '/api/push/test', '/api/push/unsubscribe']);
  assert.deepEqual(page.errors, []); await context.close();
});
