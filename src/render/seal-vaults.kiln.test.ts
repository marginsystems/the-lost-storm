import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Mesh, MeshStandardMaterial } from 'three';
import { arena } from '../../test/arena-support.ts';
import type { ZoneProp } from '../../sim/content/types.ts';
import { createVaults } from './seal-vaults.ts';

void test('the kiln keyhole pulses until its seal opens and the lid clears the cache on return', (): void => {
  const prop: ZoneProp = { prop: 'cache_gold_bag', x: 7, z: 7, y: 0, rotationDegrees: 0, when: [], vault: { form: 'kiln', seal: 'lock' } };
  const zone = { ...arena(28).zone, props: [prop] };
  const group = new Group();
  for (const returning of [false, true]) {
    const view = createVaults(zone, group);
    const lid = group.children.find((child): boolean => child.children.length > 0);
    assert.ok(lid);
    const ember = lid.children[0];
    assert.ok(ember instanceof Mesh && ember.material instanceof MeshStandardMaterial);
    if (!returning) {
      view.update({}, 0);
      const start: number = ember.material.emissiveIntensity;
      view.update({ other: 'yes' }, 0.4);
      assert.notEqual(ember.material.emissiveIntensity, start);
      assert.equal(lid.scale.toArray()[0], 1);
      view.update({ lock: 'yes' }, 0.4);
      assert.ok(lid.scale.x > 0 && lid.scale.x < 1);
    }
    view.update({ lock: 'yes' }, returning ? 0 : 1);
    assert.equal(lid.visible, false);
    view.dispose();
    assert.equal(group.children.length, 0);
  }
});
