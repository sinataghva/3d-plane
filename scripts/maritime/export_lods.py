"""Bake the approved editable maritime studies into static, coloured glTF meshes.

Run the container.py and tanker.py builders first, then from the repository root
run blender -b --factory-startup --python-exit-code 1 -P scripts/maritime/export_lods.py.
Keep source coordinates in metres until packing. Bow +X, sea Z=0, port +Y in Blender.
"""
from collections import defaultdict
from math import cos, sin, tau
from pathlib import Path
import json
import struct
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'note/adhafra/m5'
OUT = ROOT / 'public/maritime'
SIDES = (-1, 1)


def gltf(v):
    return v[0], v[2], -v[1]


def tinted(c, scale):
    return tuple(min(1., v * scale) for v in c)


class Batch:
    """One indexed primitive. Split vertices only at hard edges or colour seams."""

    def __init__(self):
        self.lookup = {}
        self.positions = []
        self.normals = []
        self.colors = []
        self.indices = []

    def face(self, points, color, normals=None):
        # Inputs are triangles or convex quads.
        if normals is None:
            a, b, c = map(Vector, points[:3])
            direction = (b-a).cross(c-a)
            if direction.length < 1e-8:
                return
            normals = [direction.normalized()] * len(points)
        rgba = bytes([round(v*255) for v in color] + [255])
        poly = []
        for p, n in zip(points, normals):
            co = gltf(p)
            normal = gltf(n)
            key = co, normal, rgba
            index = self.lookup.get(key)
            if index is None:
                index = len(self.positions)
                self.lookup[key] = index
                self.positions.append(co)
                self.normals.append(normal)
                self.colors.append(rgba)
            poly.append(index)
        for i in range(2, len(poly)):
            self.indices.extend((poly[0], poly[i-1], poly[i]))

    def box(self, color, x, y, z, length, beam, height, bottom=False):
        ring = [(x+dx*length/2, y+dy*beam/2) for dx,dy in
                ((-1,-1),(1,-1),(1,1),(-1,1))]
        top = [(a,b,z+height/2) for a,b in ring]
        base = [(a,b,z-height/2) for a,b in ring]
        self.face(top, color)
        for i in range(4):
            self.face([base[i-1], base[i], top[i], top[i-1]], color)
        if bottom:
            self.face(base[::-1], color)

    def disc(self, color, x, y, z, radius, sides):
        ring = [(x+radius*cos(i*tau/sides), y+radius*sin(i*tau/sides), z)
                for i in range(sides)]
        for i in range(2, sides):
            self.face([ring[0],ring[i-1],ring[i]],color)


def paint(name):
    return bpy.data.materials[name].diffuse_color[:3]


def paint_mix(colors):
    return tuple(sum(values)/len(values) for values in zip(*colors))


def distant_shell(model, mesh, tanker):
    """Reuse the original deck outline with one flared panel per station."""
    deck = 'Red oxide non-skid' if tanker else 'Deck'
    shell = paint('Weathered graphite blue' if tanker else 'Biscay')
    rim = {}
    for polygon in mesh.polygons:
        if mesh.materials[polygon.material_index].name != deck:
            continue
        for index in polygon.vertices:
            x,y,z = mesh.vertices[index].co
            if y>0:
                rim[x] = (x,y,z)
    rows = sorted(rim.values())
    panels = []
    for x,w,z in rows:
        top = [(x,s*w,z) for s in SIDES]
        # Fit the port and starboard silhouettes to the loaded waterline.
        if tanker:
            foot = x + 3*max(0,(-x-110)/55)**2 - 6*max(0,(x-111)/54)**2
            beam = w
        else:
            foot = x - 4*max(0,(x-130)/20)**2
            beam = max(.08,w-11*max(0,(x-80)/60)**2)
        low = [(foot,s*beam,-2.5) for s in SIDES]
        panels.append((top,low))
    for (a,b),(c,d) in zip(panels,panels[1:]):
        model.face([a[0],c[0],c[1],a[1]],paint(deck))
        model.face([b[0],d[0],c[0],a[0]],shell)
        model.face([b[1],a[1],c[1],d[1]],shell)
    for (top,low),sign in zip((panels[0],panels[-1]),SIDES):
        model.face((low+top[::-1])[::sign],shell)


