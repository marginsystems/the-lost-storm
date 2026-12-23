import math
import random
from typing import Callable

import bpy
from mathutils import Matrix, Vector, noise

from title_look import Colour, Material, Shader
from title_stone import STEPS, TOWER, WALL, YARD, flat

Point = tuple[float, float, float]
Surface = Callable[[float, float, float], Point]
Leaf = tuple[tuple[float, float], ...]

LEAF: Leaf = ((0, 0), (0.3, -0.06), (0.52, 0.28), (0.26, 0.42), (0, 1), (-0.26, 0.42), (-0.52, 0.28), (-0.3, -0.06))
HALVES = ((0, 1, 2, 3, 4), (0, 4, 5, 6, 7))
VINE = {"step": 0.055, "sway": 0.42, "climb": 0.16, "spread": 0.085, "fold": 0.3, "stem": 0.011, "branch": 0.03}
BLADE = {"wide": 0.0055, "bend": 0.62, "parts": 3}
GROWTH_SEED = 23


class Sheet:
    def __init__(self) -> None:
        self.points: list[Point] = []
        self.faces: list[tuple[int, ...]] = []

    def lay(self, points: list[Point], faces: tuple[tuple[int, ...], ...]) -> None:
        first = len(self.points)
        self.points.extend(points)
        self.faces.extend(tuple(first + index for index in face) for face in faces)

    def finish(self, name: str, material: Material) -> bpy.types.Object:
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.points, [], self.faces)
        mesh.materials.append(material)
        mesh.update()
        made = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(made)
        return made


def round_tower(side: int) -> Surface:
    def at(along: float, out: float, z: float) -> Point:
        flare = 0.27 * (1 - max(z, 0) / 1.0) ** 1.3 if z < 1.0 else 0.0
        turn = along / TOWER["radius"]
        radius = TOWER["radius"] + flare + out
        return (side * TOWER["x"] + math.sin(turn) * radius, TOWER["y"] - math.cos(turn) * radius, z)

    return at


def straight(front: float) -> Surface:
    def at(along: float, out: float, z: float) -> Point:
        return flat(along, front - out, z)

    return at


def leaf(sheet: Sheet, surface: Surface, along: float, z: float, size: float) -> None:
    out = random.uniform(0.018, 0.075)
    root = Vector(surface(along, out, z))
    across = (Vector(surface(along + 0.05, out, z)) - root).normalized()
    away = (Vector(surface(along, out + 0.05, z)) - root).normalized()
    hang = -math.pi / 2 + random.gauss(0, 0.62)
    lean = random.uniform(0.1, 0.75)
    ahead = (across * math.cos(hang) + Vector((0, 0, 1)) * math.sin(hang)).normalized()
    ahead = (ahead * math.cos(lean) + away * math.sin(lean) * 0.8).normalized()
    beside = ahead.cross(away).normalized()
    beside = Matrix.Rotation(random.gauss(0, 0.4), 3, ahead) @ beside
    lift = beside.cross(ahead).normalized()
    if lift.dot(away) < 0:
        lift = -lift
    sheet.lay([tuple(root + (beside * x + ahead * y + lift * abs(x) * VINE["fold"]) * size) for x, y in LEAF], HALVES)


def stem(sheet: Sheet, surface: Surface, start: tuple[float, float], end: tuple[float, float], thick: float) -> None:
    corners = [surface(along + turn * thick, out * thick + 0.012, z) for along, z in (start, end) for turn, out in ((-1, 0), (0, 1.3), (1, 0))]
    sheet.lay(corners, ((0, 1, 4, 3), (1, 2, 5, 4)))


def vine(leaves: Sheet, wood: Sheet, surface: Surface, root: tuple[float, float], heading: float, length: float, lush: float, limits: tuple[float, float, float], depth: int = 0) -> None:
    along, z = root
    low, high, top = limits
    aim = heading
    gone = 0.0
    while gone < length:
        left = 1 - gone / length
        aim += random.gauss(0, VINE["sway"]) + (heading - aim) * VINE["climb"]
        ahead = along + math.sin(aim) * VINE["step"]
        above = z + math.cos(aim) * VINE["step"]
        if not low < ahead < high or not YARD < above < top:
            aim = heading - (aim - heading) * 0.8
            gone += VINE["step"]
            continue
        stem(wood, surface, (along, z), (ahead, above), VINE["stem"] * (0.35 + 0.65 * left) / (1 + depth))
        thick = 0.55 + 0.9 * max(noise.noise(Vector((ahead * 1.1, above * 1.1, 3.7))) + 0.25, 0)
        for _ in range(int(lush * thick * (0.55 + 0.45 * left) + random.random())):
            leaf(leaves, surface, ahead + random.gauss(0, VINE["spread"]), above + random.gauss(0, VINE["spread"]), random.uniform(0.045, 0.092) * (0.7 + 0.3 * left))
        if depth < 2 and random.random() < VINE["branch"]:
            vine(leaves, wood, surface, (ahead, above), heading + random.choice((-1, 1)) * random.uniform(0.5, 1.25), length * left * random.uniform(0.3, 0.6), lush, limits, depth + 1)
        along, z = ahead, above
        gone += VINE["step"]


def ivy_material(folder: str) -> Material:
    look = Shader("title_ivy", folder)
    island = look.add("ShaderNodeNewGeometry").outputs["Random Per Island"]
    green = look.mix(look.ramp(island, 0, 1), (0.014, 0.03, 0.013), (0.052, 0.082, 0.03))
    other = look.math("FRACT", look.math("MULTIPLY", island, 9.17), 0.0)
    colour = look.mix(look.ramp(other, 0.76, 0.96), green, (0.1, 0.046, 0.018))
    look.out(Base_Color=colour, Roughness=look.ramp(other, 0, 1, 0.3, 0.6), Specular_IOR_Level=0.5)
    return look.material


