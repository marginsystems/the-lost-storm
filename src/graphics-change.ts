import type { Object3D } from 'three';
import { warnInConsole } from './backend/console-log.ts';
import { bodiesAhead } from './render/joined-body.ts';
import type { FramePacer } from './render/paced-work.ts';
import { browserPacer, gpuPaced, heldWhile, PACED_WORK } from './render/paced-work.ts';
import type { Stage } from './render/stage.ts';
import { primePaced, warmNextLook } from './render/warm-up.ts';
import { zoneLamps } from './render/zone-light-slots.ts';
import type { ZoneView } from './render/zone-view-types.ts';
import type { Display } from './settings/display.ts';
import { AUTO_DISPLAY } from './settings/display.ts';
import type { GraphicsPreset } from './settings/settings.ts';
import type { SettingsStore } from './settings/store.ts';

export interface GraphicsWish {
  readonly preset: GraphicsPreset;
  readonly display: Display;
}

export interface GraphicsChangeDeps {
  readonly wish: () => GraphicsWish;
  readonly shown: () => boolean;
  readonly look: (wish: GraphicsWish) => string;
  readonly prepare: (wish: GraphicsWish, live: () => boolean) => Promise<void>;
  readonly apply: (wish: GraphicsWish) => void;
  readonly preparing: (on: boolean) => void;
  readonly changed: () => void;
}

export interface GraphicsChange {
  readonly ask: () => void;
  readonly settle: () => void;
}

export function createGraphicsChange(deps: GraphicsChangeDeps): GraphicsChange {
  let drawn: GraphicsWish = deps.wish();
  let coming: GraphicsWish | null = null;
  let turn: number = 0;
  let telling: boolean = false;
  const alike = (one: GraphicsWish, other: GraphicsWish): boolean => deps.look(one) === deps.look(other);
  const tell = (on: boolean): void => {
    telling = true;
    try {
      deps.preparing(on);
    } finally {
      telling = false;
    }
  };
  const commit = (wish: GraphicsWish): void => {
    turn += 1;
    coming = null;
    drawn = wish;
    deps.apply(wish);
    tell(false);
  };
  const settle = (): void => {
    if (coming !== null) commit(coming);
  };
  const prepare = async (wish: GraphicsWish): Promise<void> => {
    turn += 1;
    const mine: number = turn;
    coming = wish;
    tell(true);
    try {
      await deps.prepare(wish, (): boolean => turn === mine);
    } catch (error: unknown) {
      warnInConsole(`Preparing the new graphics failed: ${String(error)}`);
    }
    if (turn !== mine) return;
    settle();
    deps.changed();
  };
  const ask = (): void => {
    if (telling) return;
    const wish: GraphicsWish = deps.wish();
    if (!deps.shown() || alike(drawn, wish)) {
      commit(wish);
      return;
    }
    if (coming !== null && alike(coming, wish)) {
      coming = wish;
      return;
    }
    void prepare(wish);
  };
  deps.apply(drawn);
  return { ask, settle };
}

export interface PlayGraphicsDeps {
  readonly stage: Stage;
  readonly view: () => ZoneView;
  readonly settings: SettingsStore;
  readonly covered: () => boolean;
  readonly density: (amount: number) => void;
  readonly busy: () => boolean;
  readonly menuOpen: () => boolean;
  readonly standIns: () => Promise<readonly Object3D[]>;
}

export interface RestSigns {
  readonly live: () => boolean;
  readonly busy: () => boolean;
  readonly menuOpen: () => boolean;
  readonly buildsHoldFrames: boolean;
}

export function restWaits({ live, busy, menuOpen, buildsHoldFrames }: RestSigns): boolean {
  return live() && (busy() || (buildsHoldFrames && !menuOpen()));
}

export function lendLook(stage: Pick<Stage, 'inLook'>, view: Pick<ZoneView, 'withLamps' | 'withDetail'>, { preset, display }: GraphicsWish): <T>(work: () => T) => T {
  const detailed = <T>(work: () => T): T => (view.withDetail === undefined ? work() : view.withDetail(preset.effectsDensity, work));
  return <T>(work: () => T): T => view.withLamps(preset.lights, (): T => detailed((): T => stage.inLook(preset, display, work)));
}

export async function prepareLook(stage: Stage, view: ZoneView, { preset, display }: GraphicsWish, pacer: FramePacer, live: () => boolean): Promise<void> {
  const within: <T>(work: () => T) => T = lendLook(stage, view, { preset, display });
  const passes: Promise<void> = stage.compileLook(preset, display);
  const bodies: readonly Object3D[] = within((): readonly Object3D[] => bodiesAhead(stage.scene));
  await warmNextLook(stage, stage.scene, stage.camera, bodies, pacer, { within, live, shownOnly: true });
  await passes;
  await primePaced(stage, pacer, live, (): number => PACED_WORK.frameBudgetMs);
}

export function createPlayGraphics({ stage, view, settings, covered, density, busy, menuOpen, standIns }: PlayGraphicsDeps): GraphicsChange {
  const wish = (): GraphicsWish => ({ preset: settings.preset(), display: settings.get().graphics.display ?? AUTO_DISPLAY });
  const look = ({ preset, display }: GraphicsWish): string => `${stage.lookKey(preset, display)}|${zoneLamps(preset.lights)}`;
  const warmRest = async (): Promise<void> => {
    const from: ZoneView = view();
    const wanted: string = look(wish());
    const live = (): boolean => view() === from && !covered() && look(wish()) === wanted;
    const quiet: FramePacer = heldWhile(gpuPaced(browserPacer(), stage.gpu), (): boolean => restWaits({ live, busy, menuOpen, buildsHoldFrames: stage.linking !== null }));
    try {
      await warmNextLook(stage, stage.scene, stage.camera, await standIns(), quiet, { within: <T>(work: () => T): T => work(), live, shownOnly: false });
    } catch (error: unknown) {
      warnInConsole(`Preparing what is still to come for the new graphics failed: ${String(error)}`);
    }
  };
  const change: GraphicsChange = createGraphicsChange({
    wish,
    shown: (): boolean => !covered(),
    look,
    prepare: (asked: GraphicsWish, live: () => boolean): Promise<void> => prepareLook(stage, view(), asked, gpuPaced(browserPacer(), stage.gpu), live),
    apply: ({ preset, display }: GraphicsWish): void => {
      stage.applyGraphics(preset, display);
      density(preset.effectsDensity);
      view().setGraphics(preset);
    },
    preparing: (on: boolean): void => settings.setPreparing(on),
    changed: (): void => void warmRest(),
  });
  settings.subscribe(change.ask);
  return change;
}
