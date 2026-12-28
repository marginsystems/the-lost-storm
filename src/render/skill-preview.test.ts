import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OrthographicCamera, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, SkillDef } from '../../sim/content/types.ts';
import { heldGear } from '../../sim/wear.ts';
import { readyBenchHero } from '../../sim/world/bench-hero.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { World } from '../../sim/world/types.ts';
import { must } from '../../test/support.ts';
import { createSkillEncounter } from '../../sim/world/skill-encounter.ts';
import { REHEARSAL } from './skill-rehearsal.ts';
import { RAIN_MIRROR } from './rain-mirror.ts';
import { frameSkill, previewGear } from './skill-preview.ts';

void test('preview gear follows the resolved form without replacing the equipped Millwheel', (): void => {
  const content: Content = loadContent();
  const world: World = createWorld(content, { seed: 24, save: null });
  readyBenchHero(world, { seed: 24, level: 18, weapon: 'the_millwheel', bar: ['cleave'] });
  const equipped: SkillDef = must(world.player.skills[0], 'Cleave');
  const fan: SkillDef = { ...must(content.skills.get('quarrel_fan'), 'Fanned Quarrel'), id: equipped.id };
  const held: readonly string[] = heldGear(content, world.player.equipped);
  const bow: readonly string[] = heldGear(content, { ...world.player.equipped, weapon: { base: 'hand_crossbow' } });
  assert.equal(equipped.form, 'cleave_millwheel');
  assert.notDeepEqual(held, bow);
  assert.deepEqual(previewGear(content, world.player, equipped), held);
  assert.deepEqual(previewGear(content, world.player, fan), bow);
  assert.deepEqual(heldGear(content, world.player.equipped), held);
});

void test('the camera reserves space above grouped enemies and tracks the full knockback envelope', (): void => {
  const content: Content = loadContent();
  const world: World = createWorld(content, { seed: 24, save: null });
  const camera: OrthographicCamera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 40);
  for (const id of ['cleave_millwheel', 'thunderclap', 'storm_bolt']) {
    const base: SkillDef = must(content.skills.get(id), id);
    const skill: SkillDef = { ...base, knockback: base.knockback * 1.5 };
    const encounter = createSkillEncounter(content, world.player, skill, { targets: 'group' });
    frameSkill(camera, encounter);
    assert.ok(camera.layers.isEnabled(0));
    assert.ok(camera.layers.isEnabled(RAIN_MIRROR.unreflectedLayer));
    camera.updateMatrixWorld();
    for (const monster of encounter.world.monsters) {
      assert.ok(Math.abs(monster.pos.x - encounter.world.player.pos.x) > 0.9, id);
    }
    while (encounter.elapsed < encounter.plan.cycle) {
      encounter.step(REHEARSAL.step);
      for (const { def, pos } of encounter.world.monsters) {
        const rig = must(content.rigs.get(def.rig), def.rig);
        const height: number = (rig.height * rig.scale + rig.lift) * def.scale;
        const head: Vector3 = new Vector3(pos.x, height, pos.z).project(camera);
        const feet: Vector3 = new Vector3(pos.x, 0, pos.z).project(camera);
        assert.ok(Math.abs(head.x) < 0.85 && head.y < 0.75 && feet.y > -0.88, `${id} at ${head.x}, ${head.y}, ${feet.y}`);
      }
    }
  }
});
