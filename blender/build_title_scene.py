import math
import os
import random
import sys

import bmesh
import bpy
import numpy
from mathutils import Matrix, Vector

TEXTURES, OUT, WIDE, SAMPLES, PASSES = sys.argv[sys.argv.index('--') + 1:][:5]
WIDE = int(WIDE)
SAMPLES = int(SAMPLES)
PASSES = PASSES.split(',')

GPU_BACKENDS = ('METAL', 'OPTIX', 'CUDA', 'HIP', 'ONEAPI')
VIEW = {'wide': 17.6, 'ratio': 16 / 9, 'middle': 2.95, 'eye': 1.55, 'distance': 17}
GATE = {'hinge': 3.5, 'gap': 0.025, 'side': 4.4, 'peak': 5.2, 'foot': 0.12, 'pitch': 0.168, 'bar': 0.017}
LOCK = {'low': 2.62, 'high': 3.28}
SUN = {'z': 4.28, 'radius': 0.64}
PIER = {'x': 4.42, 'half': 0.82, 'tall': 5.75}
WALL = {'tall': 4.1, 'deep': 0.5, 'end': 13}
SEED = 7

random.seed(SEED)


def node(tree, kind, **inputs):
    made = tree.nodes.new(kind)
    for name, value in inputs.items():
        made.inputs[name.replace('_', ' ')].default_value = value
    return made


def picture(tree, name, uv, plain):
    made = tree.nodes.new('ShaderNodeTexImage')
    made.image = bpy.data.images.load(os.path.join(TEXTURES, name + '.webp'), check_existing=True)
    if plain:
        made.image.colorspace_settings.name = 'Non-Color'
    tree.links.new(uv, made.inputs['Vector'])
    return made.outputs['Color']


def noise(tree, scale, detail, low, high):
    place = tree.nodes.new('ShaderNodeNewGeometry')
    made = node(tree, 'ShaderNodeTexNoise', Scale=scale, Detail=detail)
    tree.links.new(place.outputs['Position'], made.inputs['Vector'])
    ramp = node(tree, 'ShaderNodeMapRange', From_Min=low, From_Max=high)
    tree.links.new(made.outputs['Fac'], ramp.inputs['Value'])
    return ramp.outputs['Result']


def mix(tree, kind, amount, one, two):
    made = tree.nodes.new('ShaderNodeMix')
    made.data_type = 'RGBA'
    made.blend_type = kind
    for socket, value in ((made.inputs[0], amount), (made.inputs[6], one), (made.inputs[7], two)):
        if isinstance(value, bpy.types.NodeSocket):
            tree.links.new(value, socket)
        else:
            socket.default_value = value
    return made.outputs[2]


def blend(tree, amount, one, two):
    made = tree.nodes.new('ShaderNodeMix')
    for socket, value in ((made.inputs[0], amount), (made.inputs[2], one), (made.inputs[3], two)):
        if isinstance(value, bpy.types.NodeSocket):
            tree.links.new(value, socket)
        else:
            socket.default_value = value
    return made.outputs[0]


def surface(name, texture, metres, tint, normal=1.0):
    made = bpy.data.materials.new(name)
    made.use_nodes = True
    tree = made.node_tree
    shader = next(entry for entry in tree.nodes if entry.type == 'BSDF_PRINCIPLED')
    place = tree.nodes.new('ShaderNodeUVMap')
    scale = node(tree, 'ShaderNodeMapping')
    scale.inputs['Scale'].default_value = (1 / metres, 1 / metres, 1)
    tree.links.new(place.outputs['UV'], scale.inputs['Vector'])
    uv = scale.outputs['Vector']
    colour = mix(tree, 'MULTIPLY', 1, picture(tree, texture + '_color', uv, False), (*tint, 1))
    bend = node(tree, 'ShaderNodeNormalMap', Strength=normal)
    tree.links.new(picture(tree, texture + '_normal', uv, True), bend.inputs['Color'])
    parts = tree.nodes.new('ShaderNodeSeparateColor')
    tree.links.new(picture(tree, texture + '_orm', uv, True), parts.inputs['Color'])
    return made, tree, shader, colour, bend.outputs['Normal'], parts.outputs['Green']


