"""Generate Solaire, an original 300 m loaded container ship for design review.

Run from the root with blender -b --factory-startup -P scripts/maritime/container.py
Dimensions in metres. +X forward, +Y port, Z=0 at design waterline.
"""
import bmesh
import bpy
import random
from math import cos, sin, tau, pi
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / 'note/adhafra/m5/container'
OUT.mkdir(exist_ok=True, parents=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.name = "Solaire"
scene.unit_settings.system = 'METRIC'
rng = random.Random(4809)
SIDES = (-1, 1)
paints = {}


def paint(name, hex_rgb, rough=0.56, metal=0.08, streaks=False):
    m = paints[name] = bpy.data.materials.new(name)
    if not m.node_tree:
        m.use_nodes = True
    tree = m.node_tree
    p = tree.nodes.get("Principled BSDF")
    rgb = [(v / 255.0) ** 2.2 for v in bytes.fromhex(hex_rgb)]
    m.diffuse_color = p.inputs['Base Color'].default_value = (*rgb, 1)
    p.inputs['Metallic'].default_value = metal
    p.inputs['Roughness'].default_value = rough
    if streaks:
        def node(kind, x):
            n = tree.nodes.new("ShaderNode" + kind)
            n.location = (x, 250)
            return n

        coords = node("TexCoord", -1300)
        stretch = node("VectorMath", -1100)
        stretch.operation = 'MULTIPLY'
        stretch.inputs[1].default_value = (1.3, 1.3, .11)
        noise = node("TexNoise", -870)
        noise.inputs['Scale'].default_value = 1.8
        noise.inputs['Detail'].default_value = 5
        tint = node("ValToRGB", -620)
        for k, (v, f) in enumerate(((.25, .48), (.70, 1.36))):
            element = tint.color_ramp.elements[k]
            element.position = v
            element.color = (*[min(1.0, c*f) for c in rgb], 1)
        tree.links.new(coords.outputs['Object'], stretch.inputs[0])
        tree.links.new(stretch.outputs[0], noise.inputs['Vector'])
        tree.links.new(noise.outputs['Fac'], tint.inputs['Fac'])
        tree.links.new(tint.outputs[0], p.inputs['Base Color'])


paint('Biscay', '103453', streaks=True)
paint('Wave', '1DB2B6')
paint('Oxide', '9c3630', streaks=True)
paint('Boot', '222835', streaks=True)
paint('Pale', 'd4d7cf', streaks=True)
paint('White', 'f4f4e8')
paint('Deck', '426465', streaks=True)
paint('Seal', '121e29')
paint('Glazing', '234458', .17, .45)
paint('Bar', 'a4acac', .46, .42)
paint('Iron', '414d56', .48, .44)
paint('Gold', 'eda83d')
paint('Bronze', 'bd8550', .38, .62)
paint('Rescue', 'ee5618')
paint('Port', 'c52220')
paint('Starboard', '0f9954')
paint('Shadow', '333f49')
cargo = ['a44231','91352d','b05636','753638','623c35','b66939',
         '19546a','29465c','294a77','2f798b','629998','5788a8',
         '376252','23514d','d29a41','c5c6b8','aaa99b','e3e3da']
for i, rgb in enumerate(cargo):
    paint('Box %02d' % i, rgb, streaks=True)


def group(name):
    global collection
    collection = bpy.data.collections.new(name)
    scene.collection.children.link(collection)


verts, faces, mats, smooth = [], [], [], []


def part(name, origin=(0, 0, 0)):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = origin
    collection.objects.link(obj)
    table = {}
    for key in mats:
        if key not in table:
            table[key] = len(table)
            mesh.materials.append(paints[key])
    mesh.polygons.foreach_set('material_index', [table[k] for k in mats])
    mesh.polygons.foreach_set('use_smooth', smooth)
    mesh.update()
    verts.clear()
    faces.clear()
    mats.clear()
    smooth.clear()
    return obj


def face(m, points, soft=False):
    n = len(verts)
    verts.extend(points)
    faces.append(tuple(range(n, len(verts))))
    mats.append(m)
    smooth.append(soft)


def loft(m, rings, closed=True, soft=False):
    """Sweep matching counterclockwise rings along a centreline."""
    start = len(verts)
    size = len(rings[0])
    for ring in rings:
        verts.extend(ring)
    for j in range(len(rings)-1):
        a = start + j*size
        for i in range(size):
            k = (i+1) % size
            faces.append((a+i, a+k, a+k+size, a+i+size))
            mats.append(m)
            smooth.append(soft)
    if closed:
        face(m, rings[0][::-1])
        face(m, rings[-1])


def rect(x, y, z, l, w):
    return [(x+dx*l*.5, y+dy*w*.5, z) for dx, dy in
            ((-1,-1), (1,-1), (1,1), (-1,1))]


def box(m, x, y, z, l, w, h):
    loft(m, [rect(x,y,z-h/2,l,w), rect(x,y,z+h/2,l,w)])


def pipe(m, a, b, r, n=8, end=None):
    v = (Vector(b) - Vector(a)).normalized()
    u = v.orthogonal().normalized()
    w = v.cross(u)
    dirs = [u*cos(i*tau/n) + w*sin(i*tau/n) for i in range(n)]
    loft(m, [[Vector(p)+d*radius for d in dirs]
             for p, radius in [(a,r), (b,r if end is None else end)]], soft=True)


def pole(m, x, y, z, h, r, n=8, end=None):
    pipe(m, (x,y,z), (x,y,z+h), r, n, end)


def tank(m, x, y, z, l, w, h):
    loft(m, [[(x+l/2*cos(a)*cos(t*tau/16), y+w/2*cos(a)*sin(t*tau/16),
               z+h/2*sin(a)) for t in range(16)]
             for a in ((i-4)*(pi-.02)/8 for i in range(9))], True, True)


def letters(text, pos, angle, width, material='White', stretch=1):
    curve = bpy.data.curves.new(text, 'FONT')
    curve.body = text
    curve.align_x = curve.align_y = 'CENTER'
    curve.space_character = 1.12
    curve.offset = .008
    curve.resolution_u = 4
    curve.materials.append(paints[material])
    obj = bpy.data.objects.new(text, curve)
    collection.objects.link(obj)
    bpy.context.view_layer.update()
    size = width / obj.dimensions.x
    obj.scale = (size, size*stretch, size)
    obj.location = pos
    obj.rotation_euler = (pi/2, 0, angle)
    obj.visible_shadow = False
    return obj


def rail(a, b, h=.98, gap=2.8, color='Pale'):
    v = Vector(b)-Vector(a)
    k = max(1, round(v.length/gap))
    for f in (.48, 1):
        rise = Vector((0,0,h*f))
        pipe(color, Vector(a)+rise, Vector(b)+rise, .039, 5)
    for i in range(k):
        x,y,z = Vector(a)+v*(i/k)
        pole(color,x,y,z,h,.048,5)


# Longitudinal stations: deck beam / waterline / lower bilge half-width,
# bottom of shell / deck elevation. Fine forefoot, raked stem, cruiser stern.
group("01   Hull and machinery")
stations = [
    (-150,15.2,13,12,3,11), (-148,18,14,13,2,11),
    (-144,20.1,14,10,.5,11), (-139,21.5,15,7,-1,11),
    (-131,22.4,17,5,-4,11), (-121,22.85,19,3.8,-11,11),
    (-108,23,21.4,12,-13.6,11), (-92,23,22.7,20.5,-13.6,11),
    (-73,23,23,23,-13.6,11), (60,23,23,23,-13.6,11),
    (79,23,22.6,22,-13.6,11), (92,22.95,21.4,20,-13.6,11),
    (105,22.45,18.3,16,-13.6,11), (115,21.4,14.4,12,-13.5,11),
    (124,19.65,10.4,8,-13.3,11.1), (131,17.4,7.1,5.6,-13,11.6),
    (137,14.35,4.2,4.1,-12,12.4), (142,10.7,1.9,3.8,-11,13.2),
    (146,6.3,.55,2.1,-10,13.8), (149,2,.1,.1,9.3,14.25),
    (150,.22,.11,.08,13.3,14.4)
]


def station(x):
    for a,b in zip(stations, stations[1:]):
        if a[0] <= x <= b[0]:
            return [u+(x-a[0])/(b[0]-a[0])*(v-u) for u,v in zip(a,b)]


def side(s, sign):
    x, deck, wl, lower, keel, top = s
    # Contract the underwater and boot sections as the keel rises into
    # the transom and the stem. Keep successive levels strictly ordered.
    water = max(0,keel+.21*(top-keel))
    stripe = max(1.35,water+.08*(top-water))

    def p(w,z):
        return (x, sign*w, z)

    return [p(0,keel), p(lower*.70,keel),
            p(lower*.9,keel+.04*(water-keel)),
            p(lower*.976,keel+.12*(water-keel)),
            p(lower,keel+.25*(water-keel)),
            p(wl,water-min(.22,.15*(water-keel))),p(wl,water),
            p(wl+(deck-wl)*.12,stripe),
            p(wl+(deck-wl)*.95,top-min(.54,.18*(top-keel))),
            p(deck,top-min(.34,.11*(top-keel))),p(deck,top)]


for sign in SIDES:
    for s,t in zip(stations, stations[1:]):
        a,b = side(s,sign),side(t,sign)
        for i, mat in enumerate(['Oxide']*5+['Boot','Boot','Biscay','Wave','Biscay']):
            points=[a[i],a[i+1],b[i+1],b[i]]
            face(mat,points[::sign],True)
        face('Deck',[a[-1],(s[0],0,s[-1]),(t[0],0,t[-1]),b[-1]][::sign])
    for s, d in ((stations[0],-1),(stations[-1],1)):
        edge=side(s,sign)
        for a,b in zip(edge,edge[1:]):
            if a[2] != b[2]:
                face('Biscay',[a,b,(s[0],0,b[2]),(s[0],0,a[2])][::d*sign])
shell = part("Shell plating")
bm = bmesh.new()
bm.from_mesh(shell.data)
bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=.001)
bmesh.ops.triangulate(bm, faces=bm.faces[:])
bm.to_mesh(shell.data)
skin = BVHTree.FromBMesh(bm)
bm.free()


