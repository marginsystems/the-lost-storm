import sys
import math
import bpy
import bmesh
from mathutils import Vector


def parse_args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    if len(argv) < 2:
        raise SystemExit('usage: blender -b -P polish_mage_hair.py -- <input.glb> <output.glb>')
    return argv[0], argv[1]


def find_root(parent, x):
    cur = x
    while parent[cur] != cur:
        parent[cur] = parent[parent[cur]]
        cur = parent[cur]
    return cur


def union_roots(parent, a, b):
    ra = find_root(parent, a)
    rb = find_root(parent, b)
    if ra != rb:
        parent[ra] = rb


def classify_back_cascade_faces(hair_obj):
    me = hair_obj.data
    n = len(me.vertices)
    comp_parent = list(range(n))
    for poly in me.polygons:
        verts = poly.vertices
        for k in range(1, len(verts)):
            union_roots(comp_parent, verts[0], verts[k])

    lock_parent = list(comp_parent)
    pos_map = {}
    for v in me.vertices:
        if v.co.z > 1.35:
            continue
        key = (round(v.co.x * 2000), round(v.co.y * 2000), round(v.co.z * 2000))
        prev = pos_map.get(key)
        if prev is not None:
            union_roots(lock_parent, v.index, prev)
        else:
            pos_map[key] = v.index

    b_groups = {g.index for g in hair_obj.vertex_groups if g.name.startswith('DEF-hair_strand.b.')}
    ac_groups = {g.index for g in hair_obj.vertex_groups if g.name.startswith('DEF-hair_strand.a.') or g.name.startswith('DEF-hair_strand.c.')}

    lock_stats = {}
    for v in me.vertices:
        r = find_root(lock_parent, v.index)
        st = lock_stats.get(r)
        if st is None:
            st = {'min_z': 1e9, 'b_w': 0.0, 'ac_w': 0.0, 'count': 0}
            lock_stats[r] = st
        st['count'] += 1
        if v.co.z < st['min_z']:
            st['min_z'] = v.co.z
        for vg in v.groups:
            if vg.group in b_groups:
                st['b_w'] += vg.weight
            elif vg.group in ac_groups:
                st['ac_w'] += vg.weight

    back_roots = {
        r for r, st in lock_stats.items()
        if st['min_z'] < 1.15 and st['b_w'] > st['ac_w'] and st['b_w'] > 20.0
    }

    back_faces = set()
    for poly in me.polygons:
        if find_root(lock_parent, poly.vertices[0]) in back_roots:
            back_faces.add(poly.index)
    return back_faces


def extract_part(source_obj, face_indices, name):
    copy_obj = source_obj.copy()
    copy_obj.data = source_obj.data.copy()
    copy_obj.name = name
    copy_obj.data.name = name
    bpy.context.collection.objects.link(copy_obj)

    bm = bmesh.new()
    bm.from_mesh(copy_obj.data)
    bm.faces.ensure_lookup_table()
    drop = [f for f in bm.faces if f.index not in face_indices]
    if drop:
        bmesh.ops.delete(bm, geom=drop, context='FACES')
    bm.verts.ensure_lookup_table()
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context='VERTS')
    bm.to_mesh(copy_obj.data)
    bm.free()

    if copy_obj.data.shape_keys is not None:
        helm_kb = copy_obj.data.shape_keys.key_blocks.get('MageHairHelm')
        if helm_kb is not None:
            copy_obj.shape_key_remove(helm_kb)

    return copy_obj


