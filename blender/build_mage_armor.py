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


def add_closed_shell(bm: bmesh.types.BMesh, grid: Sequence[Sequence[Vector]], thickness: float) -> None:
    nr = len(grid)
    nc = len(grid[0])
    outer_rings: list[list[Vector]] = []
    inner_rings: list[list[Vector]] = []
    for r in range(nr):
        o_row: list[Vector] = []
        i_row: list[Vector] = []
        for c in range(nc):
            p = grid[r][c]
            p_prev = grid[r][(c - 1) % nc]
            p_next = grid[r][(c + 1) % nc]
            du = p_next - p_prev
            dv = grid[min(nr - 1, r + 1)][c] - grid[max(0, r - 1)][c]
            n = du.cross(dv)
            if n.length > 1e-6:
                n.normalize()
            else:
                rad = Vector((p.x, p.y, 0.0))
                n = rad.normalized() if rad.length > 1e-6 else Vector((0.0, -1.0, 0.0))
            o_row.append(p)
            i_row.append(p - n * thickness)
        outer_rings.append(o_row)
        inner_rings.append(i_row)
    add_loft(bm, outer_rings, closed_u=True)
    add_loft(bm, [list(reversed(r)) for r in inner_rings], closed_u=True)
    add_loft(bm, [outer_rings[-1], inner_rings[-1]], closed_u=True)
    add_loft(bm, [inner_rings[0], outer_rings[0]], closed_u=True)


def build_box(bm: bmesh.types.BMesh, center: Vector, dims: tuple[float, float, float], rot_z: float = 0.0) -> None:
    mat = Matrix.Translation(center) @ Matrix.Rotation(rot_z, 4, "Z") @ Matrix.Diagonal((dims[0], dims[1], dims[2], 1.0))
    bmesh.ops.create_cube(bm, size=1.0, matrix=mat)


def build_tube_along_path(bm: bmesh.types.BMesh, path: Sequence[Vector], radius: float = 0.0024, extra_out: float = 0.0008, closed: bool = False) -> None:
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
        out = Vector((p.x, p.y - 0.010, 0.0))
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
        rings.append([c + (u * math.cos(math.tau * k / 8) + v * math.sin(math.tau * k / 8)) * radius for k in range(8)])
    if closed:
        rings.append(rings[0])
    add_loft(bm, rings, closed_u=True)


def sweetheart_cut_z(co: Vector, dip: float = 0.014) -> float:
    if co.y < 0.0:
        cup = 0.014 * math.exp(-((abs(co.x) - 0.056) / 0.032) ** 2)
        cleavage = dip * math.exp(-((co.x / 0.028) ** 2))
        return 1.178 + cup - cleavage
    return 1.168 - 0.010 * max(0.0, min(1.0, co.y / 0.068))


def extract_ordered_loop(pts: Sequence[Vector], center_y: float = 0.0) -> list[Vector]:
    if len(pts) < 4:
        return []
    ordered = sorted(pts, key=lambda p: math.atan2(p.x, -(p.y - center_y)))
    dedup: list[Vector] = []
    for p in ordered:
        if not dedup or (p - dedup[-1]).length > 0.0025:
            dedup.append(p.copy())
    if len(dedup) >= 3 and (dedup[0] - dedup[-1]).length < 0.0025:
        dedup.pop()
    return dedup


def make_fitted_bodice(
    def_top: Object,
    name: str,
    mat: Material,
    arm: Object,
    offset: float,
    strapless: bool = False,
    plunge_dip: float = 0.014,
    z_clip_max: float | None = None,
) -> tuple[Object, list[Vector]]:
    obj = duplicate_mesh(def_top, name, mat)
    obj.parent = arm
    for m in list(obj.modifiers):
        if m.type == "ARMATURE":
            m.object = arm

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    rim_loop: list[Vector] = []

    if strapless:
        for v in bm.verts:
            v.co.z -= sweetheart_cut_z(v.co, plunge_dip)
        geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0.0, 0.0, 0.0), plane_no=(0.0, 0.0, 1.0), clear_outer=True)
        for v in bm.verts:
            v.co.z += sweetheart_cut_z(v.co, plunge_dip)
    elif z_clip_max is not None:
        geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0.0, 0.0, z_clip_max), plane_no=(0.0, 0.0, 1.0), clear_outer=True)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    for v in bm.verts:
        v.co += v.normal * offset
    bm.normal_update()

    if strapless:
        rim_pts = [v.co.copy() for v in bm.verts if v.is_boundary and abs(v.co.z - sweetheart_cut_z(v.co, plunge_dip)) < 0.006]
        rim_loop = extract_ordered_loop(rim_pts, center_y=0.004)
    elif z_clip_max is None:
        keyhole_pts = [
            v.co.copy()
            for v in bm.verts
            if v.is_boundary and 1.078 <= v.co.z <= 1.242 and v.co.y < -0.022 and abs(v.co.x) < 0.064
        ]
        if len(keyhole_pts) >= 6:
            cy_k = sum(p.z for p in keyhole_pts) / len(keyhole_pts)
            keyhole_pts.sort(key=lambda p: math.atan2(p.x, p.z - cy_k))
            for p in keyhole_pts:
                if not rim_loop or (p - rim_loop[-1]).length > 0.0025:
                    rim_loop.append(p)

    bm.to_mesh(obj.data)
    bm.free()
    box_uv(obj, 4.0)
    smooth_shade(obj)
    return obj, rim_loop


