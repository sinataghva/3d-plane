"""Generate pilot-space interiors. Blender X is right, Y is forward, Z is up.
Distances are metres relative to the pilot's eyes. See public/cockpits/README.md.
"""
import bpy
import bmesh
import sys
from mathutils import Vector
from math import sin, cos, pi
from pathlib import Path
from collections import defaultdict

root = Path(__file__).resolve().parents[2]
out = root / 'public/cockpits'
source = root / 'note/cockpit-review/models'
for directory in (out, source):
    directory.mkdir(parents=True, exist_ok=True)

# Pigments and hardware. Group by motion and surface for one draw per batch.
black = '11151b'
dark = '232933'
graphite = '343c46'
slate = '475361'
grey = '707b85'
rim = '9ba5ab'
ivory = 'ded9c8'
red = 'c32b22'
gold = 'ffb529'
steel = '828e9b'
blue = '23395a'
white = 'eef5f7'
rubber = '141619'
joint = 'Cabin'
shade = 'Paint'

def point(x, y, d):
    return Vector((x,d,y))

def face(points, color, uv=None, smooth=False):
    key = (joint, shade)
    vertices, faces, pigments, coords, smoothing = batches[key]
    faces.append(range(len(vertices),len(vertices)+len(points)))
    vertices.extend(points)
    pigments.extend([color]*len(points))
    coords.extend(uv or [(0,0)]*len(points))
    smoothing.append(smooth)

def edge(a,b,color):
    for i in range(len(a)):
        face([a[i-1],b[i-1],b[i],a[i]],color)

def plate(shape,d,thick,c,bevel=.002,worn=False):
    a=[point(x,y,d) for x,y in shape]
    b=[point(x,y,d+thick) for x,y in shape]
    if bevel:
        # Inset the front face for a narrow specular highlight at each edge.
        center=sum(a,Vector())/len(a)
        inset=[v+(center-v).normalized()*bevel for v in a]
        a=[v+Vector((0,bevel*.6,0)) for v in a]
        if worn:
            # Patchy rub at the exposed lip, with no overlapping decals.
            for i,v in enumerate(inset):
                steps=(0,.06,.12,.19,.76,.81,.94,1) if (inset[i-1]-v).length>.03 else (0,1)
                for j,(p,q) in enumerate(zip(steps,steps[1:])):
                    tint=(slate,grey,graphite,c,c,slate,c)[(j+i)%7]
                    face([inset[i-1].lerp(v,p),a[i-1].lerp(a[i],p),
                          a[i-1].lerp(a[i],q),inset[i-1].lerp(v,q)],tint)
        else:
            edge(inset,a,c)
        face(inset,c)
    else:
        face(a,c)
    edge(a,b,c)
    face(b[::-1],c)

def box(x,y,d,w,h,t,c,r=.003,worn=False):
    a,b=w/2,h/2
    r=min(r,a*.6,b*.6)
    plate([(x-a+r,y-b),(x+a-r,y-b),(x+a,y-b+r),(x+a,y+b-r),
           (x+a-r,y+b),(x-a+r,y+b),(x-a,y+b-r),(x-a,y-b+r)],d,t,c,min(.002,r*.38,t*.42),worn)

def rod(start,end,r,c,n=10,r2=None):
    a,b=point(*start),point(*end)
    v=(b-a).normalized()
    u=v.orthogonal().normalized()
    w=v.cross(u)
    unit=[u*cos(2*pi*i/n)+w*sin(2*pi*i/n) for i in range(n)]
    p=[a+e*r for e in unit]
    q=[b+e*(r2 or r) for e in unit]
    face(p[::-1],c)
    face(q,c)
    for i in range(n):
        face([p[i-1],p[i],q[i],q[i-1]],c)

def path(line,r,c,n=10):
    for a,b in zip(line,line[1:]):
        rod(a,b,r,c,n)

def disc(x,y,d,r,c,t=.006,n=18):
    rod((x,y,d),(x,y,d+t),r,c,n)

def bolts(x,y,d,w,h,r=.002):
    for i in (-1,1):
        for j in (-1,1):
            disc(x+i*w*.5,y+j*h*.5,d-.0015,r,steel,.002,7)

def dialknob(x,y,d,r=.011,c=grey):
    disc(x,y,d-.009,r*1.12,black,.012)
    disc(x,y,d-.021,r,c,.014,14)
    box(x,y+r*.48,d-.022,r*.23,r*.78,.0015,ivory)

def inset(x,y,d,w,h,c=graphite):
    box(x,y,d+.002,w+.004,h+.004,.014,black)
    box(x,y,d,w,h,.008,c)
    bolts(x,y,d,w-.011,h-.011)

