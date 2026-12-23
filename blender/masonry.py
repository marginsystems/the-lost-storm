import math

import bmesh
from bmesh.types import BMEdge, BMesh, BMFace, BMVert
from mathutils import Matrix, Vector

from environment_kit import Kit

Profile = tuple[tuple[float, float], ...]

STONE: str = "stone"
EDGE_SHARE: float = 0.13
EDGE_MOST: float = 0.045
CHIP_LEAST: float = 0.16
CHIP_MOST: float = 0.42
OVERLAP: float = 0.02
COURSE_LEAST: float = 0.29
COURSE_SPREAD: float = 0.12
STONE_LEAST: float = 0.44
STONE_SPREAD: float = 0.5
STONE_STUB: float = 0.34
BROKEN_DEPTH: float = 0.42
BROKEN_KEEP: float = 0.72
COVERED: float = 0.46
CORES: int = 6
CORE_INSET: float = 0.02
CORE_DEPTH: float = 0.24
CORE_DROP: float = 0.4
SMALL: float = 0.4
FLUTES: int = 12
FLUTE_SHAPE: tuple[tuple[float, float], ...] = ((0.0, 1.0), (0.62, 1.0), (0.81, 0.86))
DRUM_JOINT: float = 0.034
DRUM_NECK: float = 0.91
DRUM_SLIP: float = 0.012
DRUM_TURN: float = 0.02
BREAK_LEAN: float = 1.5
BREAK_BITE: float = 0.4
GOLDEN: float = math.pi * (3.0 - math.sqrt(5.0))
FACING: float = 0.96

LEFT: Vector = Vector((-1.0, 0.0, 0.0))
RIGHT: Vector = Vector((1.0, 0.0, 0.0))
UNDER: Vector = Vector((0.0, 0.0, -1.0))
OVER: Vector = Vector((0.0, 0.0, 1.0))


def stone(kit: Kit, at: tuple[float, float, float], size: tuple[float, float, float], turn: tuple[float, float, float] = (0.0, 0.0, 0.0), worn: float = 0.018, chips: int = 1, hidden: tuple[Vector, ...] = ()) -> None:
    target = kit.mesh(STONE)
    kit.soft.add(STONE)
    placed: Matrix = kit.placed(*at, *turn)
    shape: Matrix = placed @ Matrix.Translation((0.0, 0.0, size[2] / 2.0)) @ Matrix.Diagonal((*size, 1.0))
    corners: list[BMVert] = list(bmesh.ops.create_cube(target, size=1.0, matrix=shape)["verts"])
    thinnest: float = min(size)
    upper: list[BMVert] = sorted(corners, key=lambda vert: vert.co.z)[4:]
    for vert in corners:
        vert.co += Vector((kit.spread(worn), kit.spread(worn), kit.spread(worn)))
    pieces: set[BMVert] = set(corners)
    for vert in kit.rng.sample(upper, min(chips, len(upper))):
        depth: float = thinnest * (CHIP_LEAST + kit.rng.random() * (CHIP_MOST - CHIP_LEAST))
        cut = bmesh.ops.bevel(target, geom=[vert], offset=depth, segments=1, affect="VERTICES", profile=0.5)
        pieces.discard(vert)
        pieces.update(cut["verts"])
    edges: set[BMEdge] = {edge for vert in pieces if vert.is_valid for edge in vert.link_edges}
    bmesh.ops.bevel(target, geom=list(edges), offset=min(EDGE_MOST, thinnest * EDGE_SHARE), segments=1, affect="EDGES", profile=0.5, clamp_overlap=True)
    made: set[BMFace] = newest(target)
    turned: Matrix = placed.to_3x3()
    unseen: list[Vector] = [turned @ way for way in hidden]
    gone: list[BMFace] = []
    for face in made:
        face.smooth = True
        face.normal_update()
        if any(face.normal.dot(way) > FACING for way in unseen):
            gone.append(face)
    if gone:
        bmesh.ops.delete(target, geom=gone, context="FACES_ONLY")


def newest(target: BMesh) -> set[BMFace]:
    target.faces.ensure_lookup_table()
    start: BMFace = target.faces[-1]
    found: set[BMFace] = {start}
    edge: list[BMFace] = [start]
    while edge:
        face: BMFace = edge.pop()
        for vert in face.verts:
            for other in vert.link_faces:
                if other not in found:
                    found.add(other)
                    edge.append(other)
    return found


