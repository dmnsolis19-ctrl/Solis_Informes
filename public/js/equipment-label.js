// Etiqueta QR de equipo (90 × 55 mm): QR con logo al centro, TAG, nombre y empresa. Funciones puras (sin DOM) para poder probarlas.
import {qrcodegen} from './vendor/qrcodegen.js';
import {escapeHtml as e} from './domain.js';

export const LABEL_MM = {width: 90, height: 55};
const clip = (value, max) => { const t = String(value || '').replace(/\s+/g, ' ').trim(); return t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t; };
const hex = (value, fallback) => /^#[0-9a-fA-F]{6}$/.test(String(value || '')) ? value : fallback;
const dataImage = value => /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(String(value || '')) ? value : '';

/** Módulos del QR con corrección de errores alta (tolera tapar el centro con el logo). */
export function labelQr(url) {
  const qr = qrcodegen.QrCode.encodeText(url, qrcodegen.QrCode.Ecc.HIGH);
  let path = '';
  for (let y = 0; y < qr.size; y++) for (let x = 0; x < qr.size; x++) if (qr.getModule(x, y)) path += `M${x},${y}h1v1h-1z`;
  return {size: qr.size, path};
}

/**
 * SVG autocontenido de la etiqueta. `logo` debe ser una imagen en data URL (el llamador convierte las de /api/assets);
 * cualquier otro valor se ignora y el QR queda sin logo. Todo texto se escapa.
 */
export function labelSvg({tag = '', name = '', brand = '', model = '', company = '', logo = '', url = '', color = '#123f54', accent = '#129e85'}) {
  const qr = labelQr(url), quiet = 4, modules = qr.size + quiet * 2, box = 380, unit = box / modules, qx = 28, qy = 85;
  const image = dataImage(logo), holeSide = image ? Math.floor(qr.size * 0.2) | 1 : 0, hole = holeSide * unit, hx = qx + (box - hole) / 2, hy = qy + (box - hole) / 2;
  const primary = hex(color, '#123f54'), accentColor = hex(accent, '#129e85'), title = e(clip(tag, 14)), detail = e(clip([brand, model].filter(Boolean).join(' · '), 28));
  const aria = e(`Etiqueta QR del equipo ${clip(tag, 40)}`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${LABEL_MM.width}mm" height="${LABEL_MM.height}mm" viewBox="0 0 900 550" role="img" aria-label="${aria}">`
    + `<rect x="6" y="6" width="888" height="538" rx="36" fill="#fff" stroke="${primary}" stroke-width="12"/>`
    + `<rect x="6" y="6" width="888" height="62" rx="36" fill="${primary}"/><rect x="6" y="36" width="888" height="32" fill="${primary}"/>`
    + `<text x="450" y="50" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="32" font-weight="700" fill="#fff" letter-spacing="3">${e(clip(company, 32).toUpperCase())}</text>`
    + `<rect x="${qx}" y="${qy}" width="${box}" height="${box}" fill="#fff"/>`
    + `<g transform="translate(${qx + quiet * unit},${qy + quiet * unit}) scale(${unit})"><path d="${qr.path}" fill="#000" shape-rendering="crispEdges"/></g>`
    + (image ? `<rect x="${hx - 8}" y="${hy - 8}" width="${hole + 16}" height="${hole + 16}" rx="14" fill="#fff"/><image href="${image}" x="${hx}" y="${hy}" width="${hole}" height="${hole}" preserveAspectRatio="xMidYMid meet"/>` : '')
    + `<text x="440" y="190" font-family="Arial,Helvetica,sans-serif" font-size="${String(tag).length > 9 ? 62 : 82}" font-weight="700" fill="${primary}">${title}</text>`
    + `<text x="440" y="250" font-family="Arial,Helvetica,sans-serif" font-size="38" fill="#243844">${e(clip(name, 24))}</text>`
    + (detail ? `<text x="440" y="298" font-family="Arial,Helvetica,sans-serif" font-size="30" fill="#5b707c">${detail}</text>` : '')
    + `<rect x="440" y="340" width="420" height="5" rx="2" fill="${accentColor}"/>`
    + `<text x="440" y="400" font-family="Arial,Helvetica,sans-serif" font-size="34" font-weight="700" fill="${accentColor}">Escanea para ver</text>`
    + `<text x="440" y="444" font-family="Arial,Helvetica,sans-serif" font-size="34" font-weight="700" fill="${accentColor}">el historial del equipo</text>`
    + `</svg>`;
}

/** Nombre de archivo seguro para la etiqueta. */
export const labelFileName = (tag, ext) => `Etiqueta_${String(tag || 'equipo').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'equipo'}.${ext}`;

/** Datos de la etiqueta a partir del equipo y la empresa (la dirección del QR la fija el llamador). */
export function labelData(item, company, url, logoDataUrl = '') {
  return {tag: item.tag || item.name || 'EQUIPO', name: item.name || '', brand: item.brand || '', model: item.model || '', company: company?.tradeName || company?.name || '', logo: logoDataUrl, url, color: company?.color, accent: company?.accent};
}

