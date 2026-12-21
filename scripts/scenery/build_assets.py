"""Blender background authoring for scenery. Run landmark-source.mjs first.
Game coordinates are in metres, Y up. Export one painted mesh per moving part.
"""
import bpy
import json
import random
import sys
import struct
from math import sin,cos,tau,pi,sqrt,dist,atan2
from bisect import bisect_left,bisect_right
from mathutils import Vector, Matrix, Euler
from pathlib import Path
from collections import defaultdict

root=Path(__file__).resolve().parents[2]
work=root/'note/graphics-migration/refresh'
out=root/'public/scenery'
out.mkdir(parents=True,exist_ok=True)
(work/'models').mkdir(exist_ok=True)
sides=(-1,1)
batches=defaultdict(lambda:([],[],[]))
part='base'

def rgb(hexcode):
    return tuple((int(hexcode[i:i+2],16)/255)**2.2 for i in (0,2,4))

def faces(points,polygons,color):
    v,f,c=batches[part]
    start=len(v)
    v.extend((x,-z,y) for x,y,z in points)
    f.extend(tuple(start+i for i in a) for a in polygons)
    if isinstance(color,str):
        col=rgb(color)
        # Bake slight variation per piece rather than per triangle.
        shade=random.uniform(.92,1.035)
        c.extend([tuple(min(1,t*shade) for t in col)]*len(points))
    else:
        c.extend(color)

def box(p,size,color,tilt=0,roll=0,yaw=0):
    m=Euler((tilt,yaw,roll)).to_matrix()
    x,y,z=[t*.5 for t in size]
    points=[Vector(p)+m@Vector((i*x,j*y,k*z)) for k in sides for i,j in [(-1,-1),(1,-1),(1,1),(-1,1)]]
    faces(points,[(3,2,1,0),(4,5,6,7)]+[(i,(i+1)%4,(i+1)%4+4,i+4) for i in range(4)],color)

def rod(a,b,r,color,n=8,r2=None):
    v=Vector(b)-Vector(a)
    m=v.to_track_quat('Z','Y').to_matrix()
    points=[Vector(p)+m@Vector((k*cos(i*tau/n),k*sin(i*tau/n),0))
            for p,k in [(a,r),(b,r if r2 is None else r2)] for i in range(n)]
    faces(points,[tuple(reversed(range(n))),tuple(range(n,2*n))]+
          [(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)],color)

def band(y,r,w,h,col,n=48):
    for i in range(n):
        t=tau*(i+.5)/n
        box((r*sin(t),y,r*cos(t)),(2*pi*r/n*1.003,h,w),col,yaw=t)

def imported(key):
    source='stadium.shell' if key=='stadium' else key+'.bin'
    data=(work/'reference'/source).read_bytes()
    n,count=struct.unpack_from('II',data)
    if len(data)!=8+24*n+4*count:
        raise ValueError(f'Invalid mesh layout for {key}')
    xyz=list(struct.iter_unpack('fff',data[8:8+12*n]))
    indices=list(struct.iter_unpack('III',data[8+24*n:]))
    colors=[]
    for (x,y,z),(r,g,b) in zip(xyz,struct.iter_unpack('fff',data[8+12*n:8+24*n])):
        # Stone variation and recess shade on the map-derived envelope.
        weight=.975+.024*sin(.7*x+.34*y)*sin(z*.54+y*1.8)
        if key=='azadi':
            if r>.73:
                weight*=.83+.18*min(1,y/18)+.035*sin(z*2.7+y)*cos(x*4.8)
                b*=1.11
            elif b>r*1.4:
                r*=.45; b*=1.32
        if key=='eiffel':
            r*=1.24; g*=1.22; b*=1.15
        colors.append(tuple(min(1,t*weight) for t in (r,g,b)))
    faces(xyz,[f for f in indices if len(set(f))==3],colors)