def height_at(profile: Profile, x: float) -> float:
    for (x0, h0), (x1, h1) in zip(profile, profile[1:]):
        if x <= x1:
            return h0 + (h1 - h0) * max(0.0, (x - x0) / (x1 - x0))
    return profile[-1][1]


def course(kit: Kit, x0: float, x1: float) -> list[tuple[float, float]]:
    found: list[tuple[float, float]] = []
    at: float = x0
    while at < x1 - 0.01:
        width: float = STONE_LEAST + kit.rng.random() * STONE_SPREAD
        if at + width > x1 - STONE_STUB:
            width = x1 - at
        found.append((at, width))
        at += width
    return found


def core(kit: Kit, x: float, width: float, depth: float, top: float) -> None:
    target = kit.mesh(STONE)
    made = bmesh.ops.create_cube(target, size=1.0, matrix=Matrix.Translation((x, 0.0, top / 2.0)) @ Matrix.Diagonal((width, depth, top, 1.0)))
    buried: set[BMFace] = {face for vert in made["verts"] for face in vert.link_faces if face.normal.z < -FACING}
    bmesh.ops.delete(target, geom=list(buried), context="FACES_ONLY")


def broken_wall(kit: Kit, x0: float, x1: float, bottom: float, thickness: float, profile: Profile) -> None:
    span: float = (x1 - x0) / CORES
    for index in range(CORES):
        left: float = x0 + index * span
        low: float = min(height_at(profile, left), height_at(profile, left + span / 2.0), height_at(profile, left + span))
        core(kit, left + span / 2.0, span - CORE_INSET, thickness - CORE_DEPTH, low - CORE_DROP)
    at: float = bottom
    top: float = max(height for _, height in profile)
    while at < top - COURSE_LEAST * 0.5:
        rise: float = min(COURSE_LEAST + kit.rng.random() * COURSE_SPREAD, top - at)
        if top - at - rise < COURSE_LEAST * 0.5:
            rise = top - at
        row: list[tuple[float, float]] = [part for part in course(kit, x0, x1) if at + rise * 0.55 <= height_at(profile, part[0] + part[1] / 2.0)]
        for left, width in row:
            middle: float = left + width / 2.0
            spare: float = min(height_at(profile, left), height_at(profile, middle), height_at(profile, left + width)) - at - rise
            full: bool = spare > BROKEN_DEPTH or at + rise > top - 0.02
            hidden: list[Vector] = [UNDER]
            if any(abs(other + size - left) < 0.001 for other, size in row):
                hidden.append(LEFT)
            if any(abs(left + width - other) < 0.001 for other, _ in row):
                hidden.append(RIGHT)
            if spare > COVERED:
                hidden.append(OVER)
            if full:
                stone(kit, (middle, kit.spread(0.02), at), (width + OVERLAP, thickness + kit.spread(0.05), rise + OVERLAP), worn=0.014, chips=0 if spare > COVERED else 1, hidden=tuple(hidden))
                continue
            for side in (-1.0, 1.0):
                if kit.rng.random() > BROKEN_KEEP:
                    continue
                deep: float = thickness * (0.44 + kit.rng.random() * 0.1)
                stone(kit, (middle + kit.spread(0.03), side * (thickness - deep) / 2.0 + kit.spread(0.03), at), (width * (0.86 + kit.rng.random() * 0.12), deep, rise * (0.86 + kit.rng.random() * 0.14)), (kit.spread(0.07), kit.spread(0.05), kit.spread(0.06)), worn=0.026, chips=2, hidden=(UNDER,))
        at += rise


def fallen(kit: Kit, count: int, x0: float, x1: float, y0: float, y1: float, low: float, high: float) -> None:
    for _ in range(count):
        size: float = low + kit.rng.random() * (high - low)
        stone(kit, (x0 + kit.rng.random() * (x1 - x0), y0 + kit.rng.random() * (y1 - y0), -size * 0.1), (size * (1.05 + kit.rng.random() * 0.6), size, size * (0.5 + kit.rng.random() * 0.3)), (kit.rng.random() * math.pi, kit.spread(0.3), kit.spread(0.3)), worn=size * 0.05, chips=2, hidden=(UNDER,))


