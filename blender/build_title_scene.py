import math
import os
import random
import sys
import time
from typing import Callable, Iterable

sys.path.append(os.path.dirname(os.path.abspath(__file__)))

import bmesh
import bpy
import numpy
from mathutils import Matrix, Vector

import title_growth as growth
import title_look as look
from title_doors import BARS, DOOR, DoorArt, door_art
from title_stone import ARCH, STEPS, YARD, masonry, rubble, solid, tube

EYE = {"y": -17.0, "z": 1.55}
CLOSE = {"passage": -6.0}
WINDOWS: dict[str, tuple[float, float, float, float]] = {
    "wide": (-12.6, 12.6, -3.1, 11.075),
    "tall": (-5.3, 5.3, -7.2, 15.74),
    "door": (-3.75, 3.75, -0.2, 7.0),
    "passage": (-3.2, 3.2, 0.1, 6.4),
}
PIXELS = {"wide": 136.6, "tall": 118.0, "door": 176.0, "passage": 130.0}
BRAZIER = {"x": 3.98, "y": -1.72, "bowl": 1.42}
GROUPS = ("cold", "fire", "gap", "bolt")
CARVED = 168
GPU_BACKENDS = ("METAL", "OPTIX", "CUDA", "HIP", "ONEAPI")
SEED = 19

LOOKS = {"title_stone": look.stone, "title_paving": look.paving, "title_water": look.water, "title_iron": look.iron, "title_coals": look.coals, "title_ivy": growth.ivy_material, "title_wood": growth.wood_material, "title_grass": growth.grass_material}

Objects = list[bpy.types.Object]


