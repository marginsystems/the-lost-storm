import math
import sys
from pathlib import Path
from typing import Sequence

import bmesh
import bpy
from bpy.types import Material, Object
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

OUT_PATH = Path(sys.argv[sys.argv.index("--out") + 1]) if "--out" in sys.argv else Path("/tmp/mage_inspect/wardrobe_raw.glb")
MAGE_GLB = Path(sys.argv[sys.argv.index("--mage") + 1]) if "--mage" in sys.argv else Path("/tmp/mage_inspect/dawn-mage.glb")
DEFAULT_GLB = Path(sys.argv[sys.argv.index("--default") + 1]) if "--default" in sys.argv else Path("/tmp/mage_inspect/default.glb")
RANGER_GLB = Path(sys.argv[sys.argv.index("--ranger") + 1]) if "--ranger" in sys.argv else Path("/tmp/mage_inspect/woman-ranger.glb")


def make_material(name: str, color: tuple[float, float, float], metallic: float, roughness: float) -> Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf is not None:
        bsdf.inputs["Base Color"].default_value = (color[0], color[1], color[2], 1.0)
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
    return mat


def box_uv(obj: Object, scale: float = 1.8) -> None:
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                u, v = co.x * scale, co.y * scale
            elif ax >= ay:
                u, v = co.y * scale, co.z * scale
            else:
                u, v = co.x * scale, co.z * scale
            loop[uv_layer].uv = (u, v)
    bm.to_mesh(obj.data)
    bm.free()


def limb_uv(obj: Object, mode: str, scale: float = 4.0) -> None:
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        for loop in face.loops:
            co = loop.vert.co
            if mode == "arm":
                u = (math.atan2(co.y, co.z - 1.08) / math.tau + 0.5) * 0.28 * scale
                v = co.x * scale
            else:
                cx = 0.065 if co.x >= 0.0 else -0.065
                u = (math.atan2(co.x - cx, co.y) / math.tau + 0.5) * 0.36 * scale
                v = co.z * scale
            loop[uv_layer].uv = (u, v)
    bm.to_mesh(obj.data)
    bm.free()


def smooth_shade(obj: Object) -> None:
    mesh = obj.data
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.update()


def set_material(obj: Object, mat: Material) -> None:
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def duplicate_mesh(src: Object, name: str, mat: Material) -> Object:
    dup = src.copy()
    dup.data = src.data.copy()
    dup.name = name
    dup.data.name = name
    bpy.context.scene.collection.objects.link(dup)
    set_material(dup, mat)
    return dup


def create_object(name: str, bm: bmesh.types.BMesh, mat: Material, arm: Object) -> Object:
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = arm
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    set_material(obj, mat)
    box_uv(obj)
    smooth_shade(obj)
    return obj


def bind_single_bone(obj: Object, bone_name: str) -> None:
    obj.vertex_groups.clear()
    vg = obj.vertex_groups.new(name=bone_name)
    vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")


def bind_bone_blend(obj: Object, weights_fn) -> None:
    obj.vertex_groups.clear()
    groups: dict[str, object] = {}
    for v in obj.data.vertices:
        pairs = weights_fn(v.co)
        total = sum(w for _, w in pairs if w > 1e-4)
        if total <= 1e-6:
            continue
        for bname, w in pairs:
            if w <= 1e-4:
                continue
            if bname not in groups:
                groups[bname] = obj.vertex_groups.new(name=bname)
            groups[bname].add([v.index], w / total, "REPLACE")


def transfer_weights(target: Object, sources: Sequence[Object], arm: Object) -> None:
    target.vertex_groups.clear()
    src_obj = sources[0].copy()
    src_obj.data = sources[0].data.copy()
    bpy.context.scene.collection.objects.link(src_obj)
    for extra in sources[1:]:
        dup = extra.copy()
        dup.data = extra.data.copy()
        bpy.context.scene.collection.objects.link(dup)
        bpy.ops.object.select_all(action="DESELECT")
        src_obj.select_set(True)
        dup.select_set(True)
        bpy.context.view_layer.objects.active = src_obj
        bpy.ops.object.join()

    bpy.ops.object.select_all(action="DESELECT")
    target.select_set(True)
    bpy.context.view_layer.objects.active = target
    mod = target.modifiers.new("WeightTransfer", "DATA_TRANSFER")
    mod.object = src_obj
    mod.use_vert_data = True
    mod.data_types_verts = {"VGROUP_WEIGHTS"}
    mod.vert_mapping = "POLYINTERP_NEAREST"
    bpy.ops.object.datalayout_transfer(modifier=mod.name)
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.ops.object.vertex_group_limit_total(limit=4)
    bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    bpy.data.objects.remove(src_obj, do_unlink=True)
    for m in list(target.modifiers):
        if m.type == "ARMATURE":
            m.object = arm



def inflate_mesh(obj: Object, offset: float, filter_fn=None) -> None:
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.normal_update()
    for v in bm.verts:
        k = 1.0 if filter_fn is None else filter_fn(v.co)
        if k != 0.0:
            v.co += v.normal * (offset * k)
    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()


def join_objects(objs: Sequence[Object], name: str, arm: Object) -> Object:
    if len(objs) == 1:
        objs[0].name = name
        objs[0].data.name = name
        return objs[0]
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    res = bpy.context.active_object
    res.name = name
    res.data.name = name
    res.parent = arm
    for m in list(res.modifiers):
        if m.type == "ARMATURE":
            m.object = arm
    return res


def add_loft(bm: bmesh.types.BMesh, rings: Sequence[Sequence[Vector]], closed_u: bool = True) -> None:
    vert_rings = [[bm.verts.new(p) for p in ring] for ring in rings]
    n_u = len(rings[0])
    for r in range(len(vert_rings) - 1):
        r0 = vert_rings[r]
        r1 = vert_rings[r + 1]
        count = n_u if closed_u else n_u - 1
        for i in range(count):
            j = (i + 1) % n_u
            try:
                bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
            except ValueError:
                pass


def add_shell_grid(bm: bmesh.types.BMesh, grid: Sequence[Sequence[Vector]], thickness: float) -> None:
    nr = len(grid)
    nc = len(grid[0])
    outer = [[bm.verts.new(p) for p in row] for row in grid]
    normals = [[Vector((0.0, 0.0, 0.0)) for _ in range(nc)] for _ in range(nr)]
    for r in range(nr):
        for c in range(nc):
            du = grid[r][min(nc - 1, c + 1)] - grid[r][max(0, c - 1)]
            dv = grid[min(nr - 1, r + 1)][c] - grid[max(0, r - 1)][c]
            n = du.cross(dv)
            if n.length > 1e-6:
                n.normalize()
            normals[r][c] = n
    inner = [[bm.verts.new(grid[r][c] - normals[r][c] * thickness) for c in range(nc)] for r in range(nr)]
    for r in range(nr - 1):
        for c in range(nc - 1):
            bm.faces.new((outer[r][c], outer[r][c + 1], outer[r + 1][c + 1], outer[r + 1][c]))
            bm.faces.new((inner[r][c], inner[r + 1][c], inner[r + 1][c + 1], inner[r][c + 1]))
    for c in range(nc - 1):
        bm.faces.new((outer[0][c], inner[0][c], inner[0][c + 1], outer[0][c + 1]))
        bm.faces.new((outer[nr - 1][c], outer[nr - 1][c + 1], inner[nr - 1][c + 1], inner[nr - 1][c]))
    for r in range(nr - 1):
        bm.faces.new((outer[r][0], outer[r + 1][0], inner[r + 1][0], inner[r][0]))
        bm.faces.new((outer[r][nc - 1], inner[r][nc - 1], inner[r + 1][nc - 1], outer[r + 1][nc - 1]))


def torso_ring(z: float, rx: float, ry_front: float, ry_back: float, cy: float, segs: int = 36, ridge: float = 0.0, bust: float = 0.0, front_open: float = 0.0) -> list[Vector]:
    pts: list[Vector] = []
    if front_open > 0.0:
        a0 = front_open
        a1 = math.tau - front_open
        angles = [a0 + (a1 - a0) * i / (segs - 1) for i in range(segs)]
    else:
        angles = [math.tau * i / segs for i in range(segs)]
    for a in angles:
        s = math.sin(a)
        c = math.cos(a)
        x = rx * s
        ry = ry_front if c >= 0.0 else ry_back
        extra = 0.0
        if c > 0.0:
            extra += ridge * (c ** 3)
            extra += bust * math.exp(-((abs(s) - 0.42) / 0.28) ** 2) * (c ** 1.5)
        y = cy - (ry + extra) * c
        pts.append(Vector((x, y, z)))
    return pts


def push_outside_obstacles(target: Object, obstacles: Sequence[Object], offset: float, z_min: float = 1.06, z_max: float = 1.275) -> None:
    depsgraph = bpy.context.evaluated_depsgraph_get()
    bvhs = [BVHTree.FromObject(obs, depsgraph) for obs in obstacles]
    bm = bmesh.new()
    bm.from_mesh(target.data)
    for v in bm.verts:
        if not (z_min <= v.co.z <= z_max):
            continue
        cy = 0.006 if v.co.z < 1.02 else 0.015
        origin = Vector((0.0, cy, v.co.z))
        radial = v.co - origin
        r_cur = radial.length
        if r_cur < 1e-4:
            continue
        direction = radial / r_cur
        max_hit = 0.0
        for bvh in bvhs:
            for dz in (-0.012, 0.0, 0.012):
                orig = Vector((0.0, cy, v.co.z + dz))
                hit, _, _, dist = bvh.ray_cast(orig, direction, 0.40)
                if hit is not None and dist > max_hit:
                    max_hit = dist
                hit2, _, _, dist2 = bvh.ray_cast(orig + direction * 0.40, -direction, 0.40)
                if hit2 is not None:
                    outer_d = 0.40 - dist2
                    if outer_d > max_hit:
                        max_hit = outer_d
        if max_hit > 0.0 and r_cur < max_hit + offset:
            v.co = origin + direction * (max_hit + offset)
    bm.normal_update()
    bm.to_mesh(target.data)
    bm.free()


def push_outside_surface(target: Object, obstacle: Object, offset: float, z_min: float = 1.06, z_max: float = 1.275) -> None:
    push_outside_obstacles(target, [obstacle], offset, z_min, z_max)


