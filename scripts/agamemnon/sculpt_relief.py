"""Editable bronze animal reliefs for sculpt.py; no textures or projected imagery.

Public API: chest_creatures(api), lion_mask(api, name, center, size, part, region=""),
shield_lion(api, name="shield_lion", part="shield", region="shield").
api supplies mesh(), ribbon(), OBJECTS. All geometry fronts toward -Y, carries
UVMap plus the host semantic fields, and may be bent onto a shield after creation.
The lion is an authored interpretation; hidden anatomy is not image recovery.
"""
import math
from mathutils import Vector

TAU = math.tau


def _g(x, center, width):
    return math.exp(-((x-center)/width)**2)


def _cat(points, t):
    q = max(0., min(1., t)) * (len(points)-1)
    i = min(int(q), len(points)-2)
    f = q-i
    a,b,c,d = [Vector(points[max(0,min(len(points)-1,k))]) for k in (i-1,i,i+1,i+2)]
    return .5*((2*b)+(-a+c)*f+(2*a-5*b+4*c-d)*f*f+(-a+3*b-3*c+d)*f*f*f)


def _dome(api, name, center, radii, part, region, slot="gold", field=None, angle=0., rows=10, segments=40):
    """Closed continuous sculpted volume, radial top and shallow embedded back."""
    cx,cy,cz=center
    rx,depth,rz=radii
    verts=[]; faces=[]; uv=[]
    # Poles are separate vertices; no coincident surface seams or zero-area quads.
    verts.append((cx,cy-depth*(field(0,0) if field else 1),cz));uv.append((.5,.5))
    for j in range(1,rows+1):
        r=j/rows
        for i in range(segments):
            a=TAU*i/segments
            x=math.cos(a)*r;z=math.sin(a)*r
            h=math.sqrt(max(0,1-r*r))
            if field: h*=field(x,z)
            dx=rx*x; dz=rz*z
            verts.append((cx+dx*math.cos(angle)-dz*math.sin(angle),cy-depth*h,cz+dx*math.sin(angle)+dz*math.cos(angle)))
            uv.append((x*.5+.5,z*.5+.5))
    for i in range(segments):faces.append((0,1+i,1+(i+1)%segments))
    for j in range(rows-1):
        a=1+j*segments;b=a+segments
        for i in range(segments):faces.append((a+i,b+i,b+(i+1)%segments,a+(i+1)%segments))
    back=len(verts);verts.append((cx,cy+depth*.10,cz));uv.append((.5,.5))
    for i in range(segments):faces.append((back,1+(rows-1)*segments+(i+1)%segments,1+(rows-1)*segments+i))
    ob=api.mesh(name,verts,faces,slot,part,region,uv=uv,role="relief")
    ob['authoring_method']='continuous contoured animal bas-relief volume'
    return ob


def _limb(api,name,points,widths,depths,part,region,slot="gold",segments=24,cross=12):
    """Swept closed volume with varying anatomical width and elliptical depth."""
    verts=[];faces=[];uv=[]
    for j in range(segments+1):
        t=j/segments;p=_cat(points,t)
        tang=_cat(points,min(1,t+.001))-_cat(points,max(0,t-.001))
        side=Vector((tang.z,0,-tang.x)).normalized()
        width=_cat([(w,0,0) for w in widths],t).x
        depth=_cat([(d,0,0) for d in depths],t).x
        for i in range(cross):
            a=TAU*i/cross
            v=p+side*(math.cos(a)*width)+Vector((0,-math.sin(a)*depth,0))
            verts.append(tuple(v));uv.append((i/cross,t))
    for j in range(segments):
        for i in range(cross):
            a=j*cross+i;b=j*cross+(i+1)%cross
            faces.append((a,b,b+cross,a+cross))
    faces.append(tuple(reversed(range(cross))))
    faces.append(tuple(segments*cross+i for i in range(cross)))
    return api.mesh(name,verts,faces,slot,part,region,uv=uv,role="relief")


def _lock(api,name,points,width,depth,part,region):
    return _limb(api,name,points,[width*.65,width,width*.63,.0003],
                 [depth*.65,depth,depth*.65,.00015],part,region,segments=12,cross=8)


