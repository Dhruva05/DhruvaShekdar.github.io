"""Surface-following chased ornament for the dimensional Agamemnon source.

The motifs are authored in the construction frame of each physical plate, then
raycast onto its evaluated surface. They are thin connected metal relief, not a
projected illustration, billboard, or substitute for anatomical construction.
Call enrich(api) after posing, with api.mesh and api.objects from sculpt.py.
"""
import math
import sys

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.dont_write_bytecode = True
TAU = math.tau


class Plate:
    """An intrinsic upright ornament plane attached to one authored plate."""

    def __init__(self, obj, graph, normal=None):
        evaluated = obj.evaluated_get(graph)
        data = evaluated.to_mesh()
        vertices = [obj.matrix_world @ v.co for v in data.vertices]
        polygons = [tuple(p.vertices) for p in data.polygons]
        evaluated.to_mesh_clear()
        self.tree = BVHTree.FromPolygons(vertices, polygons, all_triangles=False)
        self.center = sum(vertices, Vector()) / len(vertices)
        if normal is None:
            radial = Vector((self.center.x, self.center.y - .025, 0))
            normal = radial.normalized() if radial.length > .03 else Vector((0, -1, 0))
        self.normal = Vector(normal).normalized()
        self.right = Vector((0, 0, 1)).cross(self.normal).normalized()
        self.up = self.normal.cross(self.right).normalized()
        xs = [(v - self.center).dot(self.right) for v in vertices]
        zs = [(v - self.center).dot(self.up) for v in vertices]
        self.x0, self.x1 = min(xs), max(xs)
        self.z0, self.z1 = min(zs), max(zs)
        self.width = self.x1 - self.x0
        self.height = self.z1 - self.z0
        self.depth = max(abs((v - self.center).dot(self.normal)) for v in vertices) + .04
        self.host = obj

    def sample(self, u, v):
        point = (self.center + self.right * (self.x0 + u * self.width)
                 + self.up * (self.z0 + v * self.height))
        hit, normal, _, _ = self.tree.ray_cast(point + self.normal * self.depth,
                                              -self.normal, self.depth * 2)
        if hit is None:
            return None
        if normal.dot(self.normal) < 0:
            normal = -normal
        return hit, normal.normalized()


def stroke(api, plate, name, uv, radius=.0007, slot="gold", closed=False):
    """A continuous shallow round chase that follows the manufactured surface."""
    samples = []
    for point in uv:
        sample = plate.sample(*point)
        if sample is None:
            # Never bridge a hole or float ornament across a plate's outline.
            return None
        if not samples or (sample[0] - samples[-1][0]).length > .0000001:
            samples.append(sample)
    if len(samples) < 3:
        return None
    if closed:
        if (samples[-1][0] - samples[0][0]).length < .0000001:
            samples.pop()
        samples.append(samples[0])
    vertices, faces = [], []
    sides = 6
    for index, (point, normal) in enumerate(samples):
        before = samples[index - 1 if index else (len(samples) - 2 if closed else 0)][0]
        after = samples[(index + 1) % (len(samples) - 1) if closed else min(len(samples) - 1, index + 1)][0]
        tangent = (after - before).normalized()
        across = tangent.cross(normal).normalized()
        # Half buried in the host surface: this reads as metal chasing, rather
        # than an unattached wire sitting on the plate.
        for side in range(sides):
            angle = TAU * side / sides
            vertices.append(tuple(point + normal * (.25 * radius + math.cos(angle) * radius)
                                  + across * (math.sin(angle) * radius)))
        if index:
            for side in range(sides):
                a = (index - 1) * sides + side
                b = (index - 1) * sides + (side + 1) % sides
                faces.append((a, b, b + sides, a + sides))
    if not closed:
        faces.append(tuple(reversed(range(sides))))
        faces.append(tuple(range((len(samples) - 1) * sides, len(samples) * sides)))
    host = plate.host
    obj = api.mesh("chased_%s_%s" % (host.name, name), vertices, faces, slot,
                   host.get("semantic_part", "armor"),
                   host.get("inspection_region", ""),
                   inferred=bool(host.get("inferred", False)), role="relief")
    obj["authoring_method"] = "surface-following connected chased ornament"
    obj["ornament_host"] = host.name
    obj["relief_radius_metres"] = radius
    return obj