def bodice_profile_at(z: float) -> tuple[float, float, float, float, float]:
    profile = [
        (0.895, 0.126, 0.092, 0.088, 0.002, 0.0),
        (0.930, 0.112, 0.090, 0.072, -0.004, 0.0),
        (0.968, 0.096, 0.088, 0.058, -0.009, 0.0),
        (1.010, 0.092, 0.094, 0.056, -0.012, 0.0),
        (1.058, 0.104, 0.114, 0.060, -0.014, 0.5),
        (1.115, 0.114, 0.130, 0.067, -0.008, 1.0),
        (1.160, 0.114, 0.128, 0.071, -0.003, 0.85),
        (1.200, 0.118, 0.112, 0.074, 0.004, 0.35),
        (1.235, 0.122, 0.076, 0.072, 0.010, 0.0),
        (1.258, 0.096, 0.054, 0.062, 0.015, 0.0),
        (1.272, 0.064, 0.044, 0.050, 0.018, 0.0),
    ]
    if z <= profile[0][0]:
        _, rx, ryf, ryb, cy, bf = profile[0]
        return rx, ryf, ryb, cy, bf
    for idx in range(len(profile) - 1):
        z0, rx0, ryf0, ryb0, cy0, bf0 = profile[idx]
        z1, rx1, ryf1, ryb1, cy1, bf1 = profile[idx + 1]
        if z <= z1:
            t = (z - z0) / max(1e-6, z1 - z0)
            return (
                rx0 + (rx1 - rx0) * t,
                ryf0 + (ryf1 - ryf0) * t,
                ryb0 + (ryb1 - ryb0) * t,
                cy0 + (cy1 - cy0) * t,
                bf0 + (bf1 - bf0) * t,
            )
    _, rx, ryf, ryb, cy, bf = profile[-1]
    return rx, ryf, ryb, cy, bf


def cutout_open_angle(z: float, style: str, z_dip: float, bust_open: float, top_open: float, z_top: float) -> float:
    if z <= z_dip:
        return 0.0
    if style == "keyhole":
        t = max(0.0, min(1.0, (z - z_dip) / max(1e-6, z_top - z_dip)))
        return bust_open * (math.sin(t * math.pi) ** 0.72) * (1.0 - 0.05 * t)
    if style == "sweetheart":
        if z <= 1.178:
            t = (z - z_dip) / max(1e-6, 1.178 - z_dip)
            return bust_open * (t ** 0.54)
        u = min(1.0, (z - 1.178) / max(1e-6, z_top - 1.178))
        return bust_open + (top_open - bust_open) * (u ** 0.80)
    if z <= 1.182:
        t = (z - z_dip) / max(1e-6, 1.182 - z_dip)
        return bust_open * (t ** 0.76)
    u = min(1.0, (z - 1.182) / max(1e-6, z_top - 1.182))
    return bust_open + (top_open - bust_open) * (u ** 0.90)


def conform_point_to_torso(
    p: Vector,
    z: float,
    body_bvh: BVHTree | None,
    top_bvh: BVHTree | None,
    clearance: float,
    shell_thick: float,
) -> Vector:
    if body_bvh is None and top_bvh is None:
        return p
    cy = 0.008 if z < 1.18 else 0.016
    origin = Vector((0.0, cy, z))
    radial = p - origin
    r_base = radial.length
    if r_base < 1e-4:
        return p
    d = radial / r_base
    max_hit = 0.0
    bvhs: list[BVHTree] = []
    if body_bvh is not None and z >= 1.088:
        bvhs.append(body_bvh)
    if top_bvh is not None and (z < 1.105 or d.y > 0.25):
        bvhs.append(top_bvh)
    is_side = z >= 1.165 and abs(d.x) > 0.76
    rx_cap = 0.124 if z < 1.185 else max(0.092, 0.124 - (z - 1.185) * 0.45)
    dist_cap = rx_cap if is_side else 0.22
    for bvh in bvhs:
        for dz in (-0.004, 0.0, 0.004):
            o = Vector((0.0, cy, z + dz))
            hit, _, _, dist = bvh.ray_cast(o, d, dist_cap)
            if hit is not None and dist <= dist_cap and dist > max_hit:
                max_hit = dist
            hit2, _, _, dist2 = bvh.ray_cast(o + d * dist_cap, -d, dist_cap)
            if hit2 is not None:
                outer_d = dist_cap - dist2
                if 0.02 < outer_d <= dist_cap and outer_d > max_hit:
                    max_hit = outer_d
    if max_hit > 0.025:
        side_pad = 0.0026 if (abs(d.x) > 0.62 and 1.09 <= z <= 1.185 and clearance >= 0.0025) else 0.0
        target_r = max_hit + clearance + side_pad + shell_thick
        r_final = max(r_base, target_r) if z < 1.088 else target_r
        return origin + d * r_final
    return p


def bodice_top_contour_z(z_top: float, angle: float, style: str, armhole_dip: float) -> float:
    s = abs(math.sin(angle))
    c = math.cos(angle)
    side_dip = armhole_dip * (s ** 2.6)
    back_dip = (armhole_dip * 0.55) * (max(0.0, -c) ** 1.5)
    if style == "sweetheart":
        cup_arch = 0.010 * math.exp(-((s - 0.46) / 0.26) ** 2) * max(0.0, c)
        return z_top + cup_arch - side_dip - back_dip
    return z_top - side_dip - back_dip


def build_bodice(
    bm: bmesh.types.BMesh,
    z_bot: float,
    z_top: float,
    margin: float,
    ridge: float = 0.0,
    bust_shape: float = 0.012,
    faulds: bool = False,
    cutout: tuple[str, float, float, float] | None = None,
    shell_thick: float = 0.0042,
    body_bvh: BVHTree | None = None,
    top_bvh: BVHTree | None = None,
    clearance: float = 0.0035,
    armhole_dip: float = 0.022,
    keyhole_bridge_h: float = 0.015,
) -> tuple[list[tuple[Vector, Vector]], list[Vector]]:
    if cutout is None:
        style, z_dip, bust_open, top_open = "none", z_top + 1.0, 0.0, 0.0
    else:
        style, z_dip, bust_open, top_open = cutout

    nc = 46
    n_low = 8
    n_hi = 16
    n_bridge = 3 if style == "keyhole" else 0
    z_window_top = (z_top - keyhole_bridge_h) if style == "keyhole" else z_top

    row_specs: list[tuple[float, bool, float]] = []
    for i in range(n_low):
        frac = i / n_low
        row_specs.append((z_bot + (z_dip - z_bot) * frac, False, 0.0))
    for i in range(n_hi + 1):
        frac = i / n_hi
        zc = z_dip + (z_window_top - z_dip) * frac
        if cutout is None:
            row_specs.append((zc, False, 0.0))
        elif i == 0:
            row_specs.append((zc, False, 0.0))
        elif style == "keyhole" and i == n_hi:
            row_specs.append((zc, False, 0.0))
        else:
            oa = max(0.022, cutout_open_angle(zc, style, z_dip, bust_open, top_open, z_window_top))
            row_specs.append((zc, True, oa))
    for i in range(1, n_bridge + 1):
        zc = z_window_top + keyhole_bridge_h * (i / n_bridge)
        row_specs.append((zc, False, 0.0))

    nr = len(row_specs)
    grid: list[list[Vector]] = []
    rim_pairs: list[tuple[Vector, Vector]] = []
    for r_idx, (zc_base, is_open, open_a) in enumerate(row_specs):
        contour_w = max(0.0, min(1.0, (zc_base - 1.11) / max(1e-6, z_top - 1.11))) ** 1.4
        if is_open:
            a0 = open_a
            a1 = math.tau - open_a
            angles = [a0 + (a1 - a0) * c / (nc - 1) for c in range(nc)]
        else:
            step_a = math.tau / nc
            angles = [step_a * (c + 0.5) for c in range(nc)]
        row: list[Vector] = []
        for a in angles:
            z_target_top = bodice_top_contour_z(z_top, a, style, armhole_dip)
            zc = zc_base + (z_target_top - z_top) * contour_w
            rx, ryf, ryb, cy, bf = bodice_profile_at(zc)
            r_amt = ridge * (0.35 if zc >= 1.00 else 0.15)
            step = 0.004 * math.sin((zc - 0.90) * 90.0) if faulds and zc < 0.99 else 0.0
            s = math.sin(a)
            co = math.cos(a)
            ry = (ryf if co >= 0.0 else ryb) + margin + step
            extra = (r_amt * (co ** 3) + bust_shape * bf * math.exp(-((abs(s) - 0.42) / 0.28) ** 2) * (co ** 1.5)) if co > 0.0 else 0.0
            p = Vector(((rx + margin + step) * s, cy - (ry + extra) * co, zc))
            row.append(conform_point_to_torso(p, zc, body_bvh, top_bvh, clearance, shell_thick))
        grid.append(row)
        if is_open:
            rim_pairs.append((row[0].copy(), row[-1].copy()))
        elif cutout is not None and r_idx == n_low:
            mid_bot = (row[0] + row[-1]) * 0.5
            rim_pairs.insert(0, (mid_bot.copy(), mid_bot.copy()))
        elif style == "keyhole" and r_idx == n_low + n_hi:
            mid_top = (row[0] + row[-1]) * 0.5
            rim_pairs.append((mid_top.copy(), mid_top.copy()))

    outer = [[bm.verts.new(p) for p in row] for row in grid]
    normals = [[Vector((0.0, 0.0, 0.0)) for _ in range(nc)] for _ in range(nr)]
    for r in range(nr):
        is_open = row_specs[r][1]
        for c in range(nc):
            if not is_open:
                p_prev = grid[r][(c - 1) % nc]
                p_next = grid[r][(c + 1) % nc]
            else:
                p_prev = grid[r][max(0, c - 1)]
                p_next = grid[r][min(nc - 1, c + 1)]
            du = p_next - p_prev
            dv = grid[min(nr - 1, r + 1)][c] - grid[max(0, r - 1)][c]
            n = du.cross(dv)
            if n.length > 1e-6:
                n.normalize()
            normals[r][c] = n
    inner = [[bm.verts.new(grid[r][c] - normals[r][c] * shell_thick) for c in range(nc)] for r in range(nr)]

    for r in range(nr - 1):
        for c in range(nc - 1):
            bm.faces.new((outer[r][c], outer[r][c + 1], outer[r + 1][c + 1], outer[r + 1][c]))
            bm.faces.new((inner[r][c], inner[r + 1][c], inner[r + 1][c + 1], inner[r][c + 1]))
        if not row_specs[r][1] and not row_specs[r + 1][1]:
            bm.faces.new((outer[r][nc - 1], outer[r][0], outer[r + 1][0], outer[r + 1][nc - 1]))
            bm.faces.new((inner[r][nc - 1], inner[r + 1][nc - 1], inner[r + 1][0], inner[r][0]))
        elif not row_specs[r][1] and row_specs[r + 1][1]:
            bm.faces.new((outer[r][nc - 1], inner[r][nc - 1], inner[r][0], outer[r][0]))
            bm.faces.new((outer[r][0], outer[r + 1][0], inner[r + 1][0], inner[r][0]))
            bm.faces.new((outer[r][nc - 1], inner[r][nc - 1], inner[r + 1][nc - 1], outer[r + 1][nc - 1]))
        elif row_specs[r][1] and not row_specs[r + 1][1]:
            bm.faces.new((outer[r + 1][0], inner[r + 1][0], inner[r + 1][nc - 1], outer[r + 1][nc - 1]))
            bm.faces.new((outer[r][0], outer[r + 1][0], inner[r + 1][0], inner[r][0]))
            bm.faces.new((outer[r][nc - 1], inner[r][nc - 1], inner[r + 1][nc - 1], outer[r + 1][nc - 1]))
        else:
            bm.faces.new((outer[r][0], outer[r + 1][0], inner[r + 1][0], inner[r][0]))
            bm.faces.new((outer[r][nc - 1], inner[r][nc - 1], inner[r + 1][nc - 1], outer[r + 1][nc - 1]))

    for c in range(nc - 1):
        bm.faces.new((outer[0][c], inner[0][c], inner[0][c + 1], outer[0][c + 1]))
        bm.faces.new((outer[nr - 1][c], outer[nr - 1][c + 1], inner[nr - 1][c + 1], inner[nr - 1][c]))
    if not row_specs[0][1]:
        bm.faces.new((outer[0][nc - 1], inner[0][nc - 1], inner[0][0], outer[0][0]))
    if not row_specs[nr - 1][1]:
        bm.faces.new((outer[nr - 1][nc - 1], outer[nr - 1][0], inner[nr - 1][0], inner[nr - 1][nc - 1]))

    top_rim = [p.copy() for p in grid[nr - 1]]
    return rim_pairs, top_rim


