"""Editable Agamemnon reconstruction, authored against the canonical illustration.

Run with Blender: blender --background --python scripts/agamemnon/sculpt.py --
  --output audit-artifacts/agamemnon-realism/source/sculpt --render clay

Coordinates are metres: X shield side, front -Y, Z up. Geometry is constructed
as explicitly contoured quad meshes with editable subdivision/thickness stacks.
The back, shield reverse and feet are authored continuations, not image recovery.
No delivered GLB or image projection is produced here. The export owner consumes
build_sculpt() and evaluates the subdivision cages for baking and retopology.
"""
import argparse
import json
import math
import os
import random
import sys
from pathlib import Path
from types import SimpleNamespace

import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import sculpt_relief
import sculpt_hands

PI = math.pi
TAU = 2 * PI
OUT = Path(__file__).resolve().parents[2] / "audit-artifacts/agamemnon-realism/source/sculpt"
MATERIALS = {}
OBJECTS = []
COLLECTION = None
DETAIL = "master"
LANDMARKS = {}


def clamp(x, lo=0., hi=1.):
    return max(lo, min(hi, x))


def gauss(x, mu, width):
    return math.exp(-((x - mu) / width) ** 2)


def mix(a, b, t):
    return a * (1 - t) + b * t


def catmull(points, t):
    """Clamped Catmull-Rom interpolation; keeps anatomy profiles continuous."""
    v = clamp(t) * (len(points) - 1)
    i = min(int(v), len(points) - 2)
    f = v - i
    a, b, c, d = [Vector(points[max(0, min(len(points)-1, j))]) for j in (i-1, i, i+1, i+2)]
    return .5 * ((2*b) + (-a+c)*f + (2*a-5*b+4*c-d)*f*f + (-a+3*b-3*c+d)*f*f*f)


def material(name, color, metallic, roughness):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.diffuse_color = (*color, 1.)
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if name in ("skin", "cloth", "lining", "crest"):
        bsdf.inputs["Specular IOR Level"].default_value = .28
    MATERIALS[name] = m
    return m


def mesh(name, verts, faces, slot, part, region="", inferred=False, role="base", uv=None, subdiv=0, thickness=0., bevel=0.):
    data = bpy.data.meshes.new(name + "_cage")
    data.from_pydata(verts, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    COLLECTION.objects.link(obj)
    obj.data.materials.append(MATERIALS[slot])
    obj["semantic_part"] = part
    obj["inspection_region"] = region
    obj["inferred"] = inferred
    obj["source_role"] = role
    obj["patch_group"] = name
    obj["authoring_method"] = "contoured editable mesh"
    layer = data.uv_layers.new(name="UVMap")
    for poly in data.polygons:
        poly.use_smooth = True
        for loop_index in poly.loop_indices:
            vi = data.loops[loop_index].vertex_index
            p = verts[vi]
            layer.data[loop_index].uv = uv[vi] if uv else (p[0] * .5 + .5, p[2] * .4)
    if subdiv:
        mod = obj.modifiers.new("Editable surface refinement", "SUBSURF")
        mod.subdivision_type = "CATMULL_CLARK"
        mod.levels = 1 if DETAIL == "low" else subdiv
        mod.render_levels = mod.levels
    if thickness:
        mod = obj.modifiers.new("Physical material thickness", "SOLIDIFY")
        mod.thickness = thickness
        mod.offset = -1.
        mod.use_even_offset = False
    if bevel:
        mod = obj.modifiers.new("Manufactured edge rounding", "BEVEL")
        mod.width = bevel
        mod.segments = 2
    OBJECTS.append(obj)
    return obj


def surface(name, sample, nu, nv, slot, part, region="", closed_u=False, **kw):
    verts, uvs, faces = [], [], []
    for j in range(nv + 1):
        for i in range(nu + 1):
            u, v = i / nu, j / nv
            verts.append(tuple(sample(u, v)))
            uvs.append((u, v))
    for j in range(nv):
        for i in range(nu):
            a = j * (nu + 1) + i
            faces.append((a, a + 1, a + nu + 2, a + nu + 1))
    obj = mesh(name, verts, faces, slot, part, region, uv=uvs, **kw)
    if closed_u:
        # Weld only the cylindrical seam; UV coordinates remain separate per loop.
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0000005)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(obj.data)
        bm.free()
    return obj


def solid_contour(name, rings, slot, part, region="", segments=32, rows=24, sculpt=None, follow_axis=False, cap=True, **kw):
    """Anatomical cage with a 3D curved axis and asymmetric radial sculpt fields.

    Ring tuple: centre x/y/z, local horizontal radius, front/back radius.
    Angle 0 is anterior; custom sculpt displaces real geometry at muscle landmarks.
    """
    def sample(u, v):
        r = catmull(rings, v)
        angle = u * TAU
        ca, sa = math.cos(angle), math.sin(angle)
        delta = sculpt(angle, v) if sculpt else (0., 0., 0.)
        if follow_axis:
            tangent=(catmull(rings,min(1.,v+.002))-catmull(rings,max(0.,v-.002)))
            tangent=Vector(tangent[:3]).normalized()
            anterior=Vector((0,-1,0));anterior=(anterior-tangent*anterior.dot(tangent)).normalized()
            lateral=tangent.cross(anterior).normalized()
            if lateral.x<0:lateral=-lateral
            return Vector(r[:3])+lateral*(sa*r[3])+anterior*(ca*r[4])+Vector(delta)
        return (r[0] + sa * r[3] + delta[0], r[1] - ca * r[4] + delta[1], r[2] + delta[2])
    obj = surface(name, sample, segments, rows, slot, part, region, closed_u=True, **kw)
    # Cap rings with ngon; polygon normals are recalculated later.
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    edges = [e for e in bm.edges if e.is_boundary]
    if edges and cap:
        bmesh.ops.holes_fill(bm, edges=edges, sides=0)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    return obj


def ribbon(name, points, widths, slot, part, region="", depth=.003, normal=(0,-1,0), segments=28, cross=4, **kw):
    """A beveled sculpted ribbon following a curve, not a spherical tube."""
    normal = Vector(normal).normalized()
    def sample(u, v):
        p = catmull(points, v)
        tangent = catmull(points, min(1., v+.005)) - catmull(points, max(0., v-.005))
        tangent.normalize()
        side = tangent.cross(normal).normalized()
        w = catmull([(x,0,0) for x in widths], v)[0]
        return p + side * ((u-.5)*2*w) + normal*(depth*math.sin(PI*u))
    return surface(name, sample, cross, segments, slot, part, region, thickness=depth*.4, **kw)


def outline_plate(name, outline, origin, scale, slot, part, region="", depth=.006, bulge=.004, **kw):
    """Closed contour with concentric quad rings and a domed engraved centre."""
    pts = [Vector((p[0]*scale[0]+origin[0], origin[1], p[1]*scale[1]+origin[2])) for p in outline]
    center = sum(pts, Vector()) / len(pts)
    verts, faces, uv = [], [], []
    for k, shrink in enumerate((1., .94, .65, .28)):
        for i,p in enumerate(pts):
            q = center + (p-center)*shrink
            q.y -= bulge*(1-shrink*shrink)
            verts.append(tuple(q)); uv.append((p.x*.5+.5,p.z*.4))
            if k:
                a=(k-1)*len(pts)+i; b=(k-1)*len(pts)+(i+1)%len(pts)
                faces.append((a,b,b+len(pts),a+len(pts)))
    faces.append(tuple(range(3*len(pts),4*len(pts))))
    return mesh(name, verts, faces, slot, part, region, uv=uv, subdiv=1, thickness=depth, **kw)


def disk(name, center, radius, slot, part, region="", depth=.01, normal=(0,-1,0), **kw):
    n = Vector(normal).normalized()
    right = Vector((1,0,0))
    if abs(right.dot(n)) > .9: right = Vector((0,1,0))
    right = (right-n*right.dot(n)).normalized()
    up = n.cross(right).normalized()
    def sample(u,v):
        a=u*TAU; r=radius*v
        return Vector(center)+right*(math.cos(a)*r)+up*(math.sin(a)*r)+n*(depth*(1-v*v))
    return surface(name,sample,32,5,slot,part,region,closed_u=True,thickness=depth*.4,**kw)


def torus_path(name, center, radii, slot, part, region="", tube=.003, normal=(0,-1,0), **kw):
    n=Vector(normal).normalized(); right=Vector((1,0,0))
    right=(right-n*right.dot(n)).normalized(); up=n.cross(right).normalized()
    def sample(u,v):
        a=u*TAU; b=v*TAU
        d=right*math.cos(a)+up*math.sin(a)
        return Vector(center)+right*(radii[0]*math.cos(a))+up*(radii[1]*math.sin(a))+d*(tube*math.cos(b))+n*(tube*math.sin(b))
    return surface(name,sample,48,8,slot,part,region,closed_u=True,**kw)


