import { Color } from 'three';
import type { SkillDef } from '../../sim/content/types.ts';
import type { Vec2 } from '../../sim/math.ts';
import type { EffectBurstKit } from './effects-bursts.ts';
import type { AddTransient } from './effects-transients.ts';
import { createGroundLight, flare, GROUND_LIGHT, spread } from './ground-light.ts';
import { floorUp } from './terrain-lift.ts';

const COPPER: Color = new Color(0xff9952);
const EDGE: Color = new Color(0xffdf9e);
const STEEL: Color = new Color(0xa2c6d9);

const WHEEL_PULSE = {
  arms: 3, steelArm: 1, inner: 0.62, arc: 1.92, fill: 0.08, band: 0.85, width: 0.065, wobble: 0.055, hollow: 1,
  height: 0.045, duration: 0.34, sweep: 0.85, initialScale: 0.42, growth: 0.58, reducedGlow: 0.32, glow: 0.76,
  sparkRadius: 0.44, sparkHeight: 0.32, sparks: 4, tangent: 0.65, maxSpeed: 2.1,
  spray: {
    spread: 0.42, life: { min: 0.14, max: 0.32 }, lift: { min: 0.25, max: 1.6 },
    size: { min: 0.06, max: 0.15 }, gravity: 3, drag: 2,
  },
};

export function wheelClap(echo: boolean, skill: SkillDef, fromPulse: boolean | undefined): boolean {
  return echo && skill.id === 'thunderclap' && fromPulse === true;
}

export function wheelPulse(add: AddTransient, kit: EffectBurstKit, at: Vec2, radius: number, angle: number, reduced: boolean): void {
  const pulse = WHEEL_PULSE;
  const arms: number = reduced ? 1 : pulse.arms;
  for (let i: number = 0; i < arms; i += 1) {
    const start: number = angle + i * Math.PI * 2 / arms;
    const color: Color = i === pulse.steelArm ? STEEL : COPPER;
    const sweep = createGroundLight(color, { kind: 'round', radius, inner: radius * pulse.inner, arc: reduced ? Math.PI * 2 : pulse.arc }, { fill: pulse.fill, band: pulse.band, width: radius * pulse.width, wobble: radius * pulse.wobble, hollow: pulse.hollow });
    const base: number = sweep.mesh.scale.x;
    sweep.mesh.position.set(at.x, floorUp(at.x, GROUND_LIGHT.height + pulse.height, at.z), at.z);
    add(sweep.mesh, pulse.duration, (t: number): void => {
      sweep.mesh.rotation.z = start + (reduced ? 0 : spread(t) * pulse.sweep);
      sweep.mesh.scale.setScalar(base * (pulse.initialScale + pulse.growth * spread(t)));
      sweep.pose(flare(t) * (reduced ? pulse.reducedGlow : pulse.glow), t);
    }, null);
    if (reduced) continue;
    const x: number = Math.sin(start);
    const z: number = Math.cos(start);
    kit.spray(at.x + radius * x * pulse.sparkRadius, pulse.sparkHeight, at.z + radius * z * pulse.sparkRadius, i === pulse.steelArm ? STEEL : EDGE, pulse.sparks, {
      dirX: x + z * pulse.tangent, dirZ: z - x * pulse.tangent, ...pulse.spray, speed: { min: radius, max: radius * pulse.maxSpeed },
    });
  }
}
