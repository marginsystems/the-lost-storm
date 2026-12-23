import { Color } from 'three';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import type { EffectBurstKit } from './effects-bursts.ts';
import type { BurstOptions } from './particles.ts';

export const CHEST_LIGHT = {
  mouth: 0.62,
  hearts: 7,
  sparks: 20,
  motes: 24,
  flash: 26,
  flashHeight: 1.15,
  ring: 1.7,
  ringTime: 0.9,
  shake: 0.08,
} as const;

const HEART: Color = new Color(0xffb14a).multiplyScalar(0.3);
const GOLD: Color = new Color(0xffc94d);
const MOTE: Color = new Color(0xffe2a0);
const HEART_SPRAY: Partial<BurstOptions> = { speed: { min: 0, max: 0.06 }, lift: { min: 0.06, max: 0.34 }, life: { min: 0.8, max: 1.5 }, size: { min: 0.9, max: 1.6 }, gravity: 0, drag: 0.4, jitter: 0.26 };
const SPARK_SPRAY: Partial<BurstOptions> = { speed: { min: 0.4, max: 1.9 }, lift: { min: 2.6, max: 5.6 }, life: { min: 0.5, max: 1 }, size: { min: 0.1, max: 0.24 }, gravity: 6, drag: 0.8, jitter: 0.3 };
const MOTE_SPRAY: Partial<BurstOptions> = { speed: { min: 0.05, max: 0.35 }, lift: { min: 0.5, max: 1.3 }, life: { min: 1.2, max: 2.3 }, size: { min: 0.08, max: 0.17 }, gravity: -0.25, drag: 0.5, jitter: 0.5 };

export type ChestLightKit = Pick<EffectBurstKit, 'spray' | 'ring' | 'flashLight' | 'trauma'>;

export function lightChest(kit: ChestLightKit, at: ReadonlyVec2): void {
  kit.flashLight(at.x, CHEST_LIGHT.flashHeight, at.z, GOLD, CHEST_LIGHT.flash);
  kit.spray(at.x, CHEST_LIGHT.mouth, at.z, HEART, CHEST_LIGHT.hearts, HEART_SPRAY);
  kit.spray(at.x, CHEST_LIGHT.mouth, at.z, GOLD, CHEST_LIGHT.sparks, SPARK_SPRAY);
  kit.spray(at.x, CHEST_LIGHT.mouth, at.z, MOTE, CHEST_LIGHT.motes, MOTE_SPRAY);
  kit.ring(at.x, at.z, CHEST_LIGHT.ring, GOLD, CHEST_LIGHT.ringTime);
  kit.trauma(CHEST_LIGHT.shake);
}
