import type { ObjectiveTarget } from '../../sim/world/objective.ts';
import type { ViewSize } from '../render/label-edge.ts';
import { anchorInView } from '../render/label-edge.ts';
import type { ArrowPlacement, Point } from './arrow-geometry.ts';

export const ARROW_NAME = {
  tail: 46,
  ownLift: 2.6,
} as const;

export interface NameBox {
  readonly width: number;
  readonly height: number;
}

export function arrowName(target: ObjectiveTarget | null): string | null {
  return target !== null && target.kind === 'exit' && target.objective.leads === true && target.name !== '' ? target.name : null;
}

export function placeNamesItself(label: Point | null, view: ViewSize): boolean {
  return label !== null && anchorInView(label.x, label.y, view);
}

function halfAlong(half: number, share: number): number {
  return share === 0 ? Infinity : half / Math.abs(share);
}

export function nameBehind(arrow: ArrowPlacement, box: NameBox): Point {
  const across: number = Math.cos(arrow.angle);
  const down: number = Math.sin(arrow.angle);
  const reach: number = Math.min(halfAlong(box.width / 2, across), halfAlong(box.height / 2, down)) + ARROW_NAME.tail;
  return { x: arrow.x - across * reach, y: arrow.y - down * reach };
}