def torso():
    # Low-frequency anatomy is in the continuous cage, not attached chest spheres.
    rings=[(0,.025,1.03,.220,.130),(0,.020,1.10,.252,.149),
           (0,.018,1.19,.238,.159),(.008,.024,1.31,.277,.183),
           (.010,.035,1.43,.324,.191),(.013,.045,1.54,.348,.173),
           (.014,.050,1.59,.291,.147),(.015,.048,1.63,.196,.108)]
    def sculpt(a,v):
        front=max(0.,math.cos(a))**3; x=math.sin(a)
        pectoral=.042*gauss(abs(x),.42,.32)*gauss(v,.76,.18)
        abdomen=sum(.023*gauss(v,h,.067) for h in (.22,.35,.48))*(1-gauss(x,0,.12))
        abdomen-=sum(.004*gauss(v,h,.019) for h in (.285,.415))
        sternum=-.016*gauss(x,0,.065)*gauss(v,.73,.24)
        return (0,-front*(pectoral+abdomen+sternum),0)
    solid_contour("cuirass_contoured_muscle_shell",rings,"armor","torso",segments=48,rows=36,sculpt=sculpt,subdiv=1)
    # Top neckline and lower girdle follow the breastplate rather than floating.
    for side in (-1,1):
        ribbon("cuirass_upper_border_%s"%side,[(0,-.105,1.625),(side*.11,-.128,1.595),(side*.22,-.115,1.62),(side*.293,-.074,1.591)], [.007,.009,.008,.005],"gold","torso",depth=.003)
        ribbon("cuirass_lower_chest_border_%s"%side,[(0,-.198,1.385),(side*.11,-.204,1.365),(side*.232,-.162,1.350),(side*.29,-.095,1.31)], [.005,.006,.005,.003],"gold","torso",depth=.002)
        ribbon("cuirass_hip_border_%s"%side,[(0,-.161,1.112),(side*.115,-.16,1.10),(side*.22,-.093,1.087)], [.006,.007,.005],"gold","torso",depth=.003)
        # The illustration models the abdomen within the forged cuirass. Do not
        # attach horizontal rib-like appliques: its subtle volume is in sculpt().
    disk("sternum_roundel",(0,-.205,1.392),.029,"gold","torso",depth=.006,role="relief")
    torus_path("sternum_roundel_ring",(0,-.211,1.392),(.032,.032),"gold","torso",tube=.003,role="relief")
    solid_contour("neck_anatomy",[(.011,.043,1.58,.085,.075),(.013,.046,1.655,.090,.081),(.024,.042,1.76,.089,.080)],"skin","neck",segments=24,rows=12,subdiv=1)
    # Exposed flank and rear undergarment complete the hidden torso volume.
    solid_contour("underarm_leather_gambeson",[(0,.052,1.01,.224,.136),(0,.052,1.25,.245,.158),(0,.052,1.50,.308,.147)],"leather","torso",segments=32,rows=12,inferred=True)
    LANDMARKS["chest-ornament"]=(0,-.21,1.47)
    LANDMARKS["breast-medallion"]=(0,-.212,1.392)


def helmet():
    cx,cy,cz=.021,.035,1.865
    # Crown shell includes brow and nape; open front continues into actual cheek plates.
    def crown(u,v):
        a=(u-.5)*TAU
        front=max(0,math.cos(a))
        end=1.10+1.09*clamp((abs(a)-1.08)/1.25)
        theta=.012+v*(end-.012)
        x=cx+math.sin(a)*math.sin(theta)*.143
        y=cy-math.cos(a)*math.sin(theta)*(.133+.013*front)
        z=cz+math.cos(theta)*.166
        return (x,y,z)
    surface("helmet_forged_crown",crown,48,22,"armor","helmet","helmet",closed_u=True,subdiv=1,thickness=.004)
    # Human head interior makes the eye aperture a recess, not a painted black stripe.
    head_rings=[(cx,cy,1.68,.061,.064),(cx,cy,1.76,.089,.088),(cx,cy,1.90,.113,.103),(cx,cy,1.985,.080,.080),(cx,cy,2.015,.012,.018)]
    def recessed_sockets(a,v):
        row=catmull(head_rings,v)
        x=math.sin(a)*row[3]
        return(0,.066*gauss(abs(x),.060,.035)*gauss(row[2],1.912,.035)*max(0,math.cos(a))**5,0)
    solid_contour("helmet_shadowed_head",head_rings,"skin","helmet","helmet",segments=40,rows=28,sculpt=recessed_sockets,subdiv=1)
    # The eye opening rises strongly toward the temple. Its inner corner turns
    # down into a short nasal bridge; cheek and brow share this explicit contour.
    def eye_edge(t):
        return 1.908 + .024*math.sin(t*PI*.85) + .006*t
    for side in (-1,1):
        def cheek_sample(u,v):
            # Angular cheek corner and sloping lower jaw preserve the severe
            # Corinthian face, with a narrow inward opening beside the nasal.
            x=.030+u*.120
            upper=eye_edge(u)-(.012+.005*math.sin(u*PI))
            lower=1.710+.088*u+.010*math.sin(u*PI)
            y=cy-.153+.073*u*u-.007*math.sin(v*PI)
            return(cx+side*x,y,mix(upper,lower,v))
        surface("helmet_cheek_%s"%side,cheek_sample,20,24,"armor","helmet","helmet",subdiv=1,thickness=.004)
        for edge_name,points in (
            ("inner",[cheek_sample(0,t) for t in (0,.25,.65,1)]),
            ("jaw",[cheek_sample(t,1) for t in (0,.25,.6,1)]),
            ("eye",[cheek_sample(t,0) for t in (0,.2,.45,.7,1)])):
            ribbon("helmet_cheek_%s_edge_%s"%(edge_name,side),points,[.0024]*len(points),"gold","helmet","helmet",depth=.0014,segments=24)
        def visor(u,v):
            x=.015+u*.136
            lower=eye_edge(u)
            upper=lower+.021+.010*math.sin(u*PI)
            y=cy-.161+.077*u*u-.004*math.sin(v*PI)+.020*v
            return(cx+side*x,y,mix(lower,upper,v))
        surface("helmet_angular_visor_%s"%side,visor,24,8,"armor","helmet","helmet",subdiv=1,thickness=.005)
        ribbon("helmet_visor_border_%s"%side,[visor(t,0) for t in (0,.15,.35,.55,.75,1)], [.0025]*6,"gold","helmet","helmet",depth=.0013,segments=28)
        # Temple reinforcement wraps toward the ear rather than ending as a bar.
        def temple(u,v):
            angle=1.05+u*.64
            return(cx+side*math.sin(angle)*(.145+.006*v),cy-math.cos(angle)*.139,
                   1.822+v*.120+.012*math.sin(u*PI))
        surface("helmet_temple_reinforcement_%s"%side,temple,12,12,"armor","helmet","helmet",subdiv=1,thickness=.004)
        disk("helmet_ear_pivot_%s"%side,(cx+side*.146,cy-.047,1.862),.021,"gold","helmet","helmet",normal=(side,-.1,0),depth=.005)
    outline_plate("helmet_nasal_guard",[(-.021,.082),(.021,.082),(.017,.037),(.012,-.012),(0,-.025),(-.012,-.012),(-.017,.037)],(cx,cy-.164,1.859),(1,1),"armor","helmet","helmet",depth=.005,bulge=.004)
    ribbon("helmet_nasal_gold",[(cx,cy-.172,1.949),(cx,cy-.174,1.899),(cx,cy-.170,1.838)],[.0025,.002,.0015],"gold","helmet","helmet",depth=.001)
    # Engraved front crown curves are geometry; the bake pipeline supplies fine linework.
    for k in range(3):
        polar=.73+k*.20
        pts=[]
        for i in range(13):
            a=-1.06+i/12*2.12
            pts.append((cx+math.sin(a)*math.sin(polar)*.145,
                        cy-math.cos(a)*math.sin(polar)*(.135+.013*max(0,math.cos(a))),
                        cz+math.cos(polar)*.168))
        ribbon("helmet_crown_arch_%02d"%k,pts,[.0022]*13,"gold","helmet","helmet",depth=.0012)
    # Crest housing follows the sagittal arc, finished on both sides.
    crest_path=[(cx,cy+.130,1.960),(cx,cy+.086,2.003),(cx,cy-.005,2.034),(cx,cy-.120,1.960)]
    ribbon("crest_bronze_socket",crest_path,[.019,.025,.028,.019],"gold","helmet","helmet",normal=(1,0,0),depth=.008,segments=32)
    def crest_housing(u,v):
        # Solid sagittal brass housing fills the support from the elliptical
        # helmet crown to the actual lower edge of the crest, along its arc.
        a=-1.18+u*2.38
        y=cy+math.sin(a)*.139
        crown_z=cz+math.cos(a)*.166
        z=crown_z-.009+v*.065
        return(cx+.021,y,z)
    surface("crest_continuous_brass_housing",crest_housing,36,6,"armor","helmet","helmet",thickness=.042)
    # Hundreds of separated round fibre bundles occupy a thick plume volume.
    # There is no underlying fin: each tuft has its own capped, tapering section.
    rng=random.Random(118)
    def plume_tip(t):
        tip=Vector((cx,mix(cy+.380,cy-.190,t),2.132+.095*math.sin(t*PI*.88)))
        if t<.24:tip.z-=.52*(1-t/.24)
        return tip
    for layer in range(7):
        across=(layer-3)/3
        for i in range(100):
            t=clamp((i+rng.uniform(-.28,.28))/99)
            root=catmull(crest_path,t)
            root.x+=across*(.009+.007*math.sin(t*PI))
            tip=plume_tip(t)
            tip.x+=across*(.025+.014*math.sin(t*PI))+rng.uniform(-.004,.004)
            tip.y+=rng.uniform(-.006,.006)
            tip.z+=rng.uniform(-.010,.010)
            middle=root.lerp(tip,.48)
            middle.x+=across*.008
            middle.y+=.018;middle.z+=.035
            points=[tuple(root),tuple(middle),tuple(tip)]
            radius=rng.uniform(.0017,.0028)
            def fibre(u,v,points=points,radius=radius):
                p=catmull(points,v)
                tangent=(catmull(points,min(1,v+.004))-catmull(points,max(0,v-.004))).normalized()
                lateral=Vector((1,0,0));lateral=(lateral-tangent*lateral.dot(tangent)).normalized()
                other=tangent.cross(lateral)
                r=radius*(.90+.30*math.sin(v*PI))*(1-.97*v**3)
                return p+lateral*(r*math.cos(u*TAU))+other*(r*math.sin(u*TAU))
            tuft=surface("crest_fibre_%02d_%03d"%(layer,i),fibre,6,12,"crest","helmet","helmet",closed_u=True)
            import bmesh
            bm=bmesh.new();bm.from_mesh(tuft.data)
            bmesh.ops.holes_fill(bm,edges=[e for e in bm.edges if e.is_boundary],sides=0)
            bm.to_mesh(tuft.data);bm.free()
    # A dark nape and curled side locks supply the substantial neck volume visible
    # beneath the helmet, without filling or painting over the eye apertures.
    solid_contour("padded_neck_guard",[(cx,cy+.016,1.608,.102,.078),(cx,cy+.022,1.669,.108,.084),(cx,cy+.035,1.742,.105,.081)],"leather","helmet","helmet",segments=32,rows=12,subdiv=1)
    for i in range(13):
        a=1.12+i/12*(TAU-2.24)
        r=.096
        points=[]
        for j in range(5):
            t=j/4
            rr=r+.012*math.sin(t*PI*1.5+i*.4)
            points.append((cx+math.sin(a)*rr,cy-math.cos(a)*rr+.012*t,1.796-.166*t))
        ribbon("nape_hair_lock_%02d"%i,points,[.001,.011,.010,.007,.001],"crest","helmet","helmet",normal=(math.sin(a),-math.cos(a),0),depth=.009,segments=18,cross=5)
    LANDMARKS["helmet-opening"]=(cx+.035,cy-.154,1.820)
    LANDMARKS["crest-tip"]=tuple(max((plume_tip(j/200) for j in range(201)),key=lambda p:p.z))
    LANDMARKS["crest-forward-tip"]=tuple(plume_tip(1))
    LANDMARKS["crest-trailing-tip"]=tuple(plume_tip(0))
    LANDMARKS["eye-slit-left"]=(cx-.084,cy-.125,1.918)
    LANDMARKS["eye-slit-right"]=(cx+.084,cy-.125,1.918)
    LANDMARKS["helmet-chin"]=(cx+.035,cy-.139,1.711)


