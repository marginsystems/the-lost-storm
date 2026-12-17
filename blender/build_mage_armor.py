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


def box_uv(obj: Object, scale: float = 2.4) -> None:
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
    if offset == 0.0:
        return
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
    valid = [o for o in objs if o is not None and len(o.data.vertices) > 0]
    if len(valid) == 1:
        valid[0].name = name
        valid[0].data.name = name
        valid[0].parent = arm
        for m in list(valid[0].modifiers):
            if m.type == "ARMATURE":
                m.object = arm
        return valid[0]
    bpy.ops.object.select_all(action="DESELECT")
    for o in valid:
        o.select_set(True)
    bpy.context.view_layer.objects.active = valid[0]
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


def connected_components(bm: bmesh.types.BMesh) -> list[list[bmesh.types.BMVert]]:
    visited: set[int] = set()
    comps: list[list[bmesh.types.BMVert]] = []
    for v in bm.verts:
        if v.index in visited:
            continue
        stack = [v]
        comp: list[bmesh.types.BMVert] = []
        while stack:
            cur = stack.pop()
            if cur.index in visited:
                continue
            visited.add(cur.index)
            comp.append(cur)
            for e in cur.link_edges:
                ov = e.other_vert(cur)
                if ov.index not in visited:
                    stack.append(ov)
        comps.append(comp)
    return comps


def ensure_outward_leg_normals(bm: bmesh.types.BMesh) -> None:
    bm.normal_update()
    for f in bm.faces:
        c = f.calc_center_median()
        if c.z < 0.095 or c.z > 0.72:
            continue
        side = 1.0 if c.x >= 0.0 else -1.0
        rad = Vector((c.x - side * 0.064, c.y - 0.010, 0.0))
        if rad.length > 0.008 and f.normal.dot(rad) < -0.15:
            f.normal_flip()
    bm.normal_update()


def ensure_outward_arm_normals(bm: bmesh.types.BMesh) -> None:
    bm.normal_update()
    for f in bm.faces:
        c = f.calc_center_median()
        ax = abs(c.x)
        if ax < 0.145 or ax > 0.455:
            continue
        cz = 1.190 - (ax - 0.160) * 0.68
        rad = Vector((0.0, c.y - 0.022, c.z - cz))
        if rad.length > 0.006 and f.normal.dot(rad) < -0.15:
            f.normal_flip()
    bm.normal_update()


def slice_z_band(
    src: Object,
    name: str,
    mat: Material,
    arm: Object,
    z_min: float | None = None,
    z_max: float | None = None,
    offset: float = 0.0,
    x_side: float = 0.0,
    z_fn_min=None,
    z_fn_max=None,
) -> Object:
    obj = duplicate_mesh(src, name, mat)
    obj.parent = arm
    for m in list(obj.modifiers):
        if m.type == "ARMATURE":
            m.object = arm
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    if z_fn_min is not None:
        for v in bm.verts:
            v.co.z -= z_fn_min(v.co)
        geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0.0, 0.0, 0.0), plane_no=(0.0, 0.0, 1.0), clear_inner=True)
        for v in bm.verts:
            v.co.z += z_fn_min(v.co)
    elif z_min is not None:
        geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0.0, 0.0, z_min), plane_no=(0.0, 0.0, 1.0), clear_inner=True)
    if z_fn_max is not None:
        for v in bm.verts:
            v.co.z -= z_fn_max(v.co)
        geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0.0, 0.0, 0.0), plane_no=(0.0, 0.0, 1.0), clear_outer=True)
        for v in bm.verts:
            v.co.z += z_fn_max(v.co)
    elif z_max is not None:
        geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0.0, 0.0, z_max), plane_no=(0.0, 0.0, 1.0), clear_outer=True)
    if x_side > 0.0:
        geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0.0, 0.0, 0.0), plane_no=(1.0, 0.0, 0.0), clear_inner=True)
    elif x_side < 0.0:
        geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0.0, 0.0, 0.0), plane_no=(1.0, 0.0, 0.0), clear_outer=True)
    bm.normal_update()
    if offset != 0.0:
        for v in bm.verts:
            v.co += v.normal * offset
        bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()
    smooth_shade(obj)
    return obj


def slice_abs_x_band(
    src: Object,
    name: str,
    mat: Material,
    arm: Object,
    x_min: float | None = None,
    x_max: float | None = None,
    offset: float = 0.0,
) -> Object:
    parts: list[Object] = []
    for side, sfx in ((1.0, "L"), (-1.0, "R")):
        obj = duplicate_mesh(src, f"{name}_{sfx}", mat)
        obj.parent = arm
        for m in list(obj.modifiers):
            if m.type == "ARMATURE":
                m.object = arm
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
        if side > 0.0:
            bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0.0, 0.0, 0.0), plane_no=(1.0, 0.0, 0.0), clear_inner=True)
            if x_min is not None:
                geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
                bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(x_min, 0.0, 0.0), plane_no=(1.0, 0.0, 0.0), clear_inner=True)
            if x_max is not None:
                geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
                bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(x_max, 0.0, 0.0), plane_no=(1.0, 0.0, 0.0), clear_outer=True)
        else:
            bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0.0, 0.0, 0.0), plane_no=(1.0, 0.0, 0.0), clear_outer=True)
            if x_min is not None:
                geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
                bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(-x_min, 0.0, 0.0), plane_no=(1.0, 0.0, 0.0), clear_outer=True)
            if x_max is not None:
                geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
                bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(-x_max, 0.0, 0.0), plane_no=(1.0, 0.0, 0.0), clear_inner=True)
        bm.normal_update()
        if offset != 0.0:
            for v in bm.verts:
                v.co += v.normal * offset
            bm.normal_update()
        bm.to_mesh(obj.data)
        bm.free()
        smooth_shade(obj)
        parts.append(obj)
    return join_objects(parts, name, arm)


def transfer_normals(target: Object, source: Object) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    target.select_set(True)
    bpy.context.view_layer.objects.active = target
    mod = target.modifiers.new("NormalTransfer", "DATA_TRANSFER")
    mod.object = source
    mod.use_loop_data = True
    mod.data_types_loops = {"CUSTOM_NORMAL"}
    mod.loop_mapping = "POLYINTERP_LNORPROJ"
    bpy.ops.object.modifier_apply(modifier=mod.name)


