import math
import os
import sys
from typing import Callable

sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from bmesh.types import BMVert
from mathutils import Vector

from environment_kit import Kit, export
from winter_trees import COMMON_ASH, ENGLISH_OAK, WHITE_WILLOW, grow
from masonry import UNDER, Profile, broken_wall, course, crown, fallen, fluted, heap, pillar_shaft, stone, turned
from stonework import gate, lantern_mount, slate_roof, votive

WALL_LENGTH: float = 4.0
WALL_HALF: float = WALL_LENGTH / 2.0
WALL_HEIGHT: float = 3.4
WALL_THICKNESS: float = 1.0
LOW_HEIGHT: float = 1.0
DRY_HEIGHT: float = 1.45
FRONT: float = -1.0
RUIN_PROFILE: Profile = ((-2.0, 3.4), (-1.5, 3.4), (-1.1, 2.95), (-0.75, 2.2), (-0.3, 1.7), (0.15, 1.2), (0.6, 1.35), (0.95, 1.9), (1.3, 2.6), (1.6, 3.15), (2.0, 3.3))
LOW_RUIN_ROWS: tuple[tuple[float, float, float, float], ...] = ((-2.0, 2.0, 0.24, 0.36), (-2.0, 0.28, 0.6, 0.34), (0.98, 1.92, 0.6, 0.32), (-1.98, -0.92, 0.94, 0.3))


def level(kit: Kit, count: int, height: float, wobble: float) -> list[float]:
    return [height + kit.spread(wobble) for _ in range(count)]


def footing(kit: Kit, thickness: float, height: float) -> None:
    kit.box("stone", 0.0, 0.0, 0.0, WALL_LENGTH, thickness + 0.14, height)


def coping(kit: Kit, height: float, thickness: float, count: int) -> None:
    width: float = WALL_LENGTH / count
    for index in range(count):
        kit.box("stone", -WALL_HALF + width * (index + 0.5), 0.0, height - 0.02, width - 0.03, thickness + 0.1, 0.16 + kit.spread(0.03), jitter=0.015)


def wall_a(kit: Kit) -> None:
    footing(kit, WALL_THICKNESS, 0.45)
    kit.courses("stone", -WALL_HALF, WALL_HALF, 0.0, WALL_THICKNESS, level(kit, 8, WALL_HEIGHT, 0.04))
    coping(kit, WALL_HEIGHT, WALL_THICKNESS, 6)


def wall_b(kit: Kit) -> None:
    footing(kit, WALL_THICKNESS, 0.45)
    kit.courses("stone", -WALL_HALF, WALL_HALF, 0.0, WALL_THICKNESS, [3.4, 3.4, 3.15, 3.15, 3.4, 3.4, 3.2, 3.4])
    kit.box("stone", 0.0, FRONT * 0.68, 0.0, 1.0, 0.5, 2.3)
    kit.box("stone", 0.0, FRONT * 0.6, 2.3, 1.0, 0.62, 0.5, tilt_x=-0.6)
    kit.box("stone", 0.0, FRONT * 0.72, 0.0, 1.2, 0.6, 0.5)


def wall_ruin(kit: Kit) -> None:
    for left, width in ((-WALL_HALF, 1.1), (-0.9, 0.86), (-0.04, 1.02), (0.98, 1.02)):
        stone(kit, (left + width / 2.0, kit.spread(0.02), -0.06), (width + 0.02, WALL_THICKNESS + 0.16, 0.42 + kit.spread(0.03)), worn=0.016)
    broken_wall(kit, -WALL_HALF, WALL_HALF, 0.34, WALL_THICKNESS, RUIN_PROFILE)
    fallen(kit, 8, -1.35, 1.3, FRONT * 0.9, FRONT * 0.68, 0.22, 0.46)


def wall_window(kit: Kit) -> None:
    footing(kit, WALL_THICKNESS, 0.45)
    kit.courses("stone", -WALL_HALF, -0.6, 0.0, WALL_THICKNESS, level(kit, 3, WALL_HEIGHT, 0.03))
    kit.courses("stone", 0.6, WALL_HALF, 0.0, WALL_THICKNESS, level(kit, 3, WALL_HEIGHT, 0.03))
    kit.box("stone", 0.0, 0.0, 0.0, 1.2, WALL_THICKNESS, 1.3)
    kit.box("stone", 0.0, 0.0, 2.55, 1.3, WALL_THICKNESS + 0.04, WALL_HEIGHT - 2.55)
    kit.box("stone", -0.48, 0.0, 2.3, 0.26, WALL_THICKNESS, 0.3)
    kit.box("stone", 0.48, 0.0, 2.3, 0.26, WALL_THICKNESS, 0.3)
    kit.box("stone", 0.0, 0.0, 1.3, 1.36, WALL_THICKNESS + 0.16, 0.1)
    for x in (-0.3, 0.0, 0.3):
        kit.rod("iron", (x, 0.0, 1.35), (x, 0.0, 2.6), 0.028)
    kit.rod("iron", (-0.6, 0.0, 1.95), (0.6, 0.0, 1.95), 0.024)
    coping(kit, WALL_HEIGHT, WALL_THICKNESS, 6)


def scaffold(kit: Kit, y: float, top: float) -> None:
    for x in (-1.75, 0.0, 1.75):
        kit.box("wood", x, y, 0.0, 0.12, 0.12, top + 0.25)
    for z in (1.6, top):
        kit.beam("wood", (-1.9, y, z), (1.9, y, z), 0.09, 0.09)
        kit.box("wood", 0.0, y + 0.2, z + 0.05, 3.7, 0.34, 0.05, jitter=0.01)
    kit.beam("wood", (-1.75, y - 0.02, 0.2), (0.0, y - 0.02, 1.6), 0.07, 0.07)
    kit.beam("wood", (1.75, y - 0.02, 1.7), (0.0, y - 0.02, top), 0.07, 0.07)


def wall_scaffold(kit: Kit) -> None:
    footing(kit, 0.7, 0.45)
    kit.courses("stone", -WALL_HALF, WALL_HALF, 0.14, 0.72, level(kit, 8, WALL_HEIGHT, 0.04))
    scaffold(kit, FRONT * 0.42, 3.0)