def stencil(name, x, z, sign, width):
    """Conform the painted lettering to the flared bow, on both sides."""
    obj = letters(name, (x,0,z), pi if sign>0 else 0, width)
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(deps))
    mesh.transform(obj.matrix_world)
    detail = bmesh.new()
    detail.from_mesh(mesh)
    bmesh.ops.subdivide_edges(detail, edges=detail.edges[:], cuts=4)
    detail.to_mesh(mesh)
    detail.free()
    for vertex in mesh.vertices:
        v = vertex.co
        hit = skin.ray_cast((v.x, sign*30, v.z), (0,-sign,0))[0]
        v.y = hit.y + sign*.045
    label = bpy.data.objects.new(name,mesh)
    label.visible_shadow = False
    collection.objects.link(label)
    bpy.data.objects.remove(obj, do_unlink=True)



tank('Oxide',140.5,0,-6.8,17,8,10)
pipe('Iron',(-135,0,-8),(-115,0,-8),.9,20)
pipe('Bronze',(-137,0,-8),(-133,0,-8),1.3,20)
for i in range(5):
    a = tau*i/5
    pipe('Bronze',(-135,0,-8),(-135,4.3*sin(a),-8+4.3*cos(a)),1.0,12,.54)
loft('Oxide',[rect(-141,0,-13,6,1),rect(-140,0,-.8,8,1.6)])
part("Bulb, rudder and propeller")

