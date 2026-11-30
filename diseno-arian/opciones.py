import random, math
from PIL import Image, ImageDraw, ImageFont, ImageFilter
ping=Image.open("pinguino_recortado.png").convert("RGBA")
F=lambda s:ImageFont.truetype("Chewy-Regular.ttf",s)
def texto(W,H,txt,size,cx,cy,fill,trazo,grosor,sombra=(20,60,120,110),rot=0,dx=14,dy=18):
    f=F(size); capa=Image.new("RGBA",(W,H),(0,0,0,0)); dc=ImageDraw.Draw(capa)
    bb=dc.textbbox((0,0),txt,font=f,stroke_width=grosor); tw,th=bb[2]-bb[0],bb[3]-bb[1]
    pos=(cx-tw/2-bb[0],cy-th/2-bb[1])
    if sombra: dc.text((pos[0]+dx,pos[1]+dy),txt,font=f,fill=sombra,stroke_width=grosor,stroke_fill=sombra)
    dc.text(pos,txt,font=f,fill=fill,stroke_width=grosor,stroke_fill=trazo)
    if rot: capa=capa.rotate(rot,center=(cx,cy),resample=Image.BICUBIC)
    return capa
def pegar_ping(L,pw,x,y):
    ph=round(ping.height*pw/ping.width); P=ping.resize((pw,ph),Image.LANCZOS)
    W,H=L.size; sh=Image.new("RGBA",(W,H),(0,0,0,0)); d=ImageDraw.Draw(sh)
    d.ellipse([x+pw*.1,y+ph-pw*.06,x+pw*.9,y+ph+pw*.04],fill=(15,40,90,90)); sh=sh.filter(ImageFilter.GaussianBlur(24))
    L.alpha_composite(sh); L.alpha_composite(P,(x,y)); return ph
def confeti(L,n,seed,cols,zona=None):
    d=ImageDraw.Draw(L); random.seed(seed); W,H=L.size
    for _ in range(n):
        x,y=random.randint(40,W-40),random.randint(40,H-40); rr=random.randint(10,24); c=random.choice(cols)
        if random.random()<.5: d.ellipse([x-rr,y-rr,x+rr,y+rr],fill=c)
        else:
            a=random.random()*math.pi; dx,dy=math.cos(a)*rr*1.6,math.sin(a)*rr*1.6
            d.line([x-dx,y-dy,x+dx,y+dy],fill=c,width=rr//2+6)
def degradado(W,H,top,bot):
    import numpy as np
    a=np.zeros((H,W,3),np.uint8)
    for y in range(H): a[y,:]=(np.array(top)+(np.array(bot)-np.array(top))*y/H)
    return Image.fromarray(a,"RGB").convert("RGBA")
COL=[(255,210,63),(255,255,255),(255,120,140),(120,230,170),(255,160,60)]

# ---------- Opción 1: cartel de cumpleaños
W,H=1600,2400; L=degradado(W,H,(120,190,245),(70,150,225)); confeti(L,46,4,COL)
L.alpha_composite(texto(W,H,"4",1080,1215,1500,(255,210,63,255),(224,120,20,255),26,rot=-8))
pegar_ping(L,1000,60,2400-1712-210)
L.alpha_composite(texto(W,H,"Arian",470,W/2,330,(255,255,255,255),(20,40,90,255),22,rot=-3))
d=ImageDraw.Draw(L); d.rounded_rectangle([140,2220,1460,2370],radius=75,fill=(255,120,140),outline=(255,255,255),width=12)
L.alpha_composite(texto(W,H,"¡Feliz cumpleaños!",118,W/2,2295,(255,255,255,255),(150,40,70,255),8,sombra=None))
L.convert("RGB").save("opcion1_cartel.png",dpi=(300,300))

# ---------- Opción 2: insignia con fondo transparente
W,H=1800,2250; L=Image.new("RGBA",(W,H),(0,0,0,0)); d=ImageDraw.Draw(L)
cx,cy,R=900,900,830
d.ellipse([cx-R,cy-R,cx+R,cy+R],fill=(255,255,255)); d.ellipse([cx-R+36,cy-R+36,cx+R-36,cy+R-36],fill=(255,214,70))
rayos=Image.new("RGBA",(W,H),(0,0,0,0)); dr=ImageDraw.Draw(rayos)
for k in range(16):
    a0=k*math.pi/8; a1=a0+math.pi/16
    dr.polygon([(cx,cy),(cx+R*math.cos(a0),cy+R*math.sin(a0)),(cx+R*math.cos(a1),cy+R*math.sin(a1))],fill=(255,232,130))
mask=Image.new("L",(W,H),0); ImageDraw.Draw(mask).ellipse([cx-R+36,cy-R+36,cx+R-36,cy+R-36],fill=255)
L.paste(rayos,(0,0),Image.composite(rayos.split()[3],Image.new("L",(W,H),0),mask))
pegar_ping(L,850,cx-425+10,cy-770)
# cinta con el nombre
d=ImageDraw.Draw(L); d.rounded_rectangle([150,1760,1650,2080],radius=120,fill=(60,140,230),outline=(255,255,255),width=16)
L.alpha_composite(texto(W,H,"Arian",360,cx,1920,(255,255,255,255),(20,40,90,255),18,sombra=None))
# medalla con el 4
mx,my,mr=1480,330,270
d.ellipse([mx-mr,my-mr,mx+mr,my+mr],fill=(255,255,255)); d.ellipse([mx-mr+22,my-mr+22,mx+mr-22,my+mr-22],fill=(255,120,140))
L.alpha_composite(texto(W,H,"4",430,mx,my+10,(255,255,255,255),(150,40,70,255),14,sombra=None))
L.save("opcion2_insignia_transparente.png",dpi=(300,300))

# ---------- Opción 3: el 4 gigante detrás, fondo crema
W,H=1600,2400; L=degradado(W,H,(255,247,214),(255,226,170)); d=ImageDraw.Draw(L)
random.seed(9)
for _ in range(60):
    x,y,r=random.randint(0,W),random.randint(0,H),random.randint(14,40); d.ellipse([x-r,y-r,x+r,y+r],fill=(255,255,255,120))
L.alpha_composite(texto(W,H,"4",1250,800,560,(110,185,245,255),(255,255,255,255),30,sombra=(70,140,210,120),dx=18,dy=22))
confeti(L,40,11,[(255,120,140),(60,140,230),(120,230,170),(255,160,60)])
pegar_ping(L,820,390,2150-1345-30)
d=ImageDraw.Draw(L); d.rounded_rectangle([250,2150,1350,2350],radius=100,fill=(255,120,140),outline=(255,255,255),width=12)
L.alpha_composite(texto(W,H,"Arian",170,W/2,2255,(255,255,255,255),(150,40,70,255),10,sombra=None))
L.convert("RGB").save("opcion3_cuatro_gigante.png",dpi=(300,300))
print("listo")