def wall_works(kit: Kit) -> None:
    footing(kit, WALL_THICKNESS, 0.45)
    kit.courses("stone", -WALL_HALF, WALL_HALF, 0.0, WALL_THICKNESS, [1.5, 1.7, 1.25, 0.95, 1.1, 1.5, 1.35, 1.7], jitter=0.04)
    for x in (-1.8, 0.0, 1.8):
        kit.box("wood", x, 0.0, 0.9, 0.14, 0.14, WALL_HEIGHT - 0.9)
    kit.beam("wood", (-2.0, 0.0, WALL_HEIGHT), (2.0, 0.0, WALL_HEIGHT), 0.14, 0.14)
    kit.beam("wood", (-1.8, 0.0, 1.9), (0.0, 0.0, WALL_HEIGHT), 0.09, 0.09)
    kit.beam("wood", (1.8, 0.0, 1.9), (0.0, 0.0, WALL_HEIGHT), 0.09, 0.09)
    kit.scatter_blocks("stone", 4, -1.2, 1.2, FRONT * 0.95, FRONT * 0.65, 0.3, 0.5)


def wall_low(kit: Kit) -> None:
    kit.courses("stone", -WALL_HALF, WALL_HALF, 0.0, 0.6, level(kit, 8, LOW_HEIGHT, 0.03))
    coping(kit, LOW_HEIGHT, 0.6, 6)


def wall_low_ruin(kit: Kit) -> None:
    for left, width in ((-WALL_HALF, 0.96), (-1.04, 1.1), (0.06, 0.88), (0.94, 1.06)):
        stone(kit, (left + width / 2.0, kit.spread(0.02), -0.06), (width + 0.02, 0.8, 0.32 + kit.spread(0.02)), worn=0.016)
    for start, stop, bottom, rise in LOW_RUIN_ROWS:
        for left, width in course(kit, start, stop):
            stone(kit, (left + width / 2.0, kit.spread(0.025), bottom), (width - 0.004, 0.62 + kit.spread(0.04), rise + kit.spread(0.014)), (kit.spread(0.025), 0.0, 0.0), worn=0.024, chips=2)
    stone(kit, (0.66, -0.05, 0.58), (0.52, 0.42, 0.28), (0.5, 0.06, 0.1), worn=0.026, chips=2)
    fallen(kit, 5, -0.2, 1.5, FRONT * 0.6, FRONT * 0.5, 0.2, 0.36)


def wall_low_piers(kit: Kit) -> None:
    wall_low(kit)
    for x in (-1.35, 1.35):
        kit.box("stone", x, 0.0, 0.0, 0.5, 0.78, 1.38)
        kit.box("stone", x, 0.0, 1.38, 0.62, 0.9, 0.12)


def pier(kit: Kit) -> None:
    kit.box("stone", 0.0, 0.0, 0.0, 1.52, 1.52, 0.5)
    kit.box("stone", 0.0, 0.0, 0.5, 1.3, 1.3, 3.2, jitter=0.02)
    kit.box("stone", 0.0, 0.0, 3.7, 1.5, 1.5, 0.22)
    kit.box("stone", 0.0, 0.0, 3.92, 1.05, 1.05, 0.2)


def drystone(kit: Kit, heights: list[float], thickness: float, loose: int) -> None:
    kit.courses("stone", -WALL_HALF, WALL_HALF, 0.0, thickness, heights, jitter=0.07)
    count: int = len(heights)
    width: float = WALL_LENGTH / count
    for index, height in enumerate(heights):
        if height < 0.5:
            continue
        kit.box("stone", -WALL_HALF + width * (index + 0.5), kit.spread(0.08), height - 0.05, width * 0.9, thickness * 0.8, 0.14 + kit.spread(0.05), yaw=kit.spread(0.25), tilt_y=kit.spread(0.12), jitter=0.03)
    kit.scatter_blocks("stone", loose, -1.8, 1.8, FRONT * 0.75, FRONT * 0.5, 0.18, 0.36)


def drystone_a(kit: Kit) -> None:
    drystone(kit, level(kit, 10, DRY_HEIGHT, 0.12), 0.8, 2)


def drystone_b(kit: Kit) -> None:
    drystone(kit, [1.5, 1.35, 1.45, 1.2, 1.3, 1.5, 1.42, 1.25, 1.38, 1.5], 0.8, 3)


def drystone_gap(kit: Kit) -> None:
    drystone(kit, [1.5, 1.3, 1.0, 0.6, 0.3, 0.35, 0.7, 1.1, 1.4, 1.5], 0.8, 8)


def drystone_low(kit: Kit) -> None:
    drystone(kit, level(kit, 10, 0.72, 0.1), 0.7, 1)


def cairn(kit: Kit) -> None:
    votive(kit)


def pillar(kit: Kit) -> None:
    stone(kit, (-0.4, 0.0, 0.0), (0.92, 1.7, 0.24), worn=0.014)
    stone(kit, (0.46, 0.0, 0.0), (0.8, 1.7, 0.24), worn=0.014)
    stone(kit, (0.0, 0.0, 0.22), (1.5, 1.5, 0.2), worn=0.01)
    pillar_shaft(kit, 1.3, 0.4, 3.4, 8)
    stone(kit, (0.0, 0.0, 3.4), (1.5, 1.5, 0.17), worn=0.01, chips=0)
    stone(kit, (-0.31, 0.0, 3.56), (1.1, 1.72, 0.2), worn=0.014, chips=2)
    stone(kit, (0.55, 0.0, 3.56), (0.64, 1.72, 0.2), worn=0.014)
    crown(kit, 1.44, 0.62, 3.72, 0.16)


def column_foot(kit: Kit) -> None:
    stone(kit, (0.0, 0.0, -0.02), (1.0, 1.0, 0.3), worn=0.012, chips=2, hidden=(UNDER,))
    turned(kit, 0.27, ((0.47, 0.0), (0.485, 0.05), (0.46, 0.1), (0.4, 0.12), (0.39, 0.15), (0.42, 0.18), (0.4, 0.22), (0.34, 0.23)), 20)


def column(kit: Kit) -> None:
    column_foot(kit)
    fluted(kit, (0.0, 0.0, 0.46), (0.0, 0.0, 0.0), 0.37, 0.325, (0.66, 0.62, 0.68, 0.62), (0.0, 0.0))
    turned(kit, 3.02, ((0.3, 0.0), (0.345, 0.02), (0.345, 0.05), (0.32, 0.06), (0.4, 0.12), (0.45, 0.19), (0.3, 0.2)), 20)
    stone(kit, (0.0, 0.0, 3.2), (0.96, 0.96, 0.24), worn=0.012, chips=2)


