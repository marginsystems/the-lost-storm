import math
import os
import sys
from typing import Callable

sys.path.append(os.path.dirname(os.path.abspath(__file__)))

import environment_kit
from mathutils import Matrix
from build_markers import Node, export_nodes, ngon, prism, rubble, sector, settled
from environment_kit import Kit

for name, look in {
    "brass": ((0.6, 0.4, 0.16), 0.8, 0.5, False),
    "soot": ((0.02, 0.018, 0.016), 0.0, 1.0, False),
    "ember": ((1.0, 0.35, 0.08), 0.0, 1.0, True),
    "ice": ((0.5, 0.72, 0.86), 0.0, 0.3, False),
    "hide": ((0.25, 0.12, 0.08), 0.0, 0.9, False),
    "cloth": ((0.36, 0.14, 0.12), 0.0, 1.0, False),
    "page": ((0.7, 0.62, 0.46), 0.0, 1.0, False),
}.items():
    environment_kit.PALETTE[name] = look

SIDES: int = 8
WALL: float = 1.36
WALL_TOP: float = 0.92
SINK: float = 0.35
HALF: float = WALL * math.tan(math.pi / SIDES)
VARIANTS: int = 4


def torus(kit: Kit, name: str, shape: Matrix, reach: float, thickness: float, turns: int, start: float = 0.0, end: float = math.tau, stretch: float = 1.0, sides: int = 6) -> None:
    points: list[tuple[float, float, float]] = []
    for index in range(turns + 1):
        angle: float = start + (end - start) * index / turns
        at = shape @ Matrix.Translation((math.cos(angle) * reach, math.sin(angle) * reach * stretch, 0.0))
        points.append(tuple(at.translation))
    for a, b in zip(points, points[1:]):
        kit.rod(name, a, b, thickness, sides)


def rivet(kit: Kit, name: str, shape: Matrix, x: float, y: float, z: float, size: float) -> None:
    prism(kit, name, [(x + math.cos(i * math.tau / 6) * size, y + math.sin(i * math.tau / 6) * size) for i in range(6)], z - size, z + size * 0.55, shape, bevel=size * 0.3)


def chain(kit: Kit, name: str, a: tuple[float, float, float], b: tuple[float, float, float], sag: float, links: int) -> None:
    yaw: float = math.atan2(b[1] - a[1], b[0] - a[0])
    for index in range(links):
        t: float = (index + 0.5) / links
        z: float = a[2] + (b[2] - a[2]) * t - math.sin(math.pi * t) * sag
        roll: float = (0.35 if index % 2 == 0 else 1.25) + kit.spread(0.18)
        shape: Matrix = settled(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, z, yaw + kit.spread(0.08), roll, 0.0)
        torus(kit, name, shape, 0.066, 0.017, 7, stretch=0.62, sides=5)


def apron(seed: int) -> Kit:
    kit: Kit = Kit(seed)
    for ring, (inner, outer, count, lost) in enumerate(((1.6, 2.02, 13, 0.0), (2.06, 2.46, 16, 0.14), (2.5, 2.92, 20, 0.45))):
        turn: float = kit.rng.random()
        for index in range(count):
            if kit.rng.random() < lost:
                continue
            a0: float = turn + index * math.tau / count + 0.014
            a1: float = turn + (index + 1) * math.tau / count - 0.014
            middle: float = (a0 + a1) / 2.0
            far: float = (inner + outer) / 2.0
            footprint = [(x - math.cos(middle) * far, y - math.sin(middle) * far) for x, y in sector(kit, inner, outer + kit.spread(0.09 * ring), a0, a1, 0.018 + 0.03 * ring)]
            tilt: float = 0.02 + 0.035 * ring
            top: float = (0.07, 0.045, 0.015)[ring] + kit.spread(0.016)
            prism(kit, "stone", footprint, -SINK, top, settled(math.cos(middle) * far, math.sin(middle) * far, 0.0, kit.spread(0.02), kit.spread(tilt), kit.spread(tilt)), jag=0.012, bevel=0.02)
    rubble(kit, 32, 1.85, 3.2, 0.035, 0.13)
    return kit