def line(api, plate, name, start, end, radius=.0007):
    uv = [(start[0] + (end[0] - start[0]) * t / 16,
           start[1] + (end[1] - start[1]) * t / 16) for t in range(17)]
    return stroke(api, plate, name, uv, radius)


def leaf(api, plate, name, start, end, width=.006, height=.0014):
    """A pointed chased leaf with a lenticular face and a real central ridge."""
    delta = Vector(((end[0] - start[0]) * plate.width,
                    (end[1] - start[1]) * plate.height))
    if delta.length < .003:
        return None
    side = Vector((-delta.y, delta.x)).normalized()
    vertices, faces = [], []
    rows, cross = 12, 6
    for j in range(rows + 1):
        t = j / rows
        # Tiny finite tips avoid degenerate collapsed faces in export/baking.
        fullness = max(.02, math.sin(math.pi * t) ** .75)
        for i in range(cross + 1):
            s = i / cross * 2 - 1
            u = start[0] + (end[0] - start[0]) * t + side.x * width * fullness * s / plate.width
            v = start[1] + (end[1] - start[1]) * t + side.y * width * fullness * s / plate.height
            sample = plate.sample(u, v)
            if sample is None:
                return None
            point, normal = sample
            rise = .00015 + height * fullness * (1 - abs(s) ** .7)
            vertices.append(tuple(point + normal * rise))
            if j and i:
                a = (j - 1) * (cross + 1) + i - 1
                faces.append((a, a + 1, a + cross + 2, a + cross + 1))
    # A thin closed underside is physically buried in the receiving plate.
    top_count = len(vertices)
    for point in vertices[:]:
        hit, normal, _, _ = plate.tree.find_nearest(Vector(point))
        vertices.append(tuple(Vector(point) - normal.normalized() * .00065))
    top_faces = list(faces)
    faces.extend(tuple(index + top_count for index in reversed(face)) for face in top_faces)
    perimeter = (list(range(cross + 1))
                 + [j * (cross + 1) + cross for j in range(1, rows + 1)]
                 + list(range(rows * (cross + 1) + cross - 1, rows * (cross + 1) - 1, -1))
                 + [j * (cross + 1) for j in range(rows - 1, 0, -1)])
    for index, a in enumerate(perimeter):
        b = perimeter[(index + 1) % len(perimeter)]
        faces.append((a, a + top_count, b + top_count, b))
    host = plate.host
    obj = api.mesh("chased_%s_%s" % (host.name, name), vertices, faces, "gold",
                   host.get("semantic_part", "armor"), host.get("inspection_region", ""),
                   inferred=bool(host.get("inferred", False)), role="relief")
    obj["authoring_method"] = "closed lenticular chased leaf; surface-following ridge"
    obj["ornament_host"] = host.name
    return obj


def rosette(api, plate, name, center, radius, petals=8, depth=.0008):
    """One continuous petalled chase; radial proportions stay circular in metres."""
    sx, sy = radius / plate.width, radius / plate.height
    ring = []
    for i in range(81):
        angle = TAU * i / 80
        r = .73 + .27 * math.cos(petals * angle)
        ring.append((center[0] + sx * r * math.cos(angle),
                     center[1] + sy * r * math.sin(angle)))
    stroke(api, plate, name + "_petals", ring, depth, closed=True)
    ring = [(center[0] + sx * .40 * math.cos(TAU * i / 32),
             center[1] + sy * .40 * math.sin(TAU * i / 32)) for i in range(32)]
    stroke(api, plate, name + "_heart", ring, depth, closed=True)


def palmette(api, plate, name, center, width, height, radius=.0007):
    """A branching leaf spray, scaled to the host's metres, as in the skirt."""
    cx, cy = center
    sx, sy = width / plate.width, height / plate.height
    line(api, plate, name + "_stem", (cx, cy - sy * .45), (cx, cy + sy * .44), radius)
    for pair in range(3):
        base = cy - sy * .32 + pair * sy * .21
        for side in (-1, 1):
            leaf(api, plate, "%s_leaf_%s_%s" % (name, pair, side),
                 (cx, base), (cx + side * sx * .40, base + sy * .30),
                 width=width * .105, height=.0014)
    # The terminal lance is part of the botanical motif, not a repeated bead.
    leaf(api, plate, name + "_lance", (cx, cy + sy * .20),
         (cx, cy + sy * .53), width=width * .105, height=.0014)


