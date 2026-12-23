import type { SkillTreeNodeDef } from '../../sim/content/types.ts';
import type { ChartPoint } from './chart-model.ts';
import { el } from './dom.ts';

export const TREE_TAKE = {
  waitMs: 700,
} as const;

export interface TakenWatch {
  ask(id: string): void;
  step(allocated: readonly string[]): readonly SkillTreeNodeDef[];
}

export function createTakenWatch(find: (id: string) => SkillTreeNodeDef | undefined, clock: () => number): TakenWatch {
  const asked: Map<string, number> = new Map<string, number>();
  return {
    ask(id: string): void {
      asked.set(id, clock());
    },
    step(allocated: readonly string[]): readonly SkillTreeNodeDef[] {
      if (asked.size === 0) return [];
      for (const [id, since] of asked) if (clock() - since > TREE_TAKE.waitMs) asked.delete(id);
      return [...asked.keys()].filter((id: string): boolean => allocated.includes(id)).flatMap((id: string): SkillTreeNodeDef[] => {
        asked.delete(id);
        const node: SkillTreeNodeDef | undefined = find(id);
        return node === undefined ? [] : [node];
      });
    },
  };
}

export interface TakeLight {
  shine(at: ChartPoint, diameter: number, tint: string): void;
}

export function createTakeLight(board: HTMLElement): TakeLight {
  const make = (): HTMLDivElement => {
    const light: HTMLDivElement = el('div', 'tree-take', board);
    el('div', 'tree-take-glow', light);
    el('div', 'tree-take-rays', light);
    el('div', 'tree-take-core', light);
    light.addEventListener('animationend', (event: AnimationEvent): void => {
      if (event.target instanceof Element && event.target.classList.contains('tree-take-glow')) light.remove();
    });
    return light;
  };
  return {
    shine(at: ChartPoint, diameter: number, tint: string): void {
      const light: HTMLDivElement = make();
      light.style.left = `${at.x}px`;
      light.style.top = `${at.y}px`;
      light.style.setProperty('--take-size', `${diameter}px`);
      light.style.setProperty('--tint', tint);
      light.classList.add('lit');
    },
  };
}

export interface TakenLook {
  readonly at: ChartPoint;
  readonly diameter: number;
  readonly tint: string;
}

export interface TreeTaking {
  readonly spend: (id: string) => void;
  step(allocated: readonly string[], lookOf: (node: SkillTreeNodeDef) => TakenLook): void;
}

export function createTreeTaking(board: HTMLElement, find: (id: string) => SkillTreeNodeDef | undefined, send: (id: string) => void): TreeTaking {
  const watch: TakenWatch = createTakenWatch(find, (): number => performance.now());
  const light: TakeLight = createTakeLight(board);
  return {
    spend: (id: string): void => {
      watch.ask(id);
      send(id);
    },
    step(allocated: readonly string[], lookOf: (node: SkillTreeNodeDef) => TakenLook): void {
      for (const node of watch.step(allocated)) {
        const look: TakenLook = lookOf(node);
        light.shine(look.at, look.diameter, look.tint);
      }
    },
  };
}