def course_wall(kit: Kit, name: str, rows: list[float], depth: float, hole: tuple[int, int] | None = None) -> None:
    prism(kit, "soot", [(-HALF * 0.92, -depth * 0.3), (HALF * 0.92, -depth * 0.3), (HALF * 0.86, depth * 0.38), (-HALF * 0.86, depth * 0.38)], -SINK, rows[-1] - 0.03, Matrix.Identity(4))
    for row, (low, high) in enumerate(zip(rows, rows[1:])):
        cuts: list[float] = [-HALF, -HALF * 0.36 + kit.spread(0.07), HALF * 0.34 + kit.spread(0.07), HALF] if row % 2 == 0 else [-HALF, kit.spread(0.1), HALF]
        for piece, (x0, x1) in enumerate(zip(cuts, cuts[1:])):
            if hole == (row, piece):
                continue
            proud: float = kit.spread(0.024)
            footprint = [(x0 + 0.009, -depth / 2 + proud), (x1 - 0.009, -depth / 2 + proud + kit.spread(0.012)), (x1 - 0.009, depth / 2), (x0 + 0.009, depth / 2)]
            prism(kit, name, footprint, low + 0.007, high - 0.007, settled(0.0, 0.0, 0.0, kit.spread(0.012), kit.spread(0.008), kit.spread(0.012)), jag=0.006, bevel=0.024)


def corner(kit: Kit, name: str, height: float, size: float, cap: str | None) -> None:
    shape: Matrix = settled(HALF, 0.02, 0.0, math.pi / SIDES + kit.spread(0.03), kit.spread(0.012), kit.spread(0.012))
    cuts: list[float] = [-SINK, height * 0.42 + kit.spread(0.04), height]
    for low, high in zip(cuts, cuts[1:]):
        half: float = size + kit.spread(0.012)
        prism(kit, name, [(-half, -0.3), (half, -0.3), (half * 0.9, 0.2), (-half * 0.9, 0.2)], low + 0.005, high - 0.005, shape, jag=0.008, bevel=0.026)
    if cap is not None:
        prism(kit, cap, [(-size * 1.24, -0.34), (size * 1.24, -0.34), (size * 1.1, 0.2), (-size * 1.1, 0.2)], height, height + 0.07, shape, bevel=0.018)
        rivet(kit, cap, shape, 0.0, -0.12, height + 0.075, 0.042)


def hoop(kit: Kit, name: str, z: float, face: float, tall: float = 0.085) -> None:
    prism(kit, name, [(-HALF - 0.02, face - 0.03), (HALF + 0.02, face - 0.03), (HALF + 0.02, face + 0.03), (-HALF - 0.02, face + 0.03)], z, z + tall, settled(0.0, 0.0, 0.0, 0.0, 0.0, kit.spread(0.008)), bevel=0.01)
    for x in (-0.36, -0.12, 0.13, 0.37):
        kit.rod(name, (x + kit.spread(0.015), face - 0.06, z + tall / 2), (x, face, z + tall / 2), 0.021, 6, top=0.028)


