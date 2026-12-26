import json
import math
import sys
from pathlib import Path
from typing import Any

import bpy
import numpy as np
from bpy.types import Image, Material, Object, Scene, ShaderNodeTexImage
from mathutils import Matrix, Vector

AO_DISTANCE: float = 2.25
AO_SAMPLES: int = 16
WAKE_SAMPLES: int = 96
DIFFUSE_BOUNCES: int = 3
SUN_SCALE: float = 0.4
SUN_ANGLE: float = 0.22
SKY_STRENGTH: float = 0.5
SURFACE_REFLECTANCE: float = 0.38
BOUNCE_RANGE: float = 0.45
INDIRECT_CLAMP: float = BOUNCE_RANGE * 3
KEY_VISIBILITY_PERCENTILE: int = 95
BAKE_MARGIN: int = 4
WAKE_KEY_FLOOR: float = 0.56
WAKE_AO_FLOOR: float = 0.72
GROUND_CLEARANCE: float = 0.012
SUN_DIRECTION: tuple[float, float, float] = (-16, -10, 30)
WHITE: tuple[float, float, float] = (1, 1, 1)
RECEIVER_ALBEDO: tuple[float, float, float, float] = (0.55, 0.55, 0.55, 1.0)
ZONE_AO_DISTANCE: float = 2.4
ZONE_AO_RAYS: int = 16
ZONE_AO_SAMPLES: int = 4
ZONE_POOL_SAMPLES: int = 24
ZONE_LIGHT_RADIUS: float = 0.18
WATTS_PER_CANDELA: float = 4 * math.pi * math.pi
ZONE_BLUR_PASSES: int = 2
ZONE_BLUR_RADIUS: int = 1
ZONE_THREADS: int = 6
ZONE_AO_CLEARANCE: float = 0.02
PROBE_AXES: tuple[tuple[int, int, int], ...] = ((1, 0, 0), (-1, 0, 0), (0, 0, 1), (0, 0, -1), (0, -1, 0), (0, 1, 0))
PROBE_RADIUS: float = 0.001
PROBE_COLUMNS: int = 256
PROBE_FLOOR_REFLECTANCE: float = 0.3
PROBE_SUN: tuple[int, int, int] = (-16, -10, 24)
PROBE_LUMA: tuple[float, float, float] = (0.2126, 0.7152, 0.0722)


def colour_product(first: list[float], second: list[float], scale: float) -> tuple[float, float, float, float]:
    return (first[0] * second[0] * scale, first[1] * second[1] * scale, first[2] * second[2] * scale, 1.0)


def configure_scene(manifest: dict[str, Any]) -> Scene:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene: Scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = WAKE_SAMPLES
    scene.cycles.diffuse_bounces = DIFFUSE_BOUNCES
    scene.cycles.sample_clamp_indirect = INDIRECT_CLAMP
    scene.world = bpy.data.worlds.new("Overcast")
    scene.world.use_nodes = True
    background = next(node for node in scene.world.node_tree.nodes if node.type == "BACKGROUND")
    background.inputs["Color"].default_value = (*manifest["sky"], 1.0)
    background.inputs["Strength"].default_value = SKY_STRENGTH
    sun = bpy.data.lights.new("Overcast key", "SUN")
    sun.energy = manifest["keyIntensity"] * SUN_SCALE
    sun.color = manifest["key"]
    sun.angle = SUN_ANGLE
    sun_object = bpy.data.objects.new(sun.name, sun)
    scene.collection.objects.link(sun_object)
    sun_object.rotation_euler = (-Vector(SUN_DIRECTION)).to_track_quat("-Z", "Y").to_euler()
    return scene


def import_model(path: str) -> list[Object]:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    bpy.context.view_layer.update()
    created = [obj for obj in bpy.data.objects if obj not in before]
    meshes = [obj for obj in created if obj.type == "MESH"]
    for obj in meshes:
        matrix = obj.matrix_world.copy()
        obj.parent = None
        obj.matrix_world = matrix
        for collection in list(obj.users_collection):
            collection.objects.unlink(obj)
    for obj in created:
        if obj.type != "MESH":
            bpy.data.objects.remove(obj, do_unlink=True)
    return meshes


