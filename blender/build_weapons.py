import math
import sys
from typing import Sequence

import bmesh
import bpy
from bpy.types import Material, Object
from mathutils import Vector

Color = tuple[float, float, float]
Point = tuple[float, float, float]
Ring = tuple[Point, Point, Point, Point]

STEEL: Color = (0.62, 0.65, 0.7)
EDGE: Color = (0.86, 0.88, 0.9)
DARK_STEEL: Color = (0.2, 0.21, 0.24)
RUST: Color = (0.32, 0.17, 0.09)
BRONZE: Color = (0.48, 0.34, 0.14)
LEATHER: Color = (0.13, 0.08, 0.05)
WOOD: Color = (0.17, 0.11, 0.07)
BONE: Color = (0.62, 0.58, 0.47)
HEX: Color = (0.62, 0.3, 1.0)
FIELD_HEX: Color = (0.34, 0.10, 0.74)
SHIELD_OFFSET: float = 0.07
AXE: dict[str, float] = {
    "head_z": 0.43,
    "reach": 0.16,
}
MACE: dict[str, float] = {
    "head_z": 0.43,
    "flanges": 6,
    "flange_out": 0.044,
    "flange_depth": 0.06,
    "flange_thickness": 0.012,
    "flange_height": 0.13,
}
CROSSBOW: dict[str, float] = {
    "side": -0.003,
    "deck": 0.074,
    "rail": 0.1,
    "prod_x": 0.33,
    "prod_z": 0.078,
    "span": 0.25,
    "sweep": 0.085,
    "nut_x": 0.06,
    "bolt_tip": 0.4,
}


def material(name: str, color: Color, metallic: float, roughness: float, emission: float = 0.0) -> Material:
    made: Material = bpy.data.materials.new(name)
    made.use_nodes = True
    shader = made.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = (color[0], color[1], color[2], 1.0)
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Roughness"].default_value = roughness
    if emission > 0.0:
        shader.inputs["Emission Color"].default_value = (color[0], color[1], color[2], 1.0)
        shader.inputs["Emission Strength"].default_value = emission
    return made


def finish(obj: Object, made: Material) -> Object:
    obj.data.materials.append(made)
    return obj


def blade(name: str, base: float, length: float, width: float, tip_width: float, thickness: float, made: Material) -> Object:
    mesh = bpy.data.meshes.new(name)
    shoulder: float = base + length * 0.82
    ring = lambda z, w: [(-w / 2, 0.0, z), (0.0, -thickness / 2, z), (w / 2, 0.0, z), (0.0, thickness / 2, z)]
    verts: list[tuple[float, float, float]] = ring(base, width) + ring(shoulder, tip_width) + [(0.0, 0.0, base + length)]
    faces: list[Sequence[int]] = [(3, 2, 1, 0)]
    for side in range(4):
        after: int = (side + 1) % 4
        faces.append((side, after, after + 4, side + 4))
        faces.append((side + 4, after + 4, 8))
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj: Object = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return finish(obj, made)


def box(name: str, size: tuple[float, float, float], z: float, made: Material, x: float = 0.0, y: float = 0.0) -> Object:
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(x, y, z))
    obj: Object = bpy.context.active_object
    obj.name = name
    obj.scale = size
    return finish(obj, made)


def rod(name: str, radius: float, top_radius: float, depth: float, z: float, made: Material, sides: int = 10) -> Object:
    bpy.ops.mesh.primitive_cone_add(vertices=sides, radius1=radius, radius2=top_radius, depth=depth, location=(0.0, 0.0, z))
    obj: Object = bpy.context.active_object
    obj.name = name
    return finish(obj, made)


def ball(name: str, radius: float, z: float, made: Material, squash: float = 1.0, y: float = 0.0) -> Object:
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=radius, location=(0.0, y, z))
    obj: Object = bpy.context.active_object
    obj.name = name
    obj.scale = (1.0, 1.0, squash)
    return finish(obj, made)