def kiln_panel(variant: int) -> Kit:
    kit: Kit = Kit(700 + variant)
    rows: list[float] = [-SINK, 0.24, 0.5, 0.73, WALL_TOP]
    course_wall(kit, "monument", rows, 0.42, (2, 1) if variant == 1 else None)
    corner(kit, "monument", WALL_TOP - 0.02, 0.125, "iron")
    hoop(kit, "iron", 0.13, -0.235)
    hoop(kit, "iron", 0.76, -0.235)
    if variant == 1:
        for index in range(5):
            kit.blob("ember", -0.06 + index * 0.08, -0.07 + kit.spread(0.03), 0.555 + kit.spread(0.015), 0.055, 0.05, 0.045, 0.02, detail=1)
    if variant == 2:
        prism(kit, "iron", [(-0.25, -0.31), (0.25, -0.31), (0.25, -0.2), (-0.25, -0.2)], 0.25, 0.72, Matrix.Identity(4), bevel=0.02)
        kit.box("ember", 0.0, -0.312, 0.31, 0.36, 0.012, 0.32)
        for x in (-0.15, -0.05, 0.05, 0.15):
            kit.rod("iron", (x, -0.33, 0.28), (x, -0.33, 0.67), 0.022, 6)
        kit.beam("iron", (-0.24, -0.335, 0.47), (0.24, -0.335, 0.47), 0.05, 0.034)
        for z in (0.33, 0.6):
            kit.rod("iron", (-0.27, -0.3, z), (-0.27, -0.3, z + 0.07), 0.034, 7)
    if variant == 3:
        torus(kit, "iron", settled(0.0, -0.31, 0.51, 0.0, math.pi / 2 - 0.12), 0.1, 0.019, 10)
        prism(kit, "iron", [(-0.07, -0.27), (0.07, -0.27), (0.07, -0.2), (-0.07, -0.2)], 0.57, 0.67, Matrix.Identity(4), bevel=0.012)
    return kit


def ice_spike(kit: Kit, x: float, y: float, z: float, width: float, height: float, lean_x: float, lean_y: float) -> None:
    shape: Matrix = settled(x, y, z, kit.rng.random() * math.tau, lean_x, lean_y)
    foot = ngon(kit, 6, width, width * 0.8, 0.18)
    prism(kit, "ice", foot, -0.12, height * 0.72, shape, taper=0.72, jag=width * 0.12, bevel=0.008)
    prism(kit, "ice", [(px * 0.71, py * 0.71) for px, py in foot], height * 0.71, height, shape, taper=0.08, jag=width * 0.1)


def glacier_panel(variant: int) -> Kit:
    kit: Kit = Kit(720 + variant)
    course_wall(kit, "monument", [-SINK, 0.4, 0.68, WALL_TOP], 0.4)
    corner(kit, "monument", WALL_TOP + 0.04, 0.13, None)
    for index in range(4 + variant % 2):
        x: float = -0.46 + index * 0.23 + kit.spread(0.05)
        ice_spike(kit, x, -0.24 - kit.rng.random() * 0.1, -0.05, 0.09 + kit.rng.random() * 0.06, 0.36 + kit.rng.random() * 0.5, 0.16 + kit.rng.random() * 0.24, kit.spread(0.2))
    for index in range(7):
        x = -0.5 + index * 0.165 + kit.spread(0.03)
        drop: float = 0.14 + kit.rng.random() * 0.3
        kit.rod("ice", (x, -0.225, WALL_TOP + 0.02), (x + kit.spread(0.015), -0.235, WALL_TOP - drop), 0.045, 6, top=0.006)
    kit.blob("ice", 0.0, -0.05, WALL_TOP - 0.01, HALF * 1.02, 0.24, 0.07, 0.03, detail=2)
    return kit