def door_object(art: DoorArt) -> bpy.types.Object:
    rows, columns = art.height.shape
    across = (numpy.arange(columns) + 0.5) * art.cell - DOOR["half"]
    up = (numpy.arange(rows) + 0.5) * art.cell
    x, z = numpy.meshgrid(across, up)
    points = numpy.stack([x, ARCH["plane"] - art.height, z], axis=-1).reshape(-1, 3).astype(numpy.float32)
    index = numpy.arange(rows * columns).reshape(rows, columns)
    keep = art.inside > -art.cell * 2
    quads = numpy.stack([index[:-1, :-1], index[:-1, 1:], index[1:, 1:], index[1:, :-1]], axis=-1)
    whole = keep[:-1, :-1] & keep[:-1, 1:] & keep[1:, 1:] & keep[1:, :-1]
    faces = quads[whole]
    mesh = bpy.data.meshes.new("doors")
    mesh.vertices.add(len(points))
    mesh.vertices.foreach_set("co", points.ravel())
    mesh.loops.add(faces.size)
    mesh.loops.foreach_set("vertex_index", faces.ravel().astype(numpy.int32))
    mesh.polygons.add(len(faces))
    mesh.polygons.foreach_set("loop_start", numpy.arange(0, faces.size, 4, dtype=numpy.int32))
    layer = mesh.uv_layers.new()
    picked = faces.ravel()
    spots = numpy.stack([(picked % columns + 0.5) / columns, (picked // columns + 0.5) / rows], axis=-1).astype(numpy.float32)
    layer.data.foreach_set("uv", spots.ravel())
    mesh.update(calc_edges=True)
    mesh.shade_smooth()
    made = bpy.data.objects.new("doors", mesh)
    bpy.context.scene.collection.objects.link(made)
    mesh.materials.append(door_material(art))
    return made


def stored(name: str, pixels: numpy.ndarray, plain: bool) -> bpy.types.Image:
    rows, columns = pixels.shape[:2]
    whole = numpy.ones((rows, columns, 4), dtype=numpy.float32)
    whole[..., :3] = pixels if pixels.ndim == 3 else pixels[..., None]
    image = bpy.data.images.new(name, columns, rows, float_buffer=True)
    if plain:
        image.colorspace_settings.name = "Non-Color"
    image.pixels.foreach_set(whole.ravel())
    image.pack()
    return image


def door_material(art: DoorArt) -> bpy.types.Material:
    made, tree, colour = look.pictured("doors", stored("door_colour", art.colour, True))
    shader = next(entry for entry in tree.nodes if entry.type == "BSDF_PRINCIPLED")
    tree.links.new(colour.outputs["Color"], shader.inputs["Base Color"])
    parts = tree.nodes.new("ShaderNodeTexImage")
    parts.image = stored("door_parts", numpy.stack([art.rough, art.metal, art.glow], axis=-1), True)
    split = tree.nodes.new("ShaderNodeSeparateColor")
    tree.links.new(parts.outputs["Color"], split.inputs["Color"])
    tree.links.new(split.outputs["Red"], shader.inputs["Roughness"])
    tree.links.new(split.outputs["Green"], shader.inputs["Metallic"])
    return made


def bars(metal: bpy.types.Material) -> Objects:
    made: Objects = []
    for level in (BARS["low"], BARS["high"]):

        def build(work: bmesh.types.BMesh, level: float = level) -> None:
            half = BARS["half"]
            shape = bmesh.ops.create_cube(work, size=1)["verts"]
            for vertex in shape:
                vertex.co = Vector((vertex.co.x * BARS["reach"] * 2, ARCH["plane"] - 0.115 + vertex.co.y * 0.1, level + vertex.co.z * half * 2))
            bmesh.ops.bevel(work, geom=list({edge for vertex in shape for edge in vertex.link_edges}), offset=0.02, segments=3, affect="EDGES", profile=0.6)
            for x in (-0.94, -0.64, -0.17, 0.17, 0.64, 0.94):
                wide = 0.028
                shape = bmesh.ops.create_cube(work, size=1)["verts"]
                for vertex in shape:
                    vertex.co = Vector((x + vertex.co.x * wide * 2, ARCH["plane"] - 0.118 + vertex.co.y * 0.128, level + vertex.co.z * (half * 2 + 0.034)))
                bmesh.ops.bevel(work, geom=list({edge for vertex in shape for edge in vertex.link_edges}), offset=0.01, segments=2, affect="EDGES", profile=0.6)

        made.append(solid("bar", build, metal, 3, 0.008, 0.07))
    return made


def brazier(x: float, metal: bpy.types.Material, heat: bpy.types.Material) -> Objects:
    y, bowl = BRAZIER["y"], BRAZIER["bowl"]

    def stand(work: bmesh.types.BMesh) -> None:
        for leg in range(3):
            turn = leg * math.tau / 3 + (0.5 if x > 0 else 0.1)
            out = Vector((math.sin(turn), math.cos(turn), 0))
            points = [(0.36, 0.0), (0.33, 0.05), (0.2, 0.2), (0.1, 0.5), (0.075, 0.85), (0.12, 1.12), (0.25, bowl - 0.1)]
            line = [(Vector((x, y, z)) + out * reach, 0.024 + 0.008 * (index in (0, 6))) for index, (reach, z) in enumerate(points)]
            smooth: list[tuple[Vector, float]] = []
            for (a, ra), (b, rb) in zip(line, line[1:]):
                smooth += [(a.lerp(b, i / 5), ra + (rb - ra) * i / 5) for i in range(5)]
            tube(work, [*smooth, line[-1]], 10)
        for radius, z, thick in ((0.115, 0.42, 0.02), (0.09, 0.86, 0.022), (0.4, bowl + 0.17, 0.028), (0.3, bowl - 0.08, 0.024)):
            tube(work, [(Vector((x + math.sin(i * math.tau / 40) * radius, y + math.cos(i * math.tau / 40) * radius, z)), thick) for i in range(41)], 8)
        for rib in range(14):
            turn = rib * math.tau / 14
            out = Vector((math.sin(turn), math.cos(turn), 0))
            tube(work, [(Vector((x, y, bowl - 0.2 + rise)) + out * reach, 0.015) for reach, rise in ((0.05, 0.0), (0.18, 0.03), (0.29, 0.11), (0.355, 0.22), (0.4, 0.37), (0.435, 0.5))], 6)
            made = bmesh.ops.create_cone(work, cap_ends=True, segments=6, radius1=0.026, radius2=0.003, depth=0.1)["verts"]
            bmesh.ops.translate(work, verts=made, vec=Vector((x, y, bowl + 0.34)) + out * 0.438)
        rows = 9
        shell = []
        for row in range(rows):
            part = row / (rows - 1)
            radius, z = 0.06 + 0.31 * math.sin(part * math.pi / 2), bowl - 0.19 + 0.3 * part**1.9
            shell.append([work.verts.new((x + math.sin(i * math.tau / 32) * radius, y + math.cos(i * math.tau / 32) * radius, z)) for i in range(32)])
        for low, high in zip(shell, shell[1:]):
            for index in range(32):
                work.faces.new((low[index], low[(index + 1) % 32], high[(index + 1) % 32], high[index]))

    def lumps(work: bmesh.types.BMesh) -> None:
        for _ in range(80):
            reach, turn = 0.34 * math.sqrt(random.random()), random.uniform(0, math.tau)
            size = random.uniform(0.045, 0.085)
            made = bmesh.ops.create_icosphere(work, subdivisions=2, radius=size)["verts"]
            spin = Matrix.Rotation(random.uniform(0, 6), 3, Vector((random.random(), random.random(), random.random() + 0.1)))
            at = Vector((x + math.sin(turn) * reach, y + math.cos(turn) * reach, bowl + 0.12 + 0.12 * (1 - reach / 0.34)))
            for vertex in made:
                vertex.co = spin @ Vector((vertex.co.x * 1.3, vertex.co.y * 0.8, vertex.co.z * 0.75)) + at

    return [solid("brazier", stand, metal, 0, 0.005, 0.06), solid("coals", lumps, heat, 1, 0.03, 0.05)]


def lamp(kind: str, at: tuple[float, float, float], aim: tuple[float, float, float], size: float, power: float, colour: look.Colour) -> bpy.types.Object:
    data = bpy.data.lights.new("lamp", kind)
    data.energy = power
    data.color = colour
    if kind == "AREA":
        data.size = size
    else:
        data.shadow_soft_size = size
    made = bpy.data.objects.new("lamp", data)
    made.location = at
    made.rotation_euler = (Vector(aim) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(made)
    return made


def lights() -> dict[str, Objects]:
    fire = (1.0, 0.46, 0.16)
    flames: Objects = []
    for side in (-1, 1):
        for lift, power, size in ((0.5, 520, 0.16), (0.95, 260, 0.1)):
            flames.append(lamp("POINT", (side * BRAZIER["x"], BRAZIER["y"] - 0.02, BRAZIER["bowl"] + lift), (0, 0, 0), size, power, fire))
    beyond = lamp("AREA", (0, 9.5, 4.2), (0, -6, 0.6), 7, 5200, (0.56, 0.77, 1.0))
    moon = lamp("AREA", (0.6, 24, 9), (0, 0, 1.4), 2.4, 15000, (0.6, 0.8, 1.0))
    return {
        "cold": [
            lamp("AREA", (-15, -8.5, 13.5), (0.8, 0, 3.6), 1.7, 8600, (0.46, 0.67, 1.0)),
            lamp("AREA", (6.5, 15, 17), (0, 0, 7), 3, 9000, (0.5, 0.74, 1.0)),
            lamp("AREA", (8, -16, 7), (3, 0, 2.6), 12, 420, (0.36, 0.56, 1.0)),
        ],
        "fire": flames,
        "gap": [beyond, moon],
        "bolt": [lamp("AREA", (12, -9, 19), (0, 0, 3), 1.2, 26000, (0.66, 0.8, 1.0))],
    }


def use_gpu(scene: bpy.types.Scene) -> None:
    settings = bpy.context.preferences.addons["cycles"].preferences
    if hasattr(settings, "kernel_optimization_level"):
        settings.kernel_optimization_level = "OFF"
    for backend in GPU_BACKENDS:
        try:
            settings.compute_device_type = backend
        except TypeError:
            continue
        settings.get_devices()
        if any(device.type == backend for device in settings.devices):
            for device in settings.devices:
                device.use = device.type == backend
            scene.cycles.device = "GPU"
            return
    scene.cycles.device = "CPU"


def aim(scene: bpy.types.Scene, name: str, scale: float) -> None:
    left, right, low, high = WINDOWS[name]
    wide = right - left
    if scene.camera is None:
        eye = bpy.data.objects.new("eye", bpy.data.cameras.new("eye"))
        scene.collection.objects.link(eye)
        eye.rotation_euler = (math.pi / 2, 0, 0)
        scene.camera = eye
    back = CLOSE.get(name, EYE["y"])
    scene.camera.location = (0, back, EYE["z"])
    lens = scene.camera.data
    lens.sensor_fit = "HORIZONTAL"
    lens.lens = lens.sensor_width * -back / wide
    lens.shift_x = (left + right) / 2 / wide
    lens.shift_y = ((low + high) / 2 - EYE["z"]) / wide
    lens.clip_end = 300
    scene.render.resolution_x = round(wide * PIXELS[name] * scale)
    scene.render.resolution_y = round((high - low) * PIXELS[name] * scale)


def shown(everything: Iterable[bpy.types.Object], seen: Iterable[bpy.types.Object], gone: Iterable[bpy.types.Object]) -> None:
    visible, absent = set(seen), set(gone)
    for entry in everything:
        if entry.visible_camera != (entry in visible):
            entry.visible_camera = entry in visible
        if entry.hide_render != (entry in absent):
            entry.hide_render = entry in absent


def shoot(scene: bpy.types.Scene, path: str, samples: int, denoise: bool) -> None:
    scene.cycles.samples = samples
    scene.cycles.use_denoising = denoise
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print("SHOT", os.path.basename(path), flush=True)


def setup(scene: bpy.types.Scene) -> None:
    scene.render.engine = "CYCLES"
    use_gpu(scene)
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.02
    scene.cycles.max_bounces = 5
    scene.cycles.glossy_bounces = 3
    scene.cycles.diffuse_bounces = 3
    scene.cycles.sample_clamp_indirect = 6
    scene.cycles.caustics_reflective = False
    scene.cycles.caustics_refractive = False
    scene.render.use_persistent_data = True
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "16"
    world = bpy.data.worlds.new("night")
    scene.world = world
    world.use_nodes = True


def night(scene: bpy.types.Scene, on: bool) -> None:
    back = next(entry for entry in scene.world.node_tree.nodes if entry.type == "BACKGROUND")
    back.inputs[0].default_value = (0.1, 0.17, 0.3, 1)
    back.inputs[1].default_value = 0.11 if on else 0.0


def told(text: str) -> None:
    print(text, f"{time.perf_counter():.0f}s", flush=True)


def assemble(scene: bpy.types.Scene, textures: str, kept: str) -> None:
    setup(scene)
    random.seed(SEED)
    metal = look.iron(textures)
    art = door_art(textures, CARVED)
    numpy.savez(kept + ".npz", height=art.height, glow=art.glow, cell=art.cell)
    told("art")
    parts = {"doors": [door_object(art)]}
    told("doors")
    front, parts["behind"] = masonry(look.stone(textures), look.paving(textures))
    told("masonry")
    pool = solid("water", lambda work: bmesh.ops.create_grid(work, x_segments=1, y_segments=1, size=30, matrix=Matrix.Translation((0, -28.4, YARD - 0.012))), look.water(textures), 0, 0, 1)
    random.seed(SEED)
    heat = look.coals(textures)
    fires = brazier(-BRAZIER["x"], metal, heat) + brazier(BRAZIER["x"], metal, heat)
    parts["bars"] = bars(metal)
    grown: Objects = growth.ivy(textures) + growth.grass(textures)
    told(f"grown {len(grown)}")
    parts["front"] = [*front, pool, *fires, *grown]
    for name, members in parts.items():
        gather(name, members)
    settle([entry for members in parts.values() for entry in members])


def settle(everything: Objects) -> None:
    seen = bpy.context.evaluated_depsgraph_get()
    finished = [(entry, bpy.data.meshes.new_from_object(entry.evaluated_get(seen), preserve_all_data_layers=True, depsgraph=seen)) for entry in everything if entry.modifiers]
    for entry, mesh in finished:
        entry.modifiers.clear()
        entry.data = mesh
    told("settled")


def gather(name: str, members: Objects) -> None:
    group = bpy.data.collections.get(name)
    if group is None:
        group = bpy.data.collections.new(name)
        group.use_fake_user = True
    for entry in list(group.objects):
        bpy.data.objects.remove(entry)
    for entry in members:
        group.objects.link(entry)


def dress(textures: str) -> None:
    for name, make in LOOKS.items():
        old = bpy.data.materials.get(name)
        if old is None:
            continue
        old.name = "worn_out"
        old.user_remap(make(textures))
        bpy.data.materials.remove(old)
    for name, members in lights().items():
        gather(f"light_{name}", members)


def main() -> None:
    textures, out, scale_text, samples_text, wanted_text, kept = sys.argv[sys.argv.index("--") + 1 :][:6]
    scale, samples, wanted = float(scale_text), int(samples_text), wanted_text.split(",")
    if os.path.exists(kept):
        bpy.ops.wm.open_mainfile(filepath=kept)
        use_gpu(bpy.context.scene)
    else:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        assemble(bpy.context.scene, textures, kept)
        bpy.ops.wm.save_as_mainfile(filepath=kept)
    dress(textures)
    told("scene")
    scene = bpy.context.scene

    def members(name: str) -> Objects:
        return list(bpy.data.collections[name].objects)

    front, behind, doors, bolts = members("front"), members("behind"), members("doors"), members("bars")
    everything = [*front, *behind, *doors, *bolts]
    heat = next(entry for entry in bpy.data.materials if "coals" in entry.name)
    embers = next(entry for entry in heat.node_tree.nodes if entry.type == "BSDF_PRINCIPLED").inputs["Emission Strength"]

    powers = {entry.name: entry.data.energy for group in GROUPS for entry in members(f"light_{group}")}

    def lit(name: str) -> None:
        for group in GROUPS:
            for entry in members(f"light_{group}"):
                entry.data.energy = powers[entry.name] if group == name else 0.0
        night(scene, name == "cold")
        embers.default_value = 5.0 if name == "fire" else 0.0

    only: list[str] = []

    def layers(window: str, name: str, seen: Objects, gone: Objects, chosen: Iterable[str]) -> None:
        aim(scene, window, scale)
        for group in chosen:
            if only and group not in only and window not in only:
                continue
            shown(everything, seen, [*gone, *(doors + bolts if group == "gap" else [])])
            lit(group)
            shoot(scene, os.path.join(out, f"{window}-{name}-{group}.exr"), samples, True)

    def measured(window: str, name: str, seen: Objects, kind: str, gone: Objects) -> None:
        if only and window not in only:
            return
        aim(scene, window, scale)
        shown(everything, seen, gone)
        scene.view_layers[0].material_override = look.measure(kind)
        shoot(scene, os.path.join(out, f"{window}-{name}-{kind}.exr"), 24, False)
        scene.view_layers[0].material_override = None

    plans: dict[str, Callable[[], object]] = {
        "wide": lambda: layers("wide", "full", everything, [], ("cold", "fire", "bolt")),
        "tall": lambda: layers("tall", "full", everything, [], ("cold", "fire", "bolt")),
        "gaps": lambda: [layers(window, "front", front, [], ("gap",)) for window in ("wide", "tall")],
        "place": lambda: [measured(window, "front", front, "place", [*doors, *bolts]) for window in ("wide", "tall")],
        "passage": lambda: layers("passage", "walls", behind, [], ("cold", "gap")),
        "door": lambda: layers("door", "leaves", [*doors, *bolts], [], ("cold", "fire")),
        "bare": lambda: layers("door", "bare", doors, bolts, ("cold", "fire", "bolt")),
        "bars": lambda: measured("door", "bars", bolts, "place", doors),
    }
    for entry in wanted:
        name, *only[:] = entry.split("-")
        plans[name]()


main()
