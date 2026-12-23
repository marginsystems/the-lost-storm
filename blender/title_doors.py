import math
import os
from dataclasses import dataclass

import bpy
import numpy
from numpy.typing import NDArray

Field = NDArray[numpy.float32]

DOOR = {"half": 3.5, "spring": 3.2, "tall": 6.7, "seam": 0.007}
SEAL = {"x": 0.0, "z": 3.17, "back": 1.46, "rope": 1.36, "marks": 1.17, "turn_out": 1.01, "turn_in": 0.6, "eye": 0.13}
BARS = {"low": 1.2, "high": 5.14, "half": 0.15, "reach": 1.1}
KEEPERS = {"at": (0.46, 0.86), "wide": 0.13, "tall": 0.275, "rivet": 0.222}
BANDS = ((1.5, 1.8), (4.55, 4.85))
FRAME = {"wide": 0.29, "raise": 0.085}
WOOD, IRON, BRONZE = 0, 1, 2
SEED = 11


@dataclass(frozen=True)
class DoorArt:
    height: Field
    colour: Field
    rough: Field
    metal: Field
    glow: Field
    inside: Field
    cell: float


def smooth(low: float, high: float, value: Field) -> Field:
    part = numpy.clip((value - low) / (high - low), 0, 1)
    return part * part * (3 - 2 * part)


def bevel(distance: Field, width: float) -> Field:
    part = numpy.clip(distance / width, 0, 1)
    return numpy.sqrt(numpy.clip(1 - (1 - part) ** 2, 0, 1))


def dome(distance: Field, radius: float) -> Field:
    return numpy.sqrt(numpy.clip(1 - (distance / radius) ** 2, 0, 1))


def blur(field: Field, sigma: float) -> Field:
    pad = int(sigma * 3) + 2
    wide = numpy.pad(field, pad, mode="edge")
    down = numpy.fft.fftfreq(wide.shape[0])[:, None]
    across = numpy.fft.rfftfreq(wide.shape[1])[None, :]
    soft = numpy.exp(-2 * (math.pi * sigma) ** 2 * (down**2 + across**2))
    out = numpy.fft.irfft2(numpy.fft.rfft2(wide) * soft, s=wide.shape)
    return out[pad:-pad, pad:-pad].astype(numpy.float32)


def noise(shape: tuple[int, int], cell: float, size: float, seed: int, power: float = 1.7, stretch: float = 1.0) -> Field:
    grain = numpy.random.default_rng(seed).standard_normal(shape)
    down = numpy.fft.fftfreq(shape[0], cell)[:, None] * stretch
    across = numpy.fft.rfftfreq(shape[1], cell)[None, :]
    reach = numpy.hypot(down, across) * size
    weight = 1 / (1 + reach**2) ** power
    field = numpy.fft.irfft2(numpy.fft.rfft2(grain) * weight, s=shape)
    field -= field.mean()
    return (field / field.std()).astype(numpy.float32)


def picture(folder: str, name: str, x: Field, z: Field, metres: float, turn: bool = False) -> Field:
    image = bpy.data.images.load(os.path.join(folder, name + ".webp"), check_existing=True)
    wide, tall = image.size
    flat = numpy.empty(wide * tall * 4, dtype=numpy.float32)
    image.pixels.foreach_get(flat)
    pixels = flat.reshape(tall, wide, 4)[..., :3]
    across, up = (z, x) if turn else (x, z)
    column = numpy.mod(across / metres * wide, wide).astype(numpy.int32) % wide
    row = numpy.mod(up / metres * tall, tall).astype(numpy.int32) % tall
    return pixels[row, column]


def rope(distance: Field, along: Field, radius: float, twists: float) -> Field:
    tube = dome(distance, radius)
    twist = 0.5 + 0.5 * numpy.sin(along * twists + distance / radius * 1.9)
    return tube * (0.72 + 0.28 * numpy.sqrt(twist))