def build_tube_along_path(bm: bmesh.types.BMesh, path: Sequence[Vector], radius: float = 0.0040, extra_out: float = 0.0010, closed: bool = False) -> None:
    if len(path) < 2:
        return
    rings: list[list[Vector]] = []
    n = len(path)
    for idx, p in enumerate(path):
        nxt = path[(idx + 1) % n] if closed else path[min(n - 1, idx + 1)]
        prv = path[(idx - 1) % n] if closed else path[max(0, idx - 1)]
        tang = nxt - prv
        if tang.length < 1e-6:
            tang = Vector((0.0, 0.0, 1.0))
        else:
            tang.normalize()
        out = Vector((p.x, p.y - 0.012, 0.0))
        if out.length < 1e-5:
            out = Vector((0.0, -1.0, 0.0))
        else:
            out.normalize()
        u = out - tang * out.dot(tang)
        if u.length < 1e-5:
            u = Vector((0.0, -1.0, 0.0))
        else:
            u.normalize()
        v = tang.cross(u).normalized()
        c = p + out * extra_out
        rings.append([c + (u * math.cos(math.tau * k / 10) + v * math.sin(math.tau * k / 10)) * radius for k in range(10)])
    if closed:
        rings.append(rings[0])
    add_loft(bm, rings, closed_u=True)


def build_cutout_trim(
    bm: bmesh.types.BMesh,
    rim_pairs: Sequence[tuple[Vector, Vector]],
    top_rim: Sequence[Vector] | None = None,
    radius: float = 0.0040,
    extra_out: float = 0.0010,
    wrap_top: bool = False,
    closed_loop: bool = False,
) -> None:
    if len(rim_pairs) < 2:
        return
    left_pts = [p[0] for p in rim_pairs]
    right_pts = [p[1] for p in rim_pairs]
    if closed_loop:
        path = list(reversed(left_pts)) + right_pts[1:-1]
        build_tube_along_path(bm, path, radius=radius, extra_out=extra_out, closed=True)
    elif wrap_top and top_rim is not None and len(top_rim) > 4:
        path = list(reversed(left_pts)) + right_pts[1:] + list(reversed(top_rim[1:-1]))
        build_tube_along_path(bm, path, radius=radius, extra_out=extra_out, closed=True)
    else:
        path = list(reversed(left_pts)) + right_pts[1:]
        build_tube_along_path(bm, path, radius=radius, extra_out=extra_out, closed=False)


def build_choker(bm: bmesh.types.BMesh, z_mid: float = 1.284, half_h: float = 0.0055, rx: float = 0.028, ry: float = 0.026, cy: float = 0.024, thick: float = 0.0032, pendant: bool = True) -> None:
    segs = 28
    o0 = torso_ring(z_mid - half_h, rx + thick, ry + thick, ry + thick, cy, segs)
    o1 = torso_ring(z_mid + half_h, rx + thick, ry + thick, ry + thick, cy, segs)
    i0 = torso_ring(z_mid - half_h, rx, ry, ry, cy, segs)
    i1 = torso_ring(z_mid + half_h, rx, ry, ry, cy, segs)
    add_loft(bm, [o0, o1], closed_u=True)
    add_loft(bm, [list(reversed(i0)), list(reversed(i1))], closed_u=True)
    add_loft(bm, [o1, i1], closed_u=True)
    add_loft(bm, [i0, o0], closed_u=True)
    if pendant:
        py = cy - ry - thick - 0.001
        build_box(bm, Vector((0.0, py, z_mid - 0.009)), (0.009, 0.005, 0.013))


def build_waist_stole_tails(bm: bmesh.types.BMesh, z_top: float = 0.945, z_bot: float = 0.60, flare: float = 0.072) -> None:
    for side in (1.0, -1.0):
        grid: list[list[Vector]] = []
        nr = 10
        for ir in range(nr):
            vr = ir / (nr - 1)
            z = z_top + (z_bot - z_top) * vr
            hip_swell = math.sin(min(1.0, vr * 2.5) * math.pi * 0.5)
            rx = 0.132 + 0.036 * hip_swell + flare * vr
            ryf = 0.103 + 0.018 * hip_swell + flare * 0.45 * vr
            cy = 0.006 + 0.008 * vr
            a_center = side * (0.34 + 0.24 * vr)
            row: list[Vector] = []
            for da in (-0.09, 0.0, 0.09):
                a = a_center + da
                row.append(Vector((rx * math.sin(a), cy - ryf * math.cos(a), z)))
            grid.append(row)
        add_shell_grid(bm, grid, 0.0040)


def build_halter_straps(bm: bmesh.types.BMesh, body_bvh: BVHTree | None) -> None:
    for side in (1.0, -1.0):
        grid: list[list[Vector]] = []
        pts = [
            (0.056, -0.095, 1.182),
            (0.058, -0.072, 1.206),
            (0.060, -0.040, 1.236),
            (0.064, -0.002, 1.258),
            (0.064, 0.036, 1.248),
            (0.058, 0.060, 1.216),
            (0.054, 0.068, 1.182),
        ]
        for px, py, pz in pts:
            row: list[Vector] = []
            for w in (-0.0085, 0.0, 0.0085):
                p = Vector((side * (px + w), py, pz))
                p = conform_point_to_torso(p, pz, body_bvh, None, 0.0038, 0.0032)
                row.append(p)
            grid.append(row)
        add_shell_grid(bm, grid, 0.0032)


def build_corset_laces(bm: bmesh.types.BMesh, rim_pairs: Sequence[tuple[Vector, Vector]], indices: Sequence[int], radius: float = 0.0023) -> None:
    for idx in indices:
        if idx < 0 or idx >= len(rim_pairs):
            continue
        p0, p1 = rim_pairs[idx]
        axis = p1 - p0
        if axis.length < 0.006:
            continue
        axis.normalize()
        up = Vector((0.0, 0.0, 1.0))
        u = up - axis * up.dot(axis)
        u.normalize()
        v = axis.cross(u).normalized()
        rings: list[list[Vector]] = []
        for s in range(7):
            t = s / 6.0
            arch = math.sin(t * math.pi) * 0.005
            c = p0.lerp(p1, t) + Vector((0.0, -arch, 0.0))
            rings.append([c + (u * math.cos(math.tau * k / 8) + v * math.sin(math.tau * k / 8)) * radius for k in range(8)])
        add_loft(bm, rings, closed_u=True)


def build_shoulder_sleeves(bm: bmesh.types.BMesh, margin: float, bare_collar: bool = False) -> None:
    for side in (1.0, -1.0):
        pts = [
            (Vector((side * (0.114 if bare_collar else 0.088), 0.020, 1.224 if bare_collar else 1.234)), (0.042 if bare_collar else 0.046) + margin),
            (Vector((side * 0.145, 0.025, 1.208)), 0.041 + margin),
            (Vector((side * 0.180, 0.029, 1.184)), 0.038 + margin),
            (Vector((side * 0.212, 0.032, 1.160)), 0.035 + margin),
        ]
        rings: list[list[Vector]] = []
        for idx, (c, r) in enumerate(pts):
            nxt = pts[min(len(pts) - 1, idx + 1)][0]
            prv = pts[max(0, idx - 1)][0]
            axis = (nxt - prv).normalized()
            u = Vector((0.0, -1.0, 0.0))
            u = (u - axis * u.dot(axis)).normalized()
            v = axis.cross(u).normalized()
            ring: list[Vector] = []
            for k in range(18):
                a = math.tau * k / 18
                ring.append(c + (u * math.cos(a) + v * math.sin(a)) * r)
            rings.append(ring)
        add_loft(bm, rings, closed_u=True)


def build_collar(bm: bmesh.types.BMesh, z0: float, z1: float, r0: float, r1: float, thick: float, open_front: float = 0.0) -> None:
    segs = 28
    cy = 0.020
    outer: list[list[Vector]] = []
    inner: list[list[Vector]] = []
    for t in (0.0, 0.5, 1.0):
        z = z0 + (z1 - z0) * t
        r = r0 + (r1 - r0) * t
        outer.append(torso_ring(z, r, r * 0.90, r * 0.95, cy, segs, 0.0, 0.0, open_front))
        inner.append(torso_ring(z, r - thick, r * 0.90 - thick, r * 0.95 - thick, cy, segs, 0.0, 0.0, open_front))
    if open_front > 0.0:
        add_shell_grid(bm, outer, thick)
    else:
        add_loft(bm, outer, closed_u=True)
        add_loft(bm, [list(reversed(r)) for r in inner], closed_u=True)
        add_loft(bm, [outer[-1], inner[-1]], closed_u=True)
        add_loft(bm, [inner[0], outer[0]], closed_u=True)


def build_belt(bm: bmesh.types.BMesh, z0: float, z1: float, rx: float, ryf: float, ryb: float, thick: float, cy: float = -0.005) -> None:
    segs = 32
    rx1, ryf1, ryb1 = rx * 0.94, ryf * 0.95, ryb * 0.92
    o0 = torso_ring(z0, rx + thick, ryf + thick, ryb + thick, cy, segs)
    o1 = torso_ring(z1, rx1 + thick, ryf1 + thick, ryb1 + thick, cy, segs)
    i0 = torso_ring(z0, rx, ryf, ryb, cy, segs)
    i1 = torso_ring(z1, rx1, ryf1, ryb1, cy, segs)
    add_loft(bm, [o0, o1], closed_u=True)
    add_loft(bm, [list(reversed(i0)), list(reversed(i1))], closed_u=True)
    add_loft(bm, [o1, i1], closed_u=True)
    add_loft(bm, [i0, o0], closed_u=True)


