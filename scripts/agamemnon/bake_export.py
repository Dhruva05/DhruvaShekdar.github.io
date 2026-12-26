"""Repeatable A2/A3 source-to-delivery pipeline, run with Blender 4.5.

Example (from repository root, after independent geometry review):
  Blender --background --python scripts/agamemnon/bake_export.py -- \
    --reference-handoff audit-artifacts/agamemnon-realism/source/export/reference-handoff.json

Default output stays outside public/. --publish --geometry-approved explicitly
promotes a reviewed run. --self-test uses a small synthetic surface test, never
the artwork or the runtime fixture. It exercises real Cycles baking and GLB
validation using --public <scratch>/public in agamemnon-asset-check.mjs.
"""

import argparse
from collections import defaultdict
import hashlib
import json
import math
from pathlib import Path
import shutil
import subprocess
import sys
import time
from datetime import datetime, timezone

sys.dont_write_bytecode = True

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from export_glb import SLOTS, file_record, rotate, write_environment, write_mesh
from material_bake import apply_material_finish, bake_atlas, new_image, render_matching_pbr, save_image

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_OUT = ROOT / "audit-artifacts/agamemnon-realism/source/export"
PROFILES = {"compact": {"triangles": 40000, "edge": 512, "bytes": 3 * 1024**2},
            "detailed": {"triangles": 80000, "edge": 1024, "bytes": 6 * 1024**2}}
DELIVERY_LOOK = {"toneMapping": "agx", "exposure": 1, "environmentIntensity": 0.6,
                 "environmentRotationY": 0, "background": "#0b0a08", "shadowMapSize": 1024,
                 "lights": [{"color": "#ffe6c4", "intensity": 2.6, "direction": [0.55, 0.75, 0.62], "castShadow": True},
                            {"color": "#c9d2e2", "intensity": 0.7, "direction": [-0.7, 0.35, 0.45], "castShadow": False},
                            {"color": "#d6dceb", "intensity": 1.1, "direction": [-0.35, 0.6, -0.8], "castShadow": False}]}


def dump(path, value):
    Path(path).write_text(json.dumps(value, indent=2) + "\n")


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def camera_in_gltf(camera, center):
    result = {name: [v-center[a] for a, v in enumerate(rotate(camera[name]))] for name in ("position", "target")}
    result["fovDegrees"] = camera.get("fovDegrees") or math.degrees(2*math.atan(camera.get("sensorHeight", 36)/(2*camera["lens"])))
    return result


def reference_handoff(fitted, measurement, center, render_path, dimensions):
    """Pair measured artwork landmarks with actual frozen-source world points."""
    source_by_id = {entry.get("id", entry.get("name")): entry for entry in fitted["landmarks"]}
    landmarks = []
    for observed in measurement["landmarks"]:
        name = observed["id"]
        if name not in source_by_id:
            raise ValueError(f"Frozen source lacks measured reference landmark {name}")
        if name.startswith("crest"): feature = "crest"
        elif name.startswith(("helmet", "eye-slit")): feature = "helmet-opening"
        elif name.startswith("clasp"): feature = "shoulder-clasp"
        elif name.startswith("chest"): feature = "chest-ornament"
        elif name.startswith("shield"): feature = "shield"
        elif name == "sword-hand": feature = "sword-hand"
        elif name.startswith("blade"): feature = "blade"
        else: feature = "other"
        landmarks.append({"name": name, "feature": feature, "image": observed["uv"],
                          "world": [v-center[a] for a, v in enumerate(rotate(source_by_id[name]["world"]))]})
    canonical = {item["role"]: item for item in measurement["files"]}
    for role in ("poster", "illustration"):
        if sha(ROOT / canonical[role]["path"]) != canonical[role]["sha256"]:
            raise ValueError(f"Canonical {role} bytes differ from the measured reference")
    halftone = measurement["halftone"]
    parameters = halftone["sourceParameters"]
    result = {role: {"url": "/"+canonical[role]["path"].removeprefix("public/"), "sha256": canonical[role]["sha256"]}
              for role in ("poster", "illustration")}
    result.update({"camera": camera_in_gltf(fitted["camera"], center), "landmarks": landmarks,
                   "render": {"path": str(Path(render_path).resolve().relative_to(ROOT)), "sha256": sha(render_path),
                              "width": dimensions["width"], "height": dimensions["height"]},
                   "halftone": {"columns": halftone["columns"], **{name: parameters[name] for name in
                       ("dotScale", "inkFloor", "gamma", "minimumCoverage", "shadow", "highlight", "background")}}})
    return result


