"""Blender 5.2: blender -b --factory-startup --python-exit-code 1 -P art/morning.py
One Blender unit = one page width. Export local Z-up meshes, then stage the editable file.
"""
import bpy
import numpy as np
from math import sin, cos, pi, tau, sqrt, exp
from mathutils import Vector as V
from pathlib import Path
from random import Random

root = Path(__file__).resolve().parent.parent
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
rand = Random(411)
rng = np.random.default_rng(122)
parts = {}
materials = {}
objects = {}
Z = V((0,0,1))
X = V((1,0,0))
Y = V((0,1,0))
O = V((0,0,0))

def material(name, rgb, rough=.56, metal=0):
    m=bpy.data.materials.new(name)
    if not m.use_nodes: m.use_nodes=True
    node=m.node_tree.nodes.get('Principled BSDF')
    color=[(n/255)**2.2 for n in bytes.fromhex(rgb)]+[1]
    node.inputs['Base Color'].default_value=color
    node.inputs['Roughness'].default_value=rough
    node.inputs['Metallic'].default_value=metal
    m.diffuse_color=color
    materials[name]=m
    return name

def wash(u,v,n,m):
    """Smooth pigment concentrations, wrapping around wheel-thrown forms."""
    table=rng.uniform(-1,1,(m,n))
    x,y=(u%1)*n,(v%1)*m
    i,j=x.astype(int),y.astype(int)
    s,t=x-i,y-j
    s,t=s*s*(3-2*s),t*t*(3-2*t)
    return ((1-t)*((1-s)*table[j,i]+s*table[j,(i+1)%n])+
            t*((1-s)*table[(j+1)%m,i]+s*table[(j+1)%m,(i+1)%n]))

def mottling(u,v):
    return .57*wash(u,v,13,6)+.36*wash(u,v,38,19)+.23*wash(u,v,91,45)+.16*wash(u,v,181,90)

def finish(name, w, h, fn, relief=None):
    # Bake the surface pattern into the UV space shared by Blender and the browser.
    m=materials[name]
    v,u=np.mgrid[0:h,0:w]
    u=u/w
    v=v/h
    noise=rng.normal(size=(h,w))
    field=fn(u,v,noise)
    if field.ndim==2: field=field[:,:,None]
    # Packed byte image buffers expect sRGB samples.
    rgba=np.ones((h,w,4),np.float32)
    rgba[:,:,:3]=np.clip(np.array(m.diffuse_color[:3])*field,0,1)**(1/2.2)
    im=bpy.data.images.new(name+' finish',width=w,height=h,alpha=False)
    im.pixels.foreach_set(rgba.ravel())
    im.pack()
    tree=m.node_tree
    tex=tree.nodes.new('ShaderNodeTexImage')
    tex.location=(-420,280)
    tex.image=im
    tree.links.new(tex.outputs['Color'],tree.nodes['Principled BSDF'].inputs['Base Color'])
    if relief is None: return
    # Tangent-space slopes come from the relief only, never from painted details.
    height=relief(u,v,noise)
    dy,dx=np.gradient(height)
    normal=np.stack([-dx,-dy,np.ones_like(height)],axis=2)
    rgba[:,:,:3]=.5+.5*normal/np.linalg.norm(normal,axis=2,keepdims=True)
    nm=bpy.data.images.new(name+' relief',width=w,height=h,alpha=False)
    nm.colorspace_settings.name='Non-Color'
    nm.pixels.foreach_set(rgba.ravel())
    nm.pack()
    tex=tree.nodes.new('ShaderNodeTexImage')
    tex.image=nm
    tex.location=(-740,-130)
    normal=tree.nodes.new('ShaderNodeNormalMap')
    normal.location=(-385,-130)
    tree.links.new(tex.outputs['Color'],normal.inputs['Color'])
    tree.links.new(normal.outputs['Normal'],tree.nodes['Principled BSDF'].inputs['Normal'])

def grid(mat,n,m,fn,uv=None):
    verts,faces,coords=parts.setdefault(mat,([],[],[]))
    off=len(verts)
    for j in range(m+1):
        for i in range(n+1):
            u,v=i/n,j/m
            verts.append(tuple(fn(u,v)))
            coords.append(uv(u,v) if uv else (u,v))
            if i and j:
                k=off+j*(n+1)+i
                faces.append((k-n-2,k-n-1,k,k-1))

def emit(name):
    node=bpy.data.objects.new(name,None)
    scene.collection.objects.link(node)
    node.empty_display_size=.05
    objects[name]=node
    for mat,(verts,faces,coords) in parts.items():
        mesh=bpy.data.meshes.new(name+' '+mat)
        mesh.from_pydata(verts,[],faces)
        mesh.update()
        mesh.polygons.foreach_set('use_smooth',[True]*len(faces))
        uv=mesh.uv_layers.new()
        uv.data.foreach_set('uv',np.asarray(coords,np.float32)[np.asarray(faces)].ravel())
        mesh.materials.append(materials[mat])
        obj=bpy.data.objects.new(mesh.name,mesh)
        scene.collection.objects.link(obj)
        obj.parent=node
    parts.clear()