def column_broken(kit: Kit) -> None:
    column_foot(kit)
    fluted(kit, (0.0, 0.0, 0.46), (0.0, 0.03, 0.0), 0.37, 0.355, (0.62, 0.5), (0.0, 0.13))
    fluted(kit, (0.42, -0.5, 0.31), (0.9, math.pi / 2.0, 0.0), 0.345, 0.335, (0.78,), (0.035, 0.09))
    fallen(kit, 5, -0.5, 0.75, -0.75, 0.5, 0.13, 0.3)


def plinth(kit: Kit) -> None:
    kit.box("stone", 0.0, 0.0, 0.0, 2.7, 2.7, 0.36)
    kit.box("stone", 0.0, 0.0, 0.36, 2.2, 2.2, 0.34)
    kit.box("stone", 0.0, 0.0, 0.7, 1.8, 1.8, 0.3)


def statue_base(kit: Kit) -> None:
    kit.box("stone", 0.0, 0.0, 0.0, 1.5, 1.5, 0.3)
    kit.box("stone", 0.0, 0.0, 0.3, 1.1, 1.1, 0.95, jitter=0.01)
    kit.box("stone", 0.0, 0.0, 1.25, 1.3, 1.3, 0.15)


def stairs(kit: Kit) -> None:
    for index in range(8):
        kit.box("stone", 0.0, FRONT * (1.8 - 0.45 * (index + 0.5)), 0.0, 3.0, 0.47, 0.3 * (index + 1), jitter=0.012)
    for x in (-1.72, 1.72):
        kit.box("stone", x, 0.0, 0.0, 0.46, 3.7, 0.9)
        kit.box("stone", x, 0.9, 0.9, 0.46, 1.9, 1.3 + kit.spread(0.2))
        kit.box("stone", x, 1.5, 2.2, 0.46, 0.7, 0.7)
    kit.scatter_blocks("stone", 6, -1.6, 1.6, 1.9, 2.4, 0.25, 0.5)


def doorway(kit: Kit) -> None:
    gate(kit, FRONT)
    for x in (-1.55, 1.55):
        kit.box("stone", x, 0.0, 0.0, 0.9, WALL_THICKNESS, 3.6, jitter=0.015)
        kit.box("stone", x, 0.0, 0.0, 1.0, WALL_THICKNESS + 0.14, 0.5)
    kit.box("stone", 0.0, 0.0, 2.7, 2.3, WALL_THICKNESS + 0.06, 0.9)
    kit.box("stone", 0.0, 0.0, 3.6, 4.1, WALL_THICKNESS + 0.14, 0.2)
    kit.box("void", 0.0, 0.3, 0.0, 2.2, 0.3, 2.7)
    for x in (-0.55, 0.55):
        kit.box("wood", x, 0.08, 0.02, 1.06, 0.1, 2.66, jitter=0.006)
        for z in (0.5, 1.4, 2.3):
            kit.box("iron", x, 0.02, z, 1.0, 0.03, 0.09)
    kit.box("stone", 0.0, FRONT * 0.75, 0.0, 2.6, 0.7, 0.1)


def grate(kit: Kit) -> None:
    kit.box("void", 0.0, 0.0, 0.0, 3.5, 3.5, 0.02)
    for index in range(12):
        kit.box("iron", -1.65 + index * 0.3, 0.0, 0.02, 0.07, 3.5, 0.06)
    for y in (-1.2, 0.0, 1.2):
        kit.box("iron", 0.0, y, 0.03, 3.5, 0.1, 0.07)
    for x in (-1.78, 1.78):
        kit.box("stone", x, 0.0, 0.0, 0.3, 3.86, 0.1)
    for y in (-1.78, 1.78):
        kit.box("stone", 0.0, y, 0.0, 3.86, 0.3, 0.1)


def rubble_large(kit: Kit) -> None:
    heap(kit, 3.7, 1.55, 1.75, 66, 0.22, 1.0)
    kit.beam("wood", (-2.7, -1.25, 0.12), (0.1, 0.15, 2.12), 0.22, 0.2)
    kit.beam("wood", (2.75, -1.3, 0.1), (1.05, 0.35, 1.92), 0.17, 0.17)


def rubble_small(kit: Kit) -> None:
    heap(kit, 1.66, 1.4, 1.2, 36, 0.18, 0.74)


def loose_blocks(kit: Kit) -> None:
    kit.scatter_blocks("stone", 6, -0.8, 0.8, -0.6, 0.6, 0.25, 0.55)


def torch(kit: Kit) -> None:
    kit.box("iron", 0.0, FRONT * 0.02, -0.28, 0.12, 0.04, 0.4)
    kit.rod("iron", (0.0, FRONT * 0.03, -0.12), (0.0, FRONT * 0.3, -0.02), 0.022)
    kit.rod("wood", (0.0, FRONT * 0.26, -0.3), (0.0, FRONT * 0.42, 0.42), 0.04)
    kit.cylinder("iron", 0.0, FRONT * 0.42, 0.38, 0.06, 0.14, segments=8, top=0.1, tilt_x=0.2)
    kit.flame(0.0, FRONT * 0.44, 0.54, 0.2)


def post(kit: Kit) -> None:
    lantern_mount(kit, FRONT)
    kit.box("wood", 0.0, 0.0, 0.0, 0.22, 0.22, 3.3, jitter=0.008)
    kit.beam("wood", (0.0, 0.05, 3.0), (0.0, FRONT * 1.25, 3.0), 0.13, 0.13)
    kit.beam("wood", (0.0, 0.0, 2.35), (0.0, FRONT * 0.62, 2.98), 0.09, 0.09)
    kit.box("stone", 0.0, 0.0, 0.0, 0.5, 0.5, 0.22, jitter=0.03)


def hanging_lantern(kit: Kit, lit: bool) -> None:
    y: float = FRONT * 1.05
    kit.rod("iron", (0.0, y, 2.94), (0.0, y, 2.79), 0.024, top=0.016)
    kit.cylinder("iron", 0.0, y, 2.59, 0.24, 0.2, segments=8, top=0.06)
    kit.cylinder("iron", 0.0, y, 2.17, 0.11, 0.08, segments=8, top=0.17)
    for index in range(4):
        angle: float = math.pi / 4.0 + index * math.pi / 2.0
        dx: float = math.cos(angle)
        dy: float = math.sin(angle)
        kit.rod("iron", (dx * 0.15, y + dy * 0.15, 2.22), (dx * 0.2, y + dy * 0.2, 2.61), 0.023, segments=4)
    kit.cylinder("glow" if lit else "void", 0.0, y, 2.24, 0.12, 0.35, segments=4, top=0.165, yaw=math.pi / 4.0)