def heap(kit: Kit, rx: float, ry: float, rz: float, count: int, low: float, high: float, filled: bool = True) -> None:
    fill: float = rz * 0.66
    if filled:
        kit.blob("earth", 0.0, 0.0, 0.0, rx * 0.92, ry * 0.92, fill, 0.24, detail=2)
    for index in range(count):
        share: float = (index + 0.5) / count
        out: float = math.sqrt(share)
        angle: float = index * GOLDEN + kit.spread(0.35)
        x: float = math.cos(angle) * rx * out * 0.93
        y: float = math.sin(angle) * ry * out * 0.93
        rise: float = fill * math.sqrt(max(0.0, 1.0 - out * out * 0.95))
        size: float = low + (high - low) * kit.rng.random() ** 2.2
        flat: float = 0.42 + kit.rng.random() * 0.34
        lean_x: float = -math.sin(angle) * out * 0.5 + kit.spread(0.28)
        lean_y: float = math.cos(angle) * out * 0.5 + kit.spread(0.28)
        yaw: float = kit.rng.random() * math.pi
        local_x: float = math.cos(yaw) * lean_x + math.sin(yaw) * lean_y
        local_y: float = -math.sin(yaw) * lean_x + math.cos(yaw) * lean_y
        stone(kit, (x, y, max(-size * 0.12, rise - size * flat * 0.45)), (size * (1.05 + kit.rng.random() * 0.75), size, size * flat), (yaw, -local_x, local_y), worn=size * 0.06, chips=1 if size < SMALL else 2, hidden=(UNDER,))


def pillar_shaft(kit: Kit, side: float, bottom: float, top: float, courses: int) -> None:
    rise: float = (top - bottom) / courses
    core(kit, 0.0, side - CORE_DEPTH / 2.0, side - CORE_DEPTH / 2.0, top)
    for index in range(courses):
        cut: float = side * (0.5 + kit.spread(0.14))
        at: float = bottom + index * rise
        for start, width, inner in ((0.0, cut, RIGHT), (cut, side - cut, LEFT)):
            middle: float = start + width / 2.0 - side / 2.0
            hidden: tuple[Vector, ...] = (UNDER, OVER, inner)
            if index % 2 == 0:
                stone(kit, (middle, kit.spread(0.012), at), (width + OVERLAP, side + kit.spread(0.03), rise + OVERLAP), worn=0.012, chips=1 if kit.rng.random() < 0.45 else 0, hidden=hidden)
            else:
                stone(kit, (kit.spread(0.012), middle, at), (width + OVERLAP, side + kit.spread(0.03), rise + OVERLAP), (math.pi / 2.0, 0.0, 0.0), worn=0.012, chips=1 if kit.rng.random() < 0.45 else 0, hidden=hidden)


