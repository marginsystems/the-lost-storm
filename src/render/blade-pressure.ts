import type { Color } from 'three';
import type { WorldEvent } from '../../sim/world/types.ts';
import { BLADE, slashMesh } from './effect-shapes.ts';
import type { AddTransient } from './effects-transients.ts';
import { floorUp } from './terrain-lift.ts';

const WAVE = {
  contact: 2.68,
  side: 1.05,
  launch: 1.94,
  width: 0.78,
  duration: 0.155,
  height: 1.13,
  tilt: 0.235,
  flare: 0.91,
  head: 0.54,
  sweep: 0.46,
} as const;

type Impact = Extract<WorldEvent, { type: 'skill_impact' }>;

export function bladePressure(add: AddTransient, impact: Impact, events: readonly WorldEvent[], color: Color): void {
  if (impact.hits === 0 || impact.echo || impact.team !== 'player' || impact.skill.delivery.type !== 'arc') return;
  const { origin, direction } = impact;
  let distance: number = 0;
  let yaw: number = 0;
  for (const hit of events) {
    if (hit.type !== 'damage' || hit.burn || hit.sourceId !== impact.actorId || hit.skill.id !== impact.skill.id) continue;
    const x: number = hit.pos.x - origin.x;
    const z: number = hit.pos.z - origin.z;
    const gap: number = Math.hypot(x, z);
    const lateral: number = Math.abs(direction.z * x - direction.x * z);
    if (gap <= distance || (gap < WAVE.contact && lateral < WAVE.side)) continue;
    distance = gap;
    yaw = Math.atan2(x, z);
  }
  if (distance <= 0) return;
  const mirrored: boolean = impact.skill.animation === 'attack_b';
  const band: number = BLADE.inner + (1 - BLADE.inner) * BLADE.band;
  const { mesh, progress, opacity } = slashMesh(WAVE.width, distance / band, color);
  mesh.position.set(origin.x, floorUp(origin.x, WAVE.height, origin.z), origin.z);
  mesh.rotation.set(0, yaw, mirrored ? -WAVE.tilt : WAVE.tilt, 'YXZ');
  const start: number = Math.min(1, WAVE.launch / distance);
  add(mesh, WAVE.duration, (t: number): void => {
    const radius: number = 1 - (1 - start) * (1 - t) ** 3;
    mesh.scale.set(mirrored ? -radius : radius, 1, radius);
    progress.value = (WAVE.head + WAVE.sweep * t) / BLADE.lead;
    opacity.value = WAVE.flare * (1 - t * t);
  }, null);
}