def post_lantern(kit: Kit) -> None:
    post(kit)
    hanging_lantern(kit, False)


def post_lantern_lit(kit: Kit) -> None:
    post(kit)
    hanging_lantern(kit, True)


def great_lamp(kit: Kit, lit: bool) -> None:
    kit.cylinder("iron", 0.0, 0.0, 0.0, 0.62, 0.2, segments=12, top=0.5)
    kit.cylinder("iron", 0.0, 0.0, 0.2, 0.16, 1.3, segments=10, top=0.12)
    kit.cylinder("iron", 0.0, 0.0, 1.5, 0.3, 0.3, segments=12, top=0.78)
    kit.cylinder("iron", 0.0, 0.0, 1.8, 0.8, 0.1, segments=12)
    for index in range(8):
        angle: float = index * math.pi / 4.0
        lean: float = angle + (0.16 if index % 2 == 0 else -0.16)
        kit.rod("iron", (math.cos(angle) * 0.74, math.sin(angle) * 0.74, 1.88), (math.cos(lean) * 0.49, math.sin(lean) * 0.49, 3.06), 0.047, top=0.028)
    kit.cylinder("iron", 0.0, 0.0, 3.02, 0.56, 0.18, segments=12, top=0.78)
    kit.cylinder("iron", 0.0, 0.0, 3.2, 0.78, 0.58, segments=12, top=0.18)
    kit.cylinder("iron", 0.0, 0.0, 3.78, 0.1, 0.3, segments=6, top=0.025)
    if lit:
        kit.blob("glow", 0.0, 0.0, 2.0, 0.5, 0.5, 0.22, 0.05)
        kit.flame(0.0, 0.0, 2.25, 0.5)
    else:
        kit.blob("void", 0.0, 0.0, 1.98, 0.5, 0.5, 0.2, 0.08)


def great_lamp_dark(kit: Kit) -> None:
    great_lamp(kit, False)


def great_lamp_lit(kit: Kit) -> None:
    great_lamp(kit, True)


def candles(kit: Kit) -> None:
    kit.cylinder("iron", 0.0, 0.0, 0.0, 0.2, 0.02, segments=10)
    for x, y, height in ((0.0, 0.05, 0.36), (-0.1, -0.05, 0.24), (0.11, -0.04, 0.29)):
        kit.cylinder("wax", x, y, 0.02, 0.035, height, segments=8)
        kit.flame(x, y, 0.05 + height, 0.045)


def shrine(kit: Kit) -> None:
    kit.box("stone", 0.0, 0.0, 0.0, 1.0, 1.0, 0.5, jitter=0.02)
    kit.box("stone", 0.0, 0.36, 0.5, 1.0, 0.26, 1.0, jitter=0.02)
    kit.box("stone", 0.0, 0.25, 1.5, 1.14, 0.56, 0.14)
    kit.box("stone", 0.0, 0.25, 1.64, 0.8, 0.4, 0.14)
    for x, y, height in ((-0.28, -0.1, 0.3), (-0.06, 0.02, 0.22), (0.14, -0.14, 0.34), (0.32, 0.0, 0.18)):
        kit.cylinder("wax", x, y, 0.5, 0.04, height, segments=8)
        kit.flame(x, y, 0.53 + height, 0.05)


def brazier_flame(kit: Kit, x: float, y: float, radius: float, height: float, yaw: float) -> None:
    mesh = kit.mesh("brazier_flame")
    previous: list[BMVert] = []
    sides: int = 7
    z: float = 1.19
    for rise, width, lean in ((0.0, 0.71, 0.0), (0.23, 1.0, -0.24), (0.49, 0.68, -0.4), (0.74, 0.3, 0.36)):
        ring: list[BMVert] = []
        center_x: float = x + radius * lean * math.cos(yaw)
        center_y: float = y + radius * lean * math.sin(yaw)
        for side in range(sides):
            angle: float = yaw + math.tau * side / sides
            ring.append(mesh.verts.new((center_x + radius * width * math.cos(angle), center_y + radius * width * math.sin(angle), z + height * rise)))
        if previous:
            for side in range(sides):
                mesh.faces.new((previous[side - 1], previous[side], ring[side], ring[side - 1])).smooth = True
        else:
            mesh.faces.new(tuple(reversed(ring)))
        previous = ring
    tip: BMVert = mesh.verts.new((x + radius * 1.7 * math.cos(yaw), y + radius * 1.7 * math.sin(yaw), z + height))
    for side in range(sides):
        mesh.faces.new((previous[side - 1], previous[side], tip)).smooth = True


def brazier(kit: Kit) -> None:
    for index in range(3):
        angle: float = index * math.pi * 2.0 / 3.0
        kit.rod("iron", (math.cos(angle) * 0.46, math.sin(angle) * 0.46, 0.0), (math.cos(angle) * 0.3, math.sin(angle) * 0.3, 1.02), 0.052, top=0.072)
    kit.cylinder("iron", 0.0, 0.0, 0.79, 0.19, 0.32, segments=12, top=0.52)
    kit.cylinder("iron", 0.0, 0.0, 1.11, 0.55, 0.09, segments=12, top=0.53)
    for index in range(8):
        angle: float = index * math.tau / 8.0
        radius: float = 0.30 + kit.spread(0.025)
        kit.blob("brazier_coals", radius * math.cos(angle), radius * math.sin(angle), 1.20, 0.12, 0.095, 0.075, 0.015, detail=1, yaw=angle)
    brazier_flame(kit, -0.08, 0.04, 0.18, 0.67, 0.65)
    brazier_flame(kit, 0.15, 0.02, 0.11, 0.44, -0.38)
    brazier_flame(kit, -0.01, -0.16, 0.105, 0.32, -1.1)


