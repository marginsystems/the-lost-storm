import type { HintDef, HintPanel, HintsDef, HintTrigger } from '../../sim/content/hints.ts';
import { createHintState, rememberedSeen, seedVeteran, stepHints, stillTeaches, stillTeachesSkill } from '../../sim/hints.ts';
import type { HintChange, HintState } from '../../sim/hints.ts';
import { hintShown } from '../../sim/world/hud.ts';
import type { World, WorldEvent } from '../../sim/world/types.ts';
import type { HintStore } from '../hints-store.ts';
import type { ResolvedKeys } from '../settings/bindings.ts';
import { createCalmWatch, fighting } from './calm.ts';
import type { CalmWatch } from './calm.ts';
import { el } from './dom.ts';
import { createBrowserTimers } from '../browser-timers.ts';
import { drawHintGlyph, hintGlyph, hintWords } from './hint-glyph.ts';
import type { HintGlyph } from './hint-glyph.ts';
import hintGlyphCss from './hint-glyph.css?inline';
import { createHintSwap } from './hint-swap.ts';
import type { HintSwap } from './hint-swap.ts';
import hintsCss from './hints.css?inline';

export interface Hints {
  update(world: World, events: readonly WorldEvent[], dt: number): void;
  teaches(trigger: HintTrigger['type']): boolean;
  teachesSkill(skill: string, slot: number | null): boolean;
  neverCast(skill: string, slot: number | null): boolean;
  reread(): void;
}

export function createHints(parent: HTMLElement, defs: HintsDef, store: HintStore, keys: () => ResolvedKeys, openPanels: () => ReadonlySet<HintPanel>, touch: boolean, held: () => boolean = (): boolean => false): Hints {
  el('style', '', parent).textContent = hintsCss + hintGlyphCss;
  const element: HTMLDivElement = el('div', 'hud-hint', null);
  element.setAttribute('role', 'status');
  parent.insertBefore(element, parent.firstChild);
  let state: HintState | null = null;
  let showing: boolean = false;

  const fill = (world: World, hint: HintDef): void => {
    element.replaceChildren();
    element.classList.remove('finished');
    const glyph: HintGlyph = hintGlyph(hint.input, keys(), world, touch);
    drawHintGlyph(element, glyph);
    el('span', 'hint-words', element).textContent = hintWords(hint, glyph);
  };

  const setShown = (wanted: boolean): void => {
    const next: boolean = wanted && element.childNodes.length > 0;
    if (next === showing) return;
    showing = next;
    element.classList.toggle('visible', next);
  };

  const peace: CalmWatch = createCalmWatch(fighting);
  let latest: World | null = null;
  let waiting: HintDef | null = null;
  const swap: HintSwap<HintDef> = createHintSwap<HintDef>(
    {
      fill: (hint: HintDef): void => {
        if (latest !== null) fill(latest, hint);
      },
      show: setShown,
      showing: (): boolean => showing,
      finish: (): void => element.classList.add('finished'),
    },
    createBrowserTimers(),
  );

  return {
    reread(): void {
      state = null;
      waiting = null;
      swap.hide();
    },
    teaches(trigger: HintTrigger['type']): boolean {
      return state !== null && stillTeaches(defs, state, trigger, store.isEnabled());
    },
    teachesSkill(skill: string, slot: number | null): boolean {
      return state !== null && stillTeachesSkill(defs, state, skill, slot, store.isEnabled());
    },
    neverCast(skill: string, slot: number | null): boolean {
      return state !== null && stillTeachesSkill(defs, state, skill, slot, true);
    },
    update(world: World, events: readonly WorldEvent[], dt: number): void {
      latest = world;
      if (state === null) {
        const record = store.read();
        state = createHintState(record?.seen ?? []);
        if (record === null) seedVeteran(defs, state, world);
      }
      const changes: HintChange[] = stepHints(defs, world, state, { events, open: openPanels(), enabled: store.isEnabled(), onScreen: showing, fighting: !peace.step(world, dt) });
      for (const change of changes) {
        if (change.type === 'show') waiting = change.hint;
        else {
          waiting = null;
          if (change.done && !change.hint.perSession) store.remember(change.hint.id, rememberedSeen(defs, state.seen));
          swap.hide(change.achieved);
        }
      }
      if (waiting !== null && (waiting.trigger.type === 'low_life' || !held())) {
        swap.show(waiting);
        waiting = null;
      }
      element.classList.toggle('calm', state.calm);
      if (!hintShown(world)) setShown(false);
      else if (state.active !== null && waiting === null && !swap.busy()) setShown(true);
    },
  };
}
