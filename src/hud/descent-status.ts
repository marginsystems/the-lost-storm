import { forged, livingClocks } from '../../sim/world/clockforge.ts';
import { depthLevel, shapedHere } from '../../sim/world/run-state.ts';
import type { RunSetup, RunTrialState } from '../../sim/world/run-types.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import { t, tn } from '../../sim/text/translate.ts';
import { clamp01, el, label, setClass, setText } from './dom.ts';
import { depthRoman } from './run-table-model.ts';
import type { WorldStatus } from './status.ts';

export interface DescentBarModel {
  readonly shown: boolean;
  readonly warden: boolean;
  readonly heading: string;
  readonly sub: string;
  readonly fraction: number;
}

export function descentBarModel(world: World): DescentBarModel {
  const active: RunSetup | null = shapedHere(world);
  const trial: RunTrialState | null = world.runTrial;
  if (active === null || trial === null || trial.zone !== world.zone.id || trial.cleared) {
    return { shown: false, warden: false, heading: '', sub: '', fraction: 0 };
  }
  const roman: string = depthRoman(active.depth);
  const level: number = depthLevel(world.content.runTable.depths, active.depth);
  const heading: string = t('Depth {depth} · Level {level}', { depth: roman, level });
  if (trial.wardenId !== null) {
    const warden: MonsterState | undefined = world.monsters.find((monster: MonsterState): boolean => monster.id === trial.wardenId && monster.alive);
    const name: string = warden?.def.name ?? trial.wardenName ?? t('Depth Warden');
    const fraction: number = warden === undefined || warden.maxLife <= 0 ? 1 : clamp01(warden.life / warden.maxLife);
    return {
      shown: true,
      warden: true,
      heading,
      sub: forged(world, active) ? t('{name} · Clocks {live}/{total}', { name, live: livingClocks(world).length, total: trial.clocks?.length ?? 0 }) : t('Depth Warden · {name}', { name }),
      fraction,
    };
  }
  const fraction: number = trial.goal > 0 ? clamp01(trial.progress / trial.goal) : 0;
  return {
    shown: true,
    warden: false,
    heading,
    sub: forged(world, active) ? t('Clockforge · {percent}%', { percent: Math.round(fraction * 100) }) : t('Storm Trial · {percent}%', { percent: Math.round(fraction * 100) }),
    fraction,
  };
}

export function descentWardenSubtitle(world: World, depth: number, name: string): string {
  return t('{name} · Depth {depth} · Level {level}', {
    name,
    depth: depthRoman(depth),
    level: depthLevel(world.content.runTable.depths, depth),
  });
}

export function descentClearSubtitle(world: World, depth: number, unlockedDepth: number | null, marksGained: number): string {
  const marks: string = marksGained > 0 ? tn('+{count} Storm Mark', '+{count} Storm Marks', marksGained) : '';
  if (unlockedDepth !== null) {
    const unlocked: string = t('Depth {depth} unlocked (Level {level})', {
      depth: depthRoman(unlockedDepth),
      level: depthLevel(world.content.runTable.depths, unlockedDepth),
    });
    if (world.run.clears === 1 && marksGained > 0) return t('{unlocked} · {marks} · Spend at Storm Temper', { unlocked, marks });
    return marks === '' ? unlocked : t('{unlocked} · {marks}', { unlocked, marks });
  }
  const done: string = t('Depth {depth} · Level {level}', {
    depth: depthRoman(depth),
    level: depthLevel(world.content.runTable.depths, depth),
  });
  return marks === '' ? done : t('{done} · {marks}', { done, marks });
}

export function createDescentStatus(parent: HTMLElement): WorldStatus {
  const element: HTMLDivElement = el('div', 'hud-descent', parent);
  const heading: HTMLDivElement = label('descent-head', '', element);
  const track: HTMLDivElement = el('div', 'descent-track', element);
  const fill: HTMLDivElement = el('div', 'descent-fill', track);
  const sub: HTMLDivElement = label('descent-sub', '', element);
  let shown: boolean | null = null;
  let lastFraction: number = -1;

  return {
    update(world: World): void {
      const model: DescentBarModel = descentBarModel(world);
      if (model.shown !== shown) {
        shown = model.shown;
        setClass(element, 'visible', model.shown);
      }
      if (!model.shown) return;
      setClass(element, 'warden', model.warden);
      setText(heading, model.heading, false);
      setText(sub, model.sub, false);
      const quantised: number = Math.round(model.fraction * 200) / 200;
      if (quantised !== lastFraction) {
        lastFraction = quantised;
        fill.style.transform = `scaleX(${quantised})`;
      }
    },
  };
}
