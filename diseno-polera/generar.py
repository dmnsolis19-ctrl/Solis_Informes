#!/usr/bin/env python3
"""Genera los vectores (SVG) de la polera Lickan Antay para DTF textil.
Texto convertido a curvas (no necesita fuentes instaladas)."""
import math, os
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

AQUI = os.path.dirname(os.path.abspath(__file__))
FUENTES = os.path.join(AQUI, "fuentes")
SALIDA = os.path.join(AQUI, "svg")
os.makedirs(SALIDA, exist_ok=True)

VIBES = TTFont(os.path.join(FUENTES, "GreatVibes-Regular.ttf"))
CINZEL = TTFont(os.path.join(FUENTES, "Cinzel[wght].ttf"))


# ---------------------------------------------------------------- texto
def ancho(font, texto, size, tracking=0):
    upem = font["head"].unitsPerEm
    cmap = font.getBestCmap()
    s = size / upem
    return sum(font["hmtx"][cmap[ord(c)]][0] * s + tracking for c in texto) - tracking


def texto_path(font, texto, size, cx, y, tracking=0):
    """Devuelve el path 'd' del texto centrado en cx con la línea base en y."""
    upem = font["head"].unitsPerEm
    cmap = font.getBestCmap()
    gs = font.getGlyphSet()
    s = size / upem
    x = cx - ancho(font, texto, size, tracking) / 2
    partes = []
    for c in texto:
        g = cmap[ord(c)]
        pen = SVGPathPen(gs)
        gs[g].draw(TransformPen(pen, (s, 0, 0, -s, x, y)))
        partes.append(pen.getCommands())
        x += font["hmtx"][g][0] * s + tracking
    return " ".join(partes)


def size_para_ancho(font, texto, ancho_max, size_max, tracking=0):
    w = ancho(font, texto, 100, tracking * 100 / size_max)
    return min(size_max, ancho_max / w * 100)


# ---------------------------------------------------------------- degradados
def defs():
    return """
  <linearGradient id="oro" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="1300">
    <stop offset="0" stop-color="#8a5a10"/><stop offset=".2" stop-color="#d9a734"/>
    <stop offset=".36" stop-color="#f6d977"/><stop offset=".52" stop-color="#c8922a"/>
    <stop offset=".74" stop-color="#e6bd55"/><stop offset="1" stop-color="#855510"/>
  </linearGradient>
  <linearGradient id="oroH" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#a9741a"/><stop offset=".45" stop-color="#f7dd85"/>
    <stop offset="1" stop-color="#b57d1c"/>
  </linearGradient>
  <linearGradient id="oreja" gradientUnits="userSpaceOnUse" x1="300" y1="70" x2="470" y2="440">
    <stop offset="0" stop-color="#ffe27a"/><stop offset=".35" stop-color="#ff9a26"/>
    <stop offset=".72" stop-color="#ea4020"/><stop offset="1" stop-color="#a3150f"/>
  </linearGradient>
  <linearGradient id="orejaIn" gradientUnits="userSpaceOnUse" x1="300" y1="90" x2="440" y2="420">
    <stop offset="0" stop-color="#fff2a8"/><stop offset=".5" stop-color="#ffc247"/>
    <stop offset="1" stop-color="#ff7a24"/>
  </linearGradient>
  <radialGradient id="pelo" cx=".5" cy=".45" r=".6">
    <stop offset="0" stop-color="#ffffff"/><stop offset=".7" stop-color="#fbf4e6"/>
    <stop offset="1" stop-color="#e8d8bb"/>
  </radialGradient>
  <radialGradient id="esclera" cx=".5" cy=".5" r=".5">
    <stop offset=".6" stop-color="#ffffff"/><stop offset="1" stop-color="#f6dcc0"/>
  </radialGradient>
  <radialGradient id="iris" cx=".45" cy=".4" r=".6">
    <stop offset="0" stop-color="#ffe08a"/><stop offset=".55" stop-color="#f5921d"/>
    <stop offset="1" stop-color="#b3470a"/>
  </radialGradient>
  <radialGradient id="nariz" cx=".4" cy=".3" r=".8">
    <stop offset="0" stop-color="#5b5b66"/><stop offset=".35" stop-color="#1c1c22"/>
    <stop offset="1" stop-color="#050507"/>
  </radialGradient>
  <linearGradient id="marfil" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#e9d6b4"/><stop offset=".5" stop-color="#fffaf0"/>
    <stop offset="1" stop-color="#dcc59c"/>
  </linearGradient>
  <linearGradient id="lengua" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#ff6a45"/><stop offset=".6" stop-color="#e02a1c"/>
    <stop offset="1" stop-color="#b5130e"/>
  </linearGradient>
  <linearGradient id="boca" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#5a0a10"/><stop offset="1" stop-color="#9c1317"/>
  </linearGradient>
"""


