import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferGeometry, Float32BufferAttribute, Group, Mesh } from 'three';
import { blinkAmount, createWayfarerBlink } from './wayfarer-blink.ts';

void test('a blink closes the lids, reopens, and leaves other instances of the rig alone', (): void => {
  const root: Group = new Group();
  const skin: BufferGeometry = new BufferGeometry();
  skin.setAttribute('position', new Float32BufferAttribute([0.034, 1.704, 0.079, 0, 1.65, 0.07], 3));
  const head: Mesh = new Mesh(skin);
  head.name = 'Head_1';
  head.userData['name'] = 'Head';
  root.add(head);
  const other: Mesh = new Mesh(skin);
  const blink = createWayfarerBlink(root);
  assert.notEqual(head.geometry, skin);
  const closed = head.geometry.morphAttributes.position?.[0];
  assert.ok(closed !== undefined && closed.getY(0) < skin.getAttribute('position').getY(0));
  assert.equal(closed.getY(1), skin.getAttribute('position').getY(1));
  blink.update(3276);
  assert.equal(head.morphTargetInfluences?.[0], 1);
  assert.equal(other.geometry.morphAttributes.position, undefined);
  assert.ok(blinkAmount(3240) > 0 && blinkAmount(3240) < 1);
  blink.update(3400);
  assert.equal(head.morphTargetInfluences[0], 0);
  blink.dispose();
  assert.equal(head.geometry, skin);
});
