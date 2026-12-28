"""Generate Sirocco Bay, a fictional double-hull crude carrier, in metres.

From the project root run blender --background --python scripts/maritime/tanker.py
The editable study uses +X forward, +Z up and Z=0 at the loaded waterline.
"""
from pathlib import Path
from math import sin, cos, pi, tau, radians, atan2
import bpy
from mathutils import Vector

output = Path(__file__).resolve().parents[2] / "note/adhafra/m5/tanker"
output.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.name = "SIROCCO BAY | Crude oil carrier"
scene.unit_settings.system = "METRIC"
scene.render.engine = "CYCLES"
bpy.context.preferences.filepaths.save_version = 0


def finish(name, hexcolor, metal=0, rough=.58, patina=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bs = m.node_tree.nodes.get("Principled BSDF")
    rgb = [(v/255)**2.2 for v in bytes.fromhex(hexcolor)]
    m.diffuse_color = (*rgb, 1)
    bs.inputs["Base Color"].default_value = (*rgb, 1)
    bs.inputs["Metallic"].default_value = metal
    bs.inputs["Roughness"].default_value = rough
    if patina:
        nodes, links = m.node_tree.nodes, m.node_tree.links
        coord = nodes.new("ShaderNodeTexCoord")
        coord.location = (-900, 200)
        noise = nodes.new("ShaderNodeTexNoise")
        noise.location = (-670, 200)
        noise.inputs["Scale"].default_value = .27
        noise.inputs["Detail"].default_value = 5
        noise.inputs["Roughness"].default_value = .73
        links.new(coord.outputs["Object"], noise.inputs["Vector"])
        ramp = nodes.new("ShaderNodeValToRGB")
        ramp.location = (-440, 200)
        for e, value, factor in zip(ramp.color_ramp.elements, (.24,.73), (.48,1.22)):
            e.position = value
            e.color = (*(v*factor for v in rgb), 1)
        links.new(noise.outputs["Fac"], ramp.inputs[0])
        links.new(ramp.outputs[0], bs.inputs["Base Color"])
    return m


shell = finish("Weathered graphite blue", "25323A", .15, .55, True)
boot = finish("Boot topping", "161F25")
red = finish("Antifouling", "A2392A", .18, .64, True)
deck = finish("Red oxide non-skid", "BE5036", .12, .68, True)
earth = finish("Red primer", "863526", .22)
ivory = finish("Marine white", "F0EDE2")
ochre = finish("Handling gear", "F4BA38", .17)
orange = finish("Rescue orange", "FF5C0D")
black = finish("Rubber", "152027")
slate = finish("Steel grating", "526366", .23)
teal = finish("Deck green", "276859")
white = finish("Deck markings", "FFF8DF")
inox = finish("Aluminium", "C5CDC8", .45, .41)
glass = finish("Smoked glass", "153948", .46, .22)
sand = finish("Lagging", "D6BA87", .22)
brass = finish("Bronze", "AE793D", .67)
nav = finish("Starboard", "1FAF87")
signal = finish("Port", "D62116")


def section(name):
    global collection
    collection = bpy.data.collections.new(name)
    scene.collection.children.link(collection)


V, F, M, S = [], [], [], []


def part(name):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(V, [], F)
    mats = list(dict.fromkeys(M))
    for m in mats:
        mesh.materials.append(m)
    mesh.polygons.foreach_set('material_index', [mats.index(m) for m in M])
    mesh.polygons.foreach_set('use_smooth', S)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    for arr in (V, F, M, S):
        arr.clear()
    return obj


def face(m, points, smooth=False):
    F.append(points)
    M.append(m)
    S.append(smooth)


def loft(m, rings, smooth=False):
    # Rings run anticlockwise when seen from the last station.
    n, start = len(rings[0]), len(V)
    for r in rings:
        V.extend(r)
    face(m, tuple(reversed(range(start, start+n))))
    for step in range(len(rings)-1):
        for j in range(n):
            a = start + step*n + j
            b = start + step*n + (j+1)%n
            face(m, (a,b,b+n,a+n), smooth)
    face(m, tuple(range(len(V)-n,len(V))))


def box(m,x,y,z,l,w,h):
    loft(m,[[(x+dx*l/2, y+dy*w/2, z+dz*h/2)
             for dx,dy in ((-1,-1),(1,-1),(1,1),(-1,1))] for dz in (-1,1)])


def rod(m, a, b, r, n=8, end=None):
    a,b = Vector(a),Vector(b)
    axis = (b-a).normalized()
    u = axis.orthogonal().normalized()
    v = axis.cross(u)
    unit = [u*cos(i*tau/n)+v*sin(i*tau/n) for i in range(n)]
    loft(m,[[p+vec*k for vec in unit] for p,k in ((a,r),(b,end or r))],True)


def post(m,x,y,z,h,r,n=10,end=None):
    rod(m,(x,y,z),(x,y,z+h),r,n,end)


def pipe(m,pts,r,n=10):
    for a,b in zip(pts,pts[1:]):
        rod(m,a,b,r,n)


def ring(m,x,y,z,r,width,n=20):
    points=[(x+r*cos(tau*i/n),y+r*sin(tau*i/n),z) for i in range(n)]
    pipe(m,points+[points[0]],width,6)


def rail(a,b,m=ivory):
    a,b = Vector(a), Vector(b)
    count = max(1, round((b-a).length/2.7))
    for i in range(count+1):
        p = a.lerp(b, i/count)
        rod(m,p,p+Vector((0,0,1.08)),.045,5)
    for z in (.52,1.04):
        delta = Vector((0,0,z))
        rod(m,a+delta,b+delta,.045,5)


def paint(text,p,size,m,heading=0,vertical=True):
    data = bpy.data.curves.new(text, "FONT")
    data.body = text
    data.align_x = "CENTER"
    data.align_y = "CENTER"
    data.size = size
    data.space_character = 1.12
    data.extrude = .012
    obj = bpy.data.objects.new(text,data)
    obj.location = p
    obj.rotation_euler = (pi/2 if vertical else 0,0,heading)
    data.materials.append(m)
    collection.objects.link(obj)
    return obj


section("01  Hull and tank deck")
D = 10.4
# Transom, parallel body, shoulders and flared stem.
stations = [(-165,18),(-163,20.8),(-160,22.4),(-155,24.3),(-145,27),
            (-135,28.8),(-125,29.7),(-114,30),(99,30),(109,29.6),
            (119,28.5),(129,26.35),(137,23.5),(144,20.1),(150,16),
            (155,12.1),(159,8.2),(162,4.7),(164,2.1),(165,.38)]


def sheer(x):
    return 3.2*(max(0,x-114)/51)**2


def width(x):
    for (a,u),(b,v) in zip(stations,stations[1:]):
        if a <= x <= b:
            return u+(v-u)*(x-a)/(b-a)
    raise ValueError(x)


# The stern tucks in over the propeller. A bulb extends under the bow.
levels=[(-19,.70,31,-12),(-18,.85,30,-5),(-15,.97,26,-2),(-10,1,18,-2),
        (-6,1,13,-5),(-3,1,8,-8),(1.6,1,2,-6),(2.05,1,1.6,-5.7),
        (D,1,0,0)]
rows=[]
perimeter=[(x,-w) for x,w in stations]+list(reversed(stations))
for h,scale,a,b in levels:
    row=[]
    for x,y in perimeter:
        fore=max(0,(x-111)/54)
        aft=max(0,(-x-110)/55)
        row.append(len(V))
        V.append((x+a*aft**1.65+b*fore**2,
                  y*scale*(1-aft**2*min(1,max(0,(4-h)/13))*.88),
                  h+sheer(x)*max(0,h/D)))
    rows.append(row)
face(red,tuple(reversed(rows[0])))
for j,(lo,hi) in enumerate(zip(rows,rows[1:])):
    for i in range(len(lo)):
        face(shell if j==7 else boot if j==6 else red,
             (lo[i-1],lo[i],hi[i],hi[i-1]),True)
for i in range(1,len(stations)):
    row=rows[-1]
    face(deck,(row[i-1],row[i],row[-1-i],row[-i]))
part("Sirocco Bay | moulded shell")
# Shaft, screw, rudder and skeg
rod(red,(-149,0,-12),(-125,0,-12),1.2,16,2.5)
rod(brass,(-151,0,-12),(-148,0,-12),.65,14,1.4)
for i in range(5):
    t = i*tau/5
    rod(brass,(-149,0,-12),(-149.4,4.6*sin(t),-12+4.6*cos(t)),.54,8,.95)
box(red,-154.8,0,-12,5.3,1.4,12.5)
part("Stern gear")
for s in (-1,1):
    for (x,y),(xx,yy) in zip(stations,stations[1:]):
        a,b = (x,s*y,D+sheer(x)),(xx,s*yy,D+sheer(xx))
        rod(earth,a,b,.16,6)
        if x>126 or x<-152:
            upper = Vector((0,0,1.17))
            loft(shell,[[Vector(a)+upper*t+Vector((0,j*s*.26,0)) for t,j in
                         ((0,0),(1,0),(1,1),(0,1))][::s] for a in (a,b)])
            rod(ivory,Vector(a)+upper,Vector(b)+upper,.086)
        else:
            rail(a,b)
    # Plimsoll and tug station marks.
    yaw = 0 if s<0 else pi
    for x in (-107,-60,60,98):
        paint("TUG",(x,30.04*s,6.6),1.13,ivory,yaw)
        box(ivory,x,30.04*s,5.3,.24,.055,1.6)
    for x in (-112,97):
        for i in range(13):
            box(white,x,30.035*s,.24+i*.37,.39 if i%2 else .8,.044,.11)
    for i in range(7):
        box(white,2.1,30.036*s,2.8+i*.27,.9,.03,.09)
    box(white,0,30.035*s,3.55,3,.04,.12)
    box(white,1.67,30.035*s,3.55,.09,.04,1.85)
    for i in range(20):
        rod(white,(.76*cos(tau*i/20),30.04*s,3.55+.76*sin(tau*i/20)),
            (.76*cos(tau*(i+1)/20),30.04*s,3.55+.76*sin(tau*(i+1)/20)),.07)
    # Name on the curving bow, positioned one letter at a time.
    for i,c in enumerate("SIROCCO BAY"):
        if c==" ":
            continue
        x=126.5-s*(-9.32,-7.95,-6.49,-4.49,-2.39,-.30,1.81,3.3,5.51,7.53,9.45)[i]
        w=width(x+.3)
        angle=atan2(s*(width(x+1)-width(x-1)),2)
        paint(c,(x,s*(w+.15),8+sheer(x)),2.55,ivory,angle+yaw)
    rod(black,(151,s*12,8),(153,s*15.3,8.4),1.4,16)
    rod(slate,(152,s*15,9),(153,s*15,5.6),.42)
    rod(slate,(151,s*15,6),(155,s*15,6),.5)
for name,height,size in (("SIROCCO BAY",8.95,2.22),("MUSCAT",6.4,1.32)):
    x = -165 + (D-height)*1.6/(D-2.05)
    text = paint(name,(x-.034,0,height),size,white,-pi/2)
    text.rotation_euler.x = pi/2 + atan2(1.6,D-2.05)
rail((-165,-18,D),(-165,18,D))
part("Freeboard marks, anchors and gunwales")

section("02  Cargo pipes and access")
# Elevated access spine above parallel expansion lines.
for x in range(-98,124,6):
    for y in (-7.7,7.7,-1.35,1.35):
        box(earth,x,y,D+.62,.33,.32,1.24)
    box(earth,x,0,D+1.12,.33,15.7,.3)
for i in range(-1,2):
    xs = [-98, -24, 50, 124]
    x = xs[i+1]+37
    for s in (-1,1):
        a,b = x-37,x+37
        if i==1:
            rail((121.5,s*1.1,D+4),(124,s*1.1,D+4),ochre)
            b = 119.5
        elif i==-1:
            a = -96
        rail((a,s*1.1,D+4),(b,s*1.1,D+4),ochre)
    box(slate,x,0,D+3.89,74,2.4,.22)
    for dx in range(-36,37,8):
        for s in (-1,1):
            box(earth,x+dx,s*1.12,D+1.94,.18,.18,3.88)
            rod(earth,(x+dx,s*1.2,D+2.6),(x+dx+2,s*1.2,D+3.8),.085)
part("Raised catwalk and bearers")
for s in (-1,1):
    for i,(y,r,m) in enumerate(((2,.43,ivory),(3.3,.52,inox),(4.65,.43,sand),
                                 (5.8,.32,ivory),(6.7,.23,ochre),(7.35,.2,inox))):
        y*=s
        z=D+1.27+r
        x1,x2=-97+i*1.7,118-i*1.7
        pts=[(x1,y,D),(x1,y,z-.43),(x1+.43,y,z)]
        for x in (-68,-36,38,72):
            xx=x+i*.65
            pts.extend([(xx,y,z),(xx+.56,y,z+.85),(xx+2.3,y,z+.85),(xx+2.86,y,z)])
        pts.extend([(x2-.45,y,z),(x2,y,z-.45),(x2,y,D)])
        pipe(m,pts,r)
        for x in range(-82,105,14):
            rod(earth if i==0 else slate,(x,y,z),(x+.16,y,z),r*1.21)
        part("Cargo trunk %s %d" % ("port" if s>0 else "starboard",i+1))


def valve(x,y,z):
    post(slate,x,y,z,.94,.18)
    ring(ochre,x,y,z+.92,.54,.07,12)
    rod(ochre,(x-.54,y,z+.92),(x+.54,y,z+.92),.07)
    rod(ochre,(x,y-.54,z+.92),(x,y+.54,z+.92),.07)


for i,x in enumerate((-83,-50,-17,20,53,86,111)):
    z=D+sheer(x)
    for s in (-1,1):
        side=1 if s>0 else -1
        for dx,y,r in ((0,11,1.18),(5,22,.95),(-4,22,.84)):
            post(earth,x+dx,s*y,z,.86,r,16)
            post(slate,x+dx,s*y,z+.86,.16,r*1.09,16)
            post(sand,x+dx,s*y,z+1.02,.08,r*.78,16)
        for j in range(3):
            xx=x-3+j*1.37
            zz=z+3.08
            pipe([ivory,inox,sand][j],
                 [(xx,s*(3.25+j*1.38),z+1.6),(xx,s*(3.25+j*1.38),zz-.32),
                  (xx,s*(3.65+j*1.38),zz),(xx,s*9,zz),(xx,s*10,z+1.75),
                  (xx,s*(16+j*1.5),z+1.75),(xx,s*(16.45+j*1.5),z+1.3),
                  (xx,s*(16.45+j*1.5),z)],.29 if j!=2 else .21)
            valve(xx,s*13,z+1.75)
        # Breather and water monitor.
        post(ivory,x+3.3,side*9,z,5.1,.37)
        post(slate,x+3.3,side*9,z+5.1,.38,.65)
        post(ochre,x+3.3,side*9,z+5.48,.46,.54,10,.23)
        post(red,x,s*28,z,1.65,.16)
        rod(red,(x,s*28,z+1.65),(x+1,s*27.4,z+2),.2)
        box(white,x,s*24.6,z+.036,30,.14,.044)
        box(earth,x+7,s*9,z+.5,1.3,1.7,1)
    part(f"Tank group {i+1:02} | vent, pump and hatches")
for s in (-1,1):
    box(slate,0,s*21,D+.88,17,17,.36)
    for dx in (-7,0,7):
        box(earth,dx,s*21,D+.4,.38,16,.8)
    for i in range(8):
        x=-6.5+1.82*i
        z=D+3.8
        pipe(ivory if i%2 else sand,
             [(x,s*(2+1.35*(i%4)),D+1.7),(x,s*(2+1.35*(i%4)),z-.49),
              (x,s*(2.5+1.35*(i%4)),z),(x,s*11,z),
              (x,s*13,D+2.3),(x,s*29.84,D+2.3)],.48)
        valve(x,s*25,D+2.3)
        for y in (16,26,29.3):
            rod(slate,(x,y*s,D+2.3),(x,(y+.27)*s,D+2.3),.65,14)
        rod(earth,(x,s*29.84,D+2.3),(x,s*29.92,D+2.3),.38)
    for y in (16,27):
        box(earth,0,s*y,D+1.42,15,.36,.78)
    # Twin loading hose cranes.
    x,y=-11.5,s*20
    post(ochre,x,y,D,6,1.47,18)
    post(slate,x,y,D+6,.45,1.6,18)
    box(ochre,x,y,D+8,4,3.3,3.5)
    box(ivory,x,y+s*1.95,D+8.8,2,1.23,2)
    box(glass,x,y+s*1.95,D+9.13,2.13,1.3,.84)
    box(ochre,x-1,y,D+11.5,1.3,.84,4.7)
    tip=(x+19,y,D+11.1)
    rod(ochre,(x,y,D+8.77),tip,1,8,.52)
    for offset in (-.32,.32):
        rod(black,(x-1,y+offset,D+13.8),tip,.054)
    rod(black,tip,(x+19,y,D+6.6),.065)
    box(ochre,x+19,y,D+6.4,.66,.5,.75)
    part("Manifold and derrick | "+("port" if s>0 else "starboard"))

# Clear emergency winching circle on the port side.
post(teal,69,17,D+.01,.055,8.52,64)
ring(white,69,17,D+.076,7.83,.17,64)
paint("H",(69,17,D+.087),10,ochre,0,False)
part("Emergency winching area")

# Long fire mains with isolation valves and clamps in the outboard alleys.
for s in (-1,1):
    y = s*26.25
    for start,stop in ((-131,-9),(9,117)):
        z=D+.87
        pipe(earth,[(start,y,D),(start,y,z),(stop,y,z),(stop,y,D)],.2)
        rod(sand,(start,y+s*.52,z),(stop,y+s*.52,z),.14)
        for x in range(start+2,stop,5):
            box(earth,x,y+s*.23,D+.38,.25,1.03,.76)
            rod(black,(x,y,z),(x+.11,y,z),.25)
        for x in range(start+7,stop,28):
            box(signal,x,y,D+1.23,.7,.64,1.1)
            box(white,x,y,D+1.79,.74,.72,.084)
            box(white,x,y,D+1.37,.72,.69,.1)
    # Guard the breakwater and aft end of the pipe rack.
    for x in (-99,123):
        box(earth,x,s*12,D+1.12,.25,22,2.21)
        for j in range(2,23,2):
            rod(earth,(x-1.6,s*j,D),(x,s*j,D+2.17),.16)
        rod(white,(x,s,D+2.25),(x,s*23,D+2.25),.061)
    for x in (-97,120.5):
        box(slate,x,5*s,D+3.89,1.95,9.4,.22)
        box(earth,x,9.4*s,D+1.95,.26,.26,3.9)
        for dx in (-.86,.86):
            rail((x+dx,1.17*s,D+4),(x+dx,8.35*s,D+4))
        for i in range(12):
            xx = x+(-1 if x>0 else 1)*i*.4
            box(slate,xx,9.3*s,D+4-.326*i,.48,1.7,.1)
        rod(ochre,(x,10.1*s,D+5),(xx,10.1*s,D+1.41),.065)
        rod(earth,(x,10.1*s,D+3.91),(xx,10.1*s,D+.31),.088)
        for dx in (0,2.2,4.4):
            post(ochre,x+(-1 if x>0 else 1)*dx,10.1*s,D+3.92-.815*dx,1.13,.052)
    part("Fire main and breakwaters")

section("03  Aft accommodation")
box(ivory,-119,0,D+1.79,37,35,3.58)
box(teal,-119,0,D+3.64,37.6,35.6,.18)
for i in range(5):
    x,y,z=-117-i*.4,15-i*.6,D+3.73+i*3.18
    box(ivory,x,0,z+1.51,20,2*y,3.02)
    box(teal,x,0,z+3.04,21.6,2*y+2.6,.18)
    box(ivory,x,0,z+2.91,21.72,2*y+2.72,.22)
    for s in (-1,1):
        for j in range(7):
            box(glass,x-8+2.66*j,s*(y+.032),z+1.62,1.08,.12,1.22)
        box(slate,x-8.8,s*(y+.04),z+1.04,.8,.14,2)
        rail((x-10.7,s*(y+1.23),z+3.15),(x+10.7,s*(y+1.23),z+3.15))
        for dx in (-10,-5,0,5,10):
            post(ivory,x+dx,s*(y+.92),z,3.04,.09)
        for j in range(-4,5):
            if s==1 and i in (0,1):
                continue
            box(glass,x+s*10,j*2.52,z+1.54,.135,1.19,1.12)
        rail((x+s*10.74,-y-1.23,z+3.14),(x+s*10.74,y+1.23,z+3.14))
    part(f"Accommodation | deck {i+1}")
paint("NO SMOKING",(-106.94,0,D+5.25),2.26,signal,pi/2)
paint("SAFETY FIRST",(-107.34,0,D+8.41),1.81,teal,pi/2)
for s in (-1,1):
    # External stairs and lifeboat falls
    for i in range(4):
        for xx in (-121.8,-114.7):
            box(teal,xx,s*(16.45-i*.6),D+6.84+3.18*i,2,2.95,.16)
            rod(ivory,(xx,s*(15-i*.6),D+5.25+3.18*i),
                (xx,s*(17.82-i*.6),D+6.77+3.18*i),.09)
            rail((xx-1,s*(17.87-i*.6),D+6.91+3.18*i),
                 (xx+1,s*(17.87-i*.6),D+6.91+3.18*i))
        for j in range(12):
            xx=-121+(.5*j if i%2 else 5.5-.5*j)
            box(slate,xx,s*(17-i*.6),D+3.84+3.18*i+.265*j,.63,1.31,.1)
        for a,b in ((-121,-115.5),) if i%2 else ((-115.5,-121),):
            for dz in (0,1):
                rod(ivory,(a,s*(17.55-i*.6),D+3.84+3.18*i+dz),
                    (b,s*(17.55-i*.6),D+6.78+3.18*i+dz),.072)
    x,y,z=-122,s*21,D+4.5
    loft(orange,[[(x+dx,y+w*cos(i*tau/12),z+h*sin(i*tau/12))
                  for i in range(12)] for dx,w,h in
                 ((-5,1.2,.84),(-3.5,1.75,1.51),(2.36,1.75,1.51),
                  (4.39,1.16,.9),(5,.33,.32))])
    box(orange,x-1,y,z+1.36,2.4,2.3,1.27)
    box(glass,x-1,y,z+1.54,2.42,2.36,.56)
    rod(white,(x-4,y+s*1.72,z),(x+3,y+s*1.72,z),.114)
    for dx in (-3.5,3.5):
        pipe(ivory,[(x+dx,s*18,D),(x+dx,s*18,z+1.3),
                    (x+dx,y,z+3.4)],.33)
        post(black,x+dx,y,z+.92,2.5,.055)
    part("Lifeboat, davits and exterior stairs")
# Projecting wheelhouse on top of wide bridge wings
z=D+19.63
box(ivory,-115,0,z,9,58,.65)
box(teal,-115,0,z+.34,9,57.94,.09)
for s in (-1,1):
    for x in (-117,-112):
        rod(ivory,(x,s*11,z-8.5),(x,s*26,z-.21),.34)
    for x in (-119.35,-110.65):
        rail((x,s*15,z+.35),(x,s*28.76,z+.35))
    box(ivory,-113,28.22*s,z+.86,5,1.48,1.28)
    box(nav if s<0 else signal,-111,28.92*s,z+1.24,1.4,.29,.45)
    post(slate,-114,27*s,z+.4,2,.19)
    post(white,-114,27*s,z+2.4,.4,.42)
box(ivory,-116,0,z+1.07,14,30,1.56)
box(glass,-116,0,z+2.64,14.4,30.5,1.82)
for s in (-1,1):
    for i in range(-8,9):
        box(ivory,-116+s*7.23,i*1.82,z+2.64,.15,.13,1.84)
    for i in range(-4,5):
        box(ivory,-116+i*1.77,s*15.25,z+2.64,.11,.15,1.84)
box(ivory,-116,0,z+3.76,15.7,31.9,.54)
box(teal,-116,0,z+4.08,15.41,31.4,.12)
for s in (-1,1):
    rail((-123.5,s*15.36,z+4.14),(-108.5,s*15.36,z+4.14))
    rail((-116+s*7.54,-15.36,z+4.14),(-116+s*7.54,15.36,z+4.14))
part("Navigation bridge and wings")


def mast(x,z,height):
    post(ivory,x,0,z,height,.49,10,.14)
    for s in (-1,1):
        rod(ivory,(x-2,s*2.14,z),(x,0,z+height*.63),.18)
    for frac,half in ((.42,4.2),(.74,3.1)):
        level=z+frac*height
        box(ivory,x,0,level,1.23,half*2,.24)
        for s in (-1,1):
            rod(black,(x,0,z+height),(x,s*half,level),.03)
            post(ochre,x,s*(half-.13),level,.63,.1)
    post(white,x,0,z+height,.47,.3)


mast(-118,z+4.12,15.3)
for s in (-1,1):
    x,y=-119,s*9
    post(white,x,y,z+4.12,2.6,.24)
    post(ivory,x,y,z+6.66,.48,1.28)
    post(ivory,x,y,z+7.13,1,1.22,18,.84)
    post(ivory,x,y,z+8.11,.26,.88,18,.35)
    for dx in range(3):
        post(black,-121+dx*3,s*13,z+4.11,4+dx,.065)
    post(ivory,-111,s*5,z+4.11,2.4,.33)
    box(white,-111,s*5,z+6.56,.55,4.4,.37)
part("Radar arrays, main mast and SatCom")
# Funnel with a white lozenge in the teal stripe
box(ivory,-137,0,D+5,9,11,10)
for h,t,m in ((10,7,ochre),(17,5,teal),(22,2,black)):
    box(m,-137,0,D+h+t/2,8.5,8,t)
for s in (-1,1):
    paint("S",(-137,s*4.04,D+19.55),4.76,white,0 if s<0 else pi)
    for j in range(5):
        box(slate,-137,s*5.53,D+6+j*.61,6.6,.09,.3)
    post(black,-138,s*1.59,D+24,2.3,1.17,16)
    post(black,-135,s*1.42,D+24,1.6,.72,12)
for x in (-146,-151):
    box(ivory,x,0,D+2.4,4.7,15,4.8)
    for y in range(-6,7,3):
        box(slate,x,y,D+5,3.6,2.4,.64)
part("Exhaust casing, uptake and intakes")

section("04  Mooring stations")
mast(144,D+sheer(144),14.7)
for s in (-1,1):
    rod(black,(144,0,D+sheer(144)+12.5),(135,s*9,D+sheer(135)),.045)
    for x,y in ((133,8),(142,9),(149,5),(-150,13),(-159,6)):
        y*=s
        z=D+sheer(x)
        box(earth,x,y,z+.28,5.3,6,.83)
        rod(slate,(x,y-2.8,z+1.81),(x,y+2.8,z+1.81),1.05,16)
        for dy in (-2.72,-.55,.55,2.72):
            rod(ochre,(x,y+dy-.13,z+1.81),(x,y+dy+.13,z+1.81),1.41,16)
        for dy in (-1.71,1.71):
            rod(sand,(x,y+dy-.85,z+1.81),(x,y+dy+.85,z+1.81),1.15,16)
    pipe(black,[(142,s*9,D+2.61),(150,s*11,D+2.91),(153,s*13,D+2.21)],.24)
    for x in (-159,-146,-137,-123,-94,-54,-16,14,58,102,126,139,152):
        y=s*(width(x)-2)
        z=D+sheer(x)
        box(slate,x,y,z+.14,2.92,1.3,.32)
        for xx in (x-.72,x+.72):
            post(black,xx,y,z+.3,1.14,.42)
            post(ochre,xx,y,z+1.44,.14,.53)
    for x in (-154,-137,-122,-102,125,133,145):
        y=s*(width(x)-5)
        z=D+sheer(x)
        post(earth,x,y,z,1.38,.66)
        post(white,x,y,z+1.36,.28,.84)
post(white,159,0,D+sheer(159),6,.129)
post(white,-162,0,D,8,.135)
part("Windlasses, mooring winches, bollards and foremast")
scene['design'] = 'Sirocco Bay | 330 m × 60 m | Z0 waterline | bow +X'
for area in bpy.context.screen.areas:
    if area.type == "VIEW_3D":
        area.spaces.active.region_3d.view_distance = 332
        area.spaces.active.region_3d.view_location = (0,0,7)
        area.spaces.active.shading.color_type = "MATERIAL"
        area.spaces.active.clip_end = 3000
print("Sirocco Bay",len(scene.objects),"objects")
bpy.ops.wm.save_as_mainfile(filepath=str(output/"tanker.blend"), compress=True)