def zip_boundary_loops(
    bm: bmesh.types.BMesh,
    loop_a: list[bmesh.types.BMVert],
    loop_b: list[bmesh.types.BMVert],
    angle_fn,
    flip_winding: bool = False,
) -> list[bmesh.types.BMEdge]:
    sa = sorted(loop_a, key=angle_fn)
    sb = sorted(loop_b, key=angle_fn)
    na = len(sa)
    nb = len(sb)
    if na < 3 or nb < 3:
        return []
    ang_a = [angle_fn(v) for v in sa]
    ang_b = [angle_fn(v) for v in sb]
    best_shift = min(range(nb), key=lambda k: abs(ang_b[k] - ang_a[0]))
    sb = sb[best_shift:] + sb[:best_shift]
    ang_b = ang_b[best_shift:] + ang_b[:best_shift]

    def unwrap(vals: list[float]) -> list[float]:
        out = [vals[0]]
        for x in vals[1:]:
            while x < out[-1]:
                x += math.tau
            out.append(x)
        return out

    ua = unwrap(ang_a)
    ub = unwrap(ang_b)
    while ub[0] < ua[0] - math.pi:
        ub = [x + math.tau for x in ub]
    while ub[0] > ua[0] + math.pi:
        ub = [x - math.tau for x in ub]

    ia = 0
    ib = 0
    new_faces: list[bmesh.types.BMFace] = []
    while ia < na or ib < nb:
        va0 = sa[ia % na]
        vb0 = sb[ib % nb]
        next_a = ua[ia + 1] if ia + 1 < na else ua[0] + math.tau
        next_b = ub[ib + 1] if ib + 1 < nb else ub[0] + math.tau
        if ib >= nb or (ia < na and next_a <= next_b):
            va1 = sa[(ia + 1) % na]
            tri = (va0, va1, vb0) if not flip_winding else (va0, vb0, va1)
            ia += 1
        else:
            vb1 = sb[(ib + 1) % nb]
            tri = (va0, vb1, vb0) if not flip_winding else (va0, vb0, vb1)
            ib += 1
        try:
            new_faces.append(bm.faces.new(tri))
        except ValueError:
            pass
    a_set = set(sa)
    b_set = set(sb)
    return [
        e for f in new_faces for e in f.edges
        if (e.verts[0] in a_set and e.verts[1] in b_set) or (e.verts[1] in a_set and e.verts[0] in b_set)
    ]


def build_seamless_leg_template(def_leggings: Object, def_boots: Object, mat: Material, arm: Object) -> Object:
    z_hi = 0.508
    z_lo = 0.422
    upper = slice_z_band(def_leggings, "FullLeg_Upper", mat, arm, z_min=z_hi, z_max=None, offset=0.0)
    lower = slice_z_band(def_boots, "FullLeg_Lower", mat, arm, z_min=None, z_max=z_lo, offset=0.0)
    joined = join_objects([upper, lower], "Seamless_Leg_Template", arm)

    bm = bmesh.new()
    bm.from_mesh(joined.data)
    all_bridge_edges: list[bmesh.types.BMEdge] = []
    for side in (1.0, -1.0):
        u_verts = [
            v for v in bm.verts
            if v.co.x * side > 0.0 and z_hi - 0.010 <= v.co.z <= z_hi + 0.010 and any(e.is_boundary for e in v.link_edges)
        ]
        l_verts = [
            v for v in bm.verts
            if v.co.x * side > 0.0 and z_lo - 0.010 <= v.co.z <= z_lo + 0.010 and any(e.is_boundary for e in v.link_edges)
        ]
        if len(u_verts) >= 4 and len(l_verts) >= 4:
            cx = sum(v.co.x for v in l_verts) / len(l_verts)
            cy = sum(v.co.y for v in l_verts) / len(l_verts)
            all_bridge_edges.extend(zip_boundary_loops(bm, l_verts, u_verts, lambda v, cx=cx, cy=cy: math.atan2(v.co.y - cy, v.co.x - cx), flip_winding=False))
    if all_bridge_edges:
        bmesh.ops.subdivide_edges(bm, edges=list(set(all_bridge_edges)), cuts=4, use_grid_fill=True)
    ensure_outward_leg_normals(bm)
    bm.to_mesh(joined.data)
    bm.free()

    smooth_region(joined, z_lo + 0.004, z_hi - 0.004, passes=3, factor=0.45)
    bm_fin = bmesh.new()
    bm_fin.from_mesh(joined.data)
    ensure_outward_leg_normals(bm_fin)
    bm_fin.to_mesh(joined.data)
    bm_fin.free()
    transfer_weights(joined, [def_leggings, def_boots], arm)
    limb_uv(joined, "leg", 4.0)
    smooth_shade(joined)
    return joined


