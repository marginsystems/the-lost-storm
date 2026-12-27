import { LABEL_EDGE, squaredDistance } from './label-edge.ts';

export const SETTLE = {
  downWeight: 4,
  hudStep: LABEL_EDGE.hudGap + 1,
} as const;

export interface LabelBox {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface ScreenRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface LabelSpot {
  readonly x: number;
  readonly y: number;
}

export interface SettleView {
  readonly width: number;
  readonly height: number;
}

const ULP_PAD: number = 1e-9;
const SHELL_GAPS: readonly number[] = [57, 23, 10, 4, 1];

function centred(x: number, width: number, view: SettleView): number {
  const low: number = LABEL_EDGE.side + width / 2;
  const high: number = view.width - LABEL_EDGE.side - width / 2;
  return low > high ? view.width / 2 : Math.min(high, Math.max(low, x));
}

function insertSorted(values: number[], value: number): void {
  let lo: number = 0;
  let hi: number = values.length;
  while (lo < hi) {
    const mid: number = (lo + hi) >>> 1;
    if ((values[mid] ?? 0) < value) lo = mid + 1;
    else hi = mid;
  }
  values.splice(lo, 0, value);
}

function lowerBound(values: ArrayLike<number>, length: number, target: number): number {
  let lo: number = 0;
  let hi: number = length;
  while (lo < hi) {
    const mid: number = (lo + hi) >>> 1;
    if ((values[mid] ?? 0) < target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function upperBound(values: ArrayLike<number>, length: number, target: number): number {
  let lo: number = 0;
  let hi: number = length;
  while (lo < hi) {
    const mid: number = (lo + hi) >>> 1;
    if ((values[mid] ?? 0) <= target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

interface Settling {
  readonly gap: number;
  readonly view: SettleView;
  readonly placedLeft: Float64Array;
  readonly placedRight: Float64Array;
  readonly placedTop: Float64Array;
  readonly placedBottom: Float64Array;
  readonly rawPlacedLeft: Float64Array;
  readonly rawPlacedRight: Float64Array;
  readonly rawPlacedTop: Float64Array;
  readonly rawPlacedBottom: Float64Array;
  readonly blockers: readonly ScreenRect[];
  readonly blockerLeft: Float64Array;
  readonly blockerRight: Float64Array;
  readonly blockerTop: Float64Array;
  readonly blockerBottom: Float64Array;
  readonly blockerCount: number;
  readonly placedBottoms: number[];
  readonly blockerTops: readonly number[];
  readonly blockerBottoms: readonly number[];
  readonly colLo: Float64Array;
  readonly colRawHi: Float64Array;
  readonly mergedLo: Float64Array;
  readonly mergedHi: Float64Array;
  readonly mergedLoPlaced: Uint8Array;
  readonly mergedHiPlaced: Uint8Array;
  readonly seenX: Set<number>;
  readonly candX: Float64Array;
  readonly candMin: Float64Array;
  readonly candOrder: Int32Array;
  readonly candIdx: Int32Array;
  placedCount: number;
  colCount: number;
  mergedCount: number;
  candCount: number;
  box: RankedBox;
  home: number;
  x: number;
  y: number;
  cost: number;
  bestOrder: number;
  found: boolean;
}

function clearInColumn(settling: Settling, y: number): boolean {
  const top: number = y - settling.box.height;
  if (top < LABEL_EDGE.topClear || y > settling.view.height - LABEL_EDGE.side) return false;
  const { colLo, colRawHi, colCount }: Settling = settling;
  for (let index: number = 0; index < colCount; index += 1) {
    const lo: number = colLo[index] ?? 0;
    if (lo >= y) break;
    if (top < (colRawHi[index] ?? 0)) return false;
  }
  return true;
}

function maxClearInArray(settling: Settling, values: ArrayLike<number>, length: number, shift: number, lo: number, hi: number): number {
  if (length === 0) return -Infinity;
  let idx: number = upperBound(values, length, hi - shift + ULP_PAD) - 1;
  while (idx >= 0) {
    const y: number = (values[idx] ?? 0) + shift;
    if (y > hi) {
      idx -= 1;
      continue;
    }
    if (y < lo) return -Infinity;
    if (clearInColumn(settling, y)) return y;
    idx -= 1;
  }
  return -Infinity;
}

function minClearInArray(settling: Settling, values: ArrayLike<number>, length: number, shift: number, lo: number, hi: number): number {
  if (length === 0) return Infinity;
  let idx: number = lowerBound(values, length, lo - shift - ULP_PAD);
  while (idx < length) {
    const y: number = (values[idx] ?? 0) + shift;
    if (y < lo) {
      idx += 1;
      continue;
    }
    if (y > hi) return Infinity;
    if (clearInColumn(settling, y)) return y;
    idx += 1;
  }
  return Infinity;
}

function bestUpInGap(settling: Settling, lo: number, hi: number): number {
  if (lo > hi) return -Infinity;
  const height: number = settling.box.height;
  let best: number = maxClearInArray(settling, settling.placedTop, settling.placedCount, 0, lo, hi);
  const b2: number = maxClearInArray(settling, settling.placedBottoms, settling.placedBottoms.length, height, best > lo ? best : lo, hi);
  if (b2 > best) best = b2;
  const b3: number = maxClearInArray(settling, settling.blockerTops, settling.blockerTops.length, 0, best > lo ? best : lo, hi);
  if (b3 > best) best = b3;
  const b4: number = maxClearInArray(settling, settling.blockerBottoms, settling.blockerBottoms.length, height, best > lo ? best : lo, hi);
  if (b4 > best) best = b4;
  return best;
}

function bestDownInGap(settling: Settling, lo: number, hi: number): number {
  if (lo > hi) return Infinity;
  const height: number = settling.box.height;
  let best: number = minClearInArray(settling, settling.placedTop, settling.placedCount, 0, lo, hi);
  const b2: number = minClearInArray(settling, settling.placedBottoms, settling.placedBottoms.length, height, lo, best < hi ? best : hi);
  if (b2 < best) best = b2;
  const b3: number = minClearInArray(settling, settling.blockerTops, settling.blockerTops.length, 0, lo, best < hi ? best : hi);
  if (b3 < best) best = b3;
  const b4: number = minClearInArray(settling, settling.blockerBottoms, settling.blockerBottoms.length, height, lo, best < hi ? best : hi);
  if (b4 < best) best = b4;
  return best;
}

function searchUp(settling: Settling, boundLo: number, startUp: number): number {
  if (startUp < boundLo) return -Infinity;
  const { mergedLo, mergedHi, mergedLoPlaced, mergedCount }: Settling = settling;
  let idx: number = lowerBound(mergedLo, mergedCount, startUp) - 1;
  let hi: number = startUp;
  if (idx >= 0 && (mergedHi[idx] ?? -Infinity) > hi) {
    const edge: number = mergedLo[idx] ?? -Infinity;
    if (edge < boundLo) return -Infinity;
    if ((mergedLoPlaced[idx] ?? 0) === 1 && clearInColumn(settling, edge)) return edge;
    hi = edge;
    idx -= 1;
  }
  while (hi >= boundLo) {
    const prevHi: number = idx >= 0 ? (mergedHi[idx] ?? -Infinity) : -Infinity;
    const lo: number = prevHi > boundLo ? prevHi : boundLo;
    const hit: number = bestUpInGap(settling, lo, hi);
    if (hit >= lo) return hit;
    if (idx < 0 || prevHi <= boundLo) return -Infinity;
    const edge: number = mergedLo[idx] ?? -Infinity;
    if (edge < boundLo) return -Infinity;
    if ((mergedLoPlaced[idx] ?? 0) === 1 && clearInColumn(settling, edge)) return edge;
    hi = edge;
    idx -= 1;
  }
  return -Infinity;
}

function searchDown(settling: Settling, startDown: number, boundHi: number): number {
  if (startDown > boundHi) return Infinity;
  const { mergedLo, mergedHi, mergedHiPlaced, mergedCount }: Settling = settling;
  let idx: number = upperBound(mergedHi, mergedCount, startDown);
  let lo: number = startDown;
  if (idx < mergedCount && (mergedLo[idx] ?? Infinity) < lo) {
    const edge: number = mergedHi[idx] ?? Infinity;
    if (edge > boundHi) return Infinity;
    if ((mergedHiPlaced[idx] ?? 0) === 1 && clearInColumn(settling, edge)) return edge;
    lo = edge;
    idx += 1;
  }
  while (lo <= boundHi) {
    const nextLo: number = idx < mergedCount ? (mergedLo[idx] ?? Infinity) : Infinity;
    const hi: number = nextLo < boundHi ? nextLo : boundHi;
    const hit: number = bestDownInGap(settling, lo, hi);
    if (hit <= hi) return hit;
    if (idx >= mergedCount || nextLo >= boundHi) return Infinity;
    const edge: number = mergedHi[idx] ?? Infinity;
    if (edge > boundHi) return Infinity;
    if ((mergedHiPlaced[idx] ?? 0) === 1 && clearInColumn(settling, edge)) return edge;
    lo = edge;
    idx += 1;
  }
  return Infinity;
}

function firstOrderOfY(settling: Settling, target: number): number {
  const { rawPlacedTop, rawPlacedBottom, placedCount, blockers, box }: Settling = settling;
  const height: number = box.height;
  for (let index: number = 0; index < placedCount; index += 1) {
    if ((rawPlacedTop[index] ?? 0) === target) return index * 2;
    if ((rawPlacedBottom[index] ?? 0) + height === target) return index * 2 + 1;
  }
  const offset: number = placedCount * 2;
  for (let index: number = 0; index < blockers.length; index += 1) {
    const rect: ScreenRect | undefined = blockers[index];
    if (rect === undefined) continue;
    if (rect.top - SETTLE.hudStep === target) return offset + index * 2;
    if (rect.bottom + SETTLE.hudStep + height === target) return offset + index * 2 + 1;
  }
  return Infinity;
}

function collectColumn(settling: Settling, left: number, right: number, boundLo: number, boundHi: number): boolean {
  const {
    box,
    placedLeft,
    placedRight,
    placedTop,
    placedBottom,
    placedCount,
    blockerLeft,
    blockerRight,
    blockerTop,
    blockerBottom,
    blockerCount,
    colLo,
    colRawHi,
    mergedLo,
    mergedHi,
    mergedLoPlaced,
    mergedHiPlaced,
  }: Settling = settling;
  const height: number = box.height;
  const boxY: number = box.y;
  const boxTop: number = boxY - height;
  const minRawHi: number = boundLo - height - ULP_PAD;
  const killLo: number = boundLo - ULP_PAD;
  const killHi: number = boundHi + ULP_PAD;
  let boxYBlocked: boolean = boxTop < LABEL_EDGE.topClear || boxY > settling.view.height - LABEL_EDGE.side;
  let colCount: number = 0;
  let mergedCount: number = 0;
  let hasCur: boolean = false;
  let curLo: number = 0;
  let curHi: number = 0;
  let curLoPlaced: number = 0;
  let curHiPlaced: number = 0;
  let pIdx: number = 0;
  let bIdx: number = 0;
  while (pIdx < placedCount || bIdx < blockerCount) {
    let pLo: number = Infinity;
    while (pIdx < placedCount) {
      const top: number = placedTop[pIdx] ?? Infinity;
      if (top >= boundHi) {
        pIdx = placedCount;
        break;
      }
      if (left < (placedRight[pIdx] ?? 0) && (placedLeft[pIdx] ?? 0) < right && (placedBottom[pIdx] ?? 0) >= minRawHi) {
        pLo = top;
        break;
      }
      pIdx += 1;
    }
    let bLo: number = Infinity;
    while (bIdx < blockerCount) {
      const top: number = blockerTop[bIdx] ?? Infinity;
      if (top >= boundHi) {
        bIdx = blockerCount;
        break;
      }
      if (left < (blockerRight[bIdx] ?? 0) && (blockerLeft[bIdx] ?? 0) < right && (blockerBottom[bIdx] ?? 0) >= minRawHi) {
        bLo = top;
        break;
      }
      bIdx += 1;
    }
    if (pLo === Infinity && bLo === Infinity) break;
    let lo: number;
    let rawHi: number;
    let isPlaced: number;
    if (pLo <= bLo) {
      lo = pLo;
      rawHi = placedBottom[pIdx] ?? 0;
      isPlaced = 1;
      pIdx += 1;
    } else {
      lo = bLo;
      rawHi = blockerBottom[bIdx] ?? 0;
      isPlaced = 0;
      bIdx += 1;
    }
    colLo[colCount] = lo;
    colRawHi[colCount] = rawHi;
    colCount += 1;
    if (!boxYBlocked && lo < boxY && boxTop < rawHi) boxYBlocked = true;
    const hi: number = rawHi + height;
    if (!hasCur) {
      hasCur = true;
      curLo = lo;
      curHi = hi;
      curLoPlaced = isPlaced;
      curHiPlaced = isPlaced;
    } else if (lo < curHi) {
      if (lo === curLo) curLoPlaced |= isPlaced;
      if (hi > curHi) {
        curHi = hi;
        curHiPlaced = isPlaced;
      } else if (hi === curHi) {
        curHiPlaced |= isPlaced;
      }
    } else {
      mergedLo[mergedCount] = curLo;
      mergedHi[mergedCount] = curHi;
      mergedLoPlaced[mergedCount] = curLoPlaced;
      mergedHiPlaced[mergedCount] = curHiPlaced;
      mergedCount += 1;
      curLo = lo;
      curHi = hi;
      curLoPlaced = isPlaced;
      curHiPlaced = isPlaced;
    }
    if (curLo < killLo && curHi > killHi) {
      settling.colCount = -1;
      return false;
    }
  }
  if (!boxYBlocked) return true;
  if (hasCur) {
    mergedLo[mergedCount] = curLo;
    mergedHi[mergedCount] = curHi;
    mergedLoPlaced[mergedCount] = curLoPlaced;
    mergedHiPlaced[mergedCount] = curHiPlaced;
    mergedCount += 1;
  }
  settling.colCount = colCount;
  settling.mergedCount = mergedCount;
  return false;
}

function scanColumnAt(settling: Settling, x: number, minimum: number, order: number): void {
  if (minimum > settling.cost || (minimum === settling.cost && order >= settling.bestOrder)) return;
  const { box }: Settling = settling;
  const minY: number = LABEL_EDGE.topClear + box.height;
  const maxY: number = settling.view.height - LABEL_EDGE.side;
  if (minY > maxY) return;
  const boxY: number = box.y;
  const budget: number = settling.cost - minimum;
  const boundLo: number = Number.isFinite(budget) ? Math.max(minY, boxY - budget) : minY;
  let boundHi: number = Number.isFinite(budget) ? Math.min(maxY, boxY + budget / SETTLE.downWeight) : maxY;
  if (boundLo > boundHi) return;
  const half: number = box.width / 2;
  if (collectColumn(settling, x - half, x + half, boundLo, boundHi)) {
    settling.cost = minimum;
    settling.bestOrder = order;
    settling.x = x;
    settling.y = boxY;
    settling.found = true;
    return;
  }
  if (settling.colCount < 0) return;
  const startUp: number = boxY < boundHi ? boxY : boundHi;
  const yUp: number = searchUp(settling, boundLo, startUp);
  const upCost: number = yUp > -Infinity ? minimum + (boxY - yUp) : Infinity;
  if (upCost < settling.cost || (upCost === settling.cost && order < settling.bestOrder)) {
    const tight: number = boxY + (upCost - minimum) / SETTLE.downWeight;
    if (tight < boundHi) boundHi = tight;
  }
  const startDown: number = boxY > boundLo ? boxY : boundLo;
  const yDown: number = searchDown(settling, startDown, boundHi);
  const downCost: number = yDown < Infinity ? minimum + (yDown - boxY) * SETTLE.downWeight : Infinity;
  let chosenY: number;
  let chosenCost: number;
  if (upCost < downCost) {
    chosenY = yUp;
    chosenCost = upCost;
  } else if (downCost < upCost) {
    chosenY = yDown;
    chosenCost = downCost;
  } else if (upCost < Infinity) {
    chosenY = firstOrderOfY(settling, yUp) <= firstOrderOfY(settling, yDown) ? yUp : yDown;
    chosenCost = upCost;
  } else {
    return;
  }
  if (chosenCost < settling.cost || (chosenCost === settling.cost && order < settling.bestOrder)) {
    settling.cost = chosenCost;
    settling.bestOrder = order;
    settling.x = x;
    settling.y = chosenY;
    settling.found = true;
  }
}

function pushCandidate(settling: Settling, rawX: number, order: number): void {
  const x: number = centred(rawX, settling.box.width, settling.view);
  if (settling.seenX.has(x)) return;
  settling.seenX.add(x);
  const at: number = settling.candCount;
  settling.candX[at] = x;
  settling.candMin[at] = Math.abs(x - settling.home);
  settling.candOrder[at] = order;
  settling.candIdx[at] = at;
  settling.candCount = at + 1;
}

function sortCandidates(settling: Settling): void {
  const { candMin, candOrder, candIdx, candCount }: Settling = settling;
  for (let g: number = 0; g < SHELL_GAPS.length; g += 1) {
    const step: number = SHELL_GAPS[g] ?? 1;
    if (step >= candCount) continue;
    for (let i: number = step; i < candCount; i += 1) {
      const idx: number = candIdx[i] ?? 0;
      const minVal: number = candMin[idx] ?? 0;
      const ordVal: number = candOrder[idx] ?? 0;
      let j: number = i;
      while (j >= step) {
        const prevIdx: number = candIdx[j - step] ?? 0;
        const prevMin: number = candMin[prevIdx] ?? 0;
        if (prevMin < minVal || (prevMin === minVal && (candOrder[prevIdx] ?? 0) <= ordVal)) break;
        candIdx[j] = prevIdx;
        j -= step;
      }
      candIdx[j] = idx;
    }
  }
}

function homeFree(settling: Settling): boolean {
  settling.cost = Infinity;
  settling.bestOrder = Infinity;
  settling.found = false;
  scanColumnAt(settling, settling.home, 0, 0);
  return settling.found;
}

function sideFree(settling: Settling): boolean {
  const { box, gap, rawPlacedLeft, rawPlacedRight, placedCount, blockers, seenX, candX, candMin, candOrder, candIdx }: Settling = settling;
  seenX.clear();
  seenX.add(settling.home);
  settling.candCount = 0;
  const half: number = box.width / 2;
  const hud: number = LABEL_EDGE.hudGap;
  let order: number = 1;
  for (let index: number = 0; index < placedCount; index += 1) {
    pushCandidate(settling, (rawPlacedLeft[index] ?? 0) - half - hud, order);
    order += 1;
    pushCandidate(settling, (rawPlacedRight[index] ?? 0) + half + hud, order);
    order += 1;
  }
  for (let index: number = 0; index < blockers.length; index += 1) {
    const rect: ScreenRect | undefined = blockers[index];
    if (rect === undefined) continue;
    pushCandidate(settling, rect.left - gap - half - hud, order);
    order += 1;
    pushCandidate(settling, rect.right + gap + half + hud, order);
    order += 1;
  }
  const total: number = settling.candCount;
  if (total > 1) sortCandidates(settling);
  for (let index: number = 0; index < total; index += 1) {
    const slot: number = candIdx[index] ?? 0;
    const minVal: number = candMin[slot] ?? 0;
    const ordVal: number = candOrder[slot] ?? 0;
    if (minVal > settling.cost || (minVal === settling.cost && ordVal >= settling.bestOrder)) break;
    scanColumnAt(settling, candX[slot] ?? 0, minVal, ordVal);
  }
  return settling.found;
}

function settleOne(settling: Settling): LabelSpot {
  const { box, view }: Settling = settling;
  if (homeFree(settling) || sideFree(settling)) return { x: settling.x, y: settling.y };
  return { x: settling.home, y: Math.min(view.height - LABEL_EDGE.side, Math.max(LABEL_EDGE.topClear + box.height, box.y)) };
}

function insertPlacedSorted(settling: Settling, leftPad: number, rightPad: number, topPad: number, bottomPad: number): void {
  const { placedLeft, placedRight, placedTop, placedBottom, placedCount }: Settling = settling;
  const at: number = lowerBound(placedTop, placedCount, topPad);
  for (let i: number = placedCount; i > at; i -= 1) {
    placedLeft[i] = placedLeft[i - 1] ?? 0;
    placedRight[i] = placedRight[i - 1] ?? 0;
    placedTop[i] = placedTop[i - 1] ?? 0;
    placedBottom[i] = placedBottom[i - 1] ?? 0;
  }
  placedLeft[at] = leftPad;
  placedRight[at] = rightPad;
  placedTop[at] = topPad;
  placedBottom[at] = bottomPad;
}

export function settleLabels(boxes: readonly RankedBox[], gap: number, view: SettleView, blockers: readonly ScreenRect[]): Map<number, LabelSpot> {
  const ordered: RankedBox[] = boxes.toSorted((a: RankedBox, b: RankedBox): number => (a.rank !== b.rank ? b.rank - a.rank : a.y !== b.y ? b.y - a.y : a.id - b.id));
  const spots: Map<number, LabelSpot> = new Map<number, LabelSpot>();
  const first: RankedBox | undefined = ordered[0];
  if (first === undefined) return spots;
  const maxPlaced: number = ordered.length;
  const blockerCount: number = blockers.length;
  const sortedBlockers: ScreenRect[] = blockers.toSorted((a: ScreenRect, b: ScreenRect): number => a.top - b.top);
  const blockerLeft: Float64Array = new Float64Array(blockerCount);
  const blockerRight: Float64Array = new Float64Array(blockerCount);
  const blockerTop: Float64Array = new Float64Array(blockerCount);
  const blockerBottom: Float64Array = new Float64Array(blockerCount);
  for (let index: number = 0; index < blockerCount; index += 1) {
    const rect: ScreenRect | undefined = sortedBlockers[index];
    if (rect === undefined) continue;
    blockerLeft[index] = rect.left - LABEL_EDGE.hudGap;
    blockerRight[index] = rect.right + LABEL_EDGE.hudGap;
    blockerTop[index] = rect.top - LABEL_EDGE.hudGap;
    blockerBottom[index] = rect.bottom + LABEL_EDGE.hudGap;
  }
  const blockerTops: number[] = blockers.map((rect: ScreenRect): number => rect.top - SETTLE.hudStep).toSorted((a: number, b: number): number => a - b);
  const blockerBottoms: number[] = blockers.map((rect: ScreenRect): number => rect.bottom + SETTLE.hudStep).toSorted((a: number, b: number): number => a - b);
  const maxObstacles: number = maxPlaced + blockerCount;
  const maxCands: number = maxObstacles * 2;
  const settling: Settling = {
    gap,
    view,
    placedLeft: new Float64Array(maxPlaced),
    placedRight: new Float64Array(maxPlaced),
    placedTop: new Float64Array(maxPlaced),
    placedBottom: new Float64Array(maxPlaced),
    rawPlacedLeft: new Float64Array(maxPlaced),
    rawPlacedRight: new Float64Array(maxPlaced),
    rawPlacedTop: new Float64Array(maxPlaced),
    rawPlacedBottom: new Float64Array(maxPlaced),
    blockers,
    blockerLeft,
    blockerRight,
    blockerTop,
    blockerBottom,
    blockerCount,
    placedBottoms: [],
    blockerTops,
    blockerBottoms,
    colLo: new Float64Array(maxObstacles),
    colRawHi: new Float64Array(maxObstacles),
    mergedLo: new Float64Array(maxObstacles),
    mergedHi: new Float64Array(maxObstacles),
    mergedLoPlaced: new Uint8Array(maxObstacles),
    mergedHiPlaced: new Uint8Array(maxObstacles),
    seenX: new Set<number>(),
    candX: new Float64Array(maxCands),
    candMin: new Float64Array(maxCands),
    candOrder: new Int32Array(maxCands),
    candIdx: new Int32Array(maxCands),
    placedCount: 0,
    colCount: 0,
    mergedCount: 0,
    candCount: 0,
    box: first,
    home: 0,
    x: 0,
    y: 0,
    cost: Infinity,
    bestOrder: Infinity,
    found: false,
  };
  for (const box of ordered) {
    settling.box = box;
    settling.home = centred(box.x, box.width, view);
    const spot: LabelSpot = settleOne(settling);
    const half: number = box.width / 2;
    const leftPad: number = spot.x - half - gap;
    const rightPad: number = spot.x + half + gap;
    const topPad: number = spot.y - box.height - gap;
    const bottomPad: number = spot.y + gap;
    const at: number = settling.placedCount;
    settling.rawPlacedLeft[at] = leftPad;
    settling.rawPlacedRight[at] = rightPad;
    settling.rawPlacedTop[at] = topPad;
    settling.rawPlacedBottom[at] = bottomPad;
    insertPlacedSorted(settling, leftPad, rightPad, topPad, bottomPad);
    settling.placedCount = at + 1;
    insertSorted(settling.placedBottoms, bottomPad);
    spots.set(box.id, spot);
  }
  return spots;
}

export interface RankedBox extends LabelBox {
  readonly rank: number;
}

export interface Folding {
  readonly folded: ReadonlySet<number>;
  readonly more: ReadonlyMap<number, number>;
}

export function foldPiles(boxes: readonly RankedBox[], reach: number, keep: number): Folding {
  const groupOf: Map<number, number> = new Map<number, number>();
  const find = (id: number): number => {
    let root: number = id;
    for (let next: number | undefined = groupOf.get(root); next !== undefined && next !== root; next = groupOf.get(root)) root = next;
    if (root !== id) groupOf.set(id, root);
    return root;
  };
  for (const box of boxes) groupOf.set(box.id, box.id);
  const reachSquared: number = reach * reach;
  for (let index: number = 0; index < boxes.length; index += 1) {
    const a: RankedBox | undefined = boxes[index];
    if (a === undefined) continue;
    let group: number = find(a.id);
    for (let other: number = index + 1; other < boxes.length; other += 1) {
      const b: RankedBox | undefined = boxes[other];
      if (b === undefined || squaredDistance(a.x - b.x, a.y - b.y) > reachSquared) continue;
      const otherGroup: number = find(b.id);
      if (group === otherGroup) continue;
      groupOf.set(group, otherGroup);
      group = otherGroup;
    }
  }
  const groups: Map<number, RankedBox[]> = new Map<number, RankedBox[]>();
  for (const box of boxes) {
    const root: number = find(box.id);
    const members: RankedBox[] | undefined = groups.get(root);
    if (members === undefined) groups.set(root, [box]);
    else members.push(box);
  }
  const folded: Set<number> = new Set<number>();
  const more: Map<number, number> = new Map<number, number>();
  for (const members of groups.values()) {
    if (members.length <= keep) continue;
    const ordered: RankedBox[] = members.toSorted((a: RankedBox, b: RankedBox): number => (b.rank === a.rank ? a.id - b.id : b.rank - a.rank));
    const hidden: RankedBox[] = ordered.slice(keep);
    for (const box of hidden) folded.add(box.id);
    const last: RankedBox | undefined = ordered[keep - 1];
    if (last !== undefined) more.set(last.id, hidden.length);
  }
  return { folded, more };
}