def svg(vb_w, vb_h, cuerpo, extra_defs=""):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" '
            f'viewBox="0 0 {vb_w} {vb_h}" width="{vb_w}" height="{vb_h}">\n<defs>{defs()}{extra_defs}</defs>\n'
            f'{cuerpo}\n</svg>\n')


def guardar(nombre, contenido):
    with open(os.path.join(SALIDA, nombre), "w") as f:
        f.write(contenido)


# ---------------------------------------------------------------- piezas decorativas
def flor(cx, cy, r, petalos=8, fill="url(#oroH)", trazo="#7a4d0c"):
    out = []
    for k in range(petalos):
        a = k * 360 / petalos
        out.append(f'<ellipse cx="{cx}" cy="{cy - r * .52:.1f}" rx="{r * .27:.1f}" ry="{r * .5:.1f}" '
                   f'transform="rotate({a:.1f} {cx} {cy})" fill="{fill}" stroke="{trazo}" stroke-width="{max(1, r * .05):.1f}"/>')
    out.append(f'<circle cx="{cx}" cy="{cy}" r="{r * .26:.1f}" fill="#fff0b0" stroke="{trazo}" stroke-width="{max(1, r * .05):.1f}"/>')
    out.append(f'<circle cx="{cx}" cy="{cy}" r="{r * .1:.1f}" fill="#b57d1c"/>')
    return "\n".join(out)


def hoja(x, y, largo, ang, fill="url(#oroH)", trazo="#7a4d0c"):
    w = largo * .32
    return (f'<path d="M0 0 C {w:.1f} {-largo * .3:.1f}, {w:.1f} {-largo * .75:.1f}, 0 {-largo:.1f} '
            f'C {-w:.1f} {-largo * .75:.1f}, {-w:.1f} {-largo * .3:.1f}, 0 0 Z" '
            f'transform="translate({x:.1f} {y:.1f}) rotate({ang:.1f})" fill="{fill}" stroke="{trazo}" stroke-width="1.6"/>')


def espiral(cx, cy, r0, vueltas, lado, giro=0):
    pts = []
    n = 60
    for i in range(n + 1):
        t = i / n
        a = giro + lado * t * vueltas * 2 * math.pi
        r = r0 * (1 - .85 * t)
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return "M" + " L".join(f"{x:.1f} {y:.1f}" for x, y in pts)


# ---------------------------------------------------------------- FRENTE
def pelaje():
    cx, cy, rx, ry, n = 500, 655, 300, 300, 46
    d = []
    for i in range(n):
        a0 = 2 * math.pi * i / n
        a1 = 2 * math.pi * (i + 1) / n
        am = (a0 + a1) / 2
        f = 1 + .05 * math.sin(i * 1.7)
        p0 = (cx + rx * f * math.cos(a0), cy + ry * f * math.sin(a0))
        pm = (cx + rx * 1.2 * f * math.cos(am), cy + ry * 1.2 * f * math.sin(am))
        p1 = (cx + rx * f * math.cos(a1), cy + ry * f * math.sin(a1))
        if i == 0:
            d.append(f"M{p0[0]:.1f} {p0[1]:.1f}")
        d.append(f"Q{pm[0]:.1f} {pm[1]:.1f} {p1[0]:.1f} {p1[1]:.1f}")
    return " ".join(d) + " Z"


