"""Generate the French 4-IU Rafale C in clean flight, in metres.
Run in Blender's background Python from the repository root.
Station measurements and livery coordinates follow src/aircraft/parisJets.js
and the 2025 photographic study in data/paris/README.md.
"""
from pathlib import Path
from math import sin, cos, pi, asin, sqrt
from mathutils import Vector
import bpy
import numpy as np

work = Path.cwd() / 'note/rafale-poc'
dest = Path(__file__).parent
bpy.ops.wm.read_factory_settings(use_empty=True)


def paint(name, color, rough=.35, metal=.05, texture=None, coat=0, opacity=1):
    m = bpy.data.materials.new(name)
    if not m.use_nodes:
        m.use_nodes = True
    nodes = m.node_tree.nodes
    link = m.node_tree.links.new
    bs = nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value = (*color, 1)
    bs.inputs['Metallic'].default_value = metal
    bs.inputs['Roughness'].default_value = rough
    bs.inputs['Coat Weight'].default_value = coat
    bs.inputs['Coat Roughness'].default_value = .18
    if opacity < 1:
        m.surface_render_method = 'BLENDED'
        bs.inputs['Alpha'].default_value = opacity
        m.use_backface_culling = True
    if texture:
        tx = nodes.new('ShaderNodeTexImage')
        tx.image = bpy.data.images.load(str(work / (texture+'.png')),check_existing=True)
        tx.location = (-430,320)
        link(tx.outputs['Color'],bs.inputs['Base Color'])
        # Extract narrow recessed detail from the livery, rejecting broad stripes.
        if texture in ('body','wing','duct'):
            image = tx.image
            w,h = image.size
            rgba = np.empty(w*h*4,dtype=np.float32)
            image.pixels.foreach_get(rgba)
            data = rgba.reshape(h,w,4)
            luma = np.mean(data[:,:,:3],axis=2)
            seams = np.maximum(0,np.minimum(np.roll(luma,3,1),np.roll(luma,-3,1))-luma)
            seams += np.maximum(0,np.minimum(np.roll(luma,3,0),np.roll(luma,-3,0))-luma)
            dy,dx = np.gradient(np.minimum(.45,seams)*.87)
            data[:,:,0] = .5+dx
            data[:,:,1] = .5+dy
            data[:,:,2] = .5+.5*np.sqrt(np.maximum(0,1-4*(dx*dx+dy*dy)))
            data[:,:,3] = 1
            im = bpy.data.images.new(texture+' relief',width=w,height=h,alpha=False)
            im.colorspace_settings.name = 'Non-Color'
            im.pixels.foreach_set(rgba)
            im.filepath_raw = str(work / (texture+'-relief.png'))
            im.file_format='PNG'
            im.save()
            relief = nodes.new('ShaderNodeTexImage')
            relief.image=im
            relief.location=(-730,-160)
            normal=nodes.new('ShaderNodeNormalMap')
            normal.location=(-390,-140)
            link(relief.outputs['Color'],normal.inputs['Color'])
            link(normal.outputs['Normal'],bs.inputs['Normal'])
    return m


livery = {n:paint(n,(1,1,1),.34,.045,n,.24)
          for n in ('body','wing','duct','belly','fin','finLeft')}
alloy=paint('Satin titanium',(.39,.425,.465),.32,.82)
carbon=paint('Carbon',(.018,.023,.032),.44,.14)
black=paint('Recess',(.003,.005,.008),.83)
radar=paint('Ceramic grey',(.39,.425,.465),.61,.035)
chrome=paint('Machined edges',(.64,.66,.68),.22,.91)
enamel=paint('Porcelain white',(.855,.855,.81),.27,.05,coat=.35)
glass=paint('Solar glazing',(.022,.048,.057),.1,.38,coat=.85,opacity=.72)
visor=paint('Visor',(.007,.032,.066),.1,.71,coat=.8)
olive=paint('Flight suit',(.079,.094,.065),.74)
brass=paint('Harness',(.63,.39,.09),.5,.38)
burnt=[paint('Burnished nozzle '+str(i),(.19+i*.045,.17+i*.045,.155+i*.043),.36,.8) for i in range(3)]


