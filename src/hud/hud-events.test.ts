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
import type { OverlayEvent, OverlayOutcome } from './overlay-core.ts';

const content: Content = loadContent();
const NOW = 1234;
const STRANGER = 9999;
const TAUGHT = 'dodge_roll';

interface Bench {
  readonly events: HudEvents;
  readonly calls: string[];
  readonly world: World;
  readonly hero: number;
}

function bench(): Bench {
  const calls: string[] = [];
  const note = (name: string) => (...values: readonly unknown[]): void => {
    calls.push([name, ...values.filter((value: unknown): boolean => typeof value !== 'object')].join(' '));
  };
  const world: World = worldIn(content, content.world.start, 1);
  const events: HudEvents = createHudEvents({
    api: { touch: false, world },
    banners: { show: note('banner'), passing: note('passing') },
    notices: { show: note('notice'), say: note('say') },
    globes: { flashLife: note('flash'), mendLife: note('mend') },
    tailwind: { spent: note('tailwind') },
    fps: { recordDamage: note('dealt'), resetDps: note('reset') },
    skillBar: { press: note('press'), learned: note('learned') },
    flasks: { refused: note('refused') },
    xp: { gained: note('gained') },
    progress: { xp: note('rise'), level: note('level'), more: note('more points') },
    quests: { handle: note('quest') },
    dialogue: { show: note('line') },
    barks: { say: note('bark'), clear: note('barks cleared') },
    bagFull: { show: note('bag full') },
    hints: { teaches: (): boolean => false, teachesSkill: (skill: string): boolean => skill === TAUGHT },
    overlays: {
      send(event: OverlayEvent): OverlayOutcome {
        calls.push(`overlay ${event.type}${event.type === 'interrupt' ? ` ${event.cause}` : ''}`);
        return 'shown';
      },
    },
    now: (): number => NOW,
    keyOf: (action: ActionId): string => action,
    refreshOpen: (panel: HudPanel): void => void calls.push(`refresh ${panel}`),
    acknowledgeBag: note('bag noted'),
    closeDialogue: note('dialogue closed'),
    forgetMap: note('map forgotten'),
  });
  return { events, calls, world, hero: world.player.id };
}

function damage(sourceId: number, targetId: number, targetTeam: 'player' | 'monster'): WorldEvent {
  return {
    type: 'damage',
    targetId,
    sourceId,
    targetTeam,
    amount: 20,
    dealt: 12,
    crit: false,
    killed: false,
    pos: { x: 0, z: 0 },
    direction: { x: 1, z: 0 },
    skill: must(content.skills.get('cleave'), 'cleave'),
    burn: false,
    shoveGraced: false,
  };
}

void test('damage to the hero flashes the life globe and damage by the hero is counted', (): void => {
  const { events, calls, hero } = bench();
  events.handle([damage(STRANGER, hero, 'player')]);
  assert.deepEqual(calls, ['flash']);
  calls.length = 0;
  events.handle([damage(hero, STRANGER, 'monster')]);
  assert.deepEqual(calls, [`dealt ${NOW} 12`]);
});

void test('events of another hero are ignored', (): void => {
  const { events, calls } = bench();
  events.handle([
    damage(STRANGER, STRANGER, 'monster'),
    { type: 'xp', hero: STRANGER, amount: 5, reduced: null },
    { type: 'level_up', hero: STRANGER, level: 2 },
    { type: 'skill_unlocked', hero: STRANGER, skill: 'cleave', slot: 0 },
    { type: 'checkpoint', hero: STRANGER, checkpoint: 'any', pos: { x: 0, z: 0 } },
    { type: 'notice', reason: 'inventory_full', hero: STRANGER },
  ]);
  assert.deepEqual(calls, []);
});

