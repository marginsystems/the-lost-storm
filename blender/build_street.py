import math
import os
import sys
from pathlib import Path

sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from environment_kit import Kit, export, EMISSIONS

Point = tuple[float, float, float]
SPREAD: float = 3.12
CLOCK: float = 4.78
EMISSIONS["glow"] = ((1, 0.525, 0.178), 1.5)


def rail(kit: Kit, metal: str, points: list[Point], radius: float) -> None:
    for first, last in zip(points, points[1:]):
        kit.rod(metal, first, last, radius, 6)


def arch(side: int, t: float, y: float, lift: float) -> Point:
    return (side * SPREAD * (1 - t * t), y, 2.02 + 2.78 * t + lift)


def crest(kit: Kit, x: float, z: float, height: float) -> None:
    kit.cylinder("iron", x, 0, z, 0.049, height, 6, 0.024)
    kit.cylinder("gold", x, 0, z + height, 0.047, 0.055, 6, 0.091)
    kit.cylinder("iron", x, 0, z + height + 0.055, 0.093, 0.24, 6, 0)


def pier(kit: Kit, side: int) -> None:
    x: float = SPREAD * side
    for base, size, height in ((-0.28, 0.88, 0.46), (0.18, 0.71, 0.13), (0.31, 0.56, 1.5), (1.81, 0.7, 0.17), (1.98, 0.6, 0.14)):
        kit.box("stone", x, 0, base, size, size, height, jitter=0.008)
    for dx in (-0.22, 0.22):
        for dy in (-0.22, 0.22):
            kit.cylinder("iron", x + dx, dy, 0.31, 0.106, 1.52, 8)
            for z in (0.38, 1.66):
                kit.cylinder("gold", x + dx, dy, z, 0.115, 0.07, 8)
    kit.cylinder("iron", x, 0, 2.12, 0.32, 1.1, 8, 0.215)
    kit.cylinder("gold", x, 0, 3.2, 0.265, 0.105, 8)
    kit.cylinder("iron", x, 0, 3.305, 0.31, 0.91, 8, 0.058)
    crest(kit, x, 4.13, 0.3)
    for dx in (-0.25, 0.25):
        crest(kit, x + dx, 3.18, 0.46)
    for y in (-0.116, 0.116):
        rail(kit, "iron", [arch(side, i / 18, y, 0) for i in range(19)], 0.065)
    rail(kit, "gold", [arch(side, i / 18, 0, 0.405) for i in range(19)], 0.042)
    for i in range(5, 18):
        t: float = i / 18
        kit.rod("iron", arch(side, t, 0, 0), arch(side, t + 0.028, 0, 0.405), 0.031)
        kit.rod("iron", arch(side, t + 0.028, 0, 0.405), arch(side, t + 1 / 18, 0, 0), 0.031)
        if i % 2 == 0:
            px, _, pz = arch(side, t + 0.028, 0, 0.405)
            crest(kit, px, pz, 0.14)
    hook: Point = arch(side, 0.716, 0, 0)
    px, _, pz = hook
    kit.rod("iron", hook, (px, 0, 3.47), 0.024)
    kit.cylinder("iron", px, 0, 3.2, 0.314, 0.32, 6, 0.07)
    kit.cylinder("glow", px, 0, 2.76, 0.166, 0.45, 6, 0.235)
    kit.cylinder("iron", px, 0, 2.64, 0.08, 0.14, 6, 0.24)
    for i in range(6):
        a: float = math.tau * i / 6
        kit.rod("iron", (px + 0.18 * math.cos(a), 0.18 * math.sin(a), 2.75), (px + 0.25 * math.cos(a), 0.25 * math.sin(a), 3.21), 0.022)


def dial(kit: Kit) -> None:
    kit.cylinder("iron", 0, 0.16, CLOCK, 0.82, 0.32, 40, tilt_x=math.pi / 2)
    for side in (-1, 1):
        for y, radius, name in ((0.15, 0.76, "gold"), (0.2, 0.694, "iron"), (0.24, 0.62, "glow"), (0.28, 0.092, "gold")):
            kit.cylinder(name, 0, y * side, CLOCK, radius, 0.06, 40, tilt_x=-side * math.pi / 2)
        for i in range(24):
            a: float = math.tau * i / 24
            r: float = 0.398 if i % 2 == 0 else 0.55
            kit.rod("iron", (math.sin(a) * r, side * 0.309, CLOCK + math.cos(a) * r), (math.sin(a) * 0.627, side * 0.309, CLOCK + math.cos(a) * 0.627), 0.034 if i % 2 == 0 else 0.017)
        for x, z in ((-0.36, 0.16), (0.15, 0.47)):
            kit.rod("iron", (0, side * 0.317, CLOCK), (x * side, side * 0.317, CLOCK + z), 0.052, top=0.022)
    crest(kit, 0, CLOCK + 0.76, 0.45)


def drain(kit: Kit) -> None:
    kit.box("void", 0, 0, -0.095, 1.52, 0.94, 0.11)
    for side in (-1, 1):
        kit.box("iron", 0, 0.455 * side, -0.07, 1.6, 0.105, 0.13)
        kit.box("iron", 0.745 * side, 0, -0.07, 0.105, 0.825, 0.13)
        kit.box("gold", 0, 0.381 * side, 0.024, 1.41, 0.025, 0.032)
        for x in (-0.74, -0.25, 0.25, 0.74):
            kit.cylinder("gold", x, 0.455 * side, 0.057, 0.034, 0.017, 6)
    for index in range(-5, 6):
        kit.box("iron", index * 0.122, 0, -0.016, 0.054, 0.82, 0.066)
    kit.cylinder("iron", 0, 0, 0.048, 0.277, 0.023, 8)
    for i in range(8):
        a: float = math.tau * i / 8
        kit.rod("gold", (0, 0, 0.072), (math.sin(a) * 0.24, math.cos(a) * 0.24, 0.072), 0.032, top=0.009)
    kit.cylinder("gold", 0, 0, 0.07, 0.057, 0.027, 8)


def main() -> None:
    directory: Path = Path(sys.argv[sys.argv.index("--") + 1])
    directory.mkdir(parents=True, exist_ok=True)
    bridge: Kit = Kit(54)
    for side in (-1, 1):
        pier(bridge, side)
    dial(bridge)
    print("Market clock triangles", export(bridge, str(directory / "market_clock.glb")))
    grate: Kit = Kit(55)
    drain(grate)
    print("Steam grate triangles", export(grate, str(directory / "steam_grate.glb")))


main()