def banner(kit: Kit, half: float, strips: int, emblem: bool) -> None:
    y: float = FRONT * 0.6
    kit.rod("iron", (-half - 0.12, y, 3.5), (half + 0.12, y, 3.5), 0.03)
    for x in (-half - 0.06, half + 0.06):
        kit.rod("iron", (x, FRONT * 0.5, 3.5), (x, y - 0.02, 3.5), 0.025)
    width: float = half * 2.0 / strips
    for index in range(strips):
        length: float = 2.1 + kit.rng.random() * 0.6
        kit.sheet("cloth", (-half + width * index + 0.006, y - 0.03, 3.5), (width - 0.012, 0.0, 0.0), (0.0, 0.0, -length), 3, 8, 0.1, ragged=0.07, pinned=False)
    if emblem:
        kit.cylinder("iron", 0.0, y - 0.07, 2.5, 0.36, 0.04, segments=14, tilt_x=math.pi / 2.0)
        kit.cylinder("iron", 0.0, y - 0.11, 2.5, 0.12, 0.06, segments=10, tilt_x=math.pi / 2.0)


def banner_narrow(kit: Kit) -> None:
    banner(kit, 0.62, 3, False)


def banner_wide(kit: Kit) -> None:
    banner(kit, 1.0, 5, True)


def trestle(kit: Kit, y: float, lean: float) -> None:
    kit.beam("wood", (-0.42, y, 0.0), (-0.12, y, 0.78), 0.07, 0.09)
    kit.beam("wood", (0.42, y, 0.0), (0.12, y, 0.78), 0.07, 0.09)
    kit.beam("wood", (-0.3, y, 0.3 + lean), (0.3, y, 0.3 + lean), 0.05, 0.07)


def table_broken(kit: Kit) -> None:
    for x in (-0.31, 0.0):
        kit.box("wood", x, 0.2, 0.4, 0.3, 3.3, 0.06, tilt_x=-0.24, jitter=0.01)
    kit.box("wood", 0.5, -0.3, 0.02, 0.3, 2.6, 0.06, yaw=0.5, tilt_y=0.05)
    trestle(kit, 1.2, 0.0)
    kit.beam("wood", (-0.5, -1.4, 0.05), (0.4, -1.1, 0.09), 0.07, 0.09)
    kit.beam("wood", (-0.2, -1.7, 0.04), (0.3, -1.9, 0.5), 0.07, 0.09)


def bench(kit: Kit) -> None:
    kit.box("wood", 0.0, 0.0, 0.44, 2.0, 0.38, 0.06, jitter=0.006)
    for x in (-0.8, 0.8):
        kit.box("wood", x, 0.0, 0.0, 0.07, 0.34, 0.44)
    kit.beam("wood", (-0.8, 0.0, 0.2), (0.8, 0.0, 0.2), 0.05, 0.07)


def gravestone(kit: Kit) -> None:
    kit.box("stone", 0.0, 0.0, 0.0, 0.95, 0.42, 0.14, jitter=0.02)
    kit.box("stone", 0.0, 0.0, 0.1, 0.7, 0.16, 1.0, tilt_x=0.07, tilt_y=0.03)
    kit.cylinder("stone", 0.0, 0.01, 1.1, 0.35, 0.16, segments=14, tilt_x=math.pi / 2.0 + 0.07)


def grave_cross(kit: Kit) -> None:
    kit.box("stone", 0.0, 0.0, 0.0, 0.5, 0.36, 0.12, jitter=0.02)
    kit.box("stone", 0.0, 0.0, 0.08, 0.2, 0.14, 1.25, tilt_x=-0.08, tilt_y=0.06)
    kit.box("stone", 0.05, 0.07, 0.78, 0.74, 0.14, 0.2, tilt_x=-0.08, tilt_y=0.06)


def grave_slab(kit: Kit) -> None:
    kit.box("stone", 0.0, 0.0, 0.0, 0.95, 2.0, 0.2, jitter=0.02)
    kit.box("stone", 0.0, 0.0, 0.2, 0.75, 1.8, 0.1, jitter=0.015)
    kit.box("stone", 0.0, 1.05, 0.0, 0.8, 0.18, 1.15, tilt_x=0.05)


def house(kit: Kit, width: float, depth: float, height: float, roof: float, windows: tuple[float, ...], door: float | None) -> None:
    hw: float = width / 2.0
    hd: float = depth / 2.0
    front: float = FRONT * hd
    kit.box("stone", 0.0, 0.0, 0.0, width + 0.12, depth + 0.12, 0.6, jitter=0.01)
    kit.box("plaster", 0.0, 0.0, 0.6, width, depth, height - 0.6)
    steps: int = 6
    for index in range(steps):
        span: float = depth * (1.0 - (index + 0.5) / steps)
        for x in (-hw + 0.1, hw - 0.1):
            kit.box("plaster", x, 0.0, height + roof * index / steps, 0.2, span, roof / steps + 0.01)
    for x in (-hw, hw):
        for y in (-hd, hd):
            kit.box("wood", x, y, 0.5, 0.2, 0.2, height - 0.5)
    for y in (-hd - 0.02, hd + 0.02):
        kit.beam("wood", (-hw, y, height - 0.08), (hw, y, height - 0.08), 0.18, 0.18)
        kit.beam("wood", (-hw, y, 1.9), (hw, y, 1.9), 0.12, 0.12)
        for index in range(1, 4):
            x: float = -hw + width * index / 4.0
            kit.box("wood", x, y, 0.6, 0.13, 0.13, height - 0.6)
        kit.beam("wood", (-hw + 0.1, y, 1.95), (-hw + width / 4.0, y, height - 0.1), 0.1, 0.1)
        kit.beam("wood", (hw - 0.1, y, 1.95), (hw - width / 4.0, y, height - 0.1), 0.1, 0.1)
    for x in (-hw - 0.02, hw + 0.02):
        kit.beam("wood", (x, -hd, height - 0.08), (x, hd, height - 0.08), 0.18, 0.18)
        kit.beam("wood", (x, -hd, 1.9), (x, hd, 1.9), 0.12, 0.12)
        kit.box("wood", x, 0.0, 0.6, 0.13, 0.13, height + roof * 0.55)
    slope: float = math.atan2(roof, hd + 0.45)
    length: float = math.hypot(roof, hd + 0.45) + 0.2
    for side in (-1.0, 1.0):
        kit.box("roof", 0.0, side * (hd + 0.45) / 2.0, height + roof / 2.0 - 0.12, width + 0.8, length, 0.16, tilt_x=-side * slope)
    kit.beam("roof", (-hw - 0.42, 0.0, height + roof + 0.02), (hw + 0.42, 0.0, height + roof + 0.02), 0.26, 0.2)
    kit.box("stone", hw * 0.45, hd * 0.3, height + roof * 0.3, 0.7, 0.7, roof * 0.7 + 0.9, jitter=0.012)
    for x in windows:
        kit.box("glow", x, front - 0.02, 1.25, 0.6, 0.06, 0.75)
        kit.box("wood", x, front - 0.06, 1.15, 0.8, 0.08, 0.1)
        kit.box("wood", x, front - 0.06, 2.0, 0.8, 0.08, 0.1)
        kit.box("wood", x, front - 0.07, 1.25, 0.05, 0.05, 0.75)
    slate_roof(kit, hw, hd, height, roof, windows)
    if door is not None:
        kit.box("wood", door, front - 0.04, 0.3, 1.0, 0.1, 2.0, jitter=0.005)
        kit.box("stone", door, front - 0.4, 0.0, 1.4, 0.7, 0.3)


