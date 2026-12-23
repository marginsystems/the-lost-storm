import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Group } from 'three';
import type { Mote } from './hit-matter.ts';
import { createEffectKit, KIT, KIT_BUDGETS } from './effect-kit.ts';
import type { EffectKit } from './effect-kit.ts';
import type { BurstOptions, ParticleSystem } from './particles.ts';
import { isSpark, SPARK_SPRAY, sparking, sparkMotes } from './spark-spray.ts';

const BLUE: Color = new Color(0x9be1ff);

const SPARKS: BurstOptions = { x: 2, y: 1.2, z: 3, count: 10, color: BLUE, speed: { min: 3, max: 9 }, lift: { min: 1, max: 4 }, life: { min: 0.2, max: 0.4 }, size: { min: 0.12, max: 0.3 }, gravity: 8, drag: 2, dirX: 1, dirZ: 0, spread: 0.8, jitter: 0 };

const DUST: BurstOptions = { ...SPARKS, size: { min: 1.6, max: 3.2 } };

const GLOW: BurstOptions = { ...SPARKS, speed: { min: 0, max: 0 }, lift: { min: 0, max: 0.5 } };

interface Sent {
  readonly dots: BurstOptions[];
  readonly streaks: Mote[];
  readonly system: ParticleSystem;
}

function sender(density: number): Sent {
  const dots: BurstOptions[] = [];
  const streaks: Mote[] = [];
  const particles: ParticleSystem = { burst: (burst: BurstOptions): void => void dots.push({ ...burst }), setDensity: (): void => undefined, update: (): void => undefined, clear: (): void => undefined };
  return { dots, streaks, system: sparking(particles, (_x: number, _z: number, motes: readonly Mote[]): void => void streaks.push(...motes), (): number => density) };
}

void test('small fast sparks fly as streaks while dust and slow glows keep their soft look', (): void => {
  assert.equal(isSpark(SPARKS), true);
  assert.equal(isSpark(DUST), false);
  assert.equal(isSpark(GLOW), false);
  const sent: Sent = sender(1);
  for (const burst of [SPARKS, DUST, GLOW]) sent.system.burst(burst);
  assert.equal(sent.streaks.length, SPARKS.count);
  assert.deepEqual(sent.dots.map((burst: BurstOptions): number => burst.size.max), [DUST.size.max, GLOW.size.max]);
});

void test('a streak keeps the way and the speed the burst asked for, is thin, and burns out before it hangs in the air', (): void => {
  for (const mote of sparkMotes({ ...SPARKS, count: 60 }, 1, Math.random)) {
    const speed: number = Math.hypot(mote.vx, mote.vz);
    assert.equal(mote.kind, 'streak');
    assert.ok(speed >= SPARKS.speed.min - 1e-9 && speed <= SPARKS.speed.max + 1e-9);
    assert.ok(Math.abs(Math.atan2(mote.vx, mote.vz) - Math.PI / 2) <= SPARKS.spread / 2 + 1e-9);
    assert.ok(mote.vy >= SPARKS.lift.min && mote.vy <= SPARKS.lift.max);
    assert.ok(mote.life >= SPARKS.life.min * SPARK_SPRAY.brief && mote.life <= SPARKS.life.max * SPARK_SPRAY.brief);
    assert.ok(mote.size >= SPARK_SPRAY.thinnest && mote.size <= SPARK_SPRAY.thickest);
    assert.deepEqual([mote.x, mote.y, mote.z], [SPARKS.x, SPARKS.y, SPARKS.z]);
  }
});

void test('some sparks run hotter than the colour of the skill and the rest keep it', (): void => {
  const colors: Set<number> = new Set<number>(sparkMotes({ ...SPARKS, count: 80 }, 1, Math.random).map((mote: Mote): number => mote.color));
  assert.equal(colors.size, 2);
  assert.ok(colors.has(BLUE.getHex()));
});

void test('a phone or reduced motion throws fewer sparks', (): void => {
  const sent: Sent = sender(0.5);
  sent.system.burst(SPARKS);
  assert.equal(sent.streaks.length, SPARKS.count / 2);
});

void test('a burst of a single spark is thinned by its share of the bursts and never thrown empty', (): void => {
  const thrown: number[] = [];
  const particles: ParticleSystem = { burst: (): void => undefined, setDensity: (): void => undefined, update: (): void => undefined, clear: (): void => undefined };
  for (const roll of [0.2, 0.7]) sparking(particles, (_x: number, _z: number, motes: readonly Mote[]): void => void thrown.push(motes.length), (): number => 0.35, (): number => roll).burst({ ...SPARKS, count: 1 });
  assert.deepEqual(thrown, [1]);
});

void test('a skill that lands throws streaks and keeps one soft bloom of light', (): void => {
  const sent: Sent = sender(1);
  const kit: EffectKit = createEffectKit(new Group(), sent.system, (): void => undefined, () => KIT_BUDGETS.desktop);
  kit.impact(0, 0, BLUE, { sparks: 12, flash: 1.1 }, 1, 0);
  assert.equal(sent.streaks.length, 12);
  assert.deepEqual(sent.dots.map((burst: BurstOptions): number => burst.count), [KIT.popMotes]);
});
