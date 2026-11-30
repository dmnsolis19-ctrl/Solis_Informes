// Uso: node render.js entrada.svg salida.png ancho_px [fondo]
// PNG con fondo transparente (DTF) salvo que se indique un color de fondo.
const { chromium } = require('/opt/node-tools/node_modules/playwright');
const fs = require('fs');
(async () => {
  const [, , entrada, salida, anchoPx, fondo] = process.argv;
  let svg = fs.readFileSync(entrada, 'utf8');
  const m = svg.match(/viewBox="0 0 (\d+) (\d+)"/);
  const w = +m[1], h = +m[2];
  const ancho = +anchoPx, alto = Math.round(ancho * h / w);
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: ancho, height: alto } });
  svg = svg.replace(/width="\d+" height="\d+"/, `width="${ancho}" height="${alto}"`);
  await p.setContent(`<html><body style="margin:0;background:${fondo || 'transparent'}">${svg}</body></html>`);
  await p.screenshot({ path: salida, omitBackground: !fondo, clip: { x: 0, y: 0, width: ancho, height: alto } });
  await b.close();
})();