group("02   House marks")
for s in SIDES:
    angle = pi if s>0 else 0
    letters("AZURE   LINE",(0,s*23.035,5.9),angle,58,'White',1.14)
    # Three swept pennants on each side.
    for i in range(3):
        a,b = 34+3.1*i, 1.2*i
        points=[(s*x,s*23.04,z) for x,z in [(a,2.4+b),(a+2.7,2.4+b),(a+6.6,7+b),(a+2.7,6.1+b)]]
        face(('Gold','White','Wave')[i],points[::-1])
    for sign in SIDES:
        x = sign*54
        for i in range(22):
            box('White',x,s*23.02,1.48+i*.34,.34 if i%3==0 else .19,.045,.075)
    stencil("SOLAIRE", 110.3, 7.5, s, 11)
    for x in (-142,-138,-129,115,118,123,128,131):
        z=station(x)[-1]-1.06
        y=skin.ray_cast((x,s*30,z),(0,-s,0))[0].y
        tank('Seal',x,y,z,1.22,.55,.57)
    for x in (-63,63):
        # Pilot boarding gates, boxed service hatches.
        box('Seal',x,s*23.024,6.11,2.1,.084,2.85)
        box('Iron',x,s*23.063,6.11,1.93,.066,2.71)
        box('Seal',x,s*23.112,6.11,.07,.07,2.71)
        box('Gold',x,s*23.12,8.05,2.18,.071,.12)
        for i in range(10):
            box('White',x,s*23.096,4.27-i*.33,1.13,.14,.08)