def tower():
    # Project cap stones onto the same sixteen-sided star as the gallery.
    ring=json.loads((work/'reference/crown.json').read_text())
    for i,(x,z) in enumerate(ring):
        u,v=ring[i-1]
        q=int(sqrt((x-u)**2+(z-v)**2)/.53)+1
        for k in range(q):
            a=(k+.5)/q
            box((u+(x-u)*a,44.63,v+(z-v)*a),(sqrt((x-u)**2+(z-v)**2)/q-.012,.1,.38),'e8dfce',yaw=-atan2(z-v,x-u))
    band(44.095,2.4,.15,.22,'376777',32)
    for i in range(16):
        t=i*tau/16
        for j in range(5):
            def arc(n):
                a=pi*n/10
                return (2.24*sin(t)*cos(a),43.94+.72*sin(a),2.24*cos(t)*cos(a))
            rod(arc(j),arc(j+1),.034,'d0cfc6',5)
    # Highlight the recesses with a finer turquoise and lapis rosette.
    for sx in sides:
        for sz in sides:
            for a in range(16):
                for b in range(-7,8):
                    u=(a+b+1)/16
                    v=(a-b)/16
                    if not (.07<u<.94 and .07<v<.74):continue
                    def vault(u,v):
                        c=1.4*u*u
                        y=(23.5+8*u*u)*sqrt(max(0,((1+c)**2-(v+c)**2)/(1+2*c)))
                        return (sx*u*(7.8+4.2*(1-y/45)**2.7),y-.21,sz*12*v)
                    star=[vault(u,v)]+[vault(u+.032*cos(j*pi/8)*(1 if j%2==0 else .52),v+.032*sin(j*pi/8)*(1 if j%2==0 else .52)) for j in range(16)]
                    faces(star,[(0,j+1,(j+1)%16+1) for j in range(16)],'196780' if a%2 else '2b94a0')

def bowl(distant):
    # The reference has two rings of outward-pointing wedges. Split the seats
    # at each paint boundary so treads and risers carry matching vertex colors.
    # No decals, floating stair strips or extra material slots.
    def seat(t,u,y):
        a,b=abs(sin(t)),abs(cos(t))
        r=53/max(.0001,a)
        if b*r>42.2:r=42.2*b+sqrt(max(0,53**2-(42.2*a)**2))
        return (sin(t)*(r*(1-u)+120*u),y,cos(t)*(r*(1-u)+137*u))

    # Equal arc lengths keep the wedges broad along the straights. Use
    # fewer, larger wedges on the shorter inner ring, as in the aerial view.
    for lo,hi,bottom,top,rows,tip,sectors in [(0,.43,2,15,20,16,24),(.5,1,18,38,28,13,32)]:
        def rim(u,y):
            return [seat(tau*k/128,u,y) for k in range(129)]

        # Preserve every chord of the original 128-segment contour where
        # seating meets the track, concourse and parapet.
        mid=rim((lo+hi)/2,0)
        lengths=[0]
        for a,b in zip(mid,mid[1:]):
            lengths.append(lengths[-1]+dist(a,b))
        knots=[v*sectors/lengths[-1] for v in lengths]

        def point(ring,x):
            i=max(0,min(127,bisect_right(knots,x)-1))
            t=(x-knots[i])/(knots[i+1]-knots[i])
            return tuple(a+(b-a)*t for a,b in zip(ring[i],ring[i+1]))

        def line(row,height):
            ring=rim(lo+(hi-lo)*row/rows,bottom+(top-bottom)*height/rows)
            w=.4375*max(0,1-row/tip)
            cuts=(0,.03,.5-w,.5+w,.97,1)
            for i in range(sectors):
                for left,right in zip(cuts,cuts[1:]):
                    a,b=i+left,i+right
                    edge=[point(ring,a)]
                    if b>a:
                        edge.extend(ring[bisect_right(knots,a+1e-8):bisect_left(knots,b-1e-8)])
                        edge.append(point(ring,b))
                    yield edge

        def strip(a,b,base):
            # Join the two polylines, including the single vertex at a tip.
            colors=['b9b9af',base,'f7efdb',base,'b9b9af']
            for k,(inner,outer) in enumerate(zip(a,b)):
                m,n=len(inner)-1,len(outer)-1
                tris=[]
                i=j=0
                while i<m or j<n:
                    if i==m or (j<n and (j+1)*m<=(i+1)*n):
                        tris.append((i,m+1+j,m+2+j))
                        j+=1
                    else:
                        tris.append((i,m+1+j,i+1))
                        i+=1
                if tris:faces(inner+outer,tris,colors[k%5])

        # Retain exact tip heights on a smooth ramp in the distant mesh.
        levels=[0,tip,rows] if distant else range(rows+1)
        a=list(line(0,0))
        for j,k in zip(levels,levels[1:]):
            b=list(line(k,k))
            base='93948e' if lo==0 else '677076'
            if distant:
                strip(a,b,base)
            else:
                tread=list(line(k,j))
                strip(a,tread,base)
                strip(tread,b,'757b79' if lo==0 else '51595e')
            a=b
        if lo and not distant:
            entry=rim(.518,19.22)
            for i in range(sectors):
                x,y,z=point(entry,i+.5)
                box((x,y,z),(3.1,2.25,1.8),'242c33',yaw=atan2(x,z))
    if distant:return
    for i in range(128):
        a,b=tau*i/128,tau*(i+1)/128
        rod(seat(a,.47,16.26),seat(b,.47,16.26),.072,'cdd4ce',5)
        rod(seat(a,.47,15),seat(a,.47,16.26),.055,'566065',5)

