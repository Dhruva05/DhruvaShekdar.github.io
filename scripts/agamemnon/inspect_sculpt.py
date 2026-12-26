"""Render source detail evidence from a frozen .blend; does not edit geometry.

Blender --background frozen.blend --python scripts/agamemnon/inspect_sculpt.py --
  --out audit-artifacts/agamemnon-realism/source/sculpt/detail-revision
The full scene stays visible, so occlusion/attachment failures remain observable.
"""
import argparse
import hashlib
import json
from pathlib import Path
import sys

import bpy
from mathutils import Vector

sys.dont_write_bytecode = True


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    public = Path("public").resolve()
    if args.out.resolve() == public or public in args.out.resolve().parents:
        raise ValueError("Source inspection evidence belongs outside public")
    args.out.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    camera = scene.camera
    camera.data.type = "PERSP"
    camera.data.sensor_fit = "VERTICAL"
    camera.data.sensor_height = 36
    camera.data.lens = 65
    scene.render.resolution_x = 800
    scene.render.resolution_y = 800
    scene.render.resolution_percentage = 100
    source = Path(bpy.data.filepath)
    report = {"source": str(source), "sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
              "scenePolicy": "Full scene visible; no geometry or material changes", "views": []}
    views = [
        ("helmet-front", "region", "helmet", (1, -3, 0.2)),
        ("helmet-side", "region", "helmet", (3, -1, 0.2)),
        ("sword-hand-front", "region", "swordHand", (-1, -3, 0.6)),
        ("sword-hand-reverse", "region", "swordHand", (-1, 3, 0.5)),
        ("shield-grip-reverse", "region", "shieldHand", (0.15, 3, 1.4)),
        ("feet-front", "part", "feet", (0.5, -3, 1.2)),
    ]
    for name, key, value, direction in views:
        objects = [o for o in scene.objects if o.type == "MESH" and
                   o.get("inspection_region" if key == "region" else "semantic_part") == value]
        if not objects:
            report["views"].append({"name": name, "missing": value})
            continue
        points = [o.matrix_world @ Vector(corner) for o in objects for corner in o.bound_box]
        low = Vector(tuple(min(p[a] for p in points) for a in range(3)))
        high = Vector(tuple(max(p[a] for p in points) for a in range(3)))
        target = (low + high) * 0.5
        size = max((high - low).length, 0.08)
        fit_distance = size * 2.6
        distance = max(fit_distance, 1.3)
        # Move outside the body for small regions; preserve the framing with a
        # longer lens rather than placing the inspection camera inside a mesh.
        camera.data.lens = 65 * distance / fit_distance
        camera.location = target + Vector(direction).normalized() * distance
        camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
        bpy.context.view_layer.update()
        scene.render.filepath = str((args.out / f"{name}.png").resolve())
        bpy.ops.render.render(write_still=True)
        report["views"].append({"name": name, "objects": [o.name for o in objects],
                                "bounds": {"min": list(low), "max": list(high)},
                                "camera": {"position": list(camera.location), "target": list(target), "lens": camera.data.lens},
                                "width": 800, "height": 800})
    (args.out / "report.json").write_text(json.dumps(report, indent=2) + "\n")
    print(f"Source detail evidence: {args.out}", flush=True)


if __name__ == "__main__":
    main()
