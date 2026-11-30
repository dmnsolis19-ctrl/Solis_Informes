import numpy as np, cv2, random, math
from PIL import Image, ImageDraw, ImageFont, ImageFilter
SRC="/root/.claude/uploads/058136d3-7d36-52e8-b51a-882dea54ddfc/2a8cf8d5-image.jpg"
im=Image.open(SRC).convert("RGB"); a=np.asarray(im).astype(float)
r,g,b=a[...,0],a[...,1],a[...,2]
# quitar fondo azul: cuanto más azul respecto al rojo, más fondo
s=np.clip((b-r-22)/26,0,1)
alfa=1-s
# quedarse solo con el pingüino (mayor región) y limpiar restos de sombra del piso
from scipy import ndimage as ndi
bin_=ndi.binary_opening(alfa>0.5,iterations=2)
lab,n=ndi.label(bin_)
bin_=lab==(1+int(np.argmax(ndi.sum(bin_,lab,range(1,n+1)))))
bin_=ndi.binary_fill_holes(bin_)
region=ndi.binary_dilation(bin_,iterations=2)
alfa=np.where(bin_,1.0,alfa*region)
# quitar motas y suavizar borde
alfa=cv2.GaussianBlur(alfa.astype(np.float32),(0,0),0.7)
# quitar el tinte azul en los bordes
rgb=a.copy(); borde=(alfa>0.02)&(alfa<0.98)
rgb[...,2]=np.where(borde,np.minimum(b,np.maximum(r,g)+10),b)
# ampliar x4 con IA
sr=cv2.dnn_superres.DnnSuperResImpl_create(); sr.readModel("/tmp/claude-0/EDSR_x4.pb"); sr.setModel("edsr",4)
bgr=cv2.cvtColor(rgb.astype(np.uint8),cv2.COLOR_RGB2BGR)
bgr=cv2.fastNlMeansDenoisingColored(bgr,None,3,3,5,15)
h,w=bgr.shape[:2]; t,m=96,12; out=np.zeros((h*4,w*4,3),np.uint8)
for y in range(0,h,t):
  for x in range(0,w,t):
    y0,x0=max(0,y-m),max(0,x-m); y1,x1=min(h,y+t+m),min(w,x+t+m)
    up=sr.upsample(np.ascontiguousarray(bgr[y0:y1,x0:x1]))
    oy,ox=(y-y0)*4,(x-x0)*4; hh,ww=min(t,h-y)*4,min(t,w-x)*4
    out[y*4:y*4+hh,x*4:x*4+ww]=up[oy:oy+hh,ox:ox+ww]
rgbup=cv2.cvtColor(out,cv2.COLOR_BGR2RGB)
alup=cv2.resize(alfa,(w*4,h*4),interpolation=cv2.INTER_CUBIC)
alup=np.clip((alup-.5)*1.6+.5,0,1)
ping=Image.fromarray(np.dstack([rgbup,alup*255]).astype(np.uint8),"RGBA")
ping=ping.crop(ping.split()[3].point(lambda v:255 if v>10 else 0).getbbox())
ping.save("pinguino_recortado.png"); print("pingüino",ping.size)

W,H=1600,2400
# fondo celeste con degradado
fondo=np.zeros((H,W,3),np.uint8)
top=np.array([120,190,245]); bot=np.array([70,150,225])
for y in range(H): fondo[y,:]=(top+(bot-top)*y/H)
lienzo=Image.fromarray(fondo,"RGB").convert("RGBA")
d=ImageDraw.Draw(lienzo)
random.seed(4)
# confeti
cols=[(255,210,63),(255,255,255),(255,120,140),(120,230,170),(255,160,60)]
for _ in range(46):
    x,y=random.randint(40,W-40),random.randint(40,H-40); rr=random.randint(10,24); c=random.choice(cols)
    if random.random()<.5: d.ellipse([x-rr,y-rr,x+rr,y+rr],fill=c)
    else:
        ang=random.random()*math.pi; dx,dy=math.cos(ang)*rr*1.6,math.sin(ang)*rr*1.6
        d.line([x-dx,y-dy,x+dx,y+dy],fill=c,width=rr//2+6)
F=lambda s:ImageFont.truetype("Chewy-Regular.ttf",s)
def texto(txt,size,cx,cy,fill,trazo,grosor,sombra=True,rot=0):
    f=F(size); capa=Image.new("RGBA",(W,H),(0,0,0,0)); dc=ImageDraw.Draw(capa)
    bb=dc.textbbox((0,0),txt,font=f,stroke_width=grosor); tw,th=bb[2]-bb[0],bb[3]-bb[1]
    pos=(cx-tw/2-bb[0],cy-th/2-bb[1])
    if sombra: dc.text((pos[0]+14,pos[1]+18),txt,font=f,fill=(20,60,120,110),stroke_width=grosor,stroke_fill=(20,60,120,110))
    dc.text(pos,txt,font=f,fill=fill,stroke_width=grosor,stroke_fill=trazo)
    if rot: capa=capa.rotate(rot,center=(cx,cy),resample=Image.BICUBIC)
    return capa
# "4" gigante detrás del pingüino
lienzo.alpha_composite(texto("4",1080,1215,1700,(255,210,63,255),(224,120,20,255),26,rot=-8))
# pingüino con sombra suave
pw=1000; ph=round(ping.height*pw/ping.width); P=ping.resize((pw,ph),Image.LANCZOS)
px=60; py=H-ph-70
sombra=Image.new("RGBA",(W,H),(0,0,0,0)); ds=ImageDraw.Draw(sombra)
ds.ellipse([px+120,py+ph-70,px+pw-80,py+ph+50],fill=(15,60,130,120)); sombra=sombra.filter(ImageFilter.GaussianBlur(28))
lienzo.alpha_composite(sombra); lienzo.alpha_composite(P,(px,py))
# nombre
lienzo.alpha_composite(texto("Arian",470,W/2,350,(255,255,255,255),(20,40,90,255),22,rot=-3))
lienzo.convert("RGB").save("arian_pinguino_4.png",dpi=(300,300)); print(lienzo.size)