def ironwork():
    for height,width in [(56,70),(115,41),(274,18)]:
        for swap in [False,True]:
            for s in sides:
                def p(x,y,d=0):
                    pt=(x,height+y,s*(width/2+d))
                    return pt[::-1] if swap else pt
                for level in (1.75,2.36):rod(p(-width/2,level),p(width/2,level),.095,'ceaa80')
                for i in range(int(width/2)):
                    x=i*2-width/2+.5
                    rod(p(x,1.35),p(x,2.38),.067,'55453c',5)
                    rod(p(x,-1.36),p(x+1.9,1.36),.105,'9b7255',5)
                for i in range(10):
                    x=-width/2+(i+.5)*width/10
                    rod(p(x,-1.4,-.4),p(x,-4.3,-4.3),.25,'926447')
    for s in sides:
        for swap in [False,True]:
            def arch(t,dy):
                p=(51*t,45-33*t*t+dy,s*(36+14*t*t))
                return p[::-1] if swap else p
            for i in range(-20,20):
                t=i/20
                rod(arch(t,3.54),arch(t+.05,0),.15,'ac8160',5)
                rod(arch(t,0),arch(t,3.54),.12,'bf8f6c',5)

def accents(key):
    if key=='tabiat':
        path=json.loads((work/'reference'/'deck.json').read_text())
        for s in sides:
            for a,b in zip(path,path[1:]):
                def edge(row,h):
                    return (row['x'],row['y']+h,row['z']+s*row['w'])
                rod(edge(a,.86),edge(b,.86),.045,'b2d3bb',5)
                for k in (1,2,3):
                    def bar(h):
                        return tuple(u+(v-u)*k/4 for u,v in zip(edge(a,h),edge(b,h)))
                    rod(bar(.02),bar(1.16),.042,'4b6b5b',5)
    if key=='milad':
        for y,r in [(281.2,31),(288,25.6),(293,22)]:
            band(y,r,.34,.53,'bdc6c4')
            for i in range(48):
                t=tau*i/48
                rod((sin(t)*r,y,cos(t)*r),(sin(t)*(r-1.6),y+2,cos(t)*(r-1.6)),.085,'aeb9be',5)
    if key=='notre':
        for i in range(16):
            t=tau*i/16
            x,y=4.95*sin(t),28+4.95*cos(t)
            for k in range(8):
                def petal(j):
                    return (x+sin(j*pi/4)*.85,y+cos(j*pi/4)*.85,57.58)
                rod(petal(k),petal(k+1),.096,'d4c6a9',5)
    if key=='triomphe':
        for s in sides:
            for i in range(-21,22):
                box((i,43.72,11.86*s),(.61,.48,.36),'e6d6ba')
                box((i,49.12,11.22*s),(.55,.36,.25),'b9a585')
    if key=='sacre':
        for i in range(16):
            t=i*tau/16
            rod((16.47*sin(t),23,16.47*cos(t)-4),(16.47*sin(t),28,16.47*cos(t)-4),.15,'dfd9cf')
    if key=='pyramid':
        for s in sides:
            for swap in [False,True]:
                def corner(i):
                    p=(i*18.34,.15,s*18.34)
                    return (p[2],p[1],p[0]) if swap else p
                rod(corner(1),corner(-1),.16,'798e97')

