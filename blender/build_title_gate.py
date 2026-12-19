import math
import os
import sys

import bpy
from mathutils import Vector

MODELS, OUT = sys.argv[sys.argv.index('--') + 1:][:2]

SPAN = 12.2
PIVOT = SPAN / 2 - 0.62
LEAF = {'tip': 0.045, 'stock': 5.42}
SHAFT = 1.1
HEIGHT = {'lower': 3.42, 'upper': 3.74}
TEETH = {'crown': 30, 'pinion': 14, 'driven': 24, 'driver': 12}
SWING = math.radians(78)
VIEW = {'left': -7.6, 'bottom': -0.3, 'top': 4.6, 'pixels': 200, 'eye': 1.7, 'distance': 26}
GEARS = {'left': -7.4, 'right': -4.6, 'bottom': 3.2, 'top': 4.4, 'frames': 20}
SAMPLES = {'still': 96, 'gears': 40}
GPU_BACKENDS = ('METAL', 'OPTIX', 'CUDA', 'HIP', 'ONEAPI')
TONES = {
    'main': ((0.16, 0.17, 0.2), 0, 0.8),
    'base': ((0.07, 0.085, 0.11), 0.1, 0.7),
    'band': ((0.1, 0.115, 0.14), 0.9, 0.42),
    'trim': ((0.5, 0.33, 0.13), 1, 0.32),
}


def material(name, colour, metallic, roughness):
    made = bpy.data.materials.new('gate_' + name)
    made.use_nodes = True
    tree = made.node_tree
    shader = next(node for node in tree.nodes if node.type == 'BSDF_PRINCIPLED')
    shader.inputs['Metallic'].default_value = metallic
    noise = tree.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 6
    noise.inputs['Detail'].default_value = 10
    place = tree.nodes.new('ShaderNodeTexCoord')
    tree.links.new(place.outputs['Object'], noise.inputs['Vector'])
    wear = tree.nodes.new('ShaderNodeMapRange')
    wear.inputs['To Min'].default_value = roughness - 0.14
    wear.inputs['To Max'].default_value = roughness + 0.2
    tree.links.new(noise.outputs[0], wear.inputs['Value'])
    tree.links.new(wear.outputs[0], shader.inputs['Roughness'])
    ramp = tree.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.3
    ramp.color_ramp.elements[1].position = 0.75
    ramp.color_ramp.elements[0].color = (*[value * 0.45 for value in colour], 1)
    ramp.color_ramp.elements[1].color = (*[value * 1.25 for value in colour], 1)
    tree.links.new(noise.outputs[0], ramp.inputs[0])
    tree.links.new(ramp.outputs[0], shader.inputs['Base Color'])
    bump = tree.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.12
    bump.inputs['Distance'].default_value = 0.03
    tree.links.new(noise.outputs[0], bump.inputs['Height'])
    tree.links.new(bump.outputs[0], shader.inputs['Normal'])
    return made


def load(name, materials):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(MODELS, 'drive_' + name + '.glb'))
    added = [made for made in bpy.data.objects if made not in before]
    mount = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(mount)
    for made in added:
        if made.parent is None:
            made.parent = mount
        if made.type == 'MESH':
            for slot in made.material_slots:
                slot.material = materials[slot.material.name.split('.')[0]]
    return mount


