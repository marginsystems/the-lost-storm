import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import type { Matrix4 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { VAULTS } from '../../sim/content/regalia.ts';
import type { Content, ZoneDef, ZoneProp } from '../../sim/content/types.ts';
import { arena } from '../../test/arena-support.ts';
import { wallMatrix } from './seal-vaults.ts';
import { vaultDress, vaultModel } from './vault-site.ts';
import { zoneModels, zoneSurfaces } from './zone-assets.ts';

const content: Content = loadContent();

void test('a zone with a vault loads its model and every surface it wears', (): void => {
  for (const form of VAULTS) {
    const prop: ZoneProp = { prop: 'cache_gold_bag', x: 7, z: 7, y: 0, rotationDegrees: 0, when: [], vault: { form, seal: 'lock' } };
    const zone: ZoneDef = { ...arena(28).zone, props: [prop] };
    assert.ok(zoneModels(content, zone).has(vaultModel(form)));
    for (const surface of Object.values(vaultDress(zone, form))) {
      assert.ok(content.surfaces.has(surface), surface);
      assert.ok(zoneSurfaces(content, zone).has(surface), surface);
    }
  }
});

void test('every wall of the vault faces outward', (): void => {
  for (let index: number = 0; index < 8; index += 1) {
    const at: Matrix4 = wallMatrix(index);
    const centre: Vector3 = new Vector3().setFromMatrixPosition(at);
    const outward: Vector3 = new Vector3(0, 0, 1).transformDirection(at);
    assert.ok(outward.dot(centre.normalize()) > 0.999);
  }
});
