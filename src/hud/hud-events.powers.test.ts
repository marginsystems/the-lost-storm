import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import type { World } from '../../sim/world/types.ts';
import { worldIn } from '../../test/support.ts';
import type { HudPanel } from './hud-api.ts';
import { createHudEvents } from './hud-events.ts';
import type { HudEvents } from './hud-events.ts';

const content: Content = loadContent();
const STRANGER: number = 9999;

function quiet(): void {}

function panels(): { readonly events: HudEvents; readonly refreshed: HudPanel[]; readonly hero: number } {
  const refreshed: HudPanel[] = [];
  const world: World = worldIn(content, content.world.start, 1);
  const events: HudEvents = createHudEvents({
    api: { touch: false, world },
    banners: { show: quiet, passing: quiet },
    notices: { show: quiet, say: quiet },
    globes: { flashLife: quiet, mendLife: quiet },
    tailwind: { spent: quiet },
    fps: { recordDamage: quiet, resetDps: quiet },
    skillBar: { press: quiet, learned: quiet },
    flasks: { refused: quiet },
    xp: { gained: quiet },
    progress: { xp: quiet, level: quiet, more: quiet },
    quests: { handle: quiet },
    dialogue: { show: quiet },
    barks: { say: quiet, clear: quiet },
    bagFull: { show: quiet },
    hints: { teaches: (): boolean => false, teachesSkill: (): boolean => false },
    overlays: { send: (): 'shown' => 'shown' },
    now: (): number => 0,
    keyOf: (): string => '',
    refreshOpen: (panel: HudPanel): void => void refreshed.push(panel),
    acknowledgeBag: quiet,
    closeDialogue: quiet,
    forgetMap: quiet,
  });
  return { events, refreshed, hero: world.player.id };
}

void test('a buff of your own refreshes the open panels once a batch, and a friend\'s buff refreshes none', (): void => {
  const { events, refreshed, hero } = panels();
  events.handle([{ type: 'powers_changed', hero: STRANGER }]);
  assert.deepEqual(refreshed, []);
  events.handle([{ type: 'powers_changed', hero }, { type: 'powers_changed', hero }]);
  assert.deepEqual(refreshed, ['inventory', 'character', 'tree']);
});
