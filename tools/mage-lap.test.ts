import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { LAP, lapOver, lapShare, type Lap } from './mage-lap.ts';
import type { Shares, WornFace, WornPoint } from './mage-worn-parts.ts';

const HIPS: Shares = new Map<string, number>([['hips', 1]]);
const FRONT: number = 0.1;
const HEM: number = 0.77;

function legOf(joint: string, middle: number): readonly WornFace[] {
  const corner = (x: number, y: number): WornPoint => ({ at: new Vector3(middle + x, y, FRONT), shares: new Map<string, number>([[joint, 1]]) });
  return [
    [corner(-0.05, 0.4), corner(0.05, 0.4), corner(0.05, 0.9)],
    [corner(-0.05, 0.4), corner(0.05, 0.9), corner(-0.05, 0.9)],
  ];
}

function heldAt(at: Vector3): Shares {
  const lap: Lap = lapOver([...legOf('left', 0.1), ...legOf('right', -0.1)]);
  return lap(HIPS, at);
}

void test('the front of a hem goes up with the thigh under it, and each side follows its own leg', (): void => {
  for (const [side, own, other] of [[0.1, 'left', 'right'], [-0.1, 'right', 'left']] as const) {
    const held: Shares = heldAt(new Vector3(side, HEM, FRONT));
    assert.ok(Math.abs((held.get(own) ?? 0) - LAP.share) < 1e-9);
    assert.ok(Math.abs((held.get('hips') ?? 0) - (1 - LAP.share)) < 1e-9);
    assert.equal(held.get(other) ?? 0, 0);
  }
});

void test('the back of a skirt, its middle and its waist keep the hold they had', (): void => {
  for (const at of [new Vector3(0.1, HEM, LAP.back - 0.01), new Vector3(0, HEM, FRONT), new Vector3(0.1, LAP.high, FRONT)]) {
    assert.equal(lapShare(at), 0);
    assert.equal(heldAt(at), HIPS);
  }
});

void test('the hold of the thigh grows without a jump from the waist to the hem and from the middle to the side', (): void => {
  const down: readonly number[] = Array.from({ length: 41 }, (_unused: unknown, step: number): number => lapShare(new Vector3(0.1, LAP.high - step * 0.004, FRONT)));
  const across: readonly number[] = Array.from({ length: 41 }, (_unused: unknown, step: number): number => lapShare(new Vector3(step * 0.0025, HEM, FRONT)));
  for (const shares of [down, across]) {
    for (const [step, share] of shares.entries()) assert.ok(step === 0 || (share >= (shares[step - 1] ?? 0) && share - (shares[step - 1] ?? 0) < 0.08), `step ${step} is ${share}`);
    assert.ok(Math.abs((shares.at(-1) ?? 0) - LAP.share) < 1e-9);
  }
});
