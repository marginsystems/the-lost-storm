import { key, t, tn } from '../../sim/text/translate.ts';
import { hoardGain, hoardHolds } from '../../sim/world/run-hoard.ts';
import type { HoardGain } from '../../sim/world/run-hoard.ts';
import type { Hoard, HoardLoss, LongestRow, StairWay } from '../../sim/world/run-types.ts';
import { floorOf } from '../../sim/world/descent-path.ts';
import type { World } from '../../sim/world/types.ts';
import { el, label, setClass, setText } from './dom.ts';
import { setParts } from './line-parts.ts';
import { depthRoman } from './run-table-model.ts';

export interface WayView {
  readonly title: string;
  readonly line: string;
  readonly note: string;
}

export interface DescentHoardModel {
  readonly line: string;
  readonly home: WayView | null;
  readonly down: WayView | null;
}

const LOST: Readonly<Record<HoardLoss, string>> = {
  fell: key('You fell. The hoard is lost.'),
  late: key('The clock ran out. The hoard is lost.'),
  left: key('You left the floor. The hoard is lost.'),
};

const NOTHING: DescentHoardModel = { line: '', home: null, down: null };

export function hoardText(hoard: HoardGain): string {
  const items: string = tn('{count} item', '{count} items', hoard.items);
  return hoard.gold > 0 ? t('{items} and {gold} gold', { items, gold: hoard.gold }) : items;
}

export function stairName(world: Pick<World, 'run' | 'content'>): string {
  const way: StairWay | undefined = world.run.way;
  const zone: string | undefined = way === undefined ? undefined : world.content.zones.get(way.zone)?.name;
  return way === undefined || zone === undefined ? t('The Long Stair') : t('Depth {depth} · {zone}', { depth: depthRoman(way.depth), zone });
}

function nextGain(world: World, row: number, depth: number): number {
  const stair = world.content.runTable.stair;
  if (stair === undefined) return 0;
  const room: number = stair.mostItems - (world.run.hoard?.items ?? 0);
  return Math.max(0, Math.min(room, hoardGain(stair, row + 1, depth, 0).items));
}

function choice(world: World, way: StairWay, hoard: Hoard | undefined): DescentHoardModel {
  const held: string | null = hoard !== undefined && hoardHolds(hoard) ? hoardText(hoard) : null;
  const more: number = nextGain(world, hoard?.row ?? 1, way.depth);
  return {
    line: '',
    home: { title: t('Portal home'), line: held === null ? t('Keep your drops') : t('Win the hoard'), note: held ?? t('No hoard yet') },
    down: {
      title: t('Long Stair down'), line: stairName(world),
      note: more > 0 ? tn('Next Warden adds {count} item and gold', 'Next Warden adds {count} items and gold', more) : t('Next Warden adds gold'),
    },
  };
}

export function descentHoardModel(world: World): DescentHoardModel {
  const { way, hoard, active } = world.run;
  if (floorOf(world.zone) === undefined) return NOTHING;
  if (active === null) return way === undefined ? NOTHING : choice(world, way, hoard);
  if (hoard === undefined) return NOTHING;
  return { ...NOTHING, line: hoardHolds(hoard) ? t('Hoard: {hoard} · Lost if you fall', { hoard: hoardText(hoard) }) : t('The next Warden starts your hoard · Lost if you fall') };
}

export function hoardLostText(why: HoardLoss): string {
  return t(LOST[why]);
}

export function longestRowText(row: LongestRow | undefined): string {
  return row === undefined ? '' : tn('Longest row: {count} Warden, down to Depth {depth}', 'Longest row: {count} Wardens, down to Depth {depth}', row.row, { depth: depthRoman(row.depth) });
}

interface WayElement {
  show(view: WayView | null): void;
}

function wayElement(parent: HTMLElement, side: string): WayElement {
  const element: HTMLDivElement = el('div', `hoard-way ${side}`, parent);
  const title: HTMLDivElement = label('hoard-way-title', '', element);
  const line: HTMLDivElement = label('hoard-way-line', '', element);
  const note: HTMLDivElement = label('hoard-way-note', '', element);
  return {
    show(view: WayView | null): void {
      if (view === null) return;
      setText(title, view.title, false);
      setText(line, view.line, false);
      setText(note, view.note, false);
    },
  };
}

export interface DescentHoardView {
  update(world: World): DescentHoardModel;
}

export function createDescentHoard(parent: HTMLElement): DescentHoardView {
  const line: HTMLDivElement = label('hoard-line', '', parent);
  const ways: HTMLDivElement = el('div', 'hoard-ways', parent);
  const home: WayElement = wayElement(ways, 'home');
  const down: WayElement = wayElement(ways, 'down');
  return {
    update(world: World): DescentHoardModel {
      const model: DescentHoardModel = descentHoardModel(world);
      if (model.line !== '') setParts(line, model.line);
      setClass(line, 'shown', model.line !== '');
      setClass(ways, 'shown', model.down !== null);
      home.show(model.home);
      down.show(model.down);
      return model;
    },
  };
}