def axes(axis):
    axis=V(axis).normalized()
    a=(Y if abs(axis.y)<.93 else Z).cross(axis).normalized()
    return a,axis.cross(a),axis

def lathe(mat,profile,center=O,axis=Z,n=48):
    a,b,d=axes(axis)
    def point(u,v):
        r,z=profile[round(v*(len(profile)-1))]
        return V(center)+d*z+(a*cos(tau*u)+b*sin(tau*u))*max(.00001,r)
    grid(mat,n,len(profile)-1,point)

def bead(mat,center,r,axis=Z,scale=1,n=12,m=6):
    lathe(mat,[(r*sin(i*pi/m),-r*scale*cos(i*pi/m)) for i in range(m+1)],center,axis,n)

def band(mat,r,z,t,center=O,axis=Z,n=48):
    lathe(mat,[(r+t*cos(i*pi/4),z+t*sin(i*pi/4)) for i in range(9)],center,axis,n)

def tube(mat,points,r,n=8):
    p=list(map(V,points))
    rings=[]
    a=None
    for i,c in enumerate(p):
        d=(p[min(i+1,len(p)-1)]-p[max(i-1,0)]).normalized()
        a=axes(d)[0] if a is None else (a-a.dot(d)*d).normalized()
        b=d.cross(a)
        t=r(i/(len(p)-1)) if callable(r) else r
        rings.append((c,t*a,t*b))
    def point(u,v):
        c,a,b=rings[round(v*(len(p)-1))]
        return c+a*cos(u*tau)+b*sin(u*tau)
    grid(mat,n,len(p)-1,point)

def arc(mat,fn,r,count=14,n=6):
    tube(mat,[fn(i/count) for i in range(count+1)],r,n)

gold=material('Old brass','eeb553',.25,.73)
iron=material('Gunmetal','473730',.28,.62)
black=material('Graphite','251d18',.52)
white=material('Porcelain','fff4dc',.22)
yellow=material('Sunflower enamel','e8a214',.258,.23)
shade=material('Shade lining','ffe3b2',.42)
finish(shade,256,128,lambda u,v,r: .42+.58*np.sin(v*pi)+.08*np.cos(tau*u)+.04*r)
bulb=material('Opal glass','fff3d7',.2)
def weather(u,v,r):
    pigment=mottling(u,v)
    edge=np.minimum(v,1-v)
    chip=wash(u,v,112,13)+.45*wash(u,v,295,30)+.16*r-14*edge
    shade=(.93+.045*r+.12*pigment-.25*np.exp(-edge*35))
    worn=np.where((chip>.47)[:,:,None],[.19,.29,8.1],[.41,.35,1.9])
    return np.where((chip>.16)[:,:,None],worn,shade[:,:,None])
finish(yellow,768,192,weather,lambda u,v,r:.027*r+.06*wash(u,v,188,50))
lathe(iron,[(0,0),(.255,0),(.26,.016),(.26,.022)])
lathe(yellow,[(.256,.012),(.268,.018),(.271,.024),(.27,.031),(.26,.038),(.25,.046),(.218,.064),(.16,.081),(.108,.087),(.081,.089),(.08,.097),(.068,.103),(0,.103)],n=72)
band(gold,.268,.023,.003)
lathe(iron,[(.056,.102),(.056,.113),(.043,.118),(.042,.175),(.029,.183),(0,.183)])
for z in [.12,.168]: band(gold,.043,z,.003)
pivot=V((-.163,.28,.49))
end=V((.286,.291,.684))
for start,stop in [(Z*.161,pivot),(pivot,end)]:
    mid=(stop-start).normalized()
    side=mid.cross(Y).normalized()
    for j in (-1,1):
        shift=side*.029*j
        tube(yellow,[start+shift,stop+shift],.0125,12)
        tube(iron,[start+shift,stop+shift],.006)
    arc(black,lambda t:start.lerp(stop,t)-Z*.046*sin(t*pi),.006)
    arc(iron,lambda t:start.lerp(stop,.24+.46*t)+side*(.008*cos(t*34*pi))+Y*.008*sin(t*34*pi),.0028,104,5)
for center in [Z*.161,pivot,end]:
    lathe(iron,[(0,-.042),(.047,-.042),(.052,-.032),(.052,.032),(.046,.042),(0,.042)],center,Y,24)
    for j in (-1,1):
        lathe(gold,[(.023,.041),(.025,.046),(.015,.053),(0,.053)],center,Y*j,6)
        tube(black,[center+Y*j*.054-X*.011,center+Y*j*.054+X*.011],.0028)
