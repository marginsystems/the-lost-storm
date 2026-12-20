import type { Content, ItemBaseDef, RarityDef } from '../../sim/content/types.ts';
import type { ItemInstance } from '../../sim/world/types.ts';
import { el } from './dom.ts';

const SAMPLE_UID = -1;

function armed(base: ItemBaseDef): boolean {
  return base.slot === 'weapon';
}

export function rehearsalItems(content: Content, level: number): ItemInstance[] {
  const bases: readonly ItemBaseDef[] = [...content.itemBases.values()].filter((base: ItemBaseDef): boolean => base.dropWeight > 0 && base.slot !== null);
  const kinds: readonly (ItemBaseDef | undefined)[] = [
    bases.find((base: ItemBaseDef): boolean => armed(base) && base.power !== null),
    bases.find((base: ItemBaseDef): boolean => !armed(base) && base.power === null),
    bases.find((base: ItemBaseDef): boolean => armed(base) && base.power === null),
    bases.find((base: ItemBaseDef): boolean => !armed(base) && base.power !== null),
  ];
  const samples: readonly ItemBaseDef[] = kinds.filter((base: ItemBaseDef | undefined): base is ItemBaseDef => base !== undefined);
  return content.rarities.flatMap((rarity: RarityDef, at: number): ItemInstance[] => {
    const base: ItemBaseDef | undefined = samples[at % Math.max(1, samples.length)];
    return base === undefined ? [] : [{ uid: SAMPLE_UID, base: base.id, rarity: rarity.id, level, affixes: [], ledger: null }];
  });
}

export interface TipRehearsal {
  step(place: object): void;
}

export function createTipRehearsal(steps: number, lay: (at: number) => void): TipRehearsal {
  let seen: object | null = null;
  let next: number = 0;
  return {
    step(place: object): void {
      if (place !== seen) {
        seen = place;
        next = 0;
      }
      if (next >= steps) return;
      lay(next);
      next += 1;
    },
  };
}

export interface TipStage {
  lay(at: number, tip: HTMLElement): void;
}

export function createTipStage(root: HTMLElement): TipStage {
  const stage: HTMLDivElement = el('div', 'tip-rehearsal', root);
  stage.setAttribute('aria-hidden', 'true');
  const places: Map<number, HTMLDivElement> = new Map<number, HTMLDivElement>();
  return {
    lay(at: number, tip: HTMLElement): void {
      const place: HTMLDivElement = places.get(at) ?? el('div', 'tip-rehearsal-place', stage);
      places.set(at, place);
      place.replaceChildren(tip);
      place.getBoundingClientRect();
    },
  };
}
