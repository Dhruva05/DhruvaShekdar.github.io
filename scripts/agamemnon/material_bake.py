"""Cycles selected-to-active surface transfer for the Agamemnon export.

Run via bake_export.py inside Blender. All source materials are copied before
channel overrides; authoring nodes and source meshes remain untouched.
"""

from pathlib import Path
import time
import math

import bpy
import numpy as np
from mathutils import Vector


def render_matching_pbr(obj, camera_record, center_gltf, environment_path, look, output_path,
                        *, atlas=None, width=640, samples=32, device="AUTO"):
    """Render source or delivered atlas inputs with the recorded camera/look.

    The scene stays in Blender world space. Camera and light vectors supplied in
    glTF space are inverse-rotated here; the recenter offset is added back. The
    atlas diagnostic reads the exact encoded images embedded by the GLB writer.
    Blender AgX and the browser AgX still require rendered cross-engine review.
    """
    configure_cycles(samples, device)
    scene = bpy.context.scene
    scene.cycles.use_denoising = True
    scene.cycles.diffuse_bounces = 0
    scene.cycles.glossy_bounces = 1
    for layer in scene.view_layers:
        layer.material_override = None
    for other in scene.objects:
        if other.type == "MESH":
            other.hide_render = other != obj
    obj.hide_render = False
    obj.hide_set(False)
    for light in [o for o in scene.objects if o.type == "LIGHT"]:
        bpy.data.objects.remove(light, do_unlink=True)
    def blender_vector(point):
        return Vector((point[0], -point[2], point[1]))
    def position(point):
        return blender_vector([point[i] + center_gltf[i] for i in range(3)])
    def linear(hex_color):
        values = [int(hex_color[i:i+2], 16)/255 for i in (1, 3, 5)]
        return [v/12.92 if v <= .04045 else ((v+.055)/1.055)**2.4 for v in values]
    for index, light in enumerate(look["lights"]):
        data = bpy.data.lights.new(f"Delivery directional {index}", "SUN")
        data.energy = light["intensity"]
        data.color = linear(light["color"])
        data.angle = 0.04 if light["castShadow"] else 0.1
        data.use_shadow = light["castShadow"]
        node = bpy.data.objects.new(data.name, data)
        scene.collection.objects.link(node)
        node.rotation_euler = (-blender_vector(light["direction"])).to_track_quat("-Z", "Y").to_euler()
    world = scene.world or bpy.data.worlds.new("Delivery environment")
    scene.world = world
    world.use_nodes = True
    nodes, links = world.node_tree.nodes, world.node_tree.links
    nodes.clear()
    output = nodes.new("ShaderNodeOutputWorld")
    texture = nodes.new("ShaderNodeTexEnvironment")
    texture.image = bpy.data.images.load(str(environment_path), check_existing=True)
    texture.image.colorspace_settings.name = "Linear Rec.709"
    coordinates = nodes.new("ShaderNodeTexCoord")
    mapping = nodes.new("ShaderNodeMapping")
    # Equirectangular longitude in Blender advances from +X toward +Y. This
    # rotation aligns the authored environment to the glTF +Y-up scene.
    mapping.inputs["Rotation"].default_value[2] = look["environmentRotationY"]
    links.new(coordinates.outputs["Generated"], mapping.inputs["Vector"])
    links.new(mapping.outputs["Vector"], texture.inputs["Vector"])
    environment = nodes.new("ShaderNodeBackground")
    environment.inputs["Strength"].default_value = look["environmentIntensity"]
    links.new(texture.outputs["Color"], environment.inputs["Color"])
    background = nodes.new("ShaderNodeBackground")
    background.inputs["Color"].default_value = (*linear(look["background"]), 1)
    ray = nodes.new("ShaderNodeLightPath")
    mix = nodes.new("ShaderNodeMixShader")
    links.new(ray.outputs["Is Camera Ray"], mix.inputs[0])
    links.new(environment.outputs[0], mix.inputs[1])
    links.new(background.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], output.inputs[0])
    camera_data = bpy.data.cameras.new("Delivery reference camera")
    camera = bpy.data.objects.new(camera_data.name, camera_data)
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera_data.sensor_fit = "VERTICAL"
    camera_data.sensor_height = 36
    camera_data.lens = 36/(2*math.tan(math.radians(camera_record["fovDegrees"])/2))
    camera.location = position(camera_record["position"])
    camera.rotation_euler = (position(camera_record["target"])-camera.location).to_track_quat("-Z", "Y").to_euler()
    if atlas:
        material = bpy.data.materials.new("Exact delivered atlas diagnostic")
        material.use_nodes = True
        nodes, links = material.node_tree.nodes, material.node_tree.links
        shader = nodes.get("Principled BSDF")
        images = {}
        for name, path in atlas.items():
            image = nodes.new("ShaderNodeTexImage")
            image.image = bpy.data.images.load(str(path), check_existing=True)
            image.image.colorspace_settings.name = "sRGB" if name == "baseColor" else "Non-Color"
            images[name] = image
        links.new(images["baseColor"].outputs["Color"], shader.inputs["Base Color"])
        split = nodes.new("ShaderNodeSeparateColor")
        links.new(images["orm"].outputs["Color"], split.inputs["Color"])
        links.new(split.outputs["Green"], shader.inputs["Roughness"])
        links.new(split.outputs["Blue"], shader.inputs["Metallic"])
        normal = nodes.new("ShaderNodeNormalMap")
        links.new(images["normal"].outputs["Color"], normal.inputs["Color"])
        links.new(normal.outputs["Normal"], shader.inputs["Normal"])
        # AO is retained in the delivery texture. Cycles computes surface
        # visibility physically; glTF's indirect-only AO cannot be represented
        # exactly by multiplying Principled base color (which darkens direct light).
        obj.data.materials.clear()
        obj.data.materials.append(material)
        for polygon in obj.data.polygons:
            polygon.material_index = 0
    scene.render.resolution_x = width
    scene.render.resolution_y = width*3//2
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.image_settings.color_depth = "8"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = math.log2(look["exposure"])
    scene.render.film_transparent = False
    scene.render.filepath = str(output_path)
    bpy.ops.render.render(write_still=True)
    return {"width": width, "height": width*3//2, "toneMapping": "AgX", "atlasEncodedInputs": bool(atlas),
            "aoDifference": "Cycles ray visibility; browser additionally applies the baked AO to indirect light",
            "renderer": "Cycles", "samples": samples}