def shed():
    global part
    rust,red,trim,steel,glass='8e4333','b65c42','d5d1b3','394144','25353a'
    box((0,.06,0),(33.7,.35,21.8),'857e70')
    for s in sides:
        part='gable'+str(s)
        x=s*16.5
        faces([(x,7.63,-10.65),(x,7.63,10.65),(x,10.37,0)],[(0,1,2)],'bcb498')
        for t in sides:
            box((x,3.8,8.2*t),(.38,7.65,4.89),'b3ae94')
            box((x+s*.23,3.8,5.84*t),(.26,7.65,.24),steel)
            box((x+s*.22,3.8,10.43*t),(.28,7.65,.24),steel)
            for i in range(10):
                box((x+s*.204,3.8,(6.14+i*.42)*t),(.08,7.55,.045),'838476')
        box((x,6.99,0),(.4,1.34,11.85),'c6bca3')
        box((x,3.21,0),(.12,6.42,11.61),glass)
        for t in sides:
            box((x+s*.115,3.18,2.88*t),(.1,6.36,5.68),'58686a')
            for j in range(14):box((x+s*.18, .38+.423*j,2.88*t),(.048,.051,5.66),'374548')
        box((x+s*.32,6.42,0),(.69,.17,12.15),steel)
        box((x+s*.25,7.06,0),(.16,.47,21),'dbad4c')
        for i in range(4):box((x+s*.06,8.05+i*.27,0),(.17,.18,4.4-i*.38),steel)
        part='wall'+str(s)
        z=s*10.51
        box((0,3.8,z),(33,7.6,.27),'c5bea7')
        for i in range(-48,49):
            box((i*.34,3.85,z+.143*s),(.046,7.5,.04),'a6a18b')
        for i in range(8):
            x=-14+i*4
            box((x,5.93,z+s*.181),(3.68,1.22,.087),steel)
            for k in range(4):box((x+(k-1.5)*.88,5.96,z+s*.23),(.8,.96,.04),'536468')
        for i in range(-4,5):box((i*4,3.86,z+s*.24),(.22,7.72,.24),'626766')
        box((0,4.7,z+.19*s),(32.94,.45,.083),'e6b24e')
        box((0,.6,z+.21*s),(32.95,1.15,.18),'858070')
        # Positive slope around X drops the outer edge on the +Z side.
        part='roof'+str(s)
        from math import atan
        pitch=s*atan(.25)
        for i in range(17):
            box(((i-8)*2,9,s*5.58),(2, .17,11.5),random.choice([rust,red,'9e503d','ad5540']),pitch)
        for i in range(-34,35):
            box((i*.5,9.12,s*5.58),(.067,.12,11.51),'cf7961',pitch)
        box((0,7.59,s*11.16),(34.18,.34,.19),steel)
        for i in sides:box((i*17.055,9,s*5.58),(.16,.29,11.52),trim,pitch)
    part='roof1'
    rod((-17.15,10.48,0),(17.15,10.48,0),.215,'be6449',10)

def rubble():
    for i in range(65):
        x,z=random.uniform(-15,15),random.uniform(-9,9)
        box((x,.34,z),(random.uniform(2,5.5),.67,random.uniform(1,3)),'53483d',random.uniform(-.22,.22),random.uniform(-.16,.16),random.random()*pi)
    for i in range(34):
        x,z=random.uniform(-15,15),random.uniform(-10,10)
        box((x,.94,z),(3.8,.14,4.2),random.choice(['783c2b','423632','867660','443932']),random.uniform(-.65,.65),random.uniform(-.34,.34),random.random()*pi)
    for i in range(-4,5):
        for s in sides:
            h=random.uniform(.8,3.4)
            box((4*i,h*.5,s*10.4),(.25,h,.25),'3a3835',random.uniform(-.65,.65))
            box((4*i,1.3,s*6),(.27,.18,8.6),'3a3936',s*.21,yaw=random.uniform(-.54,.54))