def hebras():
    out = []
    cx, cy = 500, 655
    for i in range(60):
        a = 2 * math.pi * i / 60 + .05
        r1, r2 = 245 + 20 * math.sin(i * 2.3), 285 + 12 * math.cos(i * 1.3)
        out.append(f"M{cx + r1 * math.cos(a):.1f} {cy + r1 * math.sin(a):.1f} "
                   f"L{cx + r2 * math.cos(a + .03):.1f} {cy + r2 * math.sin(a + .03):.1f}")
    return " ".join(out)


def ojo_izq():
    cx, cy = 330, 635
    o = []
    o.append(f'<circle cx="{cx}" cy="{cy}" r="100" fill="url(#oroH)" stroke="#6b430a" stroke-width="3"/>')
    for k in range(26):
        a = k * 2 * math.pi / 26
        col = "#1f4fd8" if k % 2 == 0 else "#e8b93e"
        o.append(f'<circle cx="{cx + 90 * math.cos(a):.1f}" cy="{cy + 90 * math.sin(a):.1f}" r="5.2" fill="{col}" stroke="#1a2a66" stroke-width=".8"/>')
    o.append(f'<circle cx="{cx}" cy="{cy}" r="82" fill="url(#esclera)" stroke="#5a1414" stroke-width="4"/>')
    for k in range(40):
        a = k * 2 * math.pi / 40
        col = ["#c5281c", "#1d3f9e", "#2a0f0f"][k % 3]
        o.append(f'<line x1="{cx + 52 * math.cos(a):.1f}" y1="{cy + 52 * math.sin(a):.1f}" '
                 f'x2="{cx + 76 * math.cos(a):.1f}" y2="{cy + 76 * math.sin(a):.1f}" stroke="{col}" stroke-width="3" stroke-linecap="round"/>')
    o.append(f'<circle cx="{cx}" cy="{cy}" r="52" fill="url(#iris)" stroke="#5a1a05" stroke-width="3.5"/>')
    o.append(f'<circle cx="{cx}" cy="{cy}" r="44" fill="none" stroke="#fff1bf" stroke-width="1.5" stroke-dasharray="2 5" stroke-linecap="round"/>')
    o.append(f'<circle cx="{cx}" cy="{cy}" r="21" fill="#120707"/>')
    o.append(f'<circle cx="{cx - 14}" cy="{cy - 15}" r="8" fill="#fff"/>')
    o.append(f'<circle cx="{cx + 10}" cy="{cy + 12}" r="3.5" fill="#fff" opacity=".8"/>')
    return "\n".join(o)