def build_seamless_arm_template(mage_body: Object, def_sleeves: Object, mat: Material, arm: Object) -> Object:
    clean = duplicate_mesh(def_sleeves, "Bare_Arm_Clean", mat)
    bm_s = bmesh.new()
    bm_s.from_mesh(clean.data)
    comps = connected_components(bm_s)
    drop_verts: list[bmesh.types.BMVert] = []
    for c in comps:
        if len(c) < 100:
            drop_verts.extend(c)
    if drop_verts:
        bmesh.ops.delete(bm_s, geom=drop_verts, context="VERTS")
    bm_s.normal_update()
    bm_s.to_mesh(clean.data)
    bm_s.free()

    stub = duplicate_mesh(mage_body, "Body_Arm_Stub", mat)
    bm_st = bmesh.new()
    bm_st.from_mesh(stub.data)
    keep_stub: set[int] = set()
    for v in bm_st.verts:
        if abs(v.co.x) > 0.125 and v.co.z < 1.265:
            keep_stub.add(v.index)
    drop_st = [v for v in bm_st.verts if v.index not in keep_stub]
    if drop_st:
        bmesh.ops.delete(bm_st, geom=drop_st, context="VERTS")
    bm_st.normal_update()
    bm_st.to_mesh(stub.data)
    bm_st.free()

    joined = join_objects([clean, stub], "Seamless_Arm_Template", arm)
    bm = bmesh.new()
    bm.from_mesh(joined.data)
    comps_j = connected_components(bm)
    all_bridge_edges: list[bmesh.types.BMEdge] = []
    for side in (1.0, -1.0):
        side_comps = [c for c in comps_j if sum(v.co.x for v in c) * side > 0.0]
        arm_comp = next((c for c in side_comps if max(v.co.x * side for v in c) > 0.30), None)
        stub_comp = next((c for c in side_comps if max(v.co.x * side for v in c) < 0.22 and len(c) >= 12), None)
        if arm_comp is None or stub_comp is None:
            continue
        b_verts = [v for v in stub_comp if v.co.x * side > 0.142 and any(e.is_boundary for e in v.link_edges)]
        s_verts = [v for v in arm_comp if v.co.x * side < 0.210 and any(e.is_boundary for e in v.link_edges)]
        if len(b_verts) >= 4 and len(s_verts) >= 4:
            cy = sum(v.co.y for v in s_verts) / len(s_verts)
            cz = sum(v.co.z for v in s_verts) / len(s_verts)
            all_bridge_edges.extend(zip_boundary_loops(bm, b_verts, s_verts, lambda v, cy=cy, cz=cz: math.atan2(v.co.z - cz, v.co.y - cy), flip_winding=(side < 0.0)))
    if all_bridge_edges:
        bmesh.ops.subdivide_edges(bm, edges=list(set(all_bridge_edges)), cuts=3, use_grid_fill=True)
    ensure_outward_arm_normals(bm)
    bm.to_mesh(joined.data)
    bm.free()

    bm3 = bmesh.new()
    bm3.from_mesh(joined.data)
    bm3.verts.ensure_lookup_table()
    for _ in range(2):
        next_pos: dict[int, Vector] = {}
        for v in bm3.verts:
            if not (0.165 <= abs(v.co.x) <= 0.205):
                continue
            neighbors = [e.other_vert(v).co for e in v.link_edges]
            if len(neighbors) < 3:
                continue
            avg = Vector((0.0, 0.0, 0.0))
            for n in neighbors:
                avg += n
            avg /= len(neighbors)
            next_pos[v.index] = v.co.lerp(avg, 0.35)
        for idx, co in next_pos.items():
            bm3.verts[idx].co = co
    ensure_outward_arm_normals(bm3)
    bm3.to_mesh(joined.data)
    bm3.free()

    out = slice_abs_x_band(joined, "Seamless_Arm_Trimmed", mat, arm, x_min=0.145, x_max=None, offset=0.0)
    limb_uv(out, "arm", 4.0)
    transfer_normals(out, joined)
    transfer_weights(out, [mage_body, def_sleeves], arm)
    smooth_shade(out)
    bpy.data.objects.remove(joined, do_unlink=True)
    return out


def raycast_outer_radius(bvhs: Sequence[BVHTree], origin: Vector, direction: Vector, max_dist: float = 0.28) -> float:
    best = 0.0
    for bvh in bvhs:
        for dz in (-0.003, 0.0, 0.003):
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


def make_slim_torso_template(def_top: Object, legs_bvh: BVHTree, mat: Material, arm: Object) -> tuple[Object, Object]:
    full = duplicate_mesh(def_top, "Slim_Top_Template", mat)
    full.parent = arm
    for m in list(full.modifiers):
        if m.type == "ARMATURE":
            m.object = arm

    bm = bmesh.new()
    bm.from_mesh(full.data)
    comps = connected_components(bm)
    main_drop: list[bmesh.types.BMVert] = []
    trim_keep_indices: set[int] = set()
    for c in comps:
        if len(c) < 100:
            main_drop.extend(c)
            for v in c:
                trim_keep_indices.add(v.index)

    trim_obj = duplicate_mesh(def_top, "Keyhole_Piping_Template", mat)
    bm_tr = bmesh.new()
    bm_tr.from_mesh(trim_obj.data)
    bm_tr.verts.ensure_lookup_table()
    drop_tr = [v for v in bm_tr.verts if v.index not in trim_keep_indices]
    if drop_tr:
        bmesh.ops.delete(bm_tr, geom=drop_tr, context="VERTS")
    bmesh.ops.recalc_face_normals(bm_tr, faces=bm_tr.faces)
    bm_tr.to_mesh(trim_obj.data)
    bm_tr.free()

    if main_drop:
        bmesh.ops.delete(bm, geom=main_drop, context="VERTS")

    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0012)

    for v in bm.verts:
        if v.co.z < 1.015:
            w = max(0.0, min(1.0, (1.015 - v.co.z) / 0.075))
            w = w * w * (3.0 - 2.0 * w)
            cy = 0.002
            origin = Vector((0.0, cy, v.co.z))
            rad = Vector((v.co.x, v.co.y - cy, 0.0))
            r_cur = rad.length
            if r_cur > 1e-4:
                d = rad / r_cur
                r_leg = raycast_outer_radius([legs_bvh], origin, d, 0.22)
                if r_leg > 0.035:
                    target_r = r_leg + 0.0010
                    if r_cur > target_r:
                        new_r = r_cur * (1.0 - w) + target_r * w
                        v.co.x = d.x * new_r
                        v.co.y = cy + d.y * new_r
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(full.data)
    bm.free()
    smooth_shade(full)
    smooth_shade(trim_obj)
    return full, trim_obj


def sweetheart_cut_z(co: Vector, dip: float = 0.016) -> float:
    if co.y < 0.0:
        cup = 0.014 * math.exp(-((abs(co.x) - 0.056) / 0.032) ** 2)
        cleavage = dip * math.exp(-((co.x / 0.028) ** 2))
        return 1.178 + cup - cleavage
    return 1.164 - 0.014 * max(0.0, min(1.0, co.y / 0.068))


def crop_bottom_z(co: Vector, base_z: float = 1.046, v_dip: float = 0.012) -> float:
    if co.y < 0.0:
        return base_z - v_dip * math.exp(-((co.x / 0.042) ** 2))
    return base_z + 0.004


def knee_boot_v_z(co: Vector, base_z: float = 0.478) -> float:
    if co.y < 0.0:
        cx = 0.062 if co.x >= 0.0 else -0.062
        dx = abs(co.x - cx)
        return base_z + 0.012 * math.exp(-((dx / 0.026) ** 2))
    return base_z - 0.006