def apply_material_finish(source):
    """Restrained, construction-aware bronze/cloth variation on source copies.

    Curvature controls bronze edge polish and patina; world-metre noise breaks
    up those bands at two physical scales. Cloth gets a fine, low-amplitude
    weave bump. These nodes are baked and retained in bake-source.blend so
    source look development can use exactly the delivered material inputs.
    """
    records = []
    for index, original in enumerate(list(source.data.materials)):
        material = original.copy()
        source.data.materials[index] = material
        nodes, links = material.node_tree.nodes, material.node_tree.links
        shader = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
        slot = original.name.split(".")[0]
        base = tuple(shader.inputs["Base Color"].default_value)
        base_roughness = float(shader.inputs["Roughness"].default_value)
        # Match core glTF dielectric reflectance; the delivery does not silently
        # drop a source-only specular multiplier from skin or cloth previews.
        shader.inputs["Specular IOR Level"].default_value = 0.5
        geometry = nodes.new("ShaderNodeNewGeometry")
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 65 if slot in ("cloth", "lining", "crest") else 38
        noise.inputs["Detail"].default_value = 2
        noise.inputs["Roughness"].default_value = 0.65
        links.new(geometry.outputs["Position"], noise.inputs["Vector"])
        color_variation = nodes.new("ShaderNodeValToRGB")
        color_variation.color_ramp.elements[0].position = 0.2
        color_variation.color_ramp.elements[0].color = (*[v * 0.78 for v in base[:3]], 1)
        color_variation.color_ramp.elements[1].position = 0.8
        color_variation.color_ramp.elements[1].color = (*[min(1, v * 1.08) for v in base[:3]], 1)
        links.new(noise.outputs["Fac"], color_variation.inputs["Fac"])
        links.new(color_variation.outputs["Color"], shader.inputs["Base Color"])
        if slot in ("armor", "gold", "blade"):
            curvature = nodes.new("ShaderNodeValToRGB")
            curvature.color_ramp.elements[0].position = 0.43
            curvature.color_ramp.elements[0].color = (0.70, 0.74, 0.72, 1)
            curvature.color_ramp.elements[1].position = 0.58
            curvature.color_ramp.elements[1].color = (1.04, 1.015, 0.98, 1)
            links.new(geometry.outputs["Pointiness"], curvature.inputs["Fac"])
            mix = nodes.new("ShaderNodeMixRGB")
            mix.blend_type = "MULTIPLY"
            mix.inputs[0].default_value = 0.6
            links.new(color_variation.outputs["Color"], mix.inputs[1])
            links.new(curvature.outputs["Color"], mix.inputs[2])
            links.new(mix.outputs[0], shader.inputs["Base Color"])
            rough = nodes.new("ShaderNodeMapRange")
            rough.inputs["From Min"].default_value = 0.43
            rough.inputs["From Max"].default_value = 0.58
            rough.inputs["To Min"].default_value = min(0.9, base_roughness + 0.12)
            rough.inputs["To Max"].default_value = max(0.18, base_roughness - 0.07)
            links.new(geometry.outputs["Pointiness"], rough.inputs["Value"])
            links.new(rough.outputs[0], shader.inputs["Roughness"])
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.16 if slot in ("cloth", "lining") else 0.08
        bump.inputs["Distance"].default_value = 0.0006 if slot in ("cloth", "lining") else 0.00025
        links.new(noise.outputs["Fac"], bump.inputs["Height"])
        links.new(bump.outputs["Normal"], shader.inputs["Normal"])
        records.append({"slot": slot, "baseColorLinear": list(base), "baseRoughness": base_roughness,
                        "textureSpace": "world metres", "noiseScalePerMetre": noise.inputs["Scale"].default_value,
                        "curvaturePatina": slot in ("armor", "gold", "blade"),
                        "bumpDistanceMetres": bump.inputs["Distance"].default_value})
    return records