def surface_material(source: Material | None, prop: dict[str, Any], name: str) -> Material:
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    shader = next(node for node in material.node_tree.nodes if node.type == "BSDF_PRINCIPLED")
    if source is None:
        base = list(WHITE)
    elif source.name in prop["surfaces"]:
        base = prop["surfaces"][source.name]
    else:
        original = next((node for node in source.node_tree.nodes if node.type == "BSDF_PRINCIPLED"), None) if source.use_nodes else None
        base = list(original.inputs["Base Color"].default_value if original else source.diffuse_color)
    shader.inputs["Base Color"].default_value = colour_product(base, prop["tint"], SURFACE_REFLECTANCE)
    shader.inputs["Roughness"].default_value = 1.0
    shader.inputs["Specular IOR Level"].default_value = 0.0
    return material


def place_scene(scene: Scene, manifest: dict[str, Any]) -> None:
    models: dict[str, list[Object]] = {}
    materials: dict[tuple[str, str], Material] = {}
    for point in manifest["placements"]:
        prop = manifest["props"][point["prop"]]
        model = prop["model"]
        if model not in models:
            models[model] = import_model(model)
        world = Matrix.Translation((point["x"], -point["z"], point.get("y", 0))) @ Matrix.Rotation(point["yaw"], 4, "Z") @ Matrix.Scale(point["scale"], 4)
        for template in models[model]:
            instance = template.copy()
            scene.collection.objects.link(instance)
            instance.matrix_world = world @ template.matrix_world
            if point.get("lit", False):
                instance.visible_shadow = False
            for slot, original in zip(instance.material_slots, template.material_slots):
                name = original.material.name if original.material else ""
                key = (point["prop"], name)
                if key not in materials:
                    materials[key] = surface_material(original.material, prop, f"{point['prop']} {name}")
                slot.link = "OBJECT"
                slot.material = materials[key]
    for meshes in models.values():
        for obj in meshes:
            bpy.data.objects.remove(obj, do_unlink=True)


def receiver(scene: Scene, span: float) -> Object:
    half: float = span / 2
    vertices = [(-half, half, GROUND_CLEARANCE), (half, half, GROUND_CLEARANCE), (-half, -half, GROUND_CLEARANCE), (half, -half, GROUND_CLEARANCE)]
    uv = [(0, 0), (1, 0), (0, 1), (1, 1)]
    mesh = bpy.data.meshes.new("Ground receiver")
    mesh.from_pydata(vertices, [], [(0, 2, 3, 1)])
    mesh.update()
    uv_layer = mesh.uv_layers.new(name="World XZ")
    for loop in mesh.loops:
        uv_layer.data[loop.index].uv = uv[loop.vertex_index]
    obj = bpy.data.objects.new(mesh.name, mesh)
    scene.collection.objects.link(obj)
    return obj


def target_image(name: str, size: int, float_buffer: bool) -> Image:
    image = bpy.data.images.new(name, size, size, alpha=True, float_buffer=float_buffer)
    image.colorspace_settings.name = "Non-Color"
    image.alpha_mode = "STRAIGHT"
    return image


def key_visibility(scene: Scene, texture: ShaderNodeTexImage, size: int, margin: int) -> np.ndarray:
    background = next(node for node in scene.world.node_tree.nodes if node.type == "BACKGROUND")
    background.inputs["Strength"].default_value = 0.0
    texture.image = target_image("Unoccluded key visibility", size, True)
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT"}, margin=margin)
    direct: np.ndarray = np.empty((size * size, 4), dtype=np.float32)
    texture.image.pixels.foreach_get(direct.ravel())
    power: np.ndarray = np.mean(direct[:, :3], axis=1)
    exposed = float(np.percentile(power, KEY_VISIBILITY_PERCENTILE))
    if exposed <= 0:
        raise RuntimeError("The opening floor did not receive the overcast key")
    return np.clip(power / exposed, 0, 1)


