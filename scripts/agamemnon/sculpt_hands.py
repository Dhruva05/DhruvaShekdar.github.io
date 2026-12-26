"""Bare power grips with continuous palm anatomy and tangent-aware phalanges.

Drop-in: build_hand(api, side), where api exposes mesh, OBJECTS, LANDMARKS.
The palm and digit roots are voxel-unioned; finger gaps are authored before
union. All positions are derived from the existing sword/shield grip frames.
Run with Blender --background --python this_file.py for isolated review views.
"""
import argparse
import json
import math
import sys
from pathlib import Path
from types import SimpleNamespace

sys.dont_write_bytecode = True

import bpy
from mathutils import Vector

TAU = 2 * math.pi


def frame(side):
    if side < 0:
        center = Vector((-.506, -.290, .935))
        axis = Vector((.47, -.008, -.882)).normalized()
        radial = Vector((0, -1, 0))
        wrist = Vector((-.495, -.352, .965))
    else:
        shield = Vector((.623, -.204, 1.075))
        normal = Vector((.873, -.438, .22)).normalized()
        axis = Vector((.448, .894, 0)).normalized()
        up = normal.cross(axis).normalized()
        center = shield + axis * -.020 + up * .015 - normal * .067
        radial = -normal
        wrist = Vector((.515, -.148, 1.108))
    radial = (radial - axis * radial.dot(axis)).normalized()
    lateral = axis.cross(radial).normalized() * (-1 if side < 0 else 1)
    return center, axis, lateral, radial, wrist


