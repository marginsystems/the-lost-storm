import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform

SAMPLES = 23
SUNK = -0.005
ROOTED = 0.16
LOOSE = 0.3
SEAMS = [
    ([(14, 1474, 72), (22, 1453, 77), (27, 1439, 78), (33, 1422, 76), (39, 1408, 71), (45, 1395, 63), (49, 1386, 57)], (0.55, 0, 1), 4),
    ([(-32, 1478, 57), (-33, 1462, 63), (-33, 1446, 65), (-33, 1430, 63), (-35, 1416, 59), (-39, 1400, 56), (-43, 1382, 52)], (-0.5, 0, 1), 4),
]
SEAMS += [([(x, y, z - (1415 - y) * 0.3) for y in (1452, 1434, 1415, 1392, 1366, 1338)], (x * 0.011, 0, -1), 5)
          for x, z in ((-61, -98), (-34, -121), (0, -128), (34, -121), (61, -98))]
SEAMS += [([(sign * x, y, z) for x, y, z in ((60, 1464, 44), (68, 1448, 41), (74, 1433, 38), (77, 1420, 35), (78, 1408, 31), (80, 1394, 29), (81, 1376, 26), (81, 1356, 22))],
           (sign * 0.9, 0, 0.45), 4) for sign in (-1, 1)]
AXES = [Vector(axis) for axis in ((1, 0, 0), (0, 1, 0), (0, 0, 1))]


def sample_groom(name, guides):
    hair = bpy.data.hair_curves.new(name)
    hair.add_curves([len(guide) for guide in guides])
    hair.set_types(type='CATMULL_ROM')
    for strand, guide in zip(hair.curves, guides):
        for point, co in zip(strand.points, guide):
            point.position = co
    obj = bpy.data.objects.new(name, hair)
    bpy.context.collection.objects.link(obj)
    tree = bpy.data.node_groups.new(name, 'GeometryNodeTree')
    for direction in ('INPUT', 'OUTPUT'):
        tree.interface.new_socket(name='Geometry', in_out=direction, socket_type='NodeSocketGeometry')
    source = tree.nodes.new('GeometryNodeObjectInfo')
    source.inputs['Object'].default_value = obj
    obj = bpy.data.objects.new(name + ' cards', bpy.data.meshes.new(name))
    bpy.context.collection.objects.link(obj)
    resample = tree.nodes.new('GeometryNodeResampleCurve')
    resample.inputs['Count'].default_value = SAMPLES
    edges = tree.nodes.new('GeometryNodeCurveToMesh')
    output = tree.nodes.new('NodeGroupOutput')
    tree.links.new(source.outputs['Geometry'], resample.inputs[0])
    tree.links.new(resample.outputs[0], edges.inputs[0])
    tree.links.new(edges.outputs[0], output.inputs[0])
    obj.modifiers.new('Sample guides', 'NODES').node_group = tree
    evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = evaluated.to_mesh()
    samples = [vertex.co.copy() for vertex in mesh.vertices]
    evaluated.to_mesh_clear()
    if len(samples) != SAMPLES * len(guides):
        raise ValueError('Unexpected guide sample count')
    return [samples[i:i + SAMPLES] for i in range(0, len(samples), SAMPLES)]


def groom(name):
    if name == 'hair':
        profile = [(1432, 44, -124), (1392, 52, -139), (1340, 58, -146), (1280, 66, -162),
                   (1200, 78, -186), (1120, 88, -200), (1040, 92, -200),
                   (970, 90, -196), (910, 86, -190), (860, 82, -184)]
        for i in range(12):
            lane = (i - 5.5) / 5.5
            path = []
            for j, (y, span, depth) in enumerate(profile):
                wave = math.sin(j * 0.94 + i * 2.4)
                x = lane * span + wave * (1 + j)
                z = depth + 24 * lane ** 2
                path.append((x, y, z))
            yield path[:8 + i % 3], (lane * 0.62, 0, -1), 6.5 if i % 3 == 0 else 9
    else:
        for sign in (-1, 1):
            for i in range(5):
                path = [(88, 1372, -50), (92, 1320, -60), (104, 1255, -74),
                        (133, 1190, -88), (164, 1120, -97), (176, 1040, -100),
                        (168, 965, -100), (142, 895, -92)]
                yield [(sign * x, y, z + (i - 2) * 11 + 6 * math.sin(j + i))
                       for j, (x, y, z) in enumerate(path[:6 + i % 3])], (sign, 0, -0.36), 6 if i % 2 else 8
        yield from SEAMS


def rise(t, i):
    level = 0.0012 + 0.0008 * (i % 4)
    if t < ROOTED:
        return SUNK + (level - SUNK) * (t / ROOTED)
    return level + (0.0025 if i % 2 else 0.001) * max(0, (t - 0.7) / 0.3)


def draped(surface, points, axis):
    depths = []
    for point in points:
        hit = surface.ray_cast(point + axis * 0.06, -axis, 0.085)[0]
        depths.append((hit if hit is not None else point).dot(axis))
    held = [max(depths[max(0, j - 1):j + 2]) for j in range(len(depths))]
    eased = [sum(held[max(0, j - 2):j + 3]) / len(held[max(0, j - 2):j + 3]) for j in range(len(held))]
    share = [min(1, j / (len(depths) - 1) / LOOSE) for j in range(len(depths))]
    return [depth + (ease - depth) * part for depth, ease, part in zip(depths, eased, share)]


def cards(name, payload):
    positions = [Vector(point) for point in payload['positions']]
    indices = payload['indices']
    faces = list(zip(*[iter(indices)] * 3))
    surface = BVHTree.FromPolygons(positions, faces, all_triangles=True)
    guides, settings = [], []
    for path, facing, width in groom(name):
        guides.append([Vector(point) * 0.001 for point in path])
        settings.append((Vector(facing).normalized(), width * 0.001))
    rows = []
    for i, points in enumerate(sample_groom(name, guides)):
        axis, width = settings[i]
        edges = []
        for side in (-1, 1):
            edge = []
            for j, center in enumerate(points):
                t = j / (SAMPLES - 1)
                tangent = (points[min(j + 1, SAMPLES - 1)] - points[max(0, j - 1)]).normalized()
                half = width * min(1, 0.1 + 3.4 * t) * (1 - 0.4 * t ** 3)
                edge.append(center + tangent.cross(axis).normalized() * (half * side))
            depths = draped(surface, edge, axis)
            edges.append([point + axis * (depths[j] + rise(j / (SAMPLES - 1), i) - point.dot(axis)) for j, point in enumerate(edge)])
        for j, center in enumerate(points):
            left, right = edges[0][j], edges[1][j]
            across = (right - left).normalized()
            k = min(j + 1, SAMPLES - 1), max(0, j - 1)
            tangent = (edges[0][k[0]] + edges[1][k[0]] - edges[0][k[1]] - edges[1][k[1]]).normalized()
            normal = across.cross(tangent).normalized()
            contact, _, face, _ = surface.find_nearest((left + right) / 2)
            triangle = faces[face]
            bary = barycentric_transform(contact, *(positions[n] for n in triangle), *AXES)
            for side, point in ((-1, left), (1, right)):
                rows.append([*point, side, j / (SAMPLES - 1), *normal, *across, 1, *triangle, *bary])
    return rows


path = Path(sys.argv[-1])
data = json.loads(path.read_text())
path.write_text(json.dumps({name: cards(name, payload) for name, payload in data.items()}, allow_nan=False))
