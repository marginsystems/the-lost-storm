import hashlib
import json
import math
import os
import sys
from pathlib import Path
from typing import NamedTuple

sys.path.append(os.path.dirname(os.path.abspath(__file__)))

import bpy
import numpy

EXPOSURE, GAMMA, WHITE = 1.6, 2.2, 0.995
EYE = {"y": -17.0, "z": 1.55}
PLANE = 1.2
WINDOWS = {"wide": (-12.6, 12.6, -3.1, 11.075), "tall": (-5.3, 5.3, -7.2, 15.74), "door": (-3.75, 3.75, -0.2, 7.0)}
GRIDS = {"wide": (421, 239), "tall": (211, 451)}
POSTS = {"x": 3.98, "y": -1.72, "reach": 0.66, "foot": 0.045, "middle": 4.434, "half": 0.8, "low": -0.4, "high": 2.45, "metre": 136}
OPENING = {"half": 3.44, "spring": 3.2}
SHARED = {"wide": 0.36, "tall": 0.5}
WET = {"from": -0.8, "to": -1.2, "most": 0.34}
SCENE = Path(__file__).resolve().parents[1] / "src" / "title-gate" / "scene"
SKY_SIZE = (4096, 2048)
FAR = {"window": (-13.0, 13.0, 5.0, 10.6), "size": (3120, 672), "rim": 0.022, "lit": (0.05, 0.075, 0.11), "light_x": -4.5}
RIDGES: tuple[dict[str, object], ...] = (
    {"seed": 3, "base": 7.7, "rough": 5.2, "fog": (5.4, 10.2), "soft": 0.03, "tone": (0.026, 0.04, 0.064), "keep": ()},
    {"seed": 11, "base": 6.7, "rough": 3.4, "fog": (5.6, 8.5), "soft": 0.006, "tone": (0.013, 0.02, 0.033), "keep": (
        (-3.62, 0.55, 7.55, 0.0), (-3.2, 0.17, 8.15, 0.62), (-3.98, 0.12, 7.95, 0.5), (-2.72, 0.42, 7.2, 0.0), (-2.44, 0.1, 7.62, 0.44),
        (10.35, 0.7, 7.35, 0.0), (10.05, 0.15, 8.0, 0.55), (10.82, 0.12, 7.75, 0.0), (11.5, 0.5, 6.95, 0.0),
        (-10.7, 0.62, 7.25, 0.0), (-10.35, 0.14, 7.85, 0.5), (-11.2, 0.11, 7.6, 0.0),
    )},
)
SHUT = (0.004, 0.006, 0.01)
BARS = {"low": (-1.37, 1.37, 0.94, 1.5), "high": (-1.37, 1.37, 4.65, 5.21)}
BAR_COLUMNS = 768
SHADE = {"soft": 7, "spare": 0.04, "most": 0.8}
DEPTH = (0.009, 0.25)
FLAT = {"wide": 7.0, "tall": 6.7, "metre": 100}
HEIGHT = {"low": -0.04, "span": 0.34}
LEVELS = {"gap": 2.6, "bolt": 1.7}
WEIGHTS = {"cold": 0.5, "fire": 0.82, "gap": 1.0, "bolt": 1.0}
SEED = 23

Array = numpy.ndarray


class Sky(NamedTuple):
    pixels: Array
    pitch: float
    centre: float


def load(folder: str, name: str) -> Array:
    image = bpy.data.images.load(os.path.join(folder, name + ".exr"))
    wide, tall = image.size
    held = numpy.empty(wide * tall * 4, dtype=numpy.float32)
    image.pixels.foreach_get(held)
    bpy.data.images.remove(image)
    return held.reshape(tall, wide, 4)