def raycast_outer_radius(bvhs: Sequence[BVHTree], origin: Vector, direction: Vector, max_dist: float = 0.28) -> float:
    best = 0.0
    for bvh in bvhs:
        for dz in (-0.004, 0.0, 0.004):
            o = Vector((origin.x, origin.y, origin.z + dz))
            hit, _, _, dist = bvh.ray_cast(o, direction, max_dist)
            if hit is not None and dist <= max_dist and dist > best:
                best = dist
            hit2, _, _, dist2 = bvh.ray_cast(o + direction * max_dist, -direction, max_dist)
            if hit2 is not None:
                outer_d = max_dist - dist2
                if 0.015 < outer_d <= max_dist and outer_d > best:
                    best = outer_d
    return best


def sample_closed_ring(
    bvhs: Sequence[BVHTree],
    z: float,
    cy: float,
    nc: int,
    clearance: float,
    bridge_thighs: bool = False,
) -> list[Vector]:
    radii: list[float] = []
    angles: list[float] = [math.tau * i / nc for i in range(nc)]
    origin = Vector((0.0, cy, z))
    for a in angles:
        d = Vector((math.sin(a), -math.cos(a), 0.0))
        r = raycast_outer_radius(bvhs, origin, d, 0.26)
        radii.append(r if r > 0.02 else 0.095)

    if bridge_thighs and z < 0.875:
        pts_raw = [origin + Vector((math.sin(a), -math.cos(a), 0.0)) * r for a, r in zip(angles, radii)]
        front_peaks = [p.y for p in pts_raw if p.y < cy - 0.04 and 0.032 <= abs(p.x) <= 0.095]
        back_peaks = [p.y for p in pts_raw if p.y > cy + 0.04 and 0.032 <= abs(p.x) <= 0.095]
        f_min = min(front_peaks) if front_peaks else None
        b_max = max(back_peaks) if back_peaks else None
        for idx, a in enumerate(angles):
            p = pts_raw[idx]
            if abs(p.x) < 0.068:
                t = max(0.0, 1.0 - (abs(p.x) / 0.068) ** 2)
                if math.cos(a) > 0.45 and f_min is not None:
                    target_y = p.y * (1.0 - t) + (f_min + 0.002) * t
                    if target_y < p.y:
                        radii[idx] = max(radii[idx], (cy - target_y) / max(0.25, math.cos(a)))
                elif math.cos(a) < -0.45 and b_max is not None:
                    target_y = p.y * (1.0 - t) + (b_max - 0.002) * t
                    if target_y > p.y:
                        radii[idx] = max(radii[idx], (target_y - cy) / max(0.25, -math.cos(a)))

    smooth_r = list(radii)
    for _ in range(3):
        nxt = list(smooth_r)
        for i in range(nc):
            nxt[i] = 0.25 * smooth_r[(i - 1) % nc] + 0.50 * smooth_r[i] + 0.25 * smooth_r[(i + 1) % nc]
        smooth_r = nxt

    return [
        origin + Vector((math.sin(a), -math.cos(a), 0.0)) * (r + clearance)
        for a, r in zip(angles, smooth_r)
    ]