void test('a level names every point that came with it, and a point that follows is added to the banner', (): void => {
  const { events, calls, hero } = bench();
  events.handle([{ type: 'chart_point', hero, source: 'level', points: 2 }, { type: 'level_up', hero, level: 2 }]);
  assert.deepEqual(calls.filter((call: string): boolean => /^(level|more)/.test(call)), ['level 2 2']);
  calls.length = 0;
  events.handle([{ type: 'chart_point', hero, source: 'first_moment', points: 1 }]);
  assert.deepEqual(calls.filter((call: string): boolean => /^(level|more)/.test(call)), ['more points 1']);
});

void test('two levels in one frame show one banner, with the points of both counted once', (): void => {
  const { events, calls, hero } = bench();
  events.handle([
    { type: 'chart_point', hero, source: 'level', points: 2 },
    { type: 'level_up', hero, level: 2 },
    { type: 'chart_point', hero, source: 'level', points: 2 },
    { type: 'level_up', hero, level: 3 },
  ]);
  assert.deepEqual(calls.filter((call: string): boolean => /^(level|more)/.test(call)), ['level 3 4']);
});

void test('a waypoint and a checkpoint are passing news, a new skill is not', (): void => {
  const { events, calls, hero, world } = bench();
  events.handle([{ type: 'waypoint_unlocked', hero, zone: world.zone.id }, { type: 'checkpoint', hero, checkpoint: 'any', pos: { x: 0, z: 0 } }]);
  assert.deepEqual(calls.map((call: string): string => call.split(' ')[0] ?? ''), ['passing', 'passing']);
});

void test('a new skill gets a banner only when no hint is about to teach it', (): void => {
  const { events, calls, hero } = bench();
  events.handle([{ type: 'skill_unlocked', hero, skill: TAUGHT, slot: 5 }]);
  assert.deepEqual(calls, ['learned 5']);
  calls.length = 0;
  events.handle([{ type: 'skill_unlocked', hero, skill: 'cleave', slot: 0 }]);
  assert.equal(calls[0], 'learned 0');
  assert.ok(must(calls[1], 'banner').startsWith('banner '));
});

void test('a zone change names the zone, interrupts the panels and clears what belonged to the old one', (): void => {
  const { events, calls, world } = bench();
  events.handle([{ type: 'zone_changed', from: 'a', to: 'b' }]);
  assert.ok(must(calls[0], 'banner').startsWith(`banner ${world.zone.name}`));
  assert.deepEqual(calls.slice(1), ['overlay interrupt zone', 'map forgotten', 'barks cleared', 'reset']);
});

void test('a full bag shows its own sign and any other notice goes to the notices', (): void => {
  const { events, calls, world, hero } = bench();
  events.handle([{ type: 'notice', reason: 'inventory_full', hero }]);
  assert.deepEqual(calls, ['bag full false']);
  calls.length = 0;
  world.service = { kind: 'vendor', owner: 'warden_trader', anchor: { ...world.player.pos } };
  events.handle([{ type: 'notice', reason: 'inventory_full', hero }]);
  assert.deepEqual(calls, ['bag full true']);
  calls.length = 0;
  events.handle([{ type: 'notice', reason: 'no_mana' }, { type: 'notice', reason: 'flask_empty', hero }]);
  assert.deepEqual(calls, ['notice no_mana', 'notice flask_empty', 'refused']);
});

void test('the end of a talk closes its box', (): void => {
  const { events, calls } = bench();
  events.handle([{ type: 'dialogue_closed', npcId: 1, npc: 'any', talk: 'any', finished: true, replay: false, heroes: [] }]);
  assert.deepEqual(calls, ['dialogue closed']);
});

void test('a changed character refreshes the three panels once, after the rest of the batch', (): void => {
  const { events, calls, hero } = bench();
  events.handle([{ type: 'character_changed' }, { type: 'character_changed' }, { type: 'xp', hero, amount: 5, reduced: null }]);
  assert.deepEqual(calls, ['gained', 'rise 5', 'refresh inventory', 'refresh character', 'refresh tree']);
});
