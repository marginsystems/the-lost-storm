import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, Color, Object3D } from 'three';
import { MONSTERS } from '../../sim/world/monsters.ts';
import type { BurstOptions } from './particles.ts';
import { createSlainEchoes, type Fallen, motesDue, SLAIN_ECHO, slainFade, type SlainEchoes } from './slain-echo.ts';

const STEP: number = 1 / 60;
const TINT: Color = new Color(0.2, 0.4, 0.8);
const { wait, time }: Readonly<Record<'wait' | 'time', number>> = SLAIN_ECHO;

function slain(deadTime: number): Fallen {
  return { alive: false, yielded: false, deadTime };
}

function shoulder(): Object3D {
  const root: Object3D = new Object3D();
  const bone: Bone = new Bone();
  bone.position.set(1, 0.3, 2);
  root.add(bone);
  root.updateMatrixWorld(true);
  return root;
}

void test('a slain echo lies whole while it falls, then burns away before its body is taken', (): void => {
  assert.equal(slainFade(slain(wait)), 0);
  assert.ok(slainFade(slain(wait + time / 2)) > 0.3);
  assert.equal(slainFade(slain(wait + time)), 1);
  assert.ok(wait + time < MONSTERS.corpseTime);
});

void test('an echo that still stands or has yielded never burns', (): void => {
  assert.equal(slainFade({ alive: true, yielded: false, deadTime: 0 }), 0);
  assert.equal(slainFade({ alive: false, yielded: true, deadTime: wait + time }), 0);
  assert.equal(motesDue({ alive: false, yielded: true, deadTime: wait + time / 2 }, 1), false);
});

void test('light rises off its bones in its own colour while it burns, and only then', (): void => {
  const bursts: BurstOptions[] = [];
  const echoes: SlainEchoes = createSlainEchoes({ burst: (options: BurstOptions): void => void bursts.push({ ...options, color: options.color.clone() }) }, (): number => 0.5);
  const root: Object3D = shoulder();
  for (let at: number = 0; at < wait; at += STEP) echoes.rise(slain(at), root, { tint: { value: TINT } }, STEP);
  assert.equal(bursts.length, 0);
  for (let at: number = wait; at < wait + time * 2; at += STEP) echoes.rise(slain(at), root, { tint: { value: TINT } }, STEP);
  const [first]: readonly BurstOptions[] = bursts;
  assert.ok(first !== undefined && bursts.length > 10 && bursts.length < 60);
  assert.deepEqual([first.x, first.y, first.z], [1, 0.3, 2]);
  assert.ok(first.color.b > first.color.r && first.lift.min > 0);
});

void test('with less motion the body still burns away but nothing rises', (): void => {
  assert.equal(motesDue(slain(wait + time / 2), 0), false);
});