def crown(kit: Kit, side: float, tip: float, bottom: float, rise: float) -> None:
    target = kit.mesh(STONE)
    kit.soft.add(STONE)
    low: list[BMVert] = [target.verts.new((x * side / 2.0, y * side / 2.0, bottom)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    high: list[BMVert] = [target.verts.new((x * tip / 2.0 + kit.spread(0.02), y * tip / 2.0 + kit.spread(0.02), bottom + rise + kit.spread(0.02))) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    faces: list[BMFace] = [target.faces.new((low[index], low[(index + 1) % 4], high[(index + 1) % 4], high[index])) for index in range(4)]
    faces.append(target.faces.new(high))
    for face in faces:
        face.smooth = True
    ridges: list[BMEdge] = [edge for edge in {edge for vert in high for edge in vert.link_edges} if edge.is_valid]
    bmesh.ops.bevel(target, geom=ridges, offset=EDGE_MOST, segments=1, affect="EDGES", profile=0.5, clamp_overlap=True)


def ring(kit: Kit, placed: Matrix, radius: float, height: float, flutes: int, jag: float) -> list[BMVert]:
    target = kit.mesh(STONE)
    found: list[BMVert] = []
    lean: float = kit.rng.random() * math.tau
    bite: float = kit.rng.random() * math.tau
    for index in range(flutes * len(FLUTE_SHAPE)):
        share, deep = FLUTE_SHAPE[index % len(FLUTE_SHAPE)]
        angle: float = (index // len(FLUTE_SHAPE) + share) * math.tau / flutes
        drop: float = jag * (math.cos(angle - lean) * BREAK_LEAN + math.cos(angle * 3.0 - bite) * BREAK_BITE)
        out: float = radius * deep
        found.append(target.verts.new(placed @ Vector((math.cos(angle) * out, math.sin(angle) * out, height + drop + kit.spread(jag * 0.35)))))
    return found


def band(kit: Kit, lower: list[BMVert], upper: list[BMVert], crisp: bool = False) -> None:
    target = kit.mesh(STONE)
    count: int = len(lower)
    for index in range(count):
        after: int = (index + 1) % count
        target.faces.new((lower[index], lower[after], upper[after], upper[index])).smooth = True
        ridge: BMEdge | None = target.edges.get((lower[index], upper[index]))
        if crisp and index % len(FLUTE_SHAPE) != len(FLUTE_SHAPE) - 1 and ridge is not None:
            ridge.smooth = False


def lid(kit: Kit, placed: Matrix, rim: list[BMVert], height: float, jag: float, up: bool) -> None:
    target = kit.mesh(STONE)
    axis: Vector = placed @ Vector((0.0, 0.0, height))
    step: int = len(FLUTE_SHAPE)
    flutes: int = len(rim) // step
    inner: list[BMVert] = []
    for index in range(flutes):
        toward: Vector = rim[index * step].co.lerp(axis, 0.45 + kit.spread(0.08))
        inner.append(target.verts.new(toward + placed.to_3x3() @ Vector((0.0, 0.0, kit.spread(jag * 0.55)))))
    middle: BMVert = target.verts.new(axis + placed.to_3x3() @ Vector((0.0, 0.0, kit.spread(jag * 0.5))))
    for index in range(flutes):
        after: int = (index + 1) % flutes
        rows: tuple[tuple[BMVert, ...], ...] = (
            (*rim[index * step : (index + 1) * step], inner[index]),
            (rim[(index + 1) * step - 1], rim[after * step], inner[after], inner[index]),
            (inner[index], inner[after], middle),
        )
        for row in rows:
            target.faces.new(row if up else tuple(reversed(row))).smooth = True


def fluted(kit: Kit, at: tuple[float, float, float], turn: tuple[float, float, float], low: float, high: float, heights: tuple[float, ...], broken: tuple[float, float], flutes: int = FLUTES) -> None:
    kit.soft.add(STONE)
    placed: Matrix = kit.placed(*at, *turn)
    total: float = sum(heights)
    foot: float = 0.0
    before: list[BMVert] | None = None
    for index, height in enumerate(heights):
        last: bool = index == len(heights) - 1
        slip: Matrix = placed @ Matrix.Translation((kit.spread(DRUM_SLIP), kit.spread(DRUM_SLIP), 0.0)) @ Matrix.Rotation(kit.spread(DRUM_TURN), 4, "Z")
        start: float = low + (high - low) * foot / total
        end: float = low + (high - low) * (foot + height) / total
        base: list[BMVert] = ring(kit, slip, start * DRUM_NECK, foot, flutes, broken[0] if index == 0 else 0.0)
        lower: list[BMVert] = ring(kit, slip, start, foot + DRUM_JOINT, flutes, broken[0] * 0.5 if index == 0 else 0.0)
        upper: list[BMVert] = ring(kit, slip, end, foot + height - DRUM_JOINT, flutes, broken[1] if last else 0.0)
        if before is None:
            lid(kit, slip, base, foot, broken[0], False)
        else:
            band(kit, before, base)
        band(kit, base, lower)
        band(kit, lower, upper, True)
        if last:
            lid(kit, slip, upper, foot + height - DRUM_JOINT, broken[1], True)
        else:
            neck: list[BMVert] = ring(kit, slip, end * DRUM_NECK, foot + height, flutes, 0.0)
            band(kit, upper, neck)
            before = neck
        foot += height


def turned(kit: Kit, bottom: float, profile: Profile, segments: int, placed: Matrix | None = None) -> None:
    kit.soft.add(STONE)
    shape: Matrix = Matrix.Identity(4) if placed is None else placed
    target = kit.mesh(STONE)
    rows: list[list[BMVert]] = []
    for radius, height in profile:
        rows.append([target.verts.new(shape @ Vector((math.cos(index * math.tau / segments) * radius, math.sin(index * math.tau / segments) * radius, bottom + height))) for index in range(segments)])
    for lower, upper in zip(rows, rows[1:]):
        band(kit, lower, upper)
    crest: float = bottom + profile[-1][1]
    middle: BMVert = target.verts.new(shape @ Vector((0.0, 0.0, crest)))
    for index in range(segments):
        target.faces.new((rows[-1][index], rows[-1][(index + 1) % segments], middle)).smooth = True
