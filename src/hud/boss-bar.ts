import { stunned } from '../../sim/world/stun.ts';
import { createReadout } from './monster-readout.ts';
import type { BossAffinity, BossDef, SkillElement } from '../../sim/content/types.ts';
import type { WardenKind } from '../../sim/content/run-table-types.ts';
import { wardenKindOf } from '../../sim/world/warden-kind.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import { pickTarget } from '../../sim/world/target.ts';
import type { Target } from '../../sim/world/target.ts';
import { createBossBlow } from './boss-blow.ts';
import type { BossBlow } from './boss-blow.ts';
import { createBossPieces } from './boss-pieces.ts';
import type { BossPieces } from './boss-pieces.ts';
import { clamp01, el, setClass, setText } from './dom.ts';
import { key, t } from '../../sim/text/translate.ts';

const BOSS_BAR = {
  step: 0.002,
} as const;

const ELEMENT_WORDS: Readonly<Record<SkillElement, string>> = {
  physical: key('physical'),
  storm: key('storm'),
  frost: key('frost'),
  fire: key('fire'),
  shadow: key('shadow'),
  tide: key('tide'),
};

export interface BossBar {
  readonly element: HTMLElement;
  update(world: World): void;
}

export function plateTitle(name: string, title: string): string | null {
  const shown: string = title.trim();
  return shown === '' || shown.toLocaleLowerCase() === name.trim().toLocaleLowerCase() ? null : shown;
}

export function affinityLine(affinity: BossAffinity): string {
  return t('Resists {resists} · Weak to {weakTo}', { resists: t(ELEMENT_WORDS[affinity.resists]), weakTo: t(ELEMENT_WORDS[affinity.weakTo]) });
}

function fighting(world: World): MonsterState | null {
  const picked: Target | null = pickTarget(world.monsters, null, null, 0, world.runTrial?.wardenId);
  return picked !== null && picked.kind === 'boss' ? picked.monster : null;
}

export function staggerGauge(world: World, monster: MonsterState): { broken: boolean; resistant: boolean; caption: string; percent: number } {
  const broken = stunned(monster);
  const protectedNow = !broken && monster.recovery.stunned > 0;
  const resistant = !broken && monster.recovery.resistance > 0;
  const caption = broken ? t('Staggered') : protectedNow ? t('Recovering') : resistant ? t('Resistant') : t('Stagger');
  const percent = Math.round(100 * clamp01(broken ? monster.tempoTime / world.content.world.recovery.breakDuration : monster.recovery.buildup));
  return { broken, resistant, caption, percent };
}

export function createBossBar(root: HTMLElement): BossBar {
  const element: HTMLDivElement = el('div', 'hud-boss', root);
  const track: HTMLDivElement = el('div', 'boss-track', element);
  const chip: HTMLDivElement = el('div', 'boss-chip', track);
  const fill: HTMLDivElement = el('div', 'boss-fill', track);
  const marks: HTMLDivElement = el('div', 'boss-marks', track);
  const meter = el('div', 'boss-stagger', element);
  const label = el('span', 'stagger-label', meter);
  const rail = el('div', 'stagger-rail', meter);
  const charge = el('div', 'stagger-charge', rail);
  rail.setAttribute('role', 'meter');
  rail.setAttribute('aria-valuemax', '100');
  let lastCharge: number = -1;
  const blow: BossBlow = createBossBlow(element);
  const pieces: BossPieces = createBossPieces(element);
  const readout = createReadout(element);
  const title = el('div', 'boss-title', readout.details);
  const affinity = el('div', 'boss-affinity', readout.details);
  let shownId: number | null = null;
  let shownRatio: number = -1;
  let visible: boolean = false;

  const describe = (world: World, monster: MonsterState, boss: BossDef | null): void => {
    const kind: WardenKind | null = wardenKindOf(world, monster);
    const traits: BossAffinity | null = boss?.affinity ?? kind?.affinity ?? null;
    const shown: string | null = plateTitle(monster.def.name, boss?.title ?? kind?.name ?? '');
    if (shown !== null) setText(title, shown, false);
    setClass(title, 'absent', shown === null);
    setText(affinity, traits === null ? '' : affinityLine(traits), false);
    marks.replaceChildren();
    for (const below of boss?.phases.slice(1).map((phase): number => phase.below) ?? (kind === null ? [] : [kind.big.below])) {
      const mark: HTMLElement = el('i', 'boss-mark', marks);
      mark.style.left = `${(below * 100).toFixed(1)}%`;
    }
  };

  return {
    element,
    update(world: World): void {
      const monster: MonsterState | null = fighting(world);
      const boss: BossDef | null = monster?.def.boss ?? null;
      const show: boolean = monster !== null;
      readout.update(world, show ? monster : null);
      blow.update(world, monster);
      pieces.update(world, show ? monster : null);
      if (show !== visible) {
        visible = show;
        element.classList.toggle('visible', show);
      }
      if (monster === null) {
        if (shownId !== null && shownRatio !== 0) {
          shownRatio = 0;
          fill.style.transform = 'scaleX(0)';
          chip.style.transform = 'scaleX(0)';
        }
        shownId = null;
        return;
      }
      if (monster.id !== shownId) {
        shownId = monster.id;
        shownRatio = -1;
        describe(world, monster, boss);
      }
      const { broken, resistant, caption, percent } = staggerGauge(world, monster);
      if (label.textContent !== caption) {
        setText(label, caption, false);
        rail.setAttribute('aria-label', caption);
      }
      setClass(meter, 'broken', broken);
      setClass(meter, 'resistant', resistant);
      if (percent !== lastCharge) {
        lastCharge = percent;
        rail.setAttribute('aria-valuenow', String(percent));
        charge.style.transform = `scaleX(${percent / 100})`;
      }
      const ratio: number = Math.round(clamp01(monster.life / monster.maxLife) / BOSS_BAR.step) * BOSS_BAR.step;
      if (ratio === shownRatio) return;
      shownRatio = ratio;
      fill.style.transform = `scaleX(${ratio.toFixed(3)})`;
      chip.style.transform = `scaleX(${ratio.toFixed(3)})`;
    },
  };
}
