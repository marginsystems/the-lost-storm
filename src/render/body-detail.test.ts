import assert from 'node:assert/strict';
import { afterEach, before, test } from 'node:test';
import type { BufferGeometry } from 'three';
import { MeshBasicMaterial, SkinnedMesh, SphereGeometry } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { MonsterDef } from '../../sim/content/types.ts';
import { MAGE_RIG } from '../../sim/mage-looks.ts';
import { must } from '../../test/support.ts';
import type { BodyShapes, DetailedLook, ShapeLayer } from './body-detail.ts';
import { createBodyShapes, drawBystanders } from './body-detail.ts';
import { leanShape } from './lean-shape.ts';
import { casterSimplifierReady } from './shadow-caster.ts';
import type { BodyMesh } from './wearables.ts';

const RIG: string = 'human_man';
const monsters: readonly MonsterDef[] = [...loadContent().monsters.values()];
const TOWNSPERSON: DetailedLook = { bystander: true };
const ENEMY: DetailedLook = { enemy: must(monsters.find((def: MonsterDef): boolean => def.boss === null), 'enemy') };
const BOSS: DetailedLook = { enemy: must(monsters.find((def: MonsterDef): boolean => def.boss !== null), 'boss') };
const HERO: DetailedLook = {};

function ball(): BufferGeometry {
  return new SphereGeometry(1, 96, 64);
}

function body(shape: BufferGeometry): SkinnedMesh {
  return new SkinnedMesh(shape, new MeshBasicMaterial());
}

before(async (): Promise<void> => {
  assert.equal(await casterSimplifierReady(), true);
});

afterEach((): void => drawBystanders('full'));

void test('townsfolk and other players are drawn whole or thinned, as the graphics level says', (): void => {
  const shape: BufferGeometry = ball();
  assert.equal(createBodyShapes(TOWNSPERSON, RIG).add(body(shape)).geometry, shape);
  drawBystanders('lean');
  const thinned: BufferGeometry = createBodyShapes(TOWNSPERSON, RIG).add(body(shape)).geometry;
  assert.notEqual(thinned, shape);
  assert.equal(thinned, leanShape(shape));
});

void test('a body already in the world follows a change of level at its next step, both ways', (): void => {
  const shape: BufferGeometry = ball();
  const shapes: BodyShapes = createBodyShapes(TOWNSPERSON, RIG);
  const coat: SkinnedMesh = shapes.add(body(shape));
  drawBystanders('lean');
  assert.equal(coat.geometry, shape);
  assert.equal(shapes.step(null, []), true);
  assert.equal(coat.geometry, leanShape(shape));
  assert.equal(shapes.step(null, []), false);
  drawBystanders('full');
  shapes.step(null, []);
  assert.equal(coat.geometry, shape);
});

void test('a body drawn with some of its parts left out is thinned from its whole shape', (): void => {
  const shape: BufferGeometry = ball();
  const shapes: BodyShapes = createBodyShapes(TOWNSPERSON, RIG);
  const skin: SkinnedMesh = shapes.add(body(shape));
  const bare: BodyMesh = { mesh: skin, skin: new MeshBasicMaterial(), baseGeometry: skin.geometry };
  for (const [level, wanted] of [['lean', leanShape(shape)], ['full', shape]] as const) {
    skin.geometry = new SphereGeometry(1, 8, 4);
    drawBystanders(level);
    assert.equal(shapes.step(null, [bare]), true);
    assert.ok(skin.geometry === wanted, level);
    assert.ok(bare.baseGeometry === wanted, level);
  }
});

void test('a change of level reaches the shape under a layer that swaps in its own copy, and the layer goes back on top', (): void => {
  const shape: BufferGeometry = ball();
  const shapes: BodyShapes = createBodyShapes(TOWNSPERSON, RIG);
  const coat: SkinnedMesh = shapes.add(body(shape));
  const under: Map<SkinnedMesh, BufferGeometry> = new Map<SkinnedMesh, BufferGeometry>();
  const fuller: ShapeLayer = {
    attach(mesh: SkinnedMesh): void {
      under.set(mesh, mesh.geometry);
      mesh.geometry = mesh.geometry.clone();
    },
    detach(mesh: SkinnedMesh): void {
      mesh.geometry = must(under.get(mesh), 'the shape under the layer');
    },
  };
  fuller.attach(coat);
  for (const [level, wanted] of [['lean', leanShape(shape)], ['full', shape]] as const) {
    drawBystanders(level);
    shapes.step(fuller, []);
    assert.ok(under.get(coat) === wanted, level);
    assert.ok(coat.geometry !== wanted, level);
    assert.equal(must(coat.geometry.index, 'index').count, must(wanted.index, 'index').count, level);
  }
});

void test('a piece taken off is left as it was, and one put on later is drawn like the rest', (): void => {
  const shapes: BodyShapes = createBodyShapes(TOWNSPERSON, RIG);
  const off: SkinnedMesh = shapes.add(body(ball()));
  const worn: BufferGeometry = off.geometry;
  shapes.remove(off);
  drawBystanders('lean');
  shapes.step(null, []);
  assert.equal(off.geometry, worn);
  const late: BufferGeometry = ball();
  assert.equal(shapes.add(body(late)).geometry, leanShape(late));
});

void test('enemies are thinned on every level, and the hero, bosses and the Mage on none', (): void => {
  for (const level of ['full', 'lean'] as const) {
    drawBystanders(level);
    const enemy: BufferGeometry = ball();
    assert.equal(createBodyShapes(ENEMY, RIG).add(body(enemy)).geometry, leanShape(enemy), level);
    for (const [look, rig] of [[HERO, RIG], [BOSS, RIG], [TOWNSPERSON, MAGE_RIG], [ENEMY, MAGE_RIG]] as const) {
      const whole: BufferGeometry = ball();
      assert.equal(createBodyShapes(look, rig).add(body(whole)).geometry, whole, `${rig} on ${level}`);
    }
  }
});
