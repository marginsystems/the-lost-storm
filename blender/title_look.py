import math
import os

import bpy

Material = bpy.types.Material
Tree = bpy.types.NodeTree
Socket = bpy.types.NodeSocket
Colour = tuple[float, float, float]


class Shader:
    def __init__(self, name: str, folder: str) -> None:
        self.folder = folder
        self.material = bpy.data.materials.new(name)
        self.material.use_nodes = True
        self.tree = self.material.node_tree
        self.end = next(entry for entry in self.tree.nodes if entry.type == "BSDF_PRINCIPLED")

    def add(self, kind: str, **values: object) -> bpy.types.Node:
        made = self.tree.nodes.new(kind)
        for name, value in values.items():
            setattr(made, name, value)
        return made

    def join(self, source: Socket | float | Colour, target: Socket) -> None:
        if isinstance(source, bpy.types.NodeSocket):
            self.tree.links.new(source, target)
        elif isinstance(source, tuple):
            target.default_value = (*source, 1) if target.type == "RGBA" else source
        else:
            target.default_value = source

    def out(self, **values: Socket | float | Colour) -> None:
        for name, value in values.items():
            self.join(value, self.end.inputs[name.replace("_", " ")])

    def where(self) -> Socket:
        return self.add("ShaderNodeNewGeometry").outputs["Position"]

    def boxed(self, name: str, metres: float, plain: bool) -> Socket:
        scale = self.add("ShaderNodeMapping")
        scale.inputs["Scale"].default_value = (1 / metres,) * 3
        self.join(self.where(), scale.inputs["Vector"])
        made = self.add("ShaderNodeTexImage", projection="BOX", projection_blend=0.25)
        made.image = bpy.data.images.load(os.path.join(self.folder, name + ".webp"), check_existing=True)
        if plain:
            made.image.colorspace_settings.name = "Non-Color"
        self.join(scale.outputs["Vector"], made.inputs["Vector"])
        return made.outputs["Color"]

    def noise(self, scale: float, detail: float, low: float, high: float, stretch: tuple[float, float, float] = (1, 1, 1)) -> Socket:
        turn = self.add("ShaderNodeMapping")
        turn.inputs["Scale"].default_value = stretch
        self.join(self.where(), turn.inputs["Vector"])
        made = self.add("ShaderNodeTexNoise")
        made.inputs["Scale"].default_value = scale
        made.inputs["Detail"].default_value = detail
        self.join(turn.outputs["Vector"], made.inputs["Vector"])
        return self.ramp(made.outputs["Fac"], low, high)

    def ramp(self, value: Socket, low: float, high: float, to_low: float = 0, to_high: float = 1) -> Socket:
        made = self.add("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
        for name, number in (("From Min", low), ("From Max", high), ("To Min", to_low), ("To Max", to_high)):
            made.inputs[name].default_value = number
        self.join(value, made.inputs["Value"])
        return made.outputs["Result"]

    def mix(self, amount: Socket | float, one: Socket | Colour, two: Socket | Colour, kind: str = "MIX") -> Socket:
        made = self.add("ShaderNodeMix", data_type="RGBA", blend_type=kind)
        for index, value in ((0, amount), (6, one), (7, two)):
            self.join(value, made.inputs[index])
        return made.outputs[2]

    def math(self, kind: str, one: Socket | float, two: Socket | float) -> Socket:
        made = self.add("ShaderNodeMath", operation=kind, use_clamp=kind in ("ADD", "SUBTRACT"))
        self.join(one, made.inputs[0])
        self.join(two, made.inputs[1])
        return made.outputs["Value"]

    def grey(self, colour: Socket) -> Socket:
        made = self.add("ShaderNodeRGBToBW")
        self.join(colour, made.inputs["Color"])
        return made.outputs["Val"]

    def bump(self, height: Socket, strength: float, distance: float, normal: Socket | None = None) -> Socket:
        made = self.add("ShaderNodeBump")
        made.inputs["Strength"].default_value = strength
        made.inputs["Distance"].default_value = distance
        self.join(height, made.inputs["Height"])
        if normal is not None:
            self.join(normal, made.inputs["Normal"])
        return made.outputs["Normal"]

    def crevice(self, joint: str) -> Socket:
        made = self.add("ShaderNodeAttribute", attribute_type="GEOMETRY", attribute_name=joint)
        ragged = self.math("MULTIPLY", made.outputs["Fac"], self.noise(7, 6, 0.2, 0.62))
        return self.math("SUBTRACT", 1.0, self.math("ADD", ragged, self.math("MULTIPLY", made.outputs["Fac"], 0.45)))

    def facing_up(self) -> Socket:
        split = self.add("ShaderNodeSeparateXYZ")
        self.join(self.add("ShaderNodeNewGeometry").outputs["Normal"], split.inputs["Vector"])
        return split.outputs["Z"]

    def high(self) -> Socket:
        split = self.add("ShaderNodeSeparateXYZ")
        self.join(self.where(), split.inputs["Vector"])
        return split.outputs["Z"]


def stone_base(look: Shader, tint: Colour, strength: float) -> tuple[Socket, Socket, Socket, Socket]:
    rock = look.grey(look.boxed("lichen_rock_color", 1.1, False))
    grain = look.grey(look.boxed("ashlar_color", 0.62, False))
    tone = look.ramp(rock, 0.02, 0.3, 0.42, 1.5)
    island = look.add("ShaderNodeNewGeometry").outputs["Random Per Island"]
    shade = look.ramp(island, 0, 1, 0.48, 1.32)
    colour = look.mix(1, tint, look.math("MULTIPLY", look.math("MULTIPLY", tone, 0.8), shade), "MULTIPLY")
    other = look.math("FRACT", look.math("MULTIPLY", island, 7.31), 0.0)
    colour = look.mix(look.ramp(other, 0.62, 0.95, 0, 0.8), colour, look.mix(1, colour, (1.12, 0.96, 0.78), "MULTIPLY"))
    colour = look.mix(look.noise(1.7, 9, 0.42, 0.68), colour, look.mix(1, colour, (0.56, 0.61, 0.7), "MULTIPLY"))
    streak = look.math("MULTIPLY", look.noise(2.6, 8, 0.44, 0.66, (1, 1, 0.1)), look.noise(0.5, 4, 0.34, 0.6))
    colour = look.mix(look.math("MULTIPLY", streak, 0.85), colour, look.mix(1, colour, (0.2, 0.23, 0.26), "MULTIPLY"))
    lime = look.math("MULTIPLY", look.noise(3.4, 9, 0.58, 0.74, (1, 1, 0.16)), look.noise(0.7, 3, 0.45, 0.62))
    colour = look.mix(look.math("MULTIPLY", lime, 0.4), colour, (0.26, 0.28, 0.28))
    lichen = look.math("MULTIPLY", look.ramp(rock, 0.17, 0.32), look.noise(1.1, 6, 0.5, 0.66))
    colour = look.mix(look.math("MULTIPLY", lichen, 0.55), colour, (0.2, 0.23, 0.2))
    pointy = look.add("ShaderNodeNewGeometry").outputs["Pointiness"]
    edge = look.ramp(pointy, 0.515, 0.57)
    colour = look.mix(look.math("MULTIPLY", edge, 0.42), colour, look.mix(1, colour, (2.2, 2.2, 2.15), "MULTIPLY"))
    hollow = look.crevice("joint")
    colour = look.mix(look.ramp(hollow, 0.15, 0.85, 0.94, 0), colour, (0.006, 0.007, 0.007))
    colour = look.mix(look.ramp(pointy, 0.49, 0.44, 0, 0.8), colour, (0.006, 0.007, 0.008))
    normal = look.bump(rock, 0.7 * strength, 0.035)
    normal = look.bump(grain, 0.34 * strength, 0.012, normal)
    normal = look.bump(look.noise(34, 6, 0.3, 0.7), 0.24 * strength, 0.01, normal)
    return colour, normal, streak, hollow


def stone(folder: str) -> Material:
    look = Shader("title_stone", folder)
    colour, normal, streak, hollow = stone_base(look, (0.145, 0.15, 0.16), 1)
    low = look.ramp(look.high(), 3.4, -0.7)
    moss = look.math("MULTIPLY", look.ramp(look.facing_up(), 0.3, 0.85), look.noise(3.1, 9, 0.4, 0.58))
    creep = look.math("MULTIPLY", look.ramp(hollow, 0.9, 0.4), look.noise(0.9, 7, 0.47, 0.62))
    spread = look.math("MULTIPLY", look.math("MULTIPLY", low, 0.8), look.noise(1.6, 9, 0.5, 0.63))
    grown = look.math("ADD", look.math("ADD", moss, creep), spread)
    furred = look.mix(look.noise(22, 5, 0.35, 0.65), (0.017, 0.027, 0.01), (0.045, 0.062, 0.022))
    colour = look.mix(look.math("MULTIPLY", grown, 0.8), colour, furred)
    colour = look.mix(look.math("MULTIPLY", low, 0.62), colour, look.mix(1, colour, (0.36, 0.4, 0.44), "MULTIPLY"))
    rough = look.math("SUBTRACT", look.math("SUBTRACT", 0.82, look.math("MULTIPLY", streak, 0.42)), look.math("MULTIPLY", low, 0.24))
    look.out(Base_Color=colour, Roughness=rough, Normal=normal, Specular_IOR_Level=0.5)
    return look.material


def paving(folder: str) -> Material:
    look = Shader("title_paving", folder)
    colour, normal, _, hollow = stone_base(look, (0.1, 0.104, 0.112), 0.75)
    grown = look.math("MULTIPLY", look.ramp(hollow, 0.92, 0.4), look.noise(1.3, 7, 0.46, 0.6))
    colour = look.mix(look.math("MULTIPLY", grown, 0.7), colour, (0.022, 0.032, 0.012))
    wet = look.math("MULTIPLY", look.noise(0.55, 5, 0.34, 0.56), look.ramp(look.facing_up(), 0.5, 0.95))
    colour = look.mix(wet, colour, look.mix(1, colour, (0.42, 0.44, 0.48), "MULTIPLY"))
    rough = look.math("SUBTRACT", 0.58, look.math("MULTIPLY", wet, 0.47))
    look.out(Base_Color=colour, Roughness=rough, Normal=normal, Specular_IOR_Level=0.5)
    return look.material


def water(folder: str) -> Material:
    look = Shader("title_water", folder)
    ripple = look.bump(look.noise(5, 3, 0.2, 0.8), 0.05, 0.01)
    look.out(Base_Color=(0.006, 0.008, 0.01), Roughness=0.035, Normal=ripple, Specular_IOR_Level=0.6)
    return look.material


def iron(folder: str) -> Material:
    look = Shader("title_iron", folder)
    rust = look.noise(9, 12, 0.5, 0.74)
    colour = look.mix(rust, (0.06, 0.064, 0.072), (0.09, 0.038, 0.018))
    pointy = look.add("ShaderNodeNewGeometry").outputs["Pointiness"]
    colour = look.mix(look.ramp(pointy, 0.53, 0.6), colour, (0.34, 0.35, 0.37))
    look.out(Base_Color=colour, Metallic=look.ramp(rust, 0, 1, 0.95, 0.2), Roughness=look.ramp(rust, 0, 1, 0.4, 0.8), Normal=look.bump(look.noise(38, 5, 0.3, 0.7), 0.35, 0.006))
    return look.material


def forged(folder: str) -> Material:
    look = Shader("title_forged", folder)
    colour = look.mix(look.noise(4, 6, 0.4, 0.68), (0.105, 0.111, 0.124), (0.05, 0.054, 0.063))
    rust = look.math("MULTIPLY", look.noise(8, 10, 0.6, 0.76), 0.5)
    colour = look.mix(rust, colour, (0.105, 0.046, 0.022))
    pointy = look.add("ShaderNodeNewGeometry").outputs["Pointiness"]
    colour = look.mix(look.ramp(pointy, 0.5, 0.44), colour, (0.016, 0.015, 0.016))
    colour = look.mix(look.ramp(pointy, 0.515, 0.57), colour, (0.46, 0.475, 0.5))
    look.out(Base_Color=colour, Metallic=look.ramp(rust, 0, 0.5, 0.96, 0.4), Roughness=look.ramp(rust, 0, 0.5, 0.36, 0.7), Normal=look.bump(look.noise(21, 3, 0.25, 0.75), 0.42, 0.008))
    return look.material


def bronze(folder: str) -> Material:
    look = Shader("title_bronze", folder)
    colour = look.mix(look.noise(6, 6, 0.4, 0.7), (0.4, 0.225, 0.085), (0.19, 0.103, 0.042))
    pointy = look.add("ShaderNodeNewGeometry").outputs["Pointiness"]
    hollow = look.ramp(pointy, 0.495, 0.43)
    colour = look.mix(hollow, colour, (0.03, 0.052, 0.047))
    colour = look.mix(look.ramp(pointy, 0.515, 0.57), colour, (0.86, 0.56, 0.25))
    look.out(Base_Color=colour, Metallic=look.ramp(hollow, 0, 1, 1.0, 0.3), Roughness=look.ramp(hollow, 0, 1, 0.29, 0.8), Normal=look.bump(look.noise(34, 4, 0.3, 0.7), 0.2, 0.004))
    return look.material


def glow(name: str, colour: Colour, strength: float) -> Material:
    made = bpy.data.materials.new(name)
    made.use_nodes = True
    tree = made.node_tree
    tree.nodes.clear()
    light = tree.nodes.new("ShaderNodeEmission")
    light.inputs["Color"].default_value = (*colour, 1)
    light.inputs["Strength"].default_value = strength
    end = tree.nodes.new("ShaderNodeOutputMaterial")
    tree.links.new(light.outputs["Emission"], end.inputs["Surface"])
    return made


def coals(folder: str) -> Material:
    look = Shader("title_coals", folder)
    heat = look.noise(13, 5, 0.42, 0.68)
    tone = look.add("ShaderNodeValToRGB")
    ramp = tone.color_ramp
    ramp.elements[0].color = (0.02, 0.003, 0.0, 1)
    ramp.elements[1].color = (1, 0.42, 0.08, 1)
    middle = ramp.elements.new(0.45)
    middle.color = (0.7, 0.09, 0.008, 1)
    look.join(heat, tone.inputs["Fac"])
    look.out(Base_Color=(0.02, 0.016, 0.014), Roughness=0.9, Emission_Color=tone.outputs["Color"], Emission_Strength=5.0)
    return look.material


def measure(kind: str) -> Material:
    made = bpy.data.materials.new("measure_" + kind)
    made.cycles.emission_sampling = "NONE"
    made.use_nodes = True
    tree = made.node_tree
    tree.nodes.clear()
    light = tree.nodes.new("ShaderNodeEmission")
    end = tree.nodes.new("ShaderNodeOutputMaterial")
    tree.links.new(light.outputs["Emission"], end.inputs["Surface"])
    face = tree.nodes.new("ShaderNodeNewGeometry")
    tree.links.new(face.outputs["Position" if kind == "place" else "Normal"], light.inputs["Color"])
    return made


def pictured(name: str, image: bpy.types.Image) -> tuple[Material, Tree, bpy.types.Node]:
    made = bpy.data.materials.new(name)
    made.use_nodes = True
    tree = made.node_tree
    node = tree.nodes.new("ShaderNodeTexImage")
    node.image = image
    node.interpolation = "Linear"
    return made, tree, node


def tilt(degrees: float) -> float:
    return math.radians(degrees)