def sluice_panel(variant: int) -> Kit:
    kit: Kit = Kit(740 + variant)
    course_wall(kit, "monument", [-SINK, 0.2], 0.44)
    prism(kit, "soot", [(-HALF * 0.95, -0.1), (HALF * 0.95, -0.1), (HALF * 0.9, 0.12), (-HALF * 0.9, 0.12)], 0.1, WALL_TOP - 0.03, Matrix.Identity(4))
    x: float = -HALF + 0.03
    while x < HALF - 0.08:
        width: float = min(0.15 + kit.rng.random() * 0.06, HALF - x - 0.01)
        short: float = 0.14 if variant == 1 and kit.rng.random() < 0.4 else 0.0
        prism(kit, "wood", [(x + 0.006, -0.2), (x + width - 0.006, -0.2 + kit.spread(0.012)), (x + width - 0.006, -0.1), (x + 0.006, -0.1)], 0.18 + kit.rng.random() * 0.02, WALL_TOP - short - kit.rng.random() * 0.03, settled(0.0, 0.0, 0.0, 0.0, 0.0, kit.spread(0.012)), jag=0.012, bevel=0.012)
        x += width
    corner(kit, "monument", WALL_TOP + 0.02, 0.13, "iron")
    for z in (0.31, 0.7):
        hoop(kit, "iron", z, -0.225, 0.1)
    if variant % 2 == 0:
        kit.beam("wood", (-0.46, -0.27, 0.27), (0.46, -0.27, 0.84), 0.12, 0.07)
    else:
        torus(kit, "iron", settled(0.0, -0.32, 0.52, 0.0, math.pi / 2), 0.13, 0.022, 12)
        for turn in range(2):
            kit.rod("iron", (-0.12 * math.cos(turn * 1.57), -0.32, 0.52 - 0.12 * math.sin(turn * 1.57)), (0.12 * math.cos(turn * 1.57), -0.32, 0.52 + 0.12 * math.sin(turn * 1.57)), 0.016, 5)
        kit.rod("iron", (0.0, -0.36, 0.52), (0.0, -0.2, 0.52), 0.04, 8)
    return kit


def shelf(kit: Kit, low: float, high: float) -> None:
    x: float = -HALF + 0.15
    while x < HALF - 0.2:
        width: float = 0.05 + kit.rng.random() * 0.05
        tall: float = (high - low) * (0.7 + kit.rng.random() * 0.26)
        lean: float = kit.spread(0.05) + (0.2 if kit.rng.random() < 0.14 else 0.0)
        shape: Matrix = settled(x + width / 2, 0.0, low, 0.0, 0.0, lean)
        cover: str = "hide" if kit.rng.random() < 0.62 else "cloth"
        front: float = -0.215 + kit.rng.random() * 0.035
        prism(kit, cover, [(-width / 2 + 0.003, front), (width / 2 - 0.003, front), (width / 2 - 0.003, 0.02), (-width / 2 + 0.003, 0.02)], 0.004, tall, shape, bevel=0.007)
        prism(kit, "page", [(-width / 2 + 0.012, front + 0.02), (width / 2 - 0.012, front + 0.02), (width / 2 - 0.012, 0.0), (-width / 2 + 0.012, 0.0)], 0.01, tall + 0.004, shape)
        for band in (0.22, 0.76):
            prism(kit, "brass" if cover == "hide" and width > 0.08 else cover, [(-width / 2, front - 0.007), (width / 2, front - 0.007), (width / 2, front + 0.01), (-width / 2, front + 0.01)], tall * band, tall * band + 0.018, shape)
        x += width + 0.004 + (0.03 if lean > 0.1 else 0.0)


def folio_panel(variant: int) -> Kit:
    kit: Kit = Kit(760 + variant)
    course_wall(kit, "monument", [-SINK, 0.16], 0.46)
    prism(kit, "soot", [(-HALF * 0.97, 0.0), (HALF * 0.97, 0.0), (HALF * 0.9, 0.16), (-HALF * 0.9, 0.16)], 0.1, WALL_TOP - 0.02, Matrix.Identity(4))
    for z in (0.16, 0.5, WALL_TOP - 0.07):
        prism(kit, "monument", [(-HALF, -0.25), (HALF, -0.25), (HALF, 0.12), (-HALF, 0.12)], z, z + 0.06, settled(0.0, 0.0, 0.0, 0.0, 0.0, kit.spread(0.01)), jag=0.004, bevel=0.014)
    shelf(kit, 0.225, 0.49)
    shelf(kit, 0.565, 0.84)
    corner(kit, "monument", WALL_TOP + 0.02, 0.13, "brass")
    return kit