def _fuse(api, objects, name, part, region, voxel):
    """Create an editable unified sculpt mesh with continuous anatomical transitions.

    Voxel remeshing removes overlap seams in the sculpt, rather than hiding them
    with material. Fine eyes, teeth and mane remain independent editable parts.
    """
    import bpy
    import bmesh
    verts=[];faces=[]
    for ob in objects:
        offset=len(verts)
        verts.extend(tuple(v.co) for v in ob.data.vertices)
        faces.extend(tuple(offset+i for i in poly.vertices) for poly in ob.data.polygons)
    ob=api.mesh(name,verts,faces,'gold',part,region,role='relief')
    bm=bmesh.new();bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bm.to_mesh(ob.data);bm.free()
    refine=ob.modifiers.new('Anatomical cage refinement','SUBSURF')
    refine.levels=1
    remesh=ob.modifiers.new('Continuous sculpt union','REMESH')
    remesh.mode='VOXEL';remesh.voxel_size=voxel;remesh.use_smooth_shade=True
    smooth=ob.modifiers.new('Sculpt transition smoothing','SMOOTH')
    smooth.factor=1.2;smooth.iterations=4
    bpy.context.view_layer.objects.active=ob
    bpy.ops.object.modifier_apply(modifier=refine.name)
    bpy.ops.object.modifier_apply(modifier=remesh.name)
    bpy.ops.object.modifier_apply(modifier=smooth.name)
    layer=ob.data.uv_layers.get('UVMap') or ob.data.uv_layers.new(name='UVMap')
    for poly in ob.data.polygons:
        poly.use_smooth=True
        for loop in poly.loop_indices:
            point=ob.data.vertices[ob.data.loops[loop].vertex_index].co
            layer.data[loop].uv=(point.x*.5+.5,point.z*.4)
    ob['authoring_method']='editable unified sculpt mesh from intersecting anatomical cages'
    for source in objects:
        api.OBJECTS.remove(source)
        bpy.data.objects.remove(source,do_unlink=True)
    return ob


def _outline(points, t):
    q=(t%1)*len(points);i=int(q);f=q-i
    a,b,c,d=[Vector(points[k%len(points)]) for k in (i-1,i,i+1,i+2)]
    return .5*((2*b)+(-a+c)*f+(2*a-5*b+4*c-d)*f*f+(-a+3*b-3*c+d)*f*f*f)


def _patch(api,name,outline,center,depth,part,region,field=None,rows=28,segments=96,slot="gold"):
    """Closed chased-metal surface with an authored silhouette and sculpted height.

    Unlike an ellipsoid cage this supports angular nasal, scapular and joint
    planes. Fields are anatomical measurements in local X/Z, not image samples.
    """
    c=Vector(center);verts=[tuple(c+Vector((0,-depth*(field(c.x,c.z) if field else 1),0)))];uv=[(.5,.5)];faces=[]
    for j in range(1,rows+1):
        r=j/rows
        for i in range(segments):
            rim=_outline(outline,i/segments);p=c.lerp(rim,r)
            h=max(0,1-r*r)**.62
            if field:h*=max(.03,field(p.x,p.z))
            p.y-=depth*h
            verts.append(tuple(p));uv.append((.5+.5*r*math.cos(TAU*i/segments),.5+.5*r*math.sin(TAU*i/segments)))
    for i in range(segments):faces.append((0,1+i,1+(i+1)%segments))
    for j in range(rows-1):
        a=1+j*segments;b=a+segments
        for i in range(segments):faces.append((a+i,b+i,b+(i+1)%segments,a+(i+1)%segments))
    k=len(verts);verts.append(tuple(c+Vector((0,depth*.12,0))));uv.append((.5,.5))
    for i in range(segments):faces.append((k,1+(rows-1)*segments+(i+1)%segments,1+(rows-1)*segments+i))
    return api.mesh(name,verts,faces,slot,part,region,uv=uv,role="relief")


def _chased_leaf(api,name,points,width,depth,part,region,feather=False):
    """Tapered hair/feather blade with actual incised vanes and a central ridge.

    The back penetrates the supporting relief. Fine sculpture is in vertices,
    including directional barbs; it survives a neutral material override.
    """
    rows=36 if feather else 26;cross=16;verts=[];uv=[];faces=[]
    for j in range(rows+1):
        t=j/rows;p=_cat(points,t)
        tangent=_cat(points,min(1,t+.002))-_cat(points,max(0,t-.002))
        side=Vector((tangent.z,0,-tangent.x)).normalized()
        w=width*(.40+.60*math.sin(math.pi*t)**.6)*(1-t**3.5)+width*.009
        for k in range(cross+1):
            a=-1+2*k/cross
            profile=max(0,1-a*a)**.65
            # Incised strands follow the lock; feathers have chevron vanes.
            grooves=.13*(.5+.5*math.cos(a*math.pi*6+(t*55 if feather else t*2)))
            ridge=.23*_g(a,0,.12) if feather else .08*math.cos(a*math.pi*4+t*3)
            h=depth*profile*(1-grooves+ridge)*max(0,math.sin(math.pi*t))**.55
            v=p+side*(a*w)+Vector((0,-h,0))
            verts.append(tuple(v));uv.append((k/cross,t))
    for j in range(rows):
        for k in range(cross):
            a=j*(cross+1)+k;faces.append((a,a+1,a+cross+2,a+cross+1))
    # Solid recessed back; no paper strips or open ribbon edges.
    boundary=list(range(cross+1))+[j*(cross+1)+cross for j in range(1,rows+1)]+[rows*(cross+1)+k for k in range(cross-1,-1,-1)]+[j*(cross+1) for j in range(rows-1,0,-1)]
    mid=len(verts);p=_cat(points,.5);p.y+=depth*.22;verts.append(tuple(p));uv.append((.5,.5))
    for i in range(len(boundary)):faces.append((mid,boundary[(i+1)%len(boundary)],boundary[i]))
    return api.mesh(name,verts,faces,"gold",part,region,uv=uv,role="relief")


