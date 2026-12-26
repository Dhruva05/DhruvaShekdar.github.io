"""Small deterministic GLB writer; no runtime compression decoder required."""

from array import array
import hashlib
import json
import math
from pathlib import Path
import struct
import sys


SLOTS = ("armor", "gold", "cloth", "lining", "leather", "blade", "skin", "crest")


def file_record(path, url):
    data = Path(path).read_bytes()
    return {"url": url, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}


class Glb:
    def __init__(self):
        self.binary = bytearray()
        self.views = []
        self.accessors = []

    def view(self, data, target=None):
        self.binary.extend(b"\0" * (-len(self.binary) % 4))
        value = {"buffer": 0, "byteOffset": len(self.binary), "byteLength": len(data)}
        if target:
            value["target"] = target
        self.binary.extend(data)
        self.views.append(value)
        return len(self.views) - 1

    def accessor(self, values, kind, dimensions, *, normalized=False, bounds=False, indices=False):
        component_types = {"f": 5126, "H": 5123, "h": 5122, "I": 5125, "B": 5121, "b": 5120}
        data = array(kind, values)
        count = len(values) // dimensions
        stride = None
        if not indices and (dimensions * data.itemsize) % 4:
            padded_dimensions = math.ceil(dimensions * data.itemsize / 4) * 4 // data.itemsize
            padded = []
            for index in range(count):
                padded.extend(values[index * dimensions:(index + 1) * dimensions])
                padded.extend([0] * (padded_dimensions - dimensions))
            data = array(kind, padded)
            stride = padded_dimensions * data.itemsize
        if sys.byteorder != "little":
            data.byteswap()
        value = {"bufferView": self.view(data.tobytes(), 34963 if indices else 34962),
                 "componentType": component_types[kind], "count": count,
                 "type": {1: "SCALAR", 2: "VEC2", 3: "VEC3", 4: "VEC4"}[dimensions]}
        if stride:
            self.views[value["bufferView"]]["byteStride"] = stride
        if normalized:
            value["normalized"] = True
        if bounds:
            value["min"] = [min(values[axis::dimensions]) for axis in range(dimensions)]
            value["max"] = [max(values[axis::dimensions]) for axis in range(dimensions)]
        self.accessors.append(value)
        return len(self.accessors) - 1

    def save(self, path, document):
        document.update({"asset": {"version": "2.0", "generator": "Agamemnon Blender evaluated-surface exporter v1"},
                         "bufferViews": self.views, "accessors": self.accessors,
                         "buffers": [{"byteLength": len(self.binary)}]})
        header = json.dumps(document, separators=(",", ":"), ensure_ascii=True).encode()
        header += b" " * (-len(header) % 4)
        self.binary.extend(b"\0" * (-len(self.binary) % 4))
        size = 12 + 8 + len(header) + 8 + len(self.binary)
        Path(path).write_bytes(struct.pack("<4sII", b"glTF", 2, size)
                              + struct.pack("<I4s", len(header), b"JSON") + header
                              + struct.pack("<I4s", len(self.binary), b"BIN\0") + self.binary)


def rotate(value):
    return (float(value[0]), float(value[2]), -float(value[1]))


def signed(value):
    return max(-127, min(127, round(value * 127)))


def write_environment(path, width=256):
    """Original broad-panel studio map, encoded directly as Radiance RGBE.

    Low-frequency emission provides reflections, while the manifest directional
    lights define the highlight and shadow hierarchy. No external HDR is used.
    """
    height = width // 2
    output = bytearray(f"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y {height} +X {width}\n".encode())
    for y in range(height):
        channels = [bytearray() for _ in range(4)]
        latitude = math.pi * ((y + 0.5) / height - 0.5)
        for x in range(width):
            longitude = 2 * math.pi * ((x + 0.5) / width - 0.5)
            def panel(azimuth, elevation, spread_x, spread_y):
                delta = (longitude - azimuth + math.pi) % (2 * math.pi) - math.pi
                return math.exp(-0.5 * ((delta / spread_x)**2 + ((latitude - elevation) / spread_y)**2))
            key = panel(-0.8, -0.45, 0.28, 0.5)
            fill = panel(1.5, -0.1, 0.5, 0.7)
            rim = panel(2.8, -0.5, 0.2, 0.4)
            rgb = [0.016 + key * 1.1 + fill * 0.12 + rim * 0.28,
                   0.018 + key * 0.9 + fill * 0.15 + rim * 0.30,
                   0.022 + key * 0.67 + fill * 0.2 + rim * 0.34]
            mantissa, exponent = math.frexp(max(rgb))
            scale = mantissa * 256 / max(rgb)
            values = [max(0, min(255, int(v * scale))) for v in rgb] + [exponent + 128]
            for channel, value in zip(channels, values):
                channel.append(value)
        output.extend((2, 2, width >> 8, width & 255))
        for channel in channels:
            for start in range(0, width, 128):
                piece = channel[start:start + 128]
                output.append(len(piece))
                output.extend(piece)
    Path(path).write_bytes(output)
    return {**file_record(path, f"/agamemnon/{Path(path).name}"), "format": "rgbe", "width": width, "height": height}