def save(folder: str, name: str, pixels: Array) -> None:
    tall, wide = pixels.shape[:2]
    whole = numpy.ones((tall, wide, 4), dtype=numpy.float32)
    if pixels.ndim == 2:
        whole[..., :3] = pixels[..., None]
    else:
        whole[..., : pixels.shape[2]] = pixels
    image = bpy.data.images.new(name, wide, tall, alpha=True)
    image.alpha_mode = "CHANNEL_PACKED"
    image.pixels.foreach_set(numpy.clip(whole, 0, 1).ravel())
    image.filepath_raw = os.path.join(folder, name + ".png")
    image.file_format = "PNG"
    image.save()
    bpy.data.images.remove(image)
    print("WROTE", name, wide, tall, flush=True)


def pack(light: Array) -> Array:
    return (1 - numpy.exp(-EXPOSURE * numpy.maximum(light, 0))) ** (1 / GAMMA)


def lum(light: Array) -> Array:
    return light[..., 0] * 0.3 + light[..., 1] * 0.55 + light[..., 2] * 0.15


def ease(low: float, high: float, value: Array) -> Array:
    share = numpy.clip((value - low) / (high - low), 0, 1)
    return share * share * (3 - 2 * share)


def sample(picture: Array, across: Array, up: Array) -> Array:
    tall, wide = picture.shape[:2]
    x = numpy.clip(across * wide - 0.5, 0, wide - 1.001)
    y = numpy.clip(up * tall - 0.5, 0, tall - 1.001)
    left, low = x.astype(int), y.astype(int)
    right, high = numpy.minimum(left + 1, wide - 1), numpy.minimum(low + 1, tall - 1)
    dx, dy = x - left, y - low
    if picture.ndim == 3:
        dx, dy = dx[..., None], dy[..., None]
    return (picture[low, left] * (1 - dx) + picture[low, right] * dx) * (1 - dy) + (picture[high, left] * (1 - dx) + picture[high, right] * dx) * dy