def scales(x: Field, z: Field, area: Field, centres: list[tuple[float, float, float, float]], spiral: bool) -> Field:
    out = numpy.zeros_like(x)
    for cx, cz, radius, turn in centres:
        dx, dz = x - cx, z - cz
        away = numpy.hypot(dx, dz)
        here = (away < radius) & (area > 0)
        if not here.any():
            continue
        far = away[here]
        rim = bevel(radius - far, radius * 0.1)
        if spiral:
            angle = numpy.arctan2(dz[here], dx[here]) * math.copysign(1, turn) + turn
            phase = far / (radius * 0.3) - angle / math.tau
            ridge = numpy.abs(numpy.mod(phase, 1) - 0.5) * 2
            shape = 0.35 + 0.65 * numpy.sqrt(numpy.clip(1 - ridge**2, 0, 1))
            shape = numpy.maximum(shape, 1.05 * dome(far, radius * 0.15))
        else:
            phase = numpy.mod(far / (radius * 0.27), 1)
            ridge = numpy.abs(phase - 0.5) * 2
            shape = 0.4 + 0.6 * numpy.sqrt(numpy.clip(1 - ridge**2.4, 0, 1))
        out[here] = rim * shape + 0.001
    return out


def cloud_centres(rng: numpy.random.Generator) -> list[tuple[float, float, float, float]]:
    made: list[tuple[float, float, float, float]] = []
    for size in (0.36, 0.27, 0.19, 0.13):
        for _ in range(900):
            x, z = rng.uniform(0.2, 3.4), rng.uniform(4.85, 6.6)
            radius = size * rng.uniform(0.88, 1.12)
            if all(math.hypot(x - a, z - b) > (radius + c) * 0.8 for a, b, c, _ in made):
                made.append((x, z, radius, rng.choice((-1, 1)) * rng.uniform(1, 5)))
    return sorted(made, key=lambda entry: -entry[2] + rng.uniform(-0.05, 0.05))


def wave_centres() -> list[tuple[float, float, float, float]]:
    made: list[tuple[float, float, float, float]] = []
    radius = 0.235
    rows = 9
    for row in range(rows, -1, -1):
        z = 0.2 + row * radius * 0.52
        for column in range(-1, 9):
            made.append((column * radius * 2 + (radius if row % 2 else 0) + 0.1, z, radius, 0))
    return made


@dataclass
class Bench:
    x: Field
    z: Field
    cell: float
    height: Field
    kind: Field
    glow: Field

    def lay(self, shape: Field, top: Field, kind: int) -> None:
        over = (shape > 0) & (top > self.height)
        self.height[over] = top[over]
        self.kind[over] = kind

    def carve(self, mask: Field, depth: float) -> None:
        self.height -= mask * depth

    def stud(self, cx: float, cz: float, radius: float, rise: float, kind: int, square: bool = False) -> None:
        reach = int(radius * 1.5 / self.cell) + 2
        column = int((cx - self.x[0, 0]) / self.cell)
        row = int((cz - self.z[0, 0]) / self.cell)
        rows = slice(max(row - reach, 0), max(row + reach, 0))
        columns = slice(max(column - reach, 0), max(column + reach, 0))
        x, z = self.x[rows, columns] - cx, self.z[rows, columns] - cz
        if x.size == 0:
            return
        if square:
            away = numpy.maximum(numpy.abs(x), numpy.abs(z))
            shape = numpy.clip(1 - away / radius, 0, 1)
            skirt = bevel(radius - away, radius * 0.2) * 0.35
            top = numpy.maximum(shape, skirt)
        else:
            away = numpy.hypot(x, z)
            top = dome(away, radius * 0.72) * 0.75 + bevel(radius - away, radius * 0.25) * 0.25
        base = float(numpy.median(self.height[rows, columns]))
        here = away < radius
        level = base + top * rise
        view = self.height[rows, columns]
        over = here & (level > view)
        view[over] = level[over]
        self.kind[rows, columns][over] = kind


def edge_of(x: Field, z: Field) -> Field:
    straight = numpy.minimum(DOOR["half"] - numpy.abs(x), z)
    round_top = DOOR["half"] - numpy.hypot(x, z - DOOR["spring"])
    return numpy.where(z > DOOR["spring"], round_top, straight).astype(numpy.float32)


def boards(bench: Bench) -> None:
    wide = 0.388
    side = numpy.abs(bench.x)
    index = numpy.floor(side / wide)
    across = side - index * wide
    offset = numpy.sin(index * 12.9898 + numpy.sign(bench.x) * 4.1) * 0.007
    near = numpy.minimum(across, wide - across)
    grain = noise(bench.x.shape, bench.cell, 0.05, SEED + 1, 1.1, 0.06)
    bench.height[:] = offset + bevel(near, 0.022) * 0.03 - 0.03 + grain * 0.0016