def build_box(bm: bmesh.types.BMesh, center: Vector, dims: tuple[float, float, float], rot_z: float = 0.0) -> None:
    mat = Matrix.Translation(center) @ Matrix.Rotation(rot_z, 4, "Z") @ Matrix.Diagonal((dims[0], dims[1], dims[2], 1.0))
    bmesh.ops.create_cube(bm, size=1.0, matrix=mat)


def build_baldric(bm: bmesh.types.BMesh) -> None:
    steps = 18
    grid: list[list[Vector]] = []
    for i in range(steps):
        t = i / (steps - 1)
        x = -0.102 + 0.214 * t
        z = 1.235 - 0.300 * t
        if z > 1.17:
            y = -0.078 - 0.056 * (1.235 - z) / 0.065
        elif z > 1.04:
            y = -0.152 + 0.034 * ((z - 1.125) / 0.085) ** 2
        else:
            y = -0.104 - 0.018 * (z - 0.935) / 0.105
        row: list[Vector] = []
        for s in (-1.0, 0.0, 1.0):
            row.append(Vector((x + s * 0.011, y - 0.004 * (1.0 - abs(s)), z + s * 0.006)))
        grid.append(row)
    add_shell_grid(bm, grid, 0.0032)


def build_stole(bm: bmesh.types.BMesh, wide: float = 0.0) -> None:
    for side in (1.0, -1.0):
        grid: list[list[Vector]] = []
        pts = [
            (0.066 + wide, -0.048, 1.248),
            (0.072 + wide, -0.114, 1.188),
            (0.058 + wide * 0.6, -0.156, 1.120),
            (0.036, -0.116, 1.015),
            (0.028, -0.104, 0.930),
        ]
        for px, py, pz in pts:
            row: list[Vector] = []
            for w in (-0.012, 0.0, 0.012):
                row.append(Vector((side * (px + w), py - 0.003, pz)))
            grid.append(row)
        add_shell_grid(bm, grid, 0.0038)


def build_pauldron(bm: bmesh.types.BMesh, side: float, lames: int, scale: float = 1.0, rim_only: bool = False) -> None:
    sh = Vector((side * 0.112, 0.022, 1.224))
    el = Vector((side * 0.289, 0.041, 1.107))
    arm_dir = (el - sh).normalized()
    up_ref = Vector((0.0, 0.0, 1.0))
    fwd_dir = arm_dir.cross(up_ref).normalized() * side
    if fwd_dir.y > 0.0:
        fwd_dir = -fwd_dir
    out_up = fwd_dir.cross(arm_dir).normalized() * side
    if out_up.z < 0.0:
        out_up = -out_up

    nr, nc = 8, 14
    for lame in range(lames):
        t0 = -0.016 + lame * 0.028 * scale
        t1 = t0 + 0.048 * scale
        rad = (0.048 + 0.005 * (lames - 1 - lame)) * scale
        lip = 0.007 * scale if lame == 0 else 0.004 * scale
        grid: list[list[Vector]] = []
        for ir in range(nr):
            vr = ir / (nr - 1)
            if rim_only and vr < 0.80:
                continue
            s_along = t0 + (t1 - t0) * vr
            lift = lip * (1.0 - vr) + 0.005 * math.sin(vr * math.pi)
            row: list[Vector] = []
            for ic in range(nc):
                vc = ic / (nc - 1)
                ang = (vc - 0.5) * math.radians(150.0)
                local_r = rad + lift + 0.004 * math.cos(ang * 2.0)
                if rim_only:
                    local_r += 0.003
                p = sh + arm_dir * s_along + out_up * (math.cos(ang) * local_r) + fwd_dir * (math.sin(ang) * local_r * 1.06)
                row.append(p)
            grid.append(row)
        if len(grid) >= 2:
            add_shell_grid(bm, grid, 0.0045 if not rim_only else 0.004)


def build_tasset(bm: bmesh.types.BMesh, side: float, front_angle: float, width_deg: float, z_top: float, z_bot: float, rx_top: float, rx_bot: float, ry_top: float, ry_bot: float, thick: float, cy: float = 0.006, rim_only: bool = False) -> None:
    nr, nc = 8, 12
    grid: list[list[Vector]] = []
    for ir in range(nr):
        vr = ir / (nr - 1)
        if rim_only and vr < 0.82:
            continue
        z = z_top + (z_bot - z_top) * vr
        swell = math.sin(min(1.0, vr * 1.9) * math.pi * 0.5)
        rx = rx_top + (rx_bot - rx_top) * swell + 0.004 * math.sin(vr * math.pi)
        ry = ry_top + (ry_bot - ry_top) * swell + 0.005 * math.sin(vr * math.pi)
        if rim_only:
            rx += 0.0035
            ry += 0.0035
        row: list[Vector] = []
        for ic in range(nc):
            vc = ic / (nc - 1)
            ang = math.radians(side * (front_angle + (vc - 0.5) * width_deg))
            x = rx * math.sin(ang)
            y = cy - ry * math.cos(ang)
            row.append(Vector((x, y, z)))
        grid.append(row)
    if len(grid) >= 2:
        add_shell_grid(bm, grid, thick)


def build_split_robe_skirt(bm: bmesh.types.BMesh, z_top: float, z_bot: float, open_front_rad: float, flare: float, thick: float, trim_band: bool = False) -> None:
    nr, nc = 12, 34
    grid: list[list[Vector]] = []
    for ir in range(nr):
        vr = ir / (nr - 1)
        if trim_band and vr < 0.87:
            continue
        z = z_top + (z_bot - z_top) * vr
        hip_swell = math.sin(min(1.0, vr * 2.8) * math.pi * 0.5)
        rx = 0.128 + 0.036 * hip_swell + flare * vr
        ryf = 0.098 + 0.016 * hip_swell + flare * 0.45 * vr
        ryb = 0.094 + 0.032 * hip_swell + flare * 0.78 * vr
        if trim_band:
            rx += 0.003
            ryf += 0.003
            ryb += 0.003
        cy = 0.006 + 0.008 * vr
        a0 = open_front_rad * (0.72 + 0.48 * vr)
        a1 = math.tau - a0
        row: list[Vector] = []
        for ic in range(nc):
            vc = ic / (nc - 1)
            a = a0 + (a1 - a0) * vc
            pleat = 0.004 * math.sin(vc * math.pi * 8.0) * vr
            s = math.sin(a)
            c = math.cos(a)
            ry = ryf if c >= 0.0 else ryb
            row.append(Vector(((rx + pleat) * s, cy - (ry + pleat) * c, z)))
        grid.append(row)
    if len(grid) >= 2:
        add_shell_grid(bm, grid, thick)


def build_limb_cuff(bm: bmesh.types.BMesh, p0: Vector, p1: Vector, r0: float, r1: float, thick: float, segs: int = 20, arc_deg: float = 360.0, front_dir: Vector | None = None, flare: float = 0.0) -> None:
    axis = (p1 - p0).normalized()
    length = (p1 - p0).length
    ref = front_dir if front_dir is not None else Vector((0.0, -1.0, 0.0))
    u = ref - axis * ref.dot(axis)
    if u.length < 1e-5:
        u = Vector((1.0, 0.0, 0.0))
    u.normalize()
    v = axis.cross(u).normalized()
    if arc_deg >= 359.0:
        rings_o: list[list[Vector]] = []
        rings_i: list[list[Vector]] = []
        for k in range(5):
            t = k / 4.0
            c = p0 + axis * (length * t)
            r = r0 + (r1 - r0) * t + flare * ((1.0 - t) ** 2)
            ro: list[Vector] = []
            ri: list[Vector] = []
            for i in range(segs):
                a = math.tau * i / segs
                d = u * math.cos(a) + v * math.sin(a)
                ro.append(c + d * (r + thick))
                ri.append(c + d * r)
            rings_o.append(ro)
            rings_i.append(ri)
        add_loft(bm, rings_o, closed_u=True)
        add_loft(bm, [list(reversed(r)) for r in rings_i], closed_u=True)
        add_loft(bm, [rings_o[-1], rings_i[-1]], closed_u=True)
        add_loft(bm, [rings_i[0], rings_o[0]], closed_u=True)
    else:
        grid: list[list[Vector]] = []
        for k in range(7):
            t = k / 6.0
            c = p0 + axis * (length * t)
            r = r0 + (r1 - r0) * t + 0.003 * math.sin(t * math.pi) + flare * ((1.0 - t) ** 2)
            row: list[Vector] = []
            for i in range(segs):
                ang = math.radians((i / (segs - 1) - 0.5) * arc_deg)
                d = u * math.cos(ang) + v * math.sin(ang)
                ridge = 0.004 * max(0.0, math.cos(ang)) ** 3
                row.append(c + d * (r + ridge))
            grid.append(row)
        add_shell_grid(bm, grid, thick)


def build_knee_poleyn(bm: bmesh.types.BMesh, side: float, winged: bool, trim_only: bool = False) -> None:
    center = Vector((side * 0.063, -0.002, 0.510))
    nr, nc = 7, 12
    grid: list[list[Vector]] = []
    for ir in range(nr):
        vr = ir / (nr - 1)
        if trim_only and vr < 0.78:
            continue
        phi = (vr - 0.5) * math.radians(84.0)
        row: list[Vector] = []
        for ic in range(nc):
            vc = ic / (nc - 1)
            th = (vc - 0.5) * math.radians(132.0)
            rx = 0.042 + (0.006 if winged and side * math.sin(th) > 0.35 else 0.0)
            ry = 0.054 + 0.003 * max(0.0, math.cos(th)) ** 2
            rz = 0.038
            if trim_only:
                rx += 0.0022
                ry += 0.0022
            x = center.x + rx * math.cos(phi) * math.sin(th)
            y = center.y - ry * math.cos(phi) * math.cos(th)
            z = center.z + rz * math.sin(phi)
            row.append(Vector((x, y, z)))
        grid.append(row)
    if len(grid) >= 2:
        add_shell_grid(bm, grid, 0.0034)