def tile(x,y,d,w,h,kind,circle=False,layer='Dials'):
    global shade
    before=shade
    shade=layer
    data=tiles[layer]
    cols,rows={'Dials':(6,6),'Markings':(8,16),'Sight':(1,1)}[layer]
    if kind not in data:
        data.append(kind)
    index=data.index(kind)
    assert index < cols*rows
    xy=[(cos(i*pi/20),sin(i*pi/20)) for i in range(40)] if circle else [(-1,-1),(1,-1),(1,1),(-1,1)]
    face([point(x+s*w/2,y+t*h/2,d) for s,t in xy],white,
         [((index%cols+.5+s*.48)/cols,1-(index//cols+.5-t*.48)/rows) for s,t in xy])
    shade=before

def legend(x,y,d,w,text):
    tile(x,y,d,w,w/2,text,layer='Markings')

def gauge(x,y,d,r,kind):
    # Recessed glass inside stepped concentric bezels.
    box(x,y,d-.005,r*2.15,r*2.15,.016,dark,.009)
    bolts(x,y,d-.005,r*1.75,r*1.75,r*.054)
    disc(x,y,d-.012,r,black,.009,32)
    disc(x,y,d-.014,r*.92,grey,.003,32)
    disc(x,y,d-.016,r*.89,rubber,.003,32)
    tile(x,y,d-.0165,r*1.63,r*1.63,kind,True)

def fastener(x,y,d,r):
    # Rolled rim, shallow countersink and dark hex socket, all in the paint batch.
    def ring(radius,depth):
        return [point(x+r*radius*cos(i*pi/6),y+r*radius*sin(i*pi/6),d-depth*r) for i in range(12)]
    foot=ring(1,-.12)
    rim=ring(.82,.31)
    socket=ring(.38,.31)[::2]
    base=ring(.38,.08)[::2]
    edge(rim,foot,slate)
    for i in range(6):
        face([rim[2*i-2],rim[2*i-1],rim[2*i],socket[i],socket[i-1]],steel)
    edge(base,socket,dark)
    face(base,black)

def softkey(x,y,d,vertical,wear):
    # Tapered rubber skirt and a polished bevel where fingers rub the keys.
    def outline(w,h,depth):
        if vertical:
            w,h=h,w
        return [point(x+s*w/2,y+t*h/2,d-depth) for s,t in ((-1,-1),(1,-1),(1,1),(-1,1))]
    foot=outline(.019,.013,-.001)
    base=outline(.016,.011,.006)
    bevel=outline(.015,.010,.009)
    cap=outline(.013,.008,.010)
    edge(base,foot,rubber)
    edge(bevel,base,black)
    edge(cap,bevel,slate if wear else graphite)
    face(cap,'424852' if wear else '303741')
    face(outline(.004,.0013,.01035),'bcb9aa' if wear else ivory)

def flight_suit(side):
    # Join only the fabric loops for smooth normals. The longitudinal seam
    # follows the folds and uses their actual triangles rather than decals.
    angles=[i*pi/10 for i in range(-10,10)]+[.76,.78,.80,.83,.85]
    angles.sort()
    previous=None
    for d,r,h,fold in ((-.13,.094,-.57,0),(.04,.093,-.584,.002),
                       (.07,.095,-.59,.004),(.082,.092,-.60,.002),
                       (.096,.097,-.594,.005),(.119,.093,-.604,.003),
                       (.135,.098,-.603,.006),(.15,.093,-.613,.002),
                       (.19,.097,-.615,0),(.34,.093,-.583,0),
                       (.365,.091,-.578,.002),(.38,.095,-.571,.003),
                       (.393,.092,-.568,.002),(.407,.091,-.56,.002),
                       (.432,.088,-.564,.001),(.45,.083,-.578,.001),
                       (.47,.071,-.595,0),(.50,.06,-.73,0),(.51,.053,-.79,0)):
        ring=[]
        for a in angles:
            phase=a*4+side+d*18
            radius=r+fold*sin(phase)
            x=side*(.107+.105*d+radius*sin(a))
            ring.append(point(x,h+radius*cos(a),d+fold*1.5*cos(phase)))
        if previous:
            for i,a in enumerate(angles):
                tint='404a3b'
                if a in (.78,.85):
                    tint='57614e'
                elif a in (.80,.83):
                    tint='343d30'
                elif d in (.082,.119,.15,.393):
                    tint='3b4435'
                elif d in (.096,.135,.38):
                    tint='46503f'
                f=[previous[i-1],ring[i-1],ring[i],previous[i]]
                face(f if side<0 else f[::-1],tint,smooth=True)
        previous=ring

def thigh_pocket():
    # Curved patch, stitched hem and zipper over the right thigh.
    def patch(a,d,lift):
        u=(d-.19)/.15
        r=.097-.004*u+lift
        return point(.107+.105*d+r*sin(a),-.615+.032*u+r*cos(a),d)
    previous=None
    for d,lift,tint in ((.194,-.004,None),(.20,.006,'2e362d'),
                        (.205,.009,'59614e'),(.209,.009,'434d3f'),
                        (.287,.011,'515b49'),(.292,.011,'677059'),
                        (.297,.010,'384033'),(.300,.010,'7d8277'),
                        (.305,.010,'252b23'),(.31,.013,'626a55'),
                        (.328,.011,'485241'),(.332,.009,'646c55'),
                        (.338,-.004,'2d372e')):
        band=[patch(a,d,lift if abs(a)<.61 else -.004) for a in
              (-.67,-.60,-.57,-.4,-.2,0,.2,.4,.57,.60,.67)]
        if previous:
            for i in range(1,len(band)):
                color='2f392e' if i in (1,10) else '636b56' if i in (2,9) else tint
                face([previous[i-1],previous[i],band[i],band[i-1]],color,smooth=True)
        previous=band
    for i in range(-9,10):
        a=i*.056
        face([patch(a+u,d,.0107) for u,d in ((0,.295),(.022,.295),(.022,.302),(0,.302))],grey)
    # Pull tab with a dark webbing loop.
    p,q=patch(.425,.30,.012),patch(.34,.274,.015)
    rod((p.x,p.z,p.y),(q.x,q.z,q.y),.004,steel,6,.003)
    box(q.x,q.z-.005,q.y-.022,.012,.007,.026,'292f25')

def kneeboard():
    global shade
    for side in (-1,1):
        flight_suit(side)
    thigh_pocket()
    # Build the clipboard face-on, then tilt both surfaces around the left leg.
    start={s:len(batches[joint,s][0]) for s in ('Paint','Markings')}
    box(0,0,0,.170,.212,.025,rubber,.009)
    box(0,0,-.002,.166,.208,.005,dark,.008)
    for y in (-.063,.063):
        box(0,y,.012,.188,.032,.093,'262c26',.01)
    box(-.006,0,-.005,.137,.188,.004,'bfb79f',.002)
    box(-.006,.095,-.011,.078,.018,.012,graphite)
    rod((-.04,.088,-.011),(.028,.088,-.011),.0025,steel)
    for i in (-1,1):
        fastener(-.006+i*.031,.097,-.011,.0027)
    rod((.073,-.073,-.008),(.073,.073,-.008),.004,black)
    rod((.073,-.072,-.008),(.073,-.083,-.008),.004,steel,8,.0006)
    for i in (-1,1):
        box(.073,i*.045,-.014,.016,.012,.014,'363933')
    # First four label tiles occupy row zero. The card spans two columns
    # and five half-height rows below them. See cockpitDisplays.js.
    assert len(tiles['Markings'])<=4
    shade='Markings'
    corners=[(-1,-1),(1,-1),(1,1),(-1,1)]
    face([point(-.006+s*.068,t*.093,-.0055) for s,t in corners],white,
         [((1+s*.985)/8,1-(3.5-t*2.47)/16) for s,t in corners])
    shade='Paint'
    origin=point(-.146,-.479,.27)
    for surface,index in start.items():
        verts=batches[joint,surface][0]
        verts[index:]=[origin+Vector((v.x,.96*v.z+.28*v.y,.28*v.z-.96*v.y)) for v in verts[index:]]

def mfd(x,y,d,w,h,name,buttons=True,raf=False):
    if raf:
        box(x,y,d+.002,w+.050,h+.050,.014,black)
        box(x,y,d,w+.046,h+.046,.008,dark,.006,worn=True)
        for i in (-1,1):
            u=x+i*(w/2+.014)
            fastener(x+i*(w/2+.0175),y+h/2+.0175,d,.0044)
            for j in range(-2,3):
                softkey(x+j*w*.19,y+i*(h/2+.014),d,False,(i+j)%3==0)
                softkey(u,y+j*h*.19,d,True,(j-i)%4==0)
    else:
        inset(x,y,d,w+.046,h+.046,dark)
    box(x,y,d-.006,w+.011,h+.011,.012,black)
    tile(x,y,d-.0066,w,h,name)
    if buttons and not raf:
        for i in (-1,1):
            for j in range(5):
                box(x+(j-2)*w*.19,y+i*(h/2+.014),d-.006,.014,.009,.007,grey)
                box(x+i*(w/2+.014),y+(j-2)*h*.19,d-.006,.009,.014,.007,grey)
    for i in (-1,1):
        dialknob(x+i*(w/2+.014),y-h/2-.014,d,.006)

def arch(cx,width,top,base,depth,c):
    def curve(w,t,d):
        return [(cx+w*cos(pi*j/48),base+(t-base)*sin(pi*j/48),d-.045*sin(pi*j/48)) for j in range(49)]
    for w,t,d,r,col in [(width-.017,top-.017,depth,.008,black),(width,top,depth,.018,c),(width+.018,top+.018,depth,.006,rubber)]:
        path(curve(w,t,d),r,col)
    for x,y,d in curve(width,top,depth)[2::4]:
        disc(x,y,d-.020,.0036,steel,.004,9)
    for s in (-1,1):
        x=cx+s*width
        path([(x,base,depth),(x,base-.17,depth-.08),(x,base-.18,-.34)],.026,c)
        box(x,base-.416,-.91,.063,.48,depth+.98,c)
        # Recessed lock, guide strip and stop on the sliding rail.
        rod((x-.013*s,base-.174,-.36),(x-.013*s,base-.174,.34),.006,steel)
        box(x-.022*s,base-.177,.17,.039,.037,.091,rubber)
        rod((x-.042*s,base-.167,.17),(x-.042*s,base-.167,.242),.009,red)
        for i in range(5):
            disc(x,base-.04-i*.028,depth-.019-.013*i-.026,.0033,steel,.033,7)
        box(x,base-.239,-.75,.074,.034,depth+.75,rubber)
        for k in range(6):
            rod((x,base-.153,k*.052),(x,base-.144,k*.052),.005,steel,7)

def stick(x,y,d):
    global joint
    if abs(x)<.31:
        box(x,-.826,d-.092,.176,.198,.184,graphite,.018)
        for j in range(6):
            a=.076-.008*j
            rod((x,-.741+j*.024,d),(x,-.717+j*.024,d),a,rubber,16,a-.012)
    else:
        box(x,y-.265,d-.056,.11,.364,.103,dark,.018)
    joint='Stick'
    # Pivot of grip is below the knee.
    pivots[joint]=point(x,y-.33,d)
    rod((x,y-.35,d),(x,y-.112,d),.022,graphite)
    rod((x,y-.13,d),(x-.012,y-.015,d+.015),.025,rubber,14,.034)
    box(x,y,d-.029,.086,.055,.064,dark,.014)
    disc(x-.022,y,d-.038,.011,red,.01)
    dialknob(x+.011,y+.005,d-.027,.011,black)
    box(x+.033,y-.018,d-.034,.012,.008,.01,gold)
    joint='Cabin'

def quadrant(x,y,d,count):
    global joint
    box(x,y-.056,d-.097,.037*count+.046,.12,.19,dark)
    for i in range(count):
        u=x+(i-(count-1)/2)*.036
        box(u,y+.004,d-.084,.019,.003,.16,rubber)
        joint='Throttle'
        pivots[joint]=point(x,y-.046,d)
        rod((u,y-.022,d),(u,y+.095,d),.009,steel)
        box(u,y+.09,d-.03,.034,.048,.067,black,.009)
        box(u,y+.1,d-.031,.025,.004,.002,ivory)
    joint='Cabin'

def consoles(left,right,floor,name):
    global joint
    for s,x in [(-1,left),(1,right)]:
        for i in (-1,1):
            box(s*.112+i*.041-(.263 if name=='robin' else 0),-.846,.563,.021,.165,.13,graphite)
        # Keep the forward end below the sightline to the outer gauges.
        jet=name not in ('robin','atlas')
        box(x,-.631,-.27,.20,.455,.723 if jet else .95,dark)
        for j in range(-2 if jet else 0,3 if jet else 5):
            z=.10+j*.115
            if jet and ((s<0 and j>=1) or (name=='rafale' and s>0 and j==2)):
                continue
            box(x,-.401,z-.054,.181,.009,.107,slate if j%2 else graphite)
            for k in range(5):
                a=x-.064+k*.032
                if j%2:
                    box(a,-.393,z+.013,.022,.006,.064,rubber)
                    rod((a,-.392,z+.023),(a,-.378,z+.023),.008,grey,10)
                    box(a,-.38,z-.006,.015,.022,.015,gold if k==0 else black)
                    box(a,-.368,z-.01,.01,.002,.005,ivory)
                    continue
                rod((a,-.395,z),(a,-.366,z+.012*(k%2)),.005,steel,7)
                rod((a,-.366,z),(a,-.36,z),.006,red if k==1 and j==2 else black,9)
                rod((a,-.395,z+.034),(a,-.38,z+.034),.011,rubber,9)
        x=s*.112-(.263 if name=="robin" else 0)
        joint='PedalL' if s<0 else 'PedalR'
        box(x,-.803,.52,.153,.11,.053,slate)
        for k in range(6):
            box(x,-.85+k*.018,.516,.138,.007,.006,black)
        joint='Cabin'
    if name!='robin':
        box(0,-.771,-.548,.393,.276,.719,'273337',.065)
        for s in (-1,1):
            box(s*.191,-.687,-.513,.062,.141,.69,graphite,.024)
            for i in range(4):
                box(s*.197,-.605,-.193+i*.04,.042,.034,.023,gold if i%2 else black)
    box((left+right)/2,-.96,-.94,right-left+.22,.08,2.4,black)
    # Continuous sill and footwell at extreme head angles.
    for x,s in [(left,-1),(right,1)]:
        box(x+s*.092,-.64,-.91,.039,.65,floor+1,dark)
    box((left+right)/2,-.64,-.95,right-left+.22,.67,.06,dark)
    box(0,-.67,floor,1.52,.62,.08,dark)

def hood(half,top,side,d,c,flat=.38):
    a=half*flat
    pts=[(-half,-.67),(half,-.67),(half,side),(a,top),(-a,top),(-half,side)]
    plate(pts,d,.21,c,.006)
    line=[(x,y,d-.037) for x,y in pts[2:]]
    path(line,.019,rubber,14)
    for p,q in zip(line,line[1:]):
        a,b=point(*p),point(*q)
        face([a,b,b+Vector((0,.24,0)),a+Vector((0,.24,0))],dark)

def sight(y,d,w,h,style,raf=False):
    global shade
    box(0,y-h*.5-.022,d-.03,w+.028,.047,.124,black,worn=raf)
    for s in (-1,1):
        x=s*(w/2+.007)
        rod((x,y-h*.5-.03,d),(x,y+h*.32,d+.014),.008,graphite)
        if raf:
            fastener(x,y-h*.35,d-.0037,.0048)
        else:
            disc(x,y-h*.35,d-.009,.003,steel)
    for s in (-1,1):
        box(s*w*.42,y-h*.5-.012,d-.036,.023,.024,.024,graphite,worn=raf)
        if raf:
            fastener(s*w*.42,y-h*.5-.012,d-.036,.0062)
        else:
            disc(s*w*.42,y-h*.5-.012,d-.038,.0042,rim)
    shade='Glass'
    a=w/2
    b=h/2
    outline=[(-a,-b),(a,-b),(a,b-.026),(a-.023,b),(-a+.023,b),(-a,b-.026)]
    face([point(x,y+t,d+.006) for x,t in outline],white)
    shade='Paint'
    path([(x,y+t,d+.006) for x,t in outline+[outline[0]]],.0018,steel,7)
    tile(0,y,d,w,h,style,layer='Sight')

def warning(x,y,d,w,label='GEAR'):
    inset(x,y,d,w,.047,black)
    legend(x,y+.008,d-.001,w*.8,label)
    for j in range(3):
        box(x+(j-1)*w*.26,y-.01,d-.003,w*.19,.007,.004,[gold,'62c78b',red][j])

def switches(x,y,d,w,caption,raf=False):
    inset(x,y,d,w,.064)
    legend(x,y+.016,d-.001,w*.68,caption)
    for i in range(4):
        u=x+w*(i-1.5)/5
        disc(u,y-.009,d-.006,.008,black)
        if raf:
            disc(u,y-.009,d-.008,.006,steel,.003,6)
            rod((u,y-.009,d-.007),(u,y-.016,d-.023),.0025,rim,8)
            rod((u,y-.014,d-.019),(u,y-.018,d-.027),.004,red if i==0 else dark,10)
        else:
            rod((u,y-.008,d-.005),(u,y-.016,d-.023),.003,red if i==0 else rim,8)

def modern(raf):
    arch(0,.439,.247,-.115,.455,dark if raf else graphite)
    hood(.425,-.128,-.34,.717,black if raf else graphite,.31)
    consoles(-.375,.375,.764,'rafale' if raf else 'mirage')
    sight(0,.632,.212 if raf else .19,.20,'HUD',raf)
    if raf:
        mfd(0,-.245,.624,.198,.177,'MAP',raf=True)
        for s in (-1,1):
            mfd(s*.227,-.393,.682,.165,.141,'NAV' if s<0 else 'PFD',raf=True)
            gauge(.359*s,-.416,.677,.034,'RPM' if s<0 else 'ADI')
            warning(.211*s,-.265,.689,.077,'SYST' if s<0 else 'TRAIN')
            switches(.237*s,-.536,.667,.18,'ECLAIRAGE' if s<0 else 'SECOURS',raf)
        kneeboard()
        box(0,-.485,.645,.19,.237,.09,dark)
        tile(0,-.401,.642,.14,.044,'RADIO')
        stick(.324,-.302,.406)
    else:
        mfd(0,-.285,.665,.162,.144,'NAV')
        mfd(-.219,-.399,.682,.136,.128,'PFD')
        mfd(.219,-.399,.682,.136,.128,'MAP')
        tile(0,-.169,.67,.155,.029,'RADIO')
        for s in (-1,1):
            warning(s*.164,-.242,.681,.083,'ALARME' if s<0 else 'MOTEUR')
            gauge(s*.353,-.411,.679,.035,'SPD' if s<0 else 'RPM')
            switches(s*.218,-.536,.677,.164,'CARBURANT' if s<0 else 'FEUX')
        gauge(0,-.459,.67,.057,'ADI')
        stick(0,-.318,.407)
    quadrant(-.352,-.391,.304,2 if raf else 1)

def tiger():
    arch(0,.409,.215,-.146,.422,slate)
    hood(.404,-.131,-.305,.691,slate,.34)
    consoles(-.342,.342,.72,'f5')
    sight(-.016,.586,.161,.156,'RING')
    inset(0,-.209,.64,.164,.109,black)
    tile(0,-.203,.638,.112,.032,'RADIO')
    for s in (-1,1):
        dialknob(.056*s,-.241,.639)
    gauge(0,-.36,.636,.079,'SCOPE')
    for i,k in enumerate(['SPD','ADI','ALT','VSI','HDG','G']):
        gauge(-.291+(i%3)*.094,-.314-(i//3)*.11-(.052 if i%3==0 else 0),.657,.041,k)
    for i,k in enumerate(['RPM','RPM','EGT','EGT','FUEL','FUEL','OIL','OIL']):
        gauge(.147+(i%2)*.085,-.265-(i//2)*.078,.661,.033,k)
    warning(-.181,-.218,.66,.095,'CAUTION')
    switches(-.194,-.541,.67,.179,'ELECTRICAL')
    switches(.173,-.567,.67,.16,'ENGINE')
    stick(0,-.323,.397)
    quadrant(-.337,-.396,.314,2)

def trainer():
    arch(0,.425,.228,-.119,.454,graphite)
    hood(.385,-.166,-.314,.697,'838b8d',.575)
    consoles(-.341,.341,.762,'alpha')
    gauge(0,-.238,.623,.059,'ADI')
    for i,k in enumerate(['SPD','ALT','VSI','HDG','G','TURN']):
        gauge(-.142-(i%2)*.104,-.252-(i//2)*.106-(.046 if i%2 else 0),.676,.045,k)
    for i,k in enumerate(['RPM','RPM','EGT','EGT','FUEL','OIL']):
        gauge(.131+(i%2)*.095,-.252-(i//2)*.101-(.043 if i%2 else 0),.677,.04,k)
    for i in range(2):
        inset(0,-.347-i*.071,.624,.147,.066,dark)
        tile(0,-.342-i*.071,.622,.095,.026,'RADIO')
        for s in (-1,1):
            dialknob(.061*s,-.354-i*.071,.619,.008)
    for s in (-1,1):
        warning(s*.323,-.401,.674,.075,'FREIN' if s<0 else 'HUILE')
        switches(s*.15,-.562,.66,.16,'FUMEE' if s<0 else 'CIRCUIT')
        rod((s*.396,-.31,.37),(s*.396,-.238,.37),.012,gold)
    stick(0,-.321,.39)
    quadrant(-.327,-.399,.276,2)

def phantom():
    arch(0,.474,.235,-.182,.45,slate)
    for s in (-1,1):
        # Extend the windscreen posts into the coaming, behind both scopes.
        a=point(s*.284,-.204,.763)
        b=point(s*.168,.257,.47)
        rod((a.x,a.z,a.y),(b.x,b.z,b.y),.017,graphite)
        for i in range(8):
            pos=a.lerp(b,(i+.4)/8)
            disc(pos.x,pos.z,pos.y-.019,.0032,rim,.008,8)
        box(s*.269,-.178,.698,.052,.044,.058,black)
        for j,c in enumerate([red,gold,'57a87c']):
            disc(s*.269,-.163-j*.012,.696,.0048,c,.005,9)
        rod((s*.176,.25,.473),(s*.322,.149,.44),.014,graphite)
    path([(-.176,.25,.473),(0,.272,.458),(.176,.25,.473)],.013,black)
    hood(.464,-.176,-.335,.732,graphite,.64)
    consoles(-.409,.409,.76,'phantom')
    sight(0,.582,.191,.187,'RING')
    inset(0,-.23,.596,.316,.171,slate)
    gauge(0,-.231,.592,.076,'TV')
    for s in (-1,1):
        for i in range(2):
            dialknob(.123*s,-.209-i*.066,.594,.016,rim)
            legend(.122*s,-.186-i*.066,.594,.059,('SCALE','BRT','RETICLE','MODE')[i+(2 if s>0 else 0)])
    gauge(.256,-.262,.654,.07,'SCOPE')
    inset(-.238,-.265,.655,.119,.099,black)
    tile(-.238,-.265,.654,.101,.087,'STATUS')
    for s in (-1,1):
        for i in range(9):
            u=.369*s
            rod((u,-.329-.019*i,.644),(u+.024*s,-.337-.019*i,.644),.009,gold if i%2 else black)
    for i,k in enumerate(['MACH','SPD','ADI','ALT','G','VSI','HDG','FUEL']):
        gauge(-.3+(i%4)*.123,-.39-(i//4)*.124,.68,.054,k)
    for i,k in enumerate(['RPM','RPM','EGT','EGT','OIL','OIL','FUEL','FUEL']):
        gauge(.195+(i%2)*.085,-.38-(i//2)*.078,.695,.034,k)
    for s in (-1,1):
        switches(.374*s,-.42,.693,.104,'LIGHTS' if s<0 else 'AUX')
        switches(.214*s,-.615,.672,.158,'GENERATOR')
    stick(0,-.36,.392)
    quadrant(-.385,-.39,.31,2)

def robin():
    # 1.10 m cabin, left seat. The original upper frame and animated prop
    # are part of the exterior and remain visible.
    hood(.539,-.295,-.378,.808,'544f4a',.79)
    for i,k in enumerate(['SPD','ADI','ALT','G','TURN','HDG','VSI','RPM']):
        gauge(-.446+i%4*.109,-.379-(i//4)*.109,.786,.046,k)
    for i in range(3):
        y=-.354-i*.073
        inset(.028,y,.774,.178,.068,dark)
        tile(.028,y,.772,.112,.032,'RADIO' if i==0 else 'COM' if i==1 else 'XPDR')
        for s in (-1,1):
            dialknob(.028+s*.072,y-.009,.772,.01)
    for i,k in enumerate(['FUEL','OIL','EGT','RPM','VOLTS','FUEL']):
        gauge(.193+i%3*.093,-.378-(i//3)*.092,.788,.037,k)
    for s in (-1,1):
        switches(s*.303,-.576,.761,.201,'BATTERIE' if s<0 else 'ECLAIRAGE')
        box(s*.526,-.699,-.327,.062,.676,1.12,blue)
        rod((s*.519,-.352,-.23),(s*.519,-.352,.825),.032,ivory)
    for i,c in enumerate([black,blue,red]):
        x=i*.06-.043
        rod((x,-.56,.674),(x,-.56,.793),.009,steel)
        disc(x,-.56,.65,.023,c,.036)
    stick(-.263,-.412,.396)
    for s in (-1,1):
        rod((s*.422,-.565,.771),(s*.422,-.577,.723),.006,steel)
        box(s*.422,-.579,.709,.038,.018,.026,black)
    # Dual seat cabin with the pedals aligned to the left seat.
    consoles(-.49,.49,.93,'robin')
    for x in (-.263,.263):
        box(x,-.789,-.43,.34,.16,.66,blue,.05)
        for t in (-1,1):
            box(x+t*.151,-.69,-.39,.062,.1,.59,dark,.022)

def atlas():
    cx=.553
    box(cx,-.594,.984,2.93,.783,.295,'48535d',.054)
    box(cx,-.21,.86,2.92,.088,.44,dark,.022)
    box(cx,.431,.271,3.04,.127,1.16,grey)
    for s in (-1,1):
        x=cx+s*1.445
        path([(x,-.297,1.04),(cx+1.204*s,.36,.78),(cx+1.204*s,.36,-.3)],.052,grey)
        box(x,-.657,-.28,.19,.895,1.42,slate)
        box(cx+.341*s,-.136,.915,.631,.13,.183,slate)
        for i in range(6):
            a=cx+.341*s+(i-2.5)*.097
            dialknob(a,-.148,.906,.021)
            legend(a,-.105,.911,.067,['HDG','SPD','ALT','NAV','V/S','AP'][i])
        for i in range(5):
            switches(cx+s*.155,.244+i*.069,.61,.279,'HYDRAULICS' if i%2 else 'ELECTRICAL')
    rod((cx,-.161,1.265),(cx,.414,.814),.043,slate)
    for side in (-1,1):
        for i in range(4):
            x=cx+side*(.742+.132*i)
            inset(x,-.143,.936,.12,.099,graphite)
            dialknob(x,-.147,.926,.026)
            legend(x,-.11,.933,.095,['EFIS','BARO','RANGE','MODE'][i])
        rod((cx+.651*side,-.205,.717),(cx+.651*side,-.181,.717),.019,black)
    for i,name in enumerate(['PFD','NAV','ENG','SYS','NAV','PFD']):
        mfd(cx+(i-2.5)*.385,-.438,.929,.311,.314,name,False)
    box(cx,-.769,.664,.774,.291,.42,slate)
    for s in (-1,1):
        mfd(cx+s*.184,-.797,.621,.28,.237,'MAP' if s<0 else 'SYS',False)
    quadrant(cx,-.659,.266,4)
    for i in range(2):
        x=i*cx*2
        box(x,.295,.58,.321,.108,.26,graphite)
        rod((x,.267,.681),(x,.145,.658),.023,slate)
    sight(.006,.678,.267,.23,'HUD')
    box(-.711,-.593,.032,.29,.315,.713,slate)
    stick(-.555,-.361,.366)
    consoles(-.807,1.85,1.07,'atlas')
    box(cx,-.89,-.39,.68,.44,.75,graphite)
    for s in (-1,1):
        for j in range(5):
            for i in range(6):
                x=cx+s*(.131+i*.034)
                z=.109-j*.033
                box(x,-.665,z,.029,.012,.027,black)
                box(x,-.658,z+.006,.009,.002,.009,rim)

layout={'mirage':lambda:modern(False),'rafale':lambda:modern(True),'alpha':trainer,'f5':tiger,'atlas':atlas,'phantom':phantom,'robin':robin}

def linear(hexcode):
    return tuple((int(hexcode[k:k+2],16)/255)**2.2 for k in (0,2,4))+(1.0,)

def export(name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    layout[name]()
    for (node,material),(vertices,faces,colors,uvs,smooth) in batches.items():
        key=node if material=='Paint' else material
        mesh=bpy.data.meshes.new(key)
        pivot=pivots.get(node,Vector())
        mesh.from_pydata([v-pivot for v in vertices],[],faces)
        mesh.update()
        if material=='Paint':
            attr=mesh.color_attributes.new(name='Paint',type='BYTE_COLOR',domain='POINT')
            values={c:linear(c) for c in set(colors)}
            for i,c in enumerate(colors):
                attr.data[i].color=values[c]
        else:
            layer=mesh.uv_layers.new()
            for loop in mesh.loops:
                layer.data[loop.index].uv=uvs[loop.vertex_index]
        obj=bpy.data.objects.new(key,mesh)
        bpy.context.collection.objects.link(obj)
        obj.location=pivot
        obj['surface']=material
        if material=='Markings' and name=='rafale':
            obj['kneeboard']=True
        if material in tiles:
            obj['tiles']=','.join(tiles[material])
        mat=bpy.data.materials.get(material) or bpy.data.materials.new(name=material)
        mat.use_nodes=True
        bs=mat.node_tree.nodes.get('Principled BSDF')
        if material=='Paint' and not bs.inputs['Base Color'].is_linked:
            vc=mat.node_tree.nodes.new('ShaderNodeVertexColor')
            vc.layer_name='Paint'
            mat.node_tree.links.new(vc.outputs['Color'],bs.inputs['Base Color'])
            bs.inputs['Roughness'].default_value=.59
            bs.inputs['Metallic'].default_value=.26
        if any(smooth):
            bm=bmesh.new()
            bm.from_mesh(mesh)
            fabric=[]
            for polygon,flag in zip(bm.faces,smooth):
                if flag:
                    polygon.smooth=True
                    fabric.extend(polygon.verts)
            bmesh.ops.remove_doubles(bm,verts=fabric,dist=.00001)
            bm.to_mesh(mesh)
            bm.free()
        mesh.materials.append(mat)
    bpy.ops.wm.save_as_mainfile(filepath=str(source/(name+'.blend')))
    bpy.ops.export_scene.gltf(filepath=str(out/(name+'.glb')),export_format='GLB',export_extras=True,export_yup=True)

for name in (sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else layout):
    joint,shade='Cabin','Paint'
    batches=defaultdict(lambda:([],[],[],[],[]))
    tiles=defaultdict(list)
    pivots={}
    export(name)