def _seat_blades(blades, foundation):
    """Embed chased hairs in their sculpted metal backing without floating roots."""
    from mathutils.bvhtree import BVHTree
    tree=BVHTree.FromPolygons([v.co for v in foundation.data.vertices],
                             [tuple(f.vertices) for f in foundation.data.polygons],all_triangles=False)
    for ob in blades:
        # Chased leaves have 17 vertices per transverse row and one back vertex.
        vertices=ob.data.vertices;rows=(len(vertices)-1)//17
        for j in range(rows):
            baseline=(vertices[j*17].co.y+vertices[j*17+16].co.y)*.5
            for k in range(17):
                v=vertices[j*17+k];height=max(0,baseline-v.co.y)
                loc,normal,index,distance=tree.ray_cast(Vector((v.co.x,-2,v.co.z)),Vector((0,1,0)))
                if loc is not None:v.co.y=loc.y-height-.00008
        # Back fan stays buried in the backing volume.
        v=vertices[-1];loc,normal,index,distance=tree.ray_cast(Vector((v.co.x,-2,v.co.z)),Vector((0,1,0)))
        if loc is not None:v.co.y=loc.y+.0002


def lion_mask(api,name,center,size,part,region=""):
    """Chased frontal lion mask: orbital sockets, wedge nose and a parted roar."""
    start=len(api.OBJECTS);cx,cy,cz=center
    def p(x,y,z):return(cx+x*size,cy+y*size,cz+z*size)
    def dome(label,pos,radii,**kwargs):return _dome(api,name+'_'+label,p(*pos),tuple(v*size for v in radii),part,region,**kwargs)
    def limb(label,pts,w,d,**kwargs):return _limb(api,name+'_'+label,[p(*v) for v in pts],[v*size for v in w],[v*size for v in d],part,region,**kwargs)
    mane=dome('embedded_mane',(0,.055,-.10),(.86,.23,1.10),rows=32,segments=128)
    hair_start=len(api.OBJECTS)
    # A flowing mane follows the head, rather than radiating as a sun emblem.
    for side in (-1,1):
        for tier in range(3):
            for i in range(11):
                t=i/10;a=.22+t*2.66
                x=side*(.46+tier*.12)*math.sin(a)
                z=.035+(.60+tier*.12)*math.cos(a)
                pts=[p(x,-.045-tier*.019,z),p(x+side*.13,-.14-tier*.019,z-.07),
                     p(x+side*(.15-.13*t),-.12-tier*.015,z-.24),p(x+side*.06,-.025,z-.37)]
                _chased_leaf(api,name+'_flowing_mane_%s_%s_%s'%(side,tier,i),pts,size*.071,size*.025,part,region)
    for i in range(8):
        x=(i-3.5)*.104
        _chased_leaf(api,name+'_forelock_'+str(i),[p(x,-.035,.54),p(x+.07,-.12,.69),p(x+.12,-.09,.83),p(x+.10,.00,.91)],size*.067,size*.03,part,region)
    _seat_blades(api.OBJECTS[hair_start:],mane)
    # A single dense facial field supplies brow ridge and cheekbone continuity.
    contour=[(-.54,.55),(-.64,.30),(-.64,-.08),(-.45,-.30),(-.31,-.47),(0,-.52),(.31,-.47),(.45,-.30),(.64,-.08),(.64,.30),(.54,.55),(0,.66)]
    def field(x,z):
        x=(x-cx)/size;z=(z-cz)/size
        return (1+.35*_g(abs(x),.40,.23)*_g(z,.37,.13)
                -.60*_g(abs(x),.37,.16)*_g(z,.19,.12)
                +.26*_g(abs(x),.47,.20)*_g(z,-.08,.25)
                +.50*_g(x,0,.15)*_g(z,.17,.38)
                -.78*_g(x,0,.26)*_g(z,-.40,.19))
    _patch(api,name+'_continuous_facial_planes',[p(x,-.015,z) for x,z in contour],p(0,-.06,.18),size*.24,part,region,field,rows=48,segments=128)
    for side in (-1,1):
        dome('ear_'+str(side),(side*.60,-.13,.62),(.17,.054,.20),angle=-side*.20,rows=16)
        dome('ear_concha_'+str(side),(side*.60,-.174,.63),(.105,.007,.123),slot='armor')
        dome('eyeball_'+str(side),(side*.35,-.214,.23),(.086,.032,.046),rows=12)
        limb('upper_lid_'+str(side),[(side*.18,-.244,.29),(side*.35,-.266,.30),(side*.51,-.229,.27)],[.018,.028,.01],[.013]*3,segments=24)
        limb('lower_lid_'+str(side),[(side*.20,-.233,.22),(side*.35,-.245,.198),(side*.49,-.225,.25)],[.008,.015,.008],[.009]*3,segments=20)
        # Low whisker planes taper into the cheek instead of two round pads.
        pts=[(side*.025,-.27,-.045),(side*.25,-.25,.015),(side*.46,-.22,-.15),(side*.36,-.27,-.30),(side*.06,-.30,-.28)]
        _patch(api,name+'_muzzle_plane_'+str(side),[p(*v) for v in pts],p(side*.235,-.26,-.16),size*.085,part,region,rows=28,segments=80)
        for i in range(4):
            limb('whisker_root_%s_%s'%(side,i),[(side*(.11+i*.04),-.297,-.13),(side*(.18+i*.047),-.287,-.16),(side*(.26+i*.035),-.265,-.21)],
                 [.0035]*3,[.0025]*3,slot='armor',segments=10,cross=6)
        limb('tear_fold_'+str(side),[(side*.26,-.195,.11),(side*.29,-.220,.025),(side*.34,-.215,-.04)],[.009,.012,.004],[.008]*3,segments=20)
    # Flat top / downward triangular nose, with modeled alae and nostril pits.
    outline=[(-.18,-.32,-.04),(-.10,-.34,-.015),(0,-.355,-.04),(.10,-.34,-.015),(.18,-.32,-.04),(.12,-.34,-.14),(0,-.37,-.20),(-.12,-.34,-.14)]
    _patch(api,name+'_nasal_wedge',[p(*v) for v in outline],p(0,-.33,-.10),size*.024,part,region,rows=20,segments=64)
    for side in (-1,1):dome('nostril_'+str(side),(side*.115,-.354,-.10),(.039,.006,.021),slot='armor',rows=10)
    dome('recessed_mouth',(0,-.11,-.38),(.24,.009,.15),slot='armor',rows=20)
    limb('lower_jaw',[(-.34,-.15,-.26),(-.265,-.21,-.44),(0,-.25,-.53),(.265,-.21,-.44),(.34,-.15,-.26)],
         [.065,.07,.115,.07,.065],[.06,.07,.075,.07,.06],segments=44,cross=16)
    for side in (-1,1):
        limb('canine_'+str(side),[(side*.19,-.32,-.28),(side*.18,-.319,-.37),(side*.15,-.30,-.40)],[.027,.018,.001],[.019,.012,.001],segments=16)
    for i in range(4):
        x=(i-1.5)*.044
        limb('incisor_'+str(i),[(x,-.28,-.295),(x,-.28,-.34)],[.019,.014],[.012,.009],segments=6,cross=8)
    for i in range(9):
        x=(i-4)*.05
        _chased_leaf(api,name+'_chin_fur_'+str(i),[p(x,-.27,-.49),p(x*1.1,-.29,-.61),p(x*1.05,-.20,-.76)],size*.034,size*.012,part,region)
    return api.OBJECTS[start:]


