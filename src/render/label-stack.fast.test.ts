import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRng } from '../../sim/rng.ts';
import type { Rng } from '../../sim/rng.ts';
import { LABEL_EDGE } from './label-edge.ts';
import { SETTLE, settleLabels } from './label-stack.ts';
import type { LabelSpot, RankedBox, ScreenRect, SettleView } from './label-stack.ts';

function referenceSettleLabels(boxes: readonly RankedBox[], gap: number, view: SettleView, blockers: readonly ScreenRect[]): Map<number, LabelSpot> {
  const ordered: RankedBox[] = boxes.toSorted((a: RankedBox, b: RankedBox): number => (a.rank !== b.rank ? b.rank - a.rank : a.y !== b.y ? b.y - a.y : a.id - b.id));
  const spots: Map<number, LabelSpot> = new Map<number, LabelSpot>();
  const placed: ScreenRect[] = [];
  const centred = (x: number, width: number): number => {
    const low: number = LABEL_EDGE.side + width / 2;
    const high: number = view.width - LABEL_EDGE.side - width / 2;
    return low > high ? view.width / 2 : Math.min(high, Math.max(low, x));
  };
  for (const box of ordered) {
    const home: number = centred(box.x, box.width);
    const best: { cost: number; x: number; y: number; found: boolean } = { cost: Infinity, x: home, y: box.y, found: false };
    const clear = (x: number, y: number): boolean => {
      if (y - box.height < LABEL_EDGE.topClear || y > view.height - LABEL_EDGE.side) return false;
      const left: number = x - box.width / 2;
      const top: number = y - box.height;
      const right: number = x + box.width / 2;
      for (const other of placed) {
        if (left < other.right + gap && other.left - gap < right && top < other.bottom + gap && other.top - gap < y) return false;
      }
      for (const other of blockers) {
        if (left < other.right + LABEL_EDGE.hudGap && other.left - LABEL_EDGE.hudGap < right && top < other.bottom + LABEL_EDGE.hudGap && other.top - LABEL_EDGE.hudGap < y) return false;
      }
      return true;
    };
    const consider = (x: number, y: number): void => {
      const option: number = Math.abs(x - home) + (y <= box.y ? box.y - y : (y - box.y) * SETTLE.downWeight);
      if (option < best.cost && clear(x, y)) {
        best.cost = option;
        best.x = x;
        best.y = y;
        best.found = true;
      }
    };
    const scanColumn = (raw: number): void => {
      const x: number = centred(raw, box.width);
      const minimum: number = Math.abs(x - home);
      if (minimum >= best.cost) return;
      consider(x, box.y);
      if (best.cost === minimum) return;
      for (const rect of placed) {
        consider(x, rect.top - gap);
        consider(x, rect.bottom + gap + box.height);
      }
      for (const rect of blockers) {
        consider(x, rect.top - SETTLE.hudStep);
        consider(x, rect.bottom + SETTLE.hudStep + box.height);
      }
    };
    scanColumn(home);
    if (!best.found) {
      for (const rect of placed) {
        scanColumn(rect.left - gap - box.width / 2 - LABEL_EDGE.hudGap);
        scanColumn(rect.right + gap + box.width / 2 + LABEL_EDGE.hudGap);
      }
      for (const rect of blockers) {
        scanColumn(rect.left - gap - box.width / 2 - LABEL_EDGE.hudGap);
        scanColumn(rect.right + gap + box.width / 2 + LABEL_EDGE.hudGap);
      }
    }
    const spot: LabelSpot = best.found ? { x: best.x, y: best.y } : { x: home, y: Math.min(view.height - LABEL_EDGE.side, Math.max(LABEL_EDGE.topClear + box.height, box.y)) };
    placed.push({ left: spot.x - box.width / 2, top: spot.y - box.height, right: spot.x + box.width / 2, bottom: spot.y });
    spots.set(box.id, spot);
  }
  return spots;
}

void test('cross-column equal-cost ties pick the same column as the original enumeration order', (): void => {
  const view: SettleView = { width: 1200, height: 420 };
  const blockers: readonly ScreenRect[] = [
    { left: 500, top: 0, right: 700, bottom: 420 },
    { left: 740, top: 200, right: 940, bottom: 260 },
    { left: 260, top: 230, right: 460, bottom: 290 },
  ];
  const boxes: readonly RankedBox[] = [
    { id: 1, x: 860, y: 180, width: 80, height: 20, rank: 3 },
    { id: 2, x: 340, y: 180, width: 80, height: 20, rank: 2 },
    { id: 3, x: 600, y: 240, width: 80, height: 20, rank: 1 },
    { id: 4, x: 600, y: 240, width: 80, height: 20, rank: 0 },
  ];
  assert.deepEqual([...settleLabels(boxes, 2, view, blockers)], [...referenceSettleLabels(boxes, 2, view, blockers)]);
});

void test('heights from distant rects and dense eighty-label Descent piles match the reference solver exactly', (): void => {
  const rng: Rng = createRng(99);
  for (let round: number = 0; round < 20; round += 1) {
    const view: SettleView = round % 4 === 0 ? { width: 900, height: 420 } : { width: 1728, height: 918 };
    const count: number = 60 + (round % 4) * 15;
    const boxes: RankedBox[] = Array.from({ length: count }, (_: unknown, index: number): RankedBox => ({
      id: index + 1,
      x: round % 2 === 0 ? Math.round(view.width / 2 + rng.range(-120, 120)) : view.width / 2 + rng.range(-260, 260),
      y: round % 2 === 0 ? Math.round(view.height / 2 + rng.range(-100, 100)) : view.height / 2 + rng.range(-220, 220),
      width: rng.chance(0.4) ? 120 : Math.round(rng.range(70, 210)),
      height: 24,
      rank: rng.int(0, 3),
    }));
    const blockers: ScreenRect[] = [
      { left: 0, top: 0, right: view.width, bottom: 60 },
      { left: 520, top: view.height - 130, right: view.width - 520, bottom: view.height },
      { left: view.width - 240, top: 20, right: view.width - 10, bottom: 250 },
    ];
    assert.deepEqual([...settleLabels(boxes, 3, view, blockers)], [...referenceSettleLabels(boxes, 3, view, blockers)]);
  }
});
