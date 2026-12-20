import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BotPlan } from './bot-plan.ts';
import { STAND_WEIGHTS, planAttack } from './bot-plan.ts';
import { loadContent } from './content/content.ts';
import type { Content, SkillDef } from './content/types.ts';
import { createWorld } from './world/create.ts';
import type { Command, MonsterState, World } from './world/types.ts';

const content: Content = loadContent();

const PLAN: BotPlan = { name: 'test', flaskAt: 0.5, manaFlaskAt: null, rolls: true, loot: true, lineSeconds: 0, readSeconds: 0, paths: ['wind'], skills: ['echo_company'], route: [], weights: STAND_WEIGHTS, focus: null, style: 'stand', keepGap: 0, weapons: 'any', avoid: [] };

void test('a build calls its shades on a foe in reach, though the call itself deals no damage', (): void => {
  const world: World = createWorld(content, { seed: 9, save: null });
  const call: SkillDef | undefined = content.skills.get('echo_company');
  assert.ok(call !== undefined);
  world.player.skills = [content.skills.get('cleave') ?? null, call, null, null, null, null];
  world.player.mana = 200;
  const target: MonsterState | undefined = world.monsters[0];
  assert.ok(target !== undefined);
  target.pos = { x: world.player.pos.x + 4, z: world.player.pos.z };
  const calls = (plan: BotPlan): boolean => planAttack(world, plan, target, [target]).some((command: Command): boolean => command.type === 'skill' && command.slot === 1);
  assert.equal(calls(PLAN), true);
  assert.equal(calls({ ...PLAN, avoid: ['echo_company'] }), false);
});