letters("SOLAIRE",(-150.04,0,8),-pi/2,13)
letters("MARSEILLE",(-150.04,0,6),-pi/2,7.5)
part("Load marks")

group("03   Cargo")
# Stagger stacks in blocks. Air gaps expose the hatch covers and
# inter-bay bridges. Each bay is one editable mesh of 40-foot boxes.
count = 0
bays = [-137,-124,-111,-98] + [-63+i*13 for i in range(14)]
widths = [13,15,17,17] + [17]*12 + [15,13]
levels = [4,5,5,6,6,6,5,6,6,6,6,5,5,5,5,4,4,3]
for k,(x,n,h) in enumerate(zip(bays,widths,levels)):
    coaming = n*2.52+.42
    box('Iron',x,0,11.44,12.58,coaming,.86)
    box('Pale',x,0,11.92,12.56,coaming,.14)
    for s in SIDES:
        if k not in (0,17):
            box('Gold',x+s*4.65,s*(coaming/2+.065),11.56,1,.12,.46)
    stacks=[]
    for j in range(n):
        if j%3==0:
            end = h - rng.choice([0,0,0,0,1,1])
        stacks.append(max(2, end - (j in (0,n-1)) - rng.choice([0,0,0,0,1])))
    colors = rng.sample(range(len(cargo)),4)
    for j,height in enumerate(stacks):
        y = 2.52*(j-(n-1)/2)
        line = rng.choice(colors)
        for floor in range(height):
            count += 1
            color = line if rng.random()<.54 else rng.randrange(len(cargo))
            m = 'Box %02d' % color
            z = 13.31+floor*2.69
            box(m,x,y,z,12.19,2.44,2.58)
            if floor==height-1:
                # Shallow transverse swages on exposed top panels.
                for i in range(24):
                    a=x-5.75+i*.5
                    face(m,[(a-.09,y-1.11,z+1.29),(a,y-1.11,z+1.32),
                            (a,y+1.11,z+1.32),(a-.09,y+1.11,z+1.29)])
                    face(m,[(a,y-1.11,z+1.32),(a+.09,y-1.11,z+1.29),
                            (a+.09,y+1.11,z+1.29),(a,y+1.11,z+1.32)])
            # End frames, locking bars and seals.
            for s in SIDES:
                if floor>=3 or k in (0,3,4,17) or j in (0,n-1):
                    box('Shadow',x+s*6.10,y,z,.04,.055,2.53)
                    for dy in (-.83,.83):
                        box('Bar',x+s*6.12,y+dy,z,.05,.058,2.43)
                if j+s in range(n) and stacks[j+s]>floor:
                    continue
                # Pressed steel ribs, corner posts and a painted line mark.
                for i in range(32):
                    box(m,x-5.73+i*.37,y+s*1.229,z,.163,.052,2.32)
                if rng.random()<.68:
                    ink = 'Biscay' if color>=14 else 'Pale'
                    for i in range(3):
                        box(ink,x+s*(4-i*.38),y+s*1.26,z+.32+i*.17,.95,.02,.15)
                box('Gold',x-5.65*s,y+1.26*s,z+.85,.26,.02,.24)
    if k not in (3,17):
        box('Iron',x+6.51,0,14.7,.42,coaming,5.4)
        box('Bar',x+6.51,0,17.42,.48,coaming,.08)
    part('Bay %02d   ·   %d FEU' % (k*4+2,sum(stacks)))
print("Loaded boxes", count)