def shrink(picture: Array, wide: int, tall: int) -> Array:
    rows, columns = picture.shape[:2]
    step = max(1, math.floor(min(rows / tall, columns / wide)))
    if step > 1:
        trimmed = picture[: rows // step * step, : columns // step * step]
        picture = trimmed.reshape(rows // step, step, columns // step, step, -1).mean(axis=(1, 3)).squeeze()
    x, y = numpy.meshgrid((numpy.arange(wide) + 0.5) / wide, (numpy.arange(tall) + 0.5) / tall)
    return sample(picture, x, y)


def blurred(field: Array, sigma: float) -> Array:
    reach = math.ceil(sigma * 3)
    weights = numpy.exp(-0.5 * (numpy.arange(-reach, reach + 1) / sigma) ** 2)
    weights /= weights.sum()
    for axis in (0, 1):
        edges = [(reach, reach) if side == axis else (0, 0) for side in (0, 1)]
        field = numpy.apply_along_axis(numpy.convolve, axis, numpy.pad(field, edges, mode="edge"), weights, "valid")
    return field + 1e-4


def rolls(across: Array, up: Array, cells: float, octaves: int, seed: int) -> Array:
    total, weight, whole = numpy.zeros_like(across), 1.0, 0.0
    for octave in range(octaves):
        grid = numpy.random.default_rng(seed + octave).random((97, 97), dtype=numpy.float32)
        x, y = across * cells, up * cells
        left, low = numpy.floor(x).astype(int), numpy.floor(y).astype(int)
        dx, dy = x - left, y - low
        dx, dy = dx * dx * dx * (dx * (dx * 6 - 15) + 10), dy * dy * dy * (dy * (dy * 6 - 15) + 10)
        a, b = grid[low % 97, left % 97], grid[low % 97, (left + 1) % 97]
        c, d = grid[(low + 1) % 97, left % 97], grid[(low + 1) % 97, (left + 1) % 97]
        total += ((a * (1 - dx) + b * dx) * (1 - dy) + (c * (1 - dx) + d * dx) * dy) * weight
        whole += weight
        weight *= 0.52
        cells *= 2.07
    return total / whole


def load_sky() -> Sky:
    source = json.loads((SCENE / "sky.json").read_text())
    path = SCENE / "sky.webp"
    if hashlib.sha256(path.read_bytes()).hexdigest() != source["processed"]["sha256"]:
        raise ValueError(f"{path} does not match sky.json")
    projection = source["projection"]
    pitch, centre = float(projection["pitchDegrees"]), float(projection["centreU"])
    if projection["type"] != "equirectangular" or not -90 <= pitch <= 90 or not 0 <= centre <= 1:
        raise ValueError(f"Invalid title sky projection: {projection}")
    image = bpy.data.images.load(str(path), check_existing=False)
    try:
        image.colorspace_settings.name = "Non-Color"
        wide, tall = image.size
        if (wide, tall) != SKY_SIZE:
            raise ValueError(f"Expected {SKY_SIZE} title sky, got {(wide, tall)}")
        held = numpy.empty(wide * tall * 4, dtype=numpy.float32)
        image.pixels.foreach_get(held)
        return Sky(held.reshape(tall, wide, 4)[..., :3], math.radians(pitch), centre)
    finally:
        bpy.data.images.remove(image)


def sky_light(sky: Sky, x: Array, z: Array) -> Array:
    height = z - EYE["z"]
    sine, cosine = math.sin(sky.pitch), math.cos(sky.pitch)
    forward = -EYE["y"] * cosine - height * sine
    up = -EYE["y"] * sine + height * cosine
    across = sky.centre + numpy.arctan2(x, forward) / math.tau
    above = 0.5 + numpy.arctan2(up, numpy.hypot(x, forward)) / math.pi
    shown = sample(sky.pixels, across, above)
    return -numpy.log1p(-numpy.minimum(numpy.maximum(shown, 0) ** GAMMA, WHITE)) / EXPOSURE


def horizon(sky: Sky) -> tuple[Array, Array]:
    wide, tall = FAR["size"]
    left, right, low, high = FAR["window"]
    cell = (right - left) / wide
    x, z = numpy.meshgrid(left + (numpy.arange(wide) + 0.5) * cell, low + (numpy.arange(tall) + 0.5) / tall * (high - low))
    colour = sky_light(sky, x, z)
    whole = numpy.zeros_like(x)
    for ridge in RIDGES:
        soft = float(ridge["soft"])
        cover = sum(ease(-soft, soft, skyline(x + cell * shift, ridge) - z) for shift in (-0.375, -0.125, 0.125, 0.375)) / 4
        reach = round(FAR["rim"] / cell)
        beside = numpy.where(x > FAR["light_x"], numpy.roll(cover, reach, axis=1), numpy.roll(cover, -reach, axis=1))
        rim = cover * (1 - beside) * numpy.exp(-numpy.abs(x - FAR["light_x"]) * 0.22) * (len(ridge["keep"]) > 0)
        fog = ease(*ridge["fog"], z)[..., None]
        shade = numpy.array(ridge["tone"], dtype=numpy.float32)
        solid = shade * (0.9 + 0.1 * fog) + colour * 0.7 * (1 - fog) + numpy.array(FAR["lit"], dtype=numpy.float32) * rim[..., None]
        colour = colour * (1 - cover[..., None]) + solid * cover[..., None]
        whole = whole + (1 - whole) * cover
    return colour, whole


def skyline(x: Array, ridge: dict[str, object]) -> Array:
    across = x[:1] / 13 + 5
    rough = rolls(across, numpy.full_like(across, float(ridge["seed"])), 2.2, 6, SEED + int(ridge["seed"]))
    line = float(ridge["base"]) + (rough - 0.5) * float(ridge["rough"])
    for middle, half, top, roof in ridge["keep"]:
        away = numpy.abs(x[:1] - middle)
        teeth = 0.05 * (numpy.floor((x[:1] - middle) / 0.055) % 2)
        line = numpy.maximum(line, numpy.where(away < half, top + teeth, -9.0))
        if roof > 0:
            line = numpy.maximum(line, numpy.where(away < half * 1.3, top + 0.05 + roof * numpy.clip(1 - away / (half * 1.3), 0, 1) ** 1.25, -9.0))
    return numpy.broadcast_to(line, x.shape)


def spot(window: str, x: Array, y: Array, z: Array) -> tuple[Array, Array]:
    left, right, low, high = WINDOWS[window]
    share = -EYE["y"] / (y - EYE["y"])
    return (x * share - left) / (right - left), (EYE["z"] + (z - EYE["z"]) * share - low) / (high - low)


def tiled(tiles: list[list[Array]]) -> Array:
    return numpy.concatenate([numpy.concatenate(row, axis=1) for row in tiles], axis=0)


def groups(folder: str, stem: str, names: tuple[str, ...]) -> dict[str, Array]:
    return {name: load(folder, f"{stem}-{name}")[..., :3] * WEIGHTS[name] for name in names}


def depth_of(place: Array, grid: tuple[int, int]) -> Array:
    columns, rows = grid
    tall, wide = place.shape[:2]
    x = numpy.clip(numpy.round(numpy.linspace(0, 1, columns) * wide - 0.5).astype(int), 0, wide - 1)
    y = numpy.clip(numpy.round(numpy.linspace(0, 1, rows) * tall - 0.5).astype(int), 0, tall - 1)
    picked = place[numpy.ix_(y, x)]
    away = numpy.where(picked[..., 3] > 0.5, picked[..., 1] - EYE["y"], numpy.nan)
    for _ in range(max(rows, columns)):
        holes = numpy.isnan(away)
        if not holes.any():
            break
        padded = numpy.pad(away, 1, constant_values=numpy.nan)
        near = numpy.stack([padded[:-2, 1:-1], padded[2:, 1:-1], padded[1:-1, :-2], padded[1:-1, 2:]])
        found = numpy.where(numpy.isnan(near), -1, near).max(axis=0)
        away = numpy.where(holes & (found > 0), found, away)
    share = numpy.clip((1 / away - DEPTH[0]) / (DEPTH[1] - DEPTH[0]), 0, 1)
    whole = numpy.round(share * 65535)
    return numpy.stack([numpy.floor(whole / 256) / 255, whole % 256 / 255, numpy.zeros_like(whole)], axis=-1)


def open_air(holes: Array) -> Array:
    air = numpy.logical_and.accumulate(holes[::-1], axis=0)[::-1]
    for _ in range(3):
        for steps in (range(1, holes.shape[1]), range(holes.shape[1] - 2, -1, -1)):
            back = -1 if steps.step > 0 else 1
            for at in steps:
                air[:, at] |= holes[:, at] & air[:, at + back]
        for at in range(holes.shape[0] - 2, -1, -1):
            air[at] |= holes[at] & air[at + 1]
    return air


def grown(mask: Array, steps: int) -> Array:
    for _ in range(steps):
        padded = numpy.pad(mask, 1)
        mask = padded[1:-1, 1:-1] | padded[:-2, 1:-1] | padded[2:, 1:-1] | padded[1:-1, :-2] | padded[1:-1, 2:]
    return mask


def standing(place: Array) -> Array:
    near = numpy.hypot(numpy.abs(place[..., 0]) - POSTS["x"], place[..., 1] - POSTS["y"]) < POSTS["reach"]
    return grown((place[..., 3] > 0.5) & near & (place[..., 2] > POSTS["foot"]), 1)


def without(picture: Array, mask: Array) -> Array:
    bare = picture.copy()
    middle = picture.shape[1] // 2
    for half in (slice(0, middle), slice(middle, None)):
        reached = numpy.flatnonzero(mask[:, half].any(axis=0)) + half.start
        first, last = reached[0], reached[-1]
        for row in numpy.flatnonzero(mask[:, half].any(axis=1)):
            taken = numpy.flatnonzero(mask[row, half]) + half.start
            left, right = picture[row, 2 * first - taken - 1], picture[row, 2 * last - taken + 1]
            share = ease(0.3, 0.7, (taken - first) / max(last - first, 1))[:, None]
            bare[row, taken] = left * (1 - share) + right * share
    return bare


def posts(picture: Array, place: Array, window: str) -> Array:
    mask = standing(place)
    bare = without(picture, grown(mask, 3))
    soft = mask.astype(numpy.float32)
    soft = (soft + numpy.roll(soft, 1, 0) + numpy.roll(soft, -1, 0) + numpy.roll(soft, 1, 1) + numpy.roll(soft, -1, 1)) / 5
    left, right, low, high = WINDOWS[window]
    columns, rows = round(2 * POSTS["half"] * POSTS["metre"]), round((POSTS["high"] - POSTS["low"]) * POSTS["metre"])
    along, above = numpy.meshgrid((numpy.arange(columns) + 0.5) / columns, (numpy.arange(rows) + 0.5) / rows)
    up = (POSTS["low"] + above * (POSTS["high"] - POSTS["low"]) - low) / (high - low)
    pair = []
    for side in (-1, 1):
        across = (side * POSTS["middle"] + (along * 2 - 1) * POSTS["half"] - left) / (right - left)
        pair.append(numpy.concatenate([sample(bare, across, up), sample(soft, across, up)[..., None]], axis=-1))
    return numpy.concatenate(pair, axis=1)


def plate(folder: str, out: str, window: str, sky: Sky, far: tuple[Array, Array]) -> None:
    lit = groups(folder, f"{window}-full", ("cold", "fire", "bolt"))
    gap = load(folder, f"{window}-front-gap")[..., :3] * WEIGHTS["gap"]
    cover = load(folder, f"{window}-full-cold")[..., 3]
    place = load(folder, f"{window}-front-place")
    tall, wide = cover.shape
    left, right, low, high = WINDOWS[window]
    x, z = numpy.meshgrid(left + (numpy.arange(wide) + 0.5) / wide * (right - left), low + (numpy.arange(tall) + 0.5) / tall * (high - low))
    flare = lum(lit["fire"])
    lit["fire"] = lit["fire"] * (1 - ease(-WET["from"], -WET["to"], -z) * (1 - WET["most"] / numpy.maximum(flare, WET["most"])))[..., None]
    behind = sky_light(sky, x, z)
    strip = FAR["window"]
    along, above = (x - strip[0]) / (strip[1] - strip[0]), (z - strip[2]) / (strip[3] - strip[2])
    held = (sample(far[1], along, above) * (above < 1))[..., None]
    behind = behind * (1 - held) + sample(far[0], along, above) * held
    air = open_air(cover < 0.98)
    behind = numpy.where(air[..., None], behind, numpy.array(SHUT, dtype=numpy.float32))
    still = lit["cold"] + lit["fire"] + behind * (1 - cover[..., None])
    painted = pack(still)
    save(out, window, painted)
    warm = lum(lit["fire"]) / (lum(still) + 1e-4)
    half = (round(wide * SHARED[window]), round(tall * SHARED[window]))
    leaf = (PLANE - EYE["y"]) / -EYE["y"]
    beside = numpy.hypot(x * leaf, numpy.maximum(EYE["z"] + (z - EYE["z"]) * leaf - OPENING["spring"], 0)) > OPENING["half"]
    front = shrink(numpy.where(beside & ~air, 1.0, place[..., 3]), *half)
    shares = tiled([
        [shrink(warm, *half), shrink(numpy.sqrt(lum(gap) / LEVELS["gap"]), *half)],
        [shrink(numpy.sqrt(lum(lit["bolt"]) / LEVELS["bolt"]), *half), front],
    ])
    save(out, f"{window}-shares", shares)
    if window == "wide":
        save(out, "posts", posts(painted, place, window))
    place[standing(place), 3] = 0
    save(out, f"{window}-depth", depth_of(place, GRIDS[window]))


def doors(folder: str, out: str, art_path: str) -> None:
    whole = groups(folder, "door-leaves", ("cold", "fire"))
    bare = groups(folder, "door-bare", ("cold", "fire", "bolt"))
    shown, plain = pack(whole["cold"] + whole["fire"]), pack(bare["cold"] + bare["fire"])
    save(out, "doors", plain)
    art = numpy.load(art_path)
    height, glow = art["height"], art["glow"]
    cell = float(art["cell"])
    wide, tall = round(FLAT["wide"] * FLAT["metre"]), round(FLAT["tall"] * FLAT["metre"])
    x, z = numpy.meshgrid((numpy.arange(wide) + 0.5) / wide, (numpy.arange(tall) + 0.5) / tall)
    high = shrink(height, wide, tall)
    slope_z, slope_x = numpy.gradient(height, cell)
    size = numpy.sqrt(1 + slope_x**2 + slope_z**2)
    across, up = spot("door", x * FLAT["wide"] - FLAT["wide"] / 2, PLANE - high, z * FLAT["tall"])
    warm = lum(bare["fire"]) / (lum(bare["cold"] + bare["fire"]) + 1e-4)
    save(out, "relief", tiled([
        [shrink(-slope_x / size, wide, tall) * 0.5 + 0.5, shrink(-slope_z / size, wide, tall) * 0.5 + 0.5, (high - HEIGHT["low"]) / HEIGHT["span"]],
        [sample(warm, across, up), shrink(glow, wide, tall), sample(numpy.sqrt(lum(bare["bolt"]) / 1.5), across, up)],
    ]))
    cover = load(folder, "door-bars-place")[..., 3]
    strips = []
    left, right, low, high_edge = WINDOWS["door"]
    for name in ("low", "high"):
        window = BARS[name]
        columns, rows = BAR_COLUMNS, round(BAR_COLUMNS * (window[3] - window[2]) / (window[1] - window[0]))
        x, z = numpy.meshgrid(window[0] + (numpy.arange(columns) + 0.5) / columns * (window[1] - window[0]), window[2] + (numpy.arange(rows) + 0.5) / rows * (window[3] - window[2]))
        across, up = (x - left) / (right - left), (z - low) / (high_edge - low)
        under, over, held = sample(plain, across, up), sample(shown, across, up), sample(cover, across, up)
        fade = numpy.minimum(ease(window[0], window[0] + 0.08, x) * ease(window[1], window[1] - 0.08, x), ease(window[2], window[2] + 0.05, z) * ease(window[3], window[3] - 0.05, z))
        ground = 1 - held
        lit = blurred((over.sum(-1) + 0.04) * ground, SHADE["soft"]) / blurred((under.sum(-1) + 0.04) * ground, SHADE["soft"])
        shadow = numpy.clip(1 - lit - SHADE["spare"], 0, SHADE["most"]) * fade
        alpha = held + ground * shadow
        colour = over * (held / numpy.maximum(alpha, 0.02))[..., None]
        strips.append(numpy.concatenate([colour, alpha[..., None]], axis=-1))
    save(out, "bars", numpy.concatenate(strips, axis=0))


def main() -> None:
    folder, out, art_path, wanted = sys.argv[sys.argv.index("--") + 1 :][:4]
    os.makedirs(out, exist_ok=True)
    sky = load_sky()
    far = horizon(sky)
    for name in wanted.split(","):
        if name == "sky":
            save(out, "far", numpy.concatenate([pack(far[0]), far[1][..., None]], axis=-1))
        elif name == "doors":
            doors(folder, out, art_path)
        elif name == "passage":
            lit = groups(folder, "passage-walls", ("cold", "gap"))
            save(out, "passage", pack(lit["cold"] * 0.5 + lit["gap"] * 0.6))
        else:
            plate(folder, out, name, sky, far)


main()