aim=V((.62,-.648,-.445)).normalized()
# Spun steel, rolled lip and independent inner reflector
lathe(yellow,[(.042,0),(.088,.026),(.096,.043),(.099,.112),(.107,.121),(.165,.132),(.212,.151),(.25,.184),(.277,.227),(.298,.282),(.308,.317),(.31,.326)],end,aim,80)
lathe(shade,[(.307,.326),(.302,.312),(.287,.264),(.266,.218),(.231,.177),(.193,.153),(.113,.131),(0,.123)],end,aim,72)
band(iron,.309,.326,.0052,end,aim,72)
band(gold,.308,.318,.002,end,aim,72)
patina=material('Chipped rim','8c7356',.51,.29)
for i in range(29):
    a,b,d=axes(aim)
    ang=rand.random()*tau
    pin=a*cos(ang)+b*sin(ang)
    along=d.cross(pin)
    bead(patina,end+aim*.321+pin*.312,rand.uniform(.002,.006),along,rand.uniform(1.2,2.6),8,4)
for ang in (.1,1.43,2.63,3.69,4.55,5.41):
    a,b,d=axes(aim)
    pin=a*cos(ang)+b*sin(ang)
    bead(iron,end+aim*.275+pin*.296,.0053,pin,.48,10,5)
band(gold,.102,.12,.005,end,aim)
lathe(iron,[(.033,.13),(.056,.137),(.056,.174),(.043,.18),(0,.182)],end,aim)
bead(bulb,end+aim*.237,.097,aim,1.12,32,18)
for i in range(12):
    a,b,_=axes(aim)
    p=(a*cos(tau*i/12)+b*sin(tau*i/12))*.097+end
    tube(iron,[p+aim*.061,p+aim*.093],.0035)
emit('lamp')

# The glaze follows the wheel-thrown profile.
olive=material('Olive glaze','6d7336',.25)
paint=material('Slip','fff1ce',.35)
tea=material('Camomile tea','85400c',.32)
def speckle(u,v,r):
    pool=mottling(u,v)
    stripe=.07*np.sin(v*128+pool*3)+.04*np.sin(v*286)
    fleck=np.where(r>1.92,-.41,np.where(r<-1.86,.54,0))
    return .86+.58*pool+stripe+fleck+.088*r+.8*v**16-.38*(1-v)**8
finish(olive,512,192,speckle,lambda u,v,r:.063*r+.06*np.cos(v*139))
finish(tea,256,64,lambda u,v,r:.71+.29*np.sin(u*13+v*2)+.08*r+.81*np.exp(-((v-.5)/.14)**2))
rim=[(.105,.0),(.116,.006),(.119,.021),(.129,.029),(.147,.049),(.163,.089),(.175,.147),(.181,.214),(.181,.287),(.178,.301)]
lathe(olive,rim,n=80)
lathe(white,[(.178,.301),(.173,.306),(.164,.303),(.159,.291),(.155,.221),(.1,.033),(0,.033)],n=80)
band(gold,.176,.302,.0027,n=72)
lathe(tea,[(0,.261),(.124,.261),(.15,.262),(.155,.263),(.157,.268)],n=80)
arc(olive,lambda t:(.153+.14*sin(t*pi)**.8,0,.15+.09*cos(pi*t)+.02*sin(t*pi)),lambda t:.022+.008*cos(t*pi)**6,32,18)
def glaze(a,z):
    radius=np.interp(z,[p[1] for p in rim],[p[0] for p in rim])+.0008
    return V((cos(a)*radius,sin(a)*radius,z))
for i in range(7):
    a=i*tau/7-.136
    for j in (-1,0,1):
        h=.188-.056*abs(j)
        arc(paint,lambda t:glaze(a+j*.232*t,.039+h*t),.00155,10,5)
        for k in (1,2):
            t=k*.32
            arc(paint,lambda f:glaze(a+j*.232*t+(-1)**k*.092*f,.039+h*t+f*.025),lambda f:.0045*sin(f*pi)**.65+.00015,6,4)
        for k in range(7):
            b=k*tau/7
            arc(paint,lambda t:glaze(a+j*.232+cos(b)*(.028+t*.085),.039+h+sin(b)*(.005+t*.016)),lambda f:.0039*sin(f*pi)**.5+.0001,5,4)
        bead(paint,glaze(a+j*.232,.039+h),.0038,n=6,m=4)
for i in range(29):
    a=rand.uniform(0,2.4)
    bead(gold,(.148*cos(a),.148*sin(a),.263),rand.uniform(.001,.004),n=6,m=4)
band(paint,.154,.264,.00074,n=80)
for p in (V((-.061,.044,.263)),V((.056,-.046,.263))):
    for k in range(10):
        d=V((cos(k*tau/10),sin(k*tau/10),.05))
        bead(white,p+.018*d,.0044,d,2.65,7,5)
    bead(yellow,p+Z*.002,.008,Z,.5)
emit('cup')