def weld_and_quad(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()

    uv_layer = bm.loops.layers.uv.active
    for edge in bm.edges:
        if len(edge.link_faces) == 1:
            edge.seam = True
        elif uv_layer is not None and len(edge.link_faces) == 2:
            f0, f1 = edge.link_faces
            uv0 = {l.vert.index: (round(l[uv_layer].uv.x, 4), round(l[uv_layer].uv.y, 4)) for l in f0.loops if l.vert in edge.verts}
            uv1 = {l.vert.index: (round(l[uv_layer].uv.x, 4), round(l[uv_layer].uv.y, 4)) for l in f1.loops if l.vert in edge.verts}
            if uv0 != uv1:
                edge.seam = True

    shape_layers = [bm.verts.layers.shape[kb.name] for kb in obj.data.shape_keys.key_blocks] if obj.data.shape_keys else []
    buckets = {}
    for v in bm.verts:
        coords = [(round(v.co.x * 2000), round(v.co.y * 2000), round(v.co.z * 2000))]
        for sl in shape_layers:
            sc = v[sl]
            coords.append((round(sc.x * 2000), round(sc.y * 2000), round(sc.z * 2000)))
        key = tuple(coords)
        buckets.setdefault(key, []).append(v)

    targetmap = {}
    for group in buckets.values():
        if len(group) > 1:
            keeper = group[0]
            for dup in group[1:]:
                targetmap[dup] = keeper

    if targetmap:
        bmesh.ops.weld_verts(bm, targetmap=targetmap)

    bm.faces.ensure_lookup_table()
    bmesh.ops.join_triangles(
        bm,
        faces=list(bm.faces),
        cmp_seam=False,
        cmp_sharp=False,
        cmp_uvs=True,
        angle_face_threshold=0.85,
        angle_shape_threshold=0.85,
    )

    bm.to_mesh(obj.data)
    bm.free()


def subdivide_with_shape_keys(obj, levels=1):
    key_names = [kb.name for kb in obj.data.shape_keys.key_blocks[1:]] if obj.data.shape_keys else []
    depsgraph = bpy.context.evaluated_depsgraph_get()

    def build_subdivided(active_key_name):
        tmp = obj.copy()
        tmp.data = obj.data.copy()
        bpy.context.collection.objects.link(tmp)
        if tmp.data.shape_keys is not None:
            for kb in tmp.data.shape_keys.key_blocks:
                kb.value = 1.0 if kb.name == active_key_name else 0.0
            baked = tmp.shape_key_add(name='__baked__', from_mix=True)
            for i, v in enumerate(tmp.data.vertices):
                v.co = baked.data[i].co.copy()
            tmp.shape_key_clear()

        for mod in list(tmp.modifiers):
            if mod.type == 'ARMATURE':
                tmp.modifiers.remove(mod)

        sub = tmp.modifiers.new(name='Subsurf', type='SUBSURF')
        sub.subdivision_type = 'CATMULL_CLARK'
        sub.levels = levels
        sub.render_levels = levels
        sub.uv_smooth = 'PRESERVE_BOUNDARIES'
        sub.boundary_smooth = 'PRESERVE_CORNERS'

        bpy.context.view_layer.update()
        eval_obj = tmp.evaluated_get(bpy.context.evaluated_depsgraph_get())
        eval_mesh = bpy.data.meshes.new_from_object(eval_obj, preserve_all_data_layers=True, depsgraph=bpy.context.evaluated_depsgraph_get())
        bpy.data.objects.remove(tmp, do_unlink=True)
        return eval_mesh

    base_mesh = build_subdivided(None)
    base_mesh.name = obj.name

    for poly in base_mesh.polygons:
        poly.use_smooth = True

    out_obj = bpy.data.objects.new(obj.name, base_mesh)
    out_obj.matrix_world = obj.matrix_world.copy()
    bpy.context.collection.objects.link(out_obj)

    for vg in obj.vertex_groups:
        out_obj.vertex_groups.new(name=vg.name)

    base_vcount = len(base_mesh.vertices)
    out_obj.shape_key_add(name='Basis', from_mix=False)

    for kname in key_names:
        key_mesh = build_subdivided(kname)
        if len(key_mesh.vertices) != base_vcount:
            raise RuntimeError(f'Subdivided vertex mismatch on {obj.name}/{kname}: {len(key_mesh.vertices)} vs {base_vcount}')
        kb = out_obj.shape_key_add(name=kname, from_mix=False)
        for i, v in enumerate(key_mesh.vertices):
            kb.data[i].co = v.co.copy()
        bpy.data.meshes.remove(key_mesh, do_unlink=True)

    return out_obj


def anchor_back_cascade_roots(obj):
    root_vg = obj.vertex_groups.get('DEF-hair.root')
    if root_vg is None:
        root_vg = obj.vertex_groups.new(name='DEF-hair.root')
    root_idx = root_vg.index
    for v in obj.data.vertices:
        if v.co.z <= 1.355:
            continue
        t = max(0.0, min(1.0, (v.co.z - 1.355) / (1.408 - 1.355)))
        rw = t * t * (3.0 - 2.0 * t)
        existing = [(vg.group, vg.weight) for vg in v.groups if vg.group != root_idx and vg.weight > 1e-5]
        other_sum = sum(w for _, w in existing)
        scale = (1.0 - rw) / other_sum if other_sum > 1e-6 else 0.0
        for gi, w in existing:
            nw = w * scale
            if nw > 1e-5:
                obj.vertex_groups[gi].add([v.index], nw, 'REPLACE')
            else:
                obj.vertex_groups[gi].remove([v.index])
        root_vg.add([v.index], rw, 'REPLACE')


def main():
    input_path, output_path = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=input_path)

    rig_obj = next((o for o in bpy.data.objects if o.type == 'ARMATURE'), None)
    hair_obj = bpy.data.objects.get('hair')
    if rig_obj is None or hair_obj is None:
        raise RuntimeError('Missing rig or hair object in input GLB')

    back_faces = classify_back_cascade_faces(hair_obj)
    all_faces = set(range(len(hair_obj.data.polygons)))
    crown_faces = all_faces - back_faces
    print(f'Split hair faces: back_cascade={len(back_faces)}, hair_crown={len(crown_faces)}')

    back_raw = extract_part(hair_obj, back_faces, 'hair_raw')
    crown_raw = extract_part(hair_obj, crown_faces, 'hair_crown_raw')

    weld_and_quad(back_raw)
    weld_and_quad(crown_raw)

    back_sub = subdivide_with_shape_keys(back_raw, levels=1)
    anchor_back_cascade_roots(back_sub)
    crown_sub = subdivide_with_shape_keys(crown_raw, levels=1)

    hair_mat = hair_obj.data.materials[0] if hair_obj.data.materials else None

    keep_objs = {rig_obj, back_sub, crown_sub}
    for obj in list(bpy.data.objects):
        if obj not in keep_objs:
            bpy.data.objects.remove(obj, do_unlink=True)
    for me in list(bpy.data.meshes):
        if me not in (back_sub.data, crown_sub.data):
            bpy.data.meshes.remove(me, do_unlink=True)

    back_sub.name = 'hair'
    back_sub.data.name = 'hair'
    crown_sub.name = 'hair_crown'
    crown_sub.data.name = 'hair_crown'

    for sub_obj in (back_sub, crown_sub):
        sub_obj.parent = rig_obj
        mod = sub_obj.modifiers.new(name='Armature', type='ARMATURE')
        mod.object = rig_obj
        if not sub_obj.data.materials and hair_mat is not None:
            sub_obj.data.materials.append(hair_mat)

    bpy.ops.object.select_all(action='DESELECT')
    for obj in (rig_obj, back_sub, crown_sub):
        obj.select_set(True)
    bpy.context.view_layer.objects.active = rig_obj

    print(f'Polished hair: verts={len(back_sub.data.vertices)}, polys={len(back_sub.data.polygons)}')
    print(f'Polished hair_crown: verts={len(crown_sub.data.vertices)}, polys={len(crown_sub.data.polygons)}')

    bpy.ops.export_scene.gltf(
        filepath=output_path,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_tangents=True,
        export_materials='EXPORT',
        export_skins=True,
        export_morph=True,
        export_morph_normal=True,
        export_animations=False,
    )
    print(f'Exported polished hair GLB to {output_path}')


if __name__ == '__main__':
    main()
