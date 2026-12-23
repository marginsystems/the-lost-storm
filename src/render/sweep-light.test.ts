import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color } from 'three';
import type { Sweep, SweepKind } from './sweep-light.ts';
import { bladeOrClaw, createSweep, SWEEP, sweepReach, sweepStrength } from './sweep-light.ts';

const KINDS: readonly SweepKind[] = ['blade', 'claw', 'fire'];
const STEEL: Color = new Color('#d6ecff');

void test('a spin or a bite is strokes with clear floor between them, never a filled disc or a closed ring', (): void => {
  for (const kind of KINDS) {
    const { arms, arc, pitch } = SWEEP[kind].shape;
    assert.ok(arc < (Math.PI * 2) / arms, kind);
    assert.ok(pitch * arc > 0.6, `${kind} strokes must cut outward`);
    for (const mesh of createSweep(STEEL, 3, 0, kind, 0.22).meshes) {
      assert.equal(mesh.material.uniforms['uFill']?.value, 0);
      assert.equal(mesh.material.uniforms['uArms']?.value, arms);
    }
  }
});

void test('the strokes open to the true reach, turning as they go', (): void => {
  for (const kind of KINDS) {
    const sweep: Sweep = createSweep(STEEL, 3, 0.4, kind, 0.22);
    sweep.pose(1);
    for (const mesh of sweep.meshes) {
      assert.equal(mesh.material.uniforms['uFront']?.value, 1);
      assert.equal(mesh.rotation.z, 0.4 + SWEEP[kind].turn);
    }
    assert.equal(sweepReach(SWEEP[kind].from, 0), SWEEP[kind].from);
  }
});

void test('the light eases in and is gone at the end', (): void => {
  for (const kind of KINDS) {
    assert.equal(sweepStrength(SWEEP[kind].rise, 0), 0);
    assert.equal(sweepStrength(SWEEP[kind].rise, 1), 0);
    assert.ok(sweepStrength(SWEEP[kind].rise, 0.3) > 0.8);
  }
});

void test('a bite at arm reach is claw strokes and a wide spin is a blade', (): void => {
  assert.equal(bladeOrClaw(1.6), 'claw');
  assert.equal(bladeOrClaw(3.2), 'blade');
});
