import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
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