def source_lods(ship):
    close, medium, far = levels = (Batch(), Batch(), Batch())
    tanker = ship == 'tanker'
    for obj in bpy.context.scene.objects:
        if obj.name in ('Stern gear', 'Bulb, rudder and propeller'):
            continue
        if obj.type not in ('MESH', 'FONT'):
            continue
        name = obj.name
        bay = name.startswith('Bay ')
        hull = name in ('Shell plating', 'Sirocco Bay | moulded shell')
        # Flatten extruded stencil text at source resolution for clearer edges.
        if obj.type == 'FONT' and obj.data.extrude:
            obj.data.extrude = 0
            obj.data.resolution_u = 3
            bpy.context.view_layer.update()
        mesh = obj.to_mesh()
        mesh.transform(obj.matrix_world)
        mesh.update()
        palette = [(mat.name, mat.diffuse_color[:3]) for mat in mesh.materials]
        positions = [v.co.copy() for v in mesh.vertices]
        smooth = [v.normal.copy() for v in mesh.vertices]
        # Capture the original stack profiles and paint. The top of each
        # full-size box is distinct from its much smaller corrugations.
        if hull:
            distant_shell(far,mesh,tanker)
        if bay:
            stacks = defaultdict(list)
            for p in mesh.polygons:
                material, rgb = palette[p.material_index]
                if material.startswith('Box ') and p.normal.z > .99 and p.area > 29:
                    x,y,z = p.center
                    stacks[round(y, 3)].append((z, rgb))
            cargo_lods(medium, far, round(x), stacks)
        for tri in mesh.loop_triangles:
            if tri.area < 1e-8:
                continue
            pts = [positions[i] for i in tri.vertices]
            if max(p.z for p in pts) < -2.45:
                continue
            material, rgb = palette[tri.material_index]
            n = tri.normal
            if hull:
                # The sea hides everything below the first submerged row.
                # Clamp its lower edge to a common depth on all three levels.
                pts = [(v.x,v.y,max(-2.5,v.z)) for v in pts]
            if bay:
                # Keep the outer face of pressed ribs and door bars. Their
                # narrow return faces, roof swages and hidden bases cost more
                # than the entire deckhouse and are subpixel even at low pass.
                if tri.area < 1.5:
                    if material.startswith('Box '):
                        if abs(n.y) < .99 or tri.area < .1:
                            continue
                        if round((tri.center.x-x+5.73)/.37) % 2:
                            continue
                        rgb = tinted(rgb, .72)
                    elif material in ('Shadow', 'Bar'):
                        if abs(n.x) < .99 or (abs(x) < 97 and x != -63):
                            continue
                        if tri.center.z < 20 and abs(x) not in (137,98,63,106):
                            continue
                    elif tri.area < .04:
                        continue
                if n.z < -.99:
                    continue
            elif tanker and len(mesh.polygons[tri.polygon_index].vertices) >= 8 and tri.area < .39:
                # Small tube end caps are occluded by pipe junctions and brackets.
                continue
            elif tanker and material in ('Handling gear', 'Steel grating') and tri.area < .032:
                # Small spindles and valve rims.
                continue
            # Smooth tube sides without smoothing over their flat caps.
            normals = None
            if tri.use_smooth and not hull:
                candidate = [smooth[i] for i in tri.vertices]
                if all(v.dot(n) > .25 for v in candidate):
                    normals = candidate
            close.face(pts, rgb, normals)
            if hull:
                medium.face(pts, rgb, normals)
            elif name.startswith('AZURE') or (name == 'Load marks' and tri.area > 1):
                medium.face(pts, rgb)
            elif tanker and name.startswith('Manifold') and tri.center.z > 14.6 and tri.area > .2:
                medium.face(pts, rgb)
        obj.to_mesh_clear()
    for model in (medium, far):
        if tanker:
            tanker_lods(model, model is far)
        else:
            container_lods(model, model is far)
    return levels


def cargo_lods(mid, far, x, stacks):
    # Middle range keeps the silhouette and actual roof colour of every column,
    # including the different tiers visible from broadside.
    by_y = sorted(stacks.items())
    width = 2.52*len(stacks)
    mid.box(paint('Iron'),x,0,11.5,12.58,width+.42,1)
    for i, (y, stack) in enumerate(by_y):
        stack.sort()
        z, rgb = stack[-1]
        if i in (0, len(stacks)-1):
            for top, color in stack:
                mid.box(color,x,y,top-1.29,12.19,2.44,2.58)
        else:
            mid.box(rgb,x,y,(12+z)/2,12.19,2.47,z-12)
    # From a distance keep an individual colour block either side of the
    # centreline for each of the 18 physical bays.
    for sign in SIDES:
        side = [max(stack) for y,stack in by_y if y*sign >= 0]
        top = sum(z for z,_ in side)/len(side)
        outside = by_y[0 if sign<0 else -1][1]
        colors = [color for _,color in side] + [outside[-1][1]]*len(side)
        rgb = paint_mix(colors)
        far.box(rgb,x,sign*width/4,(top+11)/2,12.4,width/2,top-11)