def frames(bench: Bench, edge: Field) -> None:
    side = numpy.abs(bench.x)
    top = FRAME["raise"] * bevel(FRAME["wide"] - edge, 0.024)
    bench.lay(FRAME["wide"] - edge, top, IRON)
    away = numpy.abs(edge - FRAME["wide"] - 0.03)
    bench.lay(0.032 - away, 0.035 + 0.036 * rope(away, bench.x * 1 + bench.z * 1, 0.03, 95), BRONZE)
    bench.lay(0.03 - numpy.abs(edge - 0.045), FRAME["raise"] + 0.02 * dome(edge - 0.045, 0.03), IRON)
    for low, high in BANDS:
        gap = numpy.minimum(bench.z - low, high - bench.z)
        bench.lay(gap, 0.07 * bevel(gap, 0.022), IRON)
        for level in (low + 0.045, high - 0.045):
            away = numpy.abs(bench.z - level)
            bench.lay(0.014 - away, 0.07 + 0.012 * dome(away, 0.014), BRONZE)
    stile = 0.2 - side
    bench.lay(stile, 0.105 * bevel(stile, 0.026), IRON)
    away = numpy.abs(side - 0.16)
    bench.lay(0.018 - away, 0.105 + 0.014 * dome(away, 0.018), BRONZE)


def panels(bench: Bench, edge: Field) -> None:
    side = numpy.abs(bench.x)
    rng = numpy.random.default_rng(SEED)
    for area, spiral, centres in (
        (numpy.minimum(numpy.minimum(edge - 0.37, side - 0.25), BANDS[0][0] - 0.05 - bench.z), False, wave_centres()),
        (numpy.minimum(numpy.minimum(edge - 0.37, side - 0.25), bench.z - BANDS[1][1] - 0.05), True, cloud_centres(rng)),
    ):
        border = numpy.abs(area - 0.025)
        bench.lay(area, 0.018 + 0.02 * bevel(area, 0.02), BRONZE)
        bench.lay(0.024 - border, 0.04 + 0.022 * dome(border, 0.024), BRONZE)
        well = area - 0.055
        carved = scales(side, bench.z, well, centres, spiral)
        lift = 0.012 + carved * 0.062 * bevel(well, 0.03)
        inside = well > 0
        bench.height[inside] = lift[inside]
        bench.kind[inside] = BRONZE


def straps(bench: Bench) -> None:
    side = numpy.abs(bench.x)
    for level in (2.38, 3.96):
        reach = DOOR["half"] - 0.2 - side
        half = 0.085 + 0.035 * smooth(0, 1.7, side - 1.5)
        away = numpy.abs(bench.z - level)
        gap = numpy.minimum(half - away, reach)
        bench.lay(gap, 0.058 * bevel(gap, 0.02), IRON)
        ridge = 0.02 - away
        bench.lay(numpy.minimum(ridge, reach), 0.058 + 0.014 * dome(away, 0.02), IRON)
    for column, side_x in enumerate((1.78, 2.31, 2.84)):
        for row, level in enumerate((2.02, 2.76, 3.17, 3.58, 4.33)):
            big = (column + row) % 2 == 1
            for sign in (-1, 1):
                bench.stud(sign * side_x, level, 0.088 if big else 0.058, 0.08 if big else 0.05, IRON, True)


def studs(bench: Bench) -> None:
    for sign in (-1, 1):
        for low, high in BANDS:
            for index in range(8):
                bench.stud(sign * (0.42 + index * 0.385), (low + high) / 2, 0.052, 0.045, IRON)
        for level in (2.38, 3.96):
            for index in range(5):
                bench.stud(sign * (1.66 + index * 0.36), level, 0.046, 0.045, IRON)
        for index in range(9):
            bench.stud(sign * (DOOR["half"] - 0.165), 0.42 + index * 0.345, 0.05, 0.045, IRON)
        for index in range(9):
            bench.stud(sign * (0.3 + index * 0.352), 0.165, 0.05, 0.045, IRON)
        for index in range(12):
            angle = 0.07 + index * (math.pi / 2 - 0.12) / 11
            radius = DOOR["half"] - 0.165
            bench.stud(sign * math.cos(angle) * radius, DOOR["spring"] + math.sin(angle) * radius, 0.05, 0.045, IRON)