def write_mesh(target, center, atlas, edge, path):
    """Export evaluated triangle loops, deduplicated across exact split data.

    Blender calculates MikkTSpace from the receiver UV map. Tangent handedness
    follows Blender's glTF exporter (negated because glTF flips UV V). Geometry
    Positions retain float32 precision so microscopic disconnected sculpt patches
    survive. UVs use normalized 16-bit storage and normals/tangents normalized
    8-bit storage under KHR_mesh_quantization.
    """
    mesh = target.data
    mesh.calc_loop_triangles()
    mesh.calc_tangents(uvmap="UVMap")
    patch = mesh.attributes["delivery_patch"].data
    slot = mesh.attributes["delivery_slot"].data
    uv = mesh.uv_layers["UVMap"].data
    used_slots = sorted({slot[t.polygon_index].value for t in mesh.loop_triangles})
    builder = Glb()
    primitives = []
    vertices = 0
    patch_areas = {}
    mins = [float("inf")] * 3
    maxs = [-float("inf")] * 3
    source_positions = [tuple(v-center[a] for a, v in enumerate(rotate(vertex.co))) for vertex in mesh.vertices]
    for slot_id in used_slots:
        attributes = {"position": [], "normal": [], "tangent": [], "uv": [], "patch": []}
        lookup = {}
        indices = []
        for triangle in mesh.loop_triangles:
            if slot[triangle.polygon_index].value != slot_id:
                continue
            patch_id = patch[triangle.polygon_index].value
            patch_areas[patch_id] = patch_areas.get(patch_id, 0.0) + triangle.area
            for loop_id in triangle.loops:
                loop = mesh.loops[loop_id]
                position = source_positions[loop.vertex_index]
                normal = tuple(signed(v) for v in rotate(loop.normal))
                tangent = (*[signed(v) for v in rotate(loop.tangent)], signed(-loop.bitangent_sign))
                texcoord = (round(max(0, min(1, uv[loop_id].uv.x)) * 65535),
                            round(max(0, min(1, 1 - uv[loop_id].uv.y)) * 65535))
                key = (position, normal, tangent, texcoord, patch_id)
                if key not in lookup:
                    lookup[key] = len(lookup)
                    attributes["position"].extend(position)
                    attributes["normal"].extend(normal)
                    attributes["tangent"].extend(tangent)
                    attributes["uv"].extend(texcoord)
                    attributes["patch"].append(patch_id)
                    for axis in range(3):
                        coordinate = position[axis]
                        mins[axis] = min(mins[axis], coordinate)
                        maxs[axis] = max(maxs[axis], coordinate)
                indices.append(lookup[key])
        vertices += len(lookup)
        primitives.append({"mode": 4, "material": used_slots.index(slot_id),
            "indices": builder.accessor(indices, "H" if len(lookup) < 65536 else "I", 1, indices=True),
            "attributes": {
                "POSITION": builder.accessor(attributes["position"], "f", 3, bounds=True),
                "NORMAL": builder.accessor(attributes["normal"], "b", 3, normalized=True),
                "TANGENT": builder.accessor(attributes["tangent"], "b", 4, normalized=True),
                "TEXCOORD_0": builder.accessor(attributes["uv"], "H", 2, normalized=True),
                "_PATCH_ID": builder.accessor(attributes["patch"], "H", 1),
            }})
    images = []
    texture_records = []
    roles = (("baseColor", ["baseColor"], "srgb"), ("normal", ["normal"], "linear"),
             ("orm", ["occlusion", "metallicRoughness"], "linear"))
    for name, bindings, space in roles:
        data = Path(atlas[name]).read_bytes()
        mime = "image/webp" if data[:4] == b"RIFF" else "image/jpeg" if data[:2] == b"\xff\xd8" else "image/png"
        images.append({"name": f"{name}-{edge}", "mimeType": mime, "bufferView": builder.view(data)})
        texture_records.append({"image": len(images) - 1, "name": f"{name}-{edge}", "roles": bindings,
                                "colorSpace": space, "mimeType": mime, "width": edge, "height": edge, "bytes": len(data)})
    materials = [{"name": SLOTS[i], "alphaMode": "OPAQUE", "doubleSided": False,
                  "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicRoughnessTexture": {"index": 2},
                                           "metallicFactor": 1, "roughnessFactor": 1},
                  "normalTexture": {"index": 1}, "occlusionTexture": {"index": 2}} for i in used_slots]
    has_webp = any(image["mimeType"] == "image/webp" for image in images)
    extensions = ["KHR_mesh_quantization"] + (["EXT_texture_webp"] if has_webp else [])
    textures = [{"extensions": {"EXT_texture_webp": {"source": i}}, "sampler": 0}
                if image["mimeType"] == "image/webp" else {"source": i, "sampler": 0} for i, image in enumerate(images)]
    builder.save(path, {"scene": 0, "scenes": [{"nodes": [0]}], "nodes": [{"mesh": 0, "name": "Agamemnon"}],
                        "meshes": [{"name": "Agamemnon-continuous-surfaces", "primitives": primitives}],
                        "materials": materials, "images": images,
                        "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
                        "textures": textures,
                        "extensionsUsed": extensions, "extensionsRequired": extensions})
    return {"triangles": len(mesh.loop_triangles), "vertices": vertices, "draws": len(primitives),
            "textures": texture_records, "slots": [SLOTS[i] for i in used_slots],
            "bounds": {"min": mins, "max": maxs}, "patchAreas": patch_areas,
            "geometryBytes": sum(v["byteLength"] for v in builder.views if v.get("target")),
            "positionBits": 32, "normalTangentBits": 8,
            "decodedTextureBytes": 3 * ((edge * edge * 16 + 2) // 3)}