def coping(kit: Kit, name: str, count: int = 16) -> None:
    for index in range(count):
        a0: float = index * math.tau / count + math.pi / SIDES + 0.008
        a1: float = (index + 1) * math.tau / count + math.pi / SIDES - 0.008
        prism(kit, name, sector(kit, 1.05, 1.52 + kit.spread(0.025), a0, a1, 0.01), WALL_TOP + 0.005, WALL_TOP + 0.13 + kit.spread(0.014), settled(0.0, 0.0, 0.0, 0.0, kit.spread(0.006), kit.spread(0.006)), jag=0.008, bevel=0.022)


def plates(kit: Kit, name: str, seam: str | None, thick: float = 0.05) -> None:
    prism(kit, "soot", [(math.cos(i * math.tau / 16) * 1.09, math.sin(i * math.tau / 16) * 1.09) for i in range(16)], WALL_TOP - 0.05, WALL_TOP + 0.03, Matrix.Identity(4))
    if seam is not None:
        for index in range(SIDES):
            angle: float = index * math.tau / SIDES
            kit.beam(seam, (math.cos(angle) * 0.36, math.sin(angle) * 0.36, WALL_TOP + 0.06), (math.cos(angle) * 1.03, math.sin(angle) * 1.03, WALL_TOP + 0.04), 0.05, 0.02)
    for index in range(SIDES):
        a0: float = index * math.tau / SIDES + 0.026
        a1: float = (index + 1) * math.tau / SIDES - 0.026
        middle: float = (a0 + a1) / 2.0
        far: float = 0.7
        footprint = [(x - far, y) for x, y in sector(kit, 0.3, 1.08, a0 - middle, a1 - middle, 0.006)]
        shape: Matrix = settled(math.cos(middle) * far, math.sin(middle) * far, WALL_TOP + 0.066 + kit.spread(0.006), middle + kit.spread(0.006), kit.spread(0.01), 0.035 + kit.spread(0.012))
        prism(kit, name, footprint, -thick / 2, thick / 2, shape, bevel=0.012)
        for x, y in ((0.29, -0.27), (0.29, 0.27), (0.29, 0.0), (-0.22, -0.09), (-0.22, 0.09)):
            rivet(kit, name, shape, x, y, thick / 2 + 0.008, 0.026)


def ribs(kit: Kit, name: str) -> None:
    for index in range(4):
        angle: float = index * math.pi / 2 + math.pi / 4
        shape: Matrix = settled(0.0, 0.0, 0.0, angle)
        prism(kit, name, [(0.28, -0.07), (1.5, -0.052), (1.5, 0.052), (0.28, 0.07)], WALL_TOP + 0.08, WALL_TOP + 0.175, shape, bevel=0.012)
        prism(kit, name, [(1.47, -0.085), (1.57, -0.085), (1.57, 0.085), (1.47, 0.085)], WALL_TOP - 0.13, WALL_TOP + 0.2, shape, bevel=0.018)
        for x in (0.52, 0.83, 1.14, 1.41):
            rivet(kit, name, shape, x, 0.0, WALL_TOP + 0.185, 0.03)


def rounded(half_x: float, half_y: float, corner_size: float) -> list[tuple[float, float]]:
    points: list[tuple[float, float]] = []
    for cx, cy, start in ((half_x - corner_size, half_y - corner_size, 0.0), (corner_size - half_x, half_y - corner_size, math.pi / 2), (corner_size - half_x, corner_size - half_y, math.pi), (half_x - corner_size, corner_size - half_y, math.pi * 1.5)):
        for step in range(4):
            angle: float = start + step * math.pi / 6
            points.append((cx + math.cos(angle) * corner_size, cy + math.sin(angle) * corner_size))
    return points