def make_fitted_bodice(
    slim_top: Object,
    name: str,
    mat: Material,
    arm: Object,
    offset: float = 0.0008,
    strapless: bool = False,
    plunge_dip: float = 0.016,
    crop_z: float | None = None,
    crop_v_dip: float = 0.012,
    z_clip_max: float | None = None,
) -> Object:
    z_fn_max = (lambda co: sweetheart_cut_z(co, plunge_dip)) if strapless else None
    z_fn_min = (lambda co: crop_bottom_z(co, crop_z, crop_v_dip)) if crop_z is not None else None
    obj = slice_z_band(
        slim_top,
        name,
        mat,
        arm,
        z_min=None if crop_z is not None else 0.930,
        z_max=None if strapless else z_clip_max,
        offset=offset,
        z_fn_min=z_fn_min,
        z_fn_max=z_fn_max,
    )
    box_uv(obj, 3.0)
    return obj


def make_bodice_edge_band(
    slim_top: Object,
    name: str,
    mat: Material,
    arm: Object,
    z_fn,
    band_h: float = 0.0045,
    below: bool = True,
    offset: float = 0.0012,
) -> Object:
    fn_lo = (lambda co: z_fn(co) - band_h) if below else (lambda co: z_fn(co))
    fn_hi = (lambda co: z_fn(co)) if below else (lambda co: z_fn(co) + band_h)
    obj = slice_z_band(slim_top, name, mat, arm, offset=offset, z_fn_min=fn_lo, z_fn_max=fn_hi)
    box_uv(obj, 3.0)
    return obj


def make_bare_midriff(slim_top: Object, name: str, mat_skin: Material, arm: Object, top_z: float) -> Object:
    return slice_z_band(slim_top, name, mat_skin, arm, z_min=0.928, z_max=top_z + 0.010, offset=0.0003)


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
        r = raycast_outer_radius(bvhs, origin, d, 0.24)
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
                    target_y = p.y * (1.0 - t) + (f_min + 0.001) * t
                    if target_y < p.y:
                        radii[idx] = max(radii[idx], (cy - target_y) / max(0.25, math.cos(a)))
                elif math.cos(a) < -0.45 and b_max is not None:
                    target_y = p.y * (1.0 - t) + (b_max - 0.001) * t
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


def build_slim_waistband(
    bm: bmesh.types.BMesh,
    legs_bvh: BVHTree,
    z_bot: float = 0.927,
    z_top: float = 0.942,
    clearance: float = 0.0034,
    thick: float = 0.0015,
    clasp: bool = True,
) -> None:
    nc = 52
    nr = 3
    grid: list[list[Vector]] = []
    for ir in range(nr):
        z = z_bot + (z_top - z_bot) * (ir / (nr - 1))
        grid.append(sample_closed_ring([legs_bvh], z, 0.002, nc, clearance, bridge_thighs=False))
    add_closed_shell(bm, grid, thick)
    if clasp:
        front_pt = grid[1][0]
        z_mid = 0.5 * (z_bot + z_top)
        build_box(bm, Vector((0.0, front_pt.y - 0.0012, z_mid)), (0.014, 0.0032, (z_top - z_bot) * 1.05))