def cut_crystal(name: str, z: float, made: Material) -> Object:
    sides: int = 8
    angles: list[float] = [side * math.tau / sides for side in range(sides)]
    points: list[Point] = [
        (math.cos(angle) * 0.054 * radius, math.sin(angle) * 0.06 * radius, z + height)
        for height, radius in [(-0.039, 0.86), (0.035, 1.0)]
        for angle in angles
    ]
    points.extend([(-0.006, 0.0, z - 0.09), (0.009, -0.004, z + 0.09)])
    faces: list[Sequence[int]] = []
    for side in range(sides):
        after: int = (side + 1) % sides
        faces.extend([(after, side, sides * 2), (side, after, after + sides, side + sides), (side + sides, after + sides, sides * 2 + 1)])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], faces)
    mesh.update()
    obj: Object = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return finish(obj, made)


def prong(name: str, angle: float, z: float, made: Material) -> Object:
    bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.022, radius2=0.004, depth=0.2, location=(0.0, 0.0, 0.0))
    obj: Object = bpy.context.active_object
    obj.name = name
    obj.rotation_euler = (0.42, 0.0, angle)
    obj.location = (-0.055 * math.sin(angle), -0.055 * math.cos(angle), z)
    return finish(obj, made)


def beam(name: str, start: Point, end: Point, width: float, thickness: float, made: Material) -> Object:
    along: Vector = Vector(end) - Vector(start)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(Vector(start) + Vector(end)) / 2)
    obj: Object = bpy.context.active_object
    obj.name = name
    obj.scale = (along.length, width, thickness)
    obj.rotation_euler = along.to_track_quat("X", "Z").to_euler()
    return finish(obj, made)


def spike(name: str, base: Point, length: float, radius: float, made: Material) -> Object:
    bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=radius, radius2=0.001, depth=length, location=(base[0] + length / 2, base[1], base[2]))
    obj: Object = bpy.context.active_object
    obj.name = name
    obj.rotation_euler = (0.0, math.pi / 2, 0.0)
    return finish(obj, made)


def flange(name: str, angle: float, z: float, made: Material) -> Object:
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(MACE["flange_out"] * math.cos(angle), MACE["flange_out"] * math.sin(angle), z))
    obj: Object = bpy.context.active_object
    obj.name = name
    obj.scale = (MACE["flange_depth"], MACE["flange_thickness"], MACE["flange_height"])
    obj.rotation_euler = (0.0, 0.0, angle)
    return finish(obj, made)


def wedge(x: float, z: float, thickness: float, height: float) -> Ring:
    return ((x, -thickness / 2, z - height / 2), (x, thickness / 2, z - height / 2), (x, thickness / 2, z + height / 2), (x, -thickness / 2, z + height / 2))


def across(x: float, z: float, width: float, height: float) -> Ring:
    y: float = CROSSBOW["side"]
    return ((x, y - width / 2, z - height / 2), (x, y + width / 2, z - height / 2), (x, y + width / 2, z + height / 2), (x, y - width / 2, z + height / 2))


def level(x: float, z: float, length: float, width: float) -> Ring:
    y: float = CROSSBOW["side"]
    return ((x - length / 2, y - width / 2, z), (x + length / 2, y - width / 2, z), (x + length / 2, y + width / 2, z), (x - length / 2, y + width / 2, z))


def loft(name: str, rings: Sequence[Ring], made: Material) -> Object:
    mesh = bpy.data.meshes.new(name)
    verts: list[Point] = [corner for ring in rings for corner in ring]
    faces: list[Sequence[int]] = [(0, 1, 2, 3), tuple(len(verts) - 4 + corner for corner in (3, 2, 1, 0))]
    for index in range(len(rings) - 1):
        low: int = index * 4
        for side in range(4):
            after: int = (side + 1) % 4
            faces.append((low + side, low + after, low + after + 4, low + side + 4))
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj: Object = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return finish(obj, made)


def bell_stay(name: str, angle: float, bone: Material) -> Object:
    rings: list[Ring] = []
    x, y = math.cos(angle), math.sin(angle)
    for height, reach, width in ((0.92, 0.025, 0.036), (1.08, 0.25, 0.050), (1.39, 0.29, 0.042), (1.62, 0.15, 0.030), (1.68, 0.0, 0.025)):
        rings.append((
            (reach * x - width * y, reach * y + width * x, height),
            ((reach + width) * x, (reach + width) * y, height),
            (reach * x + width * y, reach * y - width * x, height),
            ((reach - width) * x, (reach - width) * y, height),
        ))
    return loft(name, rings, bone)