def line_gap(x: Field, z: Field, points: list[tuple[float, float]]) -> Field:
    out = numpy.full_like(x, 9)
    for (ax, az), (bx, bz) in zip(points, points[1:]):
        dx, dz = bx - ax, bz - az
        part = numpy.clip(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1)
        out = numpy.minimum(out, numpy.hypot(x - ax - part * dx, z - az - part * dz))
    return out


def seal(bench: Bench) -> None:
    x, z = bench.x - SEAL["x"], bench.z - SEAL["z"]
    away = numpy.hypot(x, z)
    angle = numpy.arctan2(x, z)
    base = 0.12
    disc = SEAL["back"] - away
    bench.lay(disc, base * bevel(disc, 0.035), IRON)
    inside = disc > 0.035
    bench.height[inside] = base
    bench.kind[inside] = IRON
    ring = numpy.abs(away - SEAL["rope"])
    bench.lay(0.06 - ring, base + 0.055 * rope(ring, angle, 0.06, 72), BRONZE)
    for radius, wide in ((1.275, 0.012), (1.045, 0.014)):
        ring = numpy.abs(away - radius)
        bench.lay(wide - ring, base + 0.02 * dome(ring, wide), BRONZE)
    for index in range(12):
        turn = index * math.tau / 12
        big = index % 3 == 0
        across = x * math.cos(turn) - z * math.sin(turn)
        up = x * math.sin(turn) + z * math.cos(turn) - SEAL["marks"]
        half, tall = (0.075, 0.088) if big else (0.036, 0.066)
        gap = numpy.minimum(half * (1 + up * 1.4) - numpy.abs(across), tall - numpy.abs(up))
        bench.lay(gap, base + (0.075 if big else 0.05) * bevel(gap, 0.022), BRONZE)
        middle = turn + math.pi / 12
        bench.stud(math.sin(middle) * SEAL["marks"], SEAL["z"] + math.cos(middle) * SEAL["marks"], 0.03, 0.026, IRON)
    turning(bench, x, z, away)
    boss(bench, x, z, away, angle)


def turning(bench: Bench, x: Field, z: Field, away: Field) -> None:
    base = 0.12
    gap = numpy.minimum(SEAL["turn_out"] - away, away - SEAL["turn_in"])
    inside = gap > 0
    lift = base - 0.03 + 0.09 * bevel(gap, 0.026)
    bench.height[inside] = lift[inside]
    bench.kind[inside] = IRON
    groove = numpy.zeros_like(x)
    for radius in (0.945, 0.665):
        groove = numpy.maximum(groove, smooth(0.018, 0.011, numpy.abs(away - radius)))
    for index in range(12):
        turn = index * math.tau / 12
        across = x * math.cos(turn) - z * math.sin(turn)
        up = x * math.sin(turn) + z * math.cos(turn)
        if index % 3 == 0:
            bolt = [(0.015, 0.925), (-0.06, 0.815), (0.06, 0.8), (-0.015, 0.685)]
            groove = numpy.maximum(groove, smooth(0.023, 0.014, line_gap(across, up, bolt)))
        else:
            arc = [(-0.075, 0.755), (0.0, 0.725), (0.075, 0.755)]
            groove = numpy.maximum(groove, smooth(0.018, 0.01, line_gap(across, up, arc)))
            groove = numpy.maximum(groove, smooth(0.018, 0.01, line_gap(across, up, [(0.0, 0.785), (0.0, 0.89)])))
            groove = numpy.maximum(groove, smooth(0.036, 0.027, numpy.hypot(across, up - 0.84)) * (index % 3 == 1))
    bench.carve(groove, 0.03)
    bench.glow[:] = numpy.maximum(bench.glow, groove)


