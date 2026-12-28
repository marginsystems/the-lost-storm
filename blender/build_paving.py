import math
import os
import sys

from mathutils import Vector

sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from environment_kit import Kit, export

Point = tuple[float, float]
CYCLE: float = math.tau
HOURS: tuple[str, ...] = ("XII", "XI", "X", "IX", "VIII", "VII", "VI", "V", "IV", "III", "II", "I")
RADIUS: float = 4.48
STEP: float = CYCLE / 48
MISSING: set[int] = {5, 6, 18, 26, 27, 36, 42}
SUNK: set[int] = {4, 7, 17, 25, 28, 35, 41, 43, 45}
DRAIN_LENGTH: float = 6
SEED: int = 7193


def slab(kit: Kit, part: str, path: list[Point], z: float, bevel: float, rough: float = 0.0) -> None:
    mesh = kit.mesh(part)
    middle = sum((Vector(p) for p in path), Vector((0, 0))) / len(path)
    vertices = []
    for x, y in path:
        direction = (middle - Vector((x, y))).normalized()
        inset = bevel * (1 + kit.spread(rough))
        height = z + kit.spread(rough * 0.007)
        vertices.append((
            mesh.verts.new((x, y, z - max(0.05, bevel * 2))),
            mesh.verts.new((x, y, height - inset * 0.6)),
            mesh.verts.new((x + direction.x * inset, y + direction.y * inset, height)),
        ))
    if (Vector(path[1]) - Vector(path[0])).cross(Vector(path[2]) - Vector(path[1])) < 0:
        vertices.reverse()
    for i, row in enumerate(vertices):
        previous = vertices[i - 1]
        for level in (0, 1):
            mesh.faces.new((previous[level], row[level], row[level + 1], previous[level + 1]))
    mesh.faces.new(tuple(row[-1] for row in vertices))


def worn(kit: Kit, path: list[Point], bite: float) -> list[Point]:
    points: list[Point] = []
    for i, point in enumerate(path):
        p = Vector(point)
        for j in (i - 1, (i + 1) % len(path)):
            other = Vector(path[j])
            pos = p + (other - p) * min(0.36, kit.rng.uniform(0.15, 1) * bite / (other - p).length)
            points.append((pos.x, pos.y))
    return points


def polar(r: float, a: float) -> Point:
    return (r * math.cos(a), r * math.sin(a))


def at(a: float, r: float, t: float) -> Point:
    return (r * math.cos(a) - t * math.sin(a), r * math.sin(a) + t * math.cos(a))


def arc(kit: Kit, name: str, a: float, r: float, width: float, span: float, top: float, bevel: float, chip: float = 0) -> None:
    ends = (a - span / 2, a + span / 2)
    inside = r - width / 2
    outside = r + width / 2
    path = [polar(inside, ends[0]), polar(outside, ends[0]), polar(outside, ends[1]), polar(inside, ends[1])]
    if chip:
        path = worn(kit, path, chip)
    slab(kit, name, path, top, bevel, 0.6 if chip else 0)


def stroke(kit: Kit, a: float, t: float, top: float, slant: float) -> None:
    path = [at(a, RADIUS + y * 0.181, t + y * slant + x * 0.023) for x, y in ((-1, -1), (-1, 1), (1, 1), (1, -1))]
    slab(kit, "gold", path, top, 0.008)


def numeral(kit: Kit, a: float, text: str, top: float) -> None:
    widths = [0.091 if letter == "I" else 0.178 for letter in text]
    pos = sum(widths) * 0.5
    for w, letter in zip(widths, text):
        pos -= w / 2
        if letter == "I":
            stroke(kit, a, pos, top, 0)
        elif letter == "X":
            stroke(kit, a, pos, top, 0.064)
            stroke(kit, a, pos, top + 0.002, -0.064)
        else:
            stroke(kit, a, pos + 0.036, top, 0.03)
            stroke(kit, a, pos - 0.036, top, -0.03)
        pos -= w / 2


def lancet(kit: Kit, a: float, base: float, length: float, top: float) -> None:
    points = [at(a, base, -0.099), at(a, base - length, 0), at(a, base, 0.099)]
    slab(kit, "iron", points, top, 0.016)
    slab(kit, "gold", [at(a, base - 0.023, -0.05), at(a, base - length * 0.78, 0), at(a, base - 0.023, 0.05)], top + 0.007, 0.008)