def shield_lion(api,name="shield_lion",part="shield",region="shield"):
    """Anatomical rampant lion, modeled as shallow continuous metal relief."""
    start=len(api.OBJECTS)
    def dome(label,p,r,**kwargs):return _dome(api,name+'_'+label,p,r,part,region,**kwargs)
    def limb(label,p,w,d,**kwargs):return _limb(api,name+'_'+label,p,w,d,part,region,**kwargs)
    def patch(label,points,center,depth,field=None):return _patch(api,name+'_'+label,points,center,depth,part,region,field=field,rows=38,segments=100)
    def leaf(label,pts,w,d):return _chased_leaf(api,name+'_'+label,pts,w,d,part,region)
    # Long hook is recessed behind the body and joined at the tail root.
    limb('tail',[(.064,.003,-.135),(.123,.003,-.202),(.148,.003,-.155),(.146,.003,-.039),(.132,.003,.016),(.117,.003,-.011)],
         [.008,.006,.005,.0048,.004,.0015],[.004]*6,segments=64,cross=12)
    for i in range(5):leaf('tail_tuft_'+str(i),[(.117+i*.002,-.001,-.007),(.113+i*.003,-.006,-.020),(.122+i*.002,-.003,-.039)],.0035,.0015)
    anatomy_start=len(api.OBJECTS)
    # Torso outline follows the shoulder blade, ribcage, abdominal tuck and pelvis.
    outline=[(-.002,.006,.105),(-.035,.006,.075),(-.043,.006,.031),(-.019,.006,-.011),(-.003,.006,-.060),(-.020,.006,-.114),
             (.009,.006,-.156),(.066,.006,-.170),(.096,.006,-.139),(.077,.006,-.100),(.065,.006,-.037),(.080,.006,.021),(.062,.006,.089),(.027,.006,.116)]
    def torso_field(x,z):
        return (1+.30*_g(x,.035,.044)*_g(z,.018,.054)+.16*_g(x,.065,.032)*_g(z,-.112,.029)
                -.25*_g(x,.011,.016)*_g(z,-.067,.046)-.12*_g(x,.006+z*.35,.006)*_g(z,.017,.065))
    patch('ribcage_abdominal_planes',outline,(.030,.002,-.025),.027,torso_field)
    # Far limbs sit lower in the relief, with visible elbows, wrists and heel bends.
    limb('far_foreleg',[(-.022,-.005,.032),(-.055,-.008,.004),(-.076,-.008,-.045),(-.088,-.008,-.090)],
         [.016,.012,.007,.0055],[.007,.007,.005,.004],segments=36,cross=16)
    limb('far_hindleg',[(.012,-.002,-.104),(-.006,-.006,-.151),(-.025,-.006,-.199),(-.036,-.007,-.223),(-.057,-.008,-.227)],
         [.024,.020,.010,.006,.006],[.011,.01,.006,.004,.004],segments=38,cross=16)
    # Forelimb has a scapular ridge, triceps taper and a flexed carpal joint.
    limb('near_foreleg',[(-.008,-.010,.066),(-.038,-.025,.029),(-.061,-.025,.001),(-.058,-.018,-.030),(-.074,-.019,-.061)],
         [.022,.017,.013,.007,.0065],[.011,.01,.008,.0048,.005],segments=40,cross=20)
    limb('near_hindleg',[(.067,-.013,-.111),(.052,-.026,-.152),(.073,-.018,-.193),(.066,-.016,-.222),(.044,-.017,-.233)],
         [.029,.022,.010,.0065,.010],[.013,.012,.007,.0045,.005],segments=40,cross=20)
    for label,x,y,z,sc in [('near_front',-.075,-.020,-.063,.84),('far_front',-.090,-.010,-.093,.75),('near_back',.043,-.019,-.234,1),('far_back',-.058,-.011,-.229,.88)]:
        outline=[(x-.018*sc,y,z+.006*sc),(x-.009*sc,y,z+.015*sc),(x+.008*sc,y,z+.012*sc),(x+.016*sc,y,z-.003*sc),(x+.006*sc,y,z-.011*sc),(x-.017*sc,y,z-.01*sc)]
        patch(label+'_metacarpus',outline,(x,y,z),.0055*sc)
        for digit in range(4):
            xx=x-.013*sc+digit*.0075*sc
            limb(label+'_digit_'+str(digit),[(xx,y-.002,z-.002),(xx-.002,y-.005,z-.010),(xx-.006,y-.003,z-.013)],
                 [.0042*sc,.0035*sc,.002*sc],[.003*sc]*3,segments=12,cross=10)
    _fuse(api,api.OBJECTS[anatomy_start:],name+'_continuous_anatomy',part,region,.0007)
    # Fine low muscle boundaries flow with the same limb. Never separate round lobes.
    for label,pts,w in [
        ('scapular_spine',[(.013,-.024,.064),(-.008,-.035,.046),(-.023,-.033,.016)],.0027),
        ('triceps_tendon',[(-.028,-.032,.026),(-.046,-.033,.008),(-.050,-.024,-.020)],.0018),
        ('forearm_extensor',[(-.059,-.027,-.002),(-.063,-.026,-.030),(-.074,-.024,-.053)],.0011),
        ('haunch_tendon',[(.070,-.032,-.128),(.058,-.036,-.150),(.065,-.027,-.179)],.0016),
        ('rib_margin',[(.057,-.023,.008),(.046,-.030,-.022),(.019,-.025,-.044)],.0014)]:
        limb(label,pts,[w,w,w*.25],[w*.40]*3,segments=28,cross=10)
    # Mane foundation is a shallow contour, with 90 flowing carved hair blades.
    mane_outline=[(-.025,.002,.237),(.034,.002,.265),(.079,.002,.238),(.094,.002,.169),(.095,.002,.092),(.076,.002,.008),(.051,.002,-.043),(.036,.002,.030),(.016,.002,.091),(-.004,.002,.137)]
    mane=patch('mane_foundation',mane_outline,(.047,-.006,.135),.018)
    hair_start=len(api.OBJECTS)
    for column in range(6):
        for row in range(15):
            t=row/14;z=.248-.272*t**.91+(.009 if column%2 else 0)+.003*math.sin(row+column)
            x=-.009+column*.016+.018*t
            # Taper the root at the crown and lower chest, following the mane mass.
            if (row<2 and column==5) or (row>11 and column<3):continue
            wave=.006*math.sin(row*1.7+column*.8)
            pts=[(x,-.028,z),(x+.010+wave,-.036,z-.009),
                 (x+.008+wave,-.037,z-.028-column*.001),(x-.002,-.026,z-.043-column*.002)]
            leaf('carved_mane_%s_%s'%(column,row),pts,.0060,.0020)
    _seat_blades(api.OBJECTS[hair_start:],mane)
    # Profile face: angled forehead/stop, nasal bridge, zygomatic arch and upper lip.
    face_outline=[(-.017,-.022,.238),(-.047,-.023,.227),(-.059,-.023,.205),(-.055,-.024,.194),(-.077,-.023,.169),(-.067,-.024,.153),
                  (-.039,-.023,.153),(-.017,-.022,.169),(.010,-.021,.195),(.009,-.021,.223)]
    def face_field(x,z):
        return 1+.32*_g(x,-.038,.020)*_g(z,.213,.010)-.60*_g(x,-.039,.011)*_g(z,.201,.010)+.29*_g(x,-.007,.018)*_g(z,.180,.018)
    patch('cranial_face_planes',face_outline,(-.025,-.026,.198),.023,face_field)
    patch('nasal_bridge',[(-.046,-.033,.207),(-.059,-.032,.198),(-.081,-.039,.174),(-.068,-.043,.164),(-.047,-.033,.180)],(-.063,-.035,.184),.010)
    dome('eye',(-.040,-.038,.201),(.006,.003,.004),rows=14,segments=40)
    limb('orbital_brow',[(-.054,-.045,.207),(-.040,-.049,.215),(-.022,-.043,.208)], [.0025,.004,.0013],[.0018,.0023,.001],segments=28,cross=12)
    limb('lower_eyelid',[(-.051,-.042,.200),(-.041,-.044,.197),(-.031,-.041,.201)],[.0011,.0017,.001],[.001]*3,segments=20,cross=10)
    patch('upper_muzzle',[(-.080,-.038,.177),(-.085,-.040,.163),(-.072,-.043,.151),(-.049,-.041,.154),(-.038,-.036,.163),(-.054,-.038,.176)],(-.062,-.042,.163),.009)
    patch('nose_wedge',[(-.080,-.050,.179),(-.089,-.050,.175),(-.089,-.050,.167),(-.083,-.050,.164),(-.075,-.050,.174)],(-.083,-.051,.173),.0037)
    dome('nostril',(-.082,-.055,.173),(.0035,.001,.0027),slot='armor',rows=10,segments=32)
    # Mouth remains genuinely deep, with a recessed bowl and free upper canines.
    patch('oral_cavity',[(-.057,-.020,.157),(-.028,-.020,.154),(-.023,-.020,.116),(-.042,-.020,.097),(-.062,-.020,.112)],(-.041,-.022,.130),.002)
    # Assign the mouth bronze darkness through the normal material API.
    dome('oral_recess',(-.043,-.024,.129),(.022,.002,.027),slot='armor',rows=20,segments=64)
    limb('mandible',[(-.012,-.026,.167),(-.022,-.033,.142),(-.025,-.033,.112),(-.044,-.037,.100),(-.063,-.038,.112)],
         [.012,.007,.007,.010,.0048],[.006,.005,.005,.006,.003],segments=42,cross=18)
    limb('lower_lip',[(-.061,-.041,.115),(-.045,-.043,.109),(-.029,-.038,.119)],[.0022,.0029,.0015],[.0015]*3,segments=24,cross=10)
    for label,pts in [('upper_canine',[(-.065,-.050,.153),(-.063,-.051,.141),(-.057,-.048,.134)]),
                      ('rear_canine',[(-.032,-.040,.153),(-.033,-.040,.143),(-.037,-.040,.139)]),
                      ('lower_canine',[(-.054,-.044,.109),(-.055,-.045,.122),(-.050,-.044,.126)])]:
        limb(label,pts,[.0033,.002,.00015],[.0025,.0017,.00012],segments=20,cross=12)
    for i in range(4):
        x=-.077+i*.005
        limb('incisor_'+str(i),[(x,-.047,.154),(x+.001,-.047,.150)],[.002,.0015],[.0015,.001],segments=8,cross=8)
    dome('ear',(.008,-.017,.222),(.013,.009,.018),angle=-.10,rows=22,segments=64)
    dome('ear_concha',(.006,-.026,.223),(.007,.001,.010),slot='armor',rows=14)
    for i in range(10):
        leaf('beard_'+str(i),[(-.054+i*.004,-.032,.105),(-.055+i*.005,-.040,.092),(-.049+i*.004,-.025,.075)],.0028,.0015)
    for i in range(6):
        limb('muzzle_chase_'+str(i),[(-.072+i*.002,-.052,.164),(-.068+i*.003,-.053,.160),(-.060+i*.003,-.049,.159)],
             [.0005]*3,[.00025]*3,segments=12,cross=6)
    # Low chased fur on shoulder and flank follows anatomy rather than noise.
    for i in range(17):
        z=.018-i*.008
        x=.076-.024*math.sin(i/16*math.pi)
        leaf('flank_fur_'+str(i),[(x,-.014,z),(x-.005,-.021,z-.011),(x-.009,-.012,z-.021)],.0022,.001)
    for obj in api.OBJECTS[start:]:
        for v in obj.data.vertices:
            v.co.x*=1.22;v.co.z*=1.27;v.co.y*=.80
    return api.OBJECTS[start:]