# Heart-shaped leaves with raised midribs and lateral veins.
clay=material('Terracotta','be6c41',.87)
soil=material('Potting mix','432918',.95)
green=material('Stem','798331',.55)
vein=material('Midrib','b0b950',.57)
leaves=[material('Ivy '+str(i),c,.54) for i,c in enumerate(['516423','758327','97a634','405322','bbc554'])]
def mineral(u,v,r):
    cloud=mottling(u,v)
    salt=cloud+wash(u,v,68,34)*.22+.135*r-6*abs(v-.438)
    bisque=.94+.148*r+.41*cloud+.04*np.sin(v*211)-.36*np.exp(-((v-.571)/.029)**2)
    return bisque[:,:,None]*np.where((salt>.036)[:,:,None],[1.24,2.38,4.89],1)
finish(clay,512,256,mineral,lambda u,v,r:.165*r+.14*wash(u,v,88,44))
def venation(u,v):
    s=abs(u*2-1)
    rib=np.exp(-(s/.022)**2)
    a=v-s*(.16+.17*v)+.073*s*s+.013*np.sin(v*32+u*5)
    branches=np.exp(-((np.mod(a,.156)-.078)/.008)**2)
    fine=np.maximum(0,np.cos(a*240+s*13))**13
    return 1.26*rib+(.97*branches+.28*fine)*(1-s**2)
def chlorophyll(u,v,r):
    edge=abs(u*2-1)
    cloud=mottling(u*.52,v)
    light=.85+.31*(1-v)+.39*cloud+.048*r+.135*np.sin(u*7.3+v*4)
    margin=edge+.15*cloud+.03*np.sin(v*50)
    fleck=np.clip((margin-.884)*13,0,1)+.49*(cloud>.68)
    return (light[:,:,None]+(fleck+venation(u,v))[:,:,None]*[1.22,.86,.74])*(1-.62*edge**30)[:,:,None]
for mat in leaves: finish(mat,160,224,chlorophyll,lambda u,v,r:.31*venation(u,v)+.026*r)
lathe(clay,[(0,0),(.137,0),(.147,.014),(.146,.025),(.162,.033),(.177,.044),(.2,.212),(.213,.223),(.215,.248),(.213,.258),(.198,.264),(.185,.257),(.18,.209)])
band(clay,.17,.042,.009)
band(clay,.204,.248,.013)
bead(soil,(0,0,.223),.187,Z,.11,40,8)
for i in range(49):
    a=rand.random()*tau
    r=.164*sqrt(rand.random())
    bead(soil,(cos(a)*r,sin(a)*r,.234),rand.uniform(.007,.016),n=6,m=4)
def leaf(p,a,l,drop,i):
    d=X*cos(a)+Y*sin(a)
    side=Z.cross(d)
    curl=rand.uniform(-.46,.48)
    bend=rand.uniform(-.13,.13)
    twist=rand.uniform(-.24,.24)
    def point(u,t):
        s=2*u-1
        w=.407*(.002+sin(pi*t**.61))**1.06*(1+.025*sin(32*t+i))
        notch=.245*s*s*sin(t*pi)*(1-t)**5*6.4
        z=.14*sin(pi*t)-drop*t**1.65+w*(s*(curl+twist*t)+.16*abs(s)-.38*s*s+.045*s*sin(19*t))
        return p+l*(d*(t-notch)+side*(s*w+bend*t*t)+Z*z)
    grid(leaves[i%len(leaves)],10,15,lambda u,t:point(1-u,t))
    arc(vein,lambda t:point(.5,t*.87)+Z*.00065,lambda t:l*.008*(1-t*.9),12,4)
for i in range(33):
    a=i*2.4
    r=rand.uniform(.028,.194)
    p=V((r*cos(a),r*sin(a)+.036,.576-r*.56+rand.uniform(-.082,.09)))
    if p.y<0 and p.x<0:p.y*=.19
    foot=V((p.x*.64,p.y*.64,.225))
    arc(green,lambda t:foot.lerp(p,t)+Z*.064*sin(pi*t),.0048,8)
    leaf(p,a,rand.uniform(.125,.252),rand.uniform(.21,.87),i%4)
for j,(reach,sideways,fall,count) in enumerate([(.79,.06,.26,11),(.51,-.144,.273,9),(-.41,.11,.22,6),(.32,.26,.11,6)]):
    def vine(t):
        return V((t*reach+.028*sin(t*13+j),.055*sin(9*t+j)+sideways*t,
                  .256+.22*sin(2.42*t)+.028*sin(t*12)-fall*t**3))
    arc(green,vine,lambda t:.006-.004*t,40)
    for i in range(count):
        t=.29+.69*i/(count-1)
        p=vine(t)
        a=(pi if reach<0 else 0)+(-1)**i*rand.uniform(.57,1.62)
        tip=p+V((.042*cos(a),.052*sin(a),.019))
        arc(green,lambda f:p.lerp(tip,f)+Z*.012*sin(pi*f),.0023,6,5)
        leaf(tip,a,.216-.103*t+rand.uniform(-.022,.022),rand.uniform(.37,.81),4 if i>=count-3 else (i+j)%4)
