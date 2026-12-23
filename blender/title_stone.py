import functools
import math
import random
from typing import Callable

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

Place = Callable[[float, float, float], tuple[float, float, float]]
Span = tuple[float, float]

ARCH = {"spring": 3.2, "door": 3.5, "plane": 1.2, "end": 5.0}
ORDERS = ((0.0, 4.2, 4.95, 0.42), (0.4, 3.85, 4.24, 0.44), (0.8, 3.47, 3.9, 0.42))
SHAFTS = ((4.13, 0.33), (3.79, 0.73))
HOOD = {"low": 4.95, "high": 5.14, "front": -0.13}
WALL = {"front": 0.16, "deep": 1.5, "top": 7.35}
TOWER = {"x": 7.32, "y": 0.75, "radius": 2.0, "tall": 14.0}
STEPS = {"front": -2.3, "run": 0.44, "rise": 0.16, "count": 5}
YARD = -STEPS["rise"] * STEPS["count"]
BOX = {"half": 5.0}
JOINT = "joint"
CHIPS = {"size": 0.17, "contrast": 2.2, "deep": 0.075, "whole": 0.82}
LOST = 0.3
CORE = {"radius": 1.42}
KEY = {"front": -0.275, "z": 7.98, "ring": 0.3, "thick": 0.03}
SEED = 7


def flat(x: float, y: float, z: float) -> tuple[float, float, float]:
    return (x, y, z)


def ring(cx: float, cz: float) -> Place:
    def at(turn: float, y: float, radius: float) -> tuple[float, float, float]:
        return (cx + math.sin(turn) * radius, y, cz + math.cos(turn) * radius)

    return at


def drum(cx: float, cy: float) -> Place:
    def at(turn: float, inward: float, z: float) -> tuple[float, float, float]:
        radius = TOWER["radius"] - inward
        return (cx + math.sin(turn) * radius, cy - math.cos(turn) * radius, z)

    return at


@functools.cache
def worn_box(cuts: int) -> tuple[tuple[tuple[float, float, float], ...], tuple[tuple[int, ...], ...]]:
    work = bmesh.new()
    bmesh.ops.create_cube(work, size=BOX["half"] * 2)
    bmesh.ops.bevel(work, geom=work.edges[:], offset=1, segments=2, affect="EDGES", profile=0.62)
    if cuts:
        lines = [edge for edge in work.edges if abs(edge.verts[0].co.x - edge.verts[1].co.x) > BOX["half"]]
        bmesh.ops.subdivide_edges(work, edges=lines, cuts=cuts, use_grid_fill=True)
    work.verts.index_update()
    made = tuple(tuple(vertex.co) for vertex in work.verts), tuple(tuple(vertex.index for vertex in face.verts) for face in work.faces)
    work.free()
    return made


def block(work: bmesh.types.BMesh, one: Span, two: Span, three: Span, scale: float, place: Place, soft: float, jitter: float, cuts: int = 0) -> None:
    sizes = ((one[1] - one[0]) * scale, two[1] - two[0], three[1] - three[0])
    if min(sizes) < 0.03:
        return
    offset = min(soft, min(sizes) * 0.3) * random.uniform(0.7, 1.4)
    corners = [[random.uniform(-jitter, jitter) for _ in range(3)] for _ in range(8)]
    middle = ((one[0] + one[1]) / 2, (two[0] + two[1]) / 2, (three[0] + three[1]) / 2)
    flat_reach = BOX["half"] - 1
    spots, faces = worn_box(cuts)
    joint = work.verts.layers.float.get(JOINT)
    worn = work.verts.layers.deform.active
    made = []
    for spot in spots:
        at = [0.0, 0.0, 0.0]
        for axis in range(3):
            far, half = abs(spot[axis]), sizes[axis] / 2
            inner = half - offset
            at[axis] = math.copysign(inner + (far - flat_reach) * offset if far >= flat_reach else far / flat_reach * inner, spot[axis])
        shares = [min(max(at[axis] / sizes[axis] + 0.5, 0.0), 1.0) for axis in range(3)]
        for index, corner in enumerate(corners):
            weight = 1.0
            for axis in range(3):
                weight *= shares[axis] if index >> axis & 1 else 1 - shares[axis]
            for axis in range(3):
                at[axis] += corner[axis] * weight
        corner_piece = work.verts.new(place(middle[0] + at[0] / scale, middle[1] + at[1], middle[2] + at[2]))
        if joint is not None and worn is not None:
            corner_piece[joint] = min(max(abs(spot[0]) - flat_reach, abs(spot[2]) - flat_reach, 0.0), 1.0)
            corner_piece[worn][0] = corner_piece[joint]
        made.append(corner_piece)
    for face in faces:
        work.faces.new([made[index] for index in face])


