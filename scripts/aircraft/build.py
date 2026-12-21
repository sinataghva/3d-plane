"""Generate the six airframes from dimensional sections, in metres.
Design space is +X nose, +Y up, +Z starboard. Blender is Z-up.
Each moving mesh stores its simulator joint, in aircraft coordinates.
"""
import bpy
import sys
from pathlib import Path
from math import asin, sin, cos, pi, tau, sqrt, copysign
from mathutils import Vector
from collections import defaultdict

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / 'note/fleet-redesign'
OUT = ROOT / 'public/aircraft'
SIDES = (-1, 1)
palette = {
    'Seam':'465463','Graphite':'242933','Seal':'121923','Void':'070a11',
    'Nickel':'afb7bc','Titanium':'6d747f','Burnt':'544e4c','Blade':'37353a',
    'Visor':'112334','Glass':'457394','Hood':'334e61','Smoke':'304758','HUD':'70e8c1',
    'Suit':'545c4b','Belt':'bda680','Ivory':'f3f2e9','Red':'d32a32',
    'Green':'008755','Blue':'143874','Amber':'f6aa22','Lamp':'faffef',
    'Sky':'94afc6','Mist':'bfccd6','Radome':'959da8','Camo':'78634b',
    'Sand':'c5ab86','Pale':'d2d3cc','Navy':'09295b','Marine':'104490',
    'Steel':'8d949c','Ash':'696f78','Tyre':'191a20','Skin':'b87f60'
}
def material(key):
    if key in paints:
        return paints[key]
    m = paints[key] = bpy.data.materials.new(key)
    m.use_nodes = True
    tree = m.node_tree
    p = tree.nodes.get('Principled BSDF').inputs
    if key in palette:
        rgb = tuple((n/255)**2.2 for n in bytes.fromhex(palette[key]))
        p['Base Color'].default_value = (*rgb,1)
    else:
        tex = tree.nodes.new('ShaderNodeTexImage')
        tex.image = bpy.data.images.load(str(WORK/'paint'/(key+'.png')))
        tex.location = (-460,340)
        tree.links.new(tex.outputs['Color'],p['Base Color'])
    metal = key in ('Titanium','Nickel','Burnt','Blade','Visor')
    p['Metallic'].default_value = .73 if metal else .1
    p['Roughness'].default_value = .29 if metal else .44
    if key in ('Glass','Hood','HUD','Smoke'):
        m.surface_render_method = 'BLENDED'
        m.use_backface_culling = True
        p['Alpha'].default_value = dict(Glass=.46,Hood=.48,HUD=.41,Smoke=.79)[key]
        p['Roughness'].default_value = .21 if key=='Hood' else .1
        p['Metallic'].default_value = .32
    if key in ('Visor','Ivory','Red','Marine','Navy','Glass'):
        p['Coat Weight'].default_value = .45
        p['Coat Roughness'].default_value = .16
    return m

def grid(rows, paint, flip=False, joint='Hull'):
    verts,uv,faces = batches[joint,paint]
    w = len(rows[0])
    for i,row in enumerate(rows):
        for j,point in enumerate(row):
            x,y,z = point[:3]
            k = len(verts)
            verts.append((x,-z,y))
            # The Phantom charts are the only CanvasTextures made with
            # flipY=false. Their local V grows downwards in the baked PNG.
            u,v = point[3:5] if len(point)>3 else (0,0)
            uv.append((u,1-v if paint.startswith('phantom') else v))
            if i and j:
                f = (k-w-1,k-w,k,k-1)
                faces.append(f[::-1] if flip else f)

def cap(edge,centre,paint,flip=False):
    """Close a plain metal panel with a fan following its actual boundary."""
    verts,uv,faces=batches['Hull',paint]
    c=len(verts)
    for i,(x,y,z,*_) in enumerate([centre,*edge]):
        verts.append((x,-z,y))
        uv.append((0,0))
        if i>1:
            face=(c,c+i-1,c+i)
            faces.append(face[::-1] if flip else face)

def fair(rows,n=3):
    out=[]
    for i,b in enumerate(rows[:-1]):
        a,c,d = rows[max(0,i-1)],rows[i+1],rows[min(i+2,len(rows)-1)]
        for k in range(n):
            t=k/n
            out.append(tuple(b0+.5*t*(c0-a0+t*(2*a0-5*b0+4*c0-d0+
                t*(3*(b0-c0)+d0-a0))) for a0,b0,c0,d0 in zip(a,b,c,d)))
    return out+[rows[-1]]

def pipe(points,r,paint='Seam',joint='Hull',n=8):
    rings=[]
    path=list(map(Vector,points))
    for i,p in enumerate(path):
        d=(path[min(i+1,len(path)-1)]-path[max(0,i-1)]).normalized()
        if not i:
            u=d.orthogonal().normalized()
        v=d.cross(u).normalized()
        u=v.cross(d)
        rad=r[i] if isinstance(r,(tuple,list)) else r
        rings.append([tuple(p+rad*(cos(t*tau/n)*u+sin(t*tau/n)*v)) for t in range(n+1)])
    grid(rings,paint,False,joint)