def build_hand(api, side):
    """Return unified hand mesh. Native source metadata and UVMap are retained."""
    center, axis, lateral, radial, wrist = frame(side)
    part = "swordHand" if side < 0 else "shieldHand"
    pieces = []

    def world(p):
        return center + axis * p[0] + lateral * p[1] + radial * p[2]

    def make(name, verts, faces):
        obj = api.mesh(part + "_" + name, [tuple(p) for p in verts], faces,
                       "skin", part, part, inferred=side > 0)
        pieces.append(obj)
        return obj

    def ellipsoid(name, location, radii, detail=64):
        verts, faces = [], []
        for j in range(33):
            v = math.pi * j / 32
            for i in range(detail):
                u = TAU * i / detail
                p = (location[0] + radii[0] * math.sin(v) * math.cos(u),
                     location[1] + radii[1] * math.sin(v) * math.sin(u),
                     location[2] + radii[2] * math.cos(v))
                verts.append(world(p))
        for j in range(32):
            for i in range(detail):
                a = j * detail + i
                b = j * detail + (i + 1) % detail
                faces.append((a, b, b + detail, a + detail))
        return make(name, verts, faces)

    def sweep(name, stations, preferred=axis, segments=20):
        # Piecewise cubic interpolation of centres, independent radii. Each ring
        # lies perpendicular to its tangent, unlike vertical-section finger tubes.
        points = [world(s[:3]) for s in stations]
        samples = []
        for j in range((len(stations) - 1) * 7 + 1):
            t = j / 7
            i = min(int(t), len(stations) - 2)
            f = t - i
            a, b, c, d = [points[max(0, min(len(points)-1, k))]
                          for k in (i-1, i, i+1, i+2)]
            p = .5 * (2*b + (-a+c)*f + (2*a-5*b+4*c-d)*f*f + (-a+3*b-3*c+d)*f*f*f)
            r0 = stations[i][3] * (1-f) + stations[i+1][3] * f
            r1 = stations[i][4] * (1-f) + stations[i+1][4] * f
            samples.append((p, r0, r1))
        verts, faces = [], []
        for j, (p, r0, r1) in enumerate(samples):
            tangent = samples[min(j+1, len(samples)-1)][0] - samples[max(0, j-1)][0]
            tangent.normalize()
            right = (preferred - tangent * preferred.dot(tangent)).normalized()
            other = tangent.cross(right).normalized()
            for k in range(segments):
                u = TAU * k / segments
                # A soft superellipse gives broad phalanx planes and rounded edges.
                ca, sa = math.cos(u), math.sin(u)
                ca = math.copysign(abs(ca)**.72, ca)
                sa = math.copysign(abs(sa)**.72, sa)
                verts.append(p + right * (ca*r0) + other * (sa*r1))
                if j:
                    a = (j-1)*segments+k
                    b = (j-1)*segments+(k+1)%segments
                    faces.append((a, b, b+segments, a+segments))
        faces.extend([tuple(reversed(range(segments))),
                      tuple(range(len(verts)-segments, len(verts)))])
        return make(name, verts, faces)

    def palm_slab(stations):
        # Parallel cross sections preserve the palm's broad metacarpal planes.
        # A narrow tube's rotating tangent frame folds a wide palm inside itself
        # at the wrist bend, so the slab has its own explicit surface topology.
        verts,faces=[],[]
        segments=64
        rings=(len(stations)-1)*10+1
        for j in range(rings):
            t=j/10; i=min(int(t),len(stations)-2); f=t-i
            values=[]
            for component in range(5):
                aa,bb,cc,dd=[stations[max(0,min(len(stations)-1,k))][component]
                             for k in (i-1,i,i+1,i+2)]
                values.append(.5*(2*bb+(-aa+cc)*f+(2*aa-5*bb+4*cc-dd)*f*f+(-aa+3*bb-3*cc+dd)*f*f*f))
            a,b,r,width,depth=values
            for k in range(segments):
                angle=TAU*k/segments
                ca,sa=math.cos(angle),math.sin(angle)
                ca=math.copysign(abs(ca)**.78,ca)
                sa=math.copysign(abs(sa)**.66,sa)
                verts.append(world((a+ca*width,b,r+sa*depth)))
                if j:
                    q=(j-1)*segments+k; next_q=(j-1)*segments+(k+1)%segments
                    faces.append((q,next_q,next_q+segments,q+segments))
        faces.extend([tuple(reversed(range(segments))),tuple(range(len(verts)-segments,len(verts)))])
        return make("wrist_metacarpal_slab",verts,faces)

    # A single tapered metacarpal slab flows from the wrist into the knuckle
    # arcade. Its broad, flattened dorsal plane replaces intersecting spherical
    # wrist/palm lobes. Thenar volume stays on the grasping side of this slab.
    extension = Vector((.008,.027,.044) if side < 0 else (-.023,.056,.056)).normalized() * (.150 if side < 0 else .090)
    wrist_local = (axis.dot(wrist+extension-center), lateral.dot(wrist+extension-center), radial.dot(wrist+extension-center))
    wrist_contact = (axis.dot(wrist-center), lateral.dot(wrist-center), radial.dot(wrist-center)-.010)
    middle_wrist=tuple(wrist_contact[j]+(wrist_local[j]-wrist_contact[j])*.43 for j in range(3))
    palm_slab([
        (wrist_local[0], wrist_local[1], wrist_local[2], .038, .031),
        (*middle_wrist, .034, .026),
        (wrist_contact[0], wrist_contact[1], wrist_contact[2], .028, .020),
        (-.012, .020, .049, .031, .018),
        (-.006, .009, .043, .036, .016),
        (-.002, -.004, .034, .042, .0145),
        (0, -.016, .030, .043, .013),
        (0, -.024, .027, .041, .009)])
    sweep("thenar_saddle", [(-.021,.023,.043,.009,.006),
                             (-.036,.015,.027,.016,.011),
                             (-.043,.003,.019,.013,.010)], preferred=lateral, segments=28)
    sweep("ulnar_palm_heel", [(.012,.019,.037,.008,.007),
                              (.032,.006,.030,.012,.012),
                              (.034,-.012,.023,.009,.010)], segments=28)

    for i, row in enumerate((-.032, -.0105, .011, .0325)):
        size = (1., 1.02, .95, .80)[i]
        bshift = (0, -.003, -.001, .005)[i]
        def st(b, r, width, depth, da=0):
            return (row+da, b+bshift, r, width*size, depth*size)
        # MCP heads are broader than shafts. Flexion grooves come from explicit
        # reductions on the PIP/DIP shoulders; no disconnected crease ribbons.
        stations = [st(-.020,.032,.0095,.0110), st(-.032,.026,.0093,.0102),
                    st(-.034,.014,.0087,.0089), st(-.033,.001,.0082,.0083),
                    st(-.026,-.014,.0089,.0091), st(-.018,-.021,.0080,.0078),
                    st(-.006,-.022,.0080,.0078), st(.005,-.020,.0077,.0076),
                    st(.012,-.015,.0068,.0069), st(.014,-.006,.0060,.0070),
                    st(.013,.000,.0036,.0045)]
        sweep("curled_digit_%s" % i, stations)

    # Thumb originates from the thenar saddle and crosses the index phalanx.
    # Its tip opposes the other four fingers beside, rather than through, the hilt.
    sweep("opposed_thumb", [(-.037,.017,.028,.012,.011),
                            (-.048,.007,.018,.0115,.010),
                            (-.051,-.008,.003,.010,.0095),
                            (-.044,-.021,-.015,.009,.009),
                            (-.030,-.019,-.027,.009,.0085),
                            (-.017,-.011,-.030,.0080,.0075),
                            (-.012,-.005,-.027,.0038,.0048)], preferred=lateral, segments=28)

    # Union intersections only: continuous wrist/palm/digit roots, with the open
    # interphalangeal gaps remaining separate. Detail is real mesh, not shaders.
    import bmesh
    for obj in pieces:
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.000001)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(obj.data)
        bm.free()
    bpy.ops.object.select_all(action="DESELECT")
    for obj in pieces:
        obj.select_set(True)
    root = pieces[0]
    bpy.context.view_layer.objects.active = root
    api.OBJECTS[:] = [obj for obj in api.OBJECTS if obj not in pieces[1:]]
    bpy.ops.object.join()
    root.name = part + "_continuous_anatomy"
    remesh = root.modifiers.new("Anatomical volume union", "REMESH")
    remesh.mode = "VOXEL"
    remesh.voxel_size = .00085
    remesh.use_smooth_shade = True
    bpy.ops.object.modifier_apply(modifier=remesh.name)
    smooth = root.modifiers.new("Soften skin joins", "SMOOTH")
    smooth.factor = .20
    smooth.iterations = 6
    bpy.ops.object.modifier_apply(modifier=smooth.name)
    # Eliminate tiny detached remesher specks, retaining the connected anatomy.
    bm = bmesh.new(); bm.from_mesh(root.data)
    unseen = set(bm.verts); islands = []
    while unseen:
        stack = [unseen.pop()]; component = []
        while stack:
            vertex = stack.pop(); component.append(vertex)
            for edge in vertex.link_edges:
                other = edge.other_vert(vertex)
                if other in unseen:
                    unseen.remove(other); stack.append(other)
        islands.append(component)
    if len(islands) > 1:
        largest = max(islands, key=len)
        fragments = [v for island in islands if island is not largest for v in island]
        if len(fragments) > 64:
            raise RuntimeError("Disconnected anatomical volume; revise digit attachment")
        bmesh.ops.delete(bm, geom=fragments, context="VERTS")
    bm.to_mesh(root.data); bm.free()
    # Actual shallow flexion furrows on the outer PIP/DIP surface. They are
    # local geometric depressions and survive a tangent-normal source bake.
    for vert in root.data.vertices:
        p = vert.co-center
        a, b, r = axis.dot(p), lateral.dot(p), radial.dot(p)
        # Broad metacarpal planes are sculpted into the connected dorsal skin;
        # no separate tendon cords sit on its surface. The taper fans from wrist
        # to the staggered knuckle arcade and dies before the flexed digits.
        dorsal = max(0., min(1., (r-.030)/.012))
        along = math.exp(-((b+.004)/.024)**4)
        ridge = 0.
        for row in (-.032,-.0105,.011,.0325):
            fan = max(0., min(1., (.027-b)/.052))
            ridge_a = -.013*(1-fan) + row*fan
            ridge += .0018*math.exp(-((a-ridge_a)/.0065)**2)
        vert.co += radial * (dorsal*along*ridge)
        knuckle_plane = sum(.0025*math.exp(-((a-row)/.0078)**4-((b+.022)/.009)**4)
                            for row in (-.032,-.0105,.011,.0325))
        vert.co += radial*(dorsal*knuckle_plane)
        # Shape the inward pads to the actual oval grip, without burying distal
        # fingertips through the handle. This affects only the contact surface.
        if abs(a)<.052:
            if side<0:
                v=max(0.,min(1.,(.078-a)/.17))
                radius_b=.018*(.90+.10*math.sin(v*math.pi)); radius_r=radius_b*.80
            else:radius_b,radius_r=.014,.018
            rho=math.sqrt((b/radius_b)**2+(r/radius_r)**2)
            if .001<rho<1.002:
                vert.co += lateral*(b*(1.002/rho-1))+radial*(r*(1.002/rho-1))
        front = max(0., min(1., (-r-.024)/.009)) * max(0., min(1., (r+.038)/.003))
        if front:
            depth = 0.
            for i, row in enumerate((-.032, -.0105, .011, .0325)):
                width = math.exp(-((a-row)/.008)**6)
                shift = (0, -.003, -.002, .006)[i]
                for crease, strength in ((-.019,.0008),(-.016,.00045),(.009,.0006)):
                    depth += strength*width*math.exp(-((b-shift-crease)/.0010)**2)
            vert.co += radial*(front*depth)
    root["authoring_method"] = "tapered metacarpal slab and wrist transition; compressed opposed grip; unified anatomical surface"
    root["grip_center"] = list(center)
    root["grip_axis"] = list(axis)
    root["geometry_notes"] = "Four distinct flexed digits, broad MCP/PIP forms and opposed thumb; shield anatomy inferred"
    layer = root.data.uv_layers.get("UVMap") or root.data.uv_layers.new(name="UVMap")
    for poly in root.data.polygons:
        poly.use_smooth = True
        for li in poly.loop_indices:
            p = root.data.vertices[root.data.loops[li].vertex_index].co-center
            layer.data[li].uv = (.5 + axis.dot(p)*7, .5 + lateral.dot(p)*7)
    # Thumbnail grows from its distal phalanx with a fine cuticle rim. Finger
    # nails face inward against the grip and are intentionally mostly occluded.
    nail_center = world((-.023,-.013,-.0375))
    nail_long = (axis*.78+lateral*.62).normalized()
    nail_wide = (-axis*.62+lateral*.78).normalized()
    verts, faces = [], []
    for j, scale in enumerate((1., .88, .48, .06)):
        for k in range(24):
            angle = TAU*k/24
            v = nail_center+nail_long*(math.cos(angle)*.0068*scale)+nail_wide*(math.sin(angle)*.0045*scale)-radial*(.0007*(1-scale*scale))
            verts.append(tuple(v))
            if j:
                aa=(j-1)*24+k; bb=(j-1)*24+(k+1)%24
                faces.append((aa,bb,bb+24,aa+24))
    faces.append(tuple(range(72,96)))
    api.mesh(part+"_thumbnail",verts,faces,"skin",part,part,
             inferred=side>0,role="anatomical detail",thickness=.0004)
    api.LANDMARKS["sword-hand" if side < 0 else "shield-hand"] = tuple(center + radial*.018)
    return root


