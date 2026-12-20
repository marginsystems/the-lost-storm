import assert from 'node:assert/strict';
import { test } from 'node:test';
import raw from '../../data/descent-scenes.json' with { type: 'json' };
import { BOUNDARY_KITS } from './boundary-kits.ts';
import { loadContent } from './content.ts';
import { DESCENT_SCENES, readDescentScenes } from './descent-scenes.ts';

const content = loadContent();

void test('every Descent scene names props, surfaces and a boundary kit that exist', (): void => {
  for (const scene of DESCENT_SCENES.scenes.values()) {
    for (const prop of [...scene.rim, scene.landmark, scene.ruin, scene.rubble, scene.lamp]) assert.ok(content.props.has(prop), `${scene.id}: ${prop}`);
    for (const surface of [scene.bank, scene.road, scene.verge, scene.court]) assert.ok(content.surfaces.has(surface), `${scene.id}: ${surface}`);
    assert.ok(BOUNDARY_KITS.has(scene.boundary), `${scene.id}: ${scene.boundary}`);
  }
});

void test('every host rule matches a shipped zone', (): void => {
  for (const host of DESCENT_SCENES.hosts) {
    for (const id of host.zones) assert.ok(content.zones.has(id), id);
    for (const start of host.startsWith) assert.ok([...content.zones.keys()].some((id: string): boolean => id.startsWith(start)), start);
  }
});

void test('a rule that names an unknown scene is refused', (): void => {
  assert.throws((): void => { readDescentScenes({ ...raw, otherwise: { scene: 'market', alternate: 'nowhere' } }); }, /id of a scene/);
});
