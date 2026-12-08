import json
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
        world = Matrix.Translation((point["x"], -point["z"], 0)) @ Matrix.Rotation(point["yaw"], 4, "Z") @ Matrix.Scale(point["scale"], 4)
        for template in models[model]:
            instance = template.copy()
            scene.collection.objects.link(instance)
            instance.matrix_world = world @ template.matrix_world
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


def main() -> None:
    source, target = sys.argv[sys.argv.index("--") + 1:]
    manifest = json.loads(Path(source).read_text())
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


main()
