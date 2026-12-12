import math
import os
import sys
from typing import Callable

sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from environment_kit import EMISSIONS, PALETTE, Kit, export

PALETTE["verdigris"] = ((0.025, 0.091, 0.092), 0.42, 0.54, False)
PALETTE["ember"] = ((0.65, 0.045, 0.005), 0.1, 0.6, True)
EMISSIONS["glow"] = ((1.0, 0.61, 0.25), 0.75)
EMISSIONS["ember"] = ((1.0, 0.105, 0.012), 1.65)


def arc(kit: Kit, name: str, radius: float, y: float, spring: float, start: float, finish: float, thickness: float, segments: int) -> None:
    def at(i: int) -> tuple[float, float, float]:
        a = start + (finish - start) * i / segments
        return radius * math.cos(a), y, spring + radius * math.sin(a)
    for i in range(segments):
        kit.rod(name, at(i), at(i + 1), thickness, 6)


def meridian_gate(kit: Kit) -> None:
    for side in (-1, 1):
        x = side * 4.1
        kit.cylinder("stone", x, 0, 1.1, 0.49, 1.98, 8, 0.41)
        for z, radius, height in [(1.4, 0.59, 0.16), (2.82, 0.54, 0.12), (3.0, 0.68, 0.23), (3.21, 0.57, 0.12)]:
            kit.cylinder("stone", x, 0, z, radius, height, 8)
            kit.cylinder("gold", x, 0, z + height, radius - 0.03, 0.04, 8)
        for i in range(6):
            a = math.tau * i / 6
            u, v = x + math.cos(a) * 0.45, math.sin(a) * 0.45
            kit.cylinder("gold", u, v, 1.53, 0.058, 1.32, 6, 0.035)
        kit.cylinder("stone", x, 0, 3.32, 0.48, 1.09, 8, 0.32)
        kit.cylinder("verdigris", x, 0, 4.38, 0.45, 1.32, 8, 0.04)
        kit.cylinder("gold", x, 0, 5.48, 0.11, 0.56, 6, 0.008)
        for j in (-1, 1):
            kit.rod("gold", (x, j * 0.29, 3.24), (x + side * 0.9, j * 0.29, 4.65), 0.1, 6, 0.018)
        kit.rod("gold", (x, 0, 3.88), (x + side * 1.62, 0, 3.88), 0.049)
        kit.sheet("verdigris", (x + side * 0.55, 0, 3.88), (side * 0.92, 0, 0), (0, 0, -2.2), 6, 8, 0.19, 0.33)
        for i in range(6 if side < 0 else 4):
            a = (i + 0.5) * 0.152
            kit.box("stone", side * 4.1 * math.cos(a), 0, 3.19 + 3.2 * math.sin(a), 0.48, 0.58, 0.49, tilt_y=-side * a, jitter=0.024)
        for y in (-0.31, 0.31):
            arc(kit, "gold", 3.86, y, 3.12, 0, math.pi, 0.052, 30)
        for i in range(1, 7):
            a = math.pi * i / 15
            u, z = side * 3.86 * math.cos(a), 3.12 + 3.86 * math.sin(a)
            kit.rod("gold", (u, -0.38, z), (u, 0.38, z), 0.075)
            if i >= 4:
                length = (i - 3) * 0.36
                kit.rod("gold", (u, 0, z), (u, 0, z - length), 0.018)
                kit.cylinder("glow", u, 0, z - length - 0.2, 0.02, 0.23, 5, 0.087)
    for r in (0.54, 0.73):
        arc(kit, "gold", r, 0, 6.32, 0, math.tau, 0.057, 20)
    kit.cylinder("glow", 0, 0, 5.93, 0.015, 0.39, 6, 0.22)
    kit.cylinder("glow", 0, 0, 6.32, 0.22, 0.39, 6, 0.015)
    for mesh in kit.parts.values():
        for vertex in mesh.verts:
            vertex.co.z = 1.1 + (vertex.co.z - 1.1) * 0.77


def shelf(kit: Kit, width: int, level: float, broken: float) -> None:
    for row in range(3):
        for i in range(-width, width + 1):
            x = i * 1.83 + kit.spread(0.27)
            y = row * 1.58 + kit.spread(0.26)
            cap = level + row * 1.9 + kit.spread(broken)
            kit.cylinder("stone", x, y, -16, 1.92, 16 + cap, 6, 1.29, yaw=kit.spread(0.22))
            kit.blob("stone", x, y, cap - 0.16, 1.32, 1.12, 0.53, 0.17, 1)