def arm(side):
    if side<0:
        rings=[(-.322,.027,1.538,.093,.100),(-.357,.020,1.474,.104,.095),
               (-.389,-.012,1.375,.088,.089),(-.421,-.047,1.272,.061,.065),
               (-.443,-.110,1.209,.064,.065),(-.464,-.230,1.108,.057,.058),
               (-.483,-.300,1.025,.031,.030),(-.491,-.335,.993,.026,.019),
               (-.495,-.352,.963,.019,.015),(-.499,-.358,.951,.011,.010)]
    else:
        rings=[(.322,.025,1.542,.093,.101),(.370,.025,1.466,.105,.098),
               (.405,.017,1.367,.088,.090),(.430,-.004,1.277,.061,.064),
               (.460,-.037,1.226,.066,.063),(.492,-.092,1.164,.053,.054),
               (.515,-.148,1.108,.038,.042)]
    def muscle(a,v):
        # Biceps/triceps split, deltoid insertion, elbow epicondyle and forearm tendons.
        front=max(0,math.cos(a)); back=max(0,-math.cos(a))
        delta=.032*gauss(v,.25,.105)*front**4 + .024*gauss(v,.22,.13)*back**3
        delta-=.010*gauss(v,.34,.15)*gauss(abs(math.sin(a)),.73,.15)
        delta-=.009*gauss(v,.11,.024)*front**2
        delta+=.006*gauss(v,.32,.09)*gauss(math.sin(a)*side,.65,.18)
        delta+=.012*gauss(v,.075,.11)*max(0,math.sin(a)*side)**2
        delta+=.008*gauss(v,.39,.07)*abs(math.sin(a))**4
        delta+=.008*gauss(v,.63,.12)*max(0,math.sin(a)*side)
        delta-=.006*gauss(v,.49,.045)*front
        return (math.sin(a)*delta,-math.cos(a)*delta, .003*math.sin(2*a)*gauss(v,.42,.12))
    solid_contour("exposed_arm_%s"%side,rings,"skin","swordArm" if side<0 else "shieldArm",segments=48,rows=64,sculpt=muscle,follow_axis=True,subdiv=1)
    # Bracer shell follows the tapered forearm. Upper arm remains visibly bare.
    bracer_source=[rings[4],rings[5],(-.487,-.310,1.009,.032,.031)] if side<0 else rings[-4:-1]
    bracer_rings=[tuple(list(r[:3])+[r[3]+.005,r[4]+.006]) for r in bracer_source]
    solid_contour("engraved_bracer_%s"%side,bracer_rings,"armor","swordArm" if side<0 else "shieldArm",segments=32,rows=12,follow_axis=True,subdiv=1,cap=False,thickness=.004)
    for k,rr in enumerate((bracer_rings[0],bracer_rings[-1])):
        def band(u,v,r=rr):
            a=u*TAU
            tangent=(Vector(bracer_rings[-1][:3])-Vector(bracer_rings[0][:3])).normalized()
            anterior=Vector((0,-1,0));anterior=(anterior-tangent*anterior.dot(tangent)).normalized()
            lateral=tangent.cross(anterior).normalized()
            if lateral.x<0:lateral=-lateral
            return Vector(r[:3])+lateral*(math.sin(a)*(r[3]+.002))+anterior*(math.cos(a)*(r[4]+.002))+tangent*((v-.5)*.009)
        surface("bracer_border_%s_%s"%(side,k),band,32,2,"gold","swordArm" if side<0 else "shieldArm",closed_u=True,thickness=.002)
    # Layered strips originate on the shoulder rather than a spherical pauldron.
    for j in range(9):
        a=-.72+j*.35
        def shoulder(u,v,a=a):
            ang=a+(u-.5)*.39
            polar=.28+v*1.35
            x=side*(.322+math.sin(ang)*math.sin(polar)*.147)
            y=.024-math.cos(ang)*math.sin(polar)*.165
            z=1.493+math.cos(polar)*.172
            return (x,y,z)
        surface("shoulder_lame_%s_%02d"%(side,j),shoulder,6,12,"armor","shoulders",subdiv=1,thickness=.006)
        edgepoints=[shoulder(t,.985) for t in (0,.25,.5,.75,1)]
        ribbon("shoulder_lame_rim_%s_%02d"%(side,j),edgepoints,[.0023]*5,"gold","shoulders",depth=.0014,segments=10)
    hand(side)


def hand(side):
    return sculpt_hands.build_hand(SimpleNamespace(mesh=mesh,OBJECTS=OBJECTS,LANDMARKS=LANDMARKS),side)


