import { Color, Group, Vector3 } from 'three';
import type { ProjectileDelivery, SkillDef } from '../../sim/content/types.ts';
import { DEGREES_TO_RADIANS, directionOf, type Vec2 } from '../../sim/math.ts';
import { flightPlan, flownAt, type FlightPlan } from '../../sim/world/flight.ts';
import type { AddTransient } from './effects-transients.ts';
import { lightningLine } from './effect-shapes.ts';
import { beatWings, firebirdMesh } from './firebird.ts';
import type { GhostWaves } from './ghost-wave.ts';
import { shotPose, tailTone, type ShotPose } from './projectile-views.ts';
import { isSolid, shotTail, solidShot, TAIL_LOOKS, type ShotTail } from './shot-bodies.ts';

const SHOT = {
  height: 1.09,
  range: 3.5,
  speed: 6.6,
  size: 1.18,
  bird: 0.55,
  fade: 0.21,
  jitter: 0.16,
  bolt: 0.047,
  strand: 0.025,
} as const;

export function previewBolt(add: AddTransient, from: Vector3, to: Vector3, color: Color, thin: boolean): void {
  const line = lightningLine(from, to, color, SHOT.jitter, thin ? SHOT.strand : SHOT.bolt);
  add(line, SHOT.fade, (t: number): void => { line.material.opacity = 1 - t; }, null);
}

export function previewVolley(add: AddTransient, waves: GhostWaves, skill: SkillDef, pos: Vec2, facing: number, color: Color): void {
  if (skill.delivery.type !== 'projectile') return;
  const { vfx } = skill;
  const { body, wave, water } = vfx;
  const delivery: ProjectileDelivery = { ...skill.delivery, range: SHOT.range, speed: SHOT.speed };
  const flight: FlightPlan = flightPlan(delivery.speed, delivery.range);
  const from: Vec2 = { ...pos };
  for (let i: number = 0; i < delivery.count; i += 1) {
    const offset: number = delivery.count === 1 ? 0 : i / (delivery.count - 1) - 0.5;
    const angle: number = facing + offset * delivery.spreadDegrees * DEGREES_TO_RADIANS;
    const direction: Vec2 = directionOf(angle);
    const delay: number = i * delivery.interval;
    const duration: number = delay + flight.seconds;
    const group: Group = new Group();
    group.rotation.y = angle;
    const bird = vfx.style === 'firebird' ? firebirdMesh() : null;
    const solid = isSolid(body) ? solidShot(body, color) : null;
    let tail: ShotTail | null = null;
    if (wave !== null) {
      waves.launch(i, 0, from, direction, wave, color, delivery.speed, delivery.range, water === null ? null : { foam: new Color(water.foam), power: 1 });
    } else if (bird !== null) {
      bird.scale.setScalar(SHOT.bird);
      group.add(bird);
    } else {
      tail = shotTail(TAIL_LOOKS[body], tailTone(body, color, null, vfx.light), SHOT.size);
      group.add(tail.mesh);
      if (solid !== null) group.add(solid);
    }
    add(group, duration, (t: number): void => {
      const age: number = t * duration - delay;
      group.visible = age >= 0;
      if (!group.visible) return;
      const reach: number = flownAt(flight, age);
      const x: number = from.x + direction.x * reach;
      const z: number = from.z + direction.z * reach;
      const pose: ShotPose = shotPose(delivery, delivery.range - reach, solid !== null, false);
      group.position.set(x, SHOT.height - pose.drop, z);
      if (wave !== null) waves.carry(i, group.position);
      if (bird !== null) beatWings(bird, age, offset);
      if (solid !== null) solid.scale.setScalar(pose.size * SHOT.size);
      tail?.pose(pose.tail, pose.show, age);
    }, null);
    if (vfx.lightning !== null) {
      previewBolt(add, new Vector3(from.x, SHOT.height, from.z), new Vector3(from.x + direction.x * delivery.range, SHOT.height, from.z + direction.z * delivery.range), color, true);
    }
  }
}