# Work in simulator coordinates (+X nose, +Y up, +Z starboard).
def xyz(p):
    x,y,z=p
    return Vector((x,-z,y))


def surface(name, grid, mat, flip=False):
    nr,nc=len(grid),len(grid[0])
    faces=[]
    for j in range(nr-1):
        for i in range(nc-1):
            k=j*nc+i
            quad=(k,k+1,k+nc+1,k+nc)
            faces.append(quad[::-1] if flip else quad)
    pts=[p for row in grid for p in row]
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata([xyz(p[:3]) for p in pts],[],faces)
    mesh.update()
    mesh.materials.append(mat)
    if len(pts[0])==5:
        uv=mesh.uv_layers.new()
        for loop in mesh.loops:
            uv.data[loop.index].uv=pts[loop.vertex_index][3:]
    for poly in mesh.polygons:
        poly.use_smooth=True
    obj=bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def ball(name,p,r,mat):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=28,ring_count=14,location=xyz(p))
    obj=bpy.context.object
    obj.name=name
    obj.scale=(r[0],r[2],r[1])
    obj.data.materials.append(mat)
    for face in obj.data.polygons:
        face.use_smooth=True


def pipe(name,pts,r,mat):
    curve=bpy.data.curves.new(name,'CURVE')
    curve.dimensions='3D'
    curve.bevel_depth=r
    curve.bevel_resolution=2
    curve.use_fill_caps=True
    line=curve.splines.new('POLY')
    line.points.add(len(pts)-1)
    for point,p in zip(line.points,pts):
        point.co=(*xyz(p),1)
    obj=bpy.data.objects.new(name,curve)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)


def fair(rows,n=5):
    # Cubic interpolation through measured cross-sections.
    p=np.array([rows[0],*rows,rows[-1]],dtype=float)
    for a,b,c,d in zip(p,p[1:],p[2:],p[3:]):
        for i in range(n):
            t=i/n
            yield .5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*(b-c)+d-a)*t**3)
    yield p[-1]


def tube(name,rows,mat,offset=0):
    surface(name,[[(x,y+w*cos(t),offset+w*sin(t)) for t in np.linspace(0,2*pi,65)]
                  for x,y,w in rows],mat)


def skin(name,grid,mat,flip):
    # Bake the game's secondary UV projection into physical belly faces.
    obj=surface(name,grid,mat,flip)
    mesh=obj.data
    mesh.materials.append(livery['belly'])
    uv=mesh.uv_layers.active.data
    for face in mesh.polygons:
        underside=face.normal.z < -.48 and face.center.z < 1.49
        if mat==livery['body']:
            # Keep the tricolor belly boundary continuous below the chin.
            underside=face.index%(len(grid[0])-1)>=48
        if mat==livery['duct'] and face.center.x>-.75:
            # Follow one longitudinal seam below the intake's side stripe.
            column=face.index%(len(grid[0])-1)
            underside=column<11 or column>=len(grid[0])-12
        if underside:
            face.material_index=1
            for i in face.loop_indices:
                p=mesh.vertices[mesh.loops[i].vertex_index].co
                uv[i].uv=((p.x+8)/16,(6-p.y)/12)