def legs():
    for side in (-1,1):
        x=-.162 if side<0 else .185
        dy=.045 if side<0 else -.079
        rings=[(x,dy,.083,.060,.070),(x,dy,.18,.056,.065),(x+side*.007,dy,.29,.069,.074),
               (x+side*.01,dy+.009,.43,.083,.082),(x+side*.009,dy,.54,.073,.078),
               (x+side*.006,dy-.008,.61,.081,.085),(x*.93,dy,.76,.102,.100),
               (x*.75,dy+.028,.93,.108,.101),(x*.55,dy+.060,1.07,.082,.079)]
        def sculpt(a,v):
            front=max(0,math.cos(a))**4
            calf=.008*gauss(v,.27,.15)
            return (math.sin(a)*calf,-front*.012*gauss(v,.67,.16)+max(0,-math.cos(a))*.012*gauss(v,.28,.15),0)
        solid_contour("leg_anatomy_%s"%side,rings,"skin","legs",segments=28,rows=28,sculpt=sculpt,subdiv=1,inferred=True)
        # Shaped bronze greave: frontal ridge with flared upper lip and ankle notch.
        def greave(u,v):
            a=(u-.5)*PI*1.37
            z=.14+v*.405
            radius=.060+.022*math.sin(v*PI*.8)
            ridge=.010*max(0,math.cos(a))**8
            return (x+math.sin(a)*radius,dy-math.cos(a)*(radius+ridge)-.008,z+.013*math.cos(a)*v)
        surface("bronze_greave_%s"%side,greave,24,18,"armor","legs",subdiv=1,thickness=.004)
        ribbon("greave_spine_%s"%side,[(x,dy-.076,.15),(x,dy-.098,.36),(x,dy-.091,.55)],[.003,.004,.003],"gold","legs",depth=.002)
        torus_path("knee_border_%s"%side,(x,dy-.080,.574),(.072,.058),"gold","legs",tube=.004)
        lion_head("knee_lion_%s"%side,(x,dy-.086,.572),.045,"legs")
        # Inferred fitted leather shoes: transverse sections follow heel, arch,
        # metatarsals and the asymmetrical toe box instead of stacked ankle rings.
        foot_sections=[(.080,.035,.035,.022),(.047,.053,.046,.041),
                       (.008,.059,.058,.050),(-.037,.063,.055,.043),
                       (-.087,.070,.040,.028),(-.140,.068,.033,.021),
                       (-.181,.049,.031,.018),(-.193,.025,.031,.015)]
        def foot_surface(u,v):
            cy,rx,cz,rz=catmull(foot_sections,v)
            a=u*TAU
            # A broad plantar plane and a higher medial instep establish weight.
            zz=cz+math.cos(a)*rz
            zz=max(.012,zz)
            medial=-side*.006*math.sin(v*PI)
            return(x+medial+math.sin(a)*rx,dy+cy,zz)
        shoe=surface("fitted_leather_shoe_%s"%side,foot_surface,32,24,"leather","feet",closed_u=True,subdiv=1,inferred=True)
        import bmesh
        bm=bmesh.new();bm.from_mesh(shoe.data)
        bmesh.ops.holes_fill(bm,edges=[e for e in bm.edges if e.is_boundary],sides=0)
        bm.to_mesh(shoe.data);bm.free()
        sole_outline=[(-.038,.083),(-.054,.054),(-.061,-.017),(-.074,-.092),(-.063,-.160),(-.034,-.194),(.026,-.194),(.061,-.162),(.072,-.091),(.060,-.005),(.050,.062),(-.038,.083)]
        # A real solid sole supports the entire shoe; outline piping alone
        # left a dark hollow gap under the upper in earlier diagnostics.
        outline=[tuple(catmull(sole_outline,t/64)) for t in range(64)]
        verts=[(x+xx,dy+yy,z) for z in (.003,.020) for xx,yy in outline]
        n=len(outline)
        faces=[tuple(reversed(range(n))),tuple(range(n,2*n))]
        faces.extend((i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n))
        mesh("solid_stitched_sole_%s"%side,verts,faces,"leather","feet",inferred=True,bevel=.003)
        # A sewn toe cap and compressed leather vamp folds make these closed
        # shoes unambiguous. The hidden toes are not represented by round blobs.
        toe_seam=[foot_surface(t,.65) for t in (.02,.08,.17,.25,.33,.42,.48)]
        ribbon("shoe_sewn_toe_cap_%s"%side,toe_seam,[.0013]*7,"lining","feet",normal=(0,0,1),depth=.0008,segments=30,inferred=True)
        for fold in range(3):
            pts=[]
            for j in range(9):
                t=j/8
                xx=x+(t-.5)*.103
                yy=dy-.067-fold*.013+.005*math.sin(t*PI)
                zz=.074-fold*.006-.022*abs(t-.5)*2
                pts.append((xx,yy,zz))
            ribbon("shoe_vamp_compression_%s_%s"%(side,fold),pts,[.001,.002,.002,.002,.002,.002,.002,.002,.001],"leather","feet",normal=(0,0,1),depth=.0016,segments=24,inferred=True)
        # Heel counter, ankle closure and broad instep straps follow shoe contours.
        def heel_counter(u,v):
            a=(u-.5)*PI
            return(x+math.sin(a)*.055,dy+.018+math.cos(a)*.057,.024+v*.071)
        surface("shoe_heel_counter_%s"%side,heel_counter,20,6,"leather","feet",thickness=.003,inferred=True)
        for j,ypos in enumerate((-.042,-.091,-.139)):
            height=(.099,.070,.056)[j]
            pts=[(x-.060,dy+ypos,.035),(x-.036,dy+ypos,height-.007),(x,dy+ypos,height),(x+.036,dy+ypos,height-.007),(x+.060,dy+ypos,.035)]
            ribbon("shoe_instep_band_%s_%s"%(side,j),pts,[.010]*5,"armor" if j==0 else "leather","feet",depth=.003,segments=20,inferred=True)