def limb(name: str, side: float, made: Material) -> list[Object]:
    y: float = CROSSBOW["side"]
    root: Point = (CROSSBOW["prod_x"], y, CROSSBOW["prod_z"])
    elbow: Point = (CROSSBOW["prod_x"] - 0.012, y + side * CROSSBOW["span"] * 0.5, CROSSBOW["prod_z"])
    tip: Point = (CROSSBOW["prod_x"] - CROSSBOW["sweep"], y + side * CROSSBOW["span"], CROSSBOW["prod_z"])
    return [
        beam(f"{name}_inner", root, elbow, 0.03, 0.016, made),
        beam(f"{name}_outer", elbow, tip, 0.022, 0.012, made),
    ]


def unwrap(mesh: bmesh.types.BMesh) -> None:
    layer = mesh.loops.layers.uv.verify()
    for face in mesh.faces:
        ax: float = abs(face.normal.x)
        ay: float = abs(face.normal.y)
        az: float = abs(face.normal.z)
        for loop in face.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                loop[layer].uv = (co.x, co.y)
            elif ax >= ay:
                loop[layer].uv = (co.y, co.z)
            else:
                loop[layer].uv = (co.x, co.z)


def export(name: str, parts: list[Object], directory: str) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.ops.object.join()
    joined: Object = bpy.context.active_object
    joined.name = name
    mesh = bmesh.new()
    mesh.from_mesh(joined.data)
    bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces)
    unwrap(mesh)
    mesh.to_mesh(joined.data)
    mesh.free()
    bpy.ops.export_scene.gltf(filepath=f"{directory}/{name}.glb", export_format="GLB", use_selection=True, export_apply=True, export_yup=True)
    bpy.data.objects.remove(joined, do_unlink=True)


def hex_staff(name: str, crystal: Object, wood: Material, bone: Material, dark: Material, directory: str) -> None:
    export(
        name,
        [
            rod("shaft", 0.02, 0.026, 1.75, 0.2, wood, 8),
            ball("knot", 0.04, 1.05, wood, 1.3),
            prong("prong_a", 0.0, 1.16, bone),
            prong("prong_b", 2.094, 1.16, bone),
            prong("prong_c", 4.188, 1.16, bone),
            crystal,
            ball("ferrule", 0.028, -0.67, dark, 1.0),
        ],
        directory,
    )


def chamfer(obj: Object, width: float) -> Object:
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    cut = obj.modifiers.new("forged_edge", "BEVEL")
    cut.width = width
    cut.segments = 2
    cut.limit_method = "ANGLE"
    bpy.ops.object.modifier_apply(modifier=cut.name)
    return obj


def grip(center: float, length: float, radius: float, leather: Material, bronze: Material) -> list[Object]:
    turns: int = round(length / 0.025)
    pitch: float = length / turns
    parts: list[Object] = [rod("grip", radius * 0.95, radius * 0.95, length, center, leather, 16)]
    for i in range(turns):
        z: float = center - length / 2 + (i + 0.5) * pitch
        wrap = rod("binding", radius, radius * 0.96, pitch * 0.99, z, leather, 16)
        wrap.rotation_euler.x = 0.16
        parts.append(wrap)
    for side in [-1, 1]:
        parts.append(rod("grip_ring", radius * 1.06, radius * 1.06, 0.012, center + side * length / 2, bronze, 20))
    return parts


def war_head(dark: Material, rust: Material, bronze: Material) -> list[Object]:
    parts: list[Object] = [chamfer(box("anvil", (0.285, 0.144, 0.16), 0.98, dark), 0.023)]
    for side in [-1, 1]:
        parts.extend([
            chamfer(box("poll", (0.048, 0.18, 0.202), 0.98, rust, side * 0.145), 0.014),
            chamfer(box("strike", (0.028, 0.195, 0.22), 0.98, dark, side * 0.173), 0.009),
            chamfer(box("die", (0.014, 0.157, 0.18), 0.98, rust, side * 0.186), 0.006),
            chamfer(box("binding", (0.014, 0.155, 0.17), 0.98, bronze, side * 0.105), 0.005),
        ])
        for z in [0.932, 1.028]:
            for y in [-0.072, 0.072]:
                parts.append(chamfer(box("inlay", (0.085, 0.007, 0.009), z, bronze, side * 0.065, y), 0.002))
    return parts