def lock_case(body: str, trim: str) -> Kit:
    kit: Kit = Kit(7)
    shape: Matrix = Matrix.Identity(4)
    prism(kit, body, rounded(0.36, 0.29, 0.1), -0.13, 0.09, shape, bevel=0.022)
    prism(kit, trim, rounded(0.31, 0.24, 0.08), 0.08, 0.112, shape, bevel=0.012)
    prism(kit, body, rounded(0.255, 0.185, 0.06), 0.105, 0.128, shape, bevel=0.01)
    for side in (-1.0, 1.0):
        prism(kit, trim, [(side * 0.36 - 0.03, -0.3), (side * 0.36 + 0.03, -0.3), (side * 0.36 + 0.03, 0.3), (side * 0.36 - 0.03, 0.3)], -0.1, 0.075, shape, bevel=0.014)
        for y in (-0.2, 0.0, 0.2):
            rivet(kit, trim, shape, side * 0.36, y, 0.085, 0.024)
        prism(kit, body, [(side * 0.2 + math.cos(i * math.tau / 8) * 0.078, 0.31 + math.sin(i * math.tau / 8) * 0.05) for i in range(8)], -0.09, 0.065, shape, bevel=0.014)
    prism(kit, trim, [(math.cos(i * math.tau / 14) * 0.13, 0.015 + math.sin(i * math.tau / 14) * 0.14) for i in range(14)], 0.12, 0.148, shape, bevel=0.01)
    prism(kit, "soot", [(math.cos(i * math.tau / 10) * 0.056, 0.045 + math.sin(i * math.tau / 10) * 0.056) for i in range(10)], 0.13, 0.151, shape)
    prism(kit, "soot", [(-0.024, 0.03), (0.024, 0.03), (0.042, -0.085), (-0.042, -0.085)], 0.13, 0.151, shape)
    return kit


def lock_glow() -> Kit:
    kit: Kit = Kit(9)
    shape: Matrix = Matrix.Identity(4)
    prism(kit, "ember", [(math.cos(i * math.tau / 8) * 0.036, 0.045 + math.sin(i * math.tau / 8) * 0.036) for i in range(8)], 0.14, 0.153, shape)
    prism(kit, "ember", [(-0.012, 0.03), (0.012, 0.03), (0.024, -0.07), (-0.024, -0.07)], 0.14, 0.153, shape)
    return kit


def shackle(name: str) -> Kit:
    kit: Kit = Kit(8)
    shape: Matrix = Matrix.Translation((0.2, 0.0, 0.0))
    torus(kit, name, shape, 0.2, 0.052, 12, 0.0, math.pi, 1.05, 9)
    for side in (-1.0, 1.0):
        a = (shape @ Matrix.Translation((side * 0.2, 0.0, 0.0))).translation
        b = (shape @ Matrix.Translation((side * 0.2, -0.16, 0.0))).translation
        kit.rod(name, tuple(a), tuple(b), 0.052, 9)
    return kit


def book(kit: Kit) -> None:
    for z0, z1, half_x, half_y, name in ((0.17, 0.215, 0.74, 0.6, "hide"), (0.21, 0.315, 0.69, 0.55, "page"), (0.31, 0.355, 0.74, 0.6, "hide")):
        prism(kit, name, [(-half_x, -half_y), (half_x, -half_y), (half_x, half_y), (-half_x, half_y)], WALL_TOP + z0, WALL_TOP + z1, settled(0.0, 0.0, 0.0, 0.04), bevel=0.014)
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            prism(kit, "brass", [(sx * 0.76, sy * 0.62), (sx * 0.5, sy * 0.62), (sx * 0.76, sy * 0.38)], WALL_TOP + 0.35, WALL_TOP + 0.375, settled(0.0, 0.0, 0.0, 0.04), bevel=0.006)


def crown_of_ice(kit: Kit) -> None:
    for index in range(13):
        angle: float = index * math.tau / 13 + kit.spread(0.16)
        reach: float = 1.0 + kit.rng.random() * 0.4
        ice_spike(kit, math.cos(angle) * reach, math.sin(angle) * reach, WALL_TOP + 0.08, 0.06 + kit.rng.random() * 0.05, 0.16 + kit.rng.random() * 0.26, kit.spread(0.4), kit.spread(0.4))


