import { bannerPay, bannersPaid } from '../../sim/world/banner-pay.ts';
import { forged, livingClocks } from '../../sim/world/clockforge.ts';
import { floorOf, pathPowers, PATH, powerName } from '../../sim/world/descent-path.ts';
import type { BannerWage } from '../../sim/content/run-table-types.ts';
import { LADDER, clockSeconds, depthAdvance, depthLevel, maxUnlockedDepth, paceTarget, runElapsed, shapedHere } from '../../sim/world/run-state.ts';
import type { RunSetup, RunTrialState } from '../../sim/world/run-types.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import { t, tn } from '../../sim/text/translate.ts';
import { createDescentHoard } from './descent-hoard.ts';
import type { DescentHoardModel, DescentHoardView } from './descent-hoard.ts';
import { clamp01, el, label, setClass, setText } from './dom.ts';
import { setParts } from './line-parts.ts';
import { depthRoman, duration } from './run-table-model.ts';
import type { WorldStatus } from './status.ts';

export interface DescentBarModel {
  readonly shown: boolean;
  readonly warden: boolean;
  readonly heading: string;
  readonly sub: string;
  readonly fraction: number;
}

function forkPay(wage: BannerWage): string {
  return wage.leaderItems === 0 ? goldPay(wage) : tn('+{count} item per leader', '+{count} items per leader', wage.leaderItems);
}

function goldPay(wage: BannerWage): string {
  return wage.gold === 0 ? '' : t('+{gold}% gold', { gold: Math.round(wage.gold * 100) });
}

function runPay(wage: BannerWage): string {
  const items: string = wage.leaderItems === 0 ? '' : tn('+{count} item', '+{count} items', wage.leaderItems);
  const gold: string = goldPay(wage);
  return items === '' || gold === '' ? items + gold : t('{items}, {gold}', { items, gold });
}

function progressText(world: World, active: RunSetup, depth: string, percent: number): string {
  const pay: string = runPay(bannersPaid(world.content, world.zone, active));
  return pay === '' ? t('Depth {depth} · {percent}% cleared', { depth, percent }) : t('Depth {depth} · {percent}% · {pay}', { depth, percent, pay });
}

function stairChoice(world: World): boolean {
  return world.run.active === null && world.run.way !== undefined && floorOf(world.zone) !== undefined;
}

export function descentBarModel(world: World): DescentBarModel {
  const active: RunSetup | null = shapedHere(world);
  const trial: RunTrialState | null = world.runTrial;
  if (stairChoice(world)) return { shown: true, warden: false, heading: tn('The Long Stair is open · {count} Warden', 'The Long Stair is open · {count} Wardens in a row', world.run.hoard?.row ?? 1), sub: '', fraction: 1 };
  if (active === null || trial === null || trial.zone !== world.zone.id || trial.cleared) {
    return { shown: false, warden: false, heading: '', sub: '', fraction: 0 };
  }
  const roman: string = depthRoman(active.depth);
  const level: number = depthLevel(world.content.runTable.depths, active.depth);
  const floor = floorOf(world.zone);
  const powers = pathPowers(world.zone, active);
  const heading: string = floor === undefined ? t('Depth {depth} · Level {level}', { depth: roman, level }) : progressText(world, active, roman, Math.round(trial.progress / trial.goal * 100));
  if (trial.wardenId !== null) {
    const warden: MonsterState | undefined = world.monsters.find((monster: MonsterState): boolean => monster.id === trial.wardenId && monster.alive);
    const name: string = warden?.def.name ?? trial.wardenName ?? t('Depth Warden');
    const fraction: number = warden === undefined || warden.maxLife <= 0 ? 1 : clamp01(warden.life / warden.maxLife);
    return {
      shown: true,
      warden: true,
      heading,
      sub: powers.length > 0 ? t('Warden · {powers}', { powers: powers.map(powerName).join(' · ') }) : forged(world, active) ? t('{name} · Clocks {live}/{total}', { name, live: livingClocks(world).length, total: trial.clocks?.length ?? 0 }) : warden?.aggro === true ? t('Depth Warden') : t('Depth Warden · {name}', { name }),
      fraction,
    };
  }
  if (floor !== undefined && active.route !== undefined) {
    const fork = floor.forks[active.route.choices.length];
    if (fork !== undefined && world.player.pos.z > fork.cut + PATH.cell * (PATH.gate + 6)) {
      const last = active.route.choices.at(-1);
      const sub = last === true ? t('Red chosen · Follow the path to the next fork') : t('Blue chosen · Follow the path to the next fork');
      return { shown: true, warden: false, heading, sub, fraction: clamp01(trial.progress / trial.goal) };
    }
    const pay: string = fork === undefined ? '' : forkPay(bannerPay(world.content, fork.power));
    const sub: string = fork === undefined
      ? trial.progress < trial.goal ? t('Defeat more packs to fill the bar') : t('Enter the arena between the lamps')
      : fork.redLeft ? t('← {power}, {pay} · Safe →', { power: powerName(fork.power), pay })
        : t('← Safe · {power}, {pay} →', { power: powerName(fork.power), pay });
    return { shown: true, warden: false, heading, sub, fraction: clamp01(trial.progress / trial.goal) };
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

function clearResult(world: World, depth: number, unlockedDepth: number | null, marksGained: number): string {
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

export function descentClearSubtitle(world: World, depth: number, unlockedDepth: number | null, marksGained: number, vowOpened: boolean = false): string {
  const result: string = clearResult(world, depth, unlockedDepth, marksGained);
  return vowOpened ? t('{result} · A new choice of vows at the Descent Table', { result }) : result;
}

export function descentClock(world: World): string {
  const active = world.run.active;
  if (active === null) return '';
  const elapsed = clockSeconds(runElapsed(world.run));
  const gain = depthAdvance(elapsed);
  if (gain === 0) return t('Overtime · Keep loot · No advance');
  const remaining = duration(Math.ceil(LADDER.limit - elapsed));
  const next = paceTarget(world.content.runTable.depths, active.depth, elapsed);
  if (next <= maxUnlockedDepth(world.content, world.run)) return t('{remaining} left · No new depth', { remaining });
  return t('{remaining} left · On pace for Depth {next}', { remaining, next: depthRoman(next) });
}

export function descentResult(elapsed: number): string {
  if (depthAdvance(elapsed) === 0) return t('OVERTIME · NO ADVANCE');
  return t('DESCENT CLEARED · {time}', { time: duration(Math.floor(clockSeconds(elapsed))) });
}

export function createDescentStatus(parent: HTMLElement): WorldStatus {
  const element: HTMLDivElement = el('div', 'hud-descent', parent);
  const heading: HTMLDivElement = label('descent-head', '', element);
  const clock = label('descent-clock', '', element);
  const track: HTMLDivElement = el('div', 'descent-track', element);
  const fill: HTMLDivElement = el('div', 'descent-fill', track);
  const sub: HTMLDivElement = label('descent-sub', '', element);
  const hoard: DescentHoardView = createDescentHoard(element);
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
      const held: DescentHoardModel = hoard.update(world);
      setClass(element, 'warden', model.warden);
      setClass(element, 'hoarding', held.line !== '');
      setClass(element, 'choosing', held.down !== null);
      setParts(heading, model.heading);
      setParts(clock, descentClock(world));
      setClass(clock, 'urgent', runElapsed(world.run) >= LADDER.limit - 60);
      setText(sub, model.sub, false);
      const quantised: number = Math.round(model.fraction * 200) / 200;
      if (quantised !== lastFraction) {
        lastFraction = quantised;
        fill.style.transform = `scaleX(${quantised})`;
      }
    },
  };
}