def build_sexy_miniskirt(
    bm: bmesh.types.BMesh,
    legs_bvh: BVHTree,
    z_top: float,
    z_bot: float,
    style: str = "pleated",
    trim_band: bool = False,
    pleats: int = 16,
    pleat_amp: float = 0.0052,
    hem_ease: float = 0.018,
) -> None:
    nr = 16
    nc = 72 if style == "pleated" else 60
    thick = 0.0012 if not trim_band else 0.0011
    clearance = 0.0024
    grid: list[list[Vector]] = []
    for ir in range(nr):
        vr = ir / (nr - 1)
        if trim_band and vr < 0.92:
            continue
        z_base = z_top + (z_bot - z_top) * vr
        cy = 0.002 + 0.004 * math.sin(vr * math.pi)
        flare_exp = 1.45 if style == "pleated" else 1.80
        extra = clearance + hem_ease * (vr ** flare_exp) + (0.0009 if trim_band else 0.0)
        ring = sample_closed_ring([legs_bvh], z_base, cy, nc, extra, bridge_thighs=True)
        out_ring: list[Vector] = []
        for ic, p in enumerate(ring):
            a = math.tau * ic / nc
            rad = Vector((p.x, p.y - cy, 0.0))
            rad_dir = rad.normalized() if rad.length > 1e-5 else Vector((0.0, -1.0, 0.0))
            pt = p.copy()
            if style == "pleated" and vr > 0.18:
                w = ((vr - 0.18) / 0.82) ** 1.15
                knife = math.sin(a * pleats) + 0.25 * math.sin(a * pleats * 2.0)
                pt += rad_dir * (pleat_amp * knife * w)
                back_dip = -0.009 * max(0.0, -math.cos(a)) * (vr ** 1.4)
                pt.z += back_dip
            elif style == "bodycon":
                side_lift = 0.011 * (abs(math.sin(a)) ** 2.6) * (vr ** 1.6)
                back_dip = -0.008 * max(0.0, -math.cos(a)) * (vr ** 1.4)
                pt.z += side_lift + back_dip
            out_ring.append(pt)
        grid.append(out_ring)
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
    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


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
    box_uv(hood, 3.0)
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

    mat_cloth = make_material("cloth", (0.94, 0.94, 0.94), 0.0, 0.88)
    mat_leather = make_material("leather", (0.92, 0.90, 0.88), 0.0, 0.62)
    mat_mail = make_material("mail", (0.86, 0.88, 0.92), 0.36, 0.56)
    mat_plate = make_material("plate", (0.88, 0.90, 0.94), 0.44, 0.50)
    mat_trim = make_material("trim", (0.95, 0.89, 0.76), 0.72, 0.38)
    mat_under = make_material("under", (0.28, 0.28, 0.32), 0.0, 0.84)
    mat_skin = make_material("skin", (1.0, 0.976, 0.949), 0.0, 0.88)

    arm = def_arm
    all_torso_srcs = [mage_body, def_top, def_sleeves, def_leggings]
    hip_weight_srcs = [def_leggings, def_top]

    depsgraph = bpy.context.evaluated_depsgraph_get()
    legs_bvh = BVHTree.FromObject(def_leggings, depsgraph)

    slim_top, keyhole_piping = make_slim_torso_template(def_top, legs_bvh, mat_cloth, arm)
    seamless_arm = build_seamless_arm_template(mage_body, def_sleeves, mat_skin, arm)
    full_leg = build_seamless_leg_template(def_leggings, def_boots, mat_skin, arm)

    knee_split = 0.465

    exported: list[Object] = []

    wl_shorts = slice_z_band(full_leg, "Woven_Legs_Shorts", mat_cloth, arm, z_min=0.798, z_max=0.922, offset=0.0005)
    wl_bare = slice_z_band(full_leg, "Woven_Legs_Bare", mat_skin, arm, z_min=knee_split, z_max=0.798, offset=0.0)
    wl_obj = join_objects([wl_shorts, wl_bare], "Mage_Woven_Legs", arm)
    limb_uv(wl_obj, "leg", 4.0)
    transfer_normals(wl_obj, full_leg)
    exported.append(wl_obj)

    ll_shorts = slice_z_band(full_leg, "Leather_Legs_Shorts", mat_leather, arm, z_min=0.798, z_max=0.922, offset=0.0005)
    ll_bare = slice_z_band(full_leg, "Leather_Legs_Bare", mat_skin, arm, z_min=knee_split, z_max=0.798, offset=0.0)
    ll_obj = join_objects([ll_shorts, ll_bare], "Mage_Leather_Legs", arm)
    limb_uv(ll_obj, "leg", 4.0)
    transfer_normals(ll_obj, full_leg)
    exported.append(ll_obj)
    ll_s1 = slice_z_band(full_leg, "Leather_Strap_1", mat_leather, arm, z_min=0.676, z_max=0.688, offset=0.0010, x_side=1.0)
    ll_s2 = slice_z_band(full_leg, "Leather_Strap_2", mat_leather, arm, z_min=0.700, z_max=0.712, offset=0.0010, x_side=1.0)
    ll_trim = join_objects([ll_s1, ll_s2], "Mage_Leather_Legs_Trim", arm)
    limb_uv(ll_trim, "leg", 4.0)
    exported.append(ll_trim)

    ml_shorts = slice_z_band(full_leg, "Mail_Legs_Shorts", mat_under, arm, z_min=0.798, z_max=0.922, offset=0.0005)
    ml_bare = slice_z_band(full_leg, "Mail_Legs_Bare", mat_skin, arm, z_min=knee_split, z_max=0.798, offset=0.0)
    ml_obj = join_objects([ml_shorts, ml_bare], "Mage_Mail_Legs", arm)
    limb_uv(ml_obj, "leg", 4.0)
    transfer_normals(ml_obj, full_leg)
    exported.append(ml_obj)
    ml_band = slice_z_band(full_leg, "Mage_Mail_Legs_Armor", mat_trim, arm, z_min=0.692, z_max=0.704, offset=0.0009, x_side=1.0)
    limb_uv(ml_band, "leg", 4.0)
    exported.append(ml_band)

    pl_shorts = slice_z_band(full_leg, "Plate_Legs_Shorts", mat_under, arm, z_min=0.798, z_max=0.922, offset=0.0005)
    pl_bare = slice_z_band(full_leg, "Plate_Legs_Bare", mat_skin, arm, z_min=0.612, z_max=0.798, offset=0.0)
    pl_stock = slice_z_band(full_leg, "Plate_Legs_Stock", mat_under, arm, z_min=knee_split, z_max=0.612, offset=0.0005)
    pl_obj = join_objects([pl_shorts, pl_bare, pl_stock], "Mage_Plate_Legs", arm)
    limb_uv(pl_obj, "leg", 4.0)
    transfer_normals(pl_obj, full_leg)
    exported.append(pl_obj)
    pl_band = slice_z_band(full_leg, "Mage_Plate_Legs_Armor", mat_plate, arm, z_min=0.602, z_max=0.614, offset=0.0009)
    limb_uv(pl_band, "leg", 4.0)
    exported.append(pl_band)
    pl_trim = slice_z_band(full_leg, "Mage_Plate_Legs_Trim", mat_trim, arm, z_min=0.612, z_max=0.618, offset=0.0012)
    limb_uv(pl_trim, "leg", 4.0)
    exported.append(pl_trim)

    exported.append(fit_hood(src_cowl, "Mage_Penitent_Cowl", mat_cloth, arm, [mage_body, def_top]))
    exported.append(fit_hood(src_hood, "Mage_Wayfarer_Hood", mat_leather, arm, [mage_body, def_top]))

    robe_top = make_fitted_bodice(slim_top, "Robe_Top", mat_cloth, arm, offset=0.0008, strapless=False)
    bm_rsk = bmesh.new()
    build_sexy_miniskirt(bm_rsk, legs_bvh, 0.938, 0.768, style="pleated", trim_band=False, pleats=16, pleat_amp=0.0052, hem_ease=0.019)
    robe_skirt = create_object("Robe_Skirt", bm_rsk, mat_cloth, arm)
    transfer_weights(robe_skirt, hip_weight_srcs, arm)
    exported.append(join_objects([robe_top, robe_skirt], "Mage_Robe_Body", arm))

    rt_pipe = duplicate_mesh(keyhole_piping, "Robe_Keyhole_Trim", mat_trim)
    inflate_mesh(rt_pipe, 0.0010)
    bm_rt = bmesh.new()
    build_slim_waistband(bm_rt, legs_bvh, 0.928, 0.942, clearance=0.0033, thick=0.0014, clasp=True)
    build_sexy_miniskirt(bm_rt, legs_bvh, 0.938, 0.768, style="pleated", trim_band=True, pleats=16, pleat_amp=0.0052, hem_ease=0.019)
    rt_extra = create_object("Robe_Trim_Extra", bm_rt, mat_trim, arm)
    transfer_weights(rt_extra, all_torso_srcs, arm)
    exported.append(join_objects([rt_pipe, rt_extra], "Mage_Robe_Trim", arm))

    gala_top = make_fitted_bodice(slim_top, "Gala_Top", mat_cloth, arm, offset=0.0008, strapless=True, plunge_dip=0.017, crop_z=1.046, crop_v_dip=0.012)
    gala_belly = make_bare_midriff(slim_top, "Gala_Belly", mat_skin, arm, top_z=1.046)
    bm_gsk = bmesh.new()
    build_sexy_miniskirt(bm_gsk, legs_bvh, 0.938, 0.762, style="pleated", trim_band=False, pleats=18, pleat_amp=0.0055, hem_ease=0.020)
    gala_skirt = create_object("Gala_Skirt", bm_gsk, mat_cloth, arm)
    transfer_weights(gala_skirt, hip_weight_srcs, arm)
    exported.append(join_objects([gala_top, gala_belly, gala_skirt], "Mage_Robe_Gala_Body", arm))

    gala_top_band = make_bodice_edge_band(slim_top, "Gala_Top_Band", mat_trim, arm, lambda co: sweetheart_cut_z(co, 0.017), band_h=0.0045, below=True, offset=0.0012)
    gala_bot_band = make_bodice_edge_band(slim_top, "Gala_Bot_Band", mat_trim, arm, lambda co: crop_bottom_z(co, 1.046, 0.012), band_h=0.0040, below=False, offset=0.0012)
    bm_rgt = bmesh.new()
    build_slim_waistband(bm_rgt, legs_bvh, 0.927, 0.941, clearance=0.0033, thick=0.0014, clasp=True)
    build_sexy_miniskirt(bm_rgt, legs_bvh, 0.938, 0.762, style="pleated", trim_band=True, pleats=18, pleat_amp=0.0055, hem_ease=0.020)
    gala_trim_extra = create_object("Gala_Trim_Extra", bm_rgt, mat_trim, arm)
    transfer_weights(gala_trim_extra, all_torso_srcs, arm)
    exported.append(join_objects([gala_top_band, gala_bot_band, gala_trim_extra], "Mage_Robe_Gala_Trim", arm))

    lth_top = make_fitted_bodice(slim_top, "Leather_Top", mat_leather, arm, offset=0.0008, strapless=False)
    bm_lsk = bmesh.new()
    build_sexy_miniskirt(bm_lsk, legs_bvh, 0.938, 0.776, style="bodycon", trim_band=False, hem_ease=0.0040)
    lth_skirt = create_object("Leather_Skirt", bm_lsk, mat_leather, arm)
    smooth_region(lth_skirt, 0.77, 0.93, passes=2, factor=0.30)
    transfer_weights(lth_skirt, hip_weight_srcs, arm)
    exported.append(join_objects([lth_top, lth_skirt], "Mage_Leather_Body", arm))

    lt_pipe = duplicate_mesh(keyhole_piping, "Leather_Keyhole_Trim", mat_leather)
    inflate_mesh(lt_pipe, 0.0010)
    bm_lt = bmesh.new()
    build_slim_waistband(bm_lt, legs_bvh, 0.927, 0.942, clearance=0.0034, thick=0.0015, clasp=True)
    lt_extra = create_object("Leather_Trim_Extra", bm_lt, mat_leather, arm)
    transfer_weights(lt_extra, all_torso_srcs, arm)
    exported.append(join_objects([lt_pipe, lt_extra], "Mage_Leather_Trim", arm))

    lopen_top = make_fitted_bodice(slim_top, "Leather_Open_Top", mat_leather, arm, offset=0.0008, strapless=True, plunge_dip=0.020, crop_z=1.048, crop_v_dip=0.014)
    lopen_belly = make_bare_midriff(slim_top, "Leather_Open_Belly", mat_skin, arm, top_z=1.048)
    bm_losk = bmesh.new()
    build_sexy_miniskirt(bm_losk, legs_bvh, 0.938, 0.776, style="bodycon", trim_band=False, hem_ease=0.0040)
    lopen_skirt = create_object("Leather_Open_Skirt", bm_losk, mat_leather, arm)
    smooth_region(lopen_skirt, 0.77, 0.93, passes=2, factor=0.30)
    transfer_weights(lopen_skirt, hip_weight_srcs, arm)
    exported.append(join_objects([lopen_top, lopen_belly, lopen_skirt], "Mage_Leather_Open_Body", arm))

    lo_top_band = make_bodice_edge_band(slim_top, "Leather_Open_TopBand", mat_leather, arm, lambda co: sweetheart_cut_z(co, 0.020), band_h=0.0045, below=True, offset=0.0012)
    lo_bot_band = make_bodice_edge_band(slim_top, "Leather_Open_BotBand", mat_leather, arm, lambda co: crop_bottom_z(co, 1.048, 0.014), band_h=0.0040, below=False, offset=0.0012)
    bm_lot = bmesh.new()
    build_slim_waistband(bm_lot, legs_bvh, 0.927, 0.942, clearance=0.0034, thick=0.0015, clasp=True)
    lopen_trim_extra = create_object("Leather_Open_TrimExtra", bm_lot, mat_leather, arm)
    transfer_weights(lopen_trim_extra, all_torso_srcs, arm)
    exported.append(join_objects([lo_top_band, lo_bot_band, lopen_trim_extra], "Mage_Leather_Open_Trim", arm))

    mail_top = make_fitted_bodice(slim_top, "Mail_Top", mat_mail, arm, offset=0.0008, strapless=False, crop_z=1.022, crop_v_dip=0.010)
    mail_belly = make_bare_midriff(slim_top, "Mail_Belly", mat_skin, arm, top_z=1.022)
    bm_msk = bmesh.new()
    build_sexy_miniskirt(bm_msk, legs_bvh, 0.938, 0.772, style="pleated", trim_band=False, pleats=16, pleat_amp=0.0050, hem_ease=0.018)
    mail_skirt = create_object("Mail_Skirt", bm_msk, mat_cloth, arm)
    transfer_weights(mail_skirt, hip_weight_srcs, arm)
    exported.append(join_objects([mail_top, mail_belly, mail_skirt], "Mage_Mail_Body", arm))

    ma_pipe = duplicate_mesh(keyhole_piping, "Mail_Keyhole_Trim", mat_plate)
    inflate_mesh(ma_pipe, 0.0010)
    ma_bot_band = make_bodice_edge_band(slim_top, "Mail_Bot_Band", mat_plate, arm, lambda co: crop_bottom_z(co, 1.022, 0.010), band_h=0.0040, below=False, offset=0.0012)
    bm_ma = bmesh.new()
    build_sexy_miniskirt(bm_ma, legs_bvh, 0.938, 0.772, style="pleated", trim_band=True, pleats=16, pleat_amp=0.0050, hem_ease=0.018)
    ma_extra = create_object("Mail_Armor_Extra", bm_ma, mat_plate, arm)
    transfer_weights(ma_extra, all_torso_srcs, arm)
    exported.append(join_objects([ma_pipe, ma_bot_band, ma_extra], "Mage_Mail_Armor", arm))

    bm_mt = bmesh.new()
    build_slim_waistband(bm_mt, legs_bvh, 0.927, 0.942, clearance=0.0034, thick=0.0015, clasp=True)
    mail_trim = create_object("Mage_Mail_Trim", bm_mt, mat_leather, arm)
    transfer_weights(mail_trim, all_torso_srcs, arm)
    exported.append(mail_trim)

    plate_under = make_fitted_bodice(slim_top, "Mage_Plate_Under", mat_under, arm, offset=-0.0002, strapless=False, z_clip_max=1.030)
    exported.append(plate_under)

    plate_cuirass = make_fitted_bodice(slim_top, "Mage_Plate_Armor", mat_plate, arm, offset=0.0009, strapless=False)
    exported.append(plate_cuirass)

    bm_psk = bmesh.new()
    build_sexy_miniskirt(bm_psk, legs_bvh, 0.938, 0.774, style="bodycon", trim_band=False, hem_ease=0.0040)
    plate_skirt = create_object("Mage_Plate_Skirt", bm_psk, mat_cloth, arm)
    smooth_region(plate_skirt, 0.77, 0.93, passes=2, factor=0.30)
    transfer_weights(plate_skirt, hip_weight_srcs, arm)
    exported.append(plate_skirt)

    pt_pipe = duplicate_mesh(keyhole_piping, "Plate_Keyhole_Trim", mat_trim)
    inflate_mesh(pt_pipe, 0.0012)
    bm_pt = bmesh.new()
    build_slim_waistband(bm_pt, legs_bvh, 0.928, 0.942, clearance=0.0034, thick=0.0015, clasp=True)
    build_sexy_miniskirt(bm_pt, legs_bvh, 0.938, 0.774, style="bodycon", trim_band=True, hem_ease=0.0040)
    pt_extra = create_object("Plate_Trim_Extra", bm_pt, mat_trim, arm)
    transfer_weights(pt_extra, all_torso_srcs, arm)
    exported.append(join_objects([pt_pipe, pt_extra], "Mage_Plate_Trim", arm))

    royal_belly = make_bare_midriff(slim_top, "Mage_Plate_Royal_Under", mat_skin, arm, top_z=1.046)
    exported.append(royal_belly)

    royal_cuirass = make_fitted_bodice(slim_top, "Mage_Plate_Royal_Armor", mat_plate, arm, offset=0.0009, strapless=True, plunge_dip=0.018, crop_z=1.046, crop_v_dip=0.013)
    exported.append(royal_cuirass)

    bm_rpsk = bmesh.new()
    build_sexy_miniskirt(bm_rpsk, legs_bvh, 0.938, 0.768, style="pleated", trim_band=False, pleats=16, pleat_amp=0.0054, hem_ease=0.019)
    royal_skirt = create_object("Mage_Plate_Royal_Skirt", bm_rpsk, mat_cloth, arm)
    transfer_weights(royal_skirt, hip_weight_srcs, arm)
    exported.append(royal_skirt)

    r_top_band = make_bodice_edge_band(slim_top, "Royal_Top_Band", mat_trim, arm, lambda co: sweetheart_cut_z(co, 0.018), band_h=0.0048, below=True, offset=0.0013)
    r_bot_band = make_bodice_edge_band(slim_top, "Royal_Bot_Band", mat_trim, arm, lambda co: crop_bottom_z(co, 1.046, 0.013), band_h=0.0042, below=False, offset=0.0013)
    bm_rpt = bmesh.new()
    build_slim_waistband(bm_rpt, legs_bvh, 0.927, 0.942, clearance=0.0034, thick=0.0015, clasp=True)
    build_sexy_miniskirt(bm_rpt, legs_bvh, 0.938, 0.768, style="pleated", trim_band=True, pleats=16, pleat_amp=0.0054, hem_ease=0.019)
    royal_trim_extra = create_object("Royal_Trim_Extra", bm_rpt, mat_trim, arm)
    transfer_weights(royal_trim_extra, all_torso_srcs, arm)
    exported.append(join_objects([r_top_band, r_bot_band, royal_trim_extra], "Mage_Plate_Royal_Trim", arm))

    def build_hands_set(name_base: str, base_mat: Material, sleeve_x: float, mode: str) -> None:
        bare_arm = slice_abs_x_band(seamless_arm, f"{name_base}_BareArm", mat_skin, arm, x_min=None, x_max=sleeve_x, offset=0.0)
        limb_uv(bare_arm, "arm", 4.0)
        transfer_normals(bare_arm, seamless_arm)
        gl = duplicate_mesh(def_gloves, f"{name_base}_Gl", base_mat)
        inflate_mesh(gl, 0.0005)
        limb_uv(gl, "arm", 4.0)
        parts: list[Object] = [bare_arm, gl]
        if sleeve_x < 0.458:
            cuff_arm = slice_abs_x_band(seamless_arm, f"{name_base}_ArmCloth", base_mat, arm, x_min=sleeve_x, x_max=None, offset=0.0005)
            limb_uv(cuff_arm, "arm", 4.0)
            parts.append(cuff_arm)
        if mode == "woven":
            base = join_objects(parts, "Mage_Woven_Hands", arm)
            exported.append(base)
            trim = slice_abs_x_band(seamless_arm, "Mage_Woven_Hands_Trim", mat_trim, arm, x_min=0.444, x_max=0.458, offset=0.0009)
            limb_uv(trim, "arm", 4.0)
            exported.append(trim)
        elif mode == "leather":
            base = join_objects(parts, "Mage_Leather_Hands", arm)
            exported.append(base)
            trim = slice_abs_x_band(seamless_arm, "Mage_Leather_Hands_Trim", mat_leather, arm, x_min=sleeve_x, x_max=sleeve_x + 0.018, offset=0.0010)
            limb_uv(trim, "arm", 4.0)
            exported.append(trim)
        elif mode == "mail":
            base = join_objects(parts, "Mage_Mail_Hands", arm)
            exported.append(base)
            cuff = slice_abs_x_band(seamless_arm, "Mage_Mail_Hands_Armor", mat_trim, arm, x_min=sleeve_x, x_max=sleeve_x + 0.016, offset=0.0010)
            limb_uv(cuff, "arm", 4.0)
            exported.append(cuff)
        else:
            base = join_objects(parts, "Mage_Plate_Hands", arm)
            exported.append(base)
            cuff = slice_abs_x_band(seamless_arm, "Mage_Plate_Hands_Armor", mat_plate, arm, x_min=sleeve_x, x_max=sleeve_x + 0.024, offset=0.0009)
            limb_uv(cuff, "arm", 4.0)
            exported.append(cuff)
            edge = slice_abs_x_band(seamless_arm, "Mage_Plate_Hands_Trim", mat_trim, arm, x_min=sleeve_x - 0.002, x_max=sleeve_x + 0.006, offset=0.0012)
            limb_uv(edge, "arm", 4.0)
            exported.append(edge)

    build_hands_set("Woven", mat_cloth, 0.456, "woven")
    build_hands_set("Leather", mat_leather, 0.415, "leather")
    build_hands_set("Mail", mat_under, 0.398, "mail")
    build_hands_set("Plate", mat_under, 0.358, "plate")

    wb_calf = slice_z_band(full_leg, "Woven_Boots_Calf", mat_skin, arm, z_min=0.195, z_max=knee_split, offset=0.0)
    wb_shoe = slice_z_band(full_leg, "Woven_Boots_Shoe", mat_cloth, arm, z_min=None, z_max=0.195, offset=0.0005)
    wb_obj = join_objects([wb_calf, wb_shoe], "Mage_Woven_Boots", arm)
    limb_uv(wb_obj, "leg", 4.0)
    transfer_normals(wb_obj, full_leg)
    exported.append(wb_obj)
    wb_trim = slice_z_band(full_leg, "Mage_Woven_Boots_Trim", mat_trim, arm, z_min=0.184, z_max=0.198, offset=0.0009)
    limb_uv(wb_trim, "leg", 4.0)
    exported.append(wb_trim)

    lb_calf = slice_z_band(full_leg, "Leather_Boots_Calf", mat_skin, arm, z_min=0.320, z_max=knee_split, offset=0.0)
    lb_shoe = slice_z_band(full_leg, "Leather_Boots_Shoe", mat_leather, arm, z_min=None, z_max=0.320, offset=0.0005)
    lb_obj = join_objects([lb_calf, lb_shoe], "Mage_Leather_Boots", arm)
    limb_uv(lb_obj, "leg", 4.0)
    transfer_normals(lb_obj, full_leg)
    exported.append(lb_obj)
    lb_top = slice_z_band(full_leg, "Leather_Boots_Top", mat_leather, arm, z_min=0.306, z_max=0.324, offset=0.0009)
    lb_ank = slice_z_band(full_leg, "Leather_Boots_Ank", mat_leather, arm, z_min=0.128, z_max=0.142, offset=0.0009)
    lb_trim = join_objects([lb_top, lb_ank], "Mage_Leather_Boots_Trim", arm)
    limb_uv(lb_trim, "leg", 4.0)
    exported.append(lb_trim)

    mb_base = slice_z_band(full_leg, "Mage_Mail_Boots", mat_under, arm, z_min=None, offset=0.0007, z_fn_max=lambda co: knee_boot_v_z(co, 0.482))
    limb_uv(mb_base, "leg", 4.0)
    exported.append(mb_base)
    mb_cuff = slice_z_band(
        full_leg,
        "Mail_Boots_Cuff",
        mat_plate,
        arm,
        offset=0.0010,
        z_fn_min=lambda co: knee_boot_v_z(co, 0.464),
        z_fn_max=lambda co: knee_boot_v_z(co, 0.483),
    )
    mb_ank = slice_z_band(full_leg, "Mail_Boots_Ank", mat_plate, arm, z_min=0.124, z_max=0.138, offset=0.0010)
    mb_arm = join_objects([mb_cuff, mb_ank], "Mage_Mail_Boots_Armor", arm)
    limb_uv(mb_arm, "leg", 4.0)
    exported.append(mb_arm)

    pb_base = slice_z_band(full_leg, "Mage_Plate_Boots", mat_under, arm, z_min=None, offset=0.0007, z_fn_max=lambda co: knee_boot_v_z(co, 0.484))
    limb_uv(pb_base, "leg", 4.0)
    exported.append(pb_base)
    pb_cuff = slice_z_band(
        full_leg,
        "Plate_Boots_Cuff",
        mat_plate,
        arm,
        offset=0.0010,
        z_fn_min=lambda co: knee_boot_v_z(co, 0.462),
        z_fn_max=lambda co: knee_boot_v_z(co, 0.484),
    )
    pb_ank = slice_z_band(full_leg, "Plate_Boots_Ank", mat_plate, arm, z_min=0.124, z_max=0.138, offset=0.0010)
    pb_arm = join_objects([pb_cuff, pb_ank], "Mage_Plate_Boots_Armor", arm)
    limb_uv(pb_arm, "leg", 4.0)
    exported.append(pb_arm)
    pb_trim = slice_z_band(
        full_leg,
        "Mage_Plate_Boots_Trim",
        mat_trim,
        arm,
        offset=0.0013,
        z_fn_min=lambda co: knee_boot_v_z(co, 0.479),
        z_fn_max=lambda co: knee_boot_v_z(co, 0.485),
    )
    limb_uv(pb_trim, "leg", 4.0)
    exported.append(pb_trim)

    keep = set(exported) | {arm}
    for o in list(bpy.data.objects):
        if o not in keep:
            bpy.data.objects.remove(o, do_unlink=True)
    limb_named = {
        "Mage_Woven_Hands", "Mage_Woven_Hands_Trim",
        "Mage_Leather_Hands", "Mage_Leather_Hands_Trim",
        "Mage_Mail_Hands", "Mage_Mail_Hands_Armor",
        "Mage_Plate_Hands", "Mage_Plate_Hands_Armor", "Mage_Plate_Hands_Trim",
        "Mage_Woven_Legs",
        "Mage_Leather_Legs", "Mage_Leather_Legs_Trim",
        "Mage_Mail_Legs", "Mage_Mail_Legs_Armor",
        "Mage_Plate_Legs", "Mage_Plate_Legs_Armor", "Mage_Plate_Legs_Trim",
        "Mage_Woven_Boots", "Mage_Woven_Boots_Trim",
        "Mage_Leather_Boots", "Mage_Leather_Boots_Trim",
        "Mage_Mail_Boots", "Mage_Mail_Boots_Armor",
        "Mage_Plate_Boots", "Mage_Plate_Boots_Armor", "Mage_Plate_Boots_Trim",
    }
    for o in exported:
        if o.name not in limb_named:
            box_uv(o, 3.0)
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