group("04   Deck house")
# Alleyways, lifeboat cradles and stair landings flanking the house.
box('Pale',-80.8,0,13,20,29.8,4)
for i in range(7):
    z = 15+i*2.9
    box('White',-78.6,0,z+1.44,14.6,25.9,2.88)
    box('Pale',-78.6,0,z,15.4,28.6,.24)
    for s in SIDES:
        for j in range(6):
            box('Glazing',-84+j*2.17,s*13,z+1.59,1.16,.11,1.08)
        box('Deck',-86.5,10*s,z+1.3,1,4,2.7)
        for j in range(10):
            box('Glazing',-71.26,s*(.63+1.24*j),z+1.63,.18,.84,1.01)
        rail((-86,s*14.23,z+.09),(-71.1,s*14.23,z+.09))
        box('Iron',-85.2,s*13.53,z+1.28,.35,.3,2.83)
        pole('White',-72,s*14,z,2.9,.13)
        pipe('Pale',(-82,s*13.65,z),(-78,s*13.65,z+2.9),.23,6)
part("Accommodation and gallery decks")
for s in SIDES:
    for x in (-89,-83):
        box('Pale',x,s*16.5,13.3,.46,6,4.6)
        pipe('White',(x,s*17,15),(x,s*20,18.6),.26)
        pipe('Iron',(x,s*20,18.6),(x,s*20,15),.065)
    tank('Rescue',-86,s*20,15,10.25,3.54,3.15)
    tank('Rescue',-87.7,s*20,16.3,3.7,2.6,1.8)
    box('Seal',-87.7,s*21.22,16.4,1.68,.22,.52)
    tank('Seal',-86,s*20,15,10.33,3.62,.31)
    for x in (-81,-78,-75):
        pipe('Pale',(x-.99,s*16,15.42),(x+.99,s*16,15.42),.63,12)
        box('Iron',x,s*16,14.13,1.32,1,1.35)
    pipe('Gold',(-72,s*14,15),(-72,s*21,17),.16)
    pole('Gold',-72,14*s,13,3,.36)
part("Rescue craft and davits")

# Red and charcoal swept funnel. Keep stacks clear of the cargo cells.
loft('Seal',[rect(-87,0,14,7,10),rect(-88,0,31,5.4,8)])
loft('Rescue',[rect(-88,0,31,5.4,8),rect(-88.5,0,37,5.4,8)])
loft('Seal',[rect(-88.5,0,37,5.42,8.05),rect(-88.85,0,39.4,5.45,8.16)])
for s in SIDES:
    for x in (-90.1,-87.66):
        pole('Iron',x,s*1.85,39.38,1.5,.96,16)
        pole('Seal',x,s*1.85,40.86,.05,.86,16)
    letters("A",(-88.4,s*4.04,34),pi if s==1 else 0,2.8)
    for i in range(9):
        box('Bar',-88.23,s*4.67,25+i*.36,3.65,.23,.13)
part("Funnel and exhausts")

# Wraparound glazed wheelhouse and full-beam bridge wings.
box('White',-77.2,0,35.42,12,29,.43)
for s in SIDES:
    box("White",-74.3,18.4*s,35.4,6.4,9.2,.64)
    box("White",-74.3,18.4*s,36.03,6.4,9.2,.82)
    box("Glazing",-74.3,18.4*s,37.14,6.44,9.23,1.39)
    box("Pale",-74.3,18.4*s,38.17,6.63,9.32,.68)
    box('Seal',-74.3,18.4*s,38.53,6.79,9.48,.13)
    for j in range(7):
        box('White',-71.04,s*(13.9+j*1.48),37.1,.19,.16,1.5)
    for j in range(5):
        box('White',-77.43+j*1.54,s*22.99,37.1,.16,.13,1.5)
    for x in (-72,-76.55):
        pipe('White',(x,s*12.7,30.5),(x,s*21,35.29),.32,5)
    box("Port" if s>0 else "Starboard",-71.32,22.72*s,38.93,.74,.62,.75)
    tank('White',-80.4,s*9,39.97,2.93,2.93,3.15)
    pole('White',-80.4,s*9,38.56,.66,1.48,20)
    rail((-82.95,14*s,38.7),(-77.42,14*s,38.7))
box("White",-77.28,0,36.05,11.68,28.8,1.1)
box("Glazing",-77.19,0,37.22,11.96,28.87,1.45)
for s in SIDES:
    for i in range(17):
        box('Pale',-77.19+s*5.98,-14.35+i*1.793,37.27,.15,.13,1.51)
    for i in range(4):
        box('White',-82.99+i*1.56,14.416*s,37.21,.19,.12,1.52)
