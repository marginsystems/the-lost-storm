import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform

SAMPLES = 23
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
        profile = [(1411, 56, -136), (1360, 58, -143), (1300, 63, -157),
                   (1240, 74, -176), (1160, 85, -196), (1080, 88, -200),
                   (1040, 85, -197), (1015, 82, -195), (990, 79, -190)]
        for i in range(18):
            lane = (i - 8.5) / 8.5
            path = []
            for j, (y, span, depth) in enumerate(profile):
                wave = math.sin(j * 1.13 + i * 2.4)
                x = lane * span + wave * (2 + j * 0.68)
                z = depth + 24 * lane ** 2
                path.append((x, y, z))
            yield path[:6 + i % 4], (lane * 0.62, 0, -1), 2.4 if i % 3 == 0 else 5.6
    else:
        for sign in (-1, 1):
            for i in range(6):
                path = [(86, 1394, -45), (89, 1340, -55), (98, 1275, -69),
                        (127, 1210, -85), (161, 1140, -95), (175, 1050, -100),
                        (166, 970, -100), (136, 887, -91)]
                yield [(sign * x, y, z + (i - 2.5) * 7 + 5 * math.sin(j + i))
                       for j, (x, y, z) in enumerate(path[:6 + i % 3])], (sign, 0, -0.36), 1.9 if i % 2 else 4.3
            for i in range(3):
                lane = (i + 0.5) / 5
                path = [(7, 1524, -31), (38, 1512, -75), (66, 1483, -107),
                        (81, 1451, -125), (86, 1416, -133), (87, 1386, -107)]
                yield [(sign * x * lane, y, z + lane ** 2 * j * 13)
                       for j, (x, y, z) in enumerate(path[:5])], (sign * lane, 0.35, -1), 2.6


def cards(name, payload):
    positions = [Vector(point) for point in payload['positions']]
    indices = payload['indices']
    faces = list(zip(*[iter(indices)] * 3))
    surface = BVHTree.FromPolygons(positions, faces, all_triangles=True)
    guides, settings = [], []
    for i, (path, facing, width) in enumerate(groom(name)):
        axis = Vector(facing).normalized()
        guide = []
        for j, point in enumerate(path):
            contact = surface.find_nearest(Vector(point) * 0.001)[0]
            t = j / (len(path) - 1)
            lift = (0.004 + 0.002 * (i % 4)) * math.sin(math.pi * t)
            if j == 0:
                lift = -0.003
            if j == len(path) - 1:
                lift = 0.001 if i % 2 else -0.003
            guide.append(contact + axis * lift)
        guides.append(guide)
        settings.append((axis, width * 0.001))
    rows = []
    for i, points in enumerate(sample_groom(name, guides)):
        axis, width = settings[i]
        for j, center in enumerate(points):
            t = j / (SAMPLES - 1)
            tangent = (points[min(j + 1, SAMPLES - 1)] - points[max(0, j - 1)]).normalized()
            facing = axis.copy()
            if name == 'hair_crown' and i % 9 >= 6:
                facing = (center - Vector((0, 1.415, -0.026))).normalized()
            across = tangent.cross(facing).normalized()
            normal = across.cross(tangent).normalized()
            twist = 0.35 * math.sin(5 * t + i * 2.3)
            across = (across + twist * normal).normalized()
            normal = across.cross(tangent).normalized()
            half = width * min(1, 0.35 + 4 * t) * (1 - 0.985 * t ** 2.4)
            contact, _, face, _ = surface.find_nearest(center)
            triangle = faces[face]
            bary = barycentric_transform(contact, *(positions[k] for k in triangle), *AXES)
            for side in (-1, 1):
                point = center + across * (half * side)
                uv = [0.395 + 0.004 * (i % 7) + side * width * 0.72, 0.182 + t * 0.175]
                rows.append([*point, *uv, *normal, *across, 1, *triangle, *bary])
    return rows


path = Path(sys.argv[-1])
data = json.loads(path.read_text())
path.write_text(json.dumps({name: cards(name, payload) for name, payload in data.items()}, allow_nan=False))
