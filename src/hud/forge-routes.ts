import { LADDER } from '../../sim/world/run-state.ts';
import type { ForgeTarget } from '../../sim/content/run-table-types.ts';
import type { ZoneDef } from '../../sim/content/types.ts';
import { forgeTarget, slotName } from '../../sim/items.ts';
import { createRng } from '../../sim/rng.ts';
import { statLabel } from '../../sim/stat-text.ts';
import { t } from '../../sim/text/translate.ts';
import { forgeOpen, nextForge } from '../../sim/world/clockforge.ts';
import { reachedLevels } from '../../sim/world/run-table.ts';
import type { World } from '../../sim/world/types.ts';
import type { TablePick } from './run-table-model.ts';
import { el, label } from './dom.ts';

const ROUTES = { choices: 2, stride: 7919 } as const;

export interface Hunt {
  readonly zone: ZoneDef;
  readonly target: ForgeTarget;
}

export function huntChoices(world: World, depth: number): Hunt[] {
  if (!forgeOpen(world) || world.player.level < world.content.runTable.minLevel) return [];
  const number: number = nextForge(world);
  const random = createRng(number * ROUTES.stride + depth);
  const pool: ZoneDef[] = reachedLevels(world);
  const chosen: Hunt[] = [];
  while (pool.length > 0 && chosen.length < ROUTES.choices) {
    const zone: ZoneDef | undefined = pool.splice(random.int(0, pool.length - 1), 1)[0];
    if (zone === undefined) break;
    const target: ForgeTarget | null = forgeTarget(world.content, zone.id, number);
    if (target === null || chosen.some((hunt: Hunt): boolean => hunt.target.slot === target.slot)) continue;
    chosen.push({ zone, target });
  }
  return chosen;
}

export function forgeSummary(world: World, zone: string): string {
  const number: number = nextForge(world);
  const target: ForgeTarget | null = forgeTarget(world.content, zone, number);
  if (target === null) return '';
  const slot: string = slotName(target.slot);
  const stat: string = statLabel(target.stat);
  return number % world.content.runTable.forge.guarantee === 0
    ? t('Rare {slot} · {stat} guaranteed', { slot, stat })
    : t('Rare {slot} · Keep all clocks for {stat}', { slot, stat });
}

export function routeCards(parent: HTMLElement, choose: (zone: string) => void): (world: World, pick: TablePick) => void {
  const holder: HTMLDivElement = el('div', 'forge-routes', parent);
  let key: string = '';
  return (world: World, pick: TablePick): void => {
    const active: boolean = pick.pins.some((pin): boolean => pin.condition === world.content.runTable.forge.condition);
    const next: string = [world.player.level, forgeOpen(world), nextForge(world), ...world.player.waypoints, pick.depth, pick.zone, pick.pins.length, active].join('|');
    if (key === next) return;
    key = next;
    const hunts: Hunt[] = huntChoices(world, pick.depth);
    holder.replaceChildren();
    holder.hidden = hunts.length === 0;
    if (holder.hidden) return;
    const final: boolean = pick.depth >= LADDER.initial;
    label('rt-section-tag', final ? t('Clockforge · The Last Hour') : t('Clockforge · Choose a hunt'), holder);
    const list: HTMLDivElement = el('div', 'forge-paths', holder);
    for (const hunt of hunts) {
      const button: HTMLButtonElement = el('button', 'rt-preset', list);
      button.type = 'button';
      button.disabled = !active && pick.pins.length >= world.content.runTable.pins;
      button.classList.toggle('chosen', active && pick.zone === hunt.zone.id);
      label('rt-preset-name', t('Rare {slot}', { slot: slotName(hunt.target.slot) }), button);
      label('rt-preset-note', hunt.zone.name, button);
      button.addEventListener('click', (): void => choose(hunt.zone.id));
    }
    const tip: string = active && pick.zone !== null ? forgeSummary(world, pick.zone) : pick.pins.length >= world.content.runTable.pins ? t('Remove a condition to make room for Clockforge.') : t('Break clocks to stop beams or spare them for gold.');
    label('forge-hint', tip, holder);
  };
}