def dial(kit: Kit) -> None:
    for i in range(48):
        a = math.pi / 2 + i * STEP
        if i not in MISSING:
            sunk = i in SUNK
            top = kit.rng.uniform(0.006, 0.014) if sunk else kit.rng.uniform(0.021, 0.033)
            turn = a + kit.spread(0.004 if sunk else 0.001)
            arc(kit, "stone", turn, RADIUS + kit.spread(0.022 if sunk else 0.006), 0.628, STEP - 0.005, top, 0.022, 0.122 if sunk else 0.072)
            if not sunk:
                for r in (RADIUS - 0.24, RADIUS + 0.24):
                    arc(kit, "gold", turn, r, 0.035, STEP - 0.012, top + 0.007, 0.006)
                if i % 4 == 0:
                    numeral(kit, turn, HOURS[i // 4], top + 0.009)
                else:
                    width = 0.106 if i % 2 == 0 else 0.065
                    slab(kit, "gold", [at(turn, RADIUS + dr * width * 1.65, t * width * 0.61) for dr, t in ((-1, 0), (0, -1), (1, 0), (0, 1))], top + 0.009, 0.012)
        if i % 4 == 0 and i not in MISSING:
            lancet(kit, a, 3.906, 1.28 if i % 12 == 0 else 0.61, 0.028)
        if i not in MISSING and i - 1 not in MISSING:
            arc(kit, "earth", a - STEP / 2, 4.048, 0.18, STEP - 0.004, kit.rng.uniform(0.019, 0.04), 0.017, 0.061)
            if i not in SUNK:
                arc(kit, "gold", a - STEP / 2, 3.947, 0.027, STEP - 0.003, 0.023, 0.006)
        if i not in (3, 4, 5, 15, 16, 25, 26, 30, 37, 38, 39):
            arc(kit, "earth", a + STEP / 2, 4.965, 0.275, STEP - 0.006, kit.rng.uniform(0.012, 0.043), 0.024, 0.105)
        if i in MISSING or i in SUNK:
            for _ in range(kit.rng.randint(4, 9)):
                x, y = polar(RADIUS + kit.spread(0.595), a + kit.spread(0.09))
                width = kit.rng.uniform(0.024, 0.098)
                angle = kit.rng.random() * CYCLE
                chip = [(x + math.cos(angle + j * CYCLE / 4) * width, y + math.sin(angle + j * CYCLE / 4) * width * 0.64) for j in range(4)]
                slab(kit, "stone", chip, kit.rng.uniform(0.009, 0.036), width * 0.32, 0.55)


def drain(kit: Kit) -> None:
    for side in (-1, 1):
        pos = -DRAIN_LENGTH * 0.5
        while pos < DRAIN_LENGTH * 0.5:
            end = min(pos + kit.rng.uniform(0.38, 0.78), DRAIN_LENGTH * 0.5)
            if end > DRAIN_LENGTH * 0.5 - 0.23:
                end = DRAIN_LENGTH * 0.5
            low, high = sorted((side * 0.125, side * kit.rng.uniform(0.38, 0.434)))
            shape = [(pos + 0.01, low), (end - 0.013, low), (end - 0.013, high), (pos + 0.01, high)]
            slab(kit, "stone", worn(kit, shape, 0.089), kit.rng.uniform(0.02, 0.045), 0.033, 0.6)
            pos = end
        for x in (-2.2, 0.8, 2.2):
            kit.box("iron", x, side * 0.111, -0.016, 0.85, 0.034, 0.042)
    for x in (-2.2, 0.8, 2.2):
        for index in range(-4, 5):
            if (x, index) in ((-2.2, 2), (2.2, -3)):
                continue
            kit.box("iron", x + index * 0.098, 0, -0.012, 0.044, 0.202, 0.036, kit.spread(0.052))


def build(directory: str) -> None:
    os.makedirs(directory, exist_ok=True)
    for name, build_mesh in (("broken_dial", dial), ("stone_drain", drain)):
        kit = Kit(SEED)
        build_mesh(kit)
        triangles = export(kit, os.path.join(directory, name + ".glb"))
        print(name, triangles, "triangles")


build(sys.argv[sys.argv.index("--") + 1])
