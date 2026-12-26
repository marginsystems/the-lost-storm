import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { Group, PointLight, Scene } from 'three';
import { must } from '../../test/support.ts';
import { PRESETS } from '../settings/settings.ts';
import type { LampGlow, MistLamps } from './mist-lamps.ts';
import { createMistLamps, lampGlow, MIST_LAMPS } from './mist-lamps.ts';
import { takeLightSlots } from './zone-light-slots.ts';

const STEP: number = 1 / 60;

function slotsOf(lamps: MistLamps): PointLight[] {
  return lamps.group.children.filter((child: Object3D): child is PointLight => child instanceof PointLight);
}

function glowing(color: number, intensity: number, decay: number): LampGlow {
  const glow: LampGlow = lampGlow(color, 30, decay);
  glow.intensity = intensity;
  glow.at.set(intensity, 2, -intensity);
  return glow;
}

void test('the waking lamps have the lights to themselves until they are out, then the fire and the lightning have them', (): void => {
  const lamps: MistLamps = createMistLamps(new Scene());
  const key: LampGlow = glowing(0xffe8cd, 3, 0);
  const rim: LampGlow = glowing(0x8796ac, 4, 0);
  const fire: LampGlow = glowing(0xffc27a, 14, 1.2);
  const strike: LampGlow = glowing(0xd8e4ff, 18, 0);
  const [first, second, ...rest] = slotsOf(lamps);
  assert.ok(first !== undefined && second !== undefined);
  lamps.update([key, rim], [fire, strike], STEP);
  assert.deepEqual([first.intensity, second.intensity], [3, 4]);
  assert.equal(first.color.getHex(), 0xffe8cd);
  assert.ok(first.position.equals(key.at));
  key.intensity = 0;
  rim.intensity = 0;
  for (let time: number = 0; time <= MIST_LAMPS.handSeconds + STEP; time += STEP) lamps.update([key, rim], [fire, strike], STEP);
  assert.deepEqual([first.intensity, second.intensity], [14, 18]);
  assert.deepEqual([first.decay, second.decay], [1.2, 0]);
  assert.equal(first.color.getHex(), 0xffc27a);
  assert.ok(first.position.equals(fire.at));
  assert.ok(rest.every((light: PointLight): boolean => light.intensity === 0));
  lamps.dispose();
});

void test('a fire that already burns as the waking lamps go out comes up over time, never in one frame', (): void => {
  const lamps: MistLamps = createMistLamps(new Scene());
  const key: LampGlow = glowing(0xffe8cd, 3, 0);
  const fire: LampGlow = glowing(0xffc27a, 14, 1.2);
  const first: PointLight = must(slotsOf(lamps)[0], 'first lamp');
  lamps.update([key], [fire], STEP);
  key.intensity = 0;
  let before: number = 0;
  for (let time: number = 0; time < MIST_LAMPS.handSeconds; time += STEP) {
    lamps.update([key], [fire], STEP);
    assert.ok(first.intensity - before <= (fire.intensity * STEP) / MIST_LAMPS.handSeconds + 1e-9);
    before = first.intensity;
  }
  assert.equal(before, fire.intensity);
  lamps.dispose();
});

void test('a hero who comes back to a mist where the light already burns sees it burn from the first frame', (): void => {
  const lamps: MistLamps = createMistLamps(new Scene());
  const fire: LampGlow = glowing(0xffc27a, 14, 1.2);
  lamps.update([glowing(0xffe8cd, 0, 0)], [fire], STEP);
  assert.equal(slotsOf(lamps)[0]?.intensity, fire.intensity);
  lamps.dispose();
});

void test('the lowest graphics setting still has a lamp for each of the two that burn at once', (): void => {
  const lamps: MistLamps = createMistLamps(new Scene());
  lamps.show(PRESETS.low.lights);
  lamps.update([], [glowing(0xffc27a, 14, 1.2), glowing(0xd8e4ff, 18, 0)], STEP);
  assert.deepEqual(
    slotsOf(lamps)
      .filter((light: PointLight): boolean => light.visible && light.intensity > 0)
      .map((light: PointLight): number => light.intensity),
    [14, 18],
  );
  lamps.dispose();
});

void test('the lamps go on to the next area, dark', (): void => {
  const scene: Scene = new Scene();
  const lamps: MistLamps = createMistLamps(scene);
  scene.add(lamps.group);
  const held: PointLight[] = slotsOf(lamps);
  lamps.update([], [glowing(0xffc27a, 14, 1.2)], STEP);
  lamps.dispose();
  assert.equal(scene.children.length, 0);
  const next: PointLight[] = takeLightSlots(scene, new Group(), held.length);
  assert.ok(next.every((light: PointLight): boolean => held.includes(light) && light.intensity === 0));
});