def skirt():
    # A continuous pleated linen bell remains visible through the leather gaps
    # and extends below their ends. The folds branch and settle asymmetrically.
    def linen(u,v):
        a=u*TAU
        phase=a*19+.34*math.sin(a*5)+.45*math.sin(v*PI)*math.sin(a*3)
        fold=(.008+.012*v)*math.cos(phase)+.005*v*math.cos(phase*2+.7)
        rx=.236+.119*v+fold
        ry=.194+.132*math.sin(v*PI*.5)**.7+fold
        hem=.017*math.sin(a*3+.4)+.011*math.cos(phase)
        return(math.sin(a)*rx,.029-math.cos(a)*ry,1.079-v*.493+hem*v**4)
    surface("linen_kilt_continuous_pleats",linen,220,38,"cloth","skirt",closed_u=True,subdiv=1,thickness=.0025)
    for row in (.90,.935):
        def hem_band(u,v,row=row):
            p=Vector(linen(u,row+(v-.5)*.018))
            normal=Vector((math.sin(u*TAU),-math.cos(u*TAU),0))
            return p+normal*.0028
        surface("linen_woven_hem_%s"%row,hem_band,220,3,"lining","skirt",closed_u=True,thickness=.001)
    # Narrow long pteruges sit over the linen. Their curved, pointed tips have
    # varied hanging lengths, and each settles independently against the cloth.
    for i in range(11):
        a=-1.50+i*.30
        width=.063 if abs(a)<1.02 else .057
        length=.270+.105*(1-abs(a)/1.7)+.019*math.cos(i*2.1)
        def strap(u,v,a=a,width=width,length=length,i=i):
            taper=1-.32*max(0,(v-.88)/.12)
            ang=a+(u-.5)*width/.258*taper+.013*math.sin(v*PI)*math.sin(i*1.7)
            rx=.264+.113*v
            ry=.223+.137*math.sin(v*PI*.5)**.7
            sag=.006*math.sin(u*PI)*math.sin(v*PI)+.005*math.sin(v*PI*2+i)
            sag+=.005*math.sin(v*PI*1.4+i*.7)*(u-.5)
            z=1.063-v*length-.012*(1-abs(2*u-1))*v**10
            return(math.sin(ang)*(rx+sag),.027-math.cos(ang)*(ry+sag),z)
        surface("decorated_pteryx_%02d"%i,strap,10,24,"leather","skirt",subdiv=1,thickness=.003)
        for edge in (.045,.955):
            pts=[Vector(strap(edge,t))+Vector((math.sin(a),-math.cos(a),0))*.0015 for t in (0,.2,.45,.7,.9,1)]
            ribbon("pteryx_border_%02d_%s"%(i,edge),pts,[.0016]*6,"gold","skirt",normal=(math.sin(a),-math.cos(a),0),depth=.001,segments=24)
        rosette=Vector(strap(.5,.85))+Vector((math.sin(a),-math.cos(a),0))*.003
        disk("pteryx_roundel_%02d"%i,rosette,.014,"gold","skirt",normal=(math.sin(a),-math.cos(a),0),depth=.002,role="relief")
        torus_path("pteryx_roundel_rim_%02d"%i,rosette+Vector((math.sin(a),-math.cos(a),0))*.002,(.0155,.0155),"gold","skirt",normal=(math.sin(a),-math.cos(a),0),tube=.0011,role="relief")
    def central_apron(u,v):
        x=(u-.5)*.105*(1+.06*v)
        y=-.229-.127*math.sin(v*PI*.5)**.7-.004*math.sin(u*PI)+.006*math.sin(v*PI*2)
        return(x,y,1.068-v*.50+.007*math.cos(u*PI*2)*v)
    surface("central_overlapping_apron",central_apron,14,32,"leather","skirt",subdiv=1,thickness=.003)
    for edge in (.04,.96):
        pts=[central_apron(edge,t) for t in (0,.3,.7,1)]
        ribbon("central_apron_edge_%s"%edge,pts,[.002]*4,"gold","skirt",depth=.0015,segments=20)
    # Two staggered rows of short overlapping belt tabs articulate the transition
    # into the longer skirt, instead of exposing a single sharp attachment line.
    for row,count in ((0,17),(1,19)):
        for i in range(count):
            a=-1.63+(i+.5*row)*(3.26/(count-1))
            length=.091+.011*math.cos(i*1.8+row)
            def tab(u,v,a=a,length=length,row=row):
                width=.055 if row else .063
                ang=a+(u-.5)*width/.252
                radius_x=.268+.046*v+row*.008
                radius_y=.248+.062*v+row*.010
                point=.008*(1-abs(2*u-1))*v**8
                return(math.sin(ang)*radius_x,.022-math.cos(ang)*radius_y,
                       1.097-row*.034-length*v-point)
            surface("overlapping_belt_tab_%s_%02d"%(row,i),tab,8,12,"armor","skirt",subdiv=1,thickness=.0025)
            pts=[tab(t,1) for t in (0,.25,.5,.75,1)]
            ribbon("belt_tab_tip_rim_%s_%02d"%(row,i),pts,[.0016]*5,"gold","skirt",normal=(math.sin(a),-math.cos(a),0),depth=.001,segments=12)
            point=Vector(tab(.5,.75))+Vector((math.sin(a),-math.cos(a),0))*.003
            disk("belt_tab_rivet_%s_%02d"%(row,i),point,.005,"gold","skirt",normal=(math.sin(a),-math.cos(a),0),depth=.002)
    def girdle(u,v):
        a=u*TAU
        return(math.sin(a)*(.252+.003*math.sin(v*PI)),.021-math.cos(a)*(.240+.004*math.sin(v*PI)),1.064+v*.082)
    surface("girdle_continuous",girdle,72,12,"armor","belt",closed_u=True,thickness=.004)
    for row in (.045,.955):
        pts=[Vector(girdle(j/96,row))+Vector((math.sin(j/96*TAU),-math.cos(j/96*TAU),0))*.002 for j in range(97)]
        ribbon("girdle_bound_edge_%s"%row,pts,[.0025]*97,"gold","belt",normal=(0,0,1),depth=.0015,segments=96)
    lion_head("belt_lion",(0,-.231,1.106),.068,"belt")
    LANDMARKS["lion-belt"]=(0,-.231-.52*.068,1.106-.135*.068)


def cloak():
    # Main cloak is a thick sewn horseshoe with variable fold origin and tension.
    # Both its rear and lining exist as geometry; front openings remain open.
    def drape(u,v):
        a=.69+u*(TAU-1.38)+.047*math.sin(v*PI)*math.sin(u*TAU*1.3)
        depth=.220+.045*v
        width=.283+.370*(v**1.35)-.035*v**4
        fold_phase=u*TAU*5.3+1.3*math.sin(u*PI*3)*(1-v)+.9*v*v+1.2*math.sin(u*PI*5)*math.sin(v*PI*.7)
        folds=(.014+.033*v)*math.sin(fold_phase)+.011*v*math.sin(u*TAU*10.7+.4)
        folds+=.010*math.sin(u*TAU*22+v*14)*math.sin(v*PI)**2
        # Diagonal tension breaks the organ-pipe regularity of long vertical folds.
        folds+=.017*math.sin(u*TAU*8.1-v*5.5)*math.sin(v*PI)**2
        folds+=.009*math.sin(u*TAU*16+v*8)*gauss(v,.27,.20)
        broad=.039*math.sin(u*TAU*2.3+1)*math.sin(v*PI)
        x=math.sin(a)*(width+folds+broad)
        y=.062-math.cos(a)*(depth+folds*.70)+.075*math.sin(v*PI)
        z=1.682-v*(1.672+.058*math.sin(u*PI*1.4))+.024*math.sin(u*TAU*2)*math.sin(v*PI)
        z+=v**5*(.095*abs(math.sin(a))**3+.025*math.sin(u*TAU*7.2)+.008*math.sin(u*TAU*21))
        z+=.012*math.sin(u*TAU*13+v*8)*math.sin(v*PI)**2
        return(x,y,z)
    cloth=surface("cloak_weighted_outer",drape,160,70,"cloth","cloak","cloak",subdiv=1,thickness=.006,inferred=True)
    cloth.data.materials.append(MATERIALS["lining"])
    solid=next(m for m in cloth.modifiers if m.type=="SOLIDIFY")
    solid.material_offset=1
    solid.material_offset_rim=1
    for side in (-1,1):
        def shoulder_gather(u,v,side=side):
            x=side*mix(.164,.445,v)
            y=mix(-.133+u*.055,.015+u*.153,v)
            tension=math.sin(u*PI*5.2+.75*v)
            z=1.657-.150*v*v+.044*math.sin(v*PI)+.016*tension*math.sin(v*PI*.88)
            z+=.014*math.sin(u*PI*2.3+.5)*(1-v)
            return(x,y,z)
        surface("cloak_attached_clasp_gather_%s"%side,shoulder_gather,34,32,"cloth","cloak","cloak",subdiv=1,thickness=.005)
        disk("shoulder_clasp_%s"%side,(side*.226,-.129,1.600),.045,"gold","clasps",depth=.009,role="relief")
        torus_path("shoulder_clasp_rim_%s"%side,(side*.226,-.141,1.600),(.046,.046),"gold","clasps",tube=.003,role="relief")
        for i in range(8):
            a=i*TAU/8
            ribbon("clasp_ray_%s_%s"%(side,i),[(side*.226+math.sin(a)*.014,-.141,1.600+math.cos(a)*.014),(side*.226+math.sin(a)*.033,-.139,1.600+math.cos(a)*.033)],[.0028,.0038],"armor","clasps",depth=.001,segments=4)
    for side in (-1,1):
        def front_fall(u,v,side=side):
            # Folded outer lapel connects the clasp gathering to the long cape.
            # Its opening recedes beside the exposed arm rather than a flat top edge.
            inner=.188+.17*math.sin(min(1,v*2.2)*PI*.5)
            outer=.455+.12*v+.045*math.sin(v*PI*.9)
            x=side*mix(inner,outer,u)
            y=-.160+.27*math.sin(min(1,v/.4)*PI*.5)+.03*v-.025*math.sin(u*PI)*math.sin(v*PI)
            y+=.019*math.sin(u*PI*5.4+v*2.8)*math.sin(v*PI*.8)
            z=1.666-v*1.46-.14*u*(1-v)+.070*math.sin(u*PI)*(1-v)**3+.024*math.sin(u*PI*3)*v
            return(x,y,z)
        surface("cloak_hanging_front_lapel_%s"%side,front_fall,30,40,"cloth","cloak","cloak",subdiv=1,thickness=.005)
    def mantle(u,v):
        # One annular, contoured cloth mantle covers neck-to-shoulder and back.
        # The outer edge penetrates the long cape, so no freestanding tabs remain.
        a=.73+u*(TAU-1.46)
        rx=.072+.309*v
        ry=.065+.180*v
        fold=.019*math.sin(u*TAU*5.3+v*.9)*math.sin(v*PI*.86)
        x=math.sin(a)*(rx+fold)
        y=.044-math.cos(a)*(ry+fold)
        z=1.704+.031*math.sin(v*PI)-.151*v*v+fold*.8
        return(x,y,z)
    surface("cloak_continuous_shoulder_mantle",mantle,84,22,"cloth","cloak","cloak",subdiv=1,thickness=.007,inferred=True)
    LANDMARKS["shoulder-clasp-left"]=(-.226,-.141,1.600)
    LANDMARKS["shoulder-clasp-right"]=(.226,-.141,1.600)
    def front_wrap(u,v):
        phase=v*PI*4+u*1.3
        return((u-.5)*.445,-.126-.044*math.sin(u*PI)-.025*math.sin(phase),
               1.705-.075*math.sin(u*PI)-.058*v+.017*math.sin(phase))
    surface("cloak_folded_front_neck_wrap",front_wrap,40,12,"cloth","cloak","cloak",subdiv=1,thickness=.004)


