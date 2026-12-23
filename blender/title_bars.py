import math
from typing import Callable

import bmesh
import bpy
from mathutils import Vector, noise

from title_doors import BARS
from title_stone import ARCH, solid

Section = tuple[tuple[float, float], ...]
Stations = tuple[tuple[float, float], ...]
Build = Callable[[bmesh.types.BMesh], None]

BACK = 0.055
SECTION: Section = ((-1.0, 0.0), (-1.0, 0.07), (-0.74, 0.112), (-0.4, 0.112), (-0.3, 0.138), (0.3, 0.138), (0.4, 0.112), (0.74, 0.112), (1.0, 0.07), (1.0, 0.0))
COLLAR: Stations = ((-0.066, 1.0), (-0.062, 1.17), (-0.042, 1.21), (-0.034, 1.1), (0.034, 1.1), (0.042, 1.21), (0.062, 1.17), (0.066, 1.0))
HOOP: Stations = ((-0.046, 1.0), (-0.044, 1.1), (-0.034, 1.13), (0.034, 1.13), (0.044, 1.1), (0.046, 1.0))
FINIAL: Stations = ((-0.01, 0.0), (0.0, 0.15), (0.012, 0.166), (0.034, 0.166), (0.046, 0.15), (0.052, 0.098), (0.07, 0.082), (0.09, 0.1), (0.122, 0.128), (0.156, 0.136), (0.19, 0.12), (0.216, 0.08), (0.232, 0.044), (0.244, 0.0))
BOSS: Stations = ((1.0, 0.1), (1.0, 0.152), (0.94, 0.166), (0.8, 0.166), (0.74, 0.15), (0.68, 0.152), (0.0, 0.215))
COLLARS = (-1.03, -0.27, 0.27, 1.03)
HOOPS = (-0.86, -0.46, 0.46, 0.86)
LOZENGE = {"across": 0.19, "up": 0.215}
CREASE = 0.42


def around(work: bmesh.types.BMesh, rings: list[list[Vector]]) -> None:
    made = [[work.verts.new(spot) for spot in ring] for ring in rings]
    for low, high in zip(made, made[1:]):
        for index in range(len(low)):
            after = (index + 1) % len(low)
            work.faces.new((low[index], low[after], high[after], high[index]))
    for ends in (made[0], made[-1]):
        work.faces.new(ends)


def sheath(level: float, at: float, grow: float) -> list[Vector]:
    half = BARS["half"]
    return [Vector((at, ARCH["plane"] - BACK - depth - (grow - 1) * half * (depth > 0), level + up * half * grow)) for up, depth in SECTION]


def beam(level: float) -> Build:
    def build(work: bmesh.types.BMesh) -> None:
        reach, count = BARS["reach"], 72
        rings = []
        for index in range(count + 1):
            at = -reach + 2 * reach * index / count
            hand = 0.035 * noise.noise(Vector((at * 3.1, level, 0.4)))
            rings.append(sheath(level + 0.004 * noise.noise(Vector((at * 1.7, level, 7))), at, 1 + hand))
        around(work, rings)

    return build


def bands(level: float, places: tuple[float, ...], shape: Stations) -> Build:
    def build(work: bmesh.types.BMesh) -> None:
        for place in places:
            around(work, [sheath(level, place + along, grow) for along, grow in shape])

    return build


def trim(level: float) -> Build:
    def build(work: bmesh.types.BMesh) -> None:
        bands(level, COLLARS, COLLAR)(work)
        middle = ARCH["plane"] - BACK - 0.07
        for side in (-1, 1):
            around(work, [
                [Vector((side * (BARS["reach"] + along), middle - max(radius, 0.001) * math.cos(turn), level + max(radius, 0.001) * math.sin(turn))) for turn in [index * math.tau / 40 for index in range(40)]]
                for along, radius in FINIAL
            ])
        corners = [(1, 0), (0, 1), (-1, 0), (0, -1)]
        outline = [(ax + (bx - ax) * step / 6, az + (bz - az) * step / 6) for (ax, az), (bx, bz) in zip(corners, corners[1:] + corners[:1]) for step in range(6)]
        around(work, [[Vector((x * LOZENGE["across"] * max(size, 0.004), ARCH["plane"] - BACK - depth, level + z * LOZENGE["up"] * max(size, 0.004))) for x, z in outline] for size, depth in BOSS])

    return build


def bars(forged: bpy.types.Material, bronze: bpy.types.Material) -> list[bpy.types.Object]:
    made = []
    for level in (BARS["low"], BARS["high"]):
        made += [
            solid("bar", beam(level), forged, 2, 0.005, 0.1),
            solid("hoops", bands(level, HOOPS, HOOP), forged, 2, 0.003, 0.06),
            solid("trim", trim(level), bronze, 1, 0.0015, 0.06),
        ]
    for entry in made:
        entry.data.set_sharp_from_angle(angle=CREASE)
    return made
