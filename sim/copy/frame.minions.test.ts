import assert from 'node:assert/strict';
import { test } from 'node:test';
import { offset, run, shapeArena } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import type { SkillDef } from '../content/types.ts';
import { offenceOf } from '../world/combat.ts';
import { createWorld } from '../world/create.ts';
import type { MinionState } from '../world/minion-types.ts';
import { callMinions } from '../world/minions.ts';
import { joinParty } from '../world/party-join.ts';
import type { PlayerState, World } from '../world/types.ts';
import { enterZone } from '../world/zones.ts';
import type { CopySent } from './frame.ts';
import { applyFrame, frameFor, freshSent, readCopyFrame } from './frame.ts';

interface Seen {
  readonly id: number;
  readonly owner: number;
  readonly x: number;
  readonly z: number;
}

function seen(world: World): readonly Seen[] {
  return world.minions.map((minion: MinionState): Seen => ({ id: minion.id, owner: minion.ownerId, x: minion.pos.x, z: minion.pos.z }));
}

function send(server: World, client: World, hero: number, sent: CopySent): void {
  applyFrame(client, readCopyFrame(JSON.parse(JSON.stringify(frameFor(server, hero, sent)))), hero);
}

void test('a party member sees every hero\'s shades through frames, from their rising to their going', (): void => {
  const server: World = shapeArena(['echo_company']);
  const friend: PlayerState = joinParty(server, null, offset(-3, 0));
  const client: World = createWorld(server.content, { seed: 11, save: null });
  enterZone(client, server.zone, { type: 'start' });
  const sent: CopySent = freshSent();
  const skill: SkillDef = must(server.player.skills[0], 'Shadow Call');
  if (skill.delivery.type !== 'summon') throw new Error('Shadow Call calls no shades');
  callMinions(server, offenceOf(server.player), skill, skill.delivery, server.player.pos);
  send(server, client, friend.id, sent);
  assert.equal(client.minions.length, skill.delivery.count);
  assert.deepEqual(seen(client), seen(server));
  assert.deepEqual(client.minions.map((fighter) => fighter.attack.animation), server.minions.map((fighter) => fighter.attack.animation));
  assert.ok(client.minions.every((minion: MinionState): boolean => minion.def === server.content.minions.get(minion.def.id)));
  run(server, 1);
  send(server, client, friend.id, sent);
  assert.deepEqual(seen(client), seen(server));
  run(server, skill.delivery.lifetime + must(server.minions[0], 'a shade').def.fade);
  send(server, client, friend.id, sent);
  assert.deepEqual(client.minions, []);
});
