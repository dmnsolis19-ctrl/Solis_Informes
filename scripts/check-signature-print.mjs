// Comprueba en Chrome (sin cabeza) que el bloque de firmas del informe híbrido no se parte entre páginas A4.
// Uso: node scripts/check-signature-print.mjs [carpeta-de-salida]
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {newCompany} from '../public/js/domain.js';
import {renderDocument} from '../public/js/render.js';
import {makeHybridFixture} from '../tests/helpers/hybrid-fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=join(dirname(fileURLToPath(import.meta.url)),'..'),out=process.argv[2]||join(root,'tmp-print');mkdirSync(out,{recursive:true});
const css=readFileSync(join(root,'public/print.css'),'utf8');
const browser=await chromium.launch();const page=await browser.newPage();
// Firmas manuscritas sintéticas dibujadas en un canvas.
const scribble=await page.evaluate(()=>{const mk=(pts)=>{const c=document.createElement('canvas');c.width=760;c.height=220;const x=c.getContext('2d');x.lineWidth=4;x.lineCap='round';x.lineJoin='round';x.strokeStyle='#173b50';x.beginPath();pts.forEach(([a,b],i)=>i?x.lineTo(a,b):x.moveTo(a,b));x.stroke();return c.toDataURL('image/png');};return [mk([[40,150],[90,60],[130,170],[180,70],[240,160],[300,90],[360,150],[430,80],[520,120],[640,70]]),mk([[60,120],[120,50],[160,150],[230,40],[280,170],[350,80],[420,140],[500,60],[580,150],[690,90]])];});
let failures=0;
for(const filler of [0,2,4,6,8,10,12,14,16,18,20]){
 const r=makeHybridFixture({...newCompany(),id:'c1',name:'SOLIS Ingeniería'});
 r.status='Aprobado';r.technicianSignature=scribble[0];r.clientSignature=scribble[1];r.technicianSignedAt='2026-05-01T12:00:00.000Z';r.clientSignedAt='2026-05-01T13:05:00.000Z';
 r.workPerformed=Array.from({length:filler},(_,i)=>`Actividad ${i+1}: verificación de parámetros, registro de lecturas y comprobación del comportamiento del sistema frente a las condiciones de carga indicadas por el cliente.`).join('\n\n');
 const html=renderDocument(r,css);await page.setContent(html,{waitUntil:'load'});await page.emulateMedia({media:'print'});
 const pdf=join(out,`firmas-${filler}.pdf`);await page.pdf({path:pdf,format:'A4',printBackground:true,margin:{top:'14mm',bottom:'14mm',left:'12mm',right:'12mm'}});
 const pages=Number(/Pages:\s+(\d+)/.exec(execFileSync('pdfinfo',[pdf]).toString())[1]);
 const where=l=>{for(let p=1;p<=pages;p++)if(execFileSync('pdftotext',['-f',String(p),'-l',String(p),pdf,'-']).toString().includes(l))return p;return 0;};
 const a=where('TÉCNICO RESPONSABLE'),b=where('CLIENTE / REPRESENTANTE'),c=where('Firmado el'),d=where('Administradora');
 const ok=a&&a===b&&a===d;if(!ok)failures++;console.log(`relleno ${String(filler).padStart(2)} · ${pages} pág. · técnico p.${a} · cliente p.${b} · ${ok?'bloque íntegro':'BLOQUE PARTIDO'}`);
 if(filler===0||filler===10){const base=join(out,`captura-firmas-${filler}`);execFileSync('pdftoppm',['-png','-r','80','-f',String(a),'-l',String(a),pdf,base]);}
}
await browser.close();if(failures){console.error(failures+' casos con el bloque partido');process.exit(1);}