def configure_cycles(samples=24, device="AUTO"):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    prefs = bpy.context.preferences.addons["cycles"].preferences
    selected = "CPU"
    if device != "CPU":
        try:
            prefs.compute_device_type = "METAL"
            prefs.get_devices()
            for item in prefs.devices:
                item.use = item.type == "METAL"
            if any(item.use for item in prefs.devices):
                scene.cycles.device = "GPU"
                selected = "METAL"
        except (TypeError, RuntimeError):
            pass
    if selected == "CPU":
        scene.cycles.device = "CPU"
    scene.render.bake.use_selected_to_active = True
    scene.render.bake.use_clear = True
    scene.render.bake.normal_space = "TANGENT"
    scene.render.bake.normal_r = "POS_X"
    scene.render.bake.normal_g = "POS_Y"
    scene.render.bake.normal_b = "POS_Z"
    scene.render.bake.margin_type = "EXTEND"
    return selected


def new_image(name, edge, color_space="Non-Color", fill=(0, 0, 0, 1)):
    image = bpy.data.images.new(name, width=edge, height=edge, alpha=False)
    image.colorspace_settings.name = color_space
    image.generated_color = fill
    return image


def image_array(image):
    pixels = np.empty(len(image.pixels), dtype=np.float32)
    image.pixels.foreach_get(pixels)
    return pixels.reshape((-1, 4))


def save_image(image, path, file_format="PNG", quality=92):
    """Save raw image pixels, without applying the scene's display transform."""
    scene = bpy.context.scene
    scene.render.image_settings.file_format = file_format
    scene.render.image_settings.color_mode = "RGB"
    scene.render.image_settings.color_depth = "8"
    scene.render.image_settings.quality = quality
    image.filepath_raw = str(path)
    image.file_format = file_format
    image.save()


def channel_material(original, channel):
    material = original.copy()
    material.name = f"BAKE_{channel}_{original.name}"
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    shader = next((n for n in nodes if n.type == "BSDF_PRINCIPLED"), None)
    output = next((n for n in nodes if n.type == "OUTPUT_MATERIAL" and n.is_active_output), None)
    if shader is None or output is None:
        raise ValueError(f"{original.name}: baking requires a Principled BSDF and active material output")
    emit = nodes.new("ShaderNodeEmission")
    socket = shader.inputs[channel]
    if socket.is_linked:
        links.new(socket.links[0].from_socket, emit.inputs["Color"])
    else:
        value = socket.default_value
        emit.inputs["Color"].default_value = (value, value, value, 1) if isinstance(value, (int, float)) else value
    links.new(emit.outputs[0], output.inputs["Surface"])
    return material