def seal(dark: Material, bronze: Material) -> list[Object]:
    parts: list[Object] = [chamfer(box("socket", (0.098, 0.18, 0.186), 0.98, dark), 0.016)]
    for side in [-1, 1]:
        for size, depth, material in [(0.089, 0.091, bronze), (0.066, 0.098, dark), (0.03, 0.104, bronze)]:
            stone = chamfer(box("lozenge", (size, 0.012, size), 0.98, material, 0, side * depth), 0.003)
            stone.rotation_euler.y = math.pi / 4
            parts.append(stone)
    return parts


def maul(name: str, head: list[Object], dark: Material, bronze: Material, leather: Material, wood: Material, directory: str) -> None:
    export(
        name,
        [
            rod("shaft", 0.024, 0.022, 1.25, 0.4, wood, 20),
            *head,
            *seal(dark, bronze),
            rod("ferrule", 0.027, 0.041, 0.176, 0.804, dark, 16),
            rod("shoulder", 0.041, 0.053, 0.04, 0.873, bronze, 16),
            rod("throat", 0.03, 0.03, 0.016, 0.721, bronze, 16),
            rod("crown", 0.043, 0.029, 0.028, 1.08, bronze, 16),
            rod("pin", 0.027, 0.016, 0.018, 1.103, dark, 16),
            *grip(-0.05, 0.28, 0.028, leather, bronze),
            *grip(0.394, 0.16, 0.026, leather, bronze),
            rod("pommel", 0.036, 0.026, 0.045, -0.216, dark, 16),
            rod("button", 0.019, 0.036, 0.022, -0.249, bronze, 16),
        ],
        directory,
    )


def axe(name: str, profile: Sequence[Ring], steel: Material, edge: Material, dark: Material, leather: Material, wood: Material, directory: str) -> None:
    head: float = AXE["head_z"]
    export(
        name,
        [
            rod("haft", 0.017, 0.014, 0.64, 0.17, wood, 8),
            rod("wrap", 0.02, 0.019, 0.17, 0.0, leather, 8),
            loft("head", profile[:3], steel),
            loft("edge", profile[2:], edge),
            box("poll", (0.05, 0.034, 0.062), head, dark, -0.03),
            ball("cap", 0.02, 0.49, dark, 0.8),
            ball("butt", 0.022, -0.15, dark, 0.9),
        ],
        directory,
    )