def iron():
    made, tree, shader, colour, normal, rough = surface('iron', 'iron', 0.55, (1, 1, 1), 0.7)
    grey = tree.nodes.new('ShaderNodeRGBToBW')
    tree.links.new(colour, grey.inputs['Color'])
    colour = mix(tree, 'MIX', blend(tree, grey.outputs['Val'], 0.15, 1), (0.03, 0.0315, 0.034, 1), (0.155, 0.16, 0.168, 1))
    rust = noise(tree, 11, 15, 0.6, 0.95)
    grime = noise(tree, 1.3, 8, 0.4, 0.66)
    colour = mix(tree, 'MIX', rust, colour, (0.075, 0.034, 0.018, 1))
    colour = mix(tree, 'MULTIPLY', 0.75, colour, mix(tree, 'MIX', grime, (0.6, 0.61, 0.63, 1), (1, 1, 1, 1)))
    tree.links.new(colour, shader.inputs['Base Color'])
    tree.links.new(blend(tree, rust, 0.92, 0.15), shader.inputs['Metallic'])
    tree.links.new(blend(tree, rust, blend(tree, rough, 0.2, 0.58), 0.82), shader.inputs['Roughness'])
    bevel = node(tree, 'ShaderNodeBevel', Radius=0.006)
    tree.links.new(normal, bevel.inputs['Normal'])
    tree.links.new(bevel.outputs['Normal'], shader.inputs['Normal'])
    return made


def brass():
    made, tree, shader, colour, normal, rough = surface('brass', 'iron', 0.4, (0.95, 0.62, 0.27), 0.8)
    age = noise(tree, 6, 12, 0.42, 0.62)
    tree.links.new(mix(tree, 'MIX', age, mix(tree, 'MULTIPLY', 1, colour, (0.75, 0.75, 0.75, 1)), (0.035, 0.026, 0.016, 1)), shader.inputs['Base Color'])
    tree.links.new(blend(tree, age, 0.95, 0.4), shader.inputs['Metallic'])
    tree.links.new(blend(tree, age, 0.3, 0.75), shader.inputs['Roughness'])
    bevel = node(tree, 'ShaderNodeBevel', Radius=0.008)
    tree.links.new(normal, bevel.inputs['Normal'])
    tree.links.new(bevel.outputs['Normal'], shader.inputs['Normal'])
    return made


def stone():
    made, tree, shader, colour, normal, rough = surface('stone', 'lichen_rock', 1.5, (0.5, 0.53, 0.58), 1.0)
    face = tree.nodes.new('ShaderNodeNewGeometry')
    split = tree.nodes.new('ShaderNodeSeparateXYZ')
    tree.links.new(face.outputs['Normal'], split.inputs['Vector'])
    up = node(tree, 'ShaderNodeMapRange', From_Min=0.25, From_Max=0.9)
    tree.links.new(split.outputs['Z'], up.inputs['Value'])
    patch = noise(tree, 2.4, 12, 0.47, 0.66)
    cover = tree.nodes.new('ShaderNodeMath')
    cover.operation = 'MAXIMUM'
    cover.inputs[1].default_value = 0
    reach = tree.nodes.new('ShaderNodeMath')
    reach.operation = 'MULTIPLY_ADD'
    tree.links.new(up.outputs['Result'], reach.inputs[0])
    reach.inputs[1].default_value = 0.75
    tree.links.new(blend(tree, patch, 0, 0.5), reach.inputs[2])
    tree.links.new(reach.outputs['Value'], cover.inputs[0])
    streak = noise(tree, 0.9, 10, 0.36, 0.68)
    island = tree.nodes.new('ShaderNodeNewGeometry')
    shade = node(tree, 'ShaderNodeMapRange', To_Min=0.7, To_Max=1.1)
    tree.links.new(island.outputs['Random Per Island'], shade.inputs['Value'])
    colour = mix(tree, 'MULTIPLY', 1, colour, shade.outputs['Result'])
    colour = mix(tree, 'MULTIPLY', 0.8, colour, mix(tree, 'MIX', streak, (0.3, 0.32, 0.35, 1), (1, 1, 1, 1)))
    colour = mix(tree, 'MIX', cover.outputs['Value'], colour, (0.022, 0.032, 0.014, 1))
    tree.links.new(colour, shader.inputs['Base Color'])
    tree.links.new(blend(tree, streak, 0.6, 0.95), shader.inputs['Roughness'])
    tree.links.new(normal, shader.inputs['Normal'])
    return made


def ground():
    made, tree, shader, colour, normal, rough = surface('ground', 'dark_cobble', 3.0, (0.42, 0.43, 0.46), 1.5)
    pool = noise(tree, 0.6, 5, 0.46, 0.62)
    tree.links.new(mix(tree, 'MULTIPLY', pool, colour, (0.5, 0.52, 0.55, 1)), shader.inputs['Base Color'])
    tree.links.new(blend(tree, pool, blend(tree, rough, 0.2, 0.6), 0.09), shader.inputs['Roughness'])
    flat = tree.nodes.new('ShaderNodeNewGeometry')
    lie = mix(tree, 'MIX', blend(tree, pool, 0, 0.72), normal, flat.outputs['Normal'])
    tree.links.new(lie, shader.inputs['Normal'])
    return made