def boss(bench: Bench, x: Field, z: Field, away: Field, angle: Field) -> None:
    base = 0.12
    edge = SEAL["turn_in"] - 0.012 - away
    inside = edge > 0
    lift = base + 0.02 + 0.03 * bevel(edge, 0.03) + 0.075 * numpy.sqrt(numpy.clip(1 - (away / SEAL["turn_in"]) ** 2, 0, 1))
    phase = numpy.log(numpy.maximum(away, 0.02)) * 1.15 + angle / math.tau * 3
    ridge = numpy.abs(numpy.mod(phase, 1) - 0.5) * 2
    arm = numpy.sqrt(numpy.clip(1 - ridge**2, 0, 1))
    reach = smooth(0.56, 0.5, away) * smooth(0.15, 0.2, away)
    finer = 0.5 + 0.5 * numpy.sin(phase * math.tau * 5)
    lift = lift + reach * (arm * 0.042 + finer * 0.007 * arm)
    bench.height[inside] = lift[inside]
    bench.kind[inside] = BRONZE
    collar = numpy.abs(away - SEAL["eye"] - 0.024)
    bench.lay(0.03 - collar, base + 0.125 + 0.03 * dome(collar, 0.03), BRONZE)
    eye = away < SEAL["eye"]
    bench.height[eye] = (base + 0.09 + 0.05 * dome(away, SEAL["eye"]))[eye]
    bench.kind[eye] = IRON
    bench.glow[:] = numpy.maximum(bench.glow, smooth(SEAL["eye"], SEAL["eye"] - 0.015, away))
    channel = smooth(0.2, 0.1, numpy.abs(numpy.mod(phase + 0.5, 1) - 0.5) * 2) * smooth(0.55, 0.42, away) * smooth(0.16, 0.2, away)
    bench.glow[:] = numpy.maximum(bench.glow, channel * 0.85)


def keepers(bench: Bench) -> None:
    for level in (BARS["low"], BARS["high"]):
        for at in KEEPERS["at"]:
            for sign in (-1, 1):
                across, up = numpy.abs(bench.x - sign * at), numpy.abs(bench.z - level)
                gap = numpy.minimum(KEEPERS["wide"] - across, KEEPERS["tall"] - up)
                bench.lay(gap, 0.08 + 0.02 * bevel(gap, 0.02), IRON)
                for step in (-1, 1):
                    for along in (-1, 1):
                        bench.stud(sign * at + along * KEEPERS["wide"] * 0.52, level + step * KEEPERS["rivet"], 0.032, 0.032, BRONZE)


def hammer(bench: Bench) -> None:
    dents = noise(bench.x.shape, bench.cell, 0.03, SEED + 2, 2.2)
    broad = noise(bench.x.shape, bench.cell, 0.14, SEED + 3, 2.2)
    pits = numpy.clip(noise(bench.x.shape, bench.cell, 0.012, SEED + 4, 1.4) - 1.6, 0, 2)
    iron = bench.kind == IRON
    bronze = bench.kind == BRONZE
    bench.height += iron * (dents * 0.0011 + broad * 0.0014 - pits * 0.0022) + bronze * (dents * 0.0004 + broad * 0.0006 - pits * 0.0008)


