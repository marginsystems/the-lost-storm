import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GraphicsWish } from './graphics-change.ts';
import { lendLook } from './graphics-change.ts';
import type { Stage } from './render/stage.ts';
import type { ZoneView } from './render/zone-view-types.ts';
import { AUTO_DISPLAY } from './settings/display.ts';
import type { GraphicsPreset } from './settings/settings.ts';
import { PRESETS } from './settings/settings.ts';

interface Lent {
  readonly lamps: number | null;
  readonly detail: number | null;
  readonly look: GraphicsPreset | null;
}

const OWN: Lent = { lamps: null, detail: null, look: null };

function bench(): { readonly stage: Pick<Stage, 'inLook'>; readonly view: Pick<ZoneView, 'withLamps'> & Required<Pick<ZoneView, 'withDetail'>>; readonly lent: () => Lent } {
  let lent: Lent = OWN;
  const during = <T>(next: Partial<Lent>, work: () => T): T => {
    const before: Lent = lent;
    lent = { ...lent, ...next };
    const made: T = work();
    lent = before;
    return made;
  };
  return {
    stage: { inLook: <T>(look: GraphicsPreset, _display: unknown, work: () => T): T => during({ look }, work) },
    view: {
      withLamps: <T>(lamps: number, work: () => T): T => during({ lamps }, work),
      withDetail: <T>(detail: number, work: () => T): T => during({ detail }, work),
    },
    lent: (): Lent => lent,
  };
}

const WISH: GraphicsWish = { preset: PRESETS.low, display: AUTO_DISPLAY };

void test('what is built ahead sees the lamps, the detail and the look of the next level all at once', (): void => {
  const { stage, view, lent } = bench();
  assert.deepEqual(lendLook(stage, view, WISH)(lent), { lamps: PRESETS.low.lights, detail: PRESETS.low.effectsDensity, look: PRESETS.low });
  assert.deepEqual(lent(), OWN);
});

void test('an area with no detail of its own lends its lamps and the look', (): void => {
  const { stage, view, lent } = bench();
  assert.deepEqual(lendLook(stage, { withLamps: view.withLamps }, WISH)(lent), { lamps: PRESETS.low.lights, detail: null, look: PRESETS.low });
});