def container_lods(m, far):
    white, glass, seal = map(paint, ('White', 'Glazing', 'Seal'))
    m.box(white,-79,0,23.2,15,26,24.4)
    m.box(white,-74.3,0,35.9,6.6,46,1.18,True)
    m.box(glass,-74.3,0,37.14,6.71,46,1.4)
    m.box(white,-74.3,0,38.2,6.92,46,.74)
    m.box(white,-80,0,37,6.4,29.3,3.2)
    m.box(seal,-88,0,22,6,9,22)
    m.box(paint('Rescue'),-88.4,0,34,5.5,8,6)
    m.box(seal,-88.85,0,38.7,5.6,8.3,3.4)
    m.box(white,-74.3,0,45.7,.67,.67,14.4)
    m.box(white,140,0,18.6,.57,.57,11.6)
    if far:
        return
    m.box(seal,-77,0,38.68,13,29,.17)
    m.box(white,-81,0,13,19.5,30,4)
    for z in (41,44.5,47.3):
        m.box(white,-74.3,0,z,.68,8.5,.4)
    for sign in SIDES:
        m.box(paint('Rescue'),-86,sign*20,15,9.5,3.5,3.2,True)
        m.box(white,-86,sign*17,14.7,6.4,5.3,1.1)
        m.box(white,-80.4,sign*9,40,2.6,2.6,2.9)
        for i in range(7):
            z = 16.6+i*2.9
            m.box(glass,-79,sign*13,z,12,.23,1.02)
            m.box(white,-79,sign*13.4,z-1.4,15,1.6,.34)
        for x,y in ((-147,9.5),(120,16),(126,12),(131,8),(138,6)):
            m.box(paint('Iron'),x,y*sign,12 if x<130 else 13.1,3.8,2,2)
    for i in range(7):
        m.box(glass,-71.48,0,16.6+i*2.9,.26,24,1.08)


def tanker_lods(m, far):
    white, teal, glass, gold, dark, iron, sand = map(paint, (
        'Marine white','Deck green','Smoked glass','Handling gear',
        'Rubber','Steel grating','Lagging'))
    m.box(white,-119,0,12.2,37,35,3.6)
    m.box(white,-118,0,22,21,28,16)
    m.box(white,-115,0,30.23,9,58,1.1,True)
    m.box(white,-116,0,31.2,14,30,1.5)
    m.box(glass,-116,0,32.7,14.4,30.7,1.75)
    m.box(white,-116,0,33.78,15.7,32,.54)
    m.box(teal,-116,0,34.14,15.41,31.4,.2)
    m.box(white,-118,0,41.96,.79,.79,15.92)
    m.box(white,144,0,19,.78,.78,15.4)
    m.box(white,-137,0,15.4,9,11,10)
    m.box(gold,-137,0,23.9,8.5,8,7)
    m.box(teal,-137,0,29.9,8.5,8,5)
    m.box(dark,-137,0,33.4,8.5,8,2)
    m.box(iron,13,0,14.1,222,2.4,.56)
    m.disc(teal,69,17,10.48,8.52,12 if far else 32)
    for s in SIDES:
        if far:
            m.box(sand,11,s*4.4,11.94,215,6.6,1.32)
            m.box(gold,-11.5,s*20,15.28,3.4,3.3,9.8)
            m.box(gold,-2,s*20,20.56,19,1.47,1.55)
            m.box(sand,0,s*21,12.7,15,16,.91)
            continue
        for i,(y,r,color) in enumerate(((2,.43,white),(3.3,.52,paint('Aluminium')),
                                         (4.65,.43,sand),(5.8,.32,white),
                                         (6.7,.23,gold),(7.35,.2,paint('Aluminium')))):
            m.box(color,10.5,y*s,11.67+r,215-i*3.4,2*r,2*r)
            for x in (-68,-36,38,72):
                m.box(color,x+i*.65+1.4,y*s,12.35+r,2.35,2*r,2*r)
        for x in (-83,-50,-17,20,53,86,111):
            for dx,y,r in ((0,11,1.18),(5,22,.95),(-4,22,.84)):
                m.box(iron,x+dx,s*y,10.9,2*r,2*r,1.02)
                m.disc(sand,x+dx,s*y,11.46,r*.85,8)
            m.box(white,x,s*9,13.2,.69,.69,5.6)
            m.box(sand,x,s*14,12.1,.62,12,.66)
        for x,y in ((133,8),(142,9),(149,5),(-150,13),(-159,6)):
            z = 12.22 if x<140 else 13
            m.box(iron,x,s*y,z,3.1,5.4,2.65)
            m.box(gold,x,s*y,z+1.3,3,5.44,.38)
        m.box(iron,-11.5,s*20,16.59,3.15,3.15,.42)
        m.box(gold,-11.5,s*20,13.4,2.78,2.78,6)
        m.box(iron,0,s*21,11.02,17,17,.47)
        for i in range(8):
            x=-6.5+1.82*i
            m.box(sand if i%2==0 else white,x,s*21.35,12.58,.85,16.9,.78)
        for x in (-126,-118):
            m.box(white,x,s*18,14.4,.48,6.6,.59)
        m.box(paint('Rescue orange'),-122,21*s,14.9,9.2,3.35,2.77,True)
        m.box(white,-119,s*9,36.1,2.1,2.1,4.2)
        m.box(dark,-138,s*1.6,35.45,2,2,2.5)
        for i in range(5):
            m.box(glass,-118,s*14,15.8+i*3.18,18,.2,1.3)
            m.box(white,-118,s*14.52,17.1+i*3.18,21.6,1.54,.35)
    if not far:
        for i in range(5):
            m.box(glass,-107.49,0,15.8+i*3.18,.24,21,1.3)
        for i in range(24):
            a,b = tau*i/24,tau*(i+1)/24
            m.face([(69+r*cos(t),17+r*sin(t),10.53) for t,r in
                    ((a,7.53),(a,8.06),(b,8.06),(b,7.53))],white)
        for x in (66.75,71.25):
            m.box(gold,x,17,10.61,1.13,7.2,.07)
        m.box(gold,69,17,10.61,3.4,1.02,.07)


