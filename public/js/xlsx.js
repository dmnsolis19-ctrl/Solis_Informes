// Lectura y escritura mínima de libros .xlsx y lectura de CSV, sin dependencias ni servicios externos.
// El .xlsx es un ZIP: al escribir se guardan los archivos sin comprimir; al leer se inflan con DecompressionStream.
const enc=new TextEncoder(),dec=new TextDecoder();
let table=null;
const crc32=bytes=>{if(!table){table=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;table[n]=c>>>0;}}let c=0xFFFFFFFF;for(const b of bytes)c=table[(c^b)&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0;};
const xmlEscape=v=>String(v??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'');
export const columnName=i=>{let n=i+1,s='';while(n>0){const m=(n-1)%26;s=String.fromCharCode(65+m)+s;n=Math.floor((n-1)/26);}return s;};
export const columnIndex=ref=>{let n=0;for(const ch of /^[A-Z]+/.exec(ref.toUpperCase())?.[0]||'A')n=n*26+ch.charCodeAt(0)-64;return n-1;};
/** ZIP sin compresión: files = [{name, data: Uint8Array}] */
export function zipStore(files){
 const parts=[],central=[];let offset=0;const dosTime=0,dosDate=(46<<9)|(1<<5)|1;
 for(const f of files){const name=enc.encode(f.name),crc=crc32(f.data),head=new DataView(new ArrayBuffer(30));
  head.setUint32(0,0x04034b50,true);head.setUint16(4,20,true);head.setUint16(6,0x0800,true);head.setUint16(8,0,true);head.setUint16(10,dosTime,true);head.setUint16(12,dosDate,true);head.setUint32(14,crc,true);head.setUint32(18,f.data.length,true);head.setUint32(22,f.data.length,true);head.setUint16(26,name.length,true);head.setUint16(28,0,true);
  parts.push(new Uint8Array(head.buffer),name,f.data);
  const c=new DataView(new ArrayBuffer(46));c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x0800,true);c.setUint16(10,0,true);c.setUint16(12,dosTime,true);c.setUint16(14,dosDate,true);c.setUint32(16,crc,true);c.setUint32(20,f.data.length,true);c.setUint32(24,f.data.length,true);c.setUint16(28,name.length,true);c.setUint32(42,offset,true);
  central.push(new Uint8Array(c.buffer),name);offset+=30+name.length+f.data.length;}
 const size=central.reduce((n,p)=>n+p.length,0),end=new DataView(new ArrayBuffer(22));end.setUint32(0,0x06054b50,true);end.setUint16(8,files.length,true);end.setUint16(10,files.length,true);end.setUint32(12,size,true);end.setUint32(16,offset,true);
 const out=new Uint8Array(offset+size+22);let p=0;for(const part of [...parts,...central,new Uint8Array(end.buffer)]){out.set(part,p);p+=part.length;}return out;
}
async function inflate(bytes){const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));return new Uint8Array(await new Response(stream).arrayBuffer());}
/** Lee los archivos de un ZIP: devuelve Map nombre → Uint8Array. */
export async function unzip(buffer){
 const bytes=buffer instanceof Uint8Array?buffer:new Uint8Array(buffer),view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let end=-1;
 for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65600);i--)if(view.getUint32(i,true)===0x06054b50){end=i;break;}
 if(end<0)throw new Error('El archivo no es un libro de Excel válido.');
 const count=view.getUint16(end+10,true);let p=view.getUint32(end+16,true);const out=new Map();
 for(let n=0;n<count;n++){if(view.getUint32(p,true)!==0x02014b50)throw new Error('El libro de Excel está dañado.');
  const method=view.getUint16(p+10,true),csize=view.getUint32(p+20,true),usize=view.getUint32(p+24,true),nlen=view.getUint16(p+28,true),elen=view.getUint16(p+30,true),clen=view.getUint16(p+32,true),local=view.getUint32(p+42,true),name=dec.decode(bytes.subarray(p+46,p+46+nlen));
  p+=46+nlen+elen+clen;
  if(usize>30000000)throw new Error('El libro de Excel es demasiado grande.');
  const lh=local+30+view.getUint16(local+26,true)+view.getUint16(local+28,true),raw=bytes.subarray(lh,lh+csize);
  if(method===0)out.set(name,raw.slice());else if(method===8)out.set(name,await inflate(raw));else throw new Error('El libro de Excel usa una compresión no admitida.');}
 return out;
}
const attr=(tag,name)=>new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1];
const unxml=s=>s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi,(_,n)=>String.fromCodePoint(parseInt(n,16))).replace(/&amp;/g,'&');
const textOf=xml=>[...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m=>unxml(m[1])).join('');
/** Lee un .xlsx: devuelve [{name, rows:[[celdas]]}] con texto y números (como texto). */
export async function readXlsx(buffer){
 const files=await unzip(buffer),get=n=>files.has(n)?dec.decode(files.get(n)):'';
 const shared=[...get('xl/sharedStrings.xml').matchAll(/<si[\s>][\s\S]*?<\/si>|<si\/>/g)].map(m=>textOf(m[0]));
 const wb=get('xl/workbook.xml'),rels=get('xl/_rels/workbook.xml.rels'),sheets=[];
 for(const m of wb.matchAll(/<sheet\b[^>]*>/g)){const name=unxml(attr(m[0],'name')||'Hoja'),rid=attr(m[0],'r:id'),rel=[...rels.matchAll(/<Relationship\b[^>]*>/g)].map(x=>x[0]).find(x=>attr(x,'Id')===rid),target=attr(rel||'','Target')||'';
  const path=target.startsWith('/')?target.slice(1):'xl/'+target,xml=get(path),rows=[];
  for(const row of xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)){const cells=[];
   for(const c of (row[1]||'').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){const ref=attr(c[1],'r'),type=attr(c[1],'t'),body=c[2]||'',i=ref?columnIndex(ref):cells.length;let value='';
    if(type==='s')value=shared[+(/<v>([^<]*)<\/v>/.exec(body)?.[1]??-1)]??'';else if(type==='inlineStr')value=textOf(body);else value=unxml(/<v>([\s\S]*?)<\/v>/.exec(body)?.[1]??'');
    while(cells.length<i)cells.push('');cells[i]=value;}
   rows.push(cells);}
  sheets.push({name,rows});}
 return sheets;
}
const sheetXml=rows=>`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="${Math.max(1,rows[0]?.length||1)}" width="22" customWidth="1"/></cols><sheetData>${rows.map((row,r)=>`<row r="${r+1}">${row.map((v,c)=>{const ref=columnName(c)+(r+1);if(typeof v==='number'&&Number.isFinite(v))return `<c r="${ref}"><v>${v}</v></c>`;const s=String(v??'');return s===''?'':`<c r="${ref}"${r===0?' s="1"':''} t="inlineStr"><is><t xml:space="preserve">${xmlEscape(s)}</t></is></c>`;}).join('')}</row>`).join('')}</sheetData></worksheet>`;
const safeSheetName=(n,used)=>{let s=String(n||'Hoja').replace(/[\\/?*[\]:]/g,' ').trim().slice(0,31)||'Hoja',k=2;while(used.has(s.toLowerCase())){const suffix=' '+k++;s=s.slice(0,31-suffix.length)+suffix;}used.add(s.toLowerCase());return s;};
/** Crea un libro .xlsx. sheets = [{name, rows:[[...]]}], la primera fila son los encabezados. Devuelve Uint8Array. */
export function writeXlsx(sheets){
 const used=new Set(),list=(sheets.length?sheets:[{name:'Hoja',rows:[[]]}]).map(s=>({name:safeSheetName(s.name,used),rows:s.rows.length?s.rows:[[]]}));
 const files=[
  {name:'[Content_Types].xml',xml:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${list.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`},
  {name:'_rels/.rels',xml:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`},
  {name:'xl/workbook.xml',xml:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${list.map((s,i)=>`<sheet name="${xmlEscape(s.name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`},
  {name:'xl/_rels/workbook.xml.rels',xml:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map((_,i)=>`<Relationship Id="rId${i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}<Relationship Id="rId${list.length+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`},
  {name:'xl/styles.xml',xml:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`},
  ...list.map((s,i)=>({name:`xl/worksheets/sheet${i+1}.xml`,xml:sheetXml(s.rows)}))];
 return zipStore(files.map(f=>({name:f.name,data:enc.encode(f.xml)})));
}
/** Interpreta CSV con separador «;», «,» o tabulación (detectado) y comillas. */
export function parseCsv(text){
 let src=String(text??'').replace(/^\uFEFF/,'');const first=src.split(/\r?\n/,1)[0]||'',counts={';':0,',':0,'\t':0};let q=false;for(const ch of first){if(ch==='"')q=!q;else if(!q&&ch in counts)counts[ch]++;}
 const sep=Object.entries(counts).sort((a,b)=>b[1]-a[1])[0][1]?Object.entries(counts).sort((a,b)=>b[1]-a[1])[0][0]:',',rows=[];let row=[],cell='',quoted=false;
 for(let i=0;i<src.length;i++){const ch=src[i];
  if(quoted){if(ch==='"'){if(src[i+1]==='"'){cell+='"';i++;}else quoted=false;}else cell+=ch;}
  else if(ch==='"'&&cell==='')quoted=true;else if(ch===sep){row.push(cell);cell='';}
  else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&src[i+1]==='\n')i++;row.push(cell);cell='';if(row.some(x=>x!==''))rows.push(row);row=[];}
  else cell+=ch;}
 row.push(cell);if(row.some(x=>x!==''))rows.push(row);return rows;
}
/** Convierte filas de CSV/Excel en mediciones: ubica las columnas por su nombre (parámetro, valor, unidad, referencia). */
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export function measurementsFromRows(rows,map=null){
 if(!rows.length)return {measurements:[],columns:{},warnings:['El archivo no tiene filas.']};
 const head=rows[0].map(norm),find=(...names)=>head.findIndex(h=>names.some(n=>h===n||h.startsWith(n)));
 const columns=map||{label:find('parametro','medicion','variable','nombre','label'),value:find('valor','lectura','medida','value'),unit:find('unidad','unit','und'),reference:find('referencia','rango','limite','reference','nominal')};
 const warnings=[];if(columns.label<0||columns.value<0)return {measurements:[],columns,warnings:['No encontré las columnas «Parámetro» y «Valor» en la primera fila.']};
 const measurements=[];for(const row of rows.slice(1)){const label=String(row[columns.label]??'').trim(),value=String(row[columns.value]??'').trim().replace(/^(-?\d+),(\d+)$/,'$1.$2');if(!label&&!value)continue;if(!label){warnings.push('Una fila sin parámetro se omitió.');continue;}
  measurements.push({label:label.slice(0,300),value:value.slice(0,300),unit:columns.unit>=0?String(row[columns.unit]??'').trim().slice(0,100):'',reference:columns.reference>=0?String(row[columns.reference]??'').trim().slice(0,300):''});}
 return {measurements:measurements.slice(0,200),columns,warnings:[...warnings,...(measurements.length>200?['Solo se importan las primeras 200 mediciones.']:[])]};
}
/** Lee un archivo (.xlsx, .csv o texto) y devuelve filas de la primera hoja. */
export async function rowsFromFile(file){
 const name=String(file.name||'').toLowerCase(),buf=await file.arrayBuffer();
 if(name.endsWith('.xlsx')||new Uint8Array(buf.slice(0,2)).join()==='80,75'){const sheets=await readXlsx(buf);return sheets[0]?.rows||[];}
 return parseCsv(dec.decode(buf));
}