def course(work: bmesh.types.BMesh, one: Span, two: Span, three: Span, wide: Span, scale: float, place: Place, gap: float = 0.006, soft: float = 0.026, proud: float = 0.022, cuts: int = 0, first: float = 0.0) -> None:
    at = one[0] - first / scale
    while at < one[1] - 1e-4:
        reach = random.uniform(*wide) / scale
        low, high = max(at, one[0]), min(at + reach, one[1])
        if (one[1] - high) * scale < wide[0] * 0.5:
            high = one[1]
        push = random.uniform(-proud, proud)
        block(work, (low + gap / scale, high - gap / scale), (two[0] + push, two[1]), (three[0] + gap, three[1] - gap), scale, place, soft, 0.006, cuts)
        at = high


def levels(low: float, high: float, tall: float) -> list[Span]:
    made: list[Span] = []
    at = low
    while at < high - 0.02:
        step = tall * random.uniform(0.86, 1.16)
        top = high if high - at - step < tall * 0.45 else at + step
        made.append((at, top))
        at = top
    return made


def orders(work: bmesh.types.BMesh) -> None:
    for index, (front, low, high, deep) in enumerate(ORDERS):
        count = (19, 27, 23)[index]
        step = math.pi / count
        middle = (low + high) / 2
        for stone in range(count):
            turn = -math.pi / 2 + stone * step
            if index == 0 and stone == count // 2:
                continue
            push = random.uniform(-0.03, 0.02) if index == 0 else random.uniform(-0.008, 0.008)
            grow = random.uniform(-0.02, 0.05) if index == 0 else 0
            block(work, (turn + 0.006 / middle, turn + step - 0.006 / middle), (front + push, front + deep), (low, high + grow), middle, ring(0, ARCH["spring"]), 0.024 if index == 0 else 0.018, 0.004, 3)
        for side in (-1, 1):
            left, right = sorted((side * low, side * high))
            for bottom, top in levels(0.42 if index == 0 else 0.3, ARCH["spring"], 0.52 if index == 0 else 0.44):
                push = random.uniform(-0.02, 0.02) if index == 0 else random.uniform(-0.006, 0.006)
                block(work, (left, right), (front + push, front + deep), (bottom + 0.006, top - 0.006), 1, flat, 0.024, 0.004)


def nails(work: bmesh.types.BMesh) -> None:
    front, low, high, _ = ORDERS[1]
    middle = (low + high) / 2 + 0.035
    size = 0.082

    def spike(at: Vector, turn: float) -> None:
        made = bmesh.ops.create_cone(work, cap_ends=True, segments=4, radius1=size * 1.32, radius2=0.012, depth=0.09)["verts"]
        for vertex in made:
            across, up, out = vertex.co
            spun = Matrix.Rotation(math.pi / 4, 2) @ Vector((across, up))
            lean = Matrix.Rotation(-turn, 2) @ spun
            vertex.co = at + Vector((lean.x, -out - 0.045, lean.y))

    count = 54
    for index in range(count):
        turn = -math.pi / 2 + (index + 0.5) * math.pi / count
        spike(Vector((math.sin(turn) * middle, front, ARCH["spring"] + math.cos(turn) * middle)), turn)
    for side in (-1, 1):
        for index in range(12):
            spike(Vector((side * middle, front, 0.62 + index * 0.222)), 0)


