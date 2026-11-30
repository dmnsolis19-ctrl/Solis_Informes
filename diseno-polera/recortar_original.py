"""Recorta el arte de la imagen original (fondo transparente, ampliado x4).
- dorado (espalda, mangas): transparencia suave a partir de la saturación.
- máscara frontal: silueta = zonas con color, cerrando huecos para conservar el pelaje blanco."""
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as ndi

SRC = "/root/.claude/uploads/058136d3-7d36-52e8-b51a-882dea54ddfc/f9605564-image.jpg"
im = Image.open(SRC).convert("RGB")
ESC = 4


def saturacion(a):
    mx, mn = a.max(axis=2), a.min(axis=2)
    return (mx - mn) / np.maximum(mx, 1)


def decontaminar(a, alfa, blanco=250.0):
    # quita el "blanco de la polera" mezclado en los bordes: C = (P - (1-a)W) / a
    al = np.clip(alfa, .05, 1)[..., None]
    c = (a - (1 - al) * blanco) / al
    return np.clip(c, 0, 255)


def guardar(nombre, rgb, alfa):
    h, w = alfa.shape
    out = np.dstack([rgb, alfa * 255]).astype(np.uint8)
    img = Image.fromarray(out, "RGBA").resize((w * ESC, h * ESC), Image.LANCZOS)
    img = img.filter(ImageFilter.UnsharpMask(radius=2, percent=60, threshold=2))
    img.save(f"original_recortado/{nombre}.png")
    print(nombre, img.size)


def dorado(nombre, box):
    a = np.asarray(im.crop(box)).astype(float)
    s = saturacion(a)
    alfa = np.clip((s - .10) / .30, 0, 1)
    alfa = ndi.gaussian_filter(alfa, .5)
    guardar(nombre, decontaminar(a, alfa), alfa)


def mascara(nombre, box, borrar=(), corte_texto=930, x_cara=(400, 640), y_cara_max=1005):
    a = np.asarray(im.crop(box)).astype(float)
    s = saturacion(a)
    color = s > .13
    for (x0, y0, x1, y1) in borrar:
        color[y0 - box[1]:y1 - box[1], x0 - box[0]:x1 - box[0]] = False
    color = ndi.binary_opening(color, iterations=1)
    cerrado = ndi.binary_closing(color, structure=np.ones((3, 3)), iterations=14, border_value=0)
    cerrado = ndi.binary_fill_holes(cerrado)
    lab, n = ndi.label(cerrado)
    if n > 1:
        tam = ndi.sum(cerrado, lab, range(1, n + 1))
        cerrado = lab == (1 + int(np.argmax(tam)))
    h, w = cerrado.shape
    yy, xx = np.mgrid[0:h, 0:w]
    yabs, xabs = yy + box[1], xx + box[0]
    # abajo (zona del texto) la silueta solo vale en la franja central del pelaje
    zona_texto = yabs >= corte_texto
    permitido = (~zona_texto) | ((xabs >= x_cara[0]) & (xabs <= x_cara[1]) & (yabs <= y_cara_max))
    sil = cerrado & permitido
    alfa_txt = np.clip((s - .10) / .30, 0, 1) * zona_texto
    alfa = np.maximum(ndi.gaussian_filter(sil.astype(float), 1.2), ndi.gaussian_filter(alfa_txt, .5))
    rgb = a.copy()
    solo_txt = (alfa_txt > 0) & (~sil)
    rgb[solo_txt] = decontaminar(a, alfa)[solo_txt]
    guardar(nombre, rgb, alfa)


dorado("espalda", (1010, 280, 1510, 990))
dorado("manga_izq", (15, 380, 120, 1160))
dorado("manga_der", (775, 330, 890, 1160))
mascara("frente", (180, 205, 750, 1125), borrar=[(330, 205, 560, 238)])