def relief_api():
    return SimpleNamespace(mesh=mesh,ribbon=ribbon,solid_contour=solid_contour,
                           surface=surface,OBJECTS=OBJECTS)


def lion_head(name, center, size, part, region=""):
    return sculpt_relief.lion_mask(relief_api(), name, center, size, part, region)


def chest_creatures():
    sculpt_relief.chest_creatures(relief_api())
    LANDMARKS['chest-creature-left']=(-.118,-.210,1.494)
    LANDMARKS['chest-creature-right']=(.118,-.210,1.494)
    return


def shield():
    # A circular convex shield rotated to the long oval in the reference image.
    center=Vector((.623,-.204,1.075))
    normal=Vector((.873,-.438,.22)).normalized()
    right=Vector((.448,.894,0)).normalized()
    up=normal.cross(right).normalized()
    if up.z<0: up=-up
    radius=.470
    def world(x,z,depth): return center+right*x+up*z+normal*depth
    def shell(u,v):
        a=u*TAU; r=v*radius
        depth=.034*(1-v*v)
        return world(math.cos(a)*r,math.sin(a)*r,depth)
    front=surface("shield_forged_dome",shell,72,24,"armor","shield","shield",closed_u=True,thickness=.013,subdiv=1)
    # Concentric physically raised rims and a genuine back bowl.
    for i,(r,w) in enumerate(((.467,.008),(.437,.004),(.400,.003))):
        pts=[tuple(world(math.cos(a)*r,math.sin(a)*r,.035*(1-(r/radius)**2)+.004)) for a in [j*TAU/96 for j in range(97)]]
        ribbon("shield_rim_%s"%i,pts,[w]*len(pts),"gold","shield","shield",normal=tuple(normal),depth=.004,segments=96,cross=4,role="relief")
    for i in range(36):
        a=i*TAU/36
        pts=[world(math.cos(a-.014)*.411,math.sin(a-.014)*.411,.020),world(math.cos(a)*.434,math.sin(a)*.434,.016),world(math.cos(a+.018)*.415,math.sin(a+.018)*.415,.020)]
        ribbon("shield_border_leaf_%02d"%i,[tuple(p) for p in pts],[.0015,.004,.0015],"gold","shield","shield",normal=tuple(normal),depth=.003,segments=8,cross=3,role="relief")
    # Raised rampant lion silhouette lies on the convex face. Build in local front
    # coordinates, then transform each new mesh into the shield frame.
    start=len(OBJECTS)
    sculpt_relief.shield_lion(relief_api(),name="shield_lion",part="shield",region="shield")
    for obj in OBJECTS[start:]:
        for vert in obj.data.vertices:
            x,y,z=vert.co
            z-=.063
            depth=.035*(1-(x*x+z*z)/(radius*radius)) - y + .005
            vert.co=world(x,z,depth)
    # Reverse straps conform to the concave bowl and are visible in orbit.
    for side in (-1,1):
        pts=[world(side*.125,-.17,-.018),world(side*.13,-.055,-.075),world(side*.13,.070,-.071),world(side*.125,.15,-.019)]
        ribbon("shield_reverse_strap_%s"%side,[tuple(p) for p in pts],[.024]*4,"leather","shield","shield",normal=tuple(-normal),depth=.005,segments=24,inferred=True)
    for side in (-1,1):
        for endpoint in (-.17,.15):
            anchor=world(side*.125,endpoint,-.014)
            disk("shield_strap_anchor_%s_%s"%(side,endpoint),anchor,.035,"armor","shield","shield",normal=tuple(-normal),depth=.004,inferred=True)
            for offset in (-.014,.014):
                disk("shield_strap_anchor_rivet_%s_%s_%s"%(side,endpoint,offset),anchor+up*offset-normal*.006,.0045,"gold","shield","shield",normal=tuple(-normal),depth=.003,inferred=True)
    grip=[world(-.085,.015,-.067),world(.045,.015,-.067)]
    def grip_surface(u,v):
        a=u*TAU
        return grip[0].lerp(grip[1],v)+up*(math.cos(a)*.014)+normal*(math.sin(a)*.018)
    grip_mesh=surface("shield_reverse_grip",grip_surface,24,10,"leather","shield","shield",closed_u=True,inferred=True)
    import bmesh
    bm=bmesh.new();bm.from_mesh(grip_mesh.data)
    bmesh.ops.holes_fill(bm,edges=[e for e in bm.edges if e.is_boundary],sides=0)
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    bm.to_mesh(grip_mesh.data);bm.free()
    for i,local_x in enumerate((-.085,.045)):
        mount=[world(local_x,.015,-.066),world(local_x,.015,-.030),world(local_x,.015,.048)]
        ribbon("shield_grip_mount_%s"%i,[tuple(v) for v in mount],[.012,.014,.022],"armor","shield","shield",normal=tuple(up),depth=.012,segments=8,cross=8,inferred=True)
    LANDMARKS["shield-center"]=tuple(world(0,0,.035))
    LANDMARKS["shield-top"]=tuple(world(0,radius,0))
    LANDMARKS["shield-bottom"]=tuple(world(0,-radius,0))
    LANDMARKS["shield-image-left"]=tuple(world(-radius,0,0))
    LANDMARKS["shield-image-right"]=tuple(world(radius,0,0))
    lion_x=-.042*1.22;lion_z=.197*1.27-.063
    lion_depth=.035*(1-(lion_x*lion_x+lion_z*lion_z)/(radius*radius))+.063*.72+.005
    LANDMARKS["shield-lion-face"]=tuple(world(lion_x,lion_z,lion_depth))


def sword():
    grip=Vector((-.506,-.290,.935))
    axis=Vector((.47,-.008,-.882)).normalized()
    across=Vector((.882,0,.47)).normalized()
    normal=across.cross(axis).normalized()
    if normal.y>0: normal=-normal
    guard=grip+axis*.097
    # Diamond cross-section blade with fuller/ridge; continuous solid volume.
    verts,faces,uv=[],[],[]
    stations=[(0,.040),(.035,.047),(.15,.041),(.43,.031),(.615,.017),(.695,.001)]
    for i,(distance,width) in enumerate(stations):
        p=guard+axis*distance
        for k,(x,depth) in enumerate(((-width,0),(0,.007),(width,0),(0,-.006))):
            verts.append(tuple(p+across*x+normal*depth));uv.append((k/4,distance/.695))
        if i:
            for k in range(4): faces.append(((i-1)*4+k,(i-1)*4+(k+1)%4,i*4+(k+1)%4,i*4+k))
    faces.extend([(3,2,1,0),tuple(range((len(stations)-1)*4,len(stations)*4))])
    mesh("sword_diamond_blade",verts,faces,"blade","sword",uv=uv,bevel=.0008)
    pts=[guard+across*t+axis*(.012*math.sin(t/.105*PI)) for t in (-.105,-.06,0,.06,.105)]
    ribbon("sword_curved_crossguard",[tuple(p) for p in pts],[.015,.022,.024,.022,.015],"gold","sword",normal=tuple(normal),depth=.008,segments=24)
    # Hilt is a shaped oval section, not a featureless cylinder.
    def hilt(u,v):
        a=u*TAU;p=guard-axis*(.019+v*.17)
        r=.018*(.90+.10*math.sin(v*PI))
        return p+across*(math.cos(a)*r)+normal*(math.sin(a)*r*.80)
    surface("sword_leather_hilt",hilt,20,12,"leather","sword",closed_u=True)
    for i in range(7):
        v=.09+i*.125
        pts=[tuple(hilt(j/24,v+.024*j/24)) for j in range(25)]
        ribbon("hilt_binding_%s"%i,pts,[.002]*25,"gold","sword",normal=tuple(axis),depth=.0015,segments=24,cross=3)
    pommel=guard-axis*.197
    disk("sword_pommel",tuple(pommel),.030,"gold","sword",depth=.012,normal=tuple(normal))
    LANDMARKS["sword-guard"]=tuple(guard)
    LANDMARKS["blade-tip"]=tuple(guard+axis*.695)
    LANDMARKS["blade-midline"]=tuple(guard+axis*.345)
    LANDMARKS["sword-pommel"]=tuple(pommel)