def scroll(api, plate, name, center, radius, turns=1.30, direction=1):
    uv = []
    for i in range(49):
        t = i / 48
        angle = turns * TAU * t * direction
        r = radius * (.12 + .88 * t)
        uv.append((center[0] + r / plate.width * math.cos(angle),
                   center[1] + r / plate.height * math.sin(angle)))
    return stroke(api, plate, name, uv, min(.001, radius * .07))


def enrich(api):
    """Add restrained metalwork while preserving each complete host volume."""
    original = list(api.objects)
    graph = bpy.context.evaluated_depsgraph_get()
    records = []
    for host in original:
        name = host.name
        if name.startswith("decorated_pteryx_") or name == "central_overlapping_apron":
            plate = Plate(host, graph)
            if plate.width < .025 or plate.height < .10:
                continue
            # Paired botanical sprays and a petalled medallion establish the
            # illustrated construction vocabulary instead of blank long slabs.
            width = min(.050, plate.width * .65)
            palmette(api, plate, "upper_spray", (.5, .61), width,
                     min(.12, plate.height * .28))
            rosette(api, plate, "lower_medallion", (.5, .22),
                    min(.015, plate.width * .28))
            if name == "central_overlapping_apron":
                palmette(api, plate, "lower_spray", (.5, .37), width, .09)
            records.append(name)
        elif name == "cuirass_contoured_muscle_shell":
            plate = Plate(host, graph, (0, -1, 0))
            # Chase around, rather than across, the paired animal relief.
            for side in (-1, 1):
                for row, (x, y, size) in enumerate(((.16, .83, .022), (.22, .66, .018),
                                                  (.19, .28, .022), (.30, .16, .018))):
                    scroll(api, plate, "vine_%s_%s" % (side, row),
                           (.5 + side * (x - .02), y), size, direction=side)
            records.append(name)
        elif name.startswith("engraved_bracer_"):
            plate = Plate(host, graph)
            if plate.width < .025 or plate.height < .04:
                continue
            palmette(api, plate, "forearm_spray", (.5, .49),
                     min(.046, plate.width * .62), plate.height * .60)
            records.append(name)
        elif name == "helmet_forged_crown":
            front = Vector((math.sin(.70), -math.cos(.70), 0))
            plate = Plate(host, graph, front)
            for side in (-1, 1):
                for row in range(3):
                    scroll(api, plate, "crown_scroll_%s_%s" % (side, row),
                           (.5 + side * (.13 + row * .07), .64 + row * .04),
                           .012, direction=side)
            records.append(name)
        elif name.startswith("helmet_cheek_") and "edge" not in name:
            front = Vector((math.sin(.70), -math.cos(.70), 0))
            plate = Plate(host, graph, front)
            if plate.width < .02 or plate.height < .04:
                continue
            palmette(api, plate, "cheek_vine", (.53, .48),
                     min(.032, plate.width * .46), min(.085, plate.height * .48), radius=.0005)
            for index, (u, v) in enumerate(((.35, .70), (.58, .77), (.65, .30))):
                scroll(api, plate, "cheek_scroll_%s" % index, (u, v), .009,
                       direction=1 if name.endswith("1") else -1)
            records.append(name)
        elif name.startswith("pteryx_roundel_") or name == "sternum_roundel":
            plate = Plate(host, graph, (0, -1, 0))
            size = min(plate.width, plate.height)
            for petal in range(8):
                angle = TAU * petal / 8
                start = (.5 + math.cos(angle) * size * .065 / plate.width,
                         .5 + math.sin(angle) * size * .065 / plate.height)
                end = (.5 + math.cos(angle) * size * .38 / plate.width,
                       .5 + math.sin(angle) * size * .38 / plate.height)
                leaf(api, plate, "medallion_petal_%s" % petal, start, end,
                     width=size * .065, height=.0009)
            records.append(name)
    return {"method": "Connected chased botanical and scroll motifs raycast onto physical host surfaces",
            "hosts": records, "addedObjects": len(api.objects) - len(original),
            "geometryOnly": True, "cameraProjection": False}
