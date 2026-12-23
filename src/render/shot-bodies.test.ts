import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Vector3 } from 'three';
import { VFX_BODIES } from '../../sim/content/vfx-types.ts';
import { disposeObject } from './effect-shapes.ts';
import { isSolid, noseOf, shotBodyKeepers, shotTail, SHOT_BODIES, solidShot, TAIL_LOOKS } from './shot-bodies.ts';

const TINT: Color = new Color(0.4, 0.5, 1);

void test('every solid body carries finite shape, true colour and baked shade, and points down its flight', (): void => {
  for (const body of VFX_BODIES) {
    if (!isSolid(body)) continue;
    const { geometry } = solidShot(body, TINT);
    for (const name of ['position', 'normal', 'albedo', 'crevice']) assert.ok(geometry.getAttribute(name).array.every(Number.isFinite), `${body} ${name}`);
    const crevice = geometry.getAttribute('crevice').array;
    let darkest: number = 1;
    for (const value of crevice) {
      assert.ok(value > 0.2 && value <= 1, body);
      darkest = Math.min(darkest, value);
    }
    assert.ok(darkest < 0.9, `${body} has shade baked into it`);
    geometry.computeBoundingBox();
    const size: Vector3 = geometry.boundingBox?.getSize(new Vector3()) ?? new Vector3();
    if (body !== 'stone') assert.ok(size.z > size.x * 1.4 && size.z > size.y * 1.4, body);
  }
});

void test('a crossbow bolt is dark wood behind a steel point that is brightest at its tip', (): void => {
  const { geometry } = solidShot('quarrel', TINT);
  const position = geometry.getAttribute('position');
  const albedo = geometry.getAttribute('albedo');
  const toneAt = (index: number): number => albedo.getX(index) + albedo.getY(index) + albedo.getZ(index);
  const nose: number = noseOf('quarrel');
  const tip: number[] = [];
  const shaft: number[] = [];
  for (let index: number = 0; index < position.count; index += 1) {
    const z: number = position.getZ(index);
    if (Math.abs(z - nose) < 0.001) tip.push(toneAt(index));
    else if (Math.abs(z) < 0.05) shaft.push(toneAt(index));
  }
  assert.ok(tip.length > 0 && shaft.length > 0);
  assert.ok(Math.max(...shaft) < Math.min(...tip) * 0.4);
});

void test('two shots of one kind share a shape, and ending one leaves it for the other', (): void => {
  const first = solidShot('needle', TINT);
  const second = solidShot('needle', TINT);
  assert.equal(first.geometry, second.geometry);
  let freed: number = 0;
  second.geometry.addEventListener('dispose', (): void => void (freed += 1));
  disposeObject(first);
  assert.equal(freed, 0);
});

void test('a tail is a ribbon that is wide at the head, and its length and light follow the pose', (): void => {
  const tail = shotTail(TAIL_LOOKS.comet, { color: TINT, hot: TINT, cool: TINT }, 1.5);
  const uniforms = tail.mesh.material.uniforms;
  assert.equal(uniforms['uHead']?.value, TAIL_LOOKS.comet.head * 1.5);
  tail.pose(2.4, 0.7, 3);
  assert.equal(uniforms['uLength']?.value, 2.4);
  assert.equal(uniforms['uShow']?.value, 0.7);
  tail.pose(0, 1, 3);
  assert.notEqual(uniforms['uLength'].value, 0);
  assert.equal(tail.mesh.geometry.getAttribute('along').count, (SHOT_BODIES.tailRows + 2) * 2);
});

void test('one keeper holds each of the two programs, so the first shot of a fight never compiles', (): void => {
  const held: Set<string> = new Set<string>(shotBodyKeepers(TINT).map((keeper): string => (Array.isArray(keeper.material) ? '' : keeper.material.customProgramCacheKey() + keeper.material.type + ('fragmentShader' in keeper.material ? String(keeper.material.fragmentShader) : ''))));
  assert.equal(held.size, 2);
});
