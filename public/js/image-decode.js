// Lectura robusta de fotografías: varios intentos de decodificación y mensajes claros en español cuando el formato no se puede leer.

/** Tipo real del archivo según sus primeros bytes (el tipo que informa el teléfono no siempre es fiable). */
export function sniffImage(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  const text = (from, to) => String.fromCharCode(...b.slice(from, to));
  if (b.length >= 12 && text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return 'webp';
  if (b.length >= 12 && text(4, 8) === 'ftyp') { const brand = text(8, 12); if (/^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(brand)) return 'heic'; if (/^avi[fs]$/.test(brand)) return 'avif'; }
  if (b.length >= 4 && text(0, 4) === 'GIF8') return 'gif';
  return 'unknown';
}

/** Mensaje para quien está en terreno: qué pasó y qué hacer, sin culparlo. */
export function decodeFailureMessage(kind, name = 'la fotografía', empty = false) {
  const label = `«${String(name).slice(0, 60)}»`;
  if (empty) return `${label} está vacía: puede que aún no se haya descargado en el teléfono. Ábrela en la galería, espera a que cargue e inténtalo de nuevo.`;
  if (kind === 'heic') return `${label} está en formato HEIC/HEIF, que el navegador no puede leer. En la cámara del teléfono elige el formato más compatible (JPG) o toma la foto desde «Cámara / galería».`;
  if (kind === 'avif' || kind === 'gif') return `${label} está en un formato que no se puede usar aquí. Usa una foto JPG, PNG o WebP.`;
  return `No se pudo leer ${label}. Si viene de la nube, descárgala primero; si es muy grande, tómala de nuevo con la cámara o reduce su tamaño.`;
}

/**
 * Decodifica una imagen. Orden: bitmap directo → bitmap reducido al decodificar (menos memoria con fotos enormes) → etiqueta <img>.
 * `env` permite probarlo sin navegador.
 */
export async function decodeImage(file, {max = 1400, env = globalThis} = {}) {
  if (!file || file.size === 0) throw new Error(decodeFailureMessage('unknown', file?.name, true));
  const attempts = [];
  if (typeof env.createImageBitmap === 'function') {
    attempts.push(() => env.createImageBitmap(file));
    attempts.push(() => env.createImageBitmap(file, {resizeWidth: max, resizeQuality: 'medium'}));
  }
  attempts.push(() => new Promise((resolve, reject) => {
    const url = env.URL.createObjectURL(file), img = new env.Image();
    img.onload = () => { env.URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { env.URL.revokeObjectURL(url); reject(new Error('img')); };
    img.src = url;
  }));
  for (const attempt of attempts) {
    try { const image = await attempt(); if (image && image.width > 0 && image.height > 0) return image; } catch { /* siguiente intento */ }
  }
  let kind = 'unknown';
  try { kind = sniffImage(new Uint8Array(await file.slice(0, 32).arrayBuffer())); } catch { /* sin acceso a los bytes */ }
  throw new Error(decodeFailureMessage(kind, file.name));
}