def house_a(kit: Kit) -> None:
    house(kit, 6.2, 5.0, 3.1, 2.7, (-1.9, 1.9), 0.0)


def house_b(kit: Kit) -> None:
    house(kit, 4.6, 4.4, 3.9, 3.0, (0.9,), -0.9)


def stall(kit: Kit) -> None:
    front: float = FRONT * 0.78
    back: float = 0.78
    for x in (-1.4, 1.4):
        kit.box("wood", x, front, 0.0, 0.11, 0.11, 2.08, yaw=kit.spread(0.08), jitter=0.006)
        kit.box("wood", x, back, 0.0, 0.11, 0.11, 2.56, yaw=kit.spread(0.08), jitter=0.006)
        kit.beam("wood", (x, front - 0.12, 2.0), (x, back + 0.12, 2.5), 0.07, 0.09)
        kit.beam("wood", (x, front, 0.5), (x, back, 0.5), 0.05, 0.08)
        kit.beam("wood", (x, front, 1.1), (x, back, 1.75), 0.04, 0.06)
    kit.beam("wood", (-1.56, front, 2.06), (1.56, front, 2.06), 0.07, 0.09)
    kit.beam("wood", (-1.56, back, 2.54), (1.56, back, 2.54), 0.07, 0.09)
    kit.beam("wood", (-1.4, back, 1.2), (1.4, back, 1.2), 0.05, 0.08)
    for index in range(4):
        kit.box("wood", 0.0, front + 0.1 + index * 0.185, 0.86 + kit.spread(0.006), 2.96 + kit.spread(0.05), 0.175, 0.045, yaw=kit.spread(0.006), jitter=0.004)
    for x in (-0.9, 0.0, 0.9):
        kit.beam("wood", (x, front + 0.02, 0.82), (x, front + 0.72, 0.82), 0.06, 0.07)
    for index in range(11):
        height: float = 0.74 + kit.spread(0.03)
        kit.box("wood", -1.29 + index * 0.258, front - 0.03, 0.06, 0.24, 0.028, height, tilt_y=kit.spread(0.012))
    kit.beam("wood", (-1.4, front - 0.05, 0.3), (1.4, front - 0.05, 0.3), 0.04, 0.07)
    for index in range(5):
        x: float = -1.56 + index * 0.78
        kit.beam("wood", (x, front - 0.2, 2.03), (x, back + 0.18, 2.6), 0.05, 0.06)
    for index in range(4):
        kit.sheet("cloth", (-1.6 + index * 0.8, back + 0.2, 2.66), (0.8, 0.0, 0.0), (0.0, front - back - 0.42, -0.6), 4, 6, 0.2 + kit.rng.random() * 0.08)
    kit.sheet("cloth", (-1.62, front - 0.22, 2.11), (3.24, 0.0, 0.0), (0.0, -0.03, -0.42), 12, 3, 0.03, ragged=0.35, pinned=False)
    kit.sheet("cloth", (-1.45, back + 0.03, 2.5), (2.9, 0.0, 0.0), (0.0, 0.02, -1.5), 8, 6, 0.05, ragged=0.12, pinned=False)


def dead_tree_large(kit: Kit) -> None:
    grow(kit, ENGLISH_OAK)


def dead_tree_medium(kit: Kit) -> None:
    grow(kit, WHITE_WILLOW)


def dead_tree_small(kit: Kit) -> None:
    grow(kit, COMMON_ASH)


HALL_SHAFT_DRUMS: int = 5
HALL_DRUM: float = 1.1
HALL_SHAFT_RADIUS: float = 0.5
HALL_FLUTES: int = 16
HALL_TORUS: Profile = ((0.62, 0.0), (0.655, 0.05), (0.63, 0.1), (0.56, 0.12), (0.55, 0.15), (0.585, 0.18), (0.56, 0.22), (0.46, 0.23))
HALL_CAPITAL: Profile = ((0.42, 0.0), (0.485, 0.02), (0.485, 0.07), (0.45, 0.09), (0.46, 0.13), (0.55, 0.22), (0.68, 0.32), (0.735, 0.4), (0.4, 0.41))


def hall_footing(kit: Kit) -> float:
    stone(kit, (-0.36, 0.0, -0.04), (1.0, 1.7, 0.49), worn=0.014, chips=2, hidden=(UNDER,))
    stone(kit, (0.49, 0.0, -0.04), (0.74, 1.7, 0.49), worn=0.014, hidden=(UNDER,))
    stone(kit, (0.0, 0.0, 0.44), (1.42, 1.42, 0.21), worn=0.012, chips=2, hidden=(UNDER,))
    turned(kit, 0.63, HALL_TORUS, 24)
    return 0.85


def hall_shaft(kit: Kit, bottom: float, heights: tuple[float, ...], jag: float) -> None:
    fluted(kit, (0.0, 0.0, bottom), (0.0, 0.0, 0.0), HALL_SHAFT_RADIUS, HALL_SHAFT_RADIUS - 0.008 * len(heights), heights, (0.0, jag), HALL_FLUTES)


def hall_column(kit: Kit) -> None:
    bottom: float = hall_footing(kit)
    hall_shaft(kit, bottom, (HALL_DRUM,) * HALL_SHAFT_DRUMS, 0.0)
    top: float = bottom + HALL_DRUM * HALL_SHAFT_DRUMS
    turned(kit, top - 0.04, HALL_CAPITAL, 24)
    stone(kit, (-0.3, 0.0, top + 0.34), (1.02, 1.6, 0.32), worn=0.012, chips=2)
    stone(kit, (0.5, 0.0, top + 0.34), (0.62, 1.6, 0.32), worn=0.012)
    stone(kit, (0.0, 0.0, top + 0.64), (1.34, 1.34, 0.25), worn=0.014, chips=2)