def tube(work: bmesh.types.BMesh, points: list[tuple[Vector, float]], sides: int) -> None:
    rings: list[list[bmesh.types.BMVert]] = []
    for index, (at, radius) in enumerate(points):
        before = points[max(index - 1, 0)][0]
        after = points[min(index + 1, len(points) - 1)][0]
        along = (after - before).normalized()
        side = along.cross(Vector((0, 1, 0))).normalized()
        other = side.cross(along)
        rings.append([work.verts.new(at + (side * math.cos(i * math.tau / sides) + other * math.sin(i * math.tau / sides)) * radius) for i in range(sides)])
    for low, high in zip(rings, rings[1:]):
        for index in range(sides):
            work.faces.new((low[index], low[(index + 1) % sides], high[(index + 1) % sides], high[index]))


def shafts(work: bmesh.types.BMesh) -> None:
    for radius, y in SHAFTS:
        thick = 0.088
        around = [(Vector((math.sin(turn) * radius, y, ARCH["spring"] + 0.02 + math.cos(turn) * radius)), thick * (0.96 + 0.07 * noise.noise(Vector((turn * 9, radius, 0))))) for turn in [(-0.5 + i / 96) * math.pi for i in range(97)]]
        tube(work, around, 14)
        for side in (-1, 1):
            x = side * radius
            profile = [(0.3, 0.15), (0.36, 0.155), (0.4, 0.13), (0.43, 0.145), (0.47, 0.105), (0.5, thick)]
            profile += [(0.5 + i * 0.1, thick * (0.97 + 0.05 * noise.noise(Vector((x * 3, i * 0.7, 2))))) for i in range(1, 22)]
            profile += [(2.66, 0.115), (2.7, 0.12), (2.73, 0.092), (2.82, 0.1), (2.93, 0.135), (3.02, 0.175), (3.04, 0.19), (3.19, 0.195), (3.2, 0.1)]
            tube(work, [(Vector((x, y, z)), wide) for z, wide in profile], 16)


def footing(work: bmesh.types.BMesh) -> None:
    for side in (-1, 1):
        for front, low, high, top in ((-0.12, 4.08, 5.1, 0.44), (0.27, 3.76, 4.3, 0.31), (0.67, 3.42, 3.95, 0.31)):
            left, right = sorted((side * low, side * high))
            block(work, (left, right), (front, 1.25), (0, top), 1, flat, 0.03, 0.006)


def hood(work: bmesh.types.BMesh) -> None:
    count = 23
    step = math.pi / count
    middle = (HOOD["low"] + HOOD["high"]) / 2
    for stone in range(count):
        turn = -math.pi / 2 + stone * step
        block(work, (turn + 0.004 / middle, turn + step - 0.004 / middle), (HOOD["front"] + random.uniform(-0.01, 0.01), 0.5), (HOOD["low"] + 0.01, HOOD["high"]), middle, ring(0, ARCH["spring"]), 0.034, 0.003, 2)
    for side in (-1, 1):
        x = side * middle
        block(work, (x - 0.19, x + 0.19), (HOOD["front"] - 0.09, 0.4), (ARCH["spring"] - 0.3, ARCH["spring"] - 0.01), 1, flat, 0.06, 0.012)
        block(work, (x - 0.13, x + 0.13), (HOOD["front"] - 0.03, 0.4), (ARCH["spring"] - 0.47, ARCH["spring"] - 0.3), 1, flat, 0.07, 0.012)


def keystone(work: bmesh.types.BMesh) -> None:
    middle = 4.72
    half = math.pi / 19 / 2 * 1.12
    block(work, (-half, half), (-0.27, 0.45), (4.12, 5.42), middle, ring(0, ARCH["spring"]), 0.04, 0.006, 3)


def crest(work: bmesh.types.BMesh) -> None:
    middle = Vector((0, KEY["front"], KEY["z"]))

    def spot(turn: float, radius: float) -> Vector:
        return middle + Vector((math.sin(turn) * radius, 0, math.cos(turn) * radius))

    tube(work, [(spot(i / 64 * math.tau, KEY["ring"]), KEY["thick"] * 1.15) for i in range(65)], 8)
    for arm in range(3):
        start = arm * math.tau / 3
        tube(work, [(spot(start + (i / 30) ** 0.8 * 3.6, 0.03 + (KEY["ring"] - 0.075) * i / 30), KEY["thick"] * (0.55 + 0.9 * math.sin(math.pi * (i + 2) / 34))) for i in range(31)], 8)
    block(work, (-0.52, 0.52), (-0.33, 0.45), (8.6, 8.72), 1, flat, 0.05, 0.008, 2)
    block(work, (-0.45, 0.45), (-0.3, 0.45), (8.52, 8.6), 1, flat, 0.05, 0.006, 2)