def integrate_wrist_skin():
    """Bury the arm/palm partition inside the bracer, keeping exposed skin whole.

    The anatomical hand now includes its entire tapered wrist. An independently
    capped distal forearm must not overlap that visible surface: its end formerly
    produced the artificial hemispherical wrist and subsequent doubled skin fold.
    """
    import bmesh
    for side,part,cut in ((-1,"swordHand",1.003),(1,"shieldHand",1.153)):
        arm=next(o for o in OBJECTS if o.name=="exposed_arm_%s"%side)
        hand=next(o for o in OBJECTS if o.name==part+"_continuous_anatomy")
        deps=bpy.context.evaluated_depsgraph_get()
        evaluated_mesh=bpy.data.meshes.new_from_object(arm.evaluated_get(deps))
        bm=bmesh.new();bm.from_mesh(evaluated_mesh)
        bmesh.ops.bisect_plane(bm,geom=list(bm.verts)+list(bm.edges)+list(bm.faces),dist=.000001,
            plane_co=(0,0,cut),plane_no=(0,0,1),clear_inner=True)
        bmesh.ops.holes_fill(bm,edges=[e for e in bm.edges if e.is_boundary],sides=0)
        bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
        arm.modifiers.clear();bm.to_mesh(arm.data);bm.free()
        bpy.data.meshes.remove(evaluated_mesh)
        uv=arm.data.uv_layers.get('UVMap') or arm.data.uv_layers.new(name='UVMap')
        for poly in arm.data.polygons:
            poly.use_smooth=True
            for loop in poly.loop_indices:
                p=arm.data.vertices[arm.data.loops[loop].vertex_index].co
                uv.data[loop].uv=(p.x*.5+.5,p.z*.4)
        hand['authoring_method']='single continuous palm and tapered wrist; proximal skin partition buried inside bronze bracer'


def build_sculpt(output_dir=None, detail="master"):
    global COLLECTION, OBJECTS, MATERIALS, DETAIL, LANDMARKS
    DETAIL=detail; OBJECTS=[]; MATERIALS={}; LANDMARKS={}
    COLLECTION=bpy.data.collections.new("AGAMEMNON_SOURCE")
    bpy.context.scene.collection.children.link(COLLECTION)
    COLLECTION["source_frame"]="X shield; -Y front; Z up; metres"
    COLLECTION["reference"]="public/images/odyssey/agamemnon-bronze.webp"
    specs={"armor":((.095,.082,.058),.84,.41),"gold":((.42,.287,.108),.80,.36),
           "cloth":((.062,.010,.014),0,.90),"lining":((.105,.018,.021),0,.88),
           "leather":((.044,.026,.017),0,.75),"blade":((.29,.225,.125),.85,.32),
           "skin":((.245,.140,.071),0,.61),"crest":((.032,.010,.010),0,.83)}
    for slot,(color,metal,rough) in specs.items(): material(slot,color,metal,rough)
    torso(); legs(); skirt(); cloak(); arm(-1); arm(1); helmet(); chest_creatures(); shield(); sword()
    # The illustrated head looks slightly toward the shield side. Rotate all
    # helmet/head/crest geometry about its anatomical neck, preserving depth.
    from mathutils import Matrix
    # Assemble equipment and grips first; then move their complete volume as a
    # rigid unit. This preserves actual finger/hilt contact while matching pose.
    sword_pivot=Vector((-.506,-.290,.935))
    sword_turn=Matrix.Rotation(-.07,4,'Y')
    sword_delta=Vector((.055,0,-.065))
    shield_delta=Vector((-.065,0,-.040))
    def sword_pose(p):return sword_pivot+sword_turn@(p-sword_pivot)+sword_delta
    for obj in OBJECTS:
        part=obj["semantic_part"]
        if part in ('sword','swordHand'):
            for vert in obj.data.vertices:vert.co=sword_pose(vert.co)
            if 'grip_center' in obj:obj['grip_center']=list(sword_pose(Vector(obj['grip_center'])))
            if 'grip_axis' in obj:obj['grip_axis']=list(sword_turn@Vector(obj['grip_axis']))
        elif part=='swordArm':
            for vert in obj.data.vertices:
                w=clamp((1.52-vert.co.z)/(.555))
                vert.co=vert.co.lerp(sword_pose(vert.co),w)
        elif part in ('shield','shieldHand'):
            for vert in obj.data.vertices:vert.co+=shield_delta
            if 'grip_center' in obj:obj['grip_center']=list(Vector(obj['grip_center'])+shield_delta)
        elif part=='shieldArm':
            for vert in obj.data.vertices:vert.co+=shield_delta*clamp((1.52-vert.co.z)/.412)
        elif part=='clasps':
            left=sum(v.co.x for v in obj.data.vertices)/len(obj.data.vertices)<0
            delta=Vector((.055 if left else -.02,-.045,.04 if left else .06))
            for vert in obj.data.vertices:vert.co+=delta
        elif part in ('legs','feet'):
            for vert in obj.data.vertices:
                if vert.co.z<.57:vert.co.z=.57+(vert.co.z-.57)*1.15
    for name in list(LANDMARKS):
        if name.startswith('sword-') or name.startswith('blade-'):LANDMARKS[name]=tuple(sword_pose(Vector(LANDMARKS[name])))
        if name.startswith('shield-'):LANDMARKS[name]=tuple(Vector(LANDMARKS[name])+shield_delta)
    LANDMARKS['shoulder-clasp-left']=(-.171,-.186,1.640)
    LANDMARKS['shoulder-clasp-right']=(.206,-.186,1.660)
    head_pivot=Vector((.021,.035,1.80))
    head_turn=Matrix.Rotation(.70,4,'Z')
    for obj in OBJECTS:
        if obj["semantic_part"]=="helmet":
            for vert in obj.data.vertices:
                vert.co=head_pivot+head_turn@(vert.co-head_pivot)
    for name in ('helmet-opening','crest-tip','crest-forward-tip','crest-trailing-tip','eye-slit-left','eye-slit-right','helmet-chin'):
        LANDMARKS[name]=tuple(head_pivot+head_turn@(Vector(LANDMARKS[name])-head_pivot))
    def proportion(p, part, name=""):
        p=Vector(p)
        if part=="belt":
            p.z+=.080
            if name.startswith("belt_lion"):p.x-=.020
        elif part=="skirt":p.z+=.080*clamp((p.z-.60)/.476)
        elif part=="torso":
            p.z+=.080*(1-clamp((p.z-1.10)/.53))
        elif part=="chestOrnament":
            p.x*=.89;p.z+=.015
        return p
    for obj in OBJECTS:
        if obj["semantic_part"] in ("belt","skirt","torso","chestOrnament"):
            for vert in obj.data.vertices:vert.co=proportion(vert.co,obj["semantic_part"],obj.name)
    for key,part in (("lion-belt","belt"),("breast-medallion","torso"),("chest-creature-left","chestOrnament"),("chest-creature-right","chestOrnament")):
        LANDMARKS[key]=tuple(proportion(LANDMARKS[key],part,"belt_lion" if key=="lion-belt" else ""))
    for obj in OBJECTS:
        part=obj['semantic_part']
        if part in ('cloak','shoulders','swordArm'):
            for v in obj.data.vertices:
                if v.co.x<-.10:
                    amount=.067 if part=='cloak' else .044
                    v.co.x+=amount*clamp((v.co.z-1.10)/.43)
    integrate_wrist_skin()
    import sculpt_surface_detail
    ornament_detail=sculpt_surface_detail.enrich(SimpleNamespace(mesh=mesh,objects=OBJECTS,materials=MATERIALS,landmarks=LANDMARKS))
    # Recalculate outward normals and create a face attribute for downstream atlas
    # and patch assignment. Each source object is an editable semantic component.
    import bmesh
    for index,obj in enumerate(OBJECTS):
        bm=bmesh.new();bm.from_mesh(obj.data)
        bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bm.to_mesh(obj.data);bm.free()
        obj["source_component"]=index
        obj["low_ready"]=True
        obj["master_subdivision"]=next((m.levels for m in obj.modifiers if m.type=="SUBSURF"),0)
    camera={"position":(.599981,-6.895979,2.042145),"target":(.0740556,0,1.156117),"lens":116.3959}
    return {"collection":COLLECTION,"objects":OBJECTS,"materials":MATERIALS,"landmarks":LANDMARKS,"camera":camera,"ornamentDetail":ornament_detail}