def build_fitted_belt(
    bm: bmesh.types.BMesh,
    top_bvh: BVHTree,
    z_bot: float = 0.924,
    z_top: float = 0.952,
    clearance: float = 0.0036,
    thick: float = 0.0028,
    buckle: bool = True,
) -> None:
    nc = 52
    nr = 4
    grid: list[list[Vector]] = []
    for ir in range(nr):
        z = z_bot + (z_top - z_bot) * (ir / (nr - 1))
        grid.append(sample_closed_ring([top_bvh], z, 0.002, nc, clearance, bridge_thighs=False))
    add_closed_shell(bm, grid, thick)
    if buckle:
        front_pt = grid[nr // 2][0]
        z_mid = 0.5 * (z_bot + z_top)
        build_box(bm, Vector((0.0, front_pt.y - 0.0022, z_mid)), (0.022, 0.006, (z_top - z_bot) * 1.15))


def build_fitted_miniskirt(
    bm: bmesh.types.BMesh,
    legs_bvh: BVHTree,
    top_bvh: BVHTree,
    z_top: float,
    z_bot: float,
    clearance: float,
    hem_ease: float,
    thick: float,
    trim_band: bool = False,
    pleats: int = 14,
    pleat_amp: float = 0.0012,
) -> None:
    nr = 16
    nc = 60
    grid: list[list[Vector]] = []
    bvhs = [legs_bvh, top_bvh]
    for ir in range(nr):
        vr = ir / (nr - 1)
        if trim_band and vr < 0.90:
            continue
        z = z_top + (z_bot - z_top) * vr
        cy = 0.002 + 0.005 * math.sin(vr * math.pi)
        extra = clearance + hem_ease * (vr ** 1.75) + (0.0016 if trim_band else 0.0)
        ring = sample_closed_ring(bvhs, z, cy, nc, extra, bridge_thighs=True)
        if pleat_amp > 0.0 and vr > 0.25:
            w = ((vr - 0.25) / 0.75) ** 1.3
            out_ring: list[Vector] = []
            for ic, p in enumerate(ring):
                a = math.tau * ic / nc
                ripple = pleat_amp * math.sin(a * pleats) * w
                rad = Vector((p.x, p.y - cy, 0.0))
                if rad.length > 1e-5:
                    out_ring.append(p + rad.normalized() * ripple)
                else:
                    out_ring.append(p)
            ring = out_ring
        grid.append(ring)
    if len(grid) >= 2:
        add_closed_shell(bm, grid, thick)


def smooth_region(obj: Object, z_min: float, z_max: float, passes: int = 2, factor: float = 0.35) -> None:
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    for _ in range(passes):
        next_pos: dict[int, Vector] = {}
        for v in bm.verts:
            if not (z_min <= v.co.z <= z_max):
                continue
            neighbors = [e.other_vert(v).co for e in v.link_edges if (z_min - 0.015) <= e.other_vert(v).co.z <= (z_max + 0.015)]
            if len(neighbors) < 3:
                continue
            avg = Vector((0.0, 0.0, 0.0))
            for n in neighbors:
                avg += n
            avg /= len(neighbors)
            next_pos[v.index] = v.co.lerp(avg, factor)
        for idx, co in next_pos.items():
            bm.verts[idx].co = co
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


def build_thigh_garter(bm: bmesh.types.BMesh, legs_bvh: BVHTree, side: float, z_bot: float, z_top: float, clearance: float = 0.0022, thick: float = 0.0020) -> None:
    nc = 28
    nr = 3
    cx = side * 0.072
    cy = 0.002
    grid: list[list[Vector]] = []
    for ir in range(nr):
        z = z_bot + (z_top - z_bot) * (ir / (nr - 1))
        origin = Vector((cx, cy, z))
        row: list[Vector] = []
        for ic in range(nc):
            a = math.tau * ic / nc
            d = Vector((math.sin(a), -math.cos(a), 0.0))
            r = raycast_outer_radius([legs_bvh], origin, d, 0.11)
            row.append(origin + d * ((r if r > 0.025 else 0.068) + clearance))
        grid.append(row)
    add_closed_shell(bm, grid, thick)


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
            r = r0 + (r1 - r0) * t + 0.002 * math.sin(t * math.pi) + flare * ((1.0 - t) ** 2)
            row: list[Vector] = []
            for i in range(segs):
                ang = math.radians((i / (segs - 1) - 0.5) * arc_deg)
                d = u * math.cos(ang) + v * math.sin(ang)
                ridge = 0.0025 * max(0.0, math.cos(ang)) ** 3
                row.append(c + d * (r + ridge))
            grid.append(row)
        add_shell_grid(bm, grid, thick)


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

    mat_cloth = make_material("cloth", (0.92, 0.92, 0.92), 0.0, 0.90)
    mat_leather = make_material("leather", (0.90, 0.88, 0.85), 0.0, 0.72)
    mat_mail = make_material("mail", (0.84, 0.86, 0.90), 0.48, 0.56)
    mat_plate = make_material("plate", (0.86, 0.88, 0.92), 0.56, 0.54)
    mat_trim = make_material("trim", (0.94, 0.88, 0.74), 0.70, 0.44)
    mat_under = make_material("under", (0.28, 0.28, 0.32), 0.0, 0.86)

    arm = def_arm
    all_torso_srcs = [mage_body, def_top, def_sleeves, def_leggings]
    hip_weight_srcs = [def_leggings, def_top]
    leg_weight_srcs = [def_leggings, def_boots]
    arm_weight_srcs = [def_sleeves, def_gloves]

    depsgraph = bpy.context.evaluated_depsgraph_get()
    top_bvh = BVHTree.FromObject(def_top, depsgraph)
    legs_bvh = BVHTree.FromObject(def_leggings, depsgraph)

    exported: list[Object] = []

    wl_base = duplicate_mesh(def_leggings, "Woven_Legs_Base", mat_cloth)
    inflate_mesh(wl_base, 0.0010)
    wl_obj = join_objects([wl_base], "Mage_Woven_Legs", arm)
    limb_uv(wl_obj, "leg", 4.0)
    exported.append(wl_obj)

    ll_base = duplicate_mesh(def_leggings, "Leather_Legs_Base", mat_leather)
    inflate_mesh(ll_base, 0.0010)
    ll_obj = join_objects([ll_base], "Mage_Leather_Legs", arm)
    limb_uv(ll_obj, "leg", 4.0)
    exported.append(ll_obj)
    lth_garters: list[Object] = []
    for side, sfx in ((1.0, "L"), (-1.0, "R")):
        bm = bmesh.new()
        build_thigh_garter(bm, legs_bvh, side, 0.715, 0.733, clearance=0.0020, thick=0.0020)
        g = create_object(f"Leather_Garter_{sfx}", bm, mat_leather, arm)
        transfer_weights(g, leg_weight_srcs, arm)
        lth_garters.append(g)
    exported.append(join_objects(lth_garters, "Mage_Leather_Legs_Trim", arm))

    ml_base = duplicate_mesh(def_leggings, "Mail_Legs_Base", mat_under)
    inflate_mesh(ml_base, 0.0010)
    ml_obj = join_objects([ml_base], "Mage_Mail_Legs", arm)
    limb_uv(ml_obj, "leg", 4.0)
    exported.append(ml_obj)
    ml_garters: list[Object] = []
    for side, sfx in ((1.0, "L"), (-1.0, "R")):
        bm = bmesh.new()
        build_thigh_garter(bm, legs_bvh, side, 0.712, 0.728, clearance=0.0020, thick=0.0018)
        g = create_object(f"Mail_Garter_{sfx}", bm, mat_plate, arm)
        transfer_weights(g, leg_weight_srcs, arm)
        ml_garters.append(g)
    exported.append(join_objects(ml_garters, "Mage_Mail_Legs_Armor", arm))

    pl_base = duplicate_mesh(def_leggings, "Plate_Legs_Base", mat_under)
    inflate_mesh(pl_base, 0.0010)
    pl_obj = join_objects([pl_base], "Mage_Plate_Legs", arm)
    limb_uv(pl_obj, "leg", 4.0)
    exported.append(pl_obj)
    pl_armors: list[Object] = []
    pl_trims: list[Object] = []
    for side, sfx in ((1.0, "L"), (-1.0, "R")):
        bm_a = bmesh.new()
        build_thigh_garter(bm_a, legs_bvh, side, 0.708, 0.728, clearance=0.0022, thick=0.0020)
        a = create_object(f"Plate_Garter_{sfx}", bm_a, mat_plate, arm)
        transfer_weights(a, leg_weight_srcs, arm)
        pl_armors.append(a)

        bm_t = bmesh.new()
        build_thigh_garter(bm_t, legs_bvh, side, 0.705, 0.712, clearance=0.0028, thick=0.0018)
        t = create_object(f"Plate_GarterTrim_{sfx}", bm_t, mat_trim, arm)
        transfer_weights(t, leg_weight_srcs, arm)
        pl_trims.append(t)
    exported.append(join_objects(pl_armors, "Mage_Plate_Legs_Armor", arm))
    exported.append(join_objects(pl_trims, "Mage_Plate_Legs_Trim", arm))

    exported.append(fit_hood(src_cowl, "Mage_Penitent_Cowl", mat_cloth, arm, [mage_body, def_top]))
    exported.append(fit_hood(src_hood, "Mage_Wayfarer_Hood", mat_leather, arm, [mage_body, def_top]))

    robe_top, robe_rim = make_fitted_bodice(def_top, "Robe_Top", mat_cloth, arm, offset=0.0018, strapless=False)
    bm_rsk = bmesh.new()
    build_fitted_miniskirt(bm_rsk, legs_bvh, top_bvh, 0.946, 0.755, clearance=0.0042, hem_ease=0.015, thick=0.0022, trim_band=False, pleats=16, pleat_amp=0.0014)
    robe_skirt = create_object("Robe_Skirt", bm_rsk, mat_cloth, arm)
    smooth_region(robe_skirt, 0.75, 0.94, passes=2, factor=0.35)
    transfer_weights(robe_skirt, hip_weight_srcs, arm)
    exported.append(join_objects([robe_top, robe_skirt], "Mage_Robe_Body", arm))

    bm_rt = bmesh.new()
    if len(robe_rim) >= 4:
        build_tube_along_path(bm_rt, robe_rim, radius=0.0022, extra_out=0.0008, closed=True)
    build_fitted_belt(bm_rt, top_bvh, 0.926, 0.950, clearance=0.0038, thick=0.0026, buckle=True)
    build_fitted_miniskirt(bm_rt, legs_bvh, top_bvh, 0.946, 0.755, clearance=0.0042, hem_ease=0.015, thick=0.0020, trim_band=True, pleats=16, pleat_amp=0.0014)
    robe_trim = create_object("Mage_Robe_Trim", bm_rt, mat_trim, arm)
    transfer_weights(robe_trim, all_torso_srcs, arm)
    exported.append(robe_trim)

    gala_top, gala_rim = make_fitted_bodice(def_top, "Gala_Top", mat_cloth, arm, offset=0.0018, strapless=True, plunge_dip=0.016)
    bm_gsk = bmesh.new()
    build_fitted_miniskirt(bm_gsk, legs_bvh, top_bvh, 0.946, 0.750, clearance=0.0042, hem_ease=0.016, thick=0.0022, trim_band=False, pleats=16, pleat_amp=0.0014)
    gala_skirt = create_object("Gala_Skirt", bm_gsk, mat_cloth, arm)
    smooth_region(gala_skirt, 0.74, 0.94, passes=2, factor=0.35)
    transfer_weights(gala_skirt, hip_weight_srcs, arm)
    exported.append(join_objects([gala_top, gala_skirt], "Mage_Robe_Gala_Body", arm))

    bm_rgt = bmesh.new()
    if len(gala_rim) >= 4:
        build_tube_along_path(bm_rgt, gala_rim, radius=0.0024, extra_out=0.0008, closed=True)
    build_fitted_belt(bm_rgt, top_bvh, 0.926, 0.950, clearance=0.0038, thick=0.0026, buckle=True)
    build_fitted_miniskirt(bm_rgt, legs_bvh, top_bvh, 0.946, 0.750, clearance=0.0042, hem_ease=0.016, thick=0.0020, trim_band=True, pleats=16, pleat_amp=0.0014)
    gala_trim = create_object("Mage_Robe_Gala_Trim", bm_rgt, mat_trim, arm)
    transfer_weights(gala_trim, all_torso_srcs, arm)
    exported.append(gala_trim)

    lth_top, lth_rim = make_fitted_bodice(def_top, "Leather_Top", mat_leather, arm, offset=0.0018, strapless=False)
    bm_lsk = bmesh.new()
    build_fitted_miniskirt(bm_lsk, legs_bvh, top_bvh, 0.946, 0.785, clearance=0.0042, hem_ease=0.010, thick=0.0022, trim_band=False, pleats=12, pleat_amp=0.0010)
    lth_skirt = create_object("Leather_Skirt", bm_lsk, mat_leather, arm)
    smooth_region(lth_skirt, 0.78, 0.94, passes=2, factor=0.35)
    transfer_weights(lth_skirt, hip_weight_srcs, arm)
    exported.append(join_objects([lth_top, lth_skirt], "Mage_Leather_Body", arm))

    bm_lt = bmesh.new()
    if len(lth_rim) >= 4:
        build_tube_along_path(bm_lt, lth_rim, radius=0.0022, extra_out=0.0008, closed=True)
    build_fitted_belt(bm_lt, top_bvh, 0.924, 0.952, clearance=0.0040, thick=0.0028, buckle=True)
    lth_trim = create_object("Mage_Leather_Trim", bm_lt, mat_leather, arm)
    transfer_weights(lth_trim, all_torso_srcs, arm)
    exported.append(lth_trim)

    lopen_top, lopen_rim = make_fitted_bodice(def_top, "Leather_Open_Top", mat_leather, arm, offset=0.0018, strapless=True, plunge_dip=0.020)
    bm_losk = bmesh.new()
    build_fitted_miniskirt(bm_losk, legs_bvh, top_bvh, 0.946, 0.785, clearance=0.0042, hem_ease=0.010, thick=0.0022, trim_band=False, pleats=12, pleat_amp=0.0010)
    lopen_skirt = create_object("Leather_Open_Skirt", bm_losk, mat_leather, arm)
    smooth_region(lopen_skirt, 0.78, 0.94, passes=2, factor=0.35)
    transfer_weights(lopen_skirt, hip_weight_srcs, arm)
    exported.append(join_objects([lopen_top, lopen_skirt], "Mage_Leather_Open_Body", arm))

    bm_lot = bmesh.new()
    if len(lopen_rim) >= 4:
        build_tube_along_path(bm_lot, lopen_rim, radius=0.0024, extra_out=0.0008, closed=True)
    build_fitted_belt(bm_lot, top_bvh, 0.924, 0.952, clearance=0.0040, thick=0.0028, buckle=True)
    lopen_trim = create_object("Mage_Leather_Open_Trim", bm_lot, mat_leather, arm)
    transfer_weights(lopen_trim, all_torso_srcs, arm)
    exported.append(lopen_trim)

    mail_top, mail_rim = make_fitted_bodice(def_top, "Mail_Top", mat_mail, arm, offset=0.0018, strapless=False)
    bm_msk = bmesh.new()
    build_fitted_miniskirt(bm_msk, legs_bvh, top_bvh, 0.946, 0.785, clearance=0.0042, hem_ease=0.010, thick=0.0022, trim_band=False, pleats=12, pleat_amp=0.0010)
    mail_skirt = create_object("Mail_Skirt", bm_msk, mat_cloth, arm)
    smooth_region(mail_skirt, 0.78, 0.94, passes=2, factor=0.35)
    transfer_weights(mail_skirt, hip_weight_srcs, arm)
    exported.append(join_objects([mail_top, mail_skirt], "Mage_Mail_Body", arm))

    bm_ma = bmesh.new()
    if len(mail_rim) >= 4:
        build_tube_along_path(bm_ma, mail_rim, radius=0.0024, extra_out=0.0009, closed=True)
    build_fitted_miniskirt(bm_ma, legs_bvh, top_bvh, 0.946, 0.785, clearance=0.0042, hem_ease=0.010, thick=0.0018, trim_band=True, pleats=12, pleat_amp=0.0010)
    mail_armor = create_object("Mage_Mail_Armor", bm_ma, mat_plate, arm)
    transfer_weights(mail_armor, all_torso_srcs, arm)
    exported.append(mail_armor)

    bm_mt = bmesh.new()
    build_fitted_belt(bm_mt, top_bvh, 0.924, 0.952, clearance=0.0040, thick=0.0028, buckle=True)
    mail_trim = create_object("Mage_Mail_Trim", bm_mt, mat_leather, arm)
    transfer_weights(mail_trim, all_torso_srcs, arm)
    exported.append(mail_trim)

    plate_under, _ = make_fitted_bodice(def_top, "Mage_Plate_Under", mat_under, arm, offset=0.0008, strapless=False, z_clip_max=1.06)
    exported.append(plate_under)

    plate_cuirass, plate_rim = make_fitted_bodice(def_top, "Mage_Plate_Armor", mat_plate, arm, offset=0.0022, strapless=False)
    exported.append(plate_cuirass)

    bm_psk = bmesh.new()
    build_fitted_miniskirt(bm_psk, legs_bvh, top_bvh, 0.946, 0.785, clearance=0.0042, hem_ease=0.010, thick=0.0022, trim_band=False, pleats=14, pleat_amp=0.0012)
    plate_skirt = create_object("Mage_Plate_Skirt", bm_psk, mat_cloth, arm)
    smooth_region(plate_skirt, 0.78, 0.94, passes=2, factor=0.35)
    transfer_weights(plate_skirt, hip_weight_srcs, arm)
    exported.append(plate_skirt)

    bm_pt = bmesh.new()
    if len(plate_rim) >= 4:
        build_tube_along_path(bm_pt, plate_rim, radius=0.0024, extra_out=0.0009, closed=True)
    build_fitted_belt(bm_pt, top_bvh, 0.925, 0.951, clearance=0.0044, thick=0.0028, buckle=True)
    build_fitted_miniskirt(bm_pt, legs_bvh, top_bvh, 0.946, 0.785, clearance=0.0042, hem_ease=0.010, thick=0.0020, trim_band=True, pleats=14, pleat_amp=0.0012)
    plate_trim = create_object("Mage_Plate_Trim", bm_pt, mat_trim, arm)
    transfer_weights(plate_trim, all_torso_srcs, arm)
    exported.append(plate_trim)

    royal_under, _ = make_fitted_bodice(def_top, "Mage_Plate_Royal_Under", mat_under, arm, offset=0.0008, strapless=False, z_clip_max=1.06)
    exported.append(royal_under)

    royal_cuirass, royal_rim = make_fitted_bodice(def_top, "Mage_Plate_Royal_Armor", mat_plate, arm, offset=0.0022, strapless=True, plunge_dip=0.018)
    exported.append(royal_cuirass)

    bm_rpsk = bmesh.new()
    build_fitted_miniskirt(bm_rpsk, legs_bvh, top_bvh, 0.946, 0.785, clearance=0.0042, hem_ease=0.011, thick=0.0022, trim_band=False, pleats=16, pleat_amp=0.0013)
    royal_skirt = create_object("Mage_Plate_Royal_Skirt", bm_rpsk, mat_cloth, arm)
    smooth_region(royal_skirt, 0.78, 0.94, passes=2, factor=0.35)
    transfer_weights(royal_skirt, hip_weight_srcs, arm)
    exported.append(royal_skirt)

    bm_rpt = bmesh.new()
    if len(royal_rim) >= 4:
        build_tube_along_path(bm_rpt, royal_rim, radius=0.0025, extra_out=0.0009, closed=True)
    build_fitted_belt(bm_rpt, top_bvh, 0.925, 0.951, clearance=0.0044, thick=0.0028, buckle=True)
    build_fitted_miniskirt(bm_rpt, legs_bvh, top_bvh, 0.946, 0.785, clearance=0.0042, hem_ease=0.011, thick=0.0020, trim_band=True, pleats=16, pleat_amp=0.0013)
    royal_trim = create_object("Mage_Plate_Royal_Trim", bm_rpt, mat_trim, arm)
    transfer_weights(royal_trim, all_torso_srcs, arm)
    exported.append(royal_trim)

    def arm_pair(name_base: str, base_mat: Material, mode: str) -> None:
        sl = duplicate_mesh(def_sleeves, f"{name_base}_Sl", base_mat)
        gl = duplicate_mesh(def_gloves, f"{name_base}_Gl", base_mat)
        inflate_mesh(sl, 0.0012)
        inflate_mesh(gl, 0.0012)
        if mode == "woven":
            base = join_objects([sl, gl], "Mage_Woven_Hands", arm)
            limb_uv(base, "arm", 4.0)
            exported.append(base)
            cuffs: list[Object] = []
            for side, sfx in ((1.0, "L"), (-1.0, "R")):
                bm = bmesh.new()
                build_limb_cuff(bm, Vector((side * 0.415, 0.019, 1.022)), Vector((side * 0.468, 0.018, 0.992)), 0.021, 0.023, 0.0022, segs=14, flare=0.0015)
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
                build_limb_cuff(bm, Vector((side * 0.355, 0.020, 1.060)), Vector((side * 0.468, 0.018, 0.992)), 0.023, 0.020, 0.0024, segs=14)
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
                build_limb_cuff(bm, Vector((side * 0.350, 0.020, 1.064)), Vector((side * 0.468, 0.018, 0.992)), 0.024, 0.021, 0.0024, segs=14)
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
                build_limb_cuff(bm_v, Vector((side * 0.340, 0.020, 1.070)), Vector((side * 0.470, 0.018, 0.991)), 0.024, 0.021, 0.0026, segs=14, flare=0.0015)
                v = create_object(f"Plate_Vam_{sfx}", bm_v, mat_plate, arm)
                transfer_weights(v, arm_weight_srcs, arm)
                armors.append(v)

                bm_t = bmesh.new()
                build_limb_cuff(bm_t, Vector((side * 0.450, 0.018, 1.002)), Vector((side * 0.472, 0.018, 0.990)), 0.023, 0.023, 0.0022, segs=14)
                t = create_object(f"Plate_CuffTrim_{sfx}", bm_t, mat_trim, arm)
                transfer_weights(t, arm_weight_srcs, arm)
                trims.append(t)
            exported.append(join_objects(armors, "Mage_Plate_Hands_Armor", arm))
            exported.append(join_objects(trims, "Mage_Plate_Hands_Trim", arm))

    arm_pair("Woven", mat_cloth, "woven")
    arm_pair("Leather", mat_leather, "leather")
    arm_pair("Mail", mat_under, "mail")
    arm_pair("Plate", mat_under, "plate")

    wb_base = duplicate_mesh(def_boots, "Woven_Boots_Base", mat_cloth)
    inflate_mesh(wb_base, 0.0012)
    wb_obj = join_objects([wb_base], "Mage_Woven_Boots", arm)
    limb_uv(wb_obj, "leg", 4.0)
    exported.append(wb_obj)
    wb_cuffs: list[Object] = []
    for side, sfx in ((1.0, "L"), (-1.0, "R")):
        bm = bmesh.new()
        build_limb_cuff(bm, Vector((side * 0.061, 0.010, 0.462)), Vector((side * 0.060, 0.014, 0.415)), 0.047, 0.044, 0.0024, segs=14, flare=0.0015)
        c = create_object(f"Woven_BootCuff_{sfx}", bm, mat_trim, arm)
        transfer_weights(c, leg_weight_srcs, arm)
        wb_cuffs.append(c)
    exported.append(join_objects(wb_cuffs, "Mage_Woven_Boots_Trim", arm))

    lb_base = duplicate_mesh(def_boots, "Leather_Boots_Base", mat_leather)
    inflate_mesh(lb_base, 0.0012)
    lb_obj = join_objects([lb_base], "Mage_Leather_Boots", arm)
    limb_uv(lb_obj, "leg", 4.0)
    exported.append(lb_obj)
    lb_cuffs: list[Object] = []
    for side, sfx in ((1.0, "L"), (-1.0, "R")):
        bm = bmesh.new()
        build_limb_cuff(bm, Vector((side * 0.061, 0.010, 0.466)), Vector((side * 0.059, 0.015, 0.408)), 0.048, 0.044, 0.0026, segs=14, flare=0.0018)
        build_limb_cuff(bm, Vector((side * 0.054, 0.024, 0.145)), Vector((side * 0.054, 0.024, 0.122)), 0.027, 0.026, 0.0022, segs=14)
        c = create_object(f"Leather_BootCuff_{sfx}", bm, mat_leather, arm)
        transfer_weights(c, leg_weight_srcs, arm)
        lb_cuffs.append(c)
    exported.append(join_objects(lb_cuffs, "Mage_Leather_Boots_Trim", arm))

    mb_base = duplicate_mesh(def_boots, "Mail_Boots_Base", mat_under)
    inflate_mesh(mb_base, 0.0012)
    mb_obj = join_objects([mb_base], "Mage_Mail_Boots", arm)
    limb_uv(mb_obj, "leg", 4.0)
    exported.append(mb_obj)
    mb_armors: list[Object] = []
    for side, sfx in ((1.0, "L"), (-1.0, "R")):
        bm = bmesh.new()
        build_limb_cuff(bm, Vector((side * 0.061, 0.010, 0.456)), Vector((side * 0.054, 0.024, 0.125)), 0.047, 0.028, 0.0026, segs=14, arc_deg=175.0)
        s = create_object(f"Mail_Shin_{sfx}", bm, mat_plate, arm)
        transfer_weights(s, leg_weight_srcs, arm)
        mb_armors.append(s)
    exported.append(join_objects(mb_armors, "Mage_Mail_Boots_Armor", arm))

    pb_base = duplicate_mesh(def_boots, "Plate_Boots_Base", mat_under)
    inflate_mesh(pb_base, 0.0012)
    pb_obj = join_objects([pb_base], "Mage_Plate_Boots", arm)
    limb_uv(pb_obj, "leg", 4.0)
    exported.append(pb_obj)
    pb_armors: list[Object] = []
    pb_trims: list[Object] = []
    for side, sfx in ((1.0, "L"), (-1.0, "R")):
        bm_g = bmesh.new()
        build_limb_cuff(bm_g, Vector((side * 0.061, 0.010, 0.464)), Vector((side * 0.054, 0.024, 0.105)), 0.048, 0.029, 0.0028, segs=14, arc_deg=210.0, flare=0.0015)
        g = create_object(f"Plate_Greave_{sfx}", bm_g, mat_plate, arm)
        transfer_weights(g, leg_weight_srcs, arm)
        pb_armors.append(g)

        bm_s = bmesh.new()
        build_limb_cuff(bm_s, Vector((side * 0.053, 0.006, 0.068)), Vector((side * 0.054, -0.098, 0.024)), 0.029, 0.025, 0.0028, segs=10, arc_deg=210.0, front_dir=Vector((0.0, 0.0, 1.0)))
        s = create_object(f"Plate_Sabaton_{sfx}", bm_s, mat_plate, arm)
        transfer_weights(s, leg_weight_srcs, arm)
        pb_armors.append(s)

        bm_t = bmesh.new()
        build_limb_cuff(bm_t, Vector((side * 0.061, 0.010, 0.466)), Vector((side * 0.061, 0.011, 0.448)), 0.051, 0.050, 0.0022, segs=14, arc_deg=210.0)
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