def lamp(at, size, power, colour):
    data = bpy.data.lights.new('lamp', 'AREA')
    data.size = size
    data.energy = power
    data.color = colour
    made = bpy.data.objects.new('lamp', data)
    made.location = at
    made.rotation_euler = (Vector((-3.5, 0, 2)) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(made)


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
                device.use = device.type in (backend, 'CPU')
            scene.cycles.device = 'GPU'
            return
    scene.cycles.device = 'CPU'


def meshes(mounts):
    return [child for mount in mounts for child in mount.children_recursive if child.type == 'MESH']


def show(shown, held, everything):
    for mesh in meshes(everything):
        mesh.hide_render = True
        mesh.is_holdout = False
    for mesh in meshes(shown + held):
        mesh.hide_render = False
    for mesh in meshes(held):
        mesh.is_holdout = True


def crop(scene, left, right, bottom, top):
    wide = -2 * VIEW['left']
    tall = VIEW['top'] - VIEW['bottom']
    scene.render.border_min_x = (left - VIEW['left']) / wide
    scene.render.border_max_x = (right - VIEW['left']) / wide
    scene.render.border_min_y = (bottom - VIEW['bottom']) / tall
    scene.render.border_max_y = (top - VIEW['bottom']) / tall


def render(scene, name, samples):
    scene.cycles.samples = samples
    scene.render.filepath = os.path.join(OUT, name + '.png')
    bpy.ops.render.render(write_still=True)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    materials = {name: material(name, *tone) for name, tone in TONES.items()}
    leaf = load('leaf', materials)
    leaf.location = (-PIVOT, 0, 0)
    leaf.scale.x = (PIVOT - LEAF['tip']) / LEAF['stock']
    pier = load('pier', materials)
    pier.location = (-PIVOT - SHAFT, 0, 0)
    pier.scale.x = -1
    crown, pinion, arbor, ratchet = gears = [load(name, materials) for name in ('crown', 'pinion', 'arbor', 'ratchet')]
    crown.location = (-PIVOT, 0, HEIGHT['lower'])
    pinion.location = (-PIVOT - SHAFT, 0, HEIGHT['lower'])
    arbor.location = (-PIVOT - SHAFT, 0, HEIGHT['upper'])
    ratchet.location = (-PIVOT - SHAFT, -0.9, HEIGHT['upper'])
    everything = [leaf, pier, *gears]

    world = bpy.data.worlds.new('night')
    scene.world = world
    world.use_nodes = True
    sky = next(node for node in world.node_tree.nodes if node.type == 'BACKGROUND')
    sky.inputs[0].default_value = (0.03, 0.055, 0.1, 1)
    lamp((-2, -9, 9), 5, 760, (0.6, 0.79, 1))
    lamp((-1, -7, 0.6), 3, 190, (1, 0.72, 0.42))
    lamp((0, 5, 5), 5, 1500, (0.42, 0.74, 1))

    lens = bpy.data.cameras.new('eye')
    eye = bpy.data.objects.new('eye', lens)
    scene.collection.objects.link(eye)
    scene.camera = eye
    wide = -2 * VIEW['left']
    tall = VIEW['top'] - VIEW['bottom']
    eye.location = (0, -VIEW['distance'], VIEW['eye'])
    eye.rotation_euler = (math.pi / 2, 0, 0)
    lens.lens = lens.sensor_width * VIEW['distance'] / wide
    lens.shift_y = ((VIEW['top'] + VIEW['bottom']) / 2 - VIEW['eye']) / wide

    scene.render.engine = 'CYCLES'
    scene.cycles.use_denoising = True
    scene.render.use_persistent_data = True
    use_gpu(scene)
    scene.render.film_transparent = True
    scene.render.use_border = True
    scene.render.use_crop_to_border = True
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.resolution_x = round(wide * VIEW['pixels'])
    scene.render.resolution_y = round(tall * VIEW['pixels'])

    crop(scene, VIEW['left'], 0, VIEW['bottom'], VIEW['top'])
    show([leaf], [], everything)
    render(scene, 'leaf', SAMPLES['still'])
    show([pier], [], everything)
    render(scene, 'pier', SAMPLES['still'])

    crop(scene, GEARS['left'], GEARS['right'], GEARS['bottom'], GEARS['top'])
    show(gears, [pier], everything)
    for frame in range(GEARS['frames']):
        hinge = SWING * frame / (GEARS['frames'] - 1)
        shaft = -hinge * TEETH['crown'] / TEETH['pinion']
        crown.rotation_euler.z = hinge
        pinion.rotation_euler.z = math.pi / TEETH['pinion'] + shaft
        arbor.rotation_euler.z = shaft - math.pi / 2
        ratchet.rotation_euler.z = math.pi / 2 + math.pi / TEETH['driver'] - shaft * TEETH['driven'] / TEETH['driver']
        render(scene, f'gears_{frame:02d}', SAMPLES['gears'])


main()