def glow(name, colour, strength):
    made = bpy.data.materials.new(name)
    made.use_nodes = True
    tree = made.node_tree
    tree.nodes.clear()
    light = node(tree, 'ShaderNodeEmission', Strength=strength)
    light.inputs['Color'].default_value = (*colour, 1)
    end = tree.nodes.new('ShaderNodeOutputMaterial')
    tree.links.new(light.outputs['Emission'], end.inputs['Surface'])
    return made


def clouds():
    made = glow('clouds', (0, 0, 0), 1)
    tree = made.node_tree
    light = next(entry for entry in tree.nodes if entry.type == 'EMISSION')
    place = tree.nodes.new('ShaderNodeTexCoord')
    squash = node(tree, 'ShaderNodeMapping')
    squash.inputs['Scale'].default_value = (1.1, 2.6, 1)
    tree.links.new(place.outputs['Object'], squash.inputs['Vector'])
    cloud = node(tree, 'ShaderNodeTexNoise', Scale=0.055, Detail=14, Roughness=0.6, Distortion=0.7)
    tree.links.new(squash.outputs['Vector'], cloud.inputs['Vector'])
    ramp = tree.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.36
    ramp.color_ramp.elements[0].color = (0.004, 0.007, 0.013, 1)
    ramp.color_ramp.elements[1].position = 0.74
    ramp.color_ramp.elements[1].color = (0.05, 0.085, 0.135, 1)
    tree.links.new(cloud.outputs['Fac'], ramp.inputs['Fac'])
    tree.links.new(ramp.outputs['Color'], light.inputs['Color'])
    return made


def place(made, material):
    bpy.context.scene.collection.objects.link(made)
    if material is not None:
        made.data.materials.clear()
        made.data.materials.append(material)
    return made


def unwrap(made):
    mesh = made.data
    layer = mesh.uv_layers.active or mesh.uv_layers.new()
    turn = made.matrix_world
    for face in mesh.polygons:
        normal = (turn.to_3x3() @ face.normal).normalized()
        axis = max(range(3), key=lambda index: abs(normal[index]))
        for loop in face.loop_indices:
            at = turn @ mesh.vertices[mesh.loops[loop].vertex_index].co
            layer.data[loop].uv = ((at.y, at.z), (at.x, at.z), (at.x, at.y))[axis]


def solid(name, build, material, smooth=False):
    mesh = bpy.data.meshes.new(name)
    work = bmesh.new()
    build(work)
    work.normal_update()
    work.to_mesh(mesh)
    work.free()
    made = place(bpy.data.objects.new(name, mesh), material)
    if smooth:
        mesh.shade_smooth()
    unwrap(made)
    return made


def box(work, low, high, bevel=0.0, jitter=0.0):
    made = bmesh.ops.create_cube(work, size=1)['verts']
    size = [b - a for a, b in zip(low, high)]
    middle = [(a + b) / 2 for a, b in zip(low, high)]
    for vertex in made:
        vertex.co = Vector([vertex.co[i] * size[i] + middle[i] + random.uniform(-jitter, jitter) for i in range(3)])
    if bevel:
        edges = list({edge for vertex in made for edge in vertex.link_edges})
        bmesh.ops.bevel(work, geom=edges, offset=bevel, segments=2, affect='EDGES', profile=0.6)


def rod(work, start, end, radius, sides=10, tip=None):
    start, end = Vector(start), Vector(end)
    along = end - start
    turn = along.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    bmesh.ops.create_cone(work, cap_ends=True, segments=sides, radius1=radius, radius2=radius if tip is None else tip, depth=along.length, matrix=Matrix.Translation((start + end) / 2) @ turn)


def ball(work, at, radius, squash=1.0):
    bmesh.ops.create_uvsphere(work, u_segments=14, v_segments=9, radius=radius, matrix=Matrix.Translation(at) @ Matrix.Diagonal((1, squash, 1, 1)))


def spear(work, x, z, size):
    rod(work, (x, 0, z - 0.02), (x, 0, z + 0.03 * size), 0.03 * size, 12)
    ball(work, (x, 0, z + 0.05 * size), 0.034 * size)
    for low, high, start, end in ((0.07, 0.15, 0.012, 0.042), (0.15, 0.4, 0.042, 0.001)):
        made = bmesh.ops.create_cone(work, cap_ends=True, segments=4, radius1=start * size, radius2=end * size, depth=(high - low) * size, matrix=Matrix.Translation((x, 0, z + (low + high) / 2 * size)))['verts']
        for vertex in made:
            vertex.co.y *= 0.45


