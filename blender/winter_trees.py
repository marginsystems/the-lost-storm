import math
from random import Random
from typing import NamedTuple

from bmesh.types import BMVert
from mathutils import Vector

from environment_kit import Kit


class Habit(NamedTuple):
    seed: int
    height: float
    spread: float
    twist: float
    lift: float
    pendant: float
    leaders: int


ENGLISH_OAK = Habit(44, 7.55, 2.55, 0.42, 0.12, 0.0, 3)
WHITE_WILLOW = Habit(91, 5.34, 2.05, 0.24, 0.18, 0.58, 5)
COMMON_ASH = Habit(120, 3.65, 1.75, 0.18, 0.29, 0.0, 2)
UP = Vector((0, 0, 1))
GOLDEN_ANGLE = math.pi * (3 - math.sqrt(5))


def radial(angle: float) -> Vector:
    return Vector((math.cos(angle), math.sin(angle), 0))


def grow(kit: Kit, habit: Habit) -> None:
    rng = Random(habit.seed)
    mesh = kit.mesh("bark")
    uv = mesh.loops.layers.uv.verify()

    def wood(points: list[Vector], radii: list[float], sides: int) -> None:
        frame = (points[1] - points[0]).orthogonal().normalized()
        previous: list[BMVert] = []
        grain = rng.uniform(0, 1.2)
        phase = rng.uniform(0, math.tau)
        circumference = math.tau * radii[0]
        for i, center in enumerate(points):
            axis = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
            frame = (frame - axis * frame.dot(axis)).normalized()
            cross = axis.cross(frame)
            ring: list[BMVert] = []
            for j in range(sides):
                angle = math.tau * j / sides
                ridge = 1 + 0.08 * math.cos(3 * angle + phase) + 0.055 * math.sin(7 * angle + i * 0.23)
                direction = frame * math.cos(angle) + cross * math.sin(angle)
                ring.append(mesh.verts.new(center + direction * radii[i] * ridge))
            if previous:
                end = grain + (center - points[i - 1]).length
                for j in range(sides):
                    k = (j + 1) % sides
                    face = mesh.faces.new((previous[j], previous[k], ring[k], ring[j]))
                    face.smooth = True
                    for loop, u, v in zip(face.loops, (j, j+1, j+1, j), (grain, grain, end, end)):
                        loop[uv].uv = (u * circumference / sides, v)
                grain = end
            previous = ring
        cap = mesh.faces.new(previous)
        for loop in cap.loops:
            offset = loop.vert.co - points[-1]
            loop[uv].uv = (offset.dot(frame), offset.dot(cross))

    def shoot(origin: Vector, heading: Vector, length: float, radius: float, order: int) -> None:
        steps = (4, 6, 9)[order]
        path = [origin.copy()]
        direction = heading.normalized()
        bend = rng.uniform(-1, 1)
        for i in range(steps):
            side = radial(rng.uniform(0, math.tau))
            gravity = habit.lift if order else 0.05 - habit.pendant
            direction = (direction + side * habit.twist + UP * (gravity + rng.uniform(-0.17, 0.17))
                         + UP.cross(direction) * (bend * 0.11)).normalized()
            path.append(path[-1] + direction * (length / steps))
        widths = [radius * (1 - 0.90 * i / steps) for i in range(steps + 1)]
        widths[0] *= 1.26
        wood(path, widths, (3, 5, 10)[order])
        if order == 0:
            return
        angle = rng.uniform(0, math.tau)
        for index in ((2, 4, 5) if order == 1 else (3, 5, 6, 8)):
            angle += GOLDEN_ANGLE
            parent = (path[index] - path[index-1]).normalized()
            branch = parent * 0.66 + radial(angle) + UP * rng.uniform(-0.32, 0.48)
            shoot(path[index], branch, length * rng.uniform(0.35, 0.66), widths[index] * 0.68, order - 1)

    for i in range(8):
        ray = radial(i * math.tau / 8 + rng.uniform(-0.19, 0.19))
        wood([ray * 0.12 + UP * rng.uniform(0.45, 0.78), ray * 0.26 + UP * 0.26,
              ray * 0.44 + UP * 0.09, ray * rng.uniform(0.63, 0.92) - UP * 0.1],
             [0.12, 0.155, 0.095, 0.025], 9)
    trunk = [Vector((0, 0, -0.12))]
    for i in range(1, 13):
        trunk.append(trunk[-1] + UP * 0.22 + radial(0.45 * i) * (i * 0.008))
    wood(trunk, [0.47, 0.39, 0.33, 0.30, 0.29, 0.27, 0.26, 0.256, 0.248, 0.24, 0.225, 0.20, 0.145], 28)
    for i in range(habit.leaders):
        ray = radial(math.tau * i / habit.leaders)
        base = trunk[12-i]
        path = [base]
        direction = (ray * rng.uniform(0.35, 1.05) + UP).normalized()
        for step in range(12):
            direction = (direction + radial(rng.uniform(0, math.tau)) * habit.twist + UP * 0.14).normalized()
            path.append(path[-1] + direction * rng.uniform(0.26, 0.40))
        wood(path, [0.19 * (1 - step / 13) for step in range(13)], 15)
        for j in range(1, 13, habit.leaders):
            angle = (i + j * habit.leaders) * GOLDEN_ANGLE
            heading = radial(angle) + ray * 0.52 + UP * rng.uniform(-0.45, 0.8)
            shoot(path[j], heading, habit.spread * rng.uniform(0.68, 1.15) * (1 - j * 0.035),
                  0.128 * (1 - j / 16), 2)
    scale = habit.height / max(vertex.co.z for vertex in mesh.verts)
    for vertex in mesh.verts:
        vertex.co *= scale