def write_glb(path, levels):
    """Emit one mesh per level without transforms, animations or external files."""
    data = bytearray()
    nodes, meshes, views, accessors = [], [], [], []

    def accessor(raw, size, component, count, kind, **metadata):
        offset = len(data)
        data.extend(raw)
        data.extend(bytes(-len(data) % 4))
        views.append(dict(buffer=0, byteLength=len(raw), byteOffset=offset,
                          target=34963 if kind == 'SCALAR' else 34962))
        accessors.append(dict(bufferView=len(views)-1, componentType=component,
                              count=count, type=kind, **metadata))
        assert len(raw) == count * size
        return len(accessors)-1

    for level, batch in enumerate(levels):
        name = f"LOD{level}"
        n = len(batch.positions)
        print(path.name, name, n, 'vertices', len(batch.indices)//3, 'triangles')
        axes = list(zip(*batch.positions))
        xyz = struct.Struct('<3f').pack
        pos = accessor(b''.join(xyz(*p) for p in batch.positions), 12, 5126, n, 'VEC3',
                       min=list(map(min,axes)), max=list(map(max,axes)))
        nor = accessor(b''.join(xyz(*p) for p in batch.normals), 12, 5126, n, 'VEC3')
        rgb = accessor(b''.join(batch.colors), 4, 5121, n, 'VEC4', normalized=True)
        short = n<65536
        size = len(batch.indices)
        raw = struct.pack(f"<{size}{'H' if short else 'I'}", *batch.indices)
        indices = accessor(raw, 2 if short else 4, 5123 if short else 5125, size, 'SCALAR')
        primitive = dict(attributes=dict(POSITION=pos,NORMAL=nor,COLOR_0=rgb),
                         indices=indices, material=0)
        meshes.append(dict(name=name, primitives=[primitive]))
        nodes.append(dict(name=name, mesh=level))
    material = dict(name='Marine paint', pbrMetallicRoughness=dict(
                    metallicFactor=.11, roughnessFactor=.59))
    doc = dict(asset=dict(version='2.0', generator='Open Skies maritime study'),
               scene=0, scenes=[dict(nodes=[0,1,2])], nodes=nodes, meshes=meshes,
               materials=[material], buffers=[dict(byteLength=len(data))],
               bufferViews=views, accessors=accessors)
    text = json.dumps(doc, separators=(',',':'), allow_nan=False).encode()
    text += b' '*(-len(text)%4)
    header = struct.pack('<4sIII4s', b'glTF', 2, 28+len(text)+len(data), len(text), b'JSON')
    path.write_bytes(header+text+struct.pack('<I4s',len(data),b'BIN\0')+data)


OUT.mkdir(exist_ok=True, parents=True)
for vessel in ('container','tanker'):
    bpy.ops.wm.open_mainfile(filepath=str(SOURCE / vessel / (vessel+'.blend')))
    write_glb(OUT / (vessel+'.glb'), source_lods(vessel))