def hall_column_broken(kit: Kit) -> None:
    bottom: float = hall_footing(kit)
    hall_shaft(kit, bottom, (HALL_DRUM, HALL_DRUM, 0.52), 0.12)
    fallen(kit, 7, -0.95, 0.85, FRONT * 1.35, FRONT * 0.95, 0.18, 0.42)


def hall_column_fallen(kit: Kit) -> None:
    bottom: float = hall_footing(kit)
    hall_shaft(kit, bottom, (0.42,), 0.085)
    for index, (x, yaw, length, jags) in enumerate(((1.05, 0.08, 1.0, (0.12, 0.02)), (2.18, -0.05, 1.04, (0.02, 0.02)), (3.4, 0.14, 1.04, (0.02, 0.03)), (4.56, 0.3, 1.0, (0.03, 0.12)))):
        fluted(kit, (x, index * 0.06, HALL_SHAFT_RADIUS - 0.07), (yaw, 0.0, math.pi / 2.0), HALL_SHAFT_RADIUS - 0.01, HALL_SHAFT_RADIUS - 0.02, (length,), jags, HALL_FLUTES)
    turned(kit, 0.0, HALL_CAPITAL, 24, kit.placed(5.86, 0.34, 0.6, 0.42, 0.0, 1.42))
    stone(kit, (6.5, 0.42, 0.02), (1.6, 1.6, 0.3), (0.5, 0.2, 0.12), worn=0.016, chips=3)
    fallen(kit, 9, 0.8, 6.0, -0.95, 0.95, 0.18, 0.44)


def edge_rubble_long(kit: Kit) -> None:
    heap(kit, 0.95, 1.5, 1.0, 17, 0.3, 0.95, False)


def edge_rubble_wide(kit: Kit) -> None:
    heap(kit, 1.2, 1.3, 0.9, 16, 0.3, 1.0, False)


def edge_rubble_drum(kit: Kit) -> None:
    heap(kit, 0.95, 1.25, 0.6, 11, 0.28, 0.7, False)
    fluted(kit, (-0.42, -0.4, 0.5), (0.8, 0.0, math.pi / 2.0), 0.46, 0.45, (1.05,), (0.05, 0.11), HALL_FLUTES)


NICHE_ROWS: int = 3
NICHE_COLUMNS: int = 4
NICHE_WIDTH: float = 0.66
NICHE_HEIGHT: float = 0.86
NICHE_PIER: float = 0.34
NICHE_BAND: float = 0.3
NICHE_FOOT: float = 0.6
NICHE_DEPTH: float = 0.36
NICHE_CORE: float = 0.9


def niche_tablet(kit: Kit, x: float, y: float, z: float) -> None:
    kit.box("stone", x, y, z, 0.42, 0.09, 0.62)
    kit.cylinder("gold", x, y - 0.035, z + 0.36, 0.07, 0.03, segments=10, tilt_x=math.pi / 2.0)


def hall_niches(kit: Kit) -> None:
    face: float = FRONT * (NICHE_CORE / 2.0 + NICHE_DEPTH)
    inner: float = FRONT * (NICHE_CORE / 2.0)
    kit.box("stone", 0.0, 0.0, 0.0, WALL_LENGTH, NICHE_CORE, NICHE_FOOT + NICHE_ROWS * (NICHE_HEIGHT + NICHE_BAND) + 0.4)
    kit.box("stone", 0.0, (face + inner) / 2.0, 0.0, WALL_LENGTH + 0.1, NICHE_DEPTH + 0.06, NICHE_FOOT)
    pitch: float = NICHE_WIDTH + NICHE_PIER
    left: float = -pitch * NICHE_COLUMNS / 2.0
    for row in range(NICHE_ROWS):
        base: float = NICHE_FOOT + row * (NICHE_HEIGHT + NICHE_BAND)
        kit.box("stone", 0.0, (face + inner) / 2.0, base + NICHE_HEIGHT, WALL_LENGTH + 0.06, NICHE_DEPTH + 0.04, NICHE_BAND)
        for column in range(NICHE_COLUMNS + 1):
            kit.box("stone", left + column * pitch, (face + inner) / 2.0, base, NICHE_PIER, NICHE_DEPTH, NICHE_HEIGHT)
        for column in range(NICHE_COLUMNS):
            x: float = left + column * pitch + pitch / 2.0
            kit.box("void", x, inner - 0.01, base, NICHE_WIDTH, 0.02, NICHE_HEIGHT)
            niche_tablet(kit, x, inner - 0.12, base + 0.02)
    top: float = NICHE_FOOT + NICHE_ROWS * (NICHE_HEIGHT + NICHE_BAND)
    kit.box("stone", 0.0, FRONT * 0.1, top, WALL_LENGTH + 0.16, NICHE_CORE + NICHE_DEPTH + 0.3, 0.4)


SHELF_WIDTH: float = 3.0
SHELF_DEPTH: float = 0.7
SHELF_LEVELS: int = 4
SHELF_RISE: float = 0.62
SHELF_TABLETS: int = 8


def hall_shelf(kit: Kit) -> None:
    height: float = 0.2 + SHELF_LEVELS * SHELF_RISE + 0.1
    for x in (-SHELF_WIDTH / 2.0, SHELF_WIDTH / 2.0):
        kit.box("stone", x, 0.0, 0.0, 0.22, SHELF_DEPTH + 0.06, height)
    kit.box("stone", 0.0, 0.0, 0.0, SHELF_WIDTH, SHELF_DEPTH, 0.2)
    gap: float = (SHELF_WIDTH - 0.3) / SHELF_TABLETS
    for level in range(SHELF_LEVELS):
        shelf: float = 0.2 + level * SHELF_RISE
        kit.box("stone", 0.0, 0.0, shelf + SHELF_RISE - 0.08, SHELF_WIDTH, SHELF_DEPTH, 0.08)
        for index in range(SHELF_TABLETS):
            x: float = -SHELF_WIDTH / 2.0 + 0.15 + gap * (index + 0.5)
            kit.box("stone", x, 0.0, shelf, 0.1, SHELF_DEPTH - 0.12, SHELF_RISE - 0.16)
            kit.cylinder("gold", x, FRONT * (SHELF_DEPTH / 2.0 - 0.05), shelf + SHELF_RISE - 0.32, 0.045, 0.02, segments=8, tilt_x=math.pi / 2.0)
    kit.box("stone", 0.0, 0.0, height - 0.1, SHELF_WIDTH + 0.3, SHELF_DEPTH + 0.14, 0.14)