def wood_material(folder: str) -> Material:
    look = Shader("title_wood", folder)
    look.out(Base_Color=look.mix(look.noise(16, 5, 0.3, 0.7), (0.022, 0.017, 0.012), (0.075, 0.058, 0.042)), Roughness=0.82)
    return look.material


def grass_material(folder: str) -> Material:
    look = Shader("title_grass", folder)
    island = look.add("ShaderNodeNewGeometry").outputs["Random Per Island"]
    pale: Colour = (0.17, 0.14, 0.078)
    look.out(Base_Color=look.mix(look.ramp(island, 0.2, 0.9), (0.036, 0.052, 0.02), pale), Roughness=0.55, Specular_IOR_Level=0.4)
    return look.material


def ivy(folder: str) -> list[bpy.types.Object]:
    random.seed(GROWTH_SEED)
    leaves, wood = Sheet(), Sheet()
    right, left = round_tower(1), round_tower(-1)
    beyond, near = straight(1.5), straight(WALL["front"])
    for _ in range(38):
        vine(leaves, wood, right, (random.gauss(1.8, 0.5), YARD), random.gauss(-0.2, 0.44), random.uniform(1.8, 9.4), 5.2, (-0.6, 3.0, 9.2))
    for _ in range(30):
        vine(leaves, wood, beyond, (random.gauss(9.8, 0.9), YARD), random.gauss(0.14, 0.36), random.uniform(2.4, 7.4), 5.2, (8.9, 14.5, 6.5))
    for _ in range(18):
        vine(leaves, wood, left, (random.gauss(-2.2, 0.36), YARD), random.gauss(0.1, 0.22), random.uniform(1.6, 6.6), 4.6, (-3.0, -0.5, 7.6))
    for middle, spread, count in ((-13.0, 0.5, 13), (-9.9, 0.4, 16), (12.6, 0.6, 10)):
        for _ in range(count):
            vine(leaves, wood, beyond, (random.gauss(middle, spread), 6.05), math.pi + random.gauss(0, 0.3), random.uniform(0.6, 3.4), 5, (-14.6, -8.9, 6.1) if middle < 0 else (8.9, 14.6, 6.1))
    for _ in range(18):
        vine(leaves, wood, near, (random.gauss(-5.4, 0.18), WALL["top"] + 0.1), math.pi + random.gauss(0, 0.26), random.uniform(0.5, 3.4), 4.6, (-5.75, -4.9, WALL["top"] + 0.2))
    return [leaves.finish("ivy", ivy_material(folder)), wood.finish("ivy_wood", wood_material(folder))]


def blade(sheet: Sheet, foot: Vector, tall: float, turn: float, bend: float) -> None:
    ahead = Vector((math.cos(turn), math.sin(turn), 0))
    beside = Vector((-math.sin(turn), math.cos(turn), 0))
    points: list[Point] = []
    for part in range(BLADE["parts"]):
        share = part / BLADE["parts"]
        middle = foot + ahead * bend * tall * share**2 + Vector((0, 0, tall * share * (1 - 0.25 * bend * share)))
        wide = BLADE["wide"] * (1 - 0.55 * share) * (0.7 + tall)
        points += [tuple(middle - beside * wide), tuple(middle + beside * wide)]
    points.append(tuple(foot + ahead * bend * tall + Vector((0, 0, tall * (1 - 0.25 * bend)))))
    sheet.lay(points, ((0, 1, 3, 2), (2, 3, 5, 4), (4, 5, 6)))


def tuft(sheet: Sheet, x: float, y: float, tall: float, count: int) -> None:
    lush = noise.noise(Vector((x * 0.9, y * 0.9, 1.4))) * 0.5 + 0.5
    if random.random() > (lush * 1.5) ** 3:
        return
    tall *= 0.45 + lush
    for _ in range(count):
        foot = Vector((x + random.gauss(0, 0.05), y + random.gauss(0, 0.05), YARD - 0.02))
        blade(sheet, foot, tall * random.uniform(0.45, 1.15), random.uniform(0, math.tau), random.uniform(0.15, BLADE["bend"]))


def grass(folder: str) -> list[bpy.types.Object]:
    random.seed(GROWTH_SEED)
    sheet = Sheet()
    for side in (-1, 1):
        for _ in range(430):
            tuft(sheet, side * random.uniform(8.9, 15.2), 1.42 - abs(random.gauss(0, 0.34)), random.uniform(0.14, 0.46), random.randint(7, 15))
        for _ in range(170):
            turn = random.uniform(-1.5, 1.5)
            reach = TOWER["radius"] + 0.34 + abs(random.gauss(0, 0.17))
            tuft(sheet, side * TOWER["x"] + math.sin(turn) * reach, TOWER["y"] - math.cos(turn) * reach, random.uniform(0.1, 0.36), random.randint(6, 13))
        for _ in range(90):
            step = random.uniform(0, STEPS["count"])
            tuft(sheet, side * (5.95 + 0.3 * step + abs(random.gauss(0, 0.2))), STEPS["front"] - STEPS["run"] * step, random.uniform(0.08, 0.26), random.randint(5, 10))
        for _ in range(110):
            tuft(sheet, side * random.uniform(6.4, 13), random.uniform(-4.4, 0.4), random.uniform(0.05, 0.17), random.randint(4, 8))
    return [sheet.finish("grass", grass_material(folder))]