def ball(center,radii,paint,joint='Hull',n=16):
    x,y,z=center
    a,b,c=radii
    grid([[(x+a*sin(t),y+b*cos(t)*sin(u*tau/n),z+c*cos(t)*cos(u*tau/n))
          for u in range(n+1)] for t in [pi*(i/(n//2)-.5) for i in range(n//2+1)]],paint,True,joint)

def sp(v,p):
    return copysign(abs(v)**p,v)

def shell(sections,paint,uv=None,z=0,power=1,n=48,joint='Hull',seams=()):
    rows=[]
    for x,y,w,top,bot in sections:
        ring=[]
        for i in range(n+1):
            a=tau*i/n-pi/2
            h=y+sp(sin(a),power)*(top if i<=3*n/4 and i>=n/4 else bot)
            l=z+w*sp(cos(a),power)
            ring.append((x,h,l,*(uv(x,h,l,a) if uv else ())))
        rows.append(ring)
    if paint=='phantombody':
        limit=n//6
        grid([row[limit:n-limit+1] for row in rows],paint,True)
        lower=[row[n-limit:]+row[1:limit+1] for row in rows]
        grid([[(x,y,z,(x+10)/20,(z+6)/12) for x,y,z,*_ in row]
              for row in lower],'phantombelly',True)
    else:
        grid(rows,paint,True,joint)
    for x in seams:
        ring=min(rows,key=lambda row:abs(x-row[0][0]))
        pipe([pt[:3] for pt in ring],.0045,'Seam',joint,5)

def cockpit(sections,seats,frame,jet=True,hoops=None):
    joint='Cockpit'
    # The Robin hides the pilot and glass in first person. Its windscreen
    # arch, seals and rails must stay attached to the fixed cabin structure.
    structure=joint if jet else 'Hull'
    rows=[]
    for x,y,w,r in fair(sections,4):
        rows.append([(x,y+r*sin(pi*i/32),w*cos(pi*i/32)) for i in range(33)])
    grid(rows,'Glass',True,joint)
    if jet:
        grid([[row[0],row[-1]] for row in rows],'Graphite',frame=='Sky',joint)
    for j in (0,-1):
        rail=[row[j] for row in rows]
        grid([[(x,y,z),(x,y-.134,z*(.95 if jet else 1.03)),(x,y-.218,z*(.65 if jet else 1.02))] for x,y,z in rail],
             frame,j==0,structure)
        pipe(rail,.033,frame,structure)
        pipe([(x,y+.032,z*.993) for x,y,z in rail],.012,'Seal',structure)
    for end in (rows[0],rows[-1]):
        grid([end,[(x,end[0][1]-.02,z) for x,y,z in end]],frame,end is rows[-1],structure)
    if hoops is None:
        hoops=[0,1,len(sections)-2,len(sections)-1]
        if len(seats)>1:
            hoops.append(len(sections)//2)
    for hoop in hoops:
        bow=rows[4*hoop]
        pipe(bow,.031,frame,structure)
        pipe([(x+.034,y,z) for x,y,z in bow],.009,'Seal',structure)
    if not jet:
        # Follow the crown between the rear bow and windscreen arch.
        pipe([row[16] for row in rows[4*hoops[0]:4*hoops[1]+1]],.013,frame,structure)
    if frame=='Camo':
        # The forward windscreen has a central flat panel bounded by two rails.
        for col in (9,23):
            pipe([row[col] for row in rows[-5:]],.018,'Graphite',joint)
        for side in SIDES:
            pipe([(x,y+.025,side*w) for x,y,w,r in fair(sections,4)],.023,'Seal',joint)
    crew(seats,jet,joint)

def crew(seats,jet,joint,display=False):
    for x,y,z in seats:
        # Head height is specified at the visor centre.
        ball((x-.19,y-.18,z),(.105,.32,.196),'Graphite',joint)
        ball((x-.155,y,z),(.096,.126,.14),'Seal',joint)
        ball((x,y-.26,z),(.157,.193,.231),'Suit' if jet else 'Blue',joint)
        ball((x,y,z),(.142,.147,.13),'Pale' if jet else 'Skin',joint,24)
        if jet:
            ball((x+.087,y+.016,z),(.074,.073,.127),'Visor',joint,24)
            ball((x+.118,y-.066,z),(.075,.067,.067),'Graphite',joint)
            pipe([(x+.147,y-.09,z),(x+.19,y-.19,z+.05),(x+.12,y-.29,z+.145)],.019,'Seal',joint)
            if display:
                # Sloped instrument glare shield, attached to the deck.
                shell([(x+u,y+v,w,h,b) for u,v,w,h,b in [
                    (.28,-.291,.216,.043,.125),(.36,-.278,.234,.068,.134),
                    (.51,-.283,.21,.048,.12),(.72,-.353,.14,.012,.06)]],
                    'Graphite',joint=joint,power=.58,n=20)
            else:
                ball((x+.47,y-.24,z),(.165,.109,.249),'Graphite',joint)
            grid([[(x+.41,y-.17,z+s*.105) for s in SIDES],[(x+.49,y+.004,z+s*.093) for s in SIDES]],'HUD',False,joint)
        else:
            ball((x-.04,y+.06,z),(.127,.112,.128),'Burnt',joint)
        for s in SIDES:
            ball((x,y-.012,z+s*.124),(.063,.074,.025),'Seam',joint)
            pipe([(x-.04,y-.13,z+s*.143),(x+.083,y-.157,z+s*.117),
                  (x+.15,y-.32,z+s*.081)],.026,'Belt',joint)
            pipe([(x,y-.224,z+s*.2),(x+.15,y-.36,z+s*.215),(x+.32,y-.31,z+s*.124)],.06,'Suit',joint)

def wing(stations,s,top,bottom=None,uv=None,hinge=None,joint=None,lines=True):
    # Span, leading/trailing edge, reference height and section half-thickness.
    for sign,key in [(1,top),(-1,bottom or top)]:
        def point(st,t):
            z,le,te,h,r=st
            x=le+(te-le)*t
            y=h+sign*r*(2.58*sqrt(max(t,0))*(1-t)+.025*t)
            return (x,y,z*s,*(uv(x,y,z*s,sign) if uv else ()))
        for rear in range(2 if joint else 1):
            rows=[]
            for st in stations:
                cut=hinge(st) if hinge else 1
                lo,hi=(cut,1) if rear else (0,cut)
                rows.append([point(st,lo+(hi-lo)*(.5-.5*cos(pi*i/20))) for i in range(21)])
            if all(row[0]==row[-1] for row in rows):
                continue
            group=joint if rear else 'Hull'
            grid(rows,key,s*sign<0,group)
            if sign>0:
                def underside(p,st):
                    x,y,z,*uvs=p
                    return (x,2*st[3]-y,z,*uvs)
                grid([rows[-1],[underside(p,stations[-1]) for p in rows[-1]]],key,s<0,group)
                if joint and hinge(stations[0])>0:
                    j=0 if rear else -1
                    edge=[row[j] for row in rows]
                    grid([edge,[underside(p,st) for p,st in zip(edge,stations)]],key,(s<0)==rear,group)
            if lines and (rear or not joint):
                for f in ([0] if rear else [.76])+[.13]:
                    pipe([point(st,hinge(st) if rear and f==0 else f)[:3] for st in stations],.005,'Seam',n=5)

def fin(stations,paintsides,uv=None,hinge=None,joint='Rudder',finish=None):
    for s,key in zip(SIDES,paintsides):
        for rear in range(2 if hinge else 1):
            rows=[]
            for y,le,te,r in stations:
                cut=min(le,max(te,hinge(y))) if hinge else te
                a,b=(cut,te) if rear else (le,cut)
                row=[]
                for i in range(15):
                    x=a+(b-a)*i/14
                    t=(le-x)/(le-te)
                    z=s*r*(.1+2.35*sqrt(t)*(1-.9*t))
                    row.append((x,y,z,*(uv(x,y) if uv else ())))
                rows.append(row)
            group = joint if rear else 'Hull'
            if finish:
                # The paint is part of the curved skin, including on the moving rudder.
                for lower,upper in zip(rows,rows[1:]):
                    grid([lower,upper],finish(lower[0][1],rear),s>0,group)
                if s>0:
                    for col in (0,-1):
                        edge=[row[col] for row in rows]
                        grid([edge,[(x,y,-z) for x,y,z in edge]],finish(edge[0][1],rear),col==0,group)
                    grid([rows[-1],[(x,y,-z) for x,y,z in rows[-1]]],finish(rows[-1][0][1],rear),False,group)
            else:
                grid(rows,key,s>0,group)
            if rear:
                pipe([row[0][:3] for row in rows],.005,'Seam',n=5)
    y,l,t,r=stations[-1]
    pipe([(l,y,0),(t,y,0)],r*.55,'Seam')

def nozzle(x,y,z,r):
    def ring(u,radius,steps=64):
        return [(x+u*r,y+r*radius*sin(tau*i/steps),z+r*radius*cos(tau*i/steps)) for i in range(steps+1)]
    grid([ring(u,v) for u,v in [(0,.86),(.08,.92),(.5,1.02),(.58,.98),(1.2,1.03)]],'Titanium',True)
    grid([ring(u,v) for u,v in [(0,.86),(0,.786),(.76,.71),(.8,0)]],'Void')
    for j in range(16):
        grid([ring(u,v)[j*4:j*4+5] for u,v in [(-.02,.872),(.46,1.026),(.53,1.027)]],
             'Burnt' if j%2 else 'Blade',True)
        pipe([ring(.01,.879)[j*4],ring(.51,1.03)[j*4]],r*.012,'Nickel',n=5)
    for u,v in [(.57,1.01),(.65,1.015),(.95,1.031)]:
        grid([ring(u,v),ring(u+.032,v)],'Nickel',True)
    pipe([(x+.72*r,y,z),(x+.37*r,y,z)],[.24*r,.001],'Burnt',n=24)

def mirage_splitter(s,skin,ring,first,lip):
    # Only the curved part rolls around the lip. Closing every arc with
    # a chord here would stack several faces on the splitter's flat wall.
    x,y,z,_,_,_=first
    def chord(row):
        return [row[0][:3],row[-1][:3]]
    mouth=ring(first,.926,inset=.022,roll=.009)
    rim=[skin[0],ring(first,.985,inset=.005,roll=-.01),
         ring(first,.954,inset=.014,roll=-.011),mouth]
    grid(rim,lip,s>0)
    grid([chord(row) for row in skin],'Mist',s>0)
    # The plate has two distinct faces. Its leading edge and end strips
    # connect the outside of the duct to the inside of the throat.
    root=[chord(row) for row in rim]
    nose=[[(x+.19+.01*sin(pi*i/3),py,pz) for _,py,pz in row]
          for i,row in enumerate(root)]
    grid([root[0],nose[0]],'Mist',s<0)
    grid(nose,lip,s<0)
    grid([nose[-1],root[-1]],'Mist',s<0)
    for i in (0,-1):
        grid([[row[i] for row in strip] for strip in (root,nose)],'Mist',(i==0)==(s>0))
    liner=[mouth,ring(first,.89,.16,.022),ring(first,.8,.42,.022)]
    grid(liner,'Graphite',s>0)
    grid([chord(row) for row in liner],'Graphite',s<0)
    cap(liner[-1],(x-.42,y,s*(z+.022)),'Void',s>0)

def duct(s,sections,paint,uv,shape=1,d=False,lip='Nickel'):
    # Stations run aft from the lip. Separate return creates a recessed throat.
    def ring(st,k=1,back=0,inset=0,roll=0):
        x,y,z,w,h,sweep=st
        row=[]
        for i in range(33):
            a=pi*i/32*(1 if d else 2)-pi/2
            xx=x-back-(sweep+roll)*sp(cos(a),shape)
            yy=y+h*k*sp(sin(a),shape)
            zz=s*(z+inset+w*k*sp(cos(a),shape))
            row.append((xx,yy,zz,*(uv(xx,yy,zz,a) if uv else ())))
        return row
    first=sections[0]
    skin=[ring(t) for t in fair(sections)]
    if paint.startswith('tigerDuct'):
        # Continue the same belly artwork over both intake fairings.
        grid([row[6:27] for row in skin],paint,s<0)
        grid([[(x,y,z,(x+7)/9,.5-abs(z)/8.5) for x,y,z,*_ in row[26:]+row[1:7]]
              for row in skin],'tigerWing',s<0)
    else:
        grid(skin,paint,s<0)
    if d:
        mirage_splitter(s,skin,ring,first,lip)
        return
    rim=[ring(first,1.003,.022),ring(first,1.002,-.006),ring(first,.958,-.012),ring(first,.926,.009)]
    if paint=='athosduct':
        for lo,hi,key in [(0,6,'Red'),(6,7,'Ivory'),(7,25,lip),(25,26,'Ivory'),(26,32,'Red')]:
            grid([row[lo:hi+1] for row in rim],key,s>0)
    else:
        grid(rim,lip,s>0)
    if paint=='athosduct':
        grid([ring(first,.93,.005),ring(first,.81,.106),ring(first,0,.165)],'Void',s>0)
        return
    grid([ring(first,.93,.005),ring(first,.89,.16),ring(first,.8,.42)],'Graphite',s>0)
    grid([ring(first,.8,.42),ring(first,0,.54)],'Void',s>0)

def mirage():
    shell(fair([(-5.96,1.54,.66,.65,.65),(-5.44,1.54,.7,.72,.69),
        (-4.2,1.49,.745,.79,.69),(-2.2,1.44,.78,.87,.71),(-.3,1.43,.78,.84,.72),
        (1.32,1.43,.735,.81,.716),(2.47,1.41,.674,.82,.68),(2.95,1.4,.648,.78,.668),
        (3.36,1.39,.626,.311,.644),(3.67,1.37,.615,.297,.62),(4.65,1.31,.558,.321,.57),
        (5.28,1.25,.515,.333,.517),(5.89,1.19,.47,.461,.46),(6.1,1.16,.437,.436,.43)]),
        'mirage',lambda x,y,z,a:((x+6)/14,(a+pi/2)/tau),seams=[-5.45,-3,.4,5.88])
    shell(fair([(6.085,1.16,.44,.44,.433),(6.6,1.12,.364,.36,.359),
        (7.21,1.06,.228,.22,.21),(7.81,1.01,.058,.06,.058),(7.99,.99,.001,.001,.001)]),
        'Radome',seams=[6.11])
    cockpit([(2.95,1.799,.321,.387),(3.268,1.768,.388,.485),
        (3.625,1.738,.427,.537),(3.987,1.708,.441,.564),(4.28,1.68,.428,.563),
        (4.63,1.647,.395,.503),(4.891,1.626,.356,.385),(5.27,1.606,.256,.184),
        (5.548,1.588,.122,.043)],[(4.054,2.067,0)],'Sky',hoops=[0,6])
    shell([(4.51,1.693,.298,.012,.06),(4.694,1.692,.319,.135,.089),
           (5.217,1.622,.211,.081,.069),(5.495,1.597,.098,.02,.025)],'Graphite',joint='Cockpit')
    nozzle(-6.547,1.54,0,.647)
    for s in SIDES:
        idx=str(int(s>0))
        duct(s,[(3.48,1.31,.649,.518,.536,.098),(3.19,1.31,.64,.555,.575,.045),
            (2.43,1.34,.57,.621,.601,0),(1.03,1.4,.465,.615,.61,0),
            (-.68,1.42,.34,.52,.535,0),(-2,1.44,.22,.46,.39,0)],
            'cheek'+idx,lambda x,y,z,a:((x+2)/5.6,(a+pi/2)/pi),d=True)
        pipe([(3.04,1.33,s*.651),(3.42,1.33,s*.651),(3.997,1.34,s*.651)],
             [.26,.205,.003],'Titanium',n=32)
        wing([(.89,2.88,1.94,1.62,.023),(1.32,2.28,1.97,1.64,.007)],s,'Sky',lines=False)
        plan=[(.38,2.95,-4.55,1,.173),(1.11,2.12,-4.4,1,.137),(1.65,1.23,-4.37,1,.116),
              (2.8,-.46,-4.33,1,.084),(4.36,-2.81,-4.26,1,.048),(4.527,-3.16,-4.22,1,.024)]
        uv=lambda x,y,z,f:((x+5)/8,(5+f*abs(z))/10)
        wing(plan[:2],s,'delta'+idx,uv=uv,lines=False)
        wing(plan[1:],s,'delta'+idx,uv=uv,hinge=lambda st:(st[1]+3.45)/(st[1]-st[2]),joint='Elevon '+str(s))
        pipe([(-4.42,1,s*4.513),(-4.13,1,s*4.513),(-3.13,1,s*4.513),(-3.04,1,s*4.513)],
             [.018,.052,.039,.001],'Sky')
        ball((-3.25,1.012,s*4.549),(.074,.024,.016),'Red' if s<0 else 'Green')
        pipe([(-.6,.862,s*.875),(1.68,.87,s*.886),(2.23,.9,s*.9)],[.08,.067,.029],'Titanium')
    fin([(1.96,.52,-5.39,.16),(2.22,-.17,-5.41,.14),(2.55,-1.74,-5.47,.12),
         (2.82,-2.22,-5.51,.108),(4.13,-4.03,-5.71,.06),(4.62,-4.74,-5.78,.045),
         (4.70,-4.89,-5.7,.012)],['port','starboard'],lambda x,y:((x+6)/7,(y-1.9)/3),
         lambda y:-4.72-.26*(y-2.35))
    pipe([(-5.94,4.14,0),(-5.69,4.14,0),(-4.16,4.14,0),(-3.99,4.14,0)],[.022,.079,.063,.01],'Sky')
    pipe([(5.54,1.52,.32),(6.23,2.067,.49),(6.54,2.093,.51)],[.072,.048,.042],'Graphite',n=16)
    pipe([(6.52,2.093,.51),(6.62,2.093,.51),(6.68,2.093,.51)],[.07,.062,.015],'Titanium',n=16)

def section(rows,x):
    for a,b in zip(rows,rows[1:]):
        if x<=b[0]:
            f=(x-a[0])/(b[0]-a[0])
            return [u+(v-u)*f for u,v in zip(a,b)]
    return rows[-1]

def width(rows,x,y,power=1):
    _,h,w,t,b=section(rows,x)
    return w*max(0,1-abs((y-h)/(t if y>h else b))**(2/power))**(power/2)

def stencil(label,x,y,w,h,side,project,paint):
    curve=bpy.data.curves.new('Stencil','FONT')
    curve.body=label
    curve.align_x='CENTER'
    curve.align_y='CENTER'
    curve.resolution_u=4
    obj=bpy.data.objects.new('Lettering',curve)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.update()
    mesh=obj.to_mesh()
    verts,uv,faces=batches['Hull',paint]
    k=len(verts)
    for v in mesh.vertices:
        xx=x+side*w*v.co.x/obj.dimensions.x
        yy=y+h*v.co.y/obj.dimensions.y
        verts.append((xx,-side*project(xx,yy),yy))
        uv.append((0,0))
    for poly in mesh.polygons:
        faces.append(tuple(k+i for i in poly.vertices))
    obj.to_mesh_clear()
    bpy.data.objects.remove(obj,do_unlink=True)

def phantom_roundels(aft):
    """Paint the upper wings and unwrap both engine fairings into the unused
    upper strip of the body atlas. The original z + .72*y projection folds
    over the shoulder, so it cannot carry a single undistorted roundel."""
    import numpy as np

    def pixels(key):
        image = next(n.image for n in material(key).node_tree.nodes if n.type=='TEX_IMAGE')
        w,h = image.size
        rgba = np.empty((h,w,4),dtype=np.float32)
        image.pixels.foreach_get(rgba.ravel())
        # Blender stores pixels bottom up. Work in the source canvas direction.
        return image,rgba[::-1]

    def pack(image,rgba):
        image.pixels.foreach_set(rgba[::-1].ravel())
        image.update()
        image.pack()

    def mark(rgba,dx,dy,r):
        # Coverage in aircraft metres, with a one-texel antialiased edge.
        d = np.hypot(dx,dy)
        edge = np.hypot(*np.gradient(d)).clip(min=1e-6)
        for k,key in [(1,'Green'),(2/3,'Ivory'),(1/3,'Red')]:
            # For these byte PNGs Blender exposes sRGB channel values.
            rgb = np.array(list(bytes.fromhex(palette[key])))/255
            alpha = np.clip((k*r-d)/edge+.5,0,1)[...,None]
            rgba[...,:3] += alpha*(rgb-rgba[...,:3])

    wing_image,wing_map = pixels('phantomwing')
    h,w = wing_map.shape[:2]
    x = (np.arange(w)+.5)*14/w-10
    z = (np.arange(h)[:,None]+.5)*12/h-6
    mark(wing_map,x+2.6,abs(z)-3,.541)
    pack(wing_image,wing_map)

    image,body = pixels('phantombody')
    h,w = body.shape[:2]
    # Two padded UV islands. Only the painted arc (-30 to 210 degrees)
    # needs space here. The remaining faces already use the belly chart.
    x0 = (aft[0][0]+aft[-1][0])/2
    scale = 2
    mid = 5.5
    def uv(side):
        def project(x,y,z,a):
            angle = a if side>0 else pi-a
            return (.5+side*.25+(x-x0)*scale/20, (mid+angle-pi/2+7)/15)
        return project

    rows = np.arange(int((mid+7-2.3)*h/15),int((mid+7+2.3)*h/15))
    angle = (rows[:,None]+.5)*15/h-7-mid+pi/2
    stations = np.array(aft).T
    for side in SIDES:
        cols = np.arange(w//2)+(w//2 if side>0 else 0)
        x = x0+((cols+.5)/w-.5-side*.25)*20/scale
        height,width,up,down = [np.interp(x,stations[0],v) for v in stations[1:]]
        y = height+np.sin(angle)*np.where(np.sin(angle)>0,up,down)
        z = side*(.65+width*np.cos(angle))
        # Bilinear sampling preserves the camouflage across the UV seams.
        u = (x+10)*w/20-.5
        v = (z+.72*y+7)*h/15-.5
        i,j = u.astype(int),v.astype(int)
        def line(row):
            return body[row,i]+(u-i)[:,None]*(body[row,i+1]-body[row,i])
        patch = line(j)
        patch += (v-j)[...,None]*(line(j+1)-patch)
        mark(patch,x+5.39,np.where(angle<pi/2,y-1.306,1),.303)
        body[rows[:,None],cols] = patch
    pack(image,body)
    return uv

def phantom():
    palette['Olive']='354235'
    body=fair([(-9,1.64,.01,.01,.01),(-8.57,1.63,.365,.156,.159),(-7.65,1.59,.565,.24,.207),
       (-6.6,1.3,.807,.593,.41),(-5.5,1.12,1.106,.84,.83),(-3.55,1.09,1.27,.974,.931),
       (-1.6,1.087,1.344,1.037,.902),(-.21,1.099,1.198,1.178,.871),
       (.74,1.12,1.076,.666,.829),(2.3,1.163,.923,.585,.736),(3.45,1.15,.85,.536,.689),
       (4.6,1.1,.791,.615,.612)])
    uv=lambda x,y,z,a:((x+10)/20,(z+y*.72+7)/15)
    shell(body,'phantombody',uv,power=.87,seams=[-7,-3.6,-1.7])
    forebody=[body[-1],(5.19,1.065,.725,.594,.584),
              (5.82,.971,.633,.55,.548),(6.55,.877,.513,.499,.48)]
    shell(forebody,'Olive',power=.87,seams=[5.82])
    shell(fair([(6.55,.877,.513,.499,.48),(7.22,.823,.447,.42,.408),(8.2,.774,.318,.311,.278),
        (9.17,.741,.129,.117,.11),(9.67,.74,.024,.021,.022)]),'Seal',seams=[6.58])
    pipe([(9.65,.74,0),(10.05,.74,0)],[.026,.002],'Nickel')
    shell(fair([(4.3,.64,.04,.05,.04),(5,.533,.19,.139,.129),(6.15,.433,.188,.196,.134),
           (7.02,.413,.18,.166,.127),(7.69,.418,.113,.09,.081)]),'Pale',power=.76)
    ball((7.698,.417,0),(.061,.083,.103),'Seal')
    cockpit([(-.331,1.845,.321,.382),(.256,1.819,.494,.581),(1.04,1.805,.517,.63),
         (1.76,1.798,.506,.604),(2.091,1.769,.486,.555),(2.356,1.758,.48,.567),
         (3.191,1.692,.469,.571),(3.756,1.654,.44,.487),(4.709,1.58,.26,.061)],
         [(1.26,2.185,0),(3.19,2.019,0)],'Camo',hoops=[0,1,4,5,7,8])
    # Canopy sill, seat decks and the dark upper coaming behind each hood.
    for x,y,w in [(1.89,1.79,.435),(3.974,1.672,.381)]:
        ball((x,y+.083,0),(.392,.148,w),'Graphite','Cockpit',24)
    for x in [.32,2.331]:
        ball((x,1.958 if x<1 else 1.912,0),(.101,.298,.36),'Graphite','Cockpit',24)
    wingUV=lambda x,y,z,f:((x+10)/(14 if f>0 else 20),(z+6)/12)
    aft=fair([(-7.76,.9,.647,.652,.647),(-7.2,.927,.706,.72,.694),(-6.48,.96,.754,.78,.74),
        (-5.58,.99,.775,.83,.77),(-4.52,1.01,.779,.817,.78),(-3.47,1.04,.723,.772,.706),(-2.31,1.06,.571,.564,.52)])
    aft_uv=phantom_roundels(aft[6:])
    for s in SIDES:
        # Follow the cheek curvature so warning decals remain legible on both sides.
        def cheek(x,y):
            return x,y,s*(width(forebody,x,y,.87)+.008)
        for scale,paint in [(1,'Pale'),(.84,'Red')]:
            patch=[]
            for j in range(7):
                t=j/6
                y=1.316+scale*(.079-.216*t)
                patch.append([cheek(5.016+scale*(1-t)*.154*u,y) for u in (-1,0,1)])
            if paint=='Red':
                patch=[[(x,y,z+s*.003) for x,y,z in row] for row in patch]
            grid(patch,paint,s>0)
        grid([[cheek(x,y) for x in (4.791,4.92,5.04,5.151)] for y in (1.058,1.113)],'Amber',s<0)
        for x in (4.692,5.58,6.34):
            pipe([cheek(x,y) for y in (.806,.988,1.124,1.294)],.004,'Seam')
        shell(aft[:7],'Titanium',z=s*.65,seams=[-7.22,-6.76])
        for x in (-7.45,-7.08,-6.794):
            _,h,w,t,b=section(aft,x)
            pipe([(x,h+t*sin(a),s*(.65+(w+.004)*cos(a))) for a in
                 [i*pi/32 for i in range(-13,15)]],.006,'Blade',n=5)
        shell(aft[6:],'phantombody',aft_uv(s),z=s*.65)
        nozzle(-8.36,.9,s*.65,.649)
        duct(s,[(3.63,1.088,1.171,.318,.581,.112),(3.41,1.1,1.151,.378,.627,.064),
            (2.31,1.1,1.05,.488,.685,0),(.1,1.083,.986,.538,.711,0),
            (-2.06,1.037,.941,.527,.634,0),(-3.68,1.02,.824,.541,.534,0)],
            'phantombody',uv,shape=.61,lip='Camo')
        # Bleed plate with a kinked leading edge and vertical perforations.
        plate=[(4.034,.5,s*.902),(4.391,.971,s*.828),(4.235,1.421,s*.851),(4.011,1.682,s*.903)]
        grid([plate,[(3.4,y,s*.937) for x,y,z in plate]],'Camo',s<0)
        pipe(plate,.017,'Sand')
        for i in range(9):
            pipe([(3.776,.722+i*.086,s*.927),(4.065,.742+i*.086,s*.9)],.007,'Burnt',n=5)
        inner=[(.69,2,-4.42,.65,.209),(1.52,1.09,-4.59,.65,.177),(2.4,.11,-4.775,.65,.143),
               (3.26,-.862,-4.9,.65,.105),(4.1,-1.8,-5,.65,.076)]
        wing(inner,s,'phantomwing','phantombelly',wingUV,lambda st:.876,'Elevon '+str(s))
        wing([inner[-1],(4.22,-1.87,-5.052,.691,.073),(5.71,-3.28,-5.398,1.17,.041),
              (5.85,-3.56,-5.32,1.202,.024)],s,'phantomwing','phantombelly',wingUV)
        wing([(1.145,-5.67,-7.95,.96,.126),(1.6,-5.97,-8.074,.796,.086),
              (3.199,-7.104,-8.703,.156,.031)],s,'phantomwing','phantombelly',wingUV)
        stencil('IIAF',.373,1.089,.856,.346,s,lambda x,y:1.539+.003*x-.035*(y-1.09)**2,'Seal')
        for x in (-1.42,1.53,2.29):
            length=1.532 if x<0 else 1.548
            pipe([(x,y,s*(length-.178*abs(y-1.1)**3)) for y in (.7,.866,1,1.14,1.32,1.48)],.006,'Camo')
        ball((-3.83,1.21,s*5.824),(.165,.049,.043),'Green' if s>0 else 'Red')
    # The flash follows the fin artwork, with green above white above red.
    fin([(1.51,-3.48,-7.926,.159),(1.995,-3.87,-7.838,.147),(2.413,-4.267,-7.797,.121),
         (4.526,-5.695,-7.629,.061),(4.714,-5.866,-7.602,.036)],
         ['phantomfin']*2,lambda x,y:((x+8)/4.8,(y-.9)/4))
    pipe([(-7.86,4.599,0),(-7.46,4.599,0),(-5.771,4.599,0),(-5.638,4.599,0)],
         [.008,.095,.089,.01],'Camo',n=16)

def display_body(stations, canopy, seats, hoops, tiger=False):
    """Continuous deck, canopy and windscreen sharing the same sill vertices.
    Sections give x, centre height, beam radius, keel depth, sill height,
    sill half-width and roof height. The canopy is an opening in this loft."""
    paint = 'tiger' if tiger else 'athosbody'
    frame = 'CrownGreen' if tiger else 'Ivory'
    joint = 'Cockpit'
    rows = fair(stations,4)
    start,stop = [4*i for i in canopy]
    # The frames rake aft with the glass. The forward windscreen converges
    # to the deck and the rear arc continues into the solid spine.
    def roof(st,t):
        x,h,w,b,sill,r,peak=st
        rise=(peak-sill)*sin(t)
        return x-(.18 if tiger else .32)*rise,sill+rise,r*cos(t)

    for s in SIDES:
        sides=[]
        tops=[]
        for st in rows:
            x,h,w,b,sill,r,peak=st
            def chart(px,y,z,f):
                if tiger:
                    return px,y,z,(px+7)/15,f
                return px,y,z,(px+8)/16,.5+s*(.5-f/2)
            half=[]
            for j in range(17):
                a=(j-12)*pi/24
                # Preserve the physical aspect of the crown on both cheeks.
                if j<=12:
                    u=sin(a)
                    y=h+b*sp(u,.76 if tiger and x<0 else 1)
                    z=w*sp(cos(a),.73 if tiger and x<0 else 1)
                    f=j/24
                else:
                    t=(j-12)/4
                    y=h+(sill-h)*t
                    z=w+(r-w)*t*t
                    f=.5+t*(.225 if tiger else .177)
                if tiger:
                    blend=max(0,min(1,(x-1.6)*4,(3-x)*3))
                    f+=blend*max(0,min(1,(j-7)/3))*(.5+(y-1.6)/2-f)
                elif j>=8:
                    # Ease into the badge chart without bending the white
                    # fuselage stripe or introducing a step at the boundary.
                    blend=max(0,min(1,(x-1.85)/.6,(3.77-x)/.6))
                    y+=blend*(1.135+(j-8)*.46/8-y)
                    if blend:
                        z=w*sqrt(max(0,1-((y-h)/b)**2)) if y<h else w+(r-w)*((y-h)/(sill-h))**2
                    if j==8:
                        f+=blend*(1-2.057/pi-f)
                half.append(chart(x,y,s*z,f))
            sides.append(half)
            tops.append([chart(px,y,s*z,half[-1][4] + (1-half[-1][4])*j/16 if tiger else .677+.323*j/16)
                for j in range(17) for px,y,z in [roof(st,j*pi/32)]])
        def station(x):
            return next(i for i,row in enumerate(rows) if row[0]==x)
        if tiger:
            # Use the actual keel, shoulder and raked spine vertices. The
            # exhaust sleeves extend through this bulkhead and hide its centre.
            x,h=stations[0][:2]
            edge=[p[:3] for p in sides[0]+tops[0][1:]]
            inset=[(x+.016,h+.955*(y-h),.955*z) for _,y,z in edge]
            grid([edge,inset],'Titanium',s<0)
            cap(inset,(x+.016,h,0),'Blade',s<0)
            cut=station(1.26)
            grid([[(x,y,z,(x+7)/9,.5-abs(z)/8.5) for x,y,z,*_ in row[:10]]
                  for row in sides[:cut+1]],'tigerWing',s>0)
            grid([row[9:] for row in sides[:cut+1]],paint,s>0)
            grid(sides[cut:],paint,s>0)
        else:
            # Give the badge a dedicated patch of the skin with planar UVs.
            left,right=station(2.45),station(3.17)
            grid(sides[:left+1],paint,s>0)
            grid(sides[right:],paint,s>0)
            grid([row[:9] for row in sides[left:right+1]],paint,s>0)
            grid([[(x,y,z,.5+s*(x-2.81)/.72,(y-1.135)/.46) for x,y,z,*_ in row[8:]]
                  for row in sides[left:right+1]],'athosBadge',s>0)
        if tiger and s<0:
            # Port-only filler markings use the spare strip at the right
            # of the body texture. Keep the starboard side unmarked.
            left,right=station(-1.22),station(.22)+1
            grid(tops[:left+1],paint,s>0)
            grid([[(x,y,z,u+7.38/15,v) for x,y,z,u,v in row]
                  for row in tops[left:right+1]],paint,s>0)
            grid(tops[right:start+1],paint,s>0)
        else:
            grid(tops[:start+1],paint,s>0)
        grid(tops[stop:],paint,s>0)
    glass=[[roof(st,i*pi/32) for i in range(33)] for st in rows[start:stop+1]]
    grid(glass,'Hood',True,joint)
    grid([[row[0],row[-1]] for row in glass],'Graphite',True,joint)
    for row in (glass[0],glass[-1]):
        grid([row,[(x,row[0][1]-.01,z) for x,y,z in row]],'Seal',row is glass[-1],joint)
    for col in (0,-1):
        rail=[row[col] for row in glass]
        pipe(rail,.019,frame,joint)
        pipe([(x,y+.018,z*.99) for x,y,z in rail],.009,'Seal',joint)
    if not tiger:
        # White rear bow continues into the dorsal fairing.
        pipe(glass[0],.021,frame,joint,12)
    for index in hoops:
        arch=glass[4*index-start]
        pipe(arch,.021 if tiger else .024,frame,joint,12)
        pipe([(x+.023,y-.002,z) for x,y,z in arch],.007,'Seal',joint)
    crew(seats,True,joint,True)

def tiger():
    palette['CrownGreen']='005939'
    display_body([
        (-6.13,1.56,.674,.38,1.836,.469,1.97),(-5.65,1.563,.703,.442,1.89,.51,2.01),
        (-4.65,1.58,.736,.51,1.96,.615,2.10),(-3.64,1.6,.794,.58,2,.56,2.177),
        (-2.48,1.61,.829,.621,2.025,.56,2.225),(-1.22,1.6,.762,.63,2.04,.482,2.30),
        (.22,1.6,.648,.63,2.05,.429,2.435),(1.26,1.6,.569,.61,2.054,.384,2.537),
        (1.66,1.6,.548,.59,2.052,.368,2.566),(1.98,1.6,.54,.579,2.05,.365,2.579),
        (2.31,1.594,.526,.55,2.04,.358,2.561),(2.62,1.583,.513,.54,2.022,.343,2.515),
        (2.91,1.57,.498,.51,2.003,.32,2.42),(3.36,1.54,.48,.48,1.978,.255,2.206),
        (3.836,1.516,.455,.451,1.935,.075,1.948),(4.34,1.485,.432,.418,1.874,.139,1.907),
        (4.856,1.44,.406,.39,1.796,.171,1.837),(5.4,1.396,.36,.34,1.691,.173,1.735),
        (5.92,1.342,.293,.307,1.603,.151,1.653)],
        (8,14),[(2.16,2.344,0)],[8,12],True)
    shell(fair([(5.92,1.342,.293,.311,.307),(6.41,1.341,.225,.245,.224),
               (7,1.34,.097,.097,.098),(7.314,1.34,.014,.012,.014)]),'Seal')
    pipe([(7.298,1.34,0),(8.01,1.34,0)],[.02,.004],'Titanium')
    # Centre fairing under the fin, with a recessed metal end cover.
    housing=[(-6.66,1.812,.134,.112,.112),(-6.62,1.815,.14,.12,.12),
             (-6.14,1.855,.155,.14,.14),(-5.59,1.90,.12,.14,.14)]
    shell(housing,'Ivory')
    shell([(-6.672,1.812,.12,.10,.10),housing[0]],'Seal')
    cap([(-6.672,1.812+.1*sin(tau*i/48),.12*cos(tau*i/48)) for i in range(49)],
        (-6.663,1.812,0),'Blade')
    uv=lambda x,y,z,f:((x+7)/9,.5+f*abs(z)/8.5)
    for s in SIDES:
        nozzle(-6.663,1.56,s*.341,.335)
        shell([(-6.457,1.56,.326,.331,.331),(-6.109,1.56,.346,.357,.367),
              (-5.631,1.57,.352,.387,.374)],'Titanium',z=s*.343,seams=[-6.1])
        duct(s,[(1.51,1.606,.736,.196,.359,.20),(1.01,1.607,.719,.268,.375,.084),
              (.019,1.59,.619,.354,.444,0),(-1.699,1.57,.484,.416,.47,0),
              (-3.76,1.575,.405,.321,.381,0)],'tigerDuct'+str(int(s>0)),
              lambda x,y,z,a:((x+5)/7,(y-1)/1.4),shape=.56,lip='Ivory')
        wing([(.49,.489,-3.01,1.425,.105),(.954,1.028,-2.94,1.425,.1),
            (1.295,.51,-2.9,1.425,.094),(1.48,-.365,-2.885,1.425,.086),
            (2.12,-.765,-2.82,1.425,.073)],s,'tigerWing',uv=uv,lines=False)
        wing([(2.12,-.765,-2.82,1.425,.073),(3.3,-1.51,-2.69,1.425,.051),
               (4.012,-1.96,-2.62,1.425,.032)],s,'tigerWing',uv=uv,
               hinge=lambda st:(st[1]+2.22)/(st[1]-st[2]),joint='Aileron '+str(s),lines=False)
        wing([(.456,-4.25,-6.03,1.52,.079),(.73,-4.45,-6.01,1.52,.069),
              (2.139,-5.406,-5.84,1.52,.021)],s,'tigerWing',uv=uv,
              hinge=lambda st:0,joint='Stabilator '+str(s),lines=False)
        ball((-2.461,1.425,s*3.565),(.061,.039,.061),'Green' if s>0 else 'Red','Aileron '+str(s))
        # Empty wingtip rails extend well ahead of the leading edge.
        shell([(x,1.425,w,h,h) for x,w,h in [(-3.008,.001,.001),(-2.97,.047,.045),
            (-2.67,.061,.061),(-2.602,.082,.069),(-1.936,.082,.069),
            (-1.83,.078,.058),(-.794,.078,.058),(-.476,.052,.045),
            (-.315,.026,.032),(-.304,0,0)]],'CrownGreen',z=s*3.983,power=.46,n=24)
        ball((-2.018,1.44,s*4.061),(.047,.018,.004),'Green' if s>0 else 'Red')
        pipe([(3.69,1.816,s*.291),(4.34,1.75,s*.276)],[.026,.018],'Titanium')
    fin([(1.93,-3.04,-6.29,.116),(2.376,-3.772,-6.225,.056),(2.68,-4.04,-6.164,.052),
         (3.996,-5.056,-5.885,.028),(4.076,-5.159,-5.837,.017)],
         ['tigerFin']*2,lambda x,y:((x+6.6)/3.6,(y-1.8)/2.6),lambda y:-5.96+.15*(y-2))

def alpha():
    uv=lambda x,y,z,a:((x+8)/16,.75-a/tau)
    display_body([
        (-5.899,1.55,.008,.013,1.56,.006,1.565),(-5.264,1.533,.205,.207,1.686,.14,1.744),
        (-4.169,1.509,.301,.302,1.739,.207,1.834),(-2.89,1.484,.411,.387,1.792,.29,1.925),
        (-1.63,1.46,.51,.51,1.817,.356,2.064),(-.935,1.464,.54,.546,1.824,.39,2.18),
        (-.41,1.462,.548,.544,1.824,.401,2.257),(.11,1.451,.541,.54,1.806,.418,2.297),
        (.78,1.44,.531,.528,1.773,.425,2.319),(1.59,1.413,.51,.499,1.71,.42,2.299),
        (2.1,1.394,.504,.481,1.654,.418,2.249),(2.45,1.379,.5,.477,1.595,.416,2.189),
        (2.81,1.367,.49,.466,1.595,.404,2.113),(3.17,1.349,.472,.453,1.595,.38,2.004),
        (3.55,1.318,.452,.435,1.563,.343,1.869),(3.954,1.297,.411,.416,1.533,.276,1.718),
        (4.436,1.26,.355,.368,1.532,.142,1.58),(4.793,1.232,.312,.312,1.45,.195,1.512),
        (5.364,1.18,.207,.19,1.315,.138,1.372),(5.902,1.156,.063,.064,1.201,.045,1.219),
        (6.1,1.153,.014,.017,1.165,.009,1.17)],
        (6,16),[(.68,2.101,0),(2.647,1.943,0)],[9,13])
    plan=lambda x,y,z,f:((x+8)/16,(z+6)/12)
    for s in SIDES:
        duct(s,[(1.421,1.352,.728,.228,.307,.095),(.929,1.351,.601,.36,.33,.041),
              (-.282,1.298,.564,.378,.413,0),(-1.51,1.263,.552,.342,.358,0),
              (-2.442,1.244,.511,.231,.237,0)],'athosduct',uv,shape=.81,lip='Marine')
        nozzle(-2.694,1.244,s*.512,.231)
        wing([(.355,1.296,-2.14,1.83,.129),(1.22,.96,-2.07,1.858,.115),
              (3.25,-.13,-1.85,1.79,.072),(4.45,-.843,-1.642,1.708,.039),
              (4.55,-.947,-1.571,1.689,.02)],s,'athoswing','athosbelly',plan)
        wing([(.134,-3.42,-5.202,1.418,.077),(1.858,-4.474,-5.499,1.54,.034),
              (2.029,-4.677,-5.485,1.559,.02)],s,'athoswing','athosbelly',plan)
        ball((-1.09,1.7,s*4.527),(.123,.038,.023),'Green' if s>0 else 'Red')
        for z in [1.617,2.849,3.631]:
            ball((-1.778,1.78-.053*(z-1.62),s*z),(.388,.061,.041),'Marine')
    fin([(1.641,-2.611,-5.767,.117),(2.073,-3.187,-5.651,.091),
        (2.437,-3.471,-5.561,.069),(3.827,-4.377,-5.492,.034),
        (3.906,-4.527,-5.471,.02)],['athosFin0','athosFin1'],lambda x,y:((x+8)/8,y/6))
    pipe([(-5.531,3.842,0),(-4.427,3.842,0)],.054,'Marine')
    # Centreline smoke tank and tapered nose cap.
    shell(fair([(-1.88,1.01,.018,.026,.015),(-1.4,.936,.212,.208,.212),
        (-.54,.88,.283,.24,.286),(.485,.894,.286,.275,.267),
        (1.149,.93,.194,.194,.154),(1.392,.961,.012,.013,.012)]),'Pale',seams=[-.54,.485])
    ball((6.043,1.155,0),(.066,.041,.046),'Nickel')

def robin_skin():
    # The two stripes share the hull's depth at every view angle. The UV
    # follows the rise at the tail and mirrors across the crown and belly.
    import numpy as np
    path = WORK/'paint/robinSkin.png'
    path.parent.mkdir(parents=True,exist_ok=True)
    pixels = np.ones((8,2048,4),dtype=np.float32)
    angles = (np.arange(2048)+.5)/512-2
    for lo,hi,key in [(-2,2,'Cream'),(-.261,-.183,'Red'),(-.098,.124,'Navy')]:
        pixels[:,(angles>=lo)&(angles<hi),:3] = [
            (v/255)**2.2 for v in bytes.fromhex(palette[key])]
    img = bpy.data.images.new('Robin stripes',width=2048,height=8,float_buffer=True)
    img.pixels.foreach_set(pixels.ravel())
    img.file_format='PNG'
    img.filepath_raw=str(path)
    img.save()
    bpy.data.images.remove(img)
    return lambda x,y,z,a: (.5+(asin(sin(a))-.112*max(0,-x-.57))/4,.5)

def robin():
    palette['Cream']='f5edd9'
    hull=fair([(-3.618,.615,.024,.029,.031),(-3.35,.612,.112,.121,.122),
         (-2.65,.625,.23,.234,.236),(-1.68,.575,.41,.352,.355),(-.88,.515,.568,.398,.395),
         (.05,.5,.625,.397,.394),(.76,.515,.621,.384,.384),(1.24,.595,.586,.404,.405),
         (1.526,.64,.557,.371,.373),(2.26,.655,.497,.298,.299),
         (2.647,.668,.443,.251,.26),(2.821,.679,.38,.215,.198),(2.881,.681,.206,.149,.154)])
    # Open the cabin above the rails to expose the live instrument panel.
    for i,(x,y,w,up,down) in enumerate(hull):
        if -1.32<x<1.34:
            hull[i]=(x,y,w,min(up,.28),down)
    shell(hull,'robinSkin',robin_skin(),power=.74,seams=[1.525,2.67])
    cockpit([(-1.425,.83,.393,.11),(-1.105,.841,.502,.394),(-.695,.854,.554,.662),
         (-.174,.864,.588,.791),(.337,.881,.586,.791),(.631,.889,.59,.726),
         (.923,.914,.558,.541),(1.259,.953,.519,.227),(1.411,.977,.458,.028)],
         [(.039,1.359,-.274)],'Cream',False,hoops=[1,5,8])
    # A short cylindrical backplate covers the blade roots. The spinner
    # tapers to the shaft axis with a finite slope at the tip.
    spinner = [(2.88,.681,.194,.194,.194),(2.965,.681,.194,.194,.194)]
    for i in range(1,21):
        t = i / 20
        radius = .194 * (1-t) * (1+.6*t)
        spinner.append((2.965+.365*t,.681,radius,radius,radius))
    shell(spinner,'Red')
    # The animated panel sits at x=.9. Roll the instrument hood into the
    # windscreen and keep the lower edge beneath the sliding canopy rails.
    shell([(.902,.91,.475,.192,.192),(.929,.91,.487,.201,.194),
           (1.032,.918,.474,.19,.198),(1.201,.927,.417,.126,.184),
           (1.295,.934,.32,.034,.146),(1.31,.929,0,0,0)],'Graphite',power=.32)
    pipe([(.906,1.084-.017*t*t,.478*t) for t in (i/10 for i in range(-10,11))],
         .021,'Seal')
    for s,hand in zip(SIDES,['left','right']):
        # The pilot already has a seat attached to the hideable cockpit.
        for x in [.01,-.65]:
            z=s*(.24 if x<0 else .266)
            ball((x,.87,z),(.247,.085,.224),'Seam')
            if x<0 or s>0:
                ball((x-.183,1.03,z),(.094,.227,.221),'Seam')
                ball((x-.196,1.193 if x<0 else 1.232,z),(.065,.085,.126),'Graphite')
                for edge in SIDES:
                    pipe([(x-.117,.96,z+.145*edge),(x-.146,1.185,z+.134*edge)],
                         .009,'Steel')
        pipe([(.397,.764,s*.266),(.32,.969,s*.266)],.014,'Nickel')
        ball((.314,.982,s*.266),(.027,.054,.024),'Graphite')
        # Terminate the brace inside the bow so its open end is concealed.
        pipe([(.534,.895,s*.569),(.575,1.234,s*.517),(.631,1.443,s*.381)],.013,'Navy')
        for x in [1.587,1.917,2.24,2.529]:
            y=.789
            ball((x,y,s*(width(hull,x,y,.74)+.004)),(.013,.013,.008),'Titanium',n=8)
        pipe([(1.576,.723,s*(width(hull,1.576,.723,.74)+.004)),
              (2.291,.718,s*(width(hull,2.291,.718,.74)+.005)),
              (2.646,.714,s*(width(hull,2.646,.714,.74)+.005))],.0035,'Seam')
        ball((2.81,.762,s*.276),(.069,.065,.108),'Graphite')
        ball((2.849,.762,s*.276),(.039,.046,.086),'Void')
        for i in range(3):
            x=1.625+.085*i
            pipe([(x,.405,s*(width(hull,x,.405,.74)+.004)),
                  (x-.022,.478,s*(width(hull,x-.022,.478,.74)+.003)),
                  (x-.04,.537,s*(width(hull,x-.04,.537,.74)+.004))],.012,'Seam')
        # A continuous cockpit shoulder wraps into the sliding rails.
        pipe([(-1.36,.836,s*.414),(-.823,.862,s*.562),(.584,.881,s*.587),
             (1.319,.966,s*.49)],.016,'Navy')
        ball((.479,.813,s*.539),(.078,.013,.024),'Nickel')
        wing([(.3,.99,-.72,.31,.095),(.62,.99,-.72,.31,.095)],s,'Cream',lines=False)
        wing([(.62,.99,-.72,.31,.095),(2.64,.99,-.72,.31,.095)],s,'Cream',
             hinge=lambda st:.735,joint=hand+'Flap')
        def station(z):
            k=z-2.64
            return z,.99-.285*k,-.72+.135*k,.31+.2493*k,.095-.019*k
        for z1,z2,key in [(2.64,3.862,'Cream'),(3.862,3.918,'Navy'),(3.918,3.977,'Cream'),(3.977,4.24,'Red')]:
            wing([station(z1),station(z2)],s,key,hinge=lambda st:.75,joint=hand+'Aileron')
        wing([station(4.24),(4.31,.434,-.411,.728,.043),(4.36,.282,-.286,.734,.012)],s,'Red',lines=False)
        ball((.263,.746,s*4.334),(.08,.034,.029),'Green' if s>0 else 'Red')
        for path,key in [([(.036,-2.698,-3.605,.73,.079),(1.366,-2.814,-3.587,.735,.042)],'Cream'),
                         ([(1.366,-2.814,-3.587,.735,.042),(1.611,-2.902,-3.541,.737,.024)],'Red')]:
            wing(path,s,key,hinge=lambda st:0,joint='stabilator',lines=False)
        pipe([(-.021,.336,s*.42),(-.163,-.222,s*1.292)],[.081,.047],'Nickel')
        # Two twisted propeller blades rotate independently of the cowling.
        rows=[]
        for r,w,q in [(.15,.041,0),(.35,.077,.038),(.59,.072,.054),(.79,.051,.041),(.881,.021,.022),(.893,0,.019)]:
            # A closed airfoil remains visible when the pitch is edge-on.
            rows.append([(2.939+w*((.56-.55*r)*cos(a)+(.32-.21*r)*sin(a)),
                          .681+s*r,s*(q+w*cos(a))) for a in (i*tau/16 for i in range(17))])
        grid(rows,'Tyre',False,'Propeller')
    fin([(.669,-2.025,-3.567,.106),(.928,-2.391,-3.611,.099),(1.514,-2.828,-3.511,.062),
        (1.551,-2.855,-3.502,.06),(1.692,-2.983,-3.466,.043),(1.73,-3.076,-3.366,.023)],['Cream']*2,
        hinge=lambda y:-3.066-.203*(y-.73),joint='rudder',
        finish=lambda y,rear:'Navy' if rear else ('Red' if y>=1.55 else 'Cream'))
    # Aft turtledeck rises into the back of the glazing.
    deck=fair([(-2.836,.71,.097,.059,.074),(-2.163,.799,.251,.171,.143),
          (-1.536,.882,.379,.243,.169),(-1.105,.841,.502,.394,.174)])
    shell(deck,'Cream',power=.91)
    def flank(x,y):
        return max(width(hull,x,y,.74),width(deck,x,y,.91))+.009
    for s in SIDES:
        stencil('OPEN SKIES',-1.932,.812,.942,.084,s,flank,'Navy')
        stencil('S A I N T - C Y R',-1.932,.733,.67,.036,s,flank,'Red')
    pipe([(-1.899,.996,0),(-2.054,1.314,0)],[.016,.005],'Cream')
    pipe([(1.586,.326,-.297),(1.559,.204,-.336),(1.379,.143,-.361)],
          [.055,.046,.041],'Burnt',n=16)
    pipe([(1.382,.144,-.361),(1.367,.139,-.363)],[.037,.001],'Void',n=16)
    pipe([(1.968,.442,0),(1.913,-.282,0)],.046,'Titanium')
    # Streamlined fork fairing over the nose leg, with a short exposed strut.
    grid([[(x+.101*cos(i*tau/20),y,.055*sin(i*tau/20)) for i in range(21)]
          for x,y in [(1.976,.336),(1.943,.026),(1.922,-.139)]],'Cream')
    for s in SIDES:
        grid([[(x+.112*cos(i*tau/20),y+.041*sin(i*tau/20),s*(z+.028*sin(i*tau/20)))
               for i in range(21)] for x,y,z in [(-.03,.315,.457),(-.155,-.145,1.206)]],'Cream',s<0)
    for x,z,r in [(-.16,-1.29,.21),(-.16,1.29,.21),(1.91,0,.175)]:
        cy=r-.5
        ball((x,cy,z),(r,r,.435*r),'Tyre',n=24)
        for side in SIDES:
            ball((x,cy,z+side*.4*r),(.35*r,.35*r,.06*r),'Nickel')
        spat=fair([(x+r*u,cy+r*v,r*w,r*h,r*h) for u,v,w,h in
            [(-2.03,.311,.007,.01),(-1.06,.381,.46,.514),(.04,.465,.619,.718),
            (1.032,.423,.498,.54),(1.465,.413,.023,.021)]])
        shell(spat,'Cream',z=z,n=24)
        for s in SIDES:
            pipe([(xx,yy,z+s*w) for xx,yy,w,t,b in spat],.015,'Navy')

def atlas_windows(hull,s):
    # The pilot windows are laid out in front elevation. On the cheeks,
    # project along the diagonal so the side posts stay straight in quarter view.
    def depth(z,y,slope=0):
        lo,hi=16.4,hull[-1][0]
        for _ in range(16):
            x=(lo+hi)/2
            if width(hull,x,y)>z+slope*x:
                lo=x
            else:
                hi=x
        return (lo+hi)/2

    # Lower inside, lower outside, upper outside, upper inside.
    for slope,corners in [
        (0,((.05,1.315),(1.016,1.32),(.883,1.852),(.05,1.875))),
        (1,((1.165,1.174),(1.541,1.084),(1.184,1.836),(1.012,1.85))),
        (1,((1.65,1.073),(2.024,1.024),(1.531,1.776),(1.292,1.821)))
    ]:
        a,b,c,d=[(z-slope*depth(z,y),y) for z,y in corners]
        def point(u,v):
            z,y=[(1-v)*((1-u)*p+u*q)+v*((1-u)*t+u*r) for p,q,r,t in zip(a,b,c,d)]
            x=depth(z,y,slope)
            return x+.038,y,s*(z+slope*x)
        pane=[[point(i/10,j/8) for i in range(11)] for j in range(9)]
        grid(pane,'Visor',s>0)
        seal=pane[0]+[r[-1] for r in pane[1:]]+pane[-1][-2::-1]+[r[0] for r in pane[-2::-1]]
        pipe(seal,.019,'Seal')

def atlas_radome(base):
    # Match the 72 vertices at the end of the hull and drop the centre
    # of the dark mask below the windscreen. The two materials share one seam.
    sections=fair([base,(21.583,-.27,1.123,1.099,1.088),
                   (22.199,-.336,.699,.697,.645),(22.55,-.34,.039,.037,.039)],5)
    def ring(x_at):
        row=[]
        for i in range(73):
            a=tau*i/72-pi/2
            x=x_at(a)
            _,h,w,t,b=section(sections,x)
            y=h+(t if sin(a)>0 else b)*sin(a)
            row.append((x,y,w*cos(a),(x+23)/46,(y+3)/6))
        return row
    shoulder=ring(lambda a:base[0])
    seam=ring(lambda a:base[0]+.018+max(0,sin(a))*(.073+.285*max(0,min(1,(.4-abs(cos(a)))*8))))
    grid([shoulder,seam],'atlasHull',True)
    rows=[seam]+[ring(lambda a:x) for x,*_ in sections if x>base[0]+.39]
    grid(rows,'Graphite',True)
    cap(rows[-1],(22.55,-.34,0),'Graphite',True)

def atlas():
    hull=fair([(-22.55,2.336,.016,.034,.034),(-22.012,2.286,.482,.48,.443),
       (-19.95,2.04,.889,.903,.921),(-16,1.3,1.877,1.723,1.71),(-11.8,.4,2.344,2.323,2.34),
       (-7.6,0,2.736,2.721,2.716),(.01,0,2.82,2.771,2.77),(8,0,2.77,2.747,2.751),
       (13.2,0,2.762,2.762,2.757),(16.4,.02,2.652,2.68,2.685),(17.65,.02,2.52,2.58,2.552),
       (18.49,-.02,2.383,2.399,2.405),(19.25,-.06,2.203,2.161,2.16),
       (20.012,-.13,1.912,1.831,1.842),(20.891,-.224,1.395,1.386,1.38)],4)
    shell(hull,'atlasHull',lambda x,y,z,a:((x+23)/46,(y+3)/6),n=72,seams=[-16,-11.8,8,16.4])
    atlas_radome(hull[-1])
    fin([(2.38,-6.5,-20.6,.59),(3.015,-8.71,-20.71,.499),(3.552,-10.04,-20.902,.448),
        (9.6,-14.989,-22,.296),(10.32,-15.733,-21.776,.261),(10.491,-16.3,-20.207,.167)],['atlasFin']*2,lambda x,y:((x+23)/17,(y-2)/9))
    ball((-18.767,9.824,0),(3.68,.568,.628),'Ash')
    ball((2.21,2.795,0),(.151,.106,.161),'Red')
    pipe([(16.29,2.521,.91),(17.36,2.785,.939),(20.47,3.064,.965)],
         [.22,.135,.089],'Graphite',n=20)
    pipe([(20.44,3.064,.965),(20.66,3.079,.965),(20.746,3.087,.965)],
         [.129,.128,.077],'Titanium',n=20)
    for s in SIDES:
        def point(x,y):
            return x,y,s*(width(hull,x,y)+.036)
        stencil('ARMÉE DE L’AIR ET DE L’ESPACE',10.318,.584,7.752,.33,s,
                lambda x,y:width(hull,x,y)+.037,'Graphite')
        for x in [-1,1.35,3.7,6.01,13.935]:
            ball(point(x,.323),(.104,.126,.041),'Visor')
        atlas_windows(hull,s)
        shell(fair([(x,y,w,h,h) for x,y,w,h in [(-10,-1.05,.05,.052),(-8.63,-1.36,.767,.64),
              (-6.241,-1.502,1.198,1.048),(-2.4,-1.513,1.322,1.222),(2.307,-1.492,1.316,1.166),
              (3.861,-1.44,1.139,1.016),(5.076,-1.39,.656,.62),(5.69,-1.321,.034,.041)]]),
              'Steel',z=s*2.26,seams=[-6.24,-2.4,2.31])
        pipe([(x,y,s*width(hull,x,y)) for x,y in [(-19.631,1.771),(-18.12,1.493),(-15.42,.817),
            (-12.49,.044),(-10.419,-.419),(-10.073,-1.308),(-9.914,-1.894)]],.034,'Ash')
        pipe([(-20.824,3.659,s*.228),(-18.951,3.659,s*.38),(-20.266,9.42,s*.309)],.024,'Ash')
        plan=[(1.55,7.3,-5.15,1.96,.795),(6.45,5.57,-4.65,1.94,.643),
            (13.2,3.13,-4.32,1.67,.462),(19.9,.35,-4.9,1.24,.189),(21.2,-.34,-5.04,1.1,.089)]
        wing(plan,s,'atlasWing',uv=lambda x,y,z,f:((x+6)/14,abs(z)/22))
        wing([(0,-15,-21.2,9.79,.356),(3.9,-17.32,-21.99,9.7,.252),
              (8.52,-19.98,-22.49,9.48,.117),(8.95,-20.51,-22.55,9.44,.064)],s,'Steel')
        for z in [4.614,8.3,11.3,15.5,18.1]:
            ball((-4.32,1.65-.033*z,s*z),(1.28,.214,.16),'Ash')
        ball((-.72,1.106,s*21.104),(.36,.11,.096),'Red' if s<0 else 'Green')
        for i,(z,x) in enumerate([(6,8.3),(13.12,5.97)]):
            joint='Engine '+str(i+(2 if s<0 else 0))
            hand=s*(1 if i else -1)
            shell(fair([(x+u,y,w,h,h) for u,y,w,h in [(-7.77,.84,.429,.435),(-6.326,.866,.746,.794),
                (-3.877,.683,1.013,1.124),(-1.22,.366,1.016,1.037),(-.52,.35,.834,.835),
                (-.12,.38,.555,.638)]]),'Ash',z=s*z,n=32,seams=[x-6.326,x-1.22])
            nozzle(x-8.016,.84,s*z,.439)
            ball((x-.48,-.423,s*z),(.466,.422,.662),'Steel')
            ball((x-.136,-.419,s*z),(.179,.304,.524),'Seal')
            ball((x+.08,.38,s*z),(.671,.441,.441),'Graphite',joint)
            for b in range(8):
                a=b*pi/4
                for sign in SIDES:
                    rows=[]
                    for radius,w,bend in [(.295,.121,0),(.684,.193,-.061),(1.346,.222,-.072),
                        (1.944,.184,.073),(2.413,.141,.32),(2.563,.108,.438),(2.618,.021,.491)]:
                        row=[]
                        for t in (-1,-.5,0,.5,1):
                            offset=hand*(bend+t*w)
                            twist=t*w*(.89-.269*radius)+sign*.037*(1-t*t)
                            row.append((x+twist,.38+radius*cos(a)-offset*sin(a),s*z+radius*sin(a)+offset*cos(a)))
                        rows.append(row)
                    grid(rows[:5],'Seal',hand*sign>0,joint)
                    grid(rows[4:],'Amber',hand*sign>0,joint)

def build(name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    batches.clear()
    paints.clear()
    recipes[name]()
    for (joint,key),(verts,uv,faces) in batches.items():
        mesh=bpy.data.meshes.new(joint+' · '+key)
        mesh.from_pydata(verts,[],faces)
        mesh.materials.append(material(key))
        if key not in palette:
            layer=mesh.uv_layers.new()
            layer.data.foreach_set('uv',[c for loop in mesh.loops for c in uv[loop.vertex_index]])
        mesh.polygons.foreach_set('use_smooth',[True]*len(faces))
        mesh.update()
        obj=bpy.data.objects.new(mesh.name,mesh)
        obj['joint']=joint
        obj['airframe']=name
        bpy.context.collection.objects.link(obj)
    (WORK/'models').mkdir(parents=True,exist_ok=True)
    bpy.ops.file.pack_all()
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(WORK/'models'/(name+'.blend')))
    bpy.ops.export_scene.gltf(filepath=str(OUT/(name+'.glb')),export_format='GLB',export_animations=False,
        export_extras=True,export_cameras=False,export_lights=False)

batches=defaultdict(lambda:([],[],[]))
paints={}
recipes={'mirage':mirage,'phantom':phantom,'f5':tiger,'alpha':alpha,'robin':robin,'atlas':atlas}
for name in (sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []) or recipes:
    build(name)