def bonds(form: str) -> Kit:
    kit: Kit = Kit(6)
    name: str = "iron"
    if form == "folio":
        book(kit)
    if form == "glacier":
        crown_of_ice(kit)
    for index, angle in enumerate((0.3, math.pi - 0.3, math.pi + 0.62, -0.62)):
        inner: float = 0.4 if index < 2 else 0.36
        a: tuple[float, float, float] = (math.cos(angle) * inner, math.sin(angle) * inner - 0.02, WALL_TOP + 0.32)
        b: tuple[float, float, float] = (math.cos(angle) * 1.42, math.sin(angle) * 1.42, WALL_TOP + 0.18)
        chain(kit, name, a, b, 0.03, 11)
        torus(kit, name, settled(b[0], b[1], WALL_TOP + 0.17, angle, math.pi / 2 - 0.5), 0.07, 0.022, 9)
        rivet(kit, name, Matrix.Identity(4), b[0], b[1], WALL_TOP + 0.15, 0.052)


def kiln_lid() -> Kit:
    kit: Kit = Kit(801)
    coping(kit, "monument")
    plates(kit, "iron", "ember")
    ribs(kit, "iron")
    return kit


def glacier_lid() -> Kit:
    kit: Kit = Kit(802)
    coping(kit, "monument")
    plates(kit, "ice", None, 0.07)
    return kit


def sluice_lid() -> Kit:
    kit: Kit = Kit(803)
    coping(kit, "monument")
    prism(kit, "soot", [(math.cos(i * math.tau / 16) * 1.09, math.sin(i * math.tau / 16) * 1.09) for i in range(16)], WALL_TOP - 0.05, WALL_TOP + 0.04, Matrix.Identity(4))
    x: float = -1.02
    while x < 1.0:
        width: float = 0.15 + kit.rng.random() * 0.07
        middle: float = x + width / 2
        reach: float = math.sqrt(max(0.05, 1.1 - middle * middle))
        prism(kit, "wood", [(x + 0.007, -reach), (x + width - 0.007, -reach + kit.spread(0.02)), (x + width - 0.007, reach), (x + 0.007, reach + kit.spread(0.02))], WALL_TOP + 0.03, WALL_TOP + 0.09 + kit.spread(0.01), Matrix.Identity(4), jag=0.006, bevel=0.012)
        x += width
    ribs(kit, "iron")
    return kit


def folio_lid() -> Kit:
    kit: Kit = Kit(804)
    coping(kit, "monument")
    plates(kit, "monument", None, 0.06)
    return kit


PANELS: dict[str, Callable[[int], Kit]] = {"kiln": kiln_panel, "glacier": glacier_panel, "sluice": sluice_panel, "folio": folio_panel}
LIDS: dict[str, Callable[[], Kit]] = {"kiln": kiln_lid, "glacier": glacier_lid, "sluice": sluice_lid, "folio": folio_lid}


def vault(form: str, seed: int) -> list[Node]:
    walls: list[Node] = [Node(f"panel_{variant}", PANELS[form](variant)) for variant in range(VARIANTS)]
    return [Node("base", apron(seed)), *walls, Node("lid", LIDS[form]()), Node("bonds", bonds(form)), Node("lock", lock_case("iron", "brass")), Node("shackle", shackle("iron")), Node("keyhole", lock_glow())]


def main() -> None:
    arguments: list[str] = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    if len(arguments) < 1:
        raise SystemExit("usage: blender -b --factory-startup --python blender/build_vaults.py -- <output dir>")
    os.makedirs(arguments[0], exist_ok=True)
    for index, form in enumerate(PANELS):
        triangles: int = export_nodes(vault(form, 610 + index), os.path.join(arguments[0], f"vault_{form}.glb"))
        print(f"built vault_{form}: {triangles} triangles")


if __name__ == "__main__":
    main()