def oreja_izq():
    d = ("M486 445 C390 450 275 395 236 300 C204 220 236 138 308 66 "
         "C296 118 322 152 366 150 C390 118 432 128 450 190 C474 262 490 346 486 445 Z")
    inner = ("M470 420 C395 424 305 380 272 305 C248 245 268 180 312 126 "
             "C312 160 332 182 364 184 C388 162 420 176 432 222 C452 285 466 350 470 420 Z")
    o = [f'<path d="{d}" fill="url(#oreja)" stroke="#3a0c0c" stroke-width="8" stroke-linejoin="round"/>',
         f'<path d="{inner}" fill="url(#orejaIn)" opacity=".55"/>']
    # lenguas de fuego
    for p in ["M470 400 C430 360 420 300 438 250", "M440 420 C390 380 372 320 392 262",
              "M400 400 C350 360 328 310 340 255", "M350 370 C310 340 292 300 296 252"]:
        o.append(f'<path d="{p}" fill="none" stroke="#8a1a12" stroke-width="5" stroke-linecap="round"/>')
    o.append(f'<path d="{inner}" fill="none" stroke="#ffe9a0" stroke-width="4" stroke-dasharray="1 9" stroke-linecap="round"/>')
    # remolino oscuro en la punta
    o.append('<path d="M308 66 C268 96 262 150 300 168 C282 140 292 108 330 92" fill="#2a0a0a"/>')
    # joyas
    for (x, y, r, c) in [(262, 300, 16, "#1f4fd8"), (300, 214, 14, "#1f4fd8"), (352, 150, 13, "#d4202a"),
                         (398, 205, 15, "#1f4fd8"), (332, 338, 15, "#1f4fd8"), (420, 290, 13, "#d4202a")]:
        o.append(f'<circle cx="{x}" cy="{y}" r="{r + 4}" fill="#f6d46c" stroke="#7a4d0c" stroke-width="2"/>')
        o.append(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{c}" stroke="#101640" stroke-width="2"/>')
        o.append(f'<circle cx="{x - r * .32:.1f}" cy="{y - r * .34:.1f}" r="{r * .3:.1f}" fill="#fff" opacity=".85"/>')
    return "\n".join(o)


def colmillo():
    return ('<path d="M412 770 C372 815 366 885 402 936 C424 902 438 850 446 800 Z" '
            'fill="url(#marfil)" stroke="#6b4f2a" stroke-width="3.5" stroke-linejoin="round"/>'
            '<path d="M420 790 C396 830 394 872 408 905" fill="none" stroke="#fff" stroke-width="3" opacity=".7" stroke-linecap="round"/>')


def mascara():
    espejo = 'transform="translate(1000 0) scale(-1 1)"'
    # orejas por detrás del pelaje, bajadas para que nazcan de la cabeza
    orejas = (f'<g id="orejaGrp" transform="translate(6 34)">{oreja_izq()}</g>\n'
              f'<use xlink:href="#orejaGrp" href="#orejaGrp" {espejo}/>')
    pelo = [f'<path d="{pelaje()}" fill="url(#pelo)" stroke="#cdb48a" stroke-width="3" stroke-linejoin="round"/>',
            f'<path d="{hebras()}" stroke="#d9c4a0" stroke-width="2.2" stroke-linecap="round" fill="none"/>']
    for dx, h in [(-34, 52), (0, 70), (34, 52)]:
        pelo.append(f'<path d="M{500 + dx} 668 L{500 + dx * 1.3:.0f} {668 - h}" stroke="#b8862a" stroke-width="3" fill="none" stroke-linecap="round"/>')
        pelo.append(f'<circle cx="{500 + dx * 1.3:.0f}" cy="{668 - h}" r="6" fill="url(#oroH)" stroke="#7a4d0c" stroke-width="1.5"/>')
    ojos = f'<g id="ojo">{ojo_izq()}</g>\n<use xlink:href="#ojo" href="#ojo" {espejo}/>'

    nariz = ('<path d="M424 715 C420 660 478 650 500 678 C522 650 580 660 576 715 '
             'C582 762 542 788 500 782 C458 788 418 762 424 715 Z" fill="url(#nariz)" stroke="#000" stroke-width="4" stroke-linejoin="round"/>'
             '<ellipse cx="462" cy="692" rx="26" ry="11" fill="#fff" opacity=".38" transform="rotate(-18 462 692)"/>'
             '<ellipse cx="538" cy="692" rx="14" ry="6" fill="#fff" opacity=".2" transform="rotate(18 538 692)"/>')
    contorno = "M388 810 C430 786 474 808 500 804 C526 808 570 786 612 810 C630 900 566 962 500 966 C434 962 370 900 388 810 Z"
    boca = (f'<path d="{contorno}" fill="url(#boca)" stroke="#e53a22" stroke-width="14" stroke-linejoin="round"/>'
            f'<path d="{contorno}" fill="none" stroke="#3d0707" stroke-width="3"/>')
    dientes = []
    for i in range(8):
        x = 424 + i * 20.5
        dientes.append(f'<path d="M{x:.1f} 818 L{x + 19:.1f} 818 L{x + 9.5:.1f} {848 + (4 if i % 2 else 0)} Z" fill="#fffaf0" stroke="#6b4f2a" stroke-width="2.2" stroke-linejoin="round"/>')
    lengua = ('<path d="M446 898 C428 984 462 1050 500 1062 C538 1050 572 984 554 898 C534 914 466 914 446 898 Z" '
              'fill="url(#lengua)" stroke="#5a0a0c" stroke-width="5" stroke-linejoin="round"/>'
              '<path d="M500 920 L500 1020" stroke="#7d0e10" stroke-width="3.5" stroke-linecap="round" fill="none"/>'
              '<path d="M460 914 C448 982 476 1032 500 1042 C524 1032 552 982 540 914" fill="none" stroke="#ffd98a" stroke-width="3.5" stroke-dasharray="1 8" stroke-linecap="round"/>'
              '<ellipse cx="476" cy="950" rx="9" ry="22" fill="#fff" opacity=".28" transform="rotate(8 476 950)"/>')
    # colmillos curvos a los lados de la boca, por delante
    tus = ('<path d="M404 790 C356 840 350 920 392 976 C418 940 436 880 446 820 Z" '
           'fill="url(#marfil)" stroke="#6b4f2a" stroke-width="3.5" stroke-linejoin="round"/>'
           '<path d="M414 812 C386 856 384 904 400 940" fill="none" stroke="#fff" stroke-width="3.5" opacity=".75" stroke-linecap="round"/>')
    colmillos = f'<g id="tus" transform="translate(-24 0)">{tus}</g>\n<use xlink:href="#tus" href="#tus" transform="translate(1000 0) scale(-1 1) translate(0 0)"/>'
    return "\n".join([orejas, *pelo, ojos, nariz, boca, "".join(dientes), lengua, colmillos])


def texto_frente():
    o = []
    s1 = 50
    o.append(f'<path d="{texto_path(CINZEL, "BAILE", s1, 500, 1112, tracking=22)}" fill="url(#oro)" stroke="#7a4d0c" stroke-width="1.2"/>')
    s2 = size_para_ancho(VIBES, "Lickan Antay", 880, 190)
    o.append(f'<path d="{texto_path(VIBES, "Lickan Antay", s2, 500, 1180 + s2 * .62, tracking=0)}" fill="url(#oro)" stroke="#7a4d0c" stroke-width="1.4"/>')
    # filetes a los lados de "BAILE"
    for x0, x1 in [(150, 330), (670, 850)]:
        o.append(f'<path d="M{x0} 1094 L{x1} 1094" stroke="#d4a73a" stroke-width="2.5" stroke-linecap="round"/>')
    o.append('<path d="M328 1094 l8 -6 l8 6 l-8 6 Z M656 1094 l8 -6 l8 6 l-8 6 Z" fill="#d9a734"/>')
    return "\n".join(o)


def frente():
    cuerpo = mascara() + "\n" + texto_frente()
    return svg(1000, 1380, cuerpo)


# ---------------------------------------------------------------- ESPALDA
def espalda():
    o = []
    # EN HONOR A
    t = "EN HONOR A"
    w = ancho(CINZEL, t, 56, 16)
    o.append(f'<path d="{texto_path(CINZEL, t, 56, 500, 170, tracking=16)}" fill="url(#oro)" stroke="#7a4d0c" stroke-width="1.2"/>')
    o.append(f'<path d="M{500 - w / 2 - 190} 150 L{500 - w / 2 - 30} 150 M{500 + w / 2 + 30} 150 L{500 + w / 2 + 190} 150" stroke="#d4a73a" stroke-width="2.5" stroke-linecap="round"/>')
    # Esteban
    s = size_para_ancho(VIBES, "Esteban", 880, 300)
    o.append(f'<path d="{texto_path(VIBES, "Esteban", s, 500, 430, tracking=0)}" fill="url(#oro)" stroke="#7a4d0c" stroke-width="1.8"/>')
    # y
    o.append(f'<path d="{texto_path(VIBES, "y", 140, 500, 560)}" fill="url(#oro)" stroke="#7a4d0c" stroke-width="1.4"/>')
    o.append('<path d="M180 520 L440 520 M560 520 L820 520" stroke="#d4a73a" stroke-width="2.5" stroke-linecap="round"/>')
    o.append('<path d="M436 520 l8 -6 l8 6 l-8 6 Z M548 520 l8 -6 l8 6 l-8 6 Z" fill="#d9a734"/>')
    # Elvira
    s = size_para_ancho(VIBES, "Elvira", 880, 300)
    o.append(f'<path d="{texto_path(VIBES, "Elvira", s, 500, 800, tracking=0)}" fill="url(#oro)" stroke="#7a4d0c" stroke-width="1.8"/>')
    # ornamento floral
    o.append(ornamento(950))
    # 2026
    o.append(f'<path d="{texto_path(CINZEL, "2026", 170, 500, 1190, tracking=26)}" fill="url(#oro)" stroke="#7a4d0c" stroke-width="1.6"/>')
    o.append('<path d="M300 1240 L700 1240" stroke="#d4a73a" stroke-width="3" stroke-linecap="round"/>')
    o.append('<path d="M492 1240 l8 -7 l8 7 l-8 7 Z" fill="#d9a734" stroke="#7a4d0c" stroke-width="1"/>')
    return svg(1000, 1320, "\n".join(o))


def ornamento(y):
    o = []
    mitad = []
    mitad.append(f'<path d="M455 {y} C410 {y - 4} 385 {y - 34} 340 {y - 28} C300 {y - 22} 290 {y + 12} 255 {y + 8} C225 {y + 5} 215 {y - 22} 232 {y - 36}" '
                 'fill="none" stroke="url(#oroH)" stroke-width="6" stroke-linecap="round"/>')
    mitad.append(f'<path d="{espiral(246, y - 22, 20, 1.4, 1, 3.2)}" fill="none" stroke="url(#oroH)" stroke-width="4.5" stroke-linecap="round"/>')
    mitad.append(f'<path d="M420 {y + 2} C390 {y + 30} 350 {y + 34} 322 {y + 14}" fill="none" stroke="url(#oroH)" stroke-width="4.5" stroke-linecap="round"/>')
    mitad.append(hoja(372, y - 26, 52, -62))
    mitad.append(hoja(318, y + 12, 44, 70))
    mitad.append(hoja(430, y - 4, 40, -30))
    o.append(f'<g id="orn">{"".join(mitad)}</g>')
    o.append(f'<use xlink:href="#orn" href="#orn" transform="translate(1000 0) scale(-1 1)"/>')
    o.append(flor(500, y, 46, 10))
    return "\n".join(o)


# ---------------------------------------------------------------- MANGAS
def manga(lado="izq"):
    W, H = 220, 1300
    o = []
    pts = []
    for y in range(0, H + 1, 5):
        x = 110 + 34 * math.sin(y / H * 2 * math.pi * 3.5 + .6)
        pts.append((x, y))
    o.append("M" + " L".join(f"{x:.1f} {y:.1f}" for x, y in pts))
    tallo = (f'<path d="{o[0]}" fill="none" stroke="url(#oro)" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>')
    deco = [tallo]
    # volutas y hojas
    for k, y in enumerate(range(90, H - 60, 125)):
        x = 110 + 34 * math.sin(y / H * 2 * math.pi * 3.5 + .6)
        s = 1 if k % 2 == 0 else -1
        deco.append(f'<path d="M{x:.1f} {y} C{x + s * 20:.1f} {y - 4} {x + s * 38:.1f} {y - 4} {x + s * 52:.1f} {y + 14}" fill="none" stroke="url(#oro)" stroke-width="6" stroke-linecap="round"/>')
        deco.append(f'<path d="{espiral(x + s * 52 + s * 0, y + 14 - 26, 26, 1.5, -s, math.pi / 2)}" fill="none" stroke="url(#oro)" stroke-width="5" stroke-linecap="round"/>')
        deco.append(hoja(x, y + 6, 46, 58 * s))
        deco.append(hoja(x, y - 6, 40, -64 * s + 180))
        deco.append(f'<circle cx="{x - s * 6:.1f}" cy="{y + 56:.1f}" r="4.5" fill="url(#oroH)"/>')
    # flores grandes
    for y in (210, 580, 950):
        x = 110 + 34 * math.sin(y / H * 2 * math.pi * 3.5 + .6)
        deco.append(flor(round(x, 1), y, 40, 8))
    # remates
    deco.append(flor(110 + round(34 * math.sin(.6), 1), 22, 22, 6))
    xf = 110 + 34 * math.sin(2 * math.pi * 3.5 + .6)
    deco.append(flor(round(xf, 1), H - 22, 22, 6))
    cuerpo = "\n".join(deco)
    if lado == "der":
        cuerpo = f'<g transform="translate({W} 0) scale(-1 1)">{cuerpo}</g>'
    return svg(W, H, cuerpo)


if __name__ == "__main__":
    guardar("frente.svg", frente())
    guardar("espalda.svg", espalda())
    guardar("manga_izquierda.svg", manga("izq"))
    guardar("manga_derecha.svg", manga("der"))
    print("SVG listos en", SALIDA)