def weather(bench: Bench, folder: str) -> tuple[Field, Field, Field]:
    shape = bench.x.shape
    fine = blur(bench.height, 0.006 / bench.cell)
    wide = blur(bench.height, 0.03 / bench.cell)
    crest = numpy.clip((bench.height - fine) / 0.0028, -1, 1)
    hollow = numpy.clip((wide - bench.height) / 0.02, -1, 1)
    grain = noise(shape, bench.cell, 0.04, SEED + 5, 1.0)
    cloud = noise(shape, bench.cell, 0.35, SEED + 6, 1.3)
    runs = noise(shape, bench.cell, 0.06, SEED + 7, 1.2, 0.09)
    wear = smooth(0.22, 0.95, crest + grain * 0.07 + cloud * 0.08)
    dirt = smooth(-0.05, 0.6, hollow + grain * 0.12 + cloud * 0.14)
    iron = picture(folder, "iron_color", bench.x, bench.z, 0.9)
    planks = picture(folder, "planks_color", bench.x, bench.z, 1.55)
    rust_map = smooth(0.42, 0.75, iron[..., 0] - iron[..., 2] + grain * 0.05)
    colour = numpy.zeros((*shape, 3), dtype=numpy.float32)
    rough = numpy.zeros(shape, dtype=numpy.float32)
    metal = numpy.zeros(shape, dtype=numpy.float32)

    def paint(kind: int, layers: list[tuple[Field | float, tuple[float, float, float], float, float]]) -> None:
        here = bench.kind == kind
        tone = numpy.zeros((*shape, 3), dtype=numpy.float32)
        gloss = numpy.zeros(shape, dtype=numpy.float32)
        shine = numpy.zeros(shape, dtype=numpy.float32)
        for amount, rgb, roughness, metallic in layers:
            part = numpy.clip(amount if isinstance(amount, numpy.ndarray) else numpy.full(shape, amount, dtype=numpy.float32), 0, 1)
            tone = tone * (1 - part[..., None]) + numpy.asarray(rgb, dtype=numpy.float32) * part[..., None]
            gloss = gloss * (1 - part) + roughness * part
            shine = shine * (1 - part) + metallic * part
        colour[here], rough[here], metal[here] = tone[here], gloss[here], shine[here]

    streak = smooth(0.5, 2.1, runs + hollow * 0.6)
    paint(IRON, [
        (1.0, (0.085, 0.09, 0.1), 0.42, 0.95),
        (smooth(-0.6, 1.4, cloud), (0.05, 0.054, 0.062), 0.52, 0.9),
        (rust_map * 0.55 * smooth(-1.4, 0.8, cloud), (0.105, 0.043, 0.02), 0.82, 0.25),
        (dirt * 0.75, (0.02, 0.018, 0.018), 0.86, 0.2),
        (streak * 0.35, (0.12, 0.055, 0.026), 0.8, 0.2),
        (wear * 0.8, (0.36, 0.375, 0.4), 0.29, 1.0),
    ])
    paint(BRONZE, [
        (1.0, (0.3, 0.165, 0.062), 0.36, 1.0),
        (smooth(-0.4, 1.5, cloud + grain * 0.3), (0.13, 0.07, 0.03), 0.48, 0.95),
        (dirt * 0.9, (0.035, 0.085, 0.078), 0.85, 0.1),
        (smooth(0.35, 0.95, dirt), (0.012, 0.018, 0.018), 0.92, 0.0),
        (streak * 0.5, (0.075, 0.17, 0.15), 0.82, 0.1),
        (wear * 0.85, (0.74, 0.46, 0.19), 0.25, 1.0),
    ])
    paint(WOOD, [(1.0, (0.05, 0.034, 0.024), 0.72, 0.0), (dirt * 0.85, (0.008, 0.007, 0.007), 0.9, 0.0), (wear * 0.3, (0.13, 0.095, 0.07), 0.6, 0.0)])
    wood = bench.kind == WOOD
    colour[wood] *= (planks[wood].mean(axis=1, keepdims=True) / 0.36) ** 1.6
    lit = bench.glow > 0.02
    keep = (1 - 0.85 * bench.glow[lit])[..., None]
    colour[lit] = colour[lit] * keep
    rough[lit] = rough[lit] * (1 - bench.glow[lit]) + 0.35 * bench.glow[lit]
    metal[lit] = metal[lit] * (1 - bench.glow[lit])
    return colour, rough, metal


def door_art(folder: str, per_metre: int) -> DoorArt:
    cell = 1 / per_metre
    across = numpy.arange(-DOOR["half"] + cell / 2, DOOR["half"], cell, dtype=numpy.float32)
    up = numpy.arange(cell / 2, DOOR["tall"], cell, dtype=numpy.float32)
    x, z = numpy.meshgrid(across, up)
    bench = Bench(x, z, cell, numpy.zeros_like(x), numpy.zeros_like(x), numpy.zeros_like(x))
    edge = edge_of(x, z)
    boards(bench)
    panels(bench, edge)
    frames(bench, edge)
    straps(bench)
    keepers(bench)
    studs(bench)
    seal(bench)
    hammer(bench)
    seam = smooth(DOOR["seam"], DOOR["seam"] * 0.4, numpy.abs(x))
    bench.height -= seam * 0.12
    bench.glow *= 1 - smooth(DOOR["seam"] * 1.6, DOOR["seam"], numpy.abs(x))
    colour, rough, metal = weather(bench, folder)
    return DoorArt(bench.height, colour, rough, metal, bench.glow, edge, cell)