box('White',-77.03,0,38.24,12.62,29.32,.67)
box('Seal',-77.03,0,38.59,12.74,29.49,.12)
rail((-83,-14,38.72),(-83,14,38.72))
part("Navigation bridge")

pole('White',-74.3,0,38.6,11.2,.7,12,.18)
for z,w in ((41,10),(44.5,7.1),(47.3,5)):
    box('Pale',-74.3,0,z,.68,w,.33)
    for s in SIDES:
        pipe("Pale",(-74.3,0,z-2.2),(-74.3,s*w*.42,z),.086)
        pole('White',-74.3,s*w*.47,z,1.3,.09)
    pole('Seal',-74.3,0,z,.42,.48)
pole('White',-74.3,0,49.8,3.1,.077)
for s in SIDES:
    pole("White",-74.3,8.9*s,38.62,2.34,.32)
    pole("Seal",-74.3,8.9*s,40.96,.28,.36)
    box("Pale",-74.3,8.9*s,41.4,.51,5.43,.57)
    for i in range(4):
        pole("Iron",-82,s*(2.5+i*2.1),38.64,4+i*.86,.058)
part("Mainmast, scanners and aerials")

group("05   Forecastle and moorings")
for s in SIDES:
    for a,b in zip(stations,stations[1:]):
        x,w,_,_,_,z=a
        x1,w1,_,_,_,z1=b
        rail((x,s*(w-.2),z),(x1,s*(w1-.2),z1))
        if x>=124:
            face("Biscay",[(x,w*s,z),(x,w*s,z+1.23),
                           (x1,w1*s,z1+1.23),(x1,w1*s,z1)][::s])
            pipe('White',(x,s*w,z+1.25),(x1,s*w1,z1+1.25),.11)
    for x in range(-134,125,14):
        _,w,_,_,_,z=station(x)
        box("Gold",x,s*(w-.45),z+.23,.92,.62,.48)
    for x,w in ((-147,9.5),(120,16),(126,12),(131,8),(138,6)):
        _,_,_,_,_,z=station(x)
        box('Iron',x,s*w,z+.34,3.8,2.1,1.05)
        for a in (-1.35,0,1.35):
            pole("Bar",x+a,s*w,z+.68,1.6,.48,12)
            pole("Gold",x+a,s*w,z+2.21,.17,.59,12)
    for x in [125,132]:
        _,_,_,_,_,z=station(x)
        pipe("Iron",(x,s*2.7,z+1.03),(x,s*6.44,z+1.03),1,16)
        for y in [2.7,3.3,5.7,6.4]:
            pipe('Deck',(x,s*y,z+1.03),(x,s*(y+.17),z+1.03),1.34,16)
    pipe('Seal',(127,s*4,11.86),(142,s*4,13.69),.23)
    tank('Seal',136,s*13.9,10.38,3.68,1.77,2.35)
    pipe('Iron',(136,s*14.48,10.45),(135,s*12.36,6.69),.27)
    for d in SIDES:
        pipe("Iron",(135,s*12.36,6.69),(135+1.65*d,s*(12.67-.72*d),7.8),.37)
rail((-149.85,-15,11),(-149.85,15,11))
part("Capstans, anchors and rails")
for s in SIDES:
    pipe('White',(136,s*3,11.9),(140,0,21.6),.15)
    pipe('White',(138,s*4.68,12.58),(140,0,17),.095)
    box('White',140,s*2.15,18,1,.75,.66)
pole('White',140,0,12.8,11.6,.32,10,.14)
box("White",140,0,18,.48,5,.3)
pole("White",-148,0,11,6,.22,10,.09)
for i, m in enumerate(('Biscay','White','Port')):
    box(m,-148,.39+i*.74,16,.077,.74,1.17)
part("Bow lookout and stern staff")

# Keep the entire vessel in view when opened interactively.
for area in bpy.context.screen.areas:
    if area.type == 'VIEW_3D':
        area.spaces.active.region_3d.view_distance = 320
        area.spaces.active.shading.color_type = 'MATERIAL'
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / 'container.blend'),compress=True)
