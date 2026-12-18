import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, Group, MeshStandardMaterial } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import { BOSSES, crestFor, forgeCrest, mountCrest } from './boss-crests.ts';
import { finishEnemy } from './enemy-finish.ts';

const content = loadContent();

void test('every loaded boss has a distinct crest and ordinary monsters retain their silhouettes', (): void => {
  for (const id of BOSSES.keys()) assert.ok(content.monsters.get(id)?.boss, id);
  const profiles: Set<string> = new Set();
  for (const def of content.monsters.values()) {
    const crest = crestFor(def);
    const material = new MeshStandardMaterial();
    finishEnemy(material, def);
    assert.ok(material.customProgramCacheKey().endsWith('-enemy'), def.id);
    material.dispose();
    if (def.boss === null) {
      assert.equal(crest, undefined);
      continue;
    }
    assert.ok(crest, def.id);
    const signature: string = JSON.stringify(crest);
    assert.ok(!profiles.has(signature), def.id);
    profiles.add(signature);
    const geometry = forgeCrest(crest);
    geometry.computeBoundingSphere();
    assert.ok(Number.isFinite(geometry.boundingSphere?.radius), def.id);
    assert.ok(geometry.getAttribute('ember').count === geometry.getAttribute('position').count);
    geometry.dispose();
  }
});

void test('headpieces follow a moving head and tolerate missing bones on stand-ins', (): void => {
  const def = must(content.monsters.get('the_loom'), 'loom');
  const crest = must(crestFor(def), 'headdress');
  const root = new Group();
  const material = new MeshStandardMaterial();
  assert.equal(mountCrest(root, def, crest, material), null);
  const bone = new Bone();
  bone.name = 'Head';
  root.add(bone);
  const geometry = must(mountCrest(root, def, crest, material), 'geometry');
  assert.equal(root.getObjectByName('BossCrest')?.parent, bone);
  geometry.dispose();
  material.dispose();
});