def build(directory: str) -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    steel: Material = material("steel", STEEL, 0.95, 0.32)
    edge: Material = material("edge", EDGE, 0.95, 0.2)
    dark: Material = material("dark_steel", DARK_STEEL, 0.9, 0.45)
    rust: Material = material("rust", RUST, 0.55, 0.85)
    bronze: Material = material("bronze", BRONZE, 0.9, 0.4)
    leather: Material = material("leather", LEATHER, 0.0, 0.8)
    wood: Material = material("wood", WOOD, 0.0, 0.85)
    bone: Material = material("bone", BONE, 0.0, 0.7)
    hex_glow: Material = material("hex_glow", HEX, 0.0, 0.3, 6.0)

    export(
        "sword_1h",
        [
            blade("blade", 0.1, 0.86, 0.058, 0.04, 0.014, steel),
            box("guard", (0.21, 0.03, 0.026), 0.09, bronze),
            rod("grip", 0.016, 0.014, 0.16, 0.0, leather),
            ball("pommel", 0.027, -0.1, bronze, 0.8),
        ],
        directory,
    )
    export(
        "broadsword",
        [
            blade("blade_edge", 0.1, 0.8, 0.105, 0.08, 0.012, edge),
            blade("blade", 0.1, 0.78, 0.07, 0.052, 0.02, steel),
            box("guard", (0.24, 0.036, 0.03), 0.09, dark),
            rod("grip", 0.018, 0.016, 0.17, 0.0, leather),
            ball("pommel", 0.032, -0.1, dark, 0.8),
        ],
        directory,
    )
    export(
        "greatsword",
        [
            blade("blade", 0.2, 1.3, 0.085, 0.06, 0.018, steel),
            box("guard", (0.34, 0.04, 0.035), 0.185, dark),
            box("guard_core", (0.07, 0.05, 0.07), 0.185, bronze),
            rod("grip", 0.019, 0.017, 0.34, 0.0, leather),
            ball("pommel", 0.036, -0.19, dark, 0.9),
        ],
        directory,
    )
    export(
        "rusted_blade",
        [
            blade("blade", 0.08, 0.6, 0.06, 0.095, 0.012, rust),
            box("guard", (0.11, 0.028, 0.02), 0.07, rust),
            rod("grip", 0.016, 0.015, 0.14, 0.0, leather),
        ],
        directory,
    )
    hex_staff("hex_staff", ball("crystal", 0.06, 1.2, hex_glow, 1.5), wood, bone, dark, directory)
    hex_shader = next(node for node in hex_glow.node_tree.nodes if node.type == "BSDF_PRINCIPLED")
    hex_shader.inputs["Base Color"].default_value = (*FIELD_HEX, 1.0)
    hex_shader.inputs["Emission Color"].default_value = (*FIELD_HEX, 1.0)
    hex_shader.inputs["Emission Strength"].default_value = 0.6
    hex_staff("field_hex_staff", cut_crystal("crystal", 1.2, hex_glow), wood, bone, dark, directory)
    maul(
        "war_maul",
        war_head(dark, rust, bronze),
        dark,
        bronze,
        leather,
        wood,
        directory,
    )
    quarry_back: Ring = wedge(-0.151, 1.009, 0.12, 0.119)
    quarry_face: Ring = wedge(0.151, 0.98, 0.164, 0.188)
    maul(
        "quarry_maul",
        [
            chamfer(loft("head", [quarry_back, quarry_face], dark), 0.009),
            chamfer(loft("face_a", [quarry_face, wedge(0.185, 0.981, 0.19, 0.245)], rust), 0.009),
            chamfer(loft("face_b", [wedge(-0.185, 1.006, 0.106, 0.108), quarry_back], rust), 0.009),
        ],
        dark,
        bronze,
        leather,
        wood,
        directory,
    )
    export(
        "tower_shield",
        [
            box("board", (0.62, 0.05, 1.02), 0.12, wood, 0.0, SHIELD_OFFSET),
            box("rim_top", (0.66, 0.062, 0.05), 0.63, dark, 0.0, SHIELD_OFFSET),
            box("rim_bottom", (0.66, 0.062, 0.05), -0.39, dark, 0.0, SHIELD_OFFSET),
            box("rim_left", (0.05, 0.062, 1.07), 0.12, dark, -0.305, SHIELD_OFFSET),
            box("rim_right", (0.05, 0.062, 1.07), 0.12, dark, 0.305, SHIELD_OFFSET),
            box("brace", (0.56, 0.058, 0.06), 0.12, rust, 0.0, SHIELD_OFFSET),
            ball("boss", 0.11, 0.12, dark, 1.0, SHIELD_OFFSET * 1.4),
            rod("grip", 0.016, 0.016, 0.2, 0.0, leather),
            box("strap_top", (0.034, SHIELD_OFFSET * 0.75, 0.03), 0.085, leather, 0.0, SHIELD_OFFSET * 0.36),
            box("strap_bottom", (0.034, SHIELD_OFFSET * 0.75, 0.03), -0.085, leather, 0.0, SHIELD_OFFSET * 0.36),
        ],
        directory,
    )
    export(
        "bone_javelin",
        [
            rod("shaft", 0.014, 0.012, 1.5, 0.35, wood, 6),
            rod("point", 0.03, 0.002, 0.3, 1.25, bone, 6),
            box("binding", (0.04, 0.04, 0.06), 1.09, leather),
        ],
        directory,
    )
    export(
        "echo_bell_staff",
        [
            rod("haft", 0.026, 0.034, 1.62, 0.17, wood, 8),
            rod("binding", 0.049, 0.047, 0.14, 0.94, wood, 8),
            *[bell_stay(f"stay_{index}", index * math.tau / 3, bone) for index in range(3)],
            rod("hanger", 0.018, 0.018, 0.18, 1.57, bronze, 8),
            rod("bell", 0.135, 0.049, 0.21, 1.40, bronze, 12),
            rod("lip", 0.157, 0.129, 0.047, 1.29, bronze, 12),
            ball("clapper", 0.041, 1.25, bronze),
        ],
        directory,
    )
    head: float = AXE["head_z"]
    reach: float = AXE["reach"]
    axe(
        "hand_axe",
        [
            wedge(0.0, head, 0.036, 0.08),
            wedge(reach * 0.45, head - 0.004, 0.016, 0.075),
            wedge(reach * 0.8, head - 0.02, 0.008, 0.13),
            wedge(reach, head - 0.03, 0.002, 0.19),
        ],
        steel,
        edge,
        dark,
        leather,
        wood,
        directory,
    )
    axe(
        "bearded_axe",
        [
            wedge(0.0, head, 0.036, 0.08),
            wedge(reach * 0.45, head - 0.0165, 0.016, 0.101),
            wedge(reach * 0.8, head - 0.048, 0.008, 0.186),
            wedge(reach, head - 0.058, 0.002, 0.246),
        ],
        steel,
        edge,
        dark,
        leather,
        wood,
        directory,
    )
    crown: float = MACE["head_z"]
    export(
        "flanged_mace",
        [
            rod("haft", 0.016, 0.015, 0.52, 0.12, wood, 16),
            *grip(0.0, 0.17, 0.019, leather, bronze),
            rod("core", 0.034, 0.03, 0.17, crown, dark, 8),
            *[chamfer(flange(f"flange_{index}", index * 2 * math.pi / MACE["flanges"], crown, steel), 0.005) for index in range(int(MACE["flanges"]))],
            ball("crown", 0.032, crown + 0.1, steel, 0.7),
            rod("collar", 0.021, 0.035, 0.055, crown - 0.109, dark, 16),
            rod("rim", 0.041, 0.041, 0.014, crown - 0.082, bronze, 20),
            rod("crest", 0.037, 0.034, 0.013, crown + 0.082, bronze, 20),
            rod("ring", 0.023, 0.023, 0.011, crown - 0.137, bronze, 16),
            ball("pommel", 0.026, -0.12, dark, 0.8),
        ],
        directory,
    )
    side: float = CROSSBOW["side"]
    string_x: float = CROSSBOW["prod_x"] - CROSSBOW["sweep"]
    nut: Point = (CROSSBOW["nut_x"], side, CROSSBOW["rail"])
    shaft_z: float = CROSSBOW["rail"] + 0.004
    export(
        "hand_crossbow",
        [
            loft("grip", [level(-0.0288, -0.058, 0.017, 0.016), level(-0.009, 0.011, 0.022, 0.018), level(0.0022, 0.054, 0.023, 0.018)], leather),
            loft("butt_cap", [level(-0.031, -0.066, 0.021, 0.02), level(-0.0288, -0.058, 0.021, 0.02)], dark),
            loft(
                "tiller",
                [across(-0.11, 0.07, 0.03, 0.036), across(-0.06, 0.074, 0.038, 0.044), across(0.05, 0.074, 0.036, 0.04), across(0.3, 0.076, 0.03, 0.034), across(0.37, 0.078, 0.026, 0.028)],
                wood,
            ),
            beam("tickler", (0.031, side, 0.054), (0.037, side, 0.031), 0.006, 0.005, dark),
            box("lock", (0.036, 0.04, 0.012), CROSSBOW["rail"] - 0.006, bronze, CROSSBOW["nut_x"], side),
            box("binding", (0.03, 0.046, 0.05), CROSSBOW["prod_z"], bronze, CROSSBOW["prod_x"], side),
            *limb("limb_left", 1.0, dark),
            *limb("limb_right", -1.0, dark),
            beam("string_left", (string_x, side + CROSSBOW["span"], CROSSBOW["prod_z"] + 0.008), nut, 0.005, 0.005, bone),
            beam("string_right", (string_x, side - CROSSBOW["span"], CROSSBOW["prod_z"] + 0.008), nut, 0.005, 0.005, bone),
            beam("bolt_shaft", (CROSSBOW["nut_x"], side, shaft_z), (CROSSBOW["bolt_tip"], side, shaft_z), 0.009, 0.009, wood),
            spike("bolt_head", (CROSSBOW["bolt_tip"], side, shaft_z), 0.06, 0.014, steel),
            beam("fletch_flat", (CROSSBOW["nut_x"] + 0.004, side, shaft_z), (CROSSBOW["nut_x"] + 0.07, side, shaft_z), 0.03, 0.002, bone),
            beam("fletch_up", (CROSSBOW["nut_x"] + 0.004, side, shaft_z + 0.008), (CROSSBOW["nut_x"] + 0.07, side, shaft_z + 0.008), 0.002, 0.018, bone),
        ],
        directory,
    )


build(sys.argv[sys.argv.index("--") + 1])
