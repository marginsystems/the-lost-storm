import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { World } from '../../sim/world/types.ts';
import type { MarkOptions, MarkSurface } from './marks.ts';
import { drawMarks, MARKS, placeShown } from './marks.ts';
import type { MapMatrix } from './projection.ts';

const CORNER: MarkOptions = { width: 200, height: 160, unit: 1, edgeArrows: true, labels: false };
const PHONE_MAP: MarkOptions = { ...CORNER, edgeArrows: false, labels: true };

interface RecordedDraw {
  readonly fills: string[];
  readonly labels: string[];
  readonly context: MarkSurface;
}

function recordCanvas(): RecordedDraw {
  const fills: string[] = [];
  const labels: string[] = [];
  let currentFill: string | CanvasGradient | CanvasPattern = '';
  const context: MarkSurface = {
    get fillStyle(): string | CanvasGradient | CanvasPattern {
      return currentFill;
    },
    set fillStyle(value: string | CanvasGradient | CanvasPattern) {
      currentFill = value;
    },
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: 'round',
    globalAlpha: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save: (): void => {},
    restore: (): void => {},
    beginPath: (): void => {},
    closePath: (): void => {},
    moveTo: (): void => {},
    lineTo: (): void => {},
    arc: (): void => {},
    ellipse: (): void => {},
    rect: (): void => {},
    translate: (): void => {},
    rotate: (): void => {},
    stroke: (): void => {},
    fill: (): void => {
      if (typeof currentFill === 'string') fills.push(currentFill);
    },
    measureText: (text: string): { readonly width: number } => ({ width: text.length * 6 }),
    strokeText: (): void => {},
    fillText: (text: string): void => {
      labels.push(text);
    },
  };
  return { fills, labels, context };
}

void test('a labelled place counts as in view only when its whole marker is on the canvas, so one at the edge gets an arrow instead of a clipped label', (): void => {
  assert.equal(placeShown({ x: -4, y: 80 }, CORNER, 8), true);
  assert.equal(placeShown({ x: -4, y: 80 }, PHONE_MAP, 8), false);
  assert.equal(placeShown({ x: 196, y: 80 }, PHONE_MAP, 8), false);
  assert.equal(placeShown({ x: 100, y: 155 }, PHONE_MAP, 8), false);
  assert.equal(placeShown({ x: 100, y: 80 }, PHONE_MAP, 8), true);
});

void test('party teammates render through unexplored fog with alive/down colours, labels, and off-map edge arrows while visitors stay fog-gated', (): void => {
  const world: World = createWorld(loadContent(), { seed: 3, save: null });
  world.player.explored[world.zone.id]?.fill(0);
  const matrix: MapMatrix = { a: 1, b: 0, c: 0, d: 1, e: 100, f: 80 };

  const inside: RecordedDraw = recordCanvas();
  drawMarks(inside.context, matrix, world, {
    ...CORNER,
    labels: true,
    characters: [
      { name: 'Visitor', x: 5, z: 5 },
      { name: 'Ash', x: 10, z: 10, party: true, alive: true },
      { name: 'Wren', x: -10, z: 10, party: true, alive: false },
    ],
  });
  assert.ok(!inside.fills.includes(MARKS.npcColour));
  assert.ok(inside.fills.includes(MARKS.partyColour));
  assert.ok(inside.fills.includes(MARKS.partyDownColour));
  assert.ok(inside.labels.includes('Ash'));
  assert.ok(inside.labels.includes('Wren'));

  const offscreen: RecordedDraw = recordCanvas();
  drawMarks(offscreen.context, matrix, world, {
    ...CORNER,
    edgeArrows: true,
    characters: [{ name: 'Ash', x: 500, z: 500, party: true, alive: true }],
  });
  assert.ok(offscreen.fills.includes(MARKS.partyColour));

  const offscreenNoArrows: RecordedDraw = recordCanvas();
  drawMarks(offscreenNoArrows.context, matrix, world, {
    ...CORNER,
    edgeArrows: false,
    characters: [{ name: 'Ash', x: 500, z: 500, party: true, alive: true }],
  });
  assert.ok(!offscreenNoArrows.fills.includes(MARKS.partyColour));
});
