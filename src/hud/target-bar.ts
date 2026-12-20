import type { MonsterState, World } from '../../sim/world/types.ts';
import { pickTarget, TARGETING } from '../../sim/world/target.ts';
import type { RecentHit, Target } from '../../sim/world/target.ts';
import targetCss from './target.css?inline';
import { clamp01, el } from './dom.ts';
import { createReadout } from './monster-readout.ts';

export const TARGET_BAR = {
  step: 0.002,
} as const;

export interface TargetBar {
  hit(monsterId: number): void;
  update(dt: number, world: World, hoveredId: number | null): void;
}

export function createTargetBar(root: HTMLElement): TargetBar {
  const style: HTMLStyleElement = el('style', '', document.head);
  style.textContent = targetCss;
  const element: HTMLDivElement = el('div', 'hud-target', root);
  const track: HTMLDivElement = el('div', 'target-track', element);
  const chip: HTMLDivElement = el('div', 'target-chip', track);
  const fill: HTMLDivElement = el('div', 'target-fill', track);
  const readout = createReadout(element);
  let unsnap: boolean = false;
  let recent: RecentHit | null = null;
  let shownId: number | null = null;
  let shownRatio: number = -1;
  let visible: boolean = false;
  return {
    hit(monsterId: number): void {
      recent = { id: monsterId, age: 0 };
    },
    update(dt: number, world: World, hoveredId: number | null): void {
      if (unsnap) {
        unsnap = false;
        track.classList.remove('snap');
      }
      if (recent !== null) recent = { id: recent.id, age: recent.age + dt };
      const picked: Target | null = pickTarget(world.monsters, readout.held() ? shownId : hoveredId, recent, TARGETING.grace, world.runTrial?.wardenId);
      const target: MonsterState | null = picked !== null && picked.kind === 'monster' ? picked.monster : null;
      const show: boolean = target !== null;
      if (show !== visible) {
        visible = show;
        element.classList.toggle('visible', show);
      }
      readout.update(world, target);
      if (target === null) {
        shownId = null;
        return;
      }
      if (target.id === hoveredId && target.alive) recent = { id: target.id, age: 0 };
      if (target.id !== shownId) {
        shownId = target.id;
        shownRatio = -1;
        track.classList.add('snap');
      }
      const ratio: number = Math.round(clamp01(target.life / target.maxLife) / TARGET_BAR.step) * TARGET_BAR.step;
      if (ratio === shownRatio) return;
      shownRatio = ratio;
      fill.style.transform = `scaleX(${ratio.toFixed(3)})`;
      chip.style.transform = `scaleX(${ratio.toFixed(3)})`;
      if (track.classList.contains('snap')) unsnap = true;
    },
  };
}