def curtain(work: bmesh.types.BMesh) -> None:
    inner, outer = 4.62, TOWER["x"] - 1.6
    for low, high in levels(0, WALL["top"], 0.46):
        for side in (-1, 1):
            clear = inner if low < ARCH["spring"] else math.sqrt(max(inner**2 - (low - ARCH["spring"]) ** 2, 0.0))
            left, right = sorted((side * clear, side * outer))
            course(work, (left, right), (WALL["front"], WALL["deep"]), (low, high), (0.5, 1.05), 1, flat, first=random.uniform(0, 0.4))
    for side in (-1, 1):
        clear = math.sqrt(4.98**2 - (WALL["top"] - ARCH["spring"]) ** 2)
        left, right = sorted((side * clear, side * outer))
        course(work, (left, right), (WALL["front"] - 0.12, WALL["deep"] + 0.1), (WALL["top"], WALL["top"] + 0.2), (0.7, 1.2), 1, flat, proud=0.012)


def tower(work: bmesh.types.BMesh, side: int) -> None:
    place = drum(side * TOWER["x"], TOWER["y"])
    reach = 1.75
    for index, (low, high) in enumerate(levels(YARD, TOWER["tall"], 0.47)):
        out = 0.0
        if low < 1.0:
            out = 0.24 * (1 - max(low, 0) / 1.0) ** 1.3 + 0.03
        slit = 5.9 < low < 7.5
        spans = [(-reach, reach)]
        if slit:
            at = -side * 0.42
            spans = [(-reach, at - 0.055), (at + 0.055, reach)]
        for span in spans:
            course(work, span, (-out, 0.55), (low, high), (0.5, 0.95), TOWER["radius"], place, proud=0.024, cuts=2, first=random.uniform(0.1, 0.45) if index % 2 else 0.0)
    for low, high, out in ((1.0, 1.16, 0.14), (8.55, 8.72, 0.13), (8.72, 8.84, 0.07)):
        course(work, (-reach, reach), (-out, 0.4), (low, high), (0.6, 0.9), TOWER["radius"], place, proud=0.008, soft=0.04, cuts=2)


def far_wall(work: bmesh.types.BMesh) -> None:
    rows = levels(YARD, 6.6, 0.46)
    walk = [row for row in rows if row[0] <= 5.7]
    teeth = [row for row in rows if row[0] > 5.7]
    for side in (-1, 1):
        left, right = sorted((side * (TOWER["x"] + 1.5), side * 15.6))
        for low, high in walk:
            course(work, (left, right), (1.5, 2.3), (low, high), (0.5, 1.05), 1, flat, first=random.uniform(0, 0.4))
        at = left + (0.1 if side > 0 else 0.5)
        while at < right:
            for low, high in teeth:
                if random.random() < LOST:
                    break
                course(work, (at, at + 0.95), (1.5, 2.3), (low, high), (0.4, 0.6), 1, flat)
            at += 1.75


def core(work: bmesh.types.BMesh) -> None:
    for side in (-1, 1):
        middle = Matrix.Translation((side * TOWER["x"], TOWER["y"], (TOWER["tall"] + YARD) / 2))
        bmesh.ops.create_cone(work, cap_ends=True, segments=48, radius1=CORE["radius"], radius2=CORE["radius"], depth=TOWER["tall"] - YARD, matrix=middle)
        for near, far, front, back, top in ((TOWER["x"] + 1.2, 15.8, 1.86, 2.1, 5.6), (4.9, TOWER["x"] - 1.0, 0.7, 1.2, WALL["top"] - 0.1)):
            size = Matrix.Diagonal((far - near, back - front, top - YARD, 1))
            place = Matrix.Translation((side * (near + far) / 2, (front + back) / 2, (top + YARD) / 2))
            bmesh.ops.create_cube(work, size=1, matrix=place @ size)


