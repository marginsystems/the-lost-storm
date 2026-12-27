import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture, Vector3 } from 'three';
import type { Material, Object3D } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { WEAPON_KINDS } from '../../sim/content/types.ts';
import type { AttachmentDef, Content, WeaponKind } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import { actorBounds } from './actor-bounds.ts';
import type { Dresser } from './character-library.ts';
import { createRigGlow } from './ghost-material.ts';
import { isMesh } from './rest-looks.ts';
import { shadedCopy } from './shadow-shade.ts';
import { fitWeapon } from './weapon-fittings.ts';

const content: Content = loadContent();
const plain: Dresser = (_paint: Readonly<Record<string, string>>, material: Material): Material => material;

function weapon(kind: WeaponKind): AttachmentDef {
  for (const base of content.itemBases.values()) {
    if (base.weaponKind === kind && base.visual !== null) return must(content.attachments.get(base.visual), kind);
  }
  throw new Error(kind);
}

function stock(kind: WeaponKind): Group {
  const template: Group = new Group();
  const part: Mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  if (kind === 'crossbow') {
    part.scale.set(0.72, 0.09, 0.58);
    part.position.set(0.144, 0.02, 0.007);
  } else {
    part.scale.set(0.09, 1.02, 0.05);
    part.position.y = 0.39;
  }
  template.add(part);
  return template;
}

function fittings(template: Object3D): Mesh {
  const part: Object3D = must(template.getObjectByName('weapon_fittings'), 'fittings');
  assert.ok(isMesh(part));
  return part;
}

void test('each weapon family adds a single rigid fitting without changing the grip or the trail endpoint', (): void => {
  for (const kind of WEAPON_KINDS) {
    const template: Group = stock(kind);
    template.updateMatrixWorld(true);
    const before: Box3 = actorBounds(template, new Box3());
    fitWeapon(template, content, weapon(kind), plain);
    const mesh: Mesh = fittings(template);
    const axis: 'x' | 'y' = kind === 'crossbow' ? 'x' : 'y';
    const bounds: Box3 = actorBounds(mesh, new Box3());
    assert.equal(template.children.length, 2);
    assert.ok(bounds.min[axis] > 0.065, kind);
    assert.ok(bounds.max[axis] <= before.max[axis] + 1e-6, kind);
    assert.equal(mesh.castShadow, true);
    const positions = mesh.geometry.getAttribute('position');
    assert.ok(positions.count > 0 && positions.count < 6000);
    for (const name of ['normal', 'color', 'uv', 'inlayHeat']) {
      const values = mesh.geometry.getAttribute(name);
      assert.equal(values.count, positions.count);
      assert.ok(values.array.every(Number.isFinite));
    }
    const heat = mesh.geometry.getAttribute('inlayHeat').array;
    assert.ok(heat.some((n: number): boolean => n > 0));
    assert.ok(heat.some((n: number): boolean => n === 0));
  }
});

void test('the crown follows a staff shaft set off centre inside a transformed model', (): void => {
  const template: Group = stock('staff');
  const shaft: Object3D = must(template.children[0], 'shaft');
  shaft.position.set(0.075, 0.39, -0.063);
  const head: Mesh = new Mesh(new BoxGeometry(0.6, 0.08, 0.2));
  head.position.set(0.12, 0.82, 0.07);
  template.add(head);
  fitWeapon(template, content, weapon('staff'), plain);
  const centre: Vector3 = actorBounds(fittings(template), new Box3()).getCenter(new Vector3());
  assert.ok(Math.abs(centre.x - shaft.position.x) < 1e-6);
  assert.ok(Math.abs(centre.z - shaft.position.z) < 1e-6);
});

void test('the two crossbow wings leave an open bolt channel', (): void => {
  const template: Group = stock('crossbow');
  fitWeapon(template, content, weapon('crossbow'), plain);
  const positions = fittings(template).geometry.getAttribute('position');
  for (let i: number = 0; i < positions.count; i += 3) {
    const side: number = Math.sign(positions.getZ(i) - 0.007);
    for (let j: number = i; j < i + 3; j++) assert.ok((positions.getZ(j) - 0.007) * side > 0.008);
  }
});

void test('the fittings share surface maps and rigid geometry without tinting the source material', (): void => {
  const packed: Texture = new Texture();
  const source: MeshStandardMaterial = new MeshStandardMaterial({ map: new Texture(), normalMap: new Texture(), roughnessMap: packed, metalnessMap: packed });
  const template: Group = stock('blade');
  fitWeapon(template, content, weapon('blade'), (): Material => source);
  const first: Mesh = fittings(template);
  const second: Mesh = fittings(template.clone(true));
  assert.equal(first.geometry, second.geometry);
  assert.ok(first.material instanceof MeshStandardMaterial);
  assert.notEqual(first.material, source);
  assert.equal(source.vertexColors, false);
  const worn: MeshStandardMaterial = shadedCopy(first.material, createRigGlow());
  assert.equal(worn.vertexColors, true);
  assert.equal(worn.map, source.map);
  assert.equal(worn.normalMap, source.normalMap);
  assert.equal(worn.roughnessMap, packed);
  assert.equal(worn.metalnessMap, packed);
  const steel: MeshStandardMaterial = new MeshStandardMaterial({ metalness: worn.metalness, vertexColors: true });
  assert.notEqual(shadedCopy(steel, createRigGlow()).customProgramCacheKey(), worn.customProgramCacheKey());
  assert.ok(Object.hasOwn(worn.defines ?? {}, 'STORM_WEAPON_INLAY'));
  assert.equal(Object.hasOwn(source.defines ?? {}, 'STORM_WEAPON_INLAY'), false);
});

void test('an unrelated prop and an empty weapon placeholder get no fittings', (): void => {
  const prop: Group = stock('blade');
  fitWeapon(prop, content, must(content.attachments.get('warden_lantern'), 'lantern'), plain);
  assert.equal(prop.children.length, 1);
  const empty: Group = new Group();
  fitWeapon(empty, content, weapon('blade'), plain);
  assert.equal(empty.children.length, 0);
});
