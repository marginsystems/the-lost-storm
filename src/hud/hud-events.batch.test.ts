import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import type { World, WorldEvent } from '../../sim/world/types.ts';
import { must, worldIn } from '../../test/support.ts';
import type { ActionId } from '../settings/bindings.ts';
import type { HudPanel } from './hud-api.ts';
import { createHudEvents } from './hud-events.ts';
import type { HudEvents } from './hud-events.ts';
import type { OverlayOutcome } from './overlay-core.ts';

const content: Content = loadContent();
const NOW: number = 5_000;
const FOE: number = 777;

function damageEvent(sourceId: number, targetId: number, targetTeam: 'player' | 'monster', dealt: number): WorldEvent {
  return {
    type: 'damage',
    targetId,
    sourceId,
    targetTeam,
    amount: dealt,
    dealt,
    crit: false,
    killed: false,
    pos: { x: 0, z: 0 },
    direction: { x: 1, z: 0 },
    skill: must(content.skills.get('cleave'), 'cleave'),
    burn: false,
    shoveGraced: false,
  };
}

function makeHarness(): { readonly events: HudEvents; readonly calls: string[]; readonly hero: number } {
  const calls: string[] = [];
  const world: World = worldIn(content, content.world.start, 1);
  const events: HudEvents = createHudEvents({
    api: { touch: false, world },
    banners: { show: (): void => undefined, passing: (): void => undefined },
    notices: { show: (): void => undefined, say: (): void => undefined },
    globes: {
      flashLife: (): void => void calls.push('flash'),
      mendLife: (): void => void calls.push('mend'),
    },
    tailwind: { spent: (): void => undefined },
    fps: {
      recordDamage: (at: number, amount: number): void => void calls.push(`dealt ${at} ${amount}`),
      resetDps: (): void => void calls.push('reset'),
    },
    skillBar: { press: (): void => undefined, learned: (): void => undefined },
    flasks: { refused: (): void => undefined },
    xp: { gained: (): void => undefined },
    progress: { xp: (): void => undefined, level: (): void => undefined, more: (): void => undefined },
    quests: { handle: (): void => undefined },
    dialogue: { show: (): void => undefined },
    barks: { say: (): void => undefined, clear: (): void => undefined },
    bagFull: { show: (): void => undefined },
    hints: { teaches: (): boolean => false, teachesSkill: (): boolean => false },
    overlays: { send: (): OverlayOutcome => 'shown' },
    now: (): number => NOW,
    keyOf: (action: ActionId): string => action,
    refreshOpen: (_panel: HudPanel): void => undefined,
    acknowledgeBag: (): void => undefined,
    closeDialogue: (): void => undefined,
    forgetMap: (): void => undefined,
  });
  return { events, calls, hero: world.player.id };
}

void test('multiple monster hits, hero hits and mends in one tick coalesce to single HUD updates', (): void => {
  const { events, calls, hero } = makeHarness();
  events.handle([
    damageEvent(hero, FOE, 'monster', 15),
    damageEvent(hero, FOE + 1, 'monster', 25),
    damageEvent(hero, FOE + 2, 'monster', 10),
    damageEvent(FOE, hero, 'player', 8),
    damageEvent(FOE + 1, hero, 'player', 9),
    { type: 'mend', actorId: hero, amount: 4 },
    { type: 'heal', sourceId: hero, targetId: hero, amount: 6, wanted: 6, skill: must(content.skills.get('cleave'), 'cleave'), pos: { x: 0, z: 0 } },
  ]);
  assert.deepEqual(calls, [`dealt ${NOW} 50`, 'flash', 'mend']);
});

void test('damage dealt before a zone change flushes before resetDps and never leaks into the next zone', (): void => {
  const { events, calls, hero } = makeHarness();
  events.handle([
    damageEvent(hero, FOE, 'monster', 30),
    { type: 'zone_changed', from: 'a', to: 'b' },
    damageEvent(hero, FOE, 'monster', 12),
  ]);
  assert.deepEqual(calls, [`dealt ${NOW} 30`, 'reset', `dealt ${NOW} 12`]);
});