def stairs(work: bmesh.types.BMesh) -> None:
    half = 5.6
    for row, (near, far) in enumerate(((-2.32, -1.46), (-1.45, -0.55), (-0.54, 0.36), (0.37, 1.16))):
        course(work, (-half, half), (near + 0.006, far - 0.006), (-0.3, 0.0), (0.9, 1.6), 1, flat, proud=0.0, first=0.5 * (row % 2), soft=0.022)
    for step in range(STEPS["count"]):
        top = -(step + 1) * STEPS["rise"]
        near = STEPS["front"] - (step + 1) * STEPS["run"]
        wide = half + 0.3 * (step + 1)
        course(work, (-wide, wide), (near, near + STEPS["run"] + 0.3), (top - 0.4, top), (1.1, 2.2), 1, flat, proud=0.012, soft=0.034, first=random.uniform(0, 1))


def setts(work: bmesh.types.BMesh) -> None:
    near, far = -15.5, STEPS["front"] - STEPS["count"] * STEPS["run"]
    y = far
    row = 0
    while y > near:
        deep = random.uniform(0.17, 0.23)
        reach = 3.2 + (17 + y) * 0.72
        x = -reach + (0.13 if row % 2 else 0)
        while x < reach:
            wide = random.uniform(0.2, 0.34)
            top = YARD + 0.014 * noise.noise(Vector((x * 0.8, y * 0.8, 0))) * 2 + random.uniform(-0.012, 0.012)
            block(work, (x + 0.009, x + wide - 0.009), (y - deep + 0.009, y - 0.009), (YARD - 0.16, top), 1, flat, 0.036, 0.012)
            x += wide
        y -= deep
        row += 1


def flags(work: bmesh.types.BMesh) -> None:
    for side in (-1, 1):
        y = 1.6
        row = 0
        while y > STEPS["front"] - STEPS["count"] * STEPS["run"]:
            deep = random.uniform(0.34, 0.56)
            x = 5.7 + (0.2 if row % 2 else 0)
            while x < 16:
                wide = random.uniform(0.4, 0.8)
                top = YARD + 0.05 * noise.noise(Vector((x * 0.5, y * 0.5, side))) + random.uniform(-0.02, 0.02)
                left, right = sorted((side * (x + 0.012), side * (x + wide - 0.012)))
                block(work, (left, right), (y - deep + 0.012, y - 0.012), (YARD - 0.2, top), 1, flat, 0.04, 0.018)
                x += wide
            y -= deep
            row += 1


def passage(work: bmesh.types.BMesh) -> None:
    side_x, deep = 3.78, (ARCH["plane"] + 0.02, ARCH["end"])
    for low, high in levels(0, ARCH["spring"], 0.46):
        for side in (-1, 1):
            at = deep[0]
            while at < deep[1] - 0.05:
                far = min(at + random.uniform(0.6, 1.1), deep[1])
                push = random.uniform(-0.02, 0.02)
                left, right = sorted((side * (side_x + push), side * (side_x + 0.5)))
                block(work, (left, right), (at + 0.006, far - 0.006), (low + 0.006, high - 0.006), 1, flat, 0.026, 0.006)
                at = far
    count = 21
    step = math.pi / count
    for stone in range(count):
        turn = -math.pi / 2 + stone * step
        at = deep[0]
        while at < deep[1] - 0.05:
            far = min(at + random.uniform(0.7, 1.2), deep[1])
            block(work, (turn + 0.002, turn + step - 0.002), (at + 0.006, far - 0.006), (side_x + random.uniform(-0.02, 0.02), side_x + 0.45), side_x + 0.2, ring(0, ARCH["spring"]), 0.024, 0.005, 2)
            at = far
    for near, far in ((1.17, 2.1), (2.11, 3.1), (3.11, 4.1), (4.11, 5.05)):
        course(work, (-3.8, 3.8), (near, far), (-0.3, 0.0), (0.8, 1.5), 1, flat, proud=0.0, first=random.uniform(0, 0.7), soft=0.022)