TALLY_WIDTH: float = 1.3
TALLY_THICK: float = 0.36
TALLY_HEIGHT: float = 2.5
TALLY_ROWS: int = 7
TALLY_GROUPS: int = 3
TALLY_STROKE: float = 0.2
TALLY_CUT: float = 0.026


def tally_marks(kit: Kit, y: float, last: int) -> None:
    for row in range(TALLY_ROWS):
        z: float = TALLY_HEIGHT - 0.42 - row * 0.3
        for group in range(TALLY_GROUPS):
            x0: float = -TALLY_WIDTH / 2.0 + 0.16 + group * 0.36
            strokes: int = 4 if row < TALLY_ROWS - 1 or group < TALLY_GROUPS - 1 else last
            for stroke in range(strokes):
                x: float = x0 + stroke * 0.055
                kit.beam("void", (x, y, z), (x, y, z + TALLY_STROKE), TALLY_CUT, 0.012)
            if strokes == 4:
                kit.beam("void", (x0 - 0.04, y, z + 0.03), (x0 + 0.21, y, z + TALLY_STROKE - 0.03), TALLY_CUT, 0.014)


def tally_stone(kit: Kit) -> None:
    kit.box("stone", 0.0, 0.0, 0.0, TALLY_WIDTH + 0.3, TALLY_THICK + 0.3, 0.3)
    kit.box("stone", 0.0, 0.0, 0.3, TALLY_WIDTH, TALLY_THICK, TALLY_HEIGHT - 0.3)
    kit.box("stone", 0.0, 0.0, TALLY_HEIGHT, TALLY_WIDTH + 0.1, TALLY_THICK + 0.08, 0.16)
    tally_marks(kit, FRONT * (TALLY_THICK / 2.0 + 0.004), 2)
    tally_marks(kit, TALLY_THICK / 2.0 + 0.004, 4)


TIER_WIDTH: float = 4.0
TIER_DEPTH: float = 0.9
TIER_RISE: float = 0.55


def tiers(kit: Kit, count: int, back: float) -> None:
    depth: float = count * TIER_DEPTH
    for index in range(count):
        front: float = -depth / 2.0 + index * TIER_DEPTH
        kit.box("stone", 0.0, (front + depth / 2.0) / 2.0, 0.0, TIER_WIDTH, depth / 2.0 - front, TIER_RISE * (index + 1), jitter=0.008)
        kit.box("stone", 0.0, front + 0.06, TIER_RISE * (index + 1) - 0.02, TIER_WIDTH + 0.02, 0.16, 0.06)
    if back > 0.0:
        kit.box("stone", 0.0, depth / 2.0 + 0.25, 0.0, TIER_WIDTH, 0.5, count * TIER_RISE + back)
        kit.box("stone", 0.0, depth / 2.0 + 0.2, count * TIER_RISE + back, TIER_WIDTH + 0.08, 0.7, 0.2)


def hall_tiers(kit: Kit) -> None:
    tiers(kit, 4, 0.0)


def hall_gallery(kit: Kit) -> None:
    tiers(kit, 6, 1.6)
    for x in (-TIER_WIDTH / 2.0 + 0.3, TIER_WIDTH / 2.0 - 0.3):
        kit.box("stone", x, 6 * TIER_DEPTH / 2.0 - 0.1, 0.0, 0.6, 0.7, 6 * TIER_RISE + 1.8)


MODELS: dict[str, Callable[[Kit], None]] = {
    "wall_a": wall_a,
    "wall_b": wall_b,
    "wall_ruin": wall_ruin,
    "wall_window": wall_window,
    "wall_scaffold": wall_scaffold,
    "wall_works": wall_works,
    "wall_low": wall_low,
    "wall_low_piers": wall_low_piers,
    "pier": pier,
    "drystone_a": drystone_a,
    "drystone_b": drystone_b,
    "drystone_gap": drystone_gap,
    "drystone_low": drystone_low,
    "cairn": cairn,
    "pillar": pillar,
    "column": column,
    "column_broken": column_broken,
    "plinth": plinth,
    "statue_base": statue_base,
    "stairs": stairs,
    "doorway": doorway,
    "grate": grate,
    "rubble_large": rubble_large,
    "rubble_small": rubble_small,
    "loose_blocks": loose_blocks,
    "torch": torch,
    "post": post,
    "post_lantern": post_lantern,
    "post_lantern_lit": post_lantern_lit,
    "great_lamp": great_lamp_dark,
    "great_lamp_lit": great_lamp_lit,
    "candles": candles,
    "shrine": shrine,
    "brazier": brazier,
    "banner": banner_narrow,
    "banner_wide": banner_wide,
    "table_broken": table_broken,
    "bench": bench,
    "gravestone": gravestone,
    "grave_cross": grave_cross,
    "grave_slab": grave_slab,
    "house_a": house_a,
    "house_b": house_b,
    "stall": stall,
    "dead_tree_large": dead_tree_large,
    "dead_tree_medium": dead_tree_medium,
    "dead_tree_small": dead_tree_small,
    "hall_column": hall_column,
    "hall_column_broken": hall_column_broken,
    "hall_column_fallen": hall_column_fallen,
    "hall_niches": hall_niches,
    "hall_shelf": hall_shelf,
    "tally_stone": tally_stone,
    "hall_tiers": hall_tiers,
    "hall_gallery": hall_gallery,
    "edge_rubble_long": edge_rubble_long,
    "edge_rubble_wide": edge_rubble_wide,
    "edge_rubble_drum": edge_rubble_drum,
    "wall_low_ruin": wall_low_ruin,
}


def main() -> None:
    arguments: list[str] = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    if len(arguments) < 1:
        raise SystemExit("usage: blender -b --python blender/build_environment.py -- <output dir> [only=<id>,<id>]")
    target: str = arguments[0]
    only: set[str] = set()
    for argument in arguments[1:]:
        if argument.startswith("only="):
            only.update(argument[5:].split(","))
    os.makedirs(target, exist_ok=True)
    for index, (name, build) in enumerate(MODELS.items()):
        if only and name not in only:
            continue
        kit: Kit = Kit(1000 + index)
        build(kit)
        triangles: int = export(kit, os.path.join(target, f"{name}.glb"))
        print(f"built {name}: {triangles} triangles")


main()