# x, axis height, half-width, depth, crown height, glazing half-width.
stations=[
 (-6.61,1.92,.025,.025,.025,0),(-6.19,1.86,.4,.18,.21,0),
 (-5.91,1.61,1.04,.42,.5,0),(-5.4,1.61,1.18,.54,.56,0),
 (-4.2,1.61,1.21,.63,.64,0),(-2.45,1.6,1.19,.68,.69,0),
 (-.85,1.55,1.16,.74,.77,0),(.2,1.55,1.05,.77,.8,0),
 (.96,1.55,.83,.8,.83,0),(1.54,1.55,.72,.74,.88,0),
 (1.71,1.55,.7,.72,.9,0),(1.86,1.55,.69,.71,.745,.307),
 (2.26,1.55,.67,.7,.705,.384),(2.87,1.55,.64,.68,.74,.412),
 (3.42,1.55,.62,.65,.765,.425),(3.76,1.55,.61,.63,.748,.416),
 (4.08,1.54,.6,.60,.715,.391),(4.38,1.53,.59,.57,.665,.348),
 (4.74,1.51,.56,.54,.604,.273),(5.06,1.49,.535,.515,.568,.169),
 (5.23,1.48,.52,.50,.568,0),(5.49,1.46,.49,.48,.521,0),
 (5.88,1.435,.45,.45,.45,0)]
rows=list(fair(stations))

# Side elevation of the single-seat glazing. Fit the crown independently
# of the sill so the two swept bows follow a continuous roofline.
roof_x,roof_y=np.array(list(fair([
    (1.71,2.45),(2.26,2.527),(2.87,2.617),(3.42,2.703),
    (3.76,2.721),(4.08,2.668),(4.38,2.54),(4.74,2.332),
    (5.06,2.143),(5.23,2.048)]))).T


def shoulder(x,w,t):
    # Broad canard roots above a pinched waist leave space for the splitter.
    a=abs(t)
    chine=np.interp(x,[-2.45,-.85,.2,.96,1.54,2.26,2.87,3.42,4.08,4.74,5.23,5.88],
                      [0,.058,.162,.378,.535,.57,.53,.398,.225,.064,.012,0])
    waist=np.interp(x,[.2,.96,1.54,2.26,2.87,3.76,4.74],[0,.145,.143,.117,.073,.035,0])
    ramp=np.clip((a-.925)/.19,0,1)
    taper=np.clip((a-1.30)/.32,0,1)
    return (w*sin(a)+chine*ramp**2*(3-2*ramp)*(1-taper**2*(3-2*taper))
            -waist*np.exp(-((a-1.99)/.46)**2))


for s in [-1,1]:
    body=[];hood=[];rail=[]
    for x,y,w,h,top,cut in rows:
        phi=asin(max(0,cut)/w)
        angles=np.r_[np.linspace(phi,.93,15,endpoint=False),
                     np.linspace(.93,pi/2,25,endpoint=False),np.linspace(pi/2,pi,25)]
        body.append([(x,y+(top if cos(t)>0 else h)*cos(t),s*shoulder(x,w,t),
                      (x+8)/16,.5+s*t/(2*pi)) for t in angles])
        if 1.71<=x<=5.23:
            sill=y+top*cos(phi)
            rail.append((x,sill,body[-1][0][2]))
            sweep=(np.interp(x,roof_x,roof_y)-sill)*np.clip((x-3.49)*.48,-.32,.32)
            arc=[]
            for t in np.linspace(0,pi/2,25):
                u=x+sweep*sin(t)
                crown=np.interp(u,roof_x,roof_y)
                arc.append((u,sill+(crown-sill)*sin(t),rail[-1][2]*cos(t)))
            hood.append(arc)
    skin('Fuselage',body,livery['body'],s<0)
    surface('Canopy',hood,glass,s>0)
    surface('Cockpit lining',[rail,[(x,1.87,z*.85) for x,y,z in rail]],carbon)
    pipe('Canopy sill',rail,.021,alloy)
    pipe('Sill rubber',[(x,y+.012,z*.974) for x,y,z in rail],.014,carbon)
    for bow_x in (2.87,4.08):
        row=min(hood,key=lambda arc:abs(arc[0][0]-bow_x))
        pipe('Bow',row,.024,carbon)
        # A painted outer arch over the narrow black windscreen seal.
        pipe('Bow trim',[(x,y+.018,z*1.04) for x,y,z in row],.019,radar)

radome = list(fair([(5.88,1.435,.45),(6.25,1.416,.408),(6.66,1.38,.338),
                    (7.04,1.348,.25),(7.36,1.32,.148),(7.57,1.302,.067),
                    (7.63,1.298,.034),(7.65,1.297,0)]))