def point_at(obj,target):
    obj.rotation_euler=(Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()


def setup_render(data,resolution=720,clay=True):
    scene=bpy.context.scene
    scene.render.engine="CYCLES"
    scene.cycles.samples=32
    scene.cycles.use_denoising=True
    scene.render.resolution_x=resolution
    scene.render.resolution_y=int(resolution*1.5)
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format="PNG"
    scene.render.film_transparent=False
    scene.world.use_nodes=True
    scene.world.node_tree.nodes['Background'].inputs['Color'].default_value=(.035,.033,.030,1)
    scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.35
    scene.view_settings.view_transform="AgX"
    camdata=bpy.data.cameras.new("Reference camera")
    camera=bpy.data.objects.new("Reference camera",camdata)
    scene.collection.objects.link(camera);scene.camera=camera
    camdata.lens=data["camera"]["lens"]
    camdata.sensor_fit='VERTICAL';camdata.sensor_height=36
    camera.location=data["camera"]["position"];point_at(camera,data["camera"]["target"])
    for name,pos,power,size in [("Key",(-3,-4,5),550,3.0),("Fill",(3,-3,2.4),180,3.),("Rim",(1,2,4),700,2.)]:
        ld=bpy.data.lights.new(name,'AREA');ld.energy=power;ld.shape='DISK';ld.size=size
        ob=bpy.data.objects.new(name,ld);scene.collection.objects.link(ob);ob.location=pos;point_at(ob,(0,0,1.15))
    if clay:
        claymat=material("clay-diagnostic",(.38,.35,.30),0.,.69)
        scene.view_layers[0].material_override=claymat
    return camera


def inventory(data):
    deps=bpy.context.evaluated_depsgraph_get()
    triangles=0;parts=[]
    for ob in data["objects"]:
        evaluated=ob.evaluated_get(deps);me=evaluated.to_mesh();me.calc_loop_triangles()
        triangles+=len(me.loop_triangles)
        parts.append({"name":ob.name,"part":ob["semantic_part"],"region":ob["inspection_region"],"inferred":bool(ob["inferred"]),"role":ob["source_role"],"triangles":len(me.loop_triangles)})
        evaluated.to_mesh_clear()
    return {"objects":len(parts),"evaluatedTriangles":triangles,"parts":parts,"landmarks":data["landmarks"],"camera":data["camera"],"frame":"X shield/-Y front/Z up; metres","status":"authoring draft; independent fidelity review pending"}


def projected_landmarks(data, camera):
    from bpy_extras.object_utils import world_to_camera_view
    aliases={"crest-tip":"crest-apex","shoulder-clasp-left":"clasp-image-left",
             "shoulder-clasp-right":"clasp-image-right","breast-medallion":"chest-medallion",
             "lion-belt":"belt-lion","shield-center":"shield-centre"}
    bpy.context.view_layer.update()
    result=[]
    for name,p in data['landmarks'].items():
        uv=world_to_camera_view(bpy.context.scene,camera,Vector(p))
        result.append({'id':aliases.get(name,name),'world':list(p),'uv':[uv.x,1-uv.y]})
    return {'frame':'Blender X shield/-Y front/Z up','landmarks':result,
            'camera':{'position':list(camera.location),'target':list(data['camera']['target']),
                      'lens':camera.data.lens,'fovDegrees':math.degrees(camera.data.angle_y)}}


def render_mask(output):
    scene=bpy.context.scene
    previous=scene.view_layers[0].material_override
    mat=bpy.data.materials.new('silhouette-diagnostic');mat.use_nodes=True
    mat.node_tree.nodes.clear()
    emission=mat.node_tree.nodes.new('ShaderNodeEmission');emission.inputs['Color'].default_value=(1,1,1,1)
    out=mat.node_tree.nodes.new('ShaderNodeOutputMaterial');mat.node_tree.links.new(emission.outputs[0],out.inputs['Surface'])
    scene.view_layers[0].material_override=mat
    background=scene.world.node_tree.nodes['Background']
    old_color=tuple(background.inputs['Color'].default_value)
    old_strength=background.inputs['Strength'].default_value
    old_view=scene.view_settings.view_transform
    background.inputs['Color'].default_value=(0,0,0,1);background.inputs['Strength'].default_value=0
    scene.view_settings.view_transform='Standard'
    scene.render.filepath=str(output)
    bpy.ops.render.render(write_still=True)
    scene.view_layers[0].material_override=previous
    background.inputs['Color'].default_value=old_color;background.inputs['Strength'].default_value=old_strength
    scene.view_settings.view_transform=old_view


def render_inspections(data,camera,output):
    scene=bpy.context.scene
    old_type=camera.data.type;old_scale=camera.data.ortho_scale
    old_y=scene.render.resolution_y
    scene.render.resolution_y=scene.render.resolution_x
    camera.data.type='ORTHO'
    views=[('helmet-front','helmet',(.10,-1,.15),.72),
           ('helmet-profile','helmet',(1,-.15,.08),.72),
           ('sword-hand','swordHand',(.18,-1,.30),.26),
           ('shield-hand','shieldHand',(-.91,.385,.22),.28),
           ('shield-reverse','shield',(-.91,.385,.14),1.10),
           ('feet','feet',(.32,-1,.35),.63),
           ('cloak-rear','cloak',(0,1,.12),1.85)]
    for name,part,direction,scale in views:
        points=[ob.matrix_world@v.co for ob in data['objects']
                if ob['semantic_part']==part for v in ob.data.vertices]
        if not points:continue
        lo=Vector(tuple(min(p[i] for p in points) for i in range(3)))
        hi=Vector(tuple(max(p[i] for p in points) for i in range(3)))
        target=(lo+hi)*.5
        camera.location=target+Vector(direction).normalized()*4
        camera.data.ortho_scale=scale;point_at(camera,target)
        scene.render.filepath=str(output/('inspection-'+name+'.png'))
        bpy.ops.render.render(write_still=True)
        if name in ('shield-hand','shield-reverse'):
            visibility={ob:ob.hide_render for ob in data['objects']}
            for ob in data['objects']:
                ob.hide_render=ob['semantic_part'] not in ('shield','shieldHand','shieldArm')
            scene.render.filepath=str(output/('inspection-'+name+'-isolated.png'))
            bpy.ops.render.render(write_still=True)
            for ob,hidden in visibility.items():ob.hide_render=hidden
    camera.data.type=old_type;camera.data.ortho_scale=old_scale
    scene.render.resolution_y=old_y


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--output',type=Path,default=OUT)
    parser.add_argument('--render',choices=['clay','material','none'],default='clay')
    parser.add_argument('--views',default='reference,front,profile,rear')
    parser.add_argument('--resolution',type=int,default=640)
    parser.add_argument('--detail',choices=['master','low'],default='master')
    parser.add_argument('--inspections',action='store_true')
    parser.add_argument('--material-preview',action='store_true')
    argv=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    args=parser.parse_args(argv);args.output.mkdir(parents=True,exist_ok=True)
    bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
    data=build_sculpt(args.output,args.detail)
    camera=setup_render(data,args.resolution,args.render=='clay')
    (args.output/'sculpt-inventory.json').write_text(json.dumps(inventory(data),indent=2)+'\n')
    (args.output/'landmarks-reference.json').write_text(json.dumps(projected_landmarks(data,camera),indent=2)+'\n')
    bpy.ops.wm.save_as_mainfile(filepath=str(args.output/'agamemnon-source.blend'))
    if args.render!='none':
        target=data['camera']['target']
        views={'reference':data['camera']['position'],'front':(.0,-6.4,2.12),'profile':(6.4,0,2.12),'rear':(.0,6.4,2.12),'profile-other':(-6.4,0,2.12),'three-quarter':(4.6,-4.6,2.12)}
        for view in args.views.split(','):
            camera.data.type="PERSP" if view=="reference" else "ORTHO"
            camera.data.ortho_scale=2.75
            camera.location=views[view];point_at(camera,target if view=="reference" else (0,0,1.08))
            bpy.context.scene.render.filepath=str(args.output/(args.render+'-'+view+'.png'))
            bpy.ops.render.render(write_still=True)
            if view=='reference': render_mask(args.output/'silhouette-reference.png')
        if args.inspections:render_inspections(data,camera,args.output)
        if args.material_preview:
            bpy.context.scene.view_layers[0].material_override=None
            camera.data.type="PERSP"
            camera.location=data['camera']['position'];point_at(camera,data['camera']['target'])
            bpy.context.scene.render.filepath=str(args.output/'material-reference.png')
            bpy.ops.render.render(write_still=True)
    print('AGAMEMNON_SCULPT_COMPLETE '+json.dumps({'objects':len(data['objects']),'output':str(args.output)}))


if __name__=='__main__':
    main()