def pack_wake(bounce: np.ndarray, ao: np.ndarray, key: np.ndarray, size: int) -> np.ndarray:
    chart: np.ndarray = bounce.reshape((size, size, 4))
    borders: np.ndarray = np.concatenate([chart[0, :, :3], chart[-1, :, :3], chart[:, 0, :3], chart[:, -1, :3]])
    ambient: np.ndarray = np.median(borders, axis=0)
    bounce[:, :3] = np.sqrt(np.clip((bounce[:, :3] - ambient) / BOUNCE_RANGE, 0, 1))
    contact: np.ndarray = np.clip(ao[:, 0], 0, 1)
    visibility: np.ndarray = (WAKE_KEY_FLOOR + key * (1 - WAKE_KEY_FLOOR)) * (WAKE_AO_FLOOR + contact * (1 - WAKE_AO_FLOOR))
    bounce[:, 3] = np.sqrt(visibility)
    print("Wake indirect baseline:", ambient, "key visibility:", np.percentile(key, [0, 5, 50, 100]), "contact AO:", np.percentile(contact, [0, 5, 50, 100]), "packed visibility:", np.percentile(visibility, [0, 5, 50, 100]), "bounce:", np.percentile(bounce[:, :3], [0, 50, 95, 100]))
    return chart[::-1].copy().reshape((-1, 4))


def bake(scene: Scene, obj: Object, size: int, margin: int) -> np.ndarray:
    material = bpy.data.materials.new("Irradiance receiver")
    material.use_nodes = True
    tree = material.node_tree
    diffuse = tree.nodes.new("ShaderNodeBsdfDiffuse")
    diffuse.inputs["Color"].default_value = RECEIVER_ALBEDO
    output = next(node for node in tree.nodes if node.type == "OUTPUT_MATERIAL")
    tree.links.new(diffuse.outputs[0], output.inputs["Surface"])
    texture = tree.nodes.new("ShaderNodeTexImage")
    texture.image = target_image("Diffuse indirect", size, True)
    tree.nodes.active = texture
    obj.data.materials.append(material)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"INDIRECT"}, margin=margin)
    bounce: np.ndarray = np.empty((size * size, 4), dtype=np.float32)
    texture.image.pixels.foreach_get(bounce.ravel())
    key: np.ndarray = key_visibility(scene, texture, size, margin)
    occlusion = tree.nodes.new("ShaderNodeAmbientOcclusion")
    occlusion.inputs["Distance"].default_value = AO_DISTANCE
    occlusion.samples = AO_SAMPLES
    emission = tree.nodes.new("ShaderNodeEmission")
    tree.links.new(occlusion.outputs["AO"], emission.inputs["Color"])
    tree.links.new(emission.outputs[0], output.inputs["Surface"])
    texture.image = target_image("Ambient occlusion", size, True)
    bpy.ops.object.bake(type="EMIT", margin=margin)
    ao: np.ndarray = np.empty_like(bounce)
    texture.image.pixels.foreach_get(ao.ravel())
    return pack_wake(bounce, ao, key, size)


def configure_zone(manifest: dict[str, Any]) -> Scene:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene: Scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.render.threads_mode = "FIXED"
    scene.render.threads = ZONE_THREADS
    scene.cycles.diffuse_bounces = 0
    scene.world = bpy.data.worlds.new("Dark")
    scene.world.use_nodes = True
    background = next(node for node in scene.world.node_tree.nodes if node.type == "BACKGROUND")
    background.inputs["Strength"].default_value = 0.0
    for index, light in enumerate(manifest["lights"]):
        data = bpy.data.lights.new(f"Pool {index}", "POINT")
        data.energy = light["intensity"] * WATTS_PER_CANDELA
        data.color = light["color"]
        data.shadow_soft_size = ZONE_LIGHT_RADIUS
        lamp = bpy.data.objects.new(data.name, data)
        scene.collection.objects.link(lamp)
        lamp.location = (light["x"], -light["z"], light["y"])
    return scene


