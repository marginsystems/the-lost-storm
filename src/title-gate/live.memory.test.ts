import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GATE_EYE, GATE_WINDOWS } from './frame.ts';
import { fitGateCanvas, loadGatePictures } from './live.ts';
import type { GateUrls } from './orders.ts';
import { GATE_SKY_CROP, STORM_SKY, type SkyCrop } from './panorama.ts';
import { createGatePlayer, type GatePlayer } from './player.ts';
import { gateInSight, type GateMoment } from './renderer.ts';
import sky from './scene/sky.json' with { type: 'json' };

interface Decoded {
  readonly crop: SkyCrop | null;
  close(): void;
}

void test('rotating a tall gate never allocates a square drawing buffer or resets an unchanged size', (): void => {
  let width: number = 780;
  let height: number = 1688;
  const pixels: number[] = [];
  const canvas: Pick<OffscreenCanvas, 'width' | 'height'> = {
    get width(): number { return width; },
    set width(next: number) { width = next; pixels.push(width * height); },
    get height(): number { return height; },
    set height(next: number) { height = next; pixels.push(width * height); },
  };
  fitGateCanvas(canvas, 1688, 780);
  fitGateCanvas(canvas, 1688, 780);
  fitGateCanvas(canvas, 780, 1688);
  assert.deepEqual(pixels, [780 * 780, 780 * 1688, 780 * 780, 780 * 1688]);
});

void test('the gate uploads only the centre of the panorama, keeping every visible texel even at full drift', async (): Promise<void> => {
  const urls: GateUrls = { plate: 'plate', shares: 'shares', depth: 'depth', sky: 'sky', far: 'far', posts: 'posts', doors: 'doors', relief: 'relief', bars: 'bars', passage: 'passage' };
  const crops = await loadGatePictures(urls, (): Promise<Blob> => Promise.resolve(new Blob()),
    (_blob: Blob, crop: SkyCrop | null): Promise<Decoded> => Promise.resolve({ crop, close: (): void => undefined }),
    (image: Decoded): SkyCrop | null => image.crop);
  assert.deepEqual(Object.values(crops).filter((crop: SkyCrop | null): boolean => crop !== null), [GATE_SKY_CROP]);
  assert.equal(crops.sky, GATE_SKY_CROP);
  const { pitch, centre, width, height, drift } = STORM_SKY;
  assert.deepEqual([width, height], [4096, 2048]);
  assert.deepEqual([width, height, pitch, centre], [sky.processed.width, sky.processed.height, sky.projection.pitchDegrees, sky.projection.centreU]);
  assert.ok(GATE_SKY_CROP.width * GATE_SKY_CROP.height < width * height / 4);
  const angle: number = pitch * Math.PI / 180;
  const reach: number = -GATE_EYE.y;
  for (const view of [GATE_WINDOWS.tall, GATE_WINDOWS.wide]) {
    for (const x of [view.left, 0, view.right]) {
      for (const z of [view.low, view.high]) {
        const forward: number = reach * Math.cos(angle) - (z - GATE_EYE.z) * Math.sin(angle);
        const up: number = reach * Math.sin(angle) + (z - GATE_EYE.z) * Math.cos(angle);
        const u: number = centre + Math.atan2(x, forward) / (2 * Math.PI);
        const v: number = 0.5 + Math.atan2(up, Math.hypot(x, forward)) / Math.PI;
        assert.ok((Math.abs(u - 0.5) + drift) * width < GATE_SKY_CROP.width / 2 - 64);
        assert.ok(Math.abs(v - 0.5) * height < GATE_SKY_CROP.height / 2 - 64);
      }
    }
  }
});

void test('the worker stops drawing the gate as soon as mist covers it and draws it again on return', (): void => {
  const visible: boolean[] = [];
  const player: GatePlayer = createGatePlayer({ draw: (moment: GateMoment): void => void visible.push(gateInSight(moment)), say: (): void => undefined, chance: (): number => 0.5 });
  player.order({ kind: 'press', ending: 'mist', colour: [0, 0, 0] });
  player.order({ kind: 'part' });
  for (let step = 0; step < 180; step += 1) player.frame(1 / 60);
  assert.ok(visible.slice(0, 59).every(Boolean));
  assert.ok(!visible.slice(60).some(Boolean));
  player.order({ kind: 'thin' });
  player.frame(1 / 60);
  assert.equal(visible.at(-1), false);
  player.order({ kind: 'rest' });
  player.frame(1 / 60);
  assert.equal(visible.at(-1), true);
});