def main():
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import sculpt
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=Path("audit-artifacts/agamemnon-realism/source/hands"))
    parser.add_argument("--isolated", action="store_true", help="Build only hands and matching grip hardware in native authoring frames")
    parser.add_argument("--resolution", type=int, default=720)
    parser.add_argument("--samples", type=int, default=24)
    args = parser.parse_args(sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else [])
    args.output.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    def replacement(side):
        return build_hand(SimpleNamespace(mesh=sculpt.mesh, OBJECTS=sculpt.OBJECTS,
                                         LANDMARKS=sculpt.LANDMARKS), side)
    if args.isolated:
        sculpt.OBJECTS=[]; sculpt.MATERIALS={}; sculpt.LANDMARKS={}
        sculpt.COLLECTION=bpy.data.collections.new("HAND_ANATOMY_DIAGNOSTIC")
        bpy.context.scene.collection.children.link(sculpt.COLLECTION)
        for name,color in (("skin",(.245,.140,.071)),("gold",(.42,.287,.108)),
                           ("blade",(.29,.225,.125)),("leather",(.044,.026,.017))):
            sculpt.material(name,color,0 if name in ("skin","leather") else .8,.6)
        replacement(-1); replacement(1); sculpt.sword()
        c,a,b,r,w=frame(1)
        vertices=[]; faces=[]
        for t in (-.065,.065):
            for i in range(32):
                theta=TAU*i/32
                vertices.append(tuple(c+a*t+b*(math.cos(theta)*.014)+r*(math.sin(theta)*.018)))
        for i in range(32):faces.append((i,(i+1)%32,(i+1)%32+32,i+32))
        faces.extend([tuple(reversed(range(32))),tuple(range(32,64))])
        sculpt.mesh("shield_reverse_grip_diagnostic",vertices,faces,"leather","shield","shieldHand",inferred=True)
        data={"objects":sculpt.OBJECTS,"landmarks":sculpt.LANDMARKS,
              "camera":{"position":(.599981,-6.895979,2.042145),"target":(.0740556,0,1.156117),"lens":116.3959}}
    else:
        sculpt.hand = replacement
        data = sculpt.build_sculpt(detail="master")
    camera = sculpt.setup_render(data, args.resolution, True)
    scene = bpy.context.scene
    scene.render.resolution_y = args.resolution
    scene.cycles.samples = args.samples
    prefs=bpy.context.preferences.addons["cycles"].preferences
    try:
        prefs.compute_device_type="METAL"; prefs.get_devices()
        for device in prefs.devices:device.use=device.type=="METAL"
        if any(device.use for device in prefs.devices):scene.cycles.device="GPU"
    except (TypeError,RuntimeError):pass
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = .26
    report = {"status": "source hand anatomy diagnostic; independent likeness review pending", "hands": [],
              "isolatedNativeFrame":args.isolated,"resolution":args.resolution,"samples":args.samples}
    import bmesh
    for side, label in ((-1,"sword"),(1,"shield")):
        center, axis, lateral, radial, wrist = frame(side)
        hand = next(obj for obj in data["objects"] if obj.name == ("swordHand" if side < 0 else "shieldHand") + "_continuous_anatomy")
        center = Vector(hand.get("grip_center", center))
        axis = Vector(hand.get("grip_axis", axis))
        lateral = axis.cross(radial).normalized() * (-1 if side < 0 else 1)
        bm = bmesh.new(); bm.from_mesh(hand.data)
        unseen = set(bm.verts)
        components = []
        while unseen:
            stack = [unseen.pop()]; count = 0
            while stack:
                vertex = stack.pop(); count += 1
                for edge in vertex.link_edges:
                    other = edge.other_vert(vertex)
                    if other in unseen:
                        unseen.remove(other); stack.append(other)
            components.append(count)
        report["hands"].append({"side":label, "vertices":len(bm.verts),
                                "faces":len(bm.faces), "connectedComponents":components,
                                "nonManifoldEdges":sum(not e.is_manifold for e in bm.edges),
                                "uvMap":"UVMap" in hand.data.uv_layers,
                                "gripCenter":list(center), "gripAxis":list(axis)})
        bm.free()
        for obj in data["objects"]:
            obj.hide_render = not (obj.get("semantic_part") in
                                  (("swordHand", "sword", "swordArm") if side<0 else ("shieldHand", "shieldArm")) or
                                  (side>0 and obj.name.startswith("shield_reverse_grip")))
        target = center + radial * .020 + lateral * .016
        for light in bpy.data.objects:
            if light.type == "LIGHT" and light.name == "Fill":
                light.location = center + radial*1.4 + lateral*.7
                light.data.energy = 100
                sculpt.point_at(light, center)
        for view, offset in (("grip", -radial*.65+lateral*.27-axis*.07),
                             ("dorsal", radial*.65+lateral*.20-axis*.08),
                             ("reference", (Vector(data["camera"]["position"])-Vector(data["camera"]["target"])).normalized()*.7)):
            camera.location = target + offset
            sculpt.point_at(camera, target)
            scene.render.filepath = str(args.output / (label+"-"+view+".png"))
            bpy.ops.render.render(write_still=True)
    for obj in data["objects"]:
        obj.hide_render = False
    (args.output/"hands-review.json").write_text(json.dumps(report, indent=2)+"\n")
    bpy.ops.wm.save_as_mainfile(filepath=str(args.output/"hands-source.blend"))


if __name__ == "__main__":
    main()
