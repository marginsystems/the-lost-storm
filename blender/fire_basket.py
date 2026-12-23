import math

import bmesh
from bmesh.types import BMVert
from mathutils import Matrix, Vector

from environment_kit import Kit
from masonry import Profile

Loop = tuple[tuple[float, float], ...]

BASKET_BARS: int = 11
BASKET_LEGS: int = 3
BASKET_BOWL: Profile = ((0.1, 0.74), (0.24, 0.76), (0.4, 0.88), (0.47, 1.0))
BASKET_LEG: Profile = ((0.54, 0.0), (0.46, 0.05), (0.27, 0.44), (0.24, 0.66), (0.42, 0.93))
BASKET_COALS: tuple[tuple[int, float, float], ...] = ((13, 0.41, 1.15), (8, 0.28, 1.2), (4, 0.12, 1.25))


def lathe(kit: Kit, name: str, loop: Loop, segments: int, closed: bool) -> None:
    mesh = kit.mesh(name)
    rings: list[list[BMVert]] = [[mesh.verts.new((radius * math.cos(math.tau * side / segments), radius * math.sin(math.tau * side / segments), z)) for side in range(segments)] for radius, z in loop]
    pairs: list[tuple[list[BMVert], list[BMVert]]] = list(zip(rings, rings[1:]))
    if closed:
        pairs.append((rings[-1], rings[0]))
    for low, high in pairs:
        for side in range(segments):
            mesh.faces.new((low[side - 1], low[side], high[side], high[side - 1])).smooth = True


def hoop(kit: Kit, radius: float, bottom: float, deep: float, tall: float, flare: float, segments: int) -> None:
    lathe(kit, "iron", ((radius, bottom), (radius + deep, bottom), (radius + deep + flare, bottom + tall), (radius + flare, bottom + tall)), segments, True)


def coal(kit: Kit, name: str, x: float, y: float, z: float, size: float) -> None:
    turn: Matrix = kit.placed(x, y, z, kit.rng.random() * math.tau, kit.spread(0.5), kit.spread(0.5))
    made = bmesh.ops.create_icosphere(kit.mesh(name), subdivisions=1, radius=1.0, matrix=turn @ Matrix.Diagonal((size, size * (0.72 + kit.rng.random() * 0.2), size * (0.62 + kit.rng.random() * 0.2), 1.0)))
    for vert in made["verts"]:
        vert.co += Vector((kit.spread(size * 0.2), kit.spread(size * 0.2), kit.spread(size * 0.16)))


def brazier(kit: Kit) -> None:
    for index in range(BASKET_LEGS):
        angle: float = math.tau * index / BASKET_LEGS + 0.3
        points: list[tuple[float, float, float]] = [(math.cos(angle) * radius, math.sin(angle) * radius, z) for radius, z in BASKET_LEG]
        for start, end in zip(points, points[1:]):
            kit.rod("iron", start, end, 0.034, segments=5)
        kit.cylinder("iron", points[0][0], points[0][1], -0.01, 0.062, 0.035, segments=7)
    hoop(kit, 0.215, 0.5, 0.028, 0.05, 0.0, 12)
    lathe(kit, "iron", BASKET_BOWL, 16, False)
    hoop(kit, 0.455, 0.965, 0.03, 0.055, 0.012, 16)
    hoop(kit, 0.525, 1.175, 0.028, 0.05, 0.01, 16)
    for index in range(BASKET_BARS):
        angle: float = math.tau * index / BASKET_BARS
        out: tuple[float, float] = (math.cos(angle), math.sin(angle))
        kit.rod("iron", (out[0] * 0.475, out[1] * 0.475, 0.98), (out[0] * 0.545, out[1] * 0.545, 1.2), 0.02, segments=4)
        kit.rod("iron", (out[0] * 0.545, out[1] * 0.545, 1.2), (out[0] * 0.575, out[1] * 0.575, 1.3 + kit.spread(0.012)), 0.02, segments=4, top=0.004)
    lathe(kit, "brazier_coals", ((0.45, 0.98), (0.47, 1.06), (0.36, 1.13), (0.18, 1.17), (0.02, 1.18)), 14, False)
    for count, radius, height in BASKET_COALS:
        for index in range(count):
            angle: float = math.tau * index / count + kit.spread(0.22)
            coal(kit, "wood", (radius + kit.spread(0.03)) * math.cos(angle), (radius + kit.spread(0.03)) * math.sin(angle), height + kit.spread(0.015), 0.09 + kit.rng.random() * 0.04)
    kit.rod("wood", (-0.33, -0.17, 1.24), (0.21, 0.13, 1.45), 0.052, segments=7, top=0.03)
    kit.rod("wood", (0.3, -0.22, 1.22), (-0.09, 0.2, 1.4), 0.047, segments=7, top=0.028)