def belfry(kit: Kit, x: float, y: float, base: float, rise: float) -> None:
    kit.cylinder("stone", x, y, base - 4, 2.35, rise + 4, 8, 1.21)
    top = base + rise
    for dz in (-1.5, -0.3, 2.82):
        kit.cylinder("stone", x, y, top + dz, 1.58, 0.34, 8, 1.68)
        kit.cylinder("gold", x, y, top + dz + 0.31, 1.69, 0.085, 8)
    for i in range(8):
        a = math.tau * i / 8
        u, v = x + 1.28 * math.cos(a), y + 1.28 * math.sin(a)
        kit.cylinder("stone", u, v, top, 0.247, 2.92, 6, 0.17)
        kit.cylinder("verdigris", u, v, top + 3.15, 0.31, 1.27, 6, 0.008)
    kit.cylinder("glow", x, y, top + 0.42, 0.48, 1.83, 8, 0.29)
    kit.cylinder("verdigris", x, y, top + 3.15, 1.93, 4.54, 8, 0.13)
    kit.cylinder("gold", x, y, top + 7.61, 0.23, 1.34, 6, 0.016)


def crown(kit: Kit) -> None:
    shelf(kit, 7, -6, 1.2)
    for x, height in [(-10, 3), (-5, 6), (0, 11), (5, 5), (10, 2)]:
        belfry(kit, x, 2.8, -2, height)
        if x < 10:
            kit.box("stone", x + 2.5, 2.8, -6, 5, 2.4, 7.1)
            for j in range(4):
                kit.box("stone", x + 0.5 + 1.24 * j, 1.89, 1.1, 0.58, 0.58, 0.74)


def viaduct(kit: Kit) -> None:
    shelf(kit, 7, -2, 1.45)
    for i in range(-2, 3):
        x = 6 * i
        kit.box("stone", x, 2.6, -6, 2.18, 2.78, 11.92, jitter=0.08)
        kit.box("stone", x, 2.6, 5.85, 2.69, 3.32, 0.57)
        kit.cylinder("stone", x, 1.33, 0, 0.67, 8.56, 6, 0.36)
        kit.cylinder("gold", x, 1.33, 8.5, 0.39, 0.21, 6)
        kit.cylinder("stone", x, 1.33, 8.71, 0.37, 1.31, 6, 0.01)
        if i == 2:
            continue
        for j in range(13):
            if i == 0 and 2 <= j <= 8:
                continue
            a = math.pi * (j + 0.5) / 13
            kit.box("stone", x + 3 + 2.48 * math.cos(a), 2.6, 3.62 + 2.48 * math.sin(a), 0.69, 2.52, 0.68, tilt_y=-a, jitter=0.032)
        if i != 0:
            kit.box("stone", x + 3, 2.6, 6.32, 6, 3.1, 0.48)
            for j in range(6):
                kit.box("stone", x + 0.5 + j, 1.37, 6.79, 0.76, 0.5, 0.57, jitter=0.055)
    belfry(kit, -9.2, 5.5, -1, 8)


def foundry(kit: Kit) -> None:
    shelf(kit, 7, -0.8, 1.63)
    for i in range(-3, 4):
        x = i * 3.34
        height = 12.4 - abs(i) * 2.8 + kit.spread(0.43)
        kit.cylinder("stone", x, 2.9, -5, 2.12, height + 5, 8, 1.37)
        for level in (height * 0.4, height - 0.4):
            kit.cylinder("iron", x, 2.9, level, 1.85, 0.4, 8)
            kit.cylinder("ember", x, 2.9, level + 0.38, 1.76, 0.1, 8)
        for j in range(8):
            a = j * math.tau / 8
            u, v = x + math.cos(a) * 1.44, 2.9 + math.sin(a) * 1.44
            kit.cylinder("iron", u, v, height, 0.32, 1.5, 5, 0.08)
            if j >= 4:
                kit.cylinder("ember", u, v, height - 2.6, 0.072, 2.2, 5)
        kit.cylinder("ember", x, 2.9, height, 1.21, 0.13, 8)
        if i < 3:
            kit.rod("iron", (x, 1.3, height * 0.68), (x + 3.34, 1.3, height * 0.68 - 1.8 * (1 if i >= 0 else -1)), 0.32, 8)


BUILDERS: dict[str, Callable[[Kit], None]] = {
    "meridian_gate": meridian_gate,
    "storm_crown": crown,
    "broken_viaduct": viaduct,
    "caldera_forge": foundry,
}

if __name__ == "__main__":
    folder = sys.argv[sys.argv.index("--") + 1]
    os.makedirs(folder, exist_ok=True)
    for name, build in BUILDERS.items():
        model = Kit(723)
        build(model)
        print(name, export(model, os.path.join(folder, name + ".glb")))