def load_frozen_source(path, fitted_path):
    bpy.ops.wm.open_mainfile(filepath=str(path))
    for layer in bpy.context.scene.view_layers:
        layer.material_override = None
    objects = [obj for obj in bpy.context.scene.objects if obj.type == "MESH" and "semantic_part" in obj]
    if not objects:
        raise ValueError("Frozen source contains no semantic sculpt meshes")
    for obj in objects:
        obj.hide_set(False)
    fitted = json.loads(fitted_path.read_text()) if fitted_path else None
    landmarks = {p.get("id", p.get("name")): p["world"] for p in fitted["landmarks"]} if fitted else {}
    return {"objects": objects, "landmarks": landmarks, "fitted": fitted}


def snapshot_inputs(self_test):
    """Capture candidate helpers before importing/building shared sculpt code."""
    directory = Path(__file__).resolve().parent
    paths = set(directory.glob("*.py"))
    paths.add(directory / "export_textures.mjs")
    if not self_test:
        paths.update(ROOT / "public/images/odyssey" / name for name in
                     ("agamemnon-bronze.webp", "agamemnon-bronze-poster-960.webp"))
    return {path.resolve(): sha(path) for path in paths}


def used_source_records(snapshot):
    """Select actual imported local helpers, retaining their pre-build hashes."""
    directory = Path(__file__).resolve().parent
    used = {path for path in snapshot if path.suffix != ".py"}
    for module in list(sys.modules.values()):
        filename = getattr(module, "__file__", None)
        if filename:
            path = Path(filename).resolve()
            if path.parent == directory and path.suffix == ".py":
                used.add(path)
    missing = used - snapshot.keys()
    if missing:
        raise RuntimeError(f"Source helpers appeared after the input snapshot; rerun against stable sources: {sorted(map(str, missing))}")
    records = [{"path": str(path.relative_to(ROOT)), "sha256": snapshot[path]} for path in sorted(used)]
    assert_source_snapshot(records)
    return records


def assert_source_snapshot(records):
    changed = [entry["path"] for entry in records
               if not (ROOT / entry["path"]).is_file() or sha(ROOT / entry["path"]) != entry["sha256"]]
    if changed:
        raise RuntimeError(f"Input source changed during export; no delivery may be published. Rerun after edits settle: {', '.join(changed)}")


def checkpoint_key(input_sources, quality, config, args):
    payload = {"inputs": input_sources, "quality": quality, "config": config,
               "samples": args.samples, "device": args.device}
    return hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()


def load_bake_checkpoint(directory, key):
    path = directory / "bake-checkpoint.json"
    if not path.exists():
        return None
    record = json.loads(path.read_text())
    if record["key"] != key:
        print(f"CACHE {directory.name}: input/configuration changed; rebaking", flush=True)
        return None
    if any(not (directory / item["name"]).is_file() or sha(directory / item["name"]) != item["sha256"]
           for item in record["files"]):
        print(f"CACHE {directory.name}: file hash differs; rebaking", flush=True)
        return None
    with bpy.data.libraries.load(str(directory / "retopology.blend"), link=False) as (available, requested):
        requested.objects = available.objects
    if len(requested.objects) != 1:
        raise ValueError("Bake checkpoint must contain one receiver mesh")
    target = requested.objects[0]
    bpy.context.scene.collection.objects.link(target)
    print(f"CACHE {directory.name}: using verified geometry and encoded bake maps", flush=True)
    return target, {role: directory / name for role, name in record["atlas"].items()}, record["bake"]


def save_bake_checkpoint(directory, key, target, atlas, bake):
    geometry = directory / "retopology.blend"
    bpy.data.libraries.write(str(geometry), {target}, fake_user=True, compress=True)
    files = [geometry, *map(Path, atlas.values())]
    dump(directory / "bake-checkpoint.json", {"key": key, "atlas": {role: Path(path).name for role, path in atlas.items()},
        "bake": bake, "files": [{"name": path.name, "sha256": sha(path)} for path in files]})


def activate(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.hide_set(False)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def evaluate(obj, graph):
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(graph), preserve_all_data_layers=True, depsgraph=graph)
    mesh.transform(obj.matrix_world)
    mesh.update()
    copy = bpy.data.objects.new(f"SOURCE_{obj.name}", mesh)
    bpy.context.scene.collection.objects.link(copy)
    for key in obj.keys():
        copy[key] = obj[key]
    return copy


def join(objects, name):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.hide_set(False)
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    result = bpy.context.object
    result.name = name
    return result


