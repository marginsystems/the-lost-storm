import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { chosenVariant } from '../../sim/stats.ts';
import { createWorld } from '../../sim/world/create.ts';
import { captureHideoutFx, createFxCaptureState } from '../hideout/fx-capture.ts';
import { hideoutFxFrame, readHideoutFxPayload } from '../hideout/fx-protocol.ts';
import { createOtherActionState, queueOtherFx, stepOtherAction } from './other-action.ts';

const CONTENT: Content = loadContent();

void test('each hero sends every skill start with the same skill and animation on the receiving side', (): void => {
  const zone = CONTENT.zones.get('hideout');
  assert.ok(zone);
  for (const hero of CONTENT.player.heroes) {
    const world = createWorld(CONTENT, { seed: 5, save: null, hero: hero.id });
    world.zone = zone;
    world.player.pos = { ...zone.playerStart };
    for (const skill of CONTENT.skills.values()) {
      const [start] = captureHideoutFx(world, [{ type: 'skill_start', actorId: world.player.id, skill, direction: { x: 1, z: 0 }, windup: 0.2, recovery: 0.3 }], createFxCaptureState());
      assert.ok(start, skill.id);
      const packet: unknown = JSON.parse(hideoutFxFrame(start));
      assert.ok(typeof packet === 'object' && packet !== null && 'fx' in packet);
      const payload = readHideoutFxPayload(packet.fx);
      assert.ok(payload, skill.id);
      const state = createOtherActionState();
      queueOtherFx(state, 100, 100, payload);
      const shown = stepOtherAction(state, CONTENT, 0.016, 100, true, 100, { ...zone.playerStart, facing: 0, moving: false, speed: 0 });
      assert.equal(shown.action?.skill.id, skill.id);
      assert.equal(shown.action.skill.animation, skill.animation);
    }
  }
});

void test('weapon, power and tree transformations preserve the resolved form across the Hideout wire', (): void => {
  const zone = CONTENT.zones.get('hideout');
  assert.ok(zone);
  const changes = [
    ...[...CONTENT.itemBases.values()].flatMap((item) => item.variants.concat(item.power?.variants ?? [])),
    ...CONTENT.skillTree.flatMap((node) => node.variants),
  ];
  assert.ok(changes.some((change) => change.becomes === 'quarrel'));
  for (const hero of CONTENT.player.heroes) {
    const world = createWorld(CONTENT, { seed: 5, save: null, hero: hero.id });
    world.zone = zone;
    world.player.pos = { ...zone.playerStart };
    for (const change of changes) {
      const base = CONTENT.skills.get(change.skill);
      const form = CONTENT.skills.get(change.becomes);
      assert.ok(base && form);
      const skill = chosenVariant(CONTENT, base, [], [], [change]);
      assert.equal(skill.id, base.id);
      const direction = { x: 1, z: 0 };
      const actorId = world.player.id;
      const [start, impact] = captureHideoutFx(world, [
        { type: 'skill_start', actorId, skill, direction, windup: 0.2, recovery: 0.3 },
        { type: 'skill_impact', actorId, team: 'player', skill, origin: world.player.pos, direction, hits: 0, echo: false },
      ], createFxCaptureState());
      assert.ok(start?.kind === 'skill_start' && impact?.kind === 'skill_impact');
      assert.equal(start.skill, form.id);
      assert.equal(start.anim, undefined);
      assert.equal(impact.skill, form.id);
      assert.equal(impact.areaScale, undefined);
      const state = createOtherActionState();
      queueOtherFx(state, 100, 100, start);
      const shown = stepOtherAction(state, CONTENT, 0.016, 100, true, 100, { ...zone.playerStart, facing: 0, moving: false, speed: 0 });
      assert.equal(shown.action?.skill, form);
    }
  }
});