def rubble(work: bmesh.types.BMesh) -> None:
    for _ in range(120):
        side = random.choice((-1, 1))
        size = random.uniform(0.04, 0.17) ** 1.05
        spread = random.random()
        if spread < 0.2:
            at = Vector((side * random.uniform(4.6, 5.6), random.uniform(-2.0, -0.2), size * 0.4))
        elif spread < 0.72:
            at = Vector((side * random.uniform(8.4, 14), 1.4 - abs(random.gauss(0, 0.9)), YARD + size * 0.4))
        else:
            at = Vector((side * random.uniform(4.8, 9.5), random.uniform(-6.4, -4.7), YARD + size * 0.4))
        made = bmesh.ops.create_icosphere(work, subdivisions=2, radius=size)["verts"]
        stretch = [random.uniform(0.7, 1.4), random.uniform(0.7, 1.2), random.uniform(0.45, 0.8)]
        turn = Matrix.Rotation(random.uniform(0, 6), 3, "Z")
        for vertex in made:
            grain = 1 + 0.35 * noise.noise(vertex.co / size * 1.3 + at)
            vertex.co = turn @ Vector([vertex.co[i] * stretch[i] * grain for i in range(3)]) + at


def solid(name: str, build: Callable[[bmesh.types.BMesh], None], material: bpy.types.Material, cut: int, push: float, size: float) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    work = bmesh.new()
    work.verts.layers.float.new(JOINT)
    work.verts.layers.deform.verify()
    build(work)
    bmesh.ops.recalc_face_normals(work, faces=work.faces[:])
    work.to_mesh(mesh)
    work.free()
    made = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(made)
    made.vertex_groups.new(name=JOINT)
    mesh.materials.append(material)
    mesh.shade_smooth()
    if cut:
        fine = made.modifiers.new("fine", "SUBSURF")
        fine.subdivision_type = "SIMPLE"
        fine.levels = fine.render_levels = cut
    for amount, scale, depth in ((push, size, 4), (push * 0.34, size * 0.2, 2)):
        if not amount:
            continue
        wear = bpy.data.textures.new("wear", "CLOUDS")
        wear.noise_scale = scale
        wear.noise_depth = depth
        shove = made.modifiers.new("shove", "DISPLACE")
        shove.texture = wear
        shove.texture_coords = "GLOBAL"
        shove.strength = amount
        shove.mid_level = 0.5
    if cut > 1:
        broken = bpy.data.textures.new("broken", "CLOUDS")
        broken.noise_scale = CHIPS["size"]
        broken.noise_depth = 3
        broken.contrast = CHIPS["contrast"]
        chip = made.modifiers.new("chip", "DISPLACE")
        chip.texture = broken
        chip.texture_coords = "GLOBAL"
        chip.vertex_group = JOINT
        chip.strength = CHIPS["deep"]
        chip.mid_level = CHIPS["whole"]
    return made


def masonry(stone: bpy.types.Material, paving: bpy.types.Material) -> tuple[list[bpy.types.Object], list[bpy.types.Object]]:
    random.seed(SEED)
    front = [
        solid("orders", orders, stone, 3, 0.03, 0.2),
        solid("nails", nails, stone, 1, 0.012, 0.08),
        solid("shafts", shafts, stone, 0, 0.012, 0.2),
        solid("footing", footing, stone, 3, 0.045, 0.25),
        solid("hood", hood, stone, 2, 0.03, 0.18),
        solid("keystone", keystone, stone, 4, 0.03, 0.18),
        solid("crest", crest, stone, 1, 0.012, 0.12),
        solid("curtain", curtain, stone, 3, 0.055, 0.3),
        solid("tower_left", lambda work: tower(work, -1), stone, 2, 0.055, 0.3),
        solid("tower_right", lambda work: tower(work, 1), stone, 2, 0.055, 0.3),
        solid("far_wall", far_wall, stone, 2, 0.055, 0.3),
        solid("core", core, stone, 0, 0, 1),
        solid("stairs", stairs, paving, 4, 0.03, 0.3),
        solid("setts", setts, paving, 1, 0.02, 0.09),
        solid("flags", flags, paving, 2, 0.03, 0.12),
        solid("rubble", rubble, stone, 1, 0.02, 0.08),
    ]
    behind = [solid("passage", passage, stone, 2, 0.045, 0.28)]
    return front, behind
