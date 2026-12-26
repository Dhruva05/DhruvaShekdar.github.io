"""Bounded reference-camera fit; changes camera only, never sculpture geometry.

Blender --background source.blend --python sculpt_camera_fit.py --
  --landmarks landmarks-reference.json --out camera-fit-directory [--render]
Coordinates are Blender metres. Target Y is fixed; verticals stay upright so the
result is representable by the browser's position/target camera contract.
"""
import argparse
import json
import math
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

sys.dont_write_bytecode = True


def fit_camera(camera, world_points, reference, target, max_iterations=100):
    """Return fit report, leaving camera at the lowest measured error pose."""
    picks = [p for p in reference["landmarks"] if p["id"] in world_points]
    if len(picks) < 7:
        raise ValueError("At least seven matched semantic landmarks are needed")
    scene = bpy.context.scene
    width = scene.render.resolution_x
    height = scene.render.resolution_y
    diagonal = math.hypot(width, height)
    scale = np.array([width / diagonal, height / diagonal])
    expected = np.array([p["uv"] for p in picks])
    target_y = target[1]
    original_distance = (camera.location - Vector(target)).length
    initial = np.array([*camera.location, target[0], target[2], math.log(camera.data.lens)])
    # Keep a front-facing long-lens camera; allow reframing but not a pose flip.
    lower = np.array([-8, -15, -2, -2, -1, math.log(35)])
    upper = np.array([8, -0.5, 7, 2, 4, math.log(120)])
    # A0 names image extrema, not the shield's local-axis quadrature points.
    # Recover those correspondences from actual evaluated rim vertices as the
    # camera moves, instead of treating a different surface point as the target.
    rim_points = None
    rim = bpy.data.objects.get("shield_rim_0")
    if rim:
        evaluated = rim.evaluated_get(bpy.context.evaluated_depsgraph_get())
        mesh = evaluated.to_mesh()
        rim_points = np.array([list(evaluated.matrix_world @ vertex.co) + [1] for vertex in mesh.vertices])
        evaluated.to_mesh_clear()
    extremes = {"shield-image-left": (0, False), "shield-image-right": (0, True),
                "shield-top": (1, False), "shield-bottom": (1, True)}

    def apply(parameters):
        camera.location = parameters[:3].tolist()
        aim = Vector((parameters[3], target_y, parameters[4]))
        camera.rotation_euler = (aim - camera.location).to_track_quat("-Z", "Y").to_euler()
        camera.data.lens = math.exp(parameters[5])
        bpy.context.view_layer.update()

    def project():
        projected = np.array([tuple(world_to_camera_view(scene, camera, Vector(world_points[p["id"]]))) for p in picks])
        uv = np.column_stack((projected[:, 0], 1 - projected[:, 1]))
        selected_world = dict(world_points)
        if rim_points is not None:
            projection = camera.calc_matrix_camera(bpy.context.evaluated_depsgraph_get(), x=width, y=height)
            matrix = np.array(projection @ camera.matrix_world.inverted())
            clip = rim_points @ matrix.T
            normalized = clip[:, :2] / clip[:, 3, None]
            rim_uv = np.column_stack(((normalized[:, 0] + 1) / 2, (1 - normalized[:, 1]) / 2))
            for row, point in enumerate(picks):
                if point["id"] not in extremes:
                    continue
                axis, maximum = extremes[point["id"]]
                index = int(np.argmax(rim_uv[:, axis]) if maximum else np.argmin(rim_uv[:, axis]))
                uv[row] = rim_uv[index]
                selected_world[point["id"]] = rim_points[index, :3].tolist()
        return projected, uv, selected_world

    def residual(parameters):
        apply(parameters)
        projected, uv, _ = project()
        errors = ((uv - expected) * scale).reshape(-1)
        if np.any(projected[:, 2] <= 0):
            errors += 10
        return errors

    current = np.clip(initial, lower, upper)
    errors = residual(current)
    initial_rms = float(np.sqrt(np.mean(errors.reshape(-1, 2) ** 2) * 2))
    damping = 0.001
    history = []
    for iteration in range(max_iterations):
        jacobian = np.empty((len(errors), len(current)))
        for column in range(len(current)):
            step = 0.0001 if column < 5 else 0.00005
            shifted = current.copy()
            shifted[column] += step
            jacobian[:, column] = (residual(shifted) - errors) / step
        hessian = jacobian.T @ jacobian
        regularizer = np.diag(np.maximum(np.diag(hessian), 0.000001))
        delta = np.linalg.solve(hessian + damping * regularizer, -(jacobian.T @ errors))
        candidate = np.clip(current + delta, lower, upper)
        candidate_errors = residual(candidate)
        old_cost = float(errors @ errors)
        new_cost = float(candidate_errors @ candidate_errors)
        accepted = new_cost < old_cost
        history.append({"iteration": iteration, "rmsDiagonal": math.sqrt((new_cost if accepted else old_cost) / len(picks)), "accepted": accepted})
        if accepted:
            current, errors = candidate, candidate_errors
            damping = max(0.0000001, damping / 3)
            if old_cost - new_cost < 1e-12:
                break
        else:
            damping = min(1e10, damping * 8)
            if damping >= 1e10:
                break
    apply(current)
    final_target = [float(current[3]), target_y, float(current[4])]
    output = []
    _, projected_uv, selected_world = project()
    for index, point in enumerate(picks):
        world = selected_world[point["id"]]
        uv = projected_uv[index].tolist()
        error = math.hypot((uv[0] - point["uv"][0]) * width, (uv[1] - point["uv"][1]) * height) / diagonal
        output.append({"id": point["id"], "uv": uv, "expected": point["uv"], "world": list(world), "errorDiagonal": error,
                       "correspondence": "Evaluated shield rim image extreme" if rim_points is not None and point["id"] in extremes else "Authored feature anchor"})
    projection = camera.calc_matrix_camera(bpy.context.evaluated_depsgraph_get(), x=width, y=height)
    return {
        "status": "Numeric camera proposal; geometry and visual acceptance remain separate",
        "method": "Finite-difference Levenberg-Marquardt, equal landmark weights, upright camera, bounded lens 35–120mm",
        "initialRmsDiagonal": initial_rms,
        "rmsDiagonal": math.sqrt(sum(p["errorDiagonal"] ** 2 for p in output) / len(output)),
        "maximumDiagonal": max(p["errorDiagonal"] for p in output),
        "initialDistance": original_distance,
        "camera": {"position": list(camera.location), "target": final_target, "lens": camera.data.lens,
                   "sensorFit": camera.data.sensor_fit, "sensorWidth": camera.data.sensor_width, "sensorHeight": camera.data.sensor_height,
                   "fovDegrees": math.degrees(2 * math.atan(1 / projection[1][1]))},
        "landmarks": output, "iterations": history,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--landmarks", type=Path, required=True)
    parser.add_argument("--reference", type=Path, default=Path("audit-artifacts/agamemnon-realism/source/reference/reference.json"))
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--render", action="store_true")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    if args.out.resolve() == Path("public").resolve() or Path("public").resolve() in args.out.resolve().parents:
        raise ValueError("Source camera evidence must stay outside public")
    source = json.loads(args.landmarks.read_text())
    reference = json.loads(args.reference.read_text())
    points = {p["id"]: p["world"] for p in source["landmarks"]}
    report = fit_camera(bpy.context.scene.camera, points, reference, source["camera"]["target"])
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "landmarks-reference.json").write_text(json.dumps(report, indent=2) + "\n")
    bpy.ops.wm.save_as_mainfile(filepath=str((args.out / "fitted-camera.blend").resolve()))
    if args.render:
        bpy.context.scene.render.filepath = str((args.out / "clay-reference.png").resolve())
        bpy.ops.render.render(write_still=True)
        scene = bpy.context.scene
        mask_material = bpy.data.materials.new("Camera fit silhouette diagnostic")
        mask_material.use_nodes = True
        nodes = mask_material.node_tree.nodes
        nodes.clear()
        emission = nodes.new("ShaderNodeEmission")
        emission.inputs["Color"].default_value = (1, 1, 1, 1)
        output = nodes.new("ShaderNodeOutputMaterial")
        mask_material.node_tree.links.new(emission.outputs[0], output.inputs["Surface"])
        scene.view_layers[0].material_override = mask_material
        scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0
        scene.render.film_transparent = False
        scene.view_settings.view_transform = "Standard"
        scene.view_settings.exposure = 0
        scene.render.filepath = str((args.out / "silhouette-reference.png").resolve())
        bpy.ops.render.render(write_still=True)
    print(json.dumps({"camera": report["camera"], "initialRmsDiagonal": report["initialRmsDiagonal"], "rmsDiagonal": report["rmsDiagonal"]}), flush=True)


if __name__ == "__main__":
    main()