def chest_creatures(api):
    """Compact quadrupedal lions beneath broad, overlapping feathered wings."""
    start=len(api.OBJECTS)
    for side in (-1,1):
        name='chest_winged_lion_'+str(side);part='chestOrnament';region='chest';direction=-side
        def p(x,y,z):
            wx=side*.118+direction*x
            return(wx,-.190+max(0,abs(wx)-.08)*.30+y,1.479+z*1.10)
        def dome(label,pos,r,**kw):return _dome(api,name+'_'+label,p(*pos),r,part,region,**kw)
        def limb(label,pts,w,d,**kw):return _limb(api,name+'_'+label,[p(*v) for v in pts],w,d,part,region,**kw)
        def patch(label,outline,center,depth):return _patch(api,name+'_'+label,[p(*v) for v in outline],p(*center),depth,part,region,rows=28,segments=80)
        def leaf(label,pts,w,d,feather=False):return _chased_leaf(api,name+'_'+label,[p(*v) for v in pts],w,d,part,region,feather)
        limb('tail',[(-.038,.002,-.013),(-.068,.002,-.032),(-.082,.002,-.004),(-.075,.002,.020),(-.064,.002,.012)],
             [.0033,.0027,.0022,.0018,.0006],[.0016]*5,segments=38,cross=10)
        limb('far_hindleg',[(-.026,.001,-.009),(-.019,-.003,-.031),(-.037,-.002,-.050),(-.022,-.004,-.052)],
             [.009,.008,.003,.003],[.003]*4,segments=24)
        limb('far_foreleg',[(.015,.001,-.008),(.028,-.003,-.030),(.036,-.003,-.049),(.046,-.004,-.051)],
             [.007,.005,.0025,.003],[.0025]*4,segments=24)
        anatomy=len(api.OBJECTS)
        # Lean ribcage, abdominal tuck, haunch and rising pectoral surface in one cage.
        outline=[(-.042,0,-.005),(-.030,0,.013),(-.001,0,.014),(.013,0,.032),(.021,0,.046),(.035,0,.039),(.036,0,.019),(.025,0,-.011),(.004,0,-.025),(-.013,0,-.022),(-.038,0,-.035),(-.048,0,-.026)]
        patch('body_planes',outline,(-.005,-.003,-.004),.009)
        limb('near_hindleg',[(-.033,-.005,-.011),(-.020,-.009,-.028),(-.029,-.005,-.047),(-.015,-.007,-.054)],
             [.011,.007,.0028,.0045],[.004,.004,.002,.0025],segments=30,cross=16)
        limb('near_foreleg',[(.022,-.005,.003),(.038,-.010,-.015),(.032,-.006,-.038),(.048,-.008,-.048)],
             [.0075,.006,.003,.0045],[.004,.0035,.002,.0025],segments=30,cross=16)
        _fuse(api,api.OBJECTS[anatomy:],name+'_continuous_anatomy',part,region,.00040)
        for label,x,y,z in [('front',.048,-.008,-.048),('rear',-.015,-.007,-.054)]:
            for i in range(4):
                limb(label+'_toe_'+str(i),[(x+(i-1.5)*.0024,y,z),(x+(i-1.5)*.0024+.002,y-.002,z-.004)],
                     [.0018,.0011],[.0013,.0008],segments=8,cross=8)
        # Head silhouette includes forehead stop, separate nose bridge and open jaw.
        outline=[(.012,-.008,.062),(.025,-.008,.066),(.034,-.008,.058),(.032,-.008,.050),(.043,-.010,.044),(.040,-.010,.038),(.026,-.010,.037),(.013,-.007,.045)]
        patch('face_planes',outline,(.023,-.009,.051),.007)
        patch('muzzle',[(.030,-.014,.049),(.044,-.015,.046),(.046,-.014,.040),(.035,-.015,.037),(.028,-.013,.042)],(.037,-.014,.042),.003)
        dome('nostril',(.043,-.014,.045),(.0018,.0013,.0011),slot='armor',rows=8,segments=20)
        dome('eye',(.028,-.018,.055),(.0021,.0019,.0015),rows=10,segments=24)
        limb('brow',[(.021,-.020,.059),(.027,-.023,.060),(.032,-.020,.056)],[.001,.0015,.0006],[.001]*3,segments=14,cross=10)
        limb('jaw',[(.017,-.007,.044),(.023,-.013,.031),(.035,-.014,.029),(.041,-.014,.033)],
             [.0038,.003,.0035,.0014],[.003,.0025,.002,.001],segments=22,cross=12)
        for i in range(2):
            limb('canine_'+str(i),[(.036+i*.005,-.016,.039),(.035+i*.005,-.016,.034)],
                 [.001,.0002],[.0008,.00015],segments=8,cross=8)
        dome('ear',(.013,-.003,.061),(.0037,.0025,.005),rows=12,segments=28)
        for column in range(3):
            for i in range(10):
                t=i/9;x=.009+column*.007;z=.056-t*.055
                leaf('neck_mane_%s_%s'%(column,i),[(x,-.018,z),(x-.006,-.025,z-.007),(x-.002,-.024,z-.015),(x+.003,-.015,z-.021)],.0038,.0016)
        # The wing silhouette is long and broad with a high folded leading edge.
        # Broad overlapping vanes prevent the earlier comb-of-sticks appearance.
        patch('wing_web',[(-.003,-.005,.011),(-.019,-.005,.043),(-.049,-.004,.060),(-.098,-.001,.066),(-.084,-.003,.044),(-.066,-.004,.023),(-.026,-.005,.009)],(-.036,-.005,.031),.0037)
        limb('wing_leading_edge',[(-.001,-.009,.016),(-.020,-.010,.047),(-.053,-.007,.064),(-.099,-.002,.069)],
             [.004,.0048,.0035,.0005],[.0025,.0025,.002,.0003],segments=38,cross=12)
        for i in range(10):
            t=i/9
            leaf('primary_'+str(i),[(-.008,-.012,.016+t*.007),(-.034-t*.009,-.014,.014+t*.037),(-.080-t*.020,-.005,.010+t*.058)],
                 .0062,.0018,True)
        for i in range(8):
            t=i/7
            leaf('secondary_'+str(i),[(-.004,-.016,.017+t*.006),(-.023-t*.005,-.018,.016+t*.025),(-.047-t*.018,-.012,.016+t*.039)],
                 .0046,.0015,True)
        for i in range(7):
            t=i/6
            leaf('covert_'+str(i),[(.001,-.019,.015+t*.004),(-.012,-.021,.022+t*.014),(-.028-t*.010,-.016,.024+t*.023)],
                 .0036,.0014,True)
        limb('scapular_chase',[(.014,-.010,.017),(.009,-.014,.005),(.019,-.013,-.004)],[.0013,.0017,.0005],[.0007]*3,segments=18,cross=8)
    return api.OBJECTS[start:]