def build_elbow_couter(bm: bmesh.types.BMesh, side: float) -> None:
    el = Vector((side * 0.280, 0.024, 1.113))
    nr, nc = 6, 10
    grid: list[list[Vector]] = []
    for ir in range(nr):
        vr = ir / (nr - 1)
        phi = (vr - 0.5) * math.radians(88.0)
        row: list[Vector] = []
        for ic in range(nc):
            vc = ic / (nc - 1)
            th = (vc - 0.5) * math.radians(130.0)
            x = el.x + 0.027 * math.cos(phi) * math.sin(th)
            y = el.y + 0.028 * math.cos(phi) * math.cos(th)
            z = el.z + 0.028 * math.sin(phi) - 0.002
            row.append(Vector((x, y, z)))
        grid.append(row)
    add_shell_grid(bm, grid, 0.0032)


def fit_hood(src_obj: Object, name: str, mat: Material, arm: Object, transfer_srcs: Sequence[Object]) -> Object:
    hood = duplicate_mesh(src_obj, name, mat)
    hood.parent = arm
    for m in list(hood.modifiers):
        hood.modifiers.remove(m)
    mod = hood.modifiers.new("Armature", "ARMATURE")
    mod.object = arm

    bm = bmesh.new()
    bm.from_mesh(hood.data)
    pts = [v.co.copy() for v in bm.verts]
    cx = 0.5 * (min(p.x for p in pts) + max(p.x for p in pts))
    cy = 0.5 * (min(p.y for p in pts) + max(p.y for p in pts))
    cz = 0.5 * (min(p.z for p in pts) + max(p.z for p in pts))
    sx, sy, sz = 0.74, 0.68, 0.76
    tx, ty, tz = 0.0, 0.012, 1.374
    for v in bm.verts:
        nx = (v.co.x - cx) * sx + tx
        ny = (v.co.y - cy) * sy + ty
        nz = (v.co.z - cz) * sz + tz
        if nz < 1.298:
            t = max(0.0, min(1.0, (1.298 - nz) / 0.060))
            nx *= 1.0 + 0.24 * t
            ny = ny * (1.0 + 0.14 * t) - 0.008 * t
            nz -= 0.016 * t
        v.co = Vector((nx, ny, nz))
    bm.normal_update()
    bm.to_mesh(hood.data)
    bm.free()
    box_uv(hood, 4.0)
    smooth_shade(hood)
    transfer_weights(hood, transfer_srcs, arm)
    return hood


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(MAGE_GLB))
    mage_arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    mage_arm.data.pose_position = "REST"
    mage_body = next(o for o in bpy.data.objects if o.type == "MESH" and o.name.startswith("body"))
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)

    before_def = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(DEFAULT_GLB))
    def_objs = [o for o in bpy.data.objects if o not in before_def]
    def_arm = next(o for o in def_objs if o.type == "ARMATURE")
    def_arm.data.pose_position = "REST"
    def_top = next(o for o in def_objs if o.type == "MESH" and o.name.startswith("Mage_Top"))
    def_sleeves = next(o for o in def_objs if o.type == "MESH" and o.name.startswith("Mage_Sleeves"))
    def_gloves = next(o for o in def_objs if o.type == "MESH" and o.name.startswith("Mage_Gloves"))
    def_leggings = next(o for o in def_objs if o.type == "MESH" and o.name.startswith("Mage_Leggings"))
    def_boots = next(o for o in def_objs if o.type == "MESH" and o.name.startswith("Mage_Boots"))

    before_rng = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(RANGER_GLB))
    rng_objs = [o for o in bpy.data.objects if o not in before_rng]
    src_cowl = next(o for o in rng_objs if o.type == "MESH" and o.name.startswith("Penitent_Cowl"))
    src_hood = next(o for o in rng_objs if o.type == "MESH" and o.name.startswith("Wayfarer_Hood"))

    mat_cloth = make_material("cloth", (0.92, 0.92, 0.92), 0.0, 0.88)
    mat_leather = make_material("leather", (0.90, 0.88, 0.85), 0.0, 0.78)
    mat_mail = make_material("mail", (0.86, 0.88, 0.92), 0.72, 0.44)
    mat_plate = make_material("plate", (0.90, 0.92, 0.95), 0.86, 0.32)
    mat_trim = make_material("trim", (0.94, 0.88, 0.76), 0.86, 0.34)
    mat_under = make_material("under", (0.28, 0.28, 0.31), 0.0, 0.90)

    arm = def_arm
    all_torso_srcs = [mage_body, def_top, def_sleeves, def_leggings]
    hip_weight_srcs = [def_leggings, def_top]
    leg_weight_srcs = [def_leggings, def_boots]
    arm_weight_srcs = [def_sleeves, def_gloves]
    exported: list[Object] = []

    wl_base = duplicate_mesh(def_leggings, "Woven_Legs_Base", mat_cloth)
    inflate_mesh(wl_base, 0.0035)
    wl_obj = join_objects([wl_base], "Mage_Woven_Legs", arm)
    limb_uv(wl_obj, "leg", 4.0)
    exported.append(wl_obj)

    ll_base = duplicate_mesh(def_leggings, "Leather_Legs_Base", mat_leather)
    inflate_mesh(ll_base, 0.0035)
    ll_obj = join_objects([ll_base], "Mage_Leather_Legs", arm)
    limb_uv(ll_obj, "leg", 4.0)
    exported.append(ll_obj)
    lth_straps: list[Object] = []
    for side, sfx in ((1.0, "L"), (-1.0, "R")):
        bm = bmesh.new()
        build_limb_cuff(bm, Vector((side * 0.072, -0.002, 0.72)), Vector((side * 0.071, -0.002, 0.69)), 0.072, 0.068, 0.004, segs=14)
        build_box(bm, Vector((side * 0.144, -0.002, 0.705)), (0.012, 0.022, 0.028))
        s = create_object(f"Leather_ThighStrap_{sfx}", bm, mat_leather, arm)
        bind_single_bone(s, f"DEF-thigh.{sfx}.001")
        lth_straps.append(s)
    exported.append(join_objects(lth_straps, "Mage_Leather_Legs_Trim", arm))

    ml_base = duplicate_mesh(def_leggings, "Mail_Legs_Base", mat_mail)
    inflate_mesh(ml_base, 0.0035)
    ml_obj = join_objects([ml_base], "Mage_Mail_Legs", arm)
    limb_uv(ml_obj, "leg", 4.0)
    exported.append(ml_obj)
    ml_knees: list[Object] = []
    for side, sfx in ((1.0, "L"), (-1.0, "R")):
        bm = bmesh.new()
        build_knee_poleyn(bm, side, winged=False)
        k = create_object(f"Mail_Knee_{sfx}", bm, mat_plate, arm)
        transfer_weights(k, leg_weight_srcs, arm)
        ml_knees.append(k)
    exported.append(join_objects(ml_knees, "Mage_Mail_Legs_Armor", arm))

    pl_base = duplicate_mesh(def_leggings, "Plate_Legs_Base", mat_under)
    inflate_mesh(pl_base, 0.0035)
    pl_obj = join_objects([pl_base], "Mage_Plate_Legs", arm)
    limb_uv(pl_obj, "leg", 4.0)
    exported.append(pl_obj)
    pl_armors: list[Object] = []
    pl_trims: list[Object] = []
    for side, sfx in ((1.0, "L"), (-1.0, "R")):
        bm_c = bmesh.new()
        build_limb_cuff(bm_c, Vector((side * 0.072, -0.002, 0.735)), Vector((side * 0.064, -0.006, 0.555)), 0.072, 0.048, 0.005, segs=14, arc_deg=185.0)
        c = create_object(f"Plate_Cuisse_{sfx}", bm_c, mat_plate, arm)
        transfer_weights(c, leg_weight_srcs, arm)
        pl_armors.append(c)

        bm_k = bmesh.new()
        build_knee_poleyn(bm_k, side, winged=True)
        k = create_object(f"Plate_Knee_{sfx}", bm_k, mat_plate, arm)
        transfer_weights(k, leg_weight_srcs, arm)
        pl_armors.append(k)

        bm_kt = bmesh.new()
        build_knee_poleyn(bm_kt, side, winged=True, trim_only=True)
        kt = create_object(f"Plate_KneeTrim_{sfx}", bm_kt, mat_trim, arm)
        transfer_weights(kt, leg_weight_srcs, arm)
        pl_trims.append(kt)
    pl_armor_obj = join_objects(pl_armors, "Mage_Plate_Legs_Armor", arm)
    exported.append(pl_armor_obj)
    exported.append(join_objects(pl_trims, "Mage_Plate_Legs_Trim", arm))

    leg_obstacles = [ml_obj, pl_armor_obj]
    body_and_legs = [mage_body, ml_obj, pl_armor_obj]
    depsgraph = bpy.context.evaluated_depsgraph_get()
    body_bvh = BVHTree.FromObject(mage_body, depsgraph)
    top_bvh = BVHTree.FromObject(def_top, depsgraph)

    exported.append(fit_hood(src_cowl, "Mage_Penitent_Cowl", mat_cloth, arm, [mage_body, def_top]))
    exported.append(fit_hood(src_hood, "Mage_Wayfarer_Hood", mat_leather, arm, [mage_body, def_top]))

    bm_rb = bmesh.new()
    robe_rim, robe_top = build_bodice(
        bm_rb, 0.895, 1.216, 0.006, ridge=0.0, bust_shape=0.005,
        cutout=("plunge_v", 1.104, 0.23, 0.72), shell_thick=0.0038,
        body_bvh=body_bvh, top_bvh=top_bvh, clearance=0.0040, armhole_dip=0.026,
    )
    build_halter_straps(bm_rb, body_bvh)
    build_split_robe_skirt(bm_rb, 0.945, 0.56, 0.44, 0.088, 0.0045, trim_band=False)
    robe_body = create_object("Mage_Robe_Body", bm_rb, mat_cloth, arm)
    push_outside_obstacles(robe_body, leg_obstacles, 0.014, 0.54, 1.04)
    transfer_weights(robe_body, all_torso_srcs, arm)
    exported.append(robe_body)

    bm_rt = bmesh.new()
    build_cutout_trim(bm_rt, robe_rim, robe_top, radius=0.0038, extra_out=0.0008, wrap_top=True)
    build_waist_stole_tails(bm_rt, z_top=0.945, z_bot=0.60, flare=0.072)
    build_belt(bm_rt, 0.918, 0.960, 0.118, 0.098, 0.088, 0.0065, cy=0.002)
    build_box(bm_rt, Vector((0.0, -0.104, 0.939)), (0.032, 0.012, 0.038))
    build_split_robe_skirt(bm_rt, 0.945, 0.56, 0.44, 0.088, 0.005, trim_band=True)
    robe_trim = create_object("Mage_Robe_Trim", bm_rt, mat_trim, arm)
    push_outside_obstacles(robe_trim, [robe_body, ml_obj], 0.0032, 0.54, 1.04)
    transfer_weights(robe_trim, all_torso_srcs, arm)
    exported.append(robe_trim)

    bm_rgb = bmesh.new()
    gala_rim, gala_top = build_bodice(
        bm_rgb, 0.895, 1.202, 0.006, ridge=0.0, bust_shape=0.005,
        cutout=("sweetheart", 1.095, 0.30, 0.96), shell_thick=0.0038,
        body_bvh=body_bvh, top_bvh=top_bvh, clearance=0.0038, armhole_dip=0.024,
    )
    build_split_robe_skirt(bm_rgb, 0.945, 0.56, 0.50, 0.094, 0.0045, trim_band=False)
    gala_body = create_object("Mage_Robe_Gala_Body", bm_rgb, mat_cloth, arm)
    push_outside_obstacles(gala_body, leg_obstacles, 0.014, 0.54, 1.04)
    transfer_weights(gala_body, all_torso_srcs, arm)
    exported.append(gala_body)

    bm_rgt = bmesh.new()
    build_cutout_trim(bm_rgt, gala_rim, gala_top, radius=0.0040, extra_out=0.0010, wrap_top=True)
    build_choker(bm_rgt, z_mid=1.284, half_h=0.0052, rx=0.0275, ry=0.0255, cy=0.024, thick=0.0032, pendant=True)
    build_waist_stole_tails(bm_rgt, z_top=0.945, z_bot=0.58, flare=0.080)
    build_belt(bm_rgt, 0.918, 0.960, 0.118, 0.098, 0.088, 0.0065, cy=0.002)
    build_box(bm_rgt, Vector((0.0, -0.104, 0.939)), (0.032, 0.012, 0.038))
    build_split_robe_skirt(bm_rgt, 0.945, 0.56, 0.50, 0.094, 0.005, trim_band=True)
    gala_trim = create_object("Mage_Robe_Gala_Trim", bm_rgt, mat_trim, arm)
    push_outside_obstacles(gala_trim, [gala_body, ml_obj], 0.0032, 0.54, 1.04)
    transfer_weights(gala_trim, all_torso_srcs, arm)
    exported.append(gala_trim)

    bm_lb = bmesh.new()
    lth_rim, lth_top = build_bodice(
        bm_lb, 0.90, 1.206, 0.0065, ridge=0.001, bust_shape=0.006,
        cutout=("sweetheart", 1.102, 0.25, 0.78), shell_thick=0.0040,
        body_bvh=body_bvh, top_bvh=top_bvh, clearance=0.0030, armhole_dip=0.024,
    )
    build_split_robe_skirt(bm_lb, 0.940, 0.74, 0.52, 0.048, 0.005, trim_band=False)
    for side in (1.0, -1.0):
        build_pauldron(bm_lb, side, lames=1, scale=0.88, rim_only=False)
    lth_body = create_object("Mage_Leather_Body", bm_lb, mat_leather, arm)
    push_outside_obstacles(lth_body, leg_obstacles, 0.014, 0.70, 1.04)
    transfer_weights(lth_body, all_torso_srcs, arm)
    exported.append(lth_body)

    bm_lt = bmesh.new()
    build_cutout_trim(bm_lt, lth_rim, lth_top, radius=0.0042, extra_out=0.0010, wrap_top=True)
    build_belt(bm_lt, 0.908, 0.940, 0.124, 0.100, 0.092, 0.0065, cy=0.002)
    build_belt(bm_lt, 0.948, 0.974, 0.114, 0.096, 0.084, 0.0055, cy=0.000)
    build_box(bm_lt, Vector((0.0, -0.108, 0.924)), (0.034, 0.012, 0.036))
    build_box(bm_lt, Vector((0.158, -0.016, 0.878)), (0.026, 0.046, 0.052), 0.12)
    build_box(bm_lt, Vector((-0.158, -0.016, 0.878)), (0.026, 0.046, 0.052), -0.12)
    lth_trim = create_object("Mage_Leather_Trim", bm_lt, mat_leather, arm)
    push_outside_obstacles(lth_trim, [lth_body, ml_obj], 0.0042, 0.82, 1.04)
    transfer_weights(lth_trim, all_torso_srcs, arm)
    exported.append(lth_trim)

    bm_lob = bmesh.new()
    lopen_rim, lopen_top = build_bodice(
        bm_lob, 0.90, 1.202, 0.0065, ridge=0.001, bust_shape=0.006,
        cutout=("plunge_v", 1.094, 0.31, 0.92), shell_thick=0.0040,
        body_bvh=body_bvh, top_bvh=top_bvh, clearance=0.0028, armhole_dip=0.026,
    )
    build_split_robe_skirt(bm_lob, 0.940, 0.74, 0.56, 0.052, 0.005, trim_band=False)
    lopen_body = create_object("Mage_Leather_Open_Body", bm_lob, mat_leather, arm)
    push_outside_obstacles(lopen_body, leg_obstacles, 0.014, 0.70, 1.04)
    transfer_weights(lopen_body, all_torso_srcs, arm)
    exported.append(lopen_body)

    bm_lot = bmesh.new()
    build_cutout_trim(bm_lot, lopen_rim, lopen_top, radius=0.0044, extra_out=0.0012, wrap_top=True)
    build_corset_laces(bm_lot, lopen_rim, indices=(2, 4, 6), radius=0.0023)
    build_belt(bm_lot, 0.908, 0.940, 0.124, 0.100, 0.092, 0.0065, cy=0.002)
    build_belt(bm_lot, 0.948, 0.974, 0.114, 0.096, 0.084, 0.0055, cy=0.000)
    build_box(bm_lot, Vector((0.0, -0.108, 0.924)), (0.034, 0.012, 0.036))
    build_box(bm_lot, Vector((0.158, -0.016, 0.878)), (0.026, 0.046, 0.052), 0.12)
    build_box(bm_lot, Vector((-0.158, -0.016, 0.878)), (0.026, 0.046, 0.052), -0.12)
    lopen_trim = create_object("Mage_Leather_Open_Trim", bm_lot, mat_leather, arm)
    push_outside_obstacles(lopen_trim, [lopen_body, ml_obj], 0.0042, 0.82, 1.04)
    transfer_weights(lopen_trim, all_torso_srcs, arm)
    exported.append(lopen_trim)

    bm_mb = bmesh.new()
    mail_rim, _ = build_bodice(
        bm_mb, 0.90, 1.236, 0.007, ridge=0.001, bust_shape=0.004,
        cutout=("keyhole", 1.104, 0.25, 0.0), shell_thick=0.0042,
        body_bvh=body_bvh, top_bvh=top_bvh, clearance=0.0032, armhole_dip=0.016, keyhole_bridge_h=0.014,
    )
    build_shoulder_sleeves(bm_mb, 0.0045, bare_collar=True)
    build_split_robe_skirt(bm_mb, 0.938, 0.72, 0.36, 0.052, 0.0055, trim_band=False)
    mail_body = create_object("Mage_Mail_Body", bm_mb, mat_mail, arm)
    push_outside_obstacles(mail_body, leg_obstacles, 0.014, 0.68, 1.04)
    transfer_weights(mail_body, all_torso_srcs, arm)
    exported.append(mail_body)

    mail_paulds: list[Object] = []
    bm_mrim = bmesh.new()
    build_cutout_trim(bm_mrim, mail_rim, radius=0.0042, extra_out=0.0012, closed_loop=True)
    mrim_obj = create_object("Mail_Keyhole_Bezel", bm_mrim, mat_plate, arm)
    transfer_weights(mrim_obj, all_torso_srcs, arm)
    mail_paulds.append(mrim_obj)
    for side, sfx in ((1.0, "L"), (-1.0, "R")):
        bm_mp = bmesh.new()
        build_pauldron(bm_mp, side, lames=2, scale=0.96, rim_only=False)
        mp = create_object(f"Mail_Pauldron_{sfx}", bm_mp, mat_plate, arm)
        bind_bone_blend(mp, lambda co, s=sfx: [(f"DEF-upper_arm.{s}", 0.70 if abs(co.x) > 0.13 else 0.40), (f"DEF-shoulder.{s}", 0.30 if abs(co.x) > 0.13 else 0.60)])
        mail_paulds.append(mp)
    exported.append(join_objects(mail_paulds, "Mage_Mail_Armor", arm))

    bm_mt = bmesh.new()
    build_belt(bm_mt, 0.912, 0.956, 0.124, 0.102, 0.092, 0.0075, cy=0.002)
    build_box(bm_mt, Vector((0.0, -0.112, 0.934)), (0.038, 0.014, 0.044))
    mail_trim = create_object("Mage_Mail_Trim", bm_mt, mat_leather, arm)
    push_outside_obstacles(mail_trim, [mail_body, ml_obj], 0.0035, 0.88, 1.04)
    transfer_weights(mail_trim, all_torso_srcs, arm)
    exported.append(mail_trim)

    bm_pu = bmesh.new()
    build_bodice(
        bm_pu, 0.895, 1.228, 0.002, ridge=0.0, bust_shape=0.002,
        cutout=("keyhole", 1.096, 0.32, 0.0), shell_thick=0.0014,
        body_bvh=body_bvh, top_bvh=top_bvh, clearance=0.0008, armhole_dip=0.020, keyhole_bridge_h=0.010,
    )
    build_shoulder_sleeves(bm_pu, 0.0032, bare_collar=True)
    plate_under = create_object("Mage_Plate_Under", bm_pu, mat_under, arm)
    push_outside_obstacles(plate_under, [ml_obj], 0.004, 0.88, 1.04)
    transfer_weights(plate_under, all_torso_srcs, arm)
    exported.append(plate_under)

    bm_pc = bmesh.new()
    plate_rim, _ = build_bodice(
        bm_pc, 0.915, 1.238, 0.008, ridge=0.004, bust_shape=0.005, faulds=True,
        cutout=("keyhole", 1.098, 0.26, 0.0), shell_thick=0.0046,
        body_bvh=body_bvh, top_bvh=top_bvh, clearance=0.0046, armhole_dip=0.016, keyhole_bridge_h=0.015,
    )
    build_belt(bm_pc, 0.914, 0.954, 0.128, 0.104, 0.098, 0.0085, cy=0.002)
    plate_cuirass = create_object("Plate_Cuirass", bm_pc, mat_plate, arm)
    push_outside_obstacles(plate_cuirass, body_and_legs, 0.010, 0.89, 1.04)
    transfer_weights(plate_cuirass, all_torso_srcs, arm)

    plate_parts: list[Object] = [plate_cuirass]
    plate_tassets: list[Object] = []
    for side, sfx in ((1.0, "L"), (-1.0, "R")):
        bm_pp = bmesh.new()
        build_pauldron(bm_pp, side, lames=3, scale=1.04, rim_only=False)
        pp = create_object(f"Plate_Pauldron_{sfx}", bm_pp, mat_plate, arm)
        bind_bone_blend(pp, lambda co, s=sfx: [(f"DEF-upper_arm.{s}", 0.72 if abs(co.x) > 0.135 else 0.38), (f"DEF-shoulder.{s}", 0.28 if abs(co.x) > 0.135 else 0.62)])
        plate_parts.append(pp)

        bm_pt = bmesh.new()
        build_tasset(bm_pt, side, front_angle=44.0, width_deg=66.0, z_top=0.930, z_bot=0.755, rx_top=0.132, rx_bot=0.160, ry_top=0.098, ry_bot=0.116, thick=0.0055, cy=0.006, rim_only=False)
        pt = create_object(f"Plate_Tasset_{sfx}", bm_pt, mat_plate, arm)
        push_outside_obstacles(pt, leg_obstacles, 0.013, 0.72, 0.96)
        transfer_weights(pt, hip_weight_srcs, arm)
        plate_parts.append(pt)
        plate_tassets.append(pt)

        bm_rtas = bmesh.new()
        build_tasset(bm_rtas, side, front_angle=146.0, width_deg=62.0, z_top=0.930, z_bot=0.775, rx_top=0.130, rx_bot=0.156, ry_top=0.100, ry_bot=0.122, thick=0.0055, cy=0.006, rim_only=False)
        rtas = create_object(f"Plate_Rear_Tasset_{sfx}", bm_rtas, mat_plate, arm)
        push_outside_obstacles(rtas, leg_obstacles, 0.013, 0.74, 0.96)
        transfer_weights(rtas, hip_weight_srcs, arm)
        plate_parts.append(rtas)
        plate_tassets.append(rtas)

    trim_parts: list[Object] = []
    bm_tc = bmesh.new()
    build_cutout_trim(bm_tc, plate_rim, radius=0.0044, extra_out=0.0012, closed_loop=True)
    build_box(bm_tc, Vector((0.0, -0.114, 0.934)), (0.040, 0.016, 0.046))
    tc_obj = create_object("Plate_Trim_Core", bm_tc, mat_trim, arm)
    push_outside_surface(tc_obj, plate_cuirass, 0.0025, 0.90, 1.02)
    transfer_weights(tc_obj, all_torso_srcs, arm)
    trim_parts.append(tc_obj)
    for side, sfx in ((1.0, "L"), (-1.0, "R")):
        bm_pr = bmesh.new()
        build_pauldron(bm_pr, side, lames=1, scale=1.04, rim_only=True)
        pr = create_object(f"Plate_Pauldron_Rim_{sfx}", bm_pr, mat_trim, arm)
        bind_bone_blend(pr, lambda co, s=sfx: [(f"DEF-upper_arm.{s}", 0.72 if abs(co.x) > 0.135 else 0.38), (f"DEF-shoulder.{s}", 0.28 if abs(co.x) > 0.135 else 0.62)])
        trim_parts.append(pr)

        bm_tr = bmesh.new()
        build_tasset(bm_tr, side, front_angle=44.0, width_deg=66.0, z_top=0.930, z_bot=0.755, rx_top=0.132, rx_bot=0.160, ry_top=0.098, ry_bot=0.116, thick=0.0045, cy=0.006, rim_only=True)
        tr = create_object(f"Plate_Tasset_Rim_{sfx}", bm_tr, mat_trim, arm)
        push_outside_obstacles(tr, plate_tassets, 0.003, 0.72, 0.96)
        transfer_weights(tr, hip_weight_srcs, arm)
        trim_parts.append(tr)

        bm_rtr = bmesh.new()
        build_tasset(bm_rtr, side, front_angle=146.0, width_deg=62.0, z_top=0.930, z_bot=0.775, rx_top=0.130, rx_bot=0.156, ry_top=0.100, ry_bot=0.122, thick=0.0045, cy=0.006, rim_only=True)
        rtr = create_object(f"Plate_Rear_Tasset_Rim_{sfx}", bm_rtr, mat_trim, arm)
        push_outside_obstacles(rtr, plate_tassets, 0.003, 0.74, 0.96)
        transfer_weights(rtr, hip_weight_srcs, arm)
        trim_parts.append(rtr)

    exported.append(join_objects(plate_parts, "Mage_Plate_Armor", arm))
    exported.append(join_objects(trim_parts, "Mage_Plate_Trim", arm))

    bm_rpu = bmesh.new()
    build_bodice(
        bm_rpu, 0.895, 1.192, 0.002, ridge=0.0, bust_shape=0.002,
        cutout=("sweetheart", 1.094, 0.38, 1.08), shell_thick=0.0014,
        body_bvh=body_bvh, top_bvh=top_bvh, clearance=0.0008, armhole_dip=0.028,
    )
    royal_under = create_object("Mage_Plate_Royal_Under", bm_rpu, mat_under, arm)
    push_outside_obstacles(royal_under, [ml_obj], 0.004, 0.88, 1.04)
    transfer_weights(royal_under, all_torso_srcs, arm)
    exported.append(royal_under)

    bm_rpc = bmesh.new()
    royal_rim, royal_top = build_bodice(
        bm_rpc, 0.915, 1.202, 0.008, ridge=0.004, bust_shape=0.005, faulds=True,
        cutout=("sweetheart", 1.094, 0.31, 0.96), shell_thick=0.0046,
        body_bvh=body_bvh, top_bvh=top_bvh, clearance=0.0046, armhole_dip=0.024,
    )
    build_belt(bm_rpc, 0.914, 0.954, 0.128, 0.104, 0.098, 0.0085, cy=0.002)
    royal_cuirass = create_object("Royal_Plate_Cuirass", bm_rpc, mat_plate, arm)
    push_outside_obstacles(royal_cuirass, body_and_legs, 0.010, 0.89, 1.04)
    transfer_weights(royal_cuirass, all_torso_srcs, arm)

    royal_parts: list[Object] = [royal_cuirass]
    royal_tassets: list[Object] = []
    for side, sfx in ((1.0, "L"), (-1.0, "R")):
        bm_rpp = bmesh.new()
        build_pauldron(bm_rpp, side, lames=3, scale=1.04, rim_only=False)
        rpp = create_object(f"Royal_Plate_Pauldron_{sfx}", bm_rpp, mat_plate, arm)
        bind_bone_blend(rpp, lambda co, s=sfx: [(f"DEF-upper_arm.{s}", 0.72 if abs(co.x) > 0.135 else 0.38), (f"DEF-shoulder.{s}", 0.28 if abs(co.x) > 0.135 else 0.62)])
        royal_parts.append(rpp)

        bm_rpt = bmesh.new()
        build_tasset(bm_rpt, side, front_angle=44.0, width_deg=66.0, z_top=0.930, z_bot=0.755, rx_top=0.132, rx_bot=0.160, ry_top=0.098, ry_bot=0.116, thick=0.0055, cy=0.006, rim_only=False)
        rpt = create_object(f"Royal_Plate_Tasset_{sfx}", bm_rpt, mat_plate, arm)
        push_outside_obstacles(rpt, leg_obstacles, 0.013, 0.72, 0.96)
        transfer_weights(rpt, hip_weight_srcs, arm)
        royal_parts.append(rpt)
        royal_tassets.append(rpt)

        bm_rrtas = bmesh.new()
        build_tasset(bm_rrtas, side, front_angle=146.0, width_deg=62.0, z_top=0.930, z_bot=0.775, rx_top=0.130, rx_bot=0.156, ry_top=0.100, ry_bot=0.122, thick=0.0055, cy=0.006, rim_only=False)
        rrtas = create_object(f"Royal_Plate_Rear_Tasset_{sfx}", bm_rrtas, mat_plate, arm)
        push_outside_obstacles(rrtas, leg_obstacles, 0.013, 0.74, 0.96)
        transfer_weights(rrtas, hip_weight_srcs, arm)
        royal_parts.append(rrtas)
        royal_tassets.append(rrtas)

    royal_trims: list[Object] = []
    bm_rtc = bmesh.new()
    build_cutout_trim(bm_rtc, royal_rim, royal_top, radius=0.0046, extra_out=0.0012, wrap_top=True)
    build_choker(bm_rtc, z_mid=1.284, half_h=0.0060, rx=0.028, ry=0.026, cy=0.024, thick=0.0036, pendant=True)
    build_box(bm_rtc, Vector((0.0, -0.114, 0.934)), (0.040, 0.016, 0.046))
    rtc_obj = create_object("Royal_Plate_Trim_Core", bm_rtc, mat_trim, arm)
    push_outside_surface(rtc_obj, royal_cuirass, 0.0025, 0.90, 1.02)
    transfer_weights(rtc_obj, all_torso_srcs, arm)
    royal_trims.append(rtc_obj)
    for side, sfx in ((1.0, "L"), (-1.0, "R")):
        bm_rpr = bmesh.new()
        build_pauldron(bm_rpr, side, lames=1, scale=1.04, rim_only=True)
        rpr = create_object(f"Royal_Plate_Pauldron_Rim_{sfx}", bm_rpr, mat_trim, arm)
        bind_bone_blend(rpr, lambda co, s=sfx: [(f"DEF-upper_arm.{s}", 0.72 if abs(co.x) > 0.135 else 0.38), (f"DEF-shoulder.{s}", 0.28 if abs(co.x) > 0.135 else 0.62)])
        royal_trims.append(rpr)

        bm_rtr_f = bmesh.new()
        build_tasset(bm_rtr_f, side, front_angle=44.0, width_deg=66.0, z_top=0.930, z_bot=0.755, rx_top=0.132, rx_bot=0.160, ry_top=0.098, ry_bot=0.116, thick=0.0045, cy=0.006, rim_only=True)
        rtr_f = create_object(f"Royal_Plate_Tasset_Rim_{sfx}", bm_rtr_f, mat_trim, arm)
        push_outside_obstacles(rtr_f, royal_tassets, 0.003, 0.72, 0.96)
        transfer_weights(rtr_f, hip_weight_srcs, arm)
        royal_trims.append(rtr_f)

        bm_rtr_b = bmesh.new()
        build_tasset(bm_rtr_b, side, front_angle=146.0, width_deg=62.0, z_top=0.930, z_bot=0.775, rx_top=0.130, rx_bot=0.156, ry_top=0.100, ry_bot=0.122, thick=0.0045, cy=0.006, rim_only=True)
        rtr_b = create_object(f"Royal_Plate_Rear_Tasset_Rim_{sfx}", bm_rtr_b, mat_trim, arm)
        push_outside_obstacles(rtr_b, royal_tassets, 0.003, 0.74, 0.96)
        transfer_weights(rtr_b, hip_weight_srcs, arm)
        royal_trims.append(rtr_b)

    exported.append(join_objects(royal_parts, "Mage_Plate_Royal_Armor", arm))
    exported.append(join_objects(royal_trims, "Mage_Plate_Royal_Trim", arm))

    def arm_pair(name_base: str, base_mat: Material, mode: str) -> None:
        sl = duplicate_mesh(def_sleeves, f"{name_base}_Sl", base_mat)
        gl = duplicate_mesh(def_gloves, f"{name_base}_Gl", base_mat)
        inflate_mesh(sl, 0.003)
        inflate_mesh(gl, 0.003)
        if mode == "woven":
            base = join_objects([sl, gl], "Mage_Woven_Hands", arm)
            limb_uv(base, "arm", 4.0)
            exported.append(base)
            cuffs: list[Object] = []
            for side, sfx in ((1.0, "L"), (-1.0, "R")):
                bm = bmesh.new()
                build_limb_cuff(bm, Vector((side * 0.405, 0.019, 1.028)), Vector((side * 0.468, 0.018, 0.992)), 0.022, 0.024, 0.003, segs=14, flare=0.0025)
                c = create_object(f"Woven_Cuff_{sfx}", bm, mat_trim, arm)
                transfer_weights(c, arm_weight_srcs, arm)
                cuffs.append(c)
            exported.append(join_objects(cuffs, "Mage_Woven_Hands_Trim", arm))
        elif mode == "leather":
            base = join_objects([sl, gl], "Mage_Leather_Hands", arm)
            limb_uv(base, "arm", 4.0)
            exported.append(base)
            bracers: list[Object] = []
            for side, sfx in ((1.0, "L"), (-1.0, "R")):
                bm = bmesh.new()
                build_limb_cuff(bm, Vector((side * 0.345, 0.020, 1.066)), Vector((side * 0.468, 0.018, 0.992)), 0.025, 0.021, 0.0035, segs=14)
                c = create_object(f"Leather_Bracer_{sfx}", bm, mat_leather, arm)
                transfer_weights(c, arm_weight_srcs, arm)
                bracers.append(c)
            exported.append(join_objects(bracers, "Mage_Leather_Hands_Trim", arm))
        elif mode == "mail":
            base = join_objects([sl, gl], "Mage_Mail_Hands", arm)
            limb_uv(base, "arm", 4.0)
            exported.append(base)
            vams: list[Object] = []
            for side, sfx in ((1.0, "L"), (-1.0, "R")):
                bm = bmesh.new()
                build_limb_cuff(bm, Vector((side * 0.325, 0.020, 1.080)), Vector((side * 0.468, 0.018, 0.992)), 0.026, 0.022, 0.004, segs=14)
                c = create_object(f"Mail_Vam_{sfx}", bm, mat_plate, arm)
                transfer_weights(c, arm_weight_srcs, arm)
                vams.append(c)
            exported.append(join_objects(vams, "Mage_Mail_Hands_Armor", arm))
        else:
            base = join_objects([sl, gl], "Mage_Plate_Hands", arm)
            limb_uv(base, "arm", 4.0)
            exported.append(base)
            armors: list[Object] = []
            trims: list[Object] = []
            for side, sfx in ((1.0, "L"), (-1.0, "R")):
                bm_v = bmesh.new()
                build_limb_cuff(bm_v, Vector((side * 0.318, 0.020, 1.084)), Vector((side * 0.472, 0.018, 0.990)), 0.027, 0.023, 0.0045, segs=14, flare=0.0025)
                v = create_object(f"Plate_Vam_{sfx}", bm_v, mat_plate, arm)
                transfer_weights(v, arm_weight_srcs, arm)
                armors.append(v)

                bm_e = bmesh.new()
                build_elbow_couter(bm_e, side)
                e = create_object(f"Plate_Elbow_{sfx}", bm_e, mat_plate, arm)
                transfer_weights(e, arm_weight_srcs, arm)
                armors.append(e)

                bm_t = bmesh.new()
                build_limb_cuff(bm_t, Vector((side * 0.448, 0.018, 1.003)), Vector((side * 0.474, 0.018, 0.989)), 0.026, 0.025, 0.003, segs=14)
                t = create_object(f"Plate_CuffTrim_{sfx}", bm_t, mat_trim, arm)
                transfer_weights(t, arm_weight_srcs, arm)
                trims.append(t)
            exported.append(join_objects(armors, "Mage_Plate_Hands_Armor", arm))
            exported.append(join_objects(trims, "Mage_Plate_Hands_Trim", arm))

    arm_pair("Woven", mat_cloth, "woven")
    arm_pair("Leather", mat_leather, "leather")
    arm_pair("Mail", mat_mail, "mail")
    arm_pair("Plate", mat_under, "plate")

    wb_base = duplicate_mesh(def_boots, "Woven_Boots_Base", mat_cloth)
    inflate_mesh(wb_base, 0.003)
    wb_obj = join_objects([wb_base], "Mage_Woven_Boots", arm)
    limb_uv(wb_obj, "leg", 4.0)
    exported.append(wb_obj)
    wb_cuffs: list[Object] = []
    for side, sfx in ((1.0, "L"), (-1.0, "R")):
        bm = bmesh.new()
        build_limb_cuff(bm, Vector((side * 0.061, 0.010, 0.462)), Vector((side * 0.060, 0.014, 0.402)), 0.049, 0.045, 0.0035, segs=14, flare=0.002)
        c = create_object(f"Woven_BootCuff_{sfx}", bm, mat_trim, arm)
        transfer_weights(c, leg_weight_srcs, arm)
        wb_cuffs.append(c)
    exported.append(join_objects(wb_cuffs, "Mage_Woven_Boots_Trim", arm))

    lb_base = duplicate_mesh(def_boots, "Leather_Boots_Base", mat_leather)
    inflate_mesh(lb_base, 0.003)
    lb_obj = join_objects([lb_base], "Mage_Leather_Boots", arm)
    limb_uv(lb_obj, "leg", 4.0)
    exported.append(lb_obj)
    lb_cuffs: list[Object] = []
    for side, sfx in ((1.0, "L"), (-1.0, "R")):
        bm = bmesh.new()
        build_limb_cuff(bm, Vector((side * 0.061, 0.010, 0.468)), Vector((side * 0.059, 0.015, 0.395)), 0.050, 0.045, 0.004, segs=14, flare=0.0025)
        build_limb_cuff(bm, Vector((side * 0.054, 0.024, 0.145)), Vector((side * 0.054, 0.024, 0.120)), 0.028, 0.027, 0.003, segs=14)
        c = create_object(f"Leather_BootCuff_{sfx}", bm, mat_leather, arm)
        transfer_weights(c, leg_weight_srcs, arm)
        lb_cuffs.append(c)
    exported.append(join_objects(lb_cuffs, "Mage_Leather_Boots_Trim", arm))

    mb_base = duplicate_mesh(def_boots, "Mail_Boots_Base", mat_under)
    inflate_mesh(mb_base, 0.003)
    mb_obj = join_objects([mb_base], "Mage_Mail_Boots", arm)
    limb_uv(mb_obj, "leg", 4.0)
    exported.append(mb_obj)
    mb_armors: list[Object] = []
    for side, sfx in ((1.0, "L"), (-1.0, "R")):
        bm = bmesh.new()
        build_limb_cuff(bm, Vector((side * 0.061, 0.010, 0.455)), Vector((side * 0.054, 0.024, 0.125)), 0.049, 0.029, 0.0045, segs=14, arc_deg=175.0)
        s = create_object(f"Mail_Shin_{sfx}", bm, mat_plate, arm)
        transfer_weights(s, leg_weight_srcs, arm)
        mb_armors.append(s)
    exported.append(join_objects(mb_armors, "Mage_Mail_Boots_Armor", arm))

    pb_base = duplicate_mesh(def_boots, "Plate_Boots_Base", mat_under)
    inflate_mesh(pb_base, 0.003)
    pb_obj = join_objects([pb_base], "Mage_Plate_Boots", arm)
    limb_uv(pb_obj, "leg", 4.0)
    exported.append(pb_obj)
    pb_armors: list[Object] = []
    pb_trims: list[Object] = []
    for side, sfx in ((1.0, "L"), (-1.0, "R")):
        bm_g = bmesh.new()
        build_limb_cuff(bm_g, Vector((side * 0.061, 0.010, 0.464)), Vector((side * 0.054, 0.024, 0.105)), 0.051, 0.030, 0.005, segs=14, arc_deg=225.0, flare=0.002)
        g = create_object(f"Plate_Greave_{sfx}", bm_g, mat_plate, arm)
        transfer_weights(g, leg_weight_srcs, arm)
        pb_armors.append(g)

        bm_s = bmesh.new()
        build_limb_cuff(bm_s, Vector((side * 0.053, 0.006, 0.068)), Vector((side * 0.054, -0.098, 0.024)), 0.030, 0.026, 0.0045, segs=10, arc_deg=210.0, front_dir=Vector((0.0, 0.0, 1.0)))
        s = create_object(f"Plate_Sabaton_{sfx}", bm_s, mat_plate, arm)
        transfer_weights(s, leg_weight_srcs, arm)
        pb_armors.append(s)

        bm_t = bmesh.new()
        build_limb_cuff(bm_t, Vector((side * 0.061, 0.010, 0.467)), Vector((side * 0.061, 0.011, 0.445)), 0.055, 0.053, 0.0035, segs=14, arc_deg=225.0)
        t = create_object(f"Plate_GreaveTrim_{sfx}", bm_t, mat_trim, arm)
        transfer_weights(t, leg_weight_srcs, arm)
        pb_trims.append(t)
    exported.append(join_objects(pb_armors, "Mage_Plate_Boots_Armor", arm))
    exported.append(join_objects(pb_trims, "Mage_Plate_Boots_Trim", arm))

    keep = set(exported) | {arm}
    for o in list(bpy.data.objects):
        if o not in keep:
            bpy.data.objects.remove(o, do_unlink=True)
    limb_named = {
        "Mage_Woven_Hands", "Mage_Leather_Hands", "Mage_Mail_Hands", "Mage_Plate_Hands",
        "Mage_Woven_Legs", "Mage_Leather_Legs", "Mage_Mail_Legs", "Mage_Plate_Legs",
        "Mage_Woven_Boots", "Mage_Leather_Boots", "Mage_Mail_Boots", "Mage_Plate_Boots",
    }
    for o in exported:
        if o.name not in limb_named:
            box_uv(o, 4.0)
        smooth_shade(o)

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    for o in exported:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(OUT_PATH),
        export_format="GLB",
        use_selection=True,
        export_skins=True,
        export_animations=False,
        export_normals=True,
        export_texcoords=True,
        export_materials="EXPORT",
    )
    print(f"EXPORTED {len(exported)} pieces to {OUT_PATH}")


if __name__ == "__main__":
    main()
