import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IUniform } from 'three';
import { Color } from 'three';
import type { GroundLight } from './ground-light.ts';
import { createGroundLight } from './ground-light.ts';
import { WAY_OUT_LOOK } from './way-out-light.ts';

const ARROW = { behindTip: 0.5, wideEnough: 0.3, clearOfNext: 0.4 } as const;

function pointOf(light: GroundLight): unknown {
  const uniform: IUniform<unknown> | undefined = light.mesh.material.uniforms['uPoint'];
  return uniform?.value;
}

void test('an arrow of the way out has a tip, and both its legs end well behind it', (): void => {
  const { step, stepRadius, stepArc, gap } = WAY_OUT_LOOK;
  const half: number = stepArc / 2;
  const end: number = stepRadius * (1 - (step.point ?? 0) * half);
  const behind: number = stepRadius - end * Math.cos(half);
  assert.ok(behind > ARROW.behindTip);
  assert.ok(end * Math.sin(half) > ARROW.wideEnough);
  assert.ok(gap - behind > ARROW.clearOfNext);
});

void test('a ground light is pointed only when its look asks for it', (): void => {
  const form = { kind: 'round', radius: 1, inner: 0, arc: Math.PI * 2 } as const;
  const plain: GroundLight = createGroundLight(new Color(1, 1, 1), form, { fill: 0, band: 1, width: 0.2, wobble: 0 });
  const arrow: GroundLight = createGroundLight(new Color(1, 1, 1), form, WAY_OUT_LOOK.step);
  assert.equal(pointOf(plain), 0);
  assert.equal(pointOf(arrow), WAY_OUT_LOOK.step.point);
  assert.ok(arrow.mesh.material.fragmentShader.includes('uPoint * abs(turned)'));
  plain.dispose();
  arrow.dispose();
});