emit('plant')

# Chamomile: folded rays and Fibonacci disc florets.
petal=material('Ivory petals','fff7e7',.64)
pollen=material('Pollen','f6ac0e',.69)
floret=material('Anthers','b76a08',.72)
finish(petal,96,128,lambda u,v,r:.95+.075*np.sin(u*26+v)-.24*(1-v)**4+.029*r)
arc(green,lambda t:(-.274*(1-t)+.027*sin(t*pi),-.346*(1-t),.007+.04*t**5),.0065,25)
leaf(V((-.131,-.154,.012)),.43,.109,.02,2)
for i in range(26):
    a=tau*i/26
    d=V((cos(a),sin(a),0))
    side=Z.cross(d)
    l=rand.uniform(.075,.101)
    def ray(u,t):
        s=u*2-1
        w=.014*(.028+sin(pi*t**1.28))**.52
        return d*(.012+t*l)+side*s*w+Z*(.048+.007*(i%2)+.006*s*s+.012*sin(pi*t)-.018*t*t)
    grid(petal,4,9,ray)
bead(floret,Z*.054,.036,Z,.53,28,9)
for i in range(180):
    r=.035*sqrt(i/180)
    bead(pollen if i%4 else floret,(r*cos(i*2.4),r*sin(i*2.4),.055+.019*sqrt(1-(r/.036)**2)),.00265,n=5,m=3)
emit('daisy')

resin=material('Evergreen resin','212e24',.158,.17)
lathe(resin,[(0,-.309),(.019,-.305),(.024,-.298),(.026,-.269),(.029,-.206),(.028,.076),(.032,.09),(.031,.105),(.027,.111),(.023,.122),(.018,.19),(.021,.219),(.024,.226),(0,.229)],axis=Y,n=36)
for z,r,t in [(-.29,.025,.0028),(-.281,.025,.0012),(-.205,.029,.001),(.084,.031,.002),(.096,.031,.005),(.105,.031,.002),(.222,.023,.0027)]:
    band(gold,r,z,t,axis=Y,n=32)
tube(gold,[(-.019,-.29,.017),(-.032,-.277,.016),(-.034,-.263,.015),(-.033,-.138,.015),(-.03,-.132,.015)],.003)
bead(gold,(-.03,-.132,.015),.0046)
def nib(u,t):
    s=2*u-1
    w=.016+.006*sin(t*pi*1.65)-.011*t**2
    return V((s*w,.225+.096*t,.017-.011*s*s*(1-t)-.017*t*t))
grid(gold,16,14,nib)
arc(black,lambda t:nib(.5,.31+.69*t)+Z*.0006,.00074,12)
bead(iron,nib(.5,.31),.0032)
for sign in (-1,1):
    arc(iron,lambda t:nib(.5+sign*(.18+.14*sin(t*pi)),.067+.46*t)+Z*.0005,.00062)
emit('pen')

# Woven brim and grosgrain.
straw=material('Braided straw','eeb871',.84)
ribbon=material('Indigo ribbon','466283',.67)
def weave(u,v,r):
    return 1+.22*np.sin(2*pi*u*165)+.23*np.cos(2*pi*v*100)+.19*r
finish(ribbon,512,96,weave)
def plait(u,v,r):
    a=v*tau*19
    b=u*tau*161+2.72*np.cos(a)
    return 1-.33*np.cos(a)+.27*np.sin(b)+.11*np.cos(3*b)+.13*r+.22*mottling(u,v)
finish(straw,1024,512,plait,lambda u,v,r:.49*plait(u,v,r))
def brim(u,v):
    a=u*tau
    r=.764-.39*v
    z=.028+.017*sin(5*a)*(1-v)+.035*v-.0024*cos(v*tau*19)
    return (r*cos(a),r*sin(a),z)
grid(straw,128,76,brim)
arc(straw,lambda t:brim(t,0),.009,128,8)
lathe(straw,[(.39,.046),(.37,.152),(.355,.251),(.343,.298),(.298,.338),(.251,.348),(.126,.342),(0,.323)],n=72)
lathe(ribbon,[(.397,.058),(.395,.076),(.377,.159),(.373,.189)],n=80)
band(ribbon,.397,.061,.004)
band(ribbon,.373,.186,.004)
emit('hat')

# Linen with folded hem and an embroidered botanical repeat.
linen=material('Flax','f3dfc6',.86)
def embroidery(u,v,r):
    y=(v*4)%1-.5
    x=(u*6+.5*np.floor(v*4))%1-.5-.09*np.sin(5*y)
    mask=(abs(x)<.011)&(abs(y)<.38)
    for j in range(6):
        s=(-1)**j
        p=y+.345-j*.111
        mask|=(((x*s-.113)/.107)**2+((p-.123-.73*(x*s-.113))/.054)**2<1)
    mask|=(x/.063)**2+((y-.338)/.111)**2<1
    return (weave(u,v,r)*.9+.16*mottling(u,v))[:,:,None]*np.where(mask[:,:,None],[.188,.27,.074],1)
