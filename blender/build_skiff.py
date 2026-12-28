import math
import os
import sys

import bmesh
from mathutils import Matrix, Vector

sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from environment_kit import Kit, export

Point = tuple[float, float, float]
STATIONS: int = 18
STRAKES: int = 6
RIBS: tuple[int, ...] = (2, 4, 6, 8, 11, 14, 16)
SEATS: tuple[int, ...] = (4, 8, 14)
PITCH: float = -0.055
LIST: float = -0.216
SEED: int = 2761


def hull(index: float, rise: float, side: int, inset: float = 0) -> Point:
    t = index / STATIONS
    taper = 1 - (2 * t - 1) ** 2
    beam = 0.044 + 0.782 * (max(0, taper) ** 0.76)
    freeboard = 0.87 + 0.32 * (1 - taper) + 0.14 * t
    keel = 0.18 * (1 - taper) ** 2
    return (
        (2 * t - 1) * (1.89 + 0.42 * rise),
        side * (beam * (0.16 + 0.87 * math.sin(rise * 1.4)) - inset),
        keel + (freeboard - keel) * rise,
    )


def strake(kit: Kit, side: int, row: int, first: int, last: int) -> None:
    mesh = kit.mesh("wood" if row % 2 else "earth")
    faces = []
    prior = []
    for i in range(first, last + 1):
        low = row / STRAKES
        high = (row + 1) / STRAKES + 0.009
        cut = kit.spread(0.49) if (i == first and first > 0) or (i == last and last < STATIONS) else 0.0
        corners = [(i + cut, low, -0.029), (i - cut, high, -0.002), (i - cut, high, 0.04), (i + cut, low, 0.035)]
        verts = [mesh.verts.new(hull(x, y, side, inset)) for x, y, inset in corners]
        if prior:
            for k, v in enumerate(verts):
                faces.append(mesh.faces.new((prior[k - 1], prior[k], v, verts[k - 1])))
        else:
            faces.append(mesh.faces.new(verts))
        if i == last:
            faces.append(mesh.faces.new(verts))
        prior = verts
    bmesh.ops.recalc_face_normals(mesh, faces=faces)


def gap(side: int, row: int) -> tuple[int, int]:
    if side > 0 or row < 2:
        return (0, 0)
    return ((10, 12), (10, 13), (9, 11), (8, 12))[row - 2]


def build_side(kit: Kit, side: int) -> None:
    for row in range(STRAKES):
        first, last = gap(side, row)
        if first:
            strake(kit, side, row, 0, first)
        strake(kit, side, row, last, STATIONS)
    for i in range(STATIONS):
        if side < 0 and 8 <= i < 12:
            continue
        for material, height, size in (("wood", 1.016, 0.085), ("iron", 0.85, 0.043)):
            kit.beam(material, hull(i, height, side), hull(i + 1, height, side), size, size)
    for i in RIBS:
        for row in range(STRAKES):
            if side < 0 and i == 11 and row > 1:
                continue
            kit.beam("wood", hull(i, row / STRAKES, side, 0.069), hull(i, (row + 1) / STRAKES, side, 0.069), 0.078, 0.081)
            if (side > 0 or i != 11) and row in (1, 4):
                kit.rod("gold", hull(i, row / STRAKES + 0.042, side), hull(i, row / STRAKES + 0.042, side, -0.046), 0.023)


def ribs(kit: Kit) -> None:
    for end in (0, STATIONS):
        sign = -1 if end == 0 else 1
        base = hull(end, 0, 0)
        tip = hull(end, 1.13, 0)
        kit.beam("wood", base, tip, 0.157, 0.176)
        kit.beam("iron", (base[0] + sign * 0.079, 0, base[2]), (tip[0] + sign * 0.079, 0, tip[2]), 0.039, 0.118)
        for rise in (0.86, 1.04, 1.1):
            x, _, z = hull(end, rise, 0)
            kit.box("iron", x, 0, z, 0.21, 0.217, 0.045, tilt_y=sign * 0.36)
    for i in SEATS:
        x, y, z = hull(i, 0.7, 1, 0.044)
        kit.box("wood", x, 0, z, 0.25, y * 2, 0.08, jitter=0.005)
        for side in (-1, 1):
            kit.box("iron", x, side * (y - 0.095), z - 0.007, 0.26, 0.091, 0.09)
            kit.cylinder("gold", x, side * (y - 0.095), z + 0.083, 0.026, 0.014)
    for lane in range(-2, 3):
        kit.box("wood", 0, lane * 0.119, 0.18, 2.98 - abs(lane) * 0.32, 0.11, 0.055, jitter=0.01)


def salvage(kit: Kit) -> None:
    kit.rod("wood", (-1.61, -0.49, 0.922), (0.68, 0.46, 0.692), 0.044, 10, 0.028)
    kit.box("wood", -1.66, -0.513, 0.897, 0.71, 0.198, 0.066, yaw=0.39, tilt_y=0.086, jitter=0.01)
    kit.rod("iron", (-1.338, -0.377, 0.897), (-1.253, -0.343, 0.889), 0.053, 10)
    for turn in range(3):
        r = 0.117 + turn * 0.025
        for n in range(17):
            a = n * math.tau / 17
            b = (n + 1) * math.tau / 17
            kit.rod("cloth", (0.38 + r * math.cos(a), r * math.sin(a), 0.254), (0.38 + r * math.cos(b), r * math.sin(b), 0.254), 0.018)
    kit.beam("wood", (0.16, -0.67, 0.57), (0.58, -0.847, 0.98), 0.065, 0.075)
    kit.beam("wood", (0.62, -0.72, 0.9), (0.45, -0.741, 1.045), 0.067, 0.095)


def build(directory: str) -> None:
    kit = Kit(SEED)
    for side in (-1, 1):
        build_side(kit, side)
    ribs(kit)
    salvage(kit)
    transform = Matrix.Translation(Vector((0, 0, -0.051))) @ Matrix.Rotation(PITCH, 4, "Y") @ Matrix.Rotation(LIST, 4, "X")
    for mesh in kit.parts.values():
        bmesh.ops.transform(mesh, matrix=transform, verts=mesh.verts[:])
    os.makedirs(directory, exist_ok=True)
    triangles = export(kit, os.path.join(directory, "stranded_skiff.glb"))
    print("stranded_skiff", triangles, "triangles")


build(sys.argv[sys.argv.index("--") + 1])