def strip(name, points, width, deep, material):
    curve = bpy.data.curves.new(name, 'CURVE')
    curve.dimensions = '3D'
    line = curve.splines.new('POLY')
    line.points.add(len(points) - 1)
    for target, (x, z) in zip(line.points, points):
        target.co = (x, 0, z, 1)
    curve.bevel_depth = width
    curve.bevel_resolution = 4
    made = bpy.data.objects.new(name, curve)
    bpy.context.scene.collection.objects.link(made)
    bpy.context.view_layer.update()
    mesh = bpy.data.meshes.new_from_object(made.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(made)
    for vertex in mesh.vertices:
        vertex.co.y *= deep / width
    made = place(bpy.data.objects.new(name, mesh), material)
    mesh.shade_smooth()
    unwrap(made)
    return made


def arch(x):
    part = 1 - min(abs(x) / GATE['hinge'], 1)
    ease = part * part * (3 - 2 * part)
    return GATE['side'] + (GATE['peak'] - GATE['side']) * ease


def scroll(cx, cz, size, spin, flip, turns=1.9):
    points = []
    for index in range(61):
        part = index / 60
        angle = spin + flip * part * turns * 2 * math.pi
        radius = size * (1 - part) ** 0.85 + 0.012
        points.append((cx + math.cos(angle) * radius, cz + math.sin(angle) * radius))
    return points


def leaf(side, metal, gilt):
    parts = []
    near = GATE['gap']
    far = GATE['hinge'] - 0.1

    def frame(work):
        box(work, (side * near if side > 0 else -near - 0.11, -0.055, GATE['foot']), (near + 0.11 if side > 0 else -near, 0.055, arch(0) + 0.06), 0.008)
        box(work, (far if side > 0 else -far - 0.13, -0.065, GATE['foot'] - 0.04), (far + 0.13 if side > 0 else -far, 0.065, arch(far) + 0.16), 0.01)
        for low, high, deep in ((GATE['foot'], GATE['foot'] + 0.15, 0.05), (LOCK['low'] - 0.07, LOCK['low'], 0.06), (LOCK['high'], LOCK['high'] + 0.07, 0.06), (LOCK['high'] + 0.28, LOCK['high'] + 0.32, 0.04)):
            box(work, (near if side > 0 else -far, -deep, low), (far if side > 0 else -near, deep, high), 0.007)
    parts.append(solid('frame', frame, metal))

    def cover(work):
        left, right = (0, 0.075) if side > 0 else (-0.075, 0)
        box(work, (left, -0.075, GATE['foot'] - 0.02), (right, -0.05, LOCK['high'] + 0.07))
    parts.append(solid('cover', cover, metal))

    def panels(work):
        box(work, (near + 0.05 if side > 0 else -far, -0.02, LOCK['low']), (far if side > 0 else -near - 0.05, 0.02, LOCK['high']))
        box(work, (near + 0.05 if side > 0 else -far, -0.012, GATE['foot'] + 0.1), (far if side > 0 else -near - 0.05, 0.012, LOCK['low'] - 0.05))
        cells = 3
        step = (far - near - 0.11) / cells
        for index in range(cells):
            low = near + 0.11 + step * index + 0.06
            high = low + step - 0.12
            left, right = (low, high) if side > 0 else (-high, -low)
            for bottom, top in ((GATE['foot'] + 0.24, 1.22), (1.4, LOCK['low'] - 0.16)):
                box(work, (left, -0.03, bottom), (right, 0.03, top), 0.02)
                box(work, (left + 0.11, -0.043, bottom + 0.11), (right - 0.11, 0.043, top - 0.11), 0.012)
            if index:
                edge = (low - 0.06) * side
                box(work, (edge - 0.04, -0.05, GATE['foot'] + 0.1), (edge + 0.04, 0.05, LOCK['low']), 0.006)
        box(work, (near if side > 0 else -far, -0.05, 1.26), (far if side > 0 else -near, 0.05, 1.36), 0.006)
    parts.append(solid('panels', panels, metal))

    def rivets(work):
        for level in (LOCK['low'] - 0.035, LOCK['high'] + 0.035, 1.31, GATE['foot'] + 0.075):
            count = 17
            for index in range(count):
                x = side * (near + 0.17 + (far - near - 0.2) * index / (count - 1))
                ball(work, (x, -0.062 if level > 2 else -0.052, level), 0.016, 0.7)
        for index in range(22):
            ball(work, (side * (near + 0.055), -0.057, 0.35 + index * 0.24), 0.014, 0.7)
    parts.append(solid('rivets', rivets, metal, True))

    def bars(work):
        count = int((far - near - 0.11) / GATE['pitch'])
        for index in range(1, count + 1):
            x = near + 0.11 + (far - near - 0.11) * index / (count + 1)
            ring = math.hypot(x, 0) < SUN['radius'] + 0.06
            top = arch(x)
            if ring:
                reach = math.sqrt(max((SUN['radius'] + 0.02) ** 2 - x * x, 0))
                rod(work, (side * x, 0, LOCK['high']), (side * x, 0, SUN['z'] - reach), GATE['bar'])
                rod(work, (side * x, 0, SUN['z'] + reach), (side * x, 0, top + 0.1), GATE['bar'])
            else:
                rod(work, (side * x, 0, LOCK['high']), (side * x, 0, top + 0.1), GATE['bar'])
                ball(work, (side * x, 0, (LOCK['high'] + top) / 2 + 0.12), 0.034, 0.9)
            spear(work, side * x, top + 0.08, 1.0 if index % 2 else 0.72)
        spear(work, side * (near + 0.055), arch(0) + 0.06, 1.3)
    parts.append(solid('bars', bars, metal, False))

    for lift, width in ((0.0, 0.03), (-0.2, 0.018)):
        points = [(side * (near + 0.05 + (far - near) * index / 60), arch(near + 0.05 + (far - near) * index / 60) + lift) for index in range(61)]
        parts.append(strip('rail', points, width, 0.045, metal))
    count = 15
    for index in range(count):
        x = near + 0.2 + (far - near - 0.26) * index / (count - 1)
        ringed = [(side * x + math.cos(turn / 24 * 2 * math.pi) * 0.092, LOCK['high'] + 0.175 + math.sin(turn / 24 * 2 * math.pi) * 0.092) for turn in range(25)]
        parts.append(strip('ring', ringed, 0.009, 0.016, metal))
    for x, size, spin, flip in ((1.28, 0.23, 0.5, 1), (1.82, 0.2, 2.6, -1), (2.32, 0.2, 0.5, 1), (2.8, 0.17, 2.6, -1)):
        parts.append(strip('scroll', [(side * a, b) for a, b in scroll(x, 3.92 + 0.08 * (2.8 - x), size, spin, flip)], 0.013, 0.02, metal))

    def half(angles, radius):
        return [(math.cos(angle) * radius * side, SUN['z'] + math.sin(angle) * radius) for angle in angles]
    sweep = [-math.pi / 2 + math.pi * index / 40 for index in range(41)]
    sweep = [angle for angle in sweep if math.cos(angle) * SUN['radius'] > near + 0.1]
    parts.append(strip('sun_rim', half(sweep, SUN['radius']), 0.032, 0.05, gilt))
    parts.append(strip('sun_inner', half([a for a in sweep if math.cos(a) * 0.3 > near + 0.1], 0.3), 0.022, 0.045, gilt))
    for index in range(9):
        angle = -math.pi / 2 + math.pi * (index + 0.5) / 9
        long = 0.57 if index % 2 == 0 else 0.48
        wave = []
        for part in range(17):
            along = 0.3 + (long - 0.3) * part / 16
            sway = math.sin(part / 16 * 2 * math.pi) * 0.02 * (index % 2)
            wave.append(((math.cos(angle) * along - math.sin(angle) * sway) * side, SUN['z'] + math.sin(angle) * along + math.cos(angle) * sway))
        if min(abs(x) for x, _ in wave) > near + 0.08:
            parts.append(strip('ray', wave, 0.017, 0.03, gilt))

    def disc(work):
        for angle in [index * math.pi / 14 - math.pi / 2 for index in range(15)]:
            x = max(math.cos(angle) * 0.19, near + 0.1)
            ball(work, (side * x, -0.02, SUN['z'] + math.sin(angle) * 0.19), 0.024, 0.8)
    parts.append(solid('disc', disc, gilt, True))

    def border(work):
        left, right = (near + 0.15, far - 0.06) if side > 0 else (-far + 0.06, -near - 0.15)
        for low, high in ((LOCK['low'] + 0.06, LOCK['low'] + 0.08), (LOCK['high'] - 0.08, LOCK['high'] - 0.06)):
            box(work, (left, -0.032, low), (right, 0.032, high), 0.004)
    parts.append(solid('border', border, gilt))

    def hinges(work):
        for level in (0.75, 2.95, 4.05):
            rod(work, (side * GATE['hinge'], 0, level - 0.17), (side * GATE['hinge'], 0, level + 0.17), 0.075, 20)
            rod(work, (side * GATE['hinge'], 0, level - 0.2), (side * GATE['hinge'], 0, level + 0.2), 0.05, 20)
    parts.append(solid('hinges', hinges, metal, False))
    return parts


def roughen(made, strength, size):
    cut = made.modifiers.new('cut', 'SUBSURF')
    cut.subdivision_type = 'SIMPLE'
    cut.levels = cut.render_levels = 3
    wear = bpy.data.textures.new('wear', 'CLOUDS')
    wear.noise_scale = size
    wear.noise_depth = 4
    push = made.modifiers.new('push', 'DISPLACE')
    push.texture = wear
    push.texture_coords = 'GLOBAL'
    push.strength = strength
    push.mid_level = 0.5


def masonry(work, left, right, front, back, bottom, top, course, ragged=0.0):
    level = bottom
    row = 0
    while level < top - 0.05:
        tall = min(course * random.uniform(0.86, 1.14), top - level)
        x = left - (course * random.uniform(0.2, 0.9) if row % 2 else 0)
        while x < right - 0.02:
            wide = course * random.uniform(1.25, 2.3)
            low, high = max(x, left), min(x + wide, right)
            if right - high < course * 0.4:
                high = right
            drop = ragged and level > top - ragged and random.random() < (level - top + ragged) / ragged
            if high - low > 0.06 and not drop:
                push = random.uniform(-0.022, 0.022)
                box(work, (low + 0.007, front + push, level + 0.007), (high - 0.007, back, level + tall - 0.007), 0.024, 0.009)
            x = high
        level += tall
        row += 1


def lantern(x, metal):
    y = -PIER['half'] - 0.34
    z = 3.75
    side = 1 if x > 0 else -1

    def cage(work):
        for dx in (-0.1, 0.1):
            for dy in (-0.1, 0.1):
                rod(work, (x + dx, y + dy, z - 0.2), (x + dx * 0.85, y + dy * 0.85, z + 0.2), 0.011)
        box(work, (x - 0.14, y - 0.14, z - 0.24), (x + 0.14, y + 0.14, z - 0.2), 0.008)
        bmesh.ops.create_cone(work, cap_ends=True, segments=4, radius1=0.21, radius2=0.03, depth=0.17, matrix=Matrix.Translation((x, y, z + 0.28)) @ Matrix.Rotation(math.pi / 4, 4, 'Z'))
        rod(work, (x, y, z + 0.35), (x, y, z + 0.5), 0.012)
        rod(work, (x, y - 0.03, z + 0.5), (x, -PIER['half'] + 0.02, z + 0.5), 0.02)
        rod(work, (x, y + 0.08, z + 0.5), (x, -PIER['half'] + 0.02, z + 0.2), 0.014)
        box(work, (x - 0.06, -PIER['half'] - 0.03, z + 0.1), (x + 0.06, -PIER['half'] + 0.03, z + 0.6), 0.008)
    made = [solid('lantern', cage, metal)]
    made.append(solid('flame', lambda work: bmesh.ops.create_uvsphere(work, u_segments=16, v_segments=12, radius=0.05, matrix=Matrix.Translation((x, y, z - 0.04)) @ Matrix.Diagonal((0.8, 0.8, 1.6, 1))), glow('flame', (1, 0.42, 0.12), 60), True))
    data = bpy.data.lights.new('lantern', 'POINT')
    data.energy = 170
    data.color = (1, 0.5, 0.2)
    data.shadow_soft_size = 0.06
    light = bpy.data.objects.new('lantern', data)
    light.location = (x, y - 0.02, z - 0.02)
    bpy.context.scene.collection.objects.link(light)
    return made


def stonework(rock, metal):
    made = []
    for side in (-1, 1):
        x = side * PIER['x']
        half = PIER['half']

        def pier(work):
            masonry(work, x - half - 0.12, x + half + 0.12, -half - 0.12, half + 0.12, 0, 0.62, 0.6)
            masonry(work, x - half, x + half, -half, half, 0.62, PIER['tall'] - 0.55, 0.46)
            for low, high, out in ((0.55, 0.42, 0.06), (0.42, 0.2, 0.16), (0.2, 0.0, 0.24)):
                masonry(work, x - half - out, x + half + out, -half - out, half + out, PIER['tall'] - low, PIER['tall'] - high, 0.5)
        shape = solid('pier', pier, rock)
        roughen(shape, 0.05, 0.3)
        made.append(shape)

        def wall(work):
            left, right = sorted((side * (PIER['x'] + half - 0.05), side * WALL['end']))
            masonry(work, left, right, -WALL['deep'] + 0.25, WALL['deep'], 0, WALL['tall'], 0.44, 0.5)
        shape = solid('wall', wall, rock)
        roughen(shape, 0.06, 0.35)
        made.append(shape)

        def rubble(work):
            for index in range(26):
                size = random.uniform(0.07, 0.3) ** 1.1
                at = Vector((side * random.uniform(PIER['x'] + 0.6, 10), random.uniform(-2.6, -0.5), size * 0.35))
                verts = bmesh.ops.create_icosphere(work, subdivisions=2, radius=size)['verts']
                stretch = [random.uniform(0.7, 1.3), random.uniform(0.7, 1.2), random.uniform(0.45, 0.8)]
                turn = Matrix.Rotation(random.uniform(0, 6), 3, 'Z')
                for vertex in verts:
                    vertex.co = turn @ Vector([vertex.co[i] * stretch[i] * random.uniform(0.9, 1.08) for i in range(3)]) + at
        shape = solid('rubble', rubble, rock)
        roughen(shape, 0.05, 0.2)
        made.append(shape)
        made.extend(lantern(x, metal))
    return made


def grow(splines, at, heading, length, radius, level):
    points = [(at.copy(), radius)]
    steps = 7
    for step in range(1, steps + 1):
        sway = Vector([random.gauss(0, 1) for _ in range(3)]) * (0.16 if level else 0.07)
        heading = (heading + sway + Vector((0, 0, 0.05 if level < 3 else -0.05))).normalized()
        at = at + heading * length / steps
        thin = radius * (1 - 0.5 * step / steps)
        points.append((at.copy(), thin))
        if level < 5 and step > (2 if level else 4) and random.random() < (0.5 if level else 0.8):
            side = heading.cross(Vector([random.gauss(0, 1) for _ in range(3)])).normalized()
            away = (heading * random.uniform(0.5, 0.95) + side * random.uniform(0.55, 0.95)).normalized()
            grow(splines, at, away, length * random.uniform(0.42, 0.66), thin * random.uniform(0.5, 0.72), level + 1)
    splines.append(points)
    if level < 5:
        for _ in range(2):
            side = Vector([random.gauss(0, 0.45) for _ in range(3)])
            grow(splines, at, (heading + side).normalized(), length * random.uniform(0.5, 0.7), radius * 0.46, level + 1)


def trees(bark):
    made = []
    for x, y, tall, seed in ((-7.6, 7, 4.6, 3), (8.2, 8, 5.0, 11), (-12.5, 14, 6.0, 5), (14, 16, 6.2, 8), (-6.5, 24, 6.4, 21), (7.4, 27, 6.6, 14)):
        random.seed(seed)
        splines = []
        grow(splines, Vector((x, y, -0.1)), Vector((random.uniform(-0.12, 0.12), 0, 1)), tall, tall * 0.055, 0)
        curve = bpy.data.curves.new('tree', 'CURVE')
        curve.dimensions = '3D'
        curve.bevel_depth = 1
        curve.bevel_resolution = 2
        for points in splines:
            line = curve.splines.new('POLY')
            line.points.add(len(points) - 1)
            for target, (at, radius) in zip(line.points, points):
                target.co = (*at, 1)
                target.radius = max(radius, 0.006)
        curve.materials.append(bark)
        tree = bpy.data.objects.new('tree', curve)
        bpy.context.scene.collection.objects.link(tree)
        made.append(tree)
    random.seed(SEED)
    return made


def bark():
    made = bpy.data.materials.new('bark')
    made.use_nodes = True
    shader = next(entry for entry in made.node_tree.nodes if entry.type == 'BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value = (0.018, 0.017, 0.016, 1)
    shader.inputs['Roughness'].default_value = 0.8
    return made


def lamp(kind, at, aim, size, power, colour):
    data = bpy.data.lights.new('lamp', kind)
    data.energy = power
    data.color = colour
    if kind == 'AREA':
        data.size = size
    else:
        data.shadow_soft_size = size
        data.spot_size = math.radians(75)
        data.spot_blend = 0.8
    made = bpy.data.objects.new('lamp', data)
    made.location = at
    made.rotation_euler = (Vector(aim) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(made)
    return made


def air(density):
    made = solid('air', lambda work: box(work, (-30, -5, -0.5), (30, 45, 22)), None)
    fog = bpy.data.materials.new('air')
    fog.use_nodes = True
    tree = fog.node_tree
    tree.nodes.clear()
    haze = node(tree, 'ShaderNodeVolumeScatter', Density=density, Anisotropy=0.55)
    haze.inputs['Color'].default_value = (0.72, 0.84, 1, 1)
    end = tree.nodes.new('ShaderNodeOutputMaterial')
    tree.links.new(haze.outputs['Volume'], end.inputs['Volume'])
    made.data.materials.append(fog)
    return made


def use_gpu(scene):
    settings = bpy.context.preferences.addons['cycles'].preferences
    for backend in GPU_BACKENDS:
        try:
            settings.compute_device_type = backend
        except TypeError:
            continue
        settings.get_devices()
        if any(device.type == backend for device in settings.devices):
            for device in settings.devices:
                device.use = device.type == backend
            scene.cycles.device = 'GPU'
            return
    scene.cycles.device = 'CPU'


def camera(scene):
    lens = bpy.data.cameras.new('eye')
    eye = bpy.data.objects.new('eye', lens)
    scene.collection.objects.link(eye)
    scene.camera = eye
    eye.location = (0, -VIEW['distance'], VIEW['eye'])
    eye.rotation_euler = (math.pi / 2, 0, 0)
    lens.lens = lens.sensor_width * VIEW['distance'] / VIEW['wide']
    lens.shift_y = (VIEW['middle'] - VIEW['eye']) / VIEW['wide']
    lens.clip_end = 200


def render(scene, name, clear):
    scene.render.film_transparent = clear
    scene.render.image_settings.color_mode = 'RGBA' if clear else 'RGB'
    scene.render.filepath = os.path.join(OUT, name + '.png')
    bpy.ops.render.render(write_still=True)


def mist():
    wide, tall = 1024, 256
    grain = numpy.random.default_rng(SEED).standard_normal((tall * 2, wide))
    across = numpy.fft.fftfreq(wide) * wide
    down = numpy.fft.fftfreq(tall * 2) * tall * 2
    reach = numpy.hypot(across[None, :], down[:, None] * 0.55)
    reach[0, 0] = 1
    weight = reach ** -1.9
    weight[0, 0] = 0
    field = numpy.real(numpy.fft.ifft2(numpy.fft.fft2(grain) * weight))[:tall]
    low, high = numpy.percentile(field, (25, 99.5))
    fade = numpy.sin(numpy.linspace(0, math.pi, tall)) ** 1.4
    cover = numpy.clip((field - low) / (high - low), 0, 1) ** 1.2 * fade[:, None]
    pixels = numpy.empty((tall, wide, 4), dtype=numpy.float32)
    pixels[..., :3] = (0.6, 0.72, 0.86)
    pixels[..., 3] = cover
    image = bpy.data.images.new('mist', wide, tall, alpha=True)
    image.pixels.foreach_set(pixels.ravel())
    image.filepath_raw = os.path.join(OUT, 'mist.png')
    image.file_format = 'PNG'
    image.save()


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    metal, gilt, rock = iron(), brass(), stone()
    leaves = leaf(-1, metal, gilt) + leaf(1, metal, gilt)
    stones = stonework(rock, metal)
    rest = list(stones)
    rest.append(solid('ground', lambda work: box(work, (-40, -20, -0.4), (40, 60, 0)), ground()))
    rest.extend(trees(bark()))
    sky = solid('sky', lambda work: box(work, (-70, -30, 0), (70, 50, 0.01)), clouds())
    sky.matrix_world = Matrix.Translation((0, 58, 4)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
    haze = air(0.02)
    rest.extend((sky, haze))

    world = bpy.data.worlds.new('night')
    scene.world = world
    world.use_nodes = True
    back = next(entry for entry in world.node_tree.nodes if entry.type == 'BACKGROUND')
    back.inputs[0].default_value = (0.02, 0.034, 0.06, 1)
    back.inputs[1].default_value = 0.7
    lamp('SPOT', (0.8, 26, 5.5), (0, 0, 2.6), 1.2, 24000, (0.55, 0.76, 1))
    lamp('AREA', (-7, -13, 9), (0, 0, 2.2), 6, 2600, (0.5, 0.68, 1))
    lamp('AREA', (7, -11, 4), (1, 0, 1.6), 5, 800, (0.55, 0.7, 1))

    camera(scene)
    scene.render.engine = 'CYCLES'
    use_gpu(scene)
    scene.cycles.samples = SAMPLES
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = 'OPENIMAGEDENOISE'
    scene.cycles.max_bounces = 6
    scene.cycles.volume_bounces = 1
    scene.cycles.sample_clamp_indirect = 4
    scene.render.use_persistent_data = True
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.render.image_settings.file_format = 'PNG'
    scene.render.resolution_x = WIDE
    scene.render.resolution_y = round(WIDE / VIEW['ratio'])

    if 'mist' in PASSES:
        mist()
    if 'whole' in PASSES:
        render(scene, 'whole', False)
    if 'scene' in PASSES:
        for entry in leaves:
            entry.visible_camera = False
        render(scene, 'scene', False)
        for entry in leaves:
            entry.visible_camera = True
    if 'leaves' in PASSES:
        for entry in rest:
            entry.visible_camera = False
        render(scene, 'leaves', True)
        for entry in rest:
            entry.visible_camera = True
    if 'stones' in PASSES:
        for entry in [*leaves, *rest]:
            entry.hide_render = entry not in stones
        render(scene, 'stones', True)


main()