finish(linen,768,512,embroidery,lambda u,v,r:.39*weave(u,v,r))
def fabric(u,v):
    x,y=(u-.5)*1.22,(v-.5)*.86
    return V((x,y,.023+.012*sin(x*27+y*13)+.006*sin(43*y-8*x)+.009*cos(x*8+y*4)))
grid(linen,62,48,fabric)
for k in (.005,.995):
    arc(linen,lambda t:fabric(t,k),.006,62)
    arc(linen,lambda t:fabric(k,t),.006,48)
emit('cloth')

page=material('Gilt edges','e5bf86',.7)
finish(page,256,128,lambda u,v,r: .94+.12*r+.179*np.cos(v*277)+.12*np.sin(v*76))
def board(mat,w,h,z,d,bevel):
    # Chamfered board with softened corners
    layers=[(-d/2,bevel),(-d/2+bevel,0),(d/2-bevel,0),(d/2,bevel)]
    def outline(u,j):
        shift,inset=layers[j]
        i=round(u*24)%24
        a=(i//6+(i%6)/5)*pi/2
        return V(((w-.017)*(1 if i<6 or i>=18 else -1)+(.017-inset)*cos(a),
                  (h-.017)*(1 if i<12 else -1)+(.017-inset)*sin(a),z+shift))
    grid(mat,24,3,lambda u,v:outline(u,round(v*3)))
    for j in (0,3):
        def top(u,v):
            q=outline(u,j)
            return V((q.x*(1-v),q.y*(1-v),q.z))
        grid(mat,24,1,top,lambda u,v:(.5+top(u,v).x/(2*w),.5+top(u,v).y/(2*h)))
def buckram(u,v,r):
    edge=np.minimum(np.minimum(u,1-u)*1.63,np.minimum(v,1-v))
    tooth=mottling(u,v)
    fray=np.clip(.65+tooth+.14*r-edge*11,0,1)
    return (.88*weave(u,v,r)+.37*tooth)[:,:,None]+fray[:,:,None]*[.73,1.06,1.32]
foilGold=material('Aged foil','dba961',.39,.47)
ink=material('Olive tooling','575423',.66)
for name,hue in [('ochre','d3933b'),('teal','3f6264'),('red','943d3b')]:
    cover=material('Buckram '+name,hue,.79)
    finish(cover,512,256,buckram,lambda u,v,r:.38*weave(u,v,r))
    board(page,.519,.319,.067,.102,.002)
    for z in (.01,.124): board(cover,.548,.341,z,.018,.004)
    grid(cover,36,16,lambda u,v:((u-.5)*1.098,-.314-.049*sin(v*pi),.067-.066*cos(v*pi)))
    for x in [-.499,-.48,.48,.499]:
        arc(foilGold,lambda t:(x,-.315-.05*sin(t*pi),.067-.066*cos(t*pi)),.0024,15)
    for x in (-.397,.397):
        arc(cover,lambda t:(x,-.315-.049*sin(t*pi),.067-.066*cos(t*pi)),.006,15)
    for off in (.022,.034):
        for s in (-1,1):
            tube(gold,[(-.548+off,s*(.341-off),.133),(.548-off,s*(.341-off),.133)],.0017)
            tube(gold,[(s*(.548-off),-.341+off,.133),(s*(.548-off),.341-off,.133)],.0017)
    for top in (False,True):
        def foil(x,y):
            if top:return V((y*2,x*.97,.134))
            return V((x,-.315-.049*cos(y/.066),.067+.066*sin(y/.066)))
        dye=ink if name=='ochre' else foilGold
        arc(dye,lambda t:foil(.29*(t-.5),.012*sin(7*t)),.0021,20)
        for i in range(8):
            x=(i-3.5)*.031
            s=(-1)**i
            y=.012*sin(7*(x/.29+.5))
            arc(dye,lambda t:foil(x+.032*t,y+s*.029*t),lambda t:.005*sin(pi*t)+.0002,7,5)
            if name=='teal' or i in (0,7):
                z=foil(x+.032,y+s*.029)
                for k in range(5):
                    angle=k*tau/5
                    a=X*cos(angle)+(Y if top else Z)*sin(angle)
                    bead(dye,z+a*.009,.0038,a,1.66,6,4)
    emit(name)

# No coordinate conversion. This application uses the same Z-up system as Blender.
bpy.ops.export_scene.gltf(filepath=str(root/'public'/'morning.glb'),export_format='GLB',
    export_yup=False,export_cameras=False,export_lights=False,export_animations=False,
    export_image_format='JPEG',export_jpeg_quality=90)
# A second scene makes a light cookie, with penumbra from actual leaf heights.
# Only the light passes through this canopy. No desk props occur in its image.
def canopy():
    sky=bpy.data.scenes.new('Window light')
    sky.render.engine='CYCLES'
    sky.cycles.samples=24
    sky.cycles.max_bounces=0
    sky.cycles.use_denoising=False
    sky.world=bpy.data.worlds.new('Black surround')
    sky.world.color=(0,0,0)
    sky.view_settings.view_transform='Raw'
    def add(name,data,loc):
        obj=bpy.data.objects.new(name,data)
        sky.collection.objects.link(obj)
        obj.location=loc
        return obj
    camera=bpy.data.cameras.new('Projection')
    camera.type='ORTHO'
    camera.ortho_scale=8
    sky.camera=add('Projection',camera,(0,0,9))
    sun=bpy.data.lights.new('Sun through leaves','SUN')
    sun.energy=pi
    sun.angle=.017
    add('Sun through leaves',sun,(0,0,7))
    matte=bpy.data.materials.new('Diffuser')
    if not matte.use_nodes: matte.use_nodes=True
    nodes=matte.node_tree.nodes
    diffuse=nodes.new('ShaderNodeBsdfDiffuse')
    diffuse.inputs[0].default_value=(1,1,1,1)
    matte.node_tree.links.new(diffuse.outputs[0],nodes.get('Material Output').inputs[0])
    def mesh(name,verts,faces):
        data=bpy.data.meshes.new(name)
        data.from_pydata(verts,[],faces)
        data.materials.append(matte)
        return add(name,data,(0,0,0))
    mesh('Receiver',[(-5,-5,0),(5,-5,0),(5,5,0),(-5,5,0)],[(0,1,2,3)])
    verts,faces=[],[]
    def polygon(points):
        start=len(verts)
        verts.extend(points)
        faces.append(tuple(range(start,len(verts))))
    def stem(a,b,w):
        side=(b-a).cross(Z).normalized()*w
        polygon([a+side,a-side,b-side*.68,b+side*.68])
    random=Random(197)
    f=random.uniform
    for i in range(168):
        # Dense clusters separated by gaps between the boughs.
        a=f(0,tau)
        d=X*cos(a)+Y*sin(a)
        start=V((f(-3.28,3.28),f(-2.38,2.38),f(.56,2.05)))
        stop=start+d*f(.47,1.22)
        stem(start,stop,f(.007,.021))
        for j in range(13):
            base=start.lerp(stop,(j+1)/13)
            b=a+(-1)**j*f(.46,1.72)
            along=X*cos(b)+Y*sin(b)
            side=Z.cross(along)
            tip=base+along*f(.054,.22)
            stem(base,tip,.0038)
            length=f(.127,.29)
            width=length*f(.17,.43)
            lean=f(-.38,.46)
            def edge(t,s):
                return tip+along*(t*length)+side*(width*(s*sin(pi*t**.76)**.85+lean*t*t))+Z*(t*.083)
            polygon([edge(j/9,1) for j in range(10)]+[edge(j/9,-1) for j in range(8,0,-1)])
    boughs=mesh('Branches',verts,faces)
    boughs.visible_camera=False
    verts,faces=[],[]
    for x in (-1.94,.82,3.58):
        stem(V((x-.45,4,1.95)),V((x+.45,-4,1.95)),.067)
    frames=mesh('Frames',verts,faces)
    frames.visible_camera=False
    sky.render.resolution_x=sky.render.resolution_y=1024
    sky.render.image_settings.file_format='JPEG'
    sky.render.image_settings.quality=95
    sky.render.filepath=str(root/'public'/'morning-light.jpg')
    bpy.ops.render.render(scene=sky.name,write_still=True)
    return boughs,frames
occluders=canopy()

# Edit-ready studio layout, outside of the exported interactive asset.
def light(name,loc,power,size,color):
    lamp=bpy.data.lights.new(name,'AREA')
    lamp.energy=power
    lamp.size=size
    lamp.color=color
    obj=bpy.data.objects.new(name,lamp)
    scene.collection.objects.link(obj)
    obj.location=loc
    obj.rotation_euler=(V((.65,0,0))-V(loc)).to_track_quat('-Z','Y').to_euler()
light('Window',(-1.2,4.6,5.2),585,1.03,(1,.8,.57))
light('Room bounce',(3,-2,3),156,4,(.8,.87,1))
light('Golden rim',(-3.4,-1,1.2),64,2.4,(1,.61,.28))
for name,(x,y,z,a) in dict(lamp=(-1.282,.37,0,.075),plant=(-.60,1.045,0,-.14),cup=(1.163,.945,0,.04),
    red=(2.16,1.15,.27,-.214),teal=(2.137,1.13,.135,-.208),ochre=(2.095,1.125,0,-.19),
    pen=(2.118,-.127,.033,.49),cloth=(-1.026,-1.23,0,-.51),hat=(2.65,-1.25,0,-.16),
    daisy=(2.015,-.59,0,-.02)).items():
    objects[name].location=(x,y,z)
    objects[name].rotation_euler.z=a
bpy.ops.mesh.primitive_cube_add(location=(0,0,-.08),scale=(5,3,.08))
bpy.context.object.name='Studio surface'
oak=material('Oak','b87d4c',.68)
def timber(u,v,r):
    grain=v+.013*wash(u,v,5,14)+.002*wash(u,v,16,23)
    ring=np.maximum(0,np.cos(grain*tau*111+wash(u,v,7,33)*2.2))
    return 1+.26*wash(u,grain,6,94)+.15*wash(u,grain,52,490)-.23*ring**5+.083*r
finish(oak,1024,1024,timber)
tree=materials[oak].node_tree
tex=next(n for n in tree.nodes if n.type=='TEX_IMAGE')
coord=tree.nodes.new('ShaderNodeTexCoord')
coord.location=(-1050,280)
mapping=tree.nodes.new('ShaderNodeMapping')
mapping.location=(-760,280)
mapping.inputs['Scale'].default_value=(1.8,1.25,1)
mapping.inputs['Rotation'].default_value=(0,0,.08)
tree.links.new(coord.outputs['Generated'],mapping.inputs['Vector'])
tree.links.new(mapping.outputs['Vector'],tex.inputs['Vector'])
bpy.context.object.data.materials.append(materials[oak])
bpy.ops.object.camera_add(location=(.68,-3.58,6.31))
scene.camera=bpy.context.object
scene.camera.rotation_euler=(.532,0,0)
scene.camera.data.lens=52
scene.render.resolution_x=1600
scene.render.resolution_y=900
scene.render.engine='CYCLES'
scene.cycles.samples=32
scene.cycles.use_denoising=True
# Link the same canopy meshes into the studio as shadow-only flags.
flags=bpy.data.collections.new('Window shadows')
scene.collection.children.link(flags)
for source in occluders:
    obj=source.copy()
    flags.objects.link(obj)
    obj.location=(.26,1.95,1.36)
    obj.rotation_euler=(0,0,.28)
    obj.scale=(.78,.94,.78)
    obj.display_type='WIRE'
    obj.visible_diffuse=obj.visible_glossy=False
sun=bpy.data.lights.new('Morning rays','SUN')
sun.energy=3.7
sun.angle=.017
sun.color=(1,.79,.52)
sunlight=bpy.data.objects.new('Morning rays',sun)
flags.objects.link(sunlight)
sunlight.location=(-.29,4.72,5.16)
sunlight.rotation_euler=(V((.65,0,0))-sunlight.location).to_track_quat('-Z','Y').to_euler()
flags.hide_viewport=True
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(root/'art'/'morning.blend'),compress=True)