def tank(wreck=False):
    global part
    paint,sand,light,trim,black=('524a3d','433f36','635144','302e29','211f1c') if wreck else ('a39062','b9a171','cfba8b','484437','282925')
    box((0,1.51,0),(7.98,1.62,3.68),paint)
    box((3.86,1.78,0),(1.05,.59,3.93),sand,roll=-.62)
    box((0,2.29,0),(8.33,.29,4.95),sand)
    for s in sides:
        z=s*2.08
        box((0,.88,z),(7.41,1.49,.95),black)
        for x in (-3.49,3.49):rod((x,.91,z-.49),(x,.91,z+.49),.824,black,20)
        for i in range(30):
            for y in (.11,1.66):
                box(((i-14.5)*.246,y,z),(.218,.136,1.04),trim)
        for i in range(-3,4):
            x=i*1.155
            for r,offset,col in [(.57,.53,black),(.459,.56,paint),(.34,.586,trim),(.255,.607,sand),(.129,.625,trim)]:
                rod((x,.83,z+s*(offset-.052)),(x,.83,z+s*offset),r,col,16)
            if wreck and i%3==0:continue
            box((x,1.87,z+s*.46),(1.1,.69,.19),paint if i%2 else sand)
            box((x,2.18,z+s*.57),(.94,.06,.07),light)
            for t in sides:rod((x+.4*t,2,z+s*.54),(x+.4*t,2,z+s*.595),.05,trim)
        box((-.08,2.36,z),(8.67,.135,1.15),light)
        rod((4.08,2.12,s*1.55),(4.27,2.12,s*1.55),.15,trim)
        rod((4.27,2.12,s*1.55),(4.3,2.12,s*1.55),.11,light)
    for j in range(12):box((-3.91+j*.145,2.45,0),(.092,.055,2.75),trim)
    if not wreck:
        # A separate strip of tread shoes along each return run.
        part='treads'
        for s in sides:
            for i in range(-14,15):
                box((i*.246,.243,s*2.613),(.16,.18,.062),sand)
    part='turret'
    rod((0,2.36,0),(0,2.62,0),1.81,trim,24)
    rod((0,2.62,0),(.06,3.56,0),2.02,paint,12,1.46)
    for s in sides:
        box((-.38,3.04,s*1.706),(2.6,.69,.44),sand,tilt=.34*s)
        for i in range(5):box((i*.45-1.31,3.04,s*1.948),(.391,.62,.109),light,tilt=.34*s)
        rod((-.45,3.51,s*.65),(-.45,3.69,s*.65),.537,trim,16)
        rod((-.45,3.68,s*.65),(-.45,3.78,s*.65),.49,paint,16)
        box((-.84,3.82,s*.63),(.25,.15,.46),black)
    box((-1.87,3.02,0),(1.1,.91,2.68),sand)
    for j in range(9):box((-2.45,3.02,(j-4)*.31),(.08,.84,.057),trim)
    box((1.68,3.11,0),(.92,.9,1.12),paint)
    for a,b,r,col in [(2,2.84,.32,trim),(2.78,6.28,.157,paint),(3.59,4.27,.214,sand),(6.13,6.53,.215,trim),(6.53,6.54,.14,black)]:
        rod((a,3.02+.061*a,0),(b,3.02+.061*b,0),r,col,16)
    if wreck:
        v=batches[part][0]
        for j,(x,z,y) in enumerate(v):v[j]=(x-.52,z+.59,y-.24-.28*x)
    else:
        rod((-1.86,3.33,-.77),(-2.01,4.79,-.79),.022,trim,6)
        box((.52,3.59,.05),(.39,.074,2.09),'d89130')

def save(name,distant=False):
    global part
    bpy.ops.wm.read_factory_settings(use_empty=True)
    batches.clear()
    random.seed(72)
    part='base'
    if name=='shed':shed()
    elif name=='rubble':rubble()
    elif name in ['armor','wreck']:tank(name=='wreck')
    else:
        imported(name)
        if name=='azadi':tower()
        elif name=='stadium':bowl(distant)
        elif name=='eiffel':ironwork()
        else:accents(name)
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    attr=m.node_tree.nodes.new('ShaderNodeVertexColor')
    attr.layer_name='Paint'
    p=m.node_tree.nodes.get('Principled BSDF').inputs
    m.node_tree.links.new(attr.outputs[0],p['Base Color'])
    p['Metallic'].default_value=.37 if name in ['armor','shed','eiffel'] else .07
    p['Roughness'].default_value=.18 if name=='pyramid' else .58
    for key,(verts,polys,colors) in batches.items():
        geo=bpy.data.meshes.new(key)
        geo.from_pydata(verts,[],polys)
        geo.materials.append(m)
        layer=geo.color_attributes.new(name='Paint',type='BYTE_COLOR',domain='POINT')
        layer.data.foreach_set('color',[a for col in colors for a in (*col,1)])
        geo.update()
        obj=bpy.data.objects.new(key,geo)
        bpy.context.collection.objects.link(obj)
    bpy.context.preferences.filepaths.save_version=0
    def export(suffix):
        bpy.ops.export_scene.gltf(filepath=str(out/(name+suffix+'.glb')),export_format='GLB',export_animations=False,export_apply=True,export_yup=True)
    if distant:
        export('-far')
        return
    bpy.ops.wm.save_as_mainfile(filepath=str(work/'models'/(name+'.blend')))
    export('')
    if name=='stadium':
        save(name,distant=True)
        return
    if name not in ['shed','rubble','armor','wreck']:
        for obj in bpy.context.scene.objects:
            mod=obj.modifiers.new('Skyline','DECIMATE')
            mod.ratio=.26 if len(obj.data.polygons)>9000 else .58
        export('-far')

for name in (sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []) or 'azadi stadium eiffel milad tabiat triomphe notre sacre pyramid shed armor wreck rubble'.split():
    save(name)
