import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Bone, Color, Group, MeshStandardMaterial, Vector3 } from 'three';
import type { Mesh, Object3D } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { MonsterDef, RigDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import { instantiateRig, type CharacterLibrary, type LoadedRig, type RigClipSet, type RigInstance, type RigLook } from './character-loader.ts';
import { createGhostUniforms } from './ghost-material.ts';
import { isMesh } from './rest-looks.ts';

const content = loadContent();
const step: number = 1 / 60;

function joint(parent: Object3D, name: string, x: number, y: number): Bone {
  const bone = new Bone();
  bone.name = name;
  bone.position.set(x, y, 0);
  parent.add(bone);
  return bone;
}

function soldier(source: string | MonsterDef, kind: 'hostile' | 'echo' | 'friendly' = 'hostile'): RigInstance {
  const enemy: MonsterDef = typeof source === 'string' ? must(content.monsters.get(source), source) : source;
  const def: RigDef = must(content.rigs.get(enemy.rig), enemy.rig);
  const template = new Group();
  const torso: Bone = joint(template, 'spine_03', 0, 1.2);
  const neck: Bone = joint(torso, 'neck_01', 0, 0.21);
  joint(neck, 'Head', 0, 0.08);
  joint(torso, 'upperarm_l', 0.21, 0.18);
  joint(torso, 'upperarm_r', -0.21, 0.18);
  const clips: RigClipSet = {
    idle: new AnimationClip('idle', 1, []), run: new AnimationClip('run', 1, []), gaits: [], hit: [], death: [],
    rise: null, actions: new Map(), unarmed: null, stances: new Map(),
  };
  const loaded: LoadedRig = { def, template, clips, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), attachments: new Map(), wearables: new Map() };
  const look: RigLook = { tint: enemy.tint, glow: enemy.color, ghost: kind === 'echo' ? createGhostUniforms(new Color(enemy.color), 1) : null, feather: false };
  return instantiateRig(loaded, library, kind === 'friendly' ? look : { ...look, enemy }, 'together', true);
}

function mantle(rig: RigInstance): Mesh {
  const mesh = must(rig.model.getObjectByName('EnemyMantle'), 'mantle');
  assert.ok(isMesh(mesh) && mesh.material instanceof MeshStandardMaterial);
  return mesh;
}

void test('a mantle pivots with the upper spine while the fitted mask follows the head', (): void => {
  const rig: RigInstance = soldier('unfinished_colossus');
  const mesh: Mesh = mantle(rig);
  const chest = must(rig.model.getObjectByName('spine_03'), 'chest');
  const neck = must(rig.model.getObjectByName('neck_01'), 'neck');
  assert.equal(mesh.parent, chest);
  assert.equal(rig.model.getObjectByName('BossCrest')?.parent?.name, 'Head');
  assert.ok(mesh.castShadow);
  chest.rotation.x = 0.42;
  chest.scale.setScalar(1.09);
  rig.root.rotation.y = 0.64;
  assert.ok(mesh.getWorldPosition(new Vector3()).distanceTo(neck.getWorldPosition(new Vector3())) < 1e-6);
  rig.dispose();
});

void test('the first pack and its boss have distinct cuts with intact facets, cloth and inlay in a single mesh', (): void => {
  const silhouettes: Set<string> = new Set();
  for (const id of ['unfinished_taker', 'split_thrower', 'echo_healer', 'hall_breaker', 'unfinished_colossus', 'first_to_stop']) {
    const rig: RigInstance = soldier(id);
    const mesh: Mesh = mantle(rig);
    const geometry = mesh.geometry;
    geometry.computeBoundingBox();
    const bounds = must(geometry.boundingBox, 'shape');
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const heat = geometry.getAttribute('ember');
    assert.equal(position.count, normal.count);
    assert.equal(position.count, heat.count);
    assert.equal(position.count, geometry.getAttribute('color').count);
    if (id === 'first_to_stop') {
      assert.ok(position.count / 3 <= 600);
      assert.ok(heat.array.some((value: number): boolean => value > 0 && value < 0.1));
    } else assert.ok(position.count / 3 <= 480, id);
    assert.equal(geometry.groups.length, 0);
    assert.ok(Math.min(...heat.array) < 0 && Math.max(...heat.array) > 0, id);
    for (let i: number = 0; i < normal.count; i++) assert.ok(new Vector3().fromBufferAttribute(normal, i).length() > 0.99, id);
    const shape: string = bounds.getSize(new Vector3()).toArray().join(',');
    assert.ok(!silhouettes.has(shape), id);
    silhouettes.add(shape);
    if (id === 'unfinished_colossus' || id === 'first_to_stop') assert.ok(bounds.max.y > 0.6);
    else assert.ok(bounds.max.y < 0.5);
    rig.dispose();
  }
});