# Render a local reflection probe of a sunlit window and opposing bounce
# cards. Movable props are excluded so their reflections never ghost.
flags.hide_render=True
for obj in objects.values():
    for child in obj.children:
        child.hide_render=True
def panel(name,center,size,tint,energy=0):
    bpy.ops.mesh.primitive_cube_add(location=center,scale=size)
    obj=bpy.context.object
    obj.name=name
    mat=bpy.data.materials.new(name)
    if not mat.use_nodes: mat.use_nodes=True
    node=mat.node_tree.nodes.get('Principled BSDF')
    node.inputs['Base Color'].default_value=(*tint,1)
    node.inputs['Emission Color'].default_value=(*tint,1)
    node.inputs['Emission Strength'].default_value=energy
    obj.data.materials.append(mat)
for x in (-2.25,-1.32,-.39,.54,1.47):
    for z in (1.05,2.89):
        panel('Window pane',(x,2.28,z),(.428,.015,.851),(.98,.92,.69) if z<2 else (.78,.91,1),5.1 if x<0 else 2.2)
for x in (-2.71,-1.785,-.855,.075,1.005,1.93):
    panel('Mullion',(x,2.24,1.95),(.035,.065,1.94),(.144,.081,.04))
panel('Wall',(-3.3,.25,1.51),(.04,2.7,1.55),(.62,.42,.26),.16)
panel('Reflector',(3.65,-.28,1.26),(.05,.46,1.1),(1,.82,.55),1.5)
panel('Curtain',(-1.88,-2.82,1.86),(.43,.03,1.52),(.96,.89,.69),1.2)
panel('Reflected light',(.73,-2.67,.82),(.88,.03,.29),(.95,.64,.39),.62)
panel('Ceiling',(0,0,4.7),(3.5,3,.05),(.62,.57,.49),.18)
bpy.ops.object.camera_add(location=(.25,-.03,.56))
scene.camera=bpy.context.object
scene.camera.rotation_euler=(pi/2,0,pi)
scene.camera.data.type='PANO'
scene.camera.data.panorama_type='EQUIRECTANGULAR'
scene.render.engine='CYCLES'
scene.cycles.samples=6
scene.cycles.max_bounces=2
scene.cycles.use_denoising=False
scene.render.resolution_x=512
scene.render.resolution_y=256
scene.render.image_settings.file_format='HDR'
scene.render.filepath=str(root/'public'/'morning.hdr')
bpy.ops.render.render(write_still=True)
