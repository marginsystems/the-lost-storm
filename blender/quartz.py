import math

import bmesh
from bmesh.types import BMVert
from mathutils import Matrix, Vector

import environment_kit
from environment_kit import Kit

environment_kit.PALETTE["quartz"] = ((0.4, 0.36, 0.46), 0.0, 0.25, False)

Shaft = tuple[float, float, float, float, float, float]

SIDES: int = 6
SUNK: float = 0.06
SLIM: float = 0.82
SHAFTS: tuple[Shaft, ...] = (
    (0.03, 0.02, 0.62, 0.092, 0.7, 0.1),
    (-0.13, 0.05, 0.47, 0.074, 2.9, 0.34),
    (0.12, -0.11, 0.41, 0.07, 5.5, 0.4),
    (0.15, 0.12, 0.33, 0.06, 0.8, 0.52),
    (-0.06, -0.15, 0.3, 0.056, 4.3, 0.5),
    (-0.05, 0.18, 0.25, 0.05, 1.9, 0.62),
    (-0.22, -0.06, 0.21, 0.044, 3.5, 0.78),
    (0.24, 0.0, 0.18, 0.04, 6.2, 0.84),
    (0.03, -0.24, 0.14, 0.034, 4.9, 0.9),
    (-0.19, 0.18, 0.13, 0.032, 2.4, 0.95),
)
FOOT: tuple[tuple[float, float, float, float], ...] = ((0.0, 0.0, 0.27, 0.13), (-0.19, 0.1, 0.17, 0.09), (0.19, -0.09, 0.16, 0.08), (0.08, 0.2, 0.13, 0.07))


def shaft(kit: Kit, x: float, y: float, length: float, radius: float, heading: float, lean: float) -> None:
    mesh = kit.mesh("quartz")
    turn: Matrix = Matrix.Translation((x, y, 0.0)) @ Matrix.Rotation(heading, 4, "Z") @ Matrix.Rotation(lean, 4, "Y") @ Matrix.Rotation(kit.rng.random() * math.tau, 4, "Z")
    reach: list[float] = [radius * SLIM * (0.84 + kit.rng.random() * 0.32) for _ in range(SIDES)]
    shoulder: list[float] = [length * (0.7 + kit.rng.random() * 0.13) for _ in range(SIDES)]
    rings: list[list[BMVert]] = []
    for taper, level in ((0.86, None), (1.0, 0.42), (0.9, 1.0)):
        ring: list[BMVert] = []
        for side in range(SIDES):
            angle: float = math.tau * side / SIDES
            height: float = -SUNK if level is None else shoulder[side] * level
            ring.append(mesh.verts.new(turn @ Vector((math.cos(angle) * reach[side] * taper, math.sin(angle) * reach[side] * taper, height))))
        rings.append(ring)
    tip: BMVert = mesh.verts.new(turn @ Vector((kit.spread(radius * 0.3), kit.spread(radius * 0.3), length)))
    for low, high in zip(rings, rings[1:]):
        for side in range(SIDES):
            mesh.faces.new((low[side - 1], low[side], high[side], high[side - 1]))
    for side in range(SIDES):
        mesh.faces.new((rings[-1][side - 1], rings[-1][side], tip))


def foot(kit: Kit, x: float, y: float, radius: float, height: float) -> None:
    mesh = kit.mesh("stone")
    made = bmesh.ops.create_icosphere(mesh, subdivisions=2, radius=1.0, matrix=kit.placed(x, y, 0.0, kit.rng.random() * math.tau, 0.0, 0.0) @ Matrix.Diagonal((radius, radius * (0.75 + kit.rng.random() * 0.25), height, 1.0)))
    for vert in made["verts"]:
        vert.co += Vector((kit.spread(radius * 0.11), kit.spread(radius * 0.11), kit.spread(height * 0.16)))
        vert.co.z = max(vert.co.z, -0.03)


def quartz_cluster(kit: Kit) -> None:
    for x, y, radius, height in FOOT:
        foot(kit, x, y, radius, height)
    for x, y, length, radius, heading, lean in SHAFTS:
        shaft(kit, x, y, length, radius, heading, lean)