tube('Radome',radome,radar)
ball('Radome tip',(7.642,1.297,0),(.013,.015,.015),alloy)
tube('Nose ring',[(5.868,1.436,.456),(5.898,1.434,.452)],alloy)
for t in np.linspace(0,2*pi,9)[:-1]:
    # Follow the same curvature as the radome so strips stay above its skin.
    pipe('Radome strip',[(x,y+(r+.002)*cos(t),(r+.002)*sin(t))
                         for x,y,r in radome[1:11]],.004,radar)
ball('Optronics',(5.38,1.99,-.119),(.225,.11,.097),radar)
ball('Lens',(5.542,2.021,-.119),(.082,.068,.072),visor)
ball('Sensor',(5.31,2.012,.157),(.213,.096,.095),radar)
for y,r in [(2.032,.094),(2.068,.081)]:
    pipe('Sensor seam',[(5.31+.193*sin(a),y,.157+r*cos(a))
                        for a in np.linspace(0,pi,18)],.004,carbon)
# Thin swept shaft with a turned, stepped coupling at the forward end.
pipe('Probe',list(fair([(4.86,1.825,.425),(5.17,2.078,.52),(5.695,2.522,.629),
                        (5.814,2.589,.653),(5.908,2.597,.664),(6.14,2.597,.664)])),.031,alloy)
for x,end,r0,r1,mat in [(5.9,6.108,.047,.061,alloy),(6.108,6.156,.064,.064,chrome),
                        (6.156,6.21,.058,.054,carbon),(6.21,6.249,.055,.048,alloy),
                        (6.249,6.287,.043,.039,carbon),(6.287,6.31,.033,.024,chrome)]:
    tube('Coupling',[(x,2.597,r0),(end,2.597,r1)],mat,.664)
ball('Probe tip',(6.309,2.597,.664),(.01,.025,.025),carbon)

# Single-seat cockpit, oxygen hose and instrument coaming.
combiner=paint('HUD combiner',(.038,.39,.165),.18,.18,coat=.6,opacity=.56)
ball('Tub',(3.53,1.925,0),(1.55,.16,.39),carbon)
ball('Seat',(3.13,2.204,0),(.19,.36,.225),black)
ball('Headrest',(3.13,2.458,0),(.13,.129,.15),carbon)
ball('Pilot',(3.43,2.184,0),(.218,.23,.198),olive)
ball('Helmet',(3.46,2.46,0),(.152,.163,.148),enamel)
ball('Sun visor',(3.542,2.487,0),(.095,.08,.14),visor)
ball('Oxygen mask',(3.593,2.401,0),(.083,.068,.084),olive)
pipe('Oxygen hose',[(3.64,2.383,0),(3.69,2.295,-.06),(3.67,2.135,-.21),(3.62,1.975,-.24)],.025,carbon)
ball('Coaming',(4.39,2.052,0),(.47,.175,.273),carbon)
for s in [-1,1]:
    pipe('Upper arm',[(3.42,2.225,.172*s),(3.54,2.025,.212*s),(3.79,2.041,.165*s)],.065,olive)
    ball('Glove',(3.8,2.045,.161*s),(.078,.056,.054),carbon)
    pipe('Seat rail',[(3.02,1.965,.169*s),(3.118,2.53,.155*s)],.023,alloy)
    pipe('Harness',[(3.3,2.375,.105*s),(3.52,2.334,.14*s),(3.616,2.125,.088*s)],.028,brass)
    ball('Headset',(3.434,2.428,.135*s),(.07,.077,.021),alloy)
    pipe('HUD frame',[(4.146,2.15,.12*s),(4.06,2.365,.12*s),(3.924,2.541,.12*s)],.012,black)
surface('HUD',[[(x,y,z) for z in [.12,-.12]] for x,y in [(4.06,2.365),(3.924,2.541)]],combiner)