def bake_atlas(source, target, edge, output_dir, *, samples=24, device="AUTO", ray_distance=0.025):
    """Return baseColor, tangent normal, ORM paths plus measured bake statistics.

    source and target are joined objects in the same metre-space. The source
    keeps all evaluated sculpt relief. target has a non-overlapping UVMap.
    Every channel is transferred from source; none is synthesized from color.
    """
    output_dir = Path(output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    chosen_device = configure_cycles(samples, device)
    scene.render.bake.margin = max(4, edge // 128)
    scene.render.bake.cage_extrusion = ray_distance
    scene.render.bake.max_ray_distance = ray_distance * 2
    source.hide_render = False
    target.hide_render = False
    source.hide_set(False)
    target.hide_set(False)
    bpy.ops.object.select_all(action="DESELECT")
    source.select_set(True)
    target.select_set(True)
    bpy.context.view_layer.objects.active = target

    # A single receiver avoids eight full-resolution texture copies. Export
    # material assignments are carried by a face attribute, not these slots.
    receiver = bpy.data.materials.new("BAKE_receiver")
    receiver.use_nodes = True
    target.data.materials.clear()
    target.data.materials.append(receiver)
    for polygon in target.data.polygons:
        polygon.material_index = 0
    texture_node = receiver.node_tree.nodes.new("ShaderNodeTexImage")
    receiver.node_tree.nodes.active = texture_node
    original_materials = list(source.data.materials)
    images = {}
    timings = {}

    def bake(name, kind, color_space="Non-Color", channel=None):
        image = new_image(f"{target.name}_{name}", edge, color_space,
                          (0.5, 0.5, 1, 1) if name == "normal" else (0, 0, 0, 1))
        images[name] = image
        texture_node.image = image
        temporary = []
        if channel:
            temporary = [channel_material(m, channel) for m in original_materials]
            for index, material in enumerate(temporary):
                source.data.materials[index] = material
        start = time.monotonic()
        print(f"BAKE {target.name} {name} {edge}px {chosen_device}", flush=True)
        try:
            bpy.ops.object.bake(type=kind)
        finally:
            for index, material in enumerate(original_materials):
                source.data.materials[index] = material
            for material in temporary:
                bpy.data.materials.remove(material)
        timings[name] = round(time.monotonic() - start, 3)
        return image

    # Emission transfer gives unlit color, including linked procedural color,
    # with no metallic-BSDF attenuation or scene illumination baked into it.
    color = bake("baseColor", "EMIT", "sRGB", "Base Color")
    normal = bake("normal", "NORMAL")
    ao = bake("occlusion", "AO")
    roughness = bake("roughness", "EMIT", channel="Roughness")
    metallic = bake("metallic", "EMIT", channel="Metallic")
    orm = new_image(f"{target.name}_ORM", edge)
    packed = np.ones((edge * edge, 4), dtype=np.float32)
    for index, image in enumerate((ao, roughness, metallic)):
        packed[:, index] = image_array(image)[:, 0]
    orm.pixels.foreach_set(packed.reshape(-1))
    orm.update()
    paths = {"baseColor": output_dir / "base-color.png", "normal": output_dir / "normal.png", "orm": output_dir / "orm.png"}
    for image, path in ((color, paths["baseColor"]), (normal, paths["normal"]), (orm, paths["orm"])):
        save_image(image, path)
    normal_pixels = image_array(normal)[:, :3]
    covered = np.any(packed[:, :3] > 0.005, axis=1)
    stats = {
        "device": chosen_device, "samples": samples, "edge": edge,
        "selectedToActive": True, "normalSpace": "tangent", "normalConvention": "+X,+Y,+Z",
        "cageExtrusionMetres": ray_distance, "maxRayDistanceMetres": ray_distance * 2,
        "marginPixels": scene.render.bake.margin, "timingsSeconds": timings,
        "coveredTexelsIncludingDilation": int(covered.sum()),
        "normalXYStandardDeviation": normal_pixels[covered, :2].std(axis=0).tolist() if covered.any() else [0, 0],
        "ormRanges": [[float(packed[covered, c].min()), float(packed[covered, c].max())] if covered.any() else [0, 0] for c in range(3)],
    }
    for image in [*images.values(), orm]:
        bpy.data.images.remove(image)
    return paths, stats