def components(mesh):
    """Same geometric weld tolerance as the browser contract (10 micrometres)."""
    parent = list(range(len(mesh.vertices)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    def union(a, b):
        a, b = find(a), find(b)
        if a != b:
            parent[b] = a

    welded = {}
    for vertex in mesh.vertices:
        key = tuple(round(v * 100000) for v in vertex.co)
        if key in welded:
            union(vertex.index, welded[key])
        else:
            welded[key] = vertex.index
    for edge in mesh.edges:
        union(*edge.vertices)
    groups = defaultdict(list)
    mesh.calc_loop_triangles()
    for tri in mesh.loop_triangles:
        if tri.area > 1e-14:
            groups[find(tri.vertices[0])].append(tri)
    return sorted(groups.values(), key=lambda triangles: min(min(t.vertices) for t in triangles))


def prepare_sources(objects):
    """Snapshot evaluated source and split reduction targets along real parts.

    Each disconnected source component becomes its own durable reveal patch.
    Including relief geometry keeps source-area accounting honest: relief is
    not discarded merely because it can also be represented in a normal map.
    """
    snapshots = []
    patches = []
    region_points = defaultdict(list)
    all_points = []
    began = time.monotonic()
    # One evaluated graph for the immutable source. Rebuilding it after linking
    # each snapshot repeatedly evaluates every high-resolution sculpt modifier.
    graph = bpy.context.evaluated_depsgraph_get()
    for obj in sorted(objects, key=lambda item: item.name):
        if obj.type != "MESH":
            continue
        source = evaluate(obj, graph)
        snapshots.append(source)
        mesh = source.data
        for vertex in mesh.vertices:
            point = rotate(vertex.co)
            all_points.append(point)
            region = obj.get("inspection_region", "")
            if region:
                region_points[region].append(point)
        for component_index, triangles in enumerate(components(mesh)):
            vertices = sorted({i for t in triangles for i in t.vertices})
            remap = {value: i for i, value in enumerate(vertices)}
            slots = []
            for tri in triangles:
                material = mesh.materials[tri.material_index] if mesh.materials else None
                name = material.name.split(".")[0] if material else "armor"
                if name not in SLOTS:
                    raise ValueError(f"{obj.name}: material {name!r} is not a contract slot")
                slots.append(SLOTS.index(name))
            patches.append({"id": len(patches), "name": f"{obj.get('patch_group', obj.name)}:{component_index}",
                            "object": obj.name, "area": sum(t.area for t in triangles),
                            "vertices": [tuple(mesh.vertices[i].co) for i in vertices],
                            "faces": [tuple(remap[i] for i in t.vertices) for t in triangles],
                            "slots": slots, "inferred": bool(obj.get("inferred", False)),
                            "semanticPart": obj.get("semantic_part", obj.name),
                            "sourceRole": obj.get("source_role", "base")})
    if not 16 <= len(patches) <= 4096:
        raise ValueError(f"Source has {len(patches)} connected patches, outside 16–4096")
    bounds = bounds_for(all_points)
    center = [(bounds["min"][a] + bounds["max"][a]) / 2 for a in range(3)]
    # The frozen source file remains intact. Discard authoring objects only from
    # this export scene so every subsequent modifier/UV operator does not walk
    # both the original high sculpt and an evaluated copy.
    bpy.data.batch_remove(objects)
    source = join(snapshots, "BAKE_high_source")
    source.hide_set(True)
    source.hide_render = True
    print(f"PREPARE {len(patches)} patches {sum(len(p['faces']) for p in patches)} triangles in {time.monotonic()-began:.2f}s", flush=True)
    return source, patches, center, bounds, region_points


def bounds_for(points, center=(0, 0, 0)):
    return {"min": [min(p[a] for p in points) - center[a] for a in range(3)],
            "max": [max(p[a] for p in points) - center[a] for a in range(3)]}


def create_target(patches, name, budget, edge):
    began = time.monotonic()
    source_triangles = sum(len(p["faces"]) for p in patches)
    source_area = sum(p["area"] for p in patches)
    ratio = min(1.0, budget / source_triangles)
    objects = []
    for patch in patches:
        mesh = bpy.data.meshes.new(f"LOW_{patch['id']}")
        mesh.from_pydata(patch["vertices"], [], patch["faces"])
        mesh.update()
        slot = mesh.attributes.new("delivery_slot", "INT", "FACE")
        for poly, material in zip(mesh.polygons, patch["slots"]):
            slot.data[poly.index].value = material
            poly.use_smooth = True
        obj = bpy.data.objects.new(mesh.name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        activate(obj)
        min_polys = 4 if budget < 80000 else 10
        if ratio < 1 and len(mesh.polygons) > min_polys:
            original = mesh.copy()
            component_ratio = max(ratio, min(1, min_polys / len(mesh.polygons)))
            while True:
                modifier = obj.modifiers.new("Retain construction silhouette", "DECIMATE")
                modifier.ratio = component_ratio
                modifier.use_collapse_triangulate = True
                bpy.ops.object.modifier_apply(modifier=modifier.name)
                obj.data.calc_loop_triangles()
                area = sum(t.area for t in obj.data.loop_triangles)
                if ((.65*patch["area"] <= area <= 1.5*patch["area"])
                    or abs(area-patch["area"]) <= source_area*.001 or component_ratio >= 1):
                    break
                old = obj.data
                obj.data = original.copy()
                bpy.data.meshes.remove(old)
                component_ratio = min(1, component_ratio*2)
                print(f"AREA RETRY {patch['name']}: reduction ratio {component_ratio:.4f}", flush=True)
            bpy.data.meshes.remove(original)
        # Use a face domain so no triangle straddles a discovery patch. This is
        # assigned after reduction and the writer duplicates only seam vertices.
        patch_attr = obj.data.attributes.new("delivery_patch", "INT", "FACE")
        for item in patch_attr.data:
            item.value = patch["id"]
        if not len(obj.data.polygons):
            raise RuntimeError(f"Reduction erased patch {patch['name']}")
        # Smart-project operates on each construction component separately;
        # its face clustering is costly on the entire six-figure triangle mesh.
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.01,
                                 area_weight=0.2, correct_aspect=True, scale_to_bounds=True)
        bpy.ops.object.mode_set(mode="OBJECT")
        obj.data.uv_layers.active.name = "UVMap"
        objects.append(obj)
    reduced_at = time.monotonic()
    target = join(objects, name)
    activate(target)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    # A single packing operation across every material yields one atlas. Convex
    # packing and rotation avoid wasting most texels on slender relief islands.
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method="FRACTION",
                            margin=2 / edge, shape_method="CONVEX")
    bpy.ops.object.mode_set(mode="OBJECT")
    target.data.uv_layers.active.name = "UVMap"
    max_triangles = 60000 if budget < 60000 else 120000
    if len(target.data.loop_triangles) > max_triangles:
        raise ValueError(f"{name} has {len(target.data.loop_triangles)} triangles; exceeds {max_triangles}")
    target["reductionAndUnwrapSeconds"] = reduced_at - began
    target["atlasPackingSeconds"] = time.monotonic() - reduced_at
    print(f"TARGET {name}: reduction/unwrap {reduced_at-began:.2f}s, packing {time.monotonic()-reduced_at:.2f}s", flush=True)
    return target


def self_test_source():
    """Sixteen non-identical subdivided and displaced test surfaces."""
    materials = {}
    for index, name in enumerate(SLOTS):
        material = bpy.data.materials.new(name)
        material.use_nodes = True
        shader = material.node_tree.nodes.get("Principled BSDF")
        shader.inputs["Base Color"].default_value = (0.12 + index * 0.025, 0.055, 0.025, 1)
        shader.inputs["Metallic"].default_value = 0.8 if index in (0, 1, 5) else 0
        shader.inputs["Roughness"].default_value = 0.3 + index * 0.07
        materials[name] = material
    objects = []
    for i in range(16):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=0.18,
                                           location=((i % 4 - 1.5) * 0.39, 0, (i // 4) * 0.42))
        obj = bpy.context.object
        obj.name = f"pipeline-test-{i:02d}"
        obj.data.materials.append(materials[SLOTS[i % 8]])
        for polygon in obj.data.polygons:
            polygon.use_smooth = True
        sub = obj.modifiers.new("Test high frequency source", "SUBSURF")
        sub.levels = 1
        noise = bpy.data.textures.new(f"source-detail-{i}", type="CLOUDS")
        noise.noise_scale = 0.045
        displacement = obj.modifiers.new("Geometric relief to bake", "DISPLACE")
        displacement.texture = noise
        displacement.strength = 0.006
        obj["semantic_part"] = obj.name
        obj["patch_group"] = obj.name
        obj["inspection_region"] = ("helmet", "swordHand", "shield")[i % 3]
        obj["inferred"] = True
        objects.append(obj)
    return {"objects": objects, "materials": materials, "landmarks": {}}


def build_manifest(profiles, patches, bounds, regions, output, reference, args, input_sources):
    names = sorted(set(slot for profile in profiles.values() for slot in profile.pop("slots")))
    manifest = {
        "schema": "agamemnon-asset-manifest", "version": 1,
        "status": "fixture" if args.self_test else "delivery",
        "label": "Export pipeline synthetic bake test" if args.self_test else "Agamemnon, artwork reconstruction",
        "frame": {"up": "+Y", "front": "+Z", "units": "metre"},
        "bounds": bounds, "ground": {"y": bounds["min"][1]}, "regions": regions,
        "camera": {"fovDegrees": 36, "azimuth": 0.18, "polar": 1.36, "minPolar": 0.3,
                   "maxPolar": 1.51, "zoom": {"min": 0.5, "max": 1.8}},
        "materials": [{"slot": name, "alphaMode": "OPAQUE", "doubleSided": False} for name in names],
        "reveal": {"attribute": "_PATCH_ID", "totalArea": sum(p["area"] for p in patches),
                   "patches": {"areas": [p["area"] for p in patches], "names": [p["name"] for p in patches]}},
        "profiles": profiles, "environments": {}, "posters": [],
        "lookDevelopment": DELIVERY_LOOK,
        "provenance": {"kind": "temporary-fixture" if args.self_test else "original-sculpt",
                       "authors": ["OpenAI GPT-6 Astra via Blender Python"],
                       "license": "Original reconstruction authored for the portfolio owner",
                       "adaptationRights": "User-directed reconstruction of user-selected generated reference artwork",
                       # Canonical public images are pinned in reference; this
                       # list is exclusively editable/offline authoring inputs.
                       "sourceFiles": [entry for entry in input_sources if not entry["path"].startswith("public/")],
                       "tools": [{"name": "Blender", "version": bpy.app.version_string}], "createdAt": datetime.now(timezone.utc).date().isoformat()},
    }
    if reference:
        manifest["reference"] = reference
        camera = reference["camera"]
        delta = [camera["position"][a]-camera["target"][a] for a in range(3)]
        manifest["camera"].update({"fovDegrees": max(20.0, min(60.0, camera["fovDegrees"])), "azimuth": math.atan2(delta[0], delta[2]),
                                   "polar": math.acos(delta[1]/math.sqrt(sum(v*v for v in delta)))})
    if args.self_test:
        manifest["provenance"]["notice"] = "Synthetic bake-pipeline test only; not the Agamemnon sculpture or a visual acceptance artifact."
    return manifest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--prepare-only", action="store_true", help="Evaluate source/patches and save source snapshot; no bake")
    parser.add_argument("--retopology-only", action="store_true", help="Draft geometry and atlas budget preflight; no material bake")
    parser.add_argument("--geometry-contract", action="store_true", help="Check retopology GLBs with explicitly unbaked 4px diagnostic maps")
    parser.add_argument("--reference-handoff", type=Path, help="JSON: complete contract reference, using recentered glTF coordinates")
    parser.add_argument("--source-blend", type=Path, help="Reviewed frozen sculpt; avoids rebuilding mutable authoring scripts")
    parser.add_argument("--fitted-reference", type=Path, help="Frozen Blender-space fitted camera and world landmarks JSON")
    parser.add_argument("--reference-measurements", type=Path, default=ROOT / "audit-artifacts/agamemnon-realism/source/reference/reference.json")
    parser.add_argument("--render-width", type=int, default=640)
    parser.add_argument("--render-samples", type=int, default=32)
    parser.add_argument("--render-diagnostics", action="store_true", help="Also exercise matching PBR rendering in the synthetic test")
    parser.add_argument("--resume", action="store_true", help="Reuse baked profiles only when geometry, source/configuration and file hashes match")
    parser.add_argument("--samples", type=int, default=24)
    parser.add_argument("--device", choices=("AUTO", "CPU", "METAL"), default="AUTO")
    parser.add_argument("--publish", action="store_true")
    parser.add_argument("--geometry-approved", action="store_true", help="Coordinator records that independent A1/R1 geometry review passed")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    if args.retopology_only:
        args.prepare_only = True
    if args.geometry_contract and not args.retopology_only:
        parser.error("--geometry-contract requires --retopology-only")
    if args.source_blend and args.self_test:
        parser.error("--source-blend and --self-test are mutually exclusive")
    has_reference = args.reference_handoff or args.fitted_reference
    if args.publish and (args.self_test or not args.geometry_approved or not has_reference):
        parser.error("Publishing requires reviewed geometry and a reference handoff; synthetic tests cannot publish")
    if not args.self_test and args.geometry_approved and not args.prepare_only and not has_reference:
        parser.error("A delivery bake requires the fitted reference camera/render/landmark handoff")
    args.output = args.output.resolve()
    public_root = (ROOT / "public").resolve()
    if args.output == public_root or public_root in args.output.parents:
        parser.error("Source/bake output must stay outside public; use --publish for compact delivery files")
    input_snapshot = snapshot_inputs(args.self_test)
    frozen_paths = []
    if args.source_blend:
        args.source_blend = args.source_blend.resolve()
        frozen_paths = [args.source_blend, *sorted((args.source_blend.parent / "authoring-snapshot").glob("*.py"))]
        packet_path = args.source_blend.parent / "packet-manifest.json"
        if packet_path.exists():
            packet = json.loads(packet_path.read_text())
            for path in frozen_paths:
                expected = next((item for item in packet["files"] if (ROOT / item["path"]).resolve() == path), None)
                if expected and sha(path) != expected["sha256"]:
                    raise ValueError(f"Frozen source no longer matches its packet: {path}")
            frozen_paths.append(packet_path)
    for path in (args.fitted_reference, args.reference_handoff,
                 args.reference_measurements if args.fitted_reference else None):
        if path:
            frozen_paths.append(path.resolve())
    for path in frozen_paths:
        input_snapshot[path] = sha(path)
    args.output.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    start = time.monotonic()
    if args.self_test:
        result = self_test_source()
    elif args.source_blend:
        result = load_frozen_source(args.source_blend, args.fitted_reference)
    else:
        from sculpt import build_sculpt
        result = build_sculpt(str(args.output), detail="master")
    input_sources = used_source_records(input_snapshot)
    recorded = {entry["path"] for entry in input_sources}
    for path in frozen_paths:
        relative = str(path.relative_to(ROOT))
        if relative not in recorded:
            input_sources.append({"path": relative, "sha256": input_snapshot[path]})
            recorded.add(relative)
    assert_source_snapshot(input_sources)
    prepare_started = time.monotonic()
    source, patches, center, original_bounds, region_points = prepare_sources(result["objects"])
    bounds = {key: [value[a] - center[a] for a in range(3)] for key, value in original_bounds.items()}
    regions = {name: bounds_for(points, center) for name, points in region_points.items()
               if name in ("helmet", "swordHand", "shield", "shieldHand", "cloak")}
    record = {"sourceTriangles": sum(len(p["faces"]) for p in patches), "patchCount": len(patches),
              "sourceArea": sum(p["area"] for p in patches), "gltfCenterBeforeRecentering": center,
              "bounds": bounds, "regions": regions,
              "landmarks": {name: [v - center[a] for a, v in enumerate(rotate(position))] for name, position in result.get("landmarks", {}).items()},
              "patches": [{k: v for k, v in p.items() if k not in ("vertices", "faces", "slots")} for p in patches],
              "profiles": {}, "selfTest": args.self_test, "inputSourceFiles": input_sources,
              "prepareSeconds": time.monotonic()-prepare_started}
    assert_source_snapshot(input_sources)
    dump(args.output / "source-metadata.json", record)
    bpy.ops.wm.save_as_mainfile(filepath=str(args.output / "evaluated-source.blend"))
    if args.retopology_only:
        geometry_profiles = {}
        if args.geometry_contract:
            diagnostic_dir = args.output / "geometry-contract"
            diagnostic_public = diagnostic_dir / "public/agamemnon"
            diagnostic_public.mkdir(parents=True, exist_ok=True)
            diagnostic_atlas = {}
            for name, color in (("baseColor", (.25, .25, .25, 1)), ("normal", (.5, .5, 1, 1)), ("orm", (1, .5, 0, 1))):
                image = new_image(name, 4, "sRGB" if name == "baseColor" else "Non-Color", color)
                diagnostic_atlas[name] = diagnostic_dir / f"unbaked-{name}.png"
                save_image(image, diagnostic_atlas[name])
                bpy.data.images.remove(image)
        for quality, config in PROFILES.items():
            target = create_target(patches, f"LOW_{quality}", config["triangles"], config["edge"])
            mesh = target.data
            mesh.calc_loop_triangles()
            delivered_area = sum(t.area for t in mesh.loop_triangles)
            delivered_bounds = bounds_for([rotate(v.co) for v in mesh.vertices], center)
            record["profiles"][quality] = {"triangles": len(mesh.loop_triangles), "verticesBeforeUvSplits": len(mesh.vertices),
                "reductionAndUnwrapSeconds": target["reductionAndUnwrapSeconds"], "atlasPackingSeconds": target["atlasPackingSeconds"],
                "deliveredArea": delivered_area, "sourceAreaRelativeError": delivered_area / record["sourceArea"] - 1,
                "bounds": delivered_bounds,
                "maxBoundsErrorMetres": max(abs(delivered_bounds[k][a] - bounds[k][a]) for k in bounds for a in range(3))}
            if args.geometry_contract:
                path = diagnostic_public / f"unbaked-{quality}.glb"
                info = write_mesh(target, center, diagnostic_atlas, 4, path)
                geometry_profiles[quality] = {"glb": file_record(path, f"/agamemnon/{path.name}"),
                    **{key: info[key] for key in ("triangles", "vertices", "draws", "textures", "slots")}, "environment": None}
            bpy.data.objects.remove(target, do_unlink=True)
        if args.geometry_contract:
            fixture_args = argparse.Namespace(self_test=True)
            diagnostic_manifest = build_manifest(geometry_profiles, patches, bounds, regions, diagnostic_public, None, fixture_args, input_sources)
            diagnostic_manifest["label"] = "Unbaked frozen-source geometry contract diagnostic"
            diagnostic_manifest["provenance"]["notice"] = "Geometry and UV contract only; placeholder maps are not a material delivery or visual acceptance evidence."
            dump(diagnostic_public / "manifest.json", diagnostic_manifest)
            check = subprocess.run(["node", str(ROOT / "scripts/agamemnon-asset-check.mjs"), "--manifest",
                str(diagnostic_public / "manifest.json"), "--public", str(diagnostic_public.parent)], cwd=ROOT, capture_output=True, text=True)
            (diagnostic_dir / "delivery-check.json").write_text(check.stdout)
            record["geometryContractPassed"] = check.returncode == 0
            if check.returncode:
                dump(args.output / "retopology-preflight.json", record)
                raise RuntimeError(f"Unbaked geometry contract failed:\n{check.stdout}\n{check.stderr}")
        assert_source_snapshot(input_sources)
        dump(args.output / "retopology-preflight.json", record)
    if args.prepare_only:
        print("PREPARED source-metadata.json and evaluated-source.blend", flush=True)
        return
    if not args.self_test and not args.geometry_approved:
        raise RuntimeError("Prepared source; final A2 bake waits for coordinator's --geometry-approved after R1")
    assert_source_snapshot(input_sources)
    record["materialFinish"] = apply_material_finish(source)
    bpy.ops.wm.save_as_mainfile(filepath=str(args.output / "bake-source.blend"))
    reference = json.loads(args.reference_handoff.read_text()) if args.reference_handoff else None
    if reference:
        render = ROOT / reference["render"]["path"]
        if sha(render) != reference["render"]["sha256"]:
            raise ValueError("Reference render hash differs from the handoff")
        image = bpy.data.images.load(str(render), check_existing=False)
        if list(image.size) != [reference["render"]["width"], reference["render"]["height"]]:
            raise ValueError("Reference render dimensions differ from the handoff")
        bpy.data.images.remove(image)
        for key in ("poster", "illustration"):
            if sha(ROOT / "public" / reference[key]["url"].lstrip("/")) != reference[key]["sha256"]:
                raise ValueError(f"Canonical {key} hash differs from the handoff")
    delivered = args.output / "public/agamemnon"
    delivered.mkdir(parents=True, exist_ok=True)
    environment = write_environment(delivered / "restrained-studio.hdr")
    fitted = json.loads(args.fitted_reference.read_text()) if args.fitted_reference else None
    render_camera = camera_in_gltf(fitted["camera"], center) if fitted else reference["camera"] if reference else None
    if args.self_test and args.render_diagnostics:
        render_camera = {"position": [0, 0.3, 4.4], "target": [0, 0, 0], "fovDegrees": 36}
    if render_camera:
        record["sourcePbrRender"] = render_matching_pbr(source, render_camera, center,
            delivered / "restrained-studio.hdr", DELIVERY_LOOK, args.output / "pbr-source-reference.png",
            width=args.render_width, samples=args.render_samples, device=args.device)
    source.hide_set(True)
    source.hide_render = True
    profiles = {}
    for quality, config in PROFILES.items():
        edge = 128 if args.self_test else config["edge"]
        budget = 3000 if args.self_test else config["triangles"]
        checkpoint = checkpoint_key(input_sources, quality, {"edge": edge, "triangles": budget}, args)
        cached = load_bake_checkpoint(args.output / quality, checkpoint) if args.resume else None
        if cached:
            target, atlas, bake_stats = cached
        else:
            target = create_target(patches, f"LOW_{quality}", budget, edge)
            atlas, bake_stats = bake_atlas(source, target, edge, args.output / quality, samples=args.samples, device=args.device)
            encoding = subprocess.run(["node", str(ROOT / "scripts/agamemnon/export_textures.mjs"), str(args.output / quality)],
                                      cwd=ROOT, capture_output=True, text=True, check=True)
            atlas = json.loads(encoding.stdout)
            assert_source_snapshot(input_sources)
            save_bake_checkpoint(args.output / quality, checkpoint, target, atlas, bake_stats)
        target_timings = {key: target[key] for key in ("reductionAndUnwrapSeconds", "atlasPackingSeconds")}
        path = delivered / f"agamemnon-{quality}.glb"
        info = write_mesh(target, center, atlas, edge, path)
        record["profiles"][quality] = {**info, **target_timings, "bake": bake_stats, "glb": file_record(path, f"/agamemnon/{path.name}")}
        record["profiles"][quality]["transferBytes"] = path.stat().st_size + environment["bytes"]
        record["profiles"][quality]["sourceAreaRelativeError"] = sum(info["patchAreas"].values()) / record["sourceArea"] - 1
        if path.stat().st_size + environment["bytes"] > config["bytes"]:
            raise RuntimeError(f"{quality}: {path.stat().st_size} encoded bytes exceeds {config['bytes']}")
        profiles[quality] = {"glb": file_record(path, f"/agamemnon/{path.name}"), "triangles": info["triangles"],
                             "vertices": info["vertices"], "draws": info["draws"], "textures": info["textures"],
                             "environment": "studio", "slots": info["slots"]}
        if render_camera:
            render_path = args.output / f"pbr-{quality}-reference.png"
            render_info = render_matching_pbr(target, render_camera, center, delivered / "restrained-studio.hdr",
                DELIVERY_LOOK, render_path, atlas=atlas, width=args.render_width,
                samples=args.render_samples, device=args.device)
            record["profiles"][quality]["pbrRender"] = render_info
            if quality == "detailed" and fitted:
                reference = reference_handoff(fitted, json.loads(args.reference_measurements.read_text()),
                                               center, render_path, render_info)
                dump(args.output / "reference-handoff.json", reference)
        bpy.data.objects.remove(target, do_unlink=True)
        source.hide_set(True)
        source.hide_render = True
        dump(args.output / "export-progress.json", {"status": "profile checkpoints; final contract validation pending", **record})
    record["elapsedSeconds"] = round(time.monotonic() - start, 3)
    assert_source_snapshot(input_sources)
    if profiles:
        profile_bounds = [p["bounds"] for p in record["profiles"].values() if "bounds" in p]
        if profile_bounds:
            half = [(min((abs(b["min"][a]) + abs(b["max"][a])) / 2 for b in profile_bounds) + max((abs(b["min"][a]) + abs(b["max"][a])) / 2 for b in profile_bounds)) / 2 for a in range(3)]
            bounds = {"min": [-h for h in half], "max": list(half)}
    manifest = build_manifest(profiles, patches, bounds, regions, delivered, reference, args, input_sources)
    manifest["environments"]["studio"] = environment
    record["environment"] = environment
    dump(delivered / "manifest.json", manifest)
    dump(args.output / "export-report.json", record)
    validation = subprocess.run(["node", str(ROOT / "scripts/agamemnon-asset-check.mjs"), "--manifest",
                                 str(delivered / "manifest.json"), "--public", str(delivered.parent)],
                                cwd=ROOT, capture_output=True, text=True)
    (args.output / "delivery-check.json").write_text(validation.stdout)
    if validation.returncode:
        raise RuntimeError(f"Delivery contract failed; nothing published:\n{validation.stdout}\n{validation.stderr}")
    if args.publish:
        assert_source_snapshot(input_sources)
        destination = ROOT / "public/agamemnon"
        destination.mkdir(parents=True, exist_ok=True)
        for path in delivered.iterdir():
            if path.suffix in (".glb", ".hdr") or path.name == "manifest.json":
                shutil.copy2(path, destination / path.name)
    print(f"EXPORTED {delivered}; run node scripts/agamemnon-asset-check.mjs --manifest {delivered / 'manifest.json'} --public {delivered.parent}", flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        import traceback
        traceback.print_exc()
        sys.exit(1)
