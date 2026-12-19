import test from 'node:test';
import assert from 'node:assert/strict';
import {writeXlsx,readXlsx,parseCsv,measurementsFromRows,columnName,columnIndex,unzip} from '../public/js/xlsx.js';
test('un libro escrito se vuelve a leer con acentos, símbolos y números', async () => {
  const bytes = writeXlsx([{name: 'Equipos', rows: [['TAG', 'Descripción', 'Horas'], ['GE-01', 'Grupo <A&B> "x"', 1674.93], ['', 'ñandú', '']]}, {name: 'Equipos', rows: [['A'], ['b']]}]);
  assert.equal(String.fromCharCode(...bytes.slice(0, 2)), 'PK');
  const sheets = await readXlsx(bytes);
  assert.deepEqual(sheets.map(s => s.name), ['Equipos', 'Equipos 2']);
  assert.deepEqual(sheets[0].rows[0], ['TAG', 'Descripción', 'Horas']);
  assert.deepEqual(sheets[0].rows[1], ['GE-01', 'Grupo <A&B> "x"', '1674.93']);
  assert.deepEqual(sheets[0].rows[2], ['', 'ñandú']);
  const files = await unzip(bytes); assert.ok(files.has('xl/workbook.xml') && files.has('xl/styles.xml'));
});
test('lee un .xlsx comprimido con cadenas compartidas (formato de Excel)', async () => {
  const {zipStore} = await import('../public/js/xlsx.js');
  // libro mínimo con sharedStrings y celdas saltadas, guardado sin compresión como lo permite el formato
  const e = s => new TextEncoder().encode(s);
  const zip = zipStore([
    {name: 'xl/workbook.xml', data: e('<workbook xmlns:r="x"><sheets><sheet name="Datos" sheetId="1" r:id="rId9"/></sheets></workbook>')},
    {name: 'xl/_rels/workbook.xml.rels', data: e('<Relationships><Relationship Id="rId9" Type="t" Target="worksheets/sheet1.xml"/></Relationships>')},
    {name: 'xl/sharedStrings.xml', data: e('<sst><si><t>Parámetro</t></si><si><r><t>Tensión </t></r><r><t>L1</t></r></si></sst>')},
    {name: 'xl/worksheets/sheet1.xml', data: e('<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>Valor</t></is></c></row><row r="2"><c r="A2" t="s"><v>1</v></c><c r="C2"><v>230.5</v></c></row></sheetData></worksheet>')}]);
  const [s] = await readXlsx(zip);
  assert.deepEqual(s.rows, [['Parámetro', '', 'Valor'], ['Tensión L1', '', '230.5']]);
  await assert.rejects(() => readXlsx(new Uint8Array(40)), /válido/);
});
test('parseCsv detecta separador, comillas y saltos de línea', () => {
  assert.deepEqual(parseCsv('a;b;c\r\n1;"x;y";3\n'), [['a', 'b', 'c'], ['1', 'x;y', '3']]);
  assert.deepEqual(parseCsv('\uFEFFa,b\n"hola ""mundo""","l1\nl2"'), [['a', 'b'], ['hola "mundo"', 'l1\nl2']]);
  assert.deepEqual(parseCsv('a\tb\n1\t2'), [['a', 'b'], ['1', '2']]);
  assert.deepEqual(parseCsv(''), []);
});
test('measurementsFromRows ubica columnas por nombre y normaliza la coma decimal', () => {
  const r = measurementsFromRows(parseCsv('Parámetro;Valor;Unidad;Referencia\nTensión L1;230,5;V;220-240\n;;;\nPresión aceite;4,1;bar;'));
  assert.deepEqual(r.measurements, [{label: 'Tensión L1', value: '230.5', unit: 'V', reference: '220-240'}, {label: 'Presión aceite', value: '4.1', unit: 'bar', reference: ''}]);
  assert.match(measurementsFromRows([['x', 'y'], ['1', '2']]).warnings[0], /Parámetro/);
  assert.equal(columnName(0), 'A'); assert.equal(columnName(27), 'AB'); assert.equal(columnIndex('AB12'), 27);
});
