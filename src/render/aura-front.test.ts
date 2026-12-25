import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Group } from 'three';
import { Color, Mesh, ShaderMaterial } from 'three';
import { offset, run, shapeArena } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import { areaOf } from '../../sim/world/areas.ts';
import type { VfxLightning } from '../../sim/content/types.ts';
import type { AreaState, World } from '../../sim/world/types.ts';
import type { AuraFront } from './aura-front.ts';
import { AURA_FRONT, createAuraFront, frontReach } from './aura-front.ts';
import type { AuraRibbonSet } from './aura-ribbons.ts';
import { createAuraRibbonSet } from './aura-ribbons.ts';
import type { ArmShape } from './light-arms.ts';
import { scaledArms } from './light-arms.ts';

const STORM: Color = new Color('#8fd8ff');

void test('the front starts at the hero and ends at the true edge of the field, fast first and slowing', (): void => {
  assert.equal(frontReach(0), AURA_FRONT.from);
  assert.equal(frontReach(1), 1);
  assert.ok(frontReach(0.5) - frontReach(0) > frontReach(1) - frontReach(0.5));
});

void test('it is arms with clear floor between them, and it is dark at its first and last moment', (): void => {
  for (const { arms, arc } of [AURA_FRONT.shape, AURA_FRONT.storm]) assert.ok(arc < (Math.PI * 2) / arms);
  const front: AuraFront = createAuraFront(STORM, 7, 0);
  for (const t of [0, 1]) {
    front.pose(t);
    for (const mesh of front.meshes) assert.equal(mesh.material.uniforms['uStrength']?.value, 0);
  }
  front.pose(0.3);
  for (const mesh of front.meshes) assert.ok(Number(mesh.material.uniforms['uStrength']?.value) > 0.4);
});

void test('the arms unwind outward like a spiral instead of lying along one circle, and keep their look at any size', (): void => {
  for (const shape of [AURA_FRONT.shape, AURA_FRONT.storm]) {
    const along: number = shape.pitch * shape.arc;
    assert.ok(along > 0.8, `an arm runs over ${along} of the reach`);
    const small: ArmShape = scaledArms(shape, 3);
    const large: ArmShape = scaledArms(shape, 12);
    assert.ok(Math.abs(large.halo.width / small.halo.width - 4) < 1e-9);
    assert.ok(Math.abs(large.core.width / small.core.width - 4) < 1e-9);
    assert.equal(large.core.strength, small.core.strength);
  }
});

void test('casting a field around the hero sends one front out from the hero to the reach of the field', (): void => {
  const world: World = shapeArena(['static_field']);
  run(world, 0.8, [{ type: 'skill', slot: 0, aim: offset(1, 0), targetId: null }]);
  const area: AreaState = must(world.areas[0], 'field');
  const sent: { readonly object: Mesh | Group; readonly duration: number }[] = [];
  const crawls: { readonly radius: number; readonly forks: number }[] = [];
  const auras: AuraRibbonSet = createAuraRibbonSet({
    kit: { crawl: (_x: number, _z: number, _color: Color, _look: VfxLightning, radius: number, forks: number): void => void crawls.push({ radius, forks }) },
    add: (object: Mesh | Group, duration: number): void => void sent.push({ object, duration }),
    addObject: (): void => undefined,
    spray: (): void => undefined,
    embers: (): void => undefined,
    flashLight: (): void => undefined,
  });
  assert.equal(auras.start(area, STORM), true);
  assert.deepEqual(sent.map((one): number => one.duration), [AURA_FRONT.time, AURA_FRONT.time]);
  for (const { object } of sent) {
    assert.ok(object instanceof Mesh && object.material instanceof ShaderMaterial);
    assert.equal(object.material.uniforms['uRadius']?.value, must(areaOf(area.skill), 'area').radius);
    assert.equal(object.position.x, area.pos.x);
    assert.equal(object.position.z, area.pos.z);
  }
  assert.equal(crawls.length, 1);
  assert.ok(must(crawls[0], 'crawl').forks >= 4);
});