def _preview():
    """Isolated diagnostic render; authored source stays outside public/."""
    import bpy
    import sys
    import json
    from pathlib import Path
    sys.path.insert(0,str(Path(__file__).resolve().parent))
    import sculpt as api
    bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
    api.COLLECTION=bpy.data.collections.new('Relief authoring diagnostic r8')
    bpy.context.scene.collection.children.link(api.COLLECTION)
    api.OBJECTS=[]
    api.material('gold',(.33,.20,.070),.72,.46)
    api.material('armor',(.055,.042,.023),.65,.49)
    shield_lion(api)
    lion_mask(api,'belt_mask',(.26,0,.12),.064,'belt','belt')
    lion_mask(api,'knee_mask',(.26,0,-.07),.045,'legs','knees')
    _dome(api,'diagnostic_shield',(.005,.02,.01),(.184,.008,.327),'shield','shield',slot='armor',rows=32,segments=96)
    import bmesh
    for obj in api.OBJECTS:
        bm=bmesh.new();bm.from_mesh(obj.data);bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bm.to_mesh(obj.data);bm.free()
    data={'camera':{'position':(-.04,-1.7,.10),'target':(.105,0,.01),'lens':60.}}
    camera=api.setup_render(data,1100,False)
    camera.data.type='ORTHO';camera.data.ortho_scale=.73
    scene=bpy.context.scene
    scene.render.resolution_x=1250;scene.render.resolution_y=1250;scene.cycles.samples=48
    # Lighting aimed at the diagnostic relief, not the whole figure's chest.
    for ob in scene.objects:
        if ob.type=='LIGHT':
            ob.location.z-=1;api.point_at(ob,(0,0,.04))
    out=Path(__file__).resolve().parents[2]/'audit-artifacts/agamemnon-realism/source/relief/r8'
    out.mkdir(parents=True,exist_ok=True)
    scene.render.filepath=str(out/'relief-bronze.png')
    bpy.ops.wm.save_as_mainfile(filepath=str(out/'relief-diagnostic.blend'))
    bpy.ops.render.render(write_still=True)
    clay=api.material('clay-relief',(.45,.42,.36),0,.7)
    scene.view_layers[0].material_override=clay
    scene.render.filepath=str(out/'relief-clay.png');bpy.ops.render.render(write_still=True)
    for ob in api.OBJECTS:ob.hide_render=True
    chest_creatures(api)
    camera.location=(0,-1.9,1.49);api.point_at(camera,(0,-.20,1.49));camera.data.ortho_scale=.47
    scene.render.resolution_x=1400;scene.render.resolution_y=750
    for ob in scene.objects:
        if ob.type=='LIGHT':
            ob.location.z+=1;api.point_at(ob,(0,-.2,1.49))
    scene.view_layers[0].material_override=None
    scene.render.filepath=str(out/'chest-bronze.png');bpy.ops.render.render(write_still=True)
    scene.view_layers[0].material_override=clay
    scene.render.filepath=str(out/'chest-clay.png');bpy.ops.render.render(write_still=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(out/'relief-with-chest.blend'))
    report={'objects':len(api.OBJECTS),'vertices':sum(len(o.data.vertices) for o in api.OBJECTS),
            'status':'r8 authoring diagnostic; independent fidelity gate not asserted','uvLayers':sorted(set(l.name for o in api.OBJECTS for l in o.data.uv_layers))}
    (out/'relief-report.json').write_text(json.dumps(report,indent=2))


if __name__=='__main__':
    _preview()