# Intake perimeter in metres, starting on the floor and climbing the
# inboard splitter. The outer cheek sweeps aft below the canard.
inlet=[
    (1.69,.726,.691),(1.746,.729,.558),(1.83,.744,.446),(1.907,.774,.398),
    (1.945,.909,.473),(1.988,1.045,.53),(2.053,1.171,.592),(2.083,1.268,.676),
    (2.072,1.348,.805),(2.029,1.423,.971),(1.958,1.49,1.106),
    (1.892,1.51,1.176),(1.826,1.462,1.213),(1.764,1.347,1.23),
    (1.706,1.202,1.216),(1.663,1.063,1.174),(1.625,.945,1.112),
    (1.607,.853,1.028),(1.615,.78,.921),(1.646,.739,.81)]
# Pad the cubic interpolation across the seam for a smooth closed rim.
mouth=np.array(list(fair([inlet[-1],*inlet,*inlet[:2]],4))[4:-4])
liner=paint('Intake lining',(1,1,1),.76,0)
nodes=liner.node_tree.nodes
tint=nodes.new('ShaderNodeVertexColor')
tint.layer_name='Duct shading'
liner.node_tree.links.new(tint.outputs['Color'],nodes.get('Principled BSDF').inputs['Base Color'])


def intake(side):
    # Blend back to the round engine cases, keeping the splitter clear of
    # the fuselage until the duct is behind the wing root.
    duct=[]
    angles=np.linspace(-pi,pi,len(mouth))
    for x,y,w,h,o in fair([(-6.02,1.46,.53,.508,.72),(-5.7,1.46,.56,.54,.72),
            (-5,1.46,.592,.571,.72),(-2.3,1.47,.65,.60,.72),(-.75,1.36,.60,.53,.755),
            (.48,1.23,.52,.47,.81),(1.25,1.16,.47,.43,.85),(1.85,1.13,.45,.42,.88)]):
        blend=max(0,(x+2.3)/4.15)
        blend=blend**2*(3-2*blend)
        row=[]
        for t,(mx,my,mz) in zip(angles,mouth):
            px=x+(mx-1.85)*blend
            py=(y+h*cos(t))*(1-blend)+my*blend
            pz=(o+w*sin(t))*(1-blend)+mz*blend
            # Expand the upper cheek into the wing root aft of the rim.
            fillet=np.interp(x,[-2.3,-.75,.48,1.25,1.85],[0,.87,1,.43,0])
            pz+=.358*fillet*np.exp(-((t-.882)/.48)**2)
            py+=.145*fillet*np.exp(-((t-.39)/.89)**2)
            # Keep the painted shoulder above the white wing-root stripe.
            angle=t+blend*.73*sin(t)*min(1,(pi-abs(t))/1.28)
            row.append((px,py,side*pz,(px+8)/16,.5+side*angle/(2*pi)))
        duct.append(row)
    skin('Intake fairing',duct,livery['duct'],side<0)

    # Roll the metal edge into the opening along its local inward normal.
    tangent=np.roll(mouth[:-1,1:],-1,axis=0)-np.roll(mouth[:-1,1:],1,axis=0)
    inward=np.column_stack((-tangent[:,1],tangent[:,0]))
    inward/=np.linalg.norm(inward,axis=1)[:,None]
    def rim(dx,offset):
        return [(x+dx,y+offset*dy,side*(z+offset*dz))
                for (x,y,z),(dy,dz) in zip(mouth,[*inward,inward[0]])]
    edge=[rim(.012*sin(t),.012*(1-cos(t))) for t in np.linspace(0,pi,9)]
    surface('Inlet lip',edge,alloy,side<0)

    # Let the upper and lower walls converge gradually inside the cowl.
    # Bake the falloff of daylight so the duct reads in both renderers.
    throat=[]
    shades=[]
    for depth,scale,light in [(0,1,.73),(.06,.983,.59),(.14,.96,.4),
            (.22,.932,.21),(.32,.897,.068),(.53,.81,.013),(.78,.69,.003),(.98,.55,.002)]:
        line=[]
        for x,y,z in edge[-1]:
            line.append((x-depth,1.14+(y-1.14)*scale,side*.97+(z-side*.97)*scale))
            shades.append(light*(1-.73*(y-.74)))
        throat.append(line)
    mesh=surface('Intake throat',throat,liner,side<0).data
    # Face-corner colors keep the splitter marking sharp without decals.
    color=mesh.color_attributes.new(name=tint.layer_name,type='FLOAT_COLOR',domain='CORNER')
    colors=[]
    for face in mesh.polygons:
        row,col=divmod(face.index,len(mouth)-1)
        red=row<2 and 9<=col<19
        for i in face.vertices:
            shade=shades[i]
            colors.append((shade,.012*shade,.025*shade,1) if red else
                          (.91*shade,.95*shade,shade,1))
    color.data.foreach_set('color',np.array(colors,dtype=np.float32).ravel())
    surface('Intake recess',[throat[-1],[(.76,1.14,side*.97)]*len(mouth)],black,side<0)

    # Thin swept splitter support across the gap between lip and fuselage.
    # Taper the section into the lip without crossing the duct opening.
    def support(x,y,z,chord,thickness):
        return [(x+chord*a,y+thickness*b,side*z)
                for a,b in [(0,0),(-.32,1),(-1,.16),(-1,-.16),(-.32,-1),(0,0)]]
    surface('Splitter support',[support(2.121,1.082,.399,.175,.017),
                                support(2.072,1.077,.484,.133,.012),
                                support(2.006,1.065,.552,.089,.007)],radar,side<0)

    # Small faceted housing on the outer cheek just behind the lip.
    def bezel(x,z,r):
        outline=[(1,.74),(.74,1),(-.74,1),(-1,.74),(-1,-.38),(-.20,-.94),(.35,-.94),(1,-.38),(1,.74)]
        return [(x,.87+r*u,side*(z+r*v)) for u,v in outline]
    casing=surface('Inlet bezel',[bezel(.99,1.022,0),bezel(1.46,1.139,.097),
                   bezel(1.565,1.159,.095),bezel(1.574,1.159,.084)],alloy,side<0)
    for face in casing.data.polygons:
        face.use_smooth=False
    surface('Inlet insert',[bezel(1.574,1.159,.084),bezel(1.571,1.159,0)],carbon,side<0)
    rim_points=bezel(1.576,1.159,.069)
    studs=[]
    for a,b in zip(rim_points,rim_points[1:]):
        for u in (0,.5):
            x,y,z=np.array(a)*(1-u)+np.array(b)*u
            studs.append([(x,y+.004*cos(t),z+.004*sin(t)) for t in np.linspace(0,2*pi,7)])
    for ring in studs:
        # A flush fastener on the dark plate.
        center=(ring[0][0],ring[0][1]-.004,ring[0][2])
        surface('Bezel fastener',[ring,[center]*len(ring)],alloy)