def floor_receiver(scene: Scene, manifest: dict[str, Any]) -> Object:
    floor = manifest["floor"]
    size: float = floor["cellSize"]
    columns: int = floor["columns"]
    corners: list[float] = floor["corners"]
    width: float = manifest["width"]
    depth: float = manifest["depth"]
    vertices: list[tuple[float, float, float]] = []
    faces: list[tuple[int, int, int, int]] = []
    uvs: list[tuple[float, float]] = []
    for cell in range(len(corners) // 4):
        column = cell % columns
        row = cell // columns
        left = column * size
        top = row * size
        base = len(vertices)
        for index, (x, z) in enumerate(((left, top), (left + size, top), (left, top + size), (left + size, top + size))):
            vertices.append((x, -z, corners[cell * 4 + index] + ZONE_AO_CLEARANCE))
            uvs.append(((x - manifest["x"]) / width, 1 - (z - manifest["z"]) / depth))
        faces.append((base, base + 2, base + 3, base + 1))
    mesh = bpy.data.meshes.new("Floor receiver")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    uv_layer = mesh.uv_layers.new(name="World XZ")
    for loop in mesh.loops:
        uv_layer.data[loop.index].uv = uvs[loop.vertex_index]
    obj = bpy.data.objects.new(mesh.name, mesh)
    scene.collection.objects.link(obj)
    return obj


def zone_image(name: str, width: int, height: int, float_buffer: bool) -> Image:
    image = bpy.data.images.new(name, width, height, alpha=True, float_buffer=float_buffer)
    image.colorspace_settings.name = "Non-Color"
    image.alpha_mode = "STRAIGHT"
    return image


def box_blur(values: np.ndarray, radius: int, passes: int) -> np.ndarray:
    span: int = 2 * radius + 1
    blurred: np.ndarray = values.astype(np.float32)
    for _ in range(passes):
        for axis in (0, 1):
            pad = [(radius, radius) if index == axis else (0, 0) for index in range(blurred.ndim)]
            padded = np.pad(blurred, pad, mode="edge")
            total = np.zeros_like(blurred)
            for shift in range(span):
                total += np.take(padded, range(shift, shift + blurred.shape[axis]), axis=axis)
            blurred = total / span
    return blurred


def bake_zone(scene: Scene, obj: Object, manifest: dict[str, Any]) -> np.ndarray:
    width: int = manifest["pixelsX"]
    height: int = manifest["pixelsZ"]
    material = bpy.data.materials.new("Floor receiver")
    material.use_nodes = True
    tree = material.node_tree
    output = next(node for node in tree.nodes if node.type == "OUTPUT_MATERIAL")
    texture = tree.nodes.new("ShaderNodeTexImage")
    tree.nodes.active = texture
    obj.data.materials.append(material)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    occlusion = tree.nodes.new("ShaderNodeAmbientOcclusion")
    occlusion.inputs["Distance"].default_value = ZONE_AO_DISTANCE
    occlusion.samples = ZONE_AO_RAYS
    emission = tree.nodes.new("ShaderNodeEmission")
    tree.links.new(occlusion.outputs["AO"], emission.inputs["Color"])
    tree.links.new(emission.outputs[0], output.inputs["Surface"])
    scene.cycles.samples = ZONE_AO_SAMPLES
    texture.image = zone_image("Ambient occlusion", width, height, True)
    bpy.ops.object.bake(type="EMIT", margin=BAKE_MARGIN)
    ao: np.ndarray = np.empty((height, width, 4), dtype=np.float32)
    texture.image.pixels.foreach_get(ao.ravel())
    pool: np.ndarray = np.zeros((height, width, 3), dtype=np.float32)
    if manifest["lights"]:
        diffuse = tree.nodes.new("ShaderNodeBsdfDiffuse")
        diffuse.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
        tree.links.new(diffuse.outputs[0], output.inputs["Surface"])
        scene.cycles.samples = ZONE_POOL_SAMPLES
        texture.image = zone_image("Light pools", width, height, True)
        bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT"}, margin=BAKE_MARGIN)
        lit: np.ndarray = np.empty((height, width, 4), dtype=np.float32)
        texture.image.pixels.foreach_get(lit.ravel())
        pool = box_blur(np.clip(lit[:, :, :3], 0, None), ZONE_BLUR_RADIUS, ZONE_BLUR_PASSES)
    contact: np.ndarray = box_blur(np.clip(ao[:, :, 0], 0, 1), ZONE_BLUR_RADIUS, ZONE_BLUR_PASSES)
    knee: float = manifest["poolKnee"]
    packed: np.ndarray = np.empty((height, width, 4), dtype=np.float32)
    packed[:, :, :3] = np.sqrt(pool / (pool + knee))
    packed[:, :, 3] = np.sqrt(np.clip(contact, 0, 1))
    print("Zone contact AO:", np.percentile(contact, [0, 1, 5, 50, 100]), "pool:", np.percentile(pool, [50, 95, 99, 100]))
    return packed.reshape((-1, 4))


def probe_lighting(scene: Scene, floor: Object, probes: dict[str, Any]) -> None:
    scene.cycles.samples = probes["settings"]["samples"]
    scene.cycles.max_bounces = probes["settings"]["bounces"]
    scene.cycles.diffuse_bounces = scene.cycles.max_bounces
    background = next(node for node in scene.world.node_tree.nodes if node.type == "BACKGROUND")
    background.inputs["Color"].default_value = (*probes["sky"], 1.0)
    background.inputs["Strength"].default_value = probes["skyIntensity"] / math.pi
    for lamp in scene.objects:
        if lamp.type == "LIGHT":
            lamp.data.energy /= math.pi
    key = bpy.data.lights.new("Overcast key", "SUN")
    key.energy = probes["keyIntensity"]
    key.color = probes["key"]
    key.angle = SUN_ANGLE
    sun = bpy.data.objects.new(key.name, key)
    scene.collection.objects.link(sun)
    sun.rotation_euler = (-Vector(PROBE_SUN)).to_track_quat("-Z", "Y").to_euler()
    waypoint = probes["waypoint"]
    if waypoint is not None:
        source = bpy.data.lights.new("Waypoint", "POINT")
        source.energy = waypoint["intensity"] * 4 * math.pi
        source.color = waypoint["color"]
        source.shadow_soft_size = ZONE_LIGHT_RADIUS
        lamp = bpy.data.objects.new(source.name, source)
        scene.collection.objects.link(lamp)
        lamp.location = (waypoint["x"], -waypoint["z"], waypoint["y"])
    floor.data.materials.clear()
    indices: dict[tuple[float, ...], int] = {}
    for face, tint in zip(floor.data.polygons, probes["surfaces"], strict=True):
        code = tuple(tint)
        if code not in indices:
            indices[code] = len(indices)
            material = bpy.data.materials.new("Bounce floor")
            material.use_nodes = True
            shader = next(node for node in material.node_tree.nodes if node.type == "BSDF_PRINCIPLED")
            shader.inputs["Base Color"].default_value = colour_product(tint, list(WHITE), PROBE_FLOOR_REFLECTANCE)
            shader.inputs["Roughness"].default_value = 1.0
            shader.inputs["Specular IOR Level"].default_value = 0.0
            floor.data.materials.append(material)
        face.material_index = indices[code]


def probe_receivers(scene: Scene, probes: dict[str, Any]) -> tuple[Object, int, int]:
    side: int = probes["side"]
    spacing: float = probes["settings"]["spacing"]
    heights = probes["settings"]["heights"]
    corners = ((0, 0), (1, 0), (1, 1), (0, 1))
    offsets: list[Vector] = []
    for axis in PROBE_AXES:
        normal = Vector(axis)
        tangent = normal.orthogonal().normalized()
        bitangent = normal.cross(tangent)
        for u, v in corners:
            offsets.append((normal + tangent * (2 * u - 1) + bitangent * (2 * v - 1)) * PROBE_RADIUS)
    centres = np.array([(x * spacing, -z * spacing, probes["ground"][z * side + x] + y)
                        for y in heights for z in range(side) for x in range(side)], dtype=np.float32)
    vertices = (centres[:, None, :] + np.array(offsets, dtype=np.float32)[None, :, :]).reshape(-1, 3)
    faces = np.arange(len(vertices), dtype=np.int32).reshape(-1, 4)
    rows = math.ceil(len(faces) / PROBE_COLUMNS)
    row, col = np.divmod(np.arange(len(faces)), PROBE_COLUMNS)
    uv = (np.stack((col, row), axis=1)[:, None, :] + np.array(corners)) / (PROBE_COLUMNS, rows)
    mesh = bpy.data.meshes.new("Six diffuse hemispheres")
    mesh.from_pydata(vertices.tolist(), [], faces.tolist())
    mesh.update()
    mesh.uv_layers.new().data.foreach_set("uv", uv.astype(np.float32).ravel())
    obj = bpy.data.objects.new(mesh.name, mesh)
    scene.collection.objects.link(obj)
    for ray in ("shadow", "diffuse", "glossy", "transmission", "volume_scatter"):
        setattr(obj, "visible_" + ray, False)
    return obj, rows, len(faces)


def encode_probes(rgb: np.ndarray, output: Path) -> None:
    if not np.isfinite(rgb).all() or rgb.max() <= 0:
        raise ValueError("Empty or nonfinite indirect probe capture")
    positive, negative = rgb[:, ::2], rgb[:, 1::2]
    delta = positive - negative
    vector = delta @ np.asarray(PROBE_LUMA)
    amplitude = np.linalg.norm(vector, axis=1, keepdims=True)
    unit = vector / np.maximum(amplitude, 1e-8)
    ambient = np.minimum(positive, negative).mean(axis=1)
    color = np.maximum((delta * unit[:, :, None]).sum(axis=1), 0)
    energy = ambient + color
    weight = amplitude / np.maximum(amplitude + ambient @ np.asarray(PROBE_LUMA)[:, None], 1e-8)
    peak = float(energy.max())
    if not math.isfinite(peak) or peak <= 0:
        raise ValueError("Invalid irradiance scale")
    irradiance = np.column_stack((np.sqrt(energy / peak), 1 - weight)) * 255
    direction = np.column_stack((128 + 127 * unit * weight, np.full(len(unit), 255)))
    with output.open("wb") as stream:
        stream.write(np.asarray([peak], dtype="<f4").tobytes())
        stream.write(np.rint(irradiance).astype(np.uint8).tobytes())
        stream.write(np.rint(direction).astype(np.uint8).tobytes())
    print("Indirect probes:", len(rgb), "ambient:", np.percentile(ambient, [0, 50, 99, 100]), "strength:", np.percentile(amplitude, [0, 50, 99, 100]))


def bake_probes(scene: Scene, floor: Object, probes: dict[str, Any], output: Path) -> None:
    probe_lighting(scene, floor, probes)
    obj, rows, count = probe_receivers(scene, probes)
    material = bpy.data.materials.new("Probe white")
    material.use_nodes = True
    tree = material.node_tree
    diffuse = tree.nodes.new("ShaderNodeBsdfDiffuse")
    diffuse.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    surface = next(node for node in tree.nodes if node.type == "OUTPUT_MATERIAL")
    tree.links.new(diffuse.outputs[0], surface.inputs["Surface"])
    texture = tree.nodes.new("ShaderNodeTexImage")
    texture.image = zone_image("Probe faces", PROBE_COLUMNS * 2, rows * 2, True)
    tree.nodes.active = texture
    obj.data.materials.append(material)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    if "FINISHED" not in bpy.ops.object.bake(type="DIFFUSE", pass_filter={"INDIRECT"}, margin=0):
        raise RuntimeError("Probe capture failed")
    pixels = np.empty((rows, 2, PROBE_COLUMNS, 2, 4), dtype=np.float32)
    texture.image.pixels.foreach_get(pixels.ravel())
    taps = pixels.mean(axis=(1, 3)).reshape(-1, 4)[:count]
    if np.any(taps[:, 3] <= 0):
        raise ValueError("Incomplete probe capture")
    encode_probes(taps[:, :3].reshape(-1, 6, 3), output)


def main_zone(manifest: dict[str, Any], target: str) -> None:
    scene = configure_zone(manifest)
    place_scene(scene, manifest)
    meshes = [obj for obj in scene.objects if obj.type == "MESH"]
    print("Zone meshes:", len(meshes), "faces:", sum(len(obj.data.polygons) for obj in meshes), "lights:", len(manifest["lights"]))
    floor = floor_receiver(scene, manifest)
    pixels = bake_zone(scene, floor, manifest)
    image = zone_image("Packed zone light", manifest["pixelsX"], manifest["pixelsZ"], False)
    image.pixels.foreach_set(pixels.ravel())
    image.filepath_raw = target
    image.file_format = "PNG"
    image.save()
    if "probes" in manifest:
        bake_probes(scene, floor, manifest["probes"], Path(target).with_name("probes.bin"))


def main_wake(manifest: dict[str, Any], target: str) -> None:
    scene = configure_scene(manifest)
    place_scene(scene, manifest)
    prop_meshes = [obj for obj in scene.objects if obj.type == "MESH"]
    print("Wake meshes:", len(prop_meshes), "faces:", sum(len(obj.data.polygons) for obj in prop_meshes), "key direction:", SUN_DIRECTION)
    size: int = manifest["pixels"]
    pixels = bake(scene, receiver(scene, manifest["span"]), size, BAKE_MARGIN)
    image = target_image("Packed indirect lighting and occlusion", size, False)
    image.pixels.foreach_set(pixels.ravel())
    image.filepath_raw = target
    image.file_format = "PNG"
    image.save()


def main() -> None:
    source, target = sys.argv[sys.argv.index("--") + 1:]
    manifest = json.loads(Path(source).read_text())
    if manifest.get("mode") == "zone":
        main_zone(manifest, target)
    else:
        main_wake(manifest, target)


main()