void test('the Reckoner wears a single pierced dial with an open centre and an intact silhouette', (): void => {
  const boss = must(content.monsters.get('timekeeper_gatekeeper'), 'Reckoner');
  assert.equal(boss.mantle, 'dial');
  const rig: RigInstance = soldier(boss);
  const mesh: Mesh = mantle(rig);
  const normal = mesh.geometry.getAttribute('normal');
  const position = mesh.geometry.getAttribute('position');
  assert.equal(normal.count, position.count);
  assert.ok(normal.count / 3 < 1300);
  const colour = mesh.geometry.getAttribute('color');
  const plate = new Color('#2a4550');
  const tint = new Color();
  const caps: Set<number> = new Set();
  let rim: number = 0;
  for (let i: number = 0; i < normal.count; i++) {
    tint.fromBufferAttribute(colour, i);
    if (Math.abs(tint.g - plate.g) < 1e-6 && Math.abs(tint.b - plate.b) < 1e-6 && Math.abs(position.getX(i)) > 0.38) {
      caps.add(Math.sign(position.getX(i)));
    }
    assert.ok(new Vector3().fromBufferAttribute(normal, i).length() > 0.99);
    if (position.getY(i) > 0.4) {
      assert.ok(position.getZ(i) < 0);
      rim++;
    }
  }
  assert.ok(rim > 100);
  assert.deepEqual(caps, new Set([-1, 1]));
  const other: RigInstance = soldier({ ...boss, id: 'another_wearer' });
  const changed: RigInstance = soldier({ ...boss, mantle: 'sovereign' });
  assert.deepEqual(mantle(other).geometry.getAttribute('position').array, position.array);
  const comparison: Mesh = mantle(changed);
  assert.notEqual(comparison.geometry.getAttribute('position').count, position.count);
  assert.ok(mesh.material instanceof MeshStandardMaterial && comparison.material instanceof MeshStandardMaterial);
  assert.ok(mesh.material.roughness > comparison.material.roughness);
  assert.ok(mesh.material.color.g < comparison.material.color.g);
  other.dispose();
  changed.dispose();
  rig.dispose();
});

void test('soldiers share a casting at rest, take hits independently and release it with the last wearer', (): void => {
  const first: RigInstance = soldier('unfinished_taker');
  const second: RigInstance = soldier('unfinished_taker');
  const a: Mesh = mantle(first);
  const b: Mesh = mantle(second);
  let releases: number = 0;
  a.geometry.addEventListener('dispose', (): void => { releases++; });
  assert.equal(a.geometry, b.geometry);
  first.stepWear(step);
  second.stepWear(step);
  assert.equal(a.material, b.material);
  first.setFlash(new Color('#ffffff'), 1);
  first.stepWear(step);
  assert.notEqual(a.material, b.material);
  first.dispose();
  assert.equal(releases, 0);
  second.dispose();
  assert.equal(releases, 1);
});

void test('friendly rigs and spectral echoes retain their own silhouettes', (): void => {
  for (const kind of ['friendly', 'echo'] as const) {
    const rig: RigInstance = soldier('unfinished_colossus', kind);
    assert.equal(rig.model.getObjectByName('EnemyMantle'), undefined);
    assert.equal(rig.model.getObjectByName('BossCrest'), undefined);
    rig.dispose();
  }
});