# Airfoils with camber and a rounded nose, tapered at the tips.
for s in [-1,1]:
    for part,ribs in [
        ('Delta',[ (.65,1.82,-5.27,1.64),(1.12,1.12,-5.25,1.591),
                  (1.68,.46,-5.24,1.409),(2.46,-.37,-5.18,1.37),(4.85,-3.05,-4.96,1.51),
                  (5.37,-3.56,-4.91,1.52),(5.45,-3.63,-4.88,1.51)]),
        ('Canard',[(.62,2.63,.84,1.95),(1.12,2.42,.84,1.96),
                   (2.33,1.28,.65,2.023),(2.49,1.03,.63,2.04)])]:
        for f in [-1,1]:
            panel=[]
            for span,le,te,y in fair(ribs,10 if part=='Delta' else 6):
                line=[]
                for a in np.linspace(0,pi,43):
                    t=.5-.5*cos(a)
                    x=le+(te-le)*t
                    z=s*span
                    thick=(.23+.11*(le-te))*(.29*sqrt(t)-.12*t-.34*t*t+.28*t**3-.11*t**4)
                    # The leading edge follows the intake shoulder. Fair out
                    # the bend aft so it doesn't crease the whole delta.
                    level=y
                    if part=='Delta':
                        amount=np.clip((t-.03)/.32,0,1)
                        level+=(1.31+.054*t-y)*amount**2*(3-2*amount)*np.clip((3.4-span)/1.2,0,1)
                    line.append((x,level+f*thick+.019*sin(t*pi),z,(x+8)/16,(z+6)/12))
                panel.append(line)
            surface(part,panel,livery['wing' if f==1 else 'belly'],s*f<0)
    tube('Tip rail',[(-5.09,1.525,.009),(-4.99,1.527,.066),(-4.8,1.529,.073),
                     (-3.62,1.536,.071),(-3.39,1.538,.049),(-3.31,1.538,.002)],alloy,5.401*s)
    for x in [-4.96,-4.57,-3.75,-3.54]:
        tube('Rail band',[(x,1.53,.074),(x+.032,1.53,.074)],carbon,5.401*s)
    lamp=paint('Navigation',(.04,.77,.38) if s>0 else (.94,.017,.024),.16)
    ball('Navigation light',(-3.59,1.539,5.448*s),(.114,.042,.044),lamp)
    intake(s)
    # Individually tapered titanium exhaust feathers.
    z=.72*s
    tube('Exhaust sleeve',[(-6.47,1.46,.44),(-6.04,1.46,.495),(-5.95,1.46,.51)],carbon,z)
    tube('Exhaust throat',[(-6.47,1.46,.44),(-6.22,1.46,.335),(-6.199,1.46,.001)],black,z)
    for j in range(20):
        center=j*pi/10
        surface('Feather', [[(x+.032*abs(q)**6,1.46+(r-.012*q*q)*cos(center+.154*q),
                              z+(r-.012*q*q)*sin(center+.154*q)) for q in np.linspace(-1,1,7)]
                           for x,r in [(-6.486,.459),(-6.4,.475),(-6.13,.514),(-5.985,.527)]],burnt[j%3])
        pipe('Nozzle rib',[(-6.424,1.46+.47*cos(center),z+.47*sin(center)),
                           (-6.045,1.46+.523*cos(center),z+.523*sin(center))],.009,alloy)
    tube('Cowl band',[(-6.049,1.46,.529),(-5.983,1.46,.537)],alloy,z)
    # Symmetric vertical tail with painted port and starboard faces.
    tail=[]
    for y,le,te in fair([(2.05,-1.84,-6.37),(2.36,-2.36,-6.51),(2.9,-3.71,-6.81),
                         (4.28,-5.98,-7.51),(4.5,-6.36,-7.52),(4.68,-6.64,-7.31),
                         (4.796,-6.99,-7.04)],7):
        line=[]
        for t in np.linspace(0,1,31):
            x=le+(te-le)*t
            line.append((x,y,s*(.013+.026*(le-te))*sin(pi*t)**.52,
                         (x+8+.26*(y-1)+.05)/8,y/6))
        tail.append(line)
    surface('Fin',tail,livery['fin' if s>0 else 'finLeft'],s>0)
tube('Fin cap',[(-7.65,4.32,.012),(-7.54,4.32,.114),(-7.28,4.32,.133),
                (-6.24,4.32,.128),(-5.83,4.32,.104),(-5.69,4.32,.012)],radar)
tube('Tail fairing',[(-6.83,1.967,.023),(-6.64,1.975,.136),(-5.86,2.01,.188),
                     (-5.21,2.04,.193)],alloy)

bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.convert(target='MESH')
bpy.ops.file.pack_all()
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(work/'Rafale-C.blend'),compress=True)
bpy.ops.export_scene.gltf(filepath=str(dest/'rafale.glb'),export_format='GLB',export_cameras=False,
                          export_lights=False,export_animations=False,export_yup=True)
