import type { Vector3 } from 'three';
import type { ClothPart, Soup } from './mage-cloth-shape.ts';
import { addVertex, emptyPart, smooth } from './mage-cloth-shape.ts';
import { addFaces, legOnly, NET, onLeg, outAt, type LegSide } from './mage-net-shape.ts';
import type { Stretch } from './mage-thinned.ts';

export const SHORTS = {
  start: 0.814,
  startStep: 0.001,
  lowestStart: 0.792,
  hem: { inner: 0.768, outer: 0.775 },
  snug: -0.0008,
  roomy: 0.0036,
  roomyAt: 0.791,
  overNet: 0.009,
  uvPerMetre: 5.4,
  girth: 0.52,
} as const;

export const HEM_OVER_NET: Stretch = { low: SHORTS.hem.inner - SHORTS.overNet, high: NET.top + SHORTS.overNet };

interface Ring {
  readonly along: number;
  readonly above: number;
  readonly lift: number;
}

const RINGS: readonly Ring[] = [
  { along: 0, above: 0, lift: 0 },
  { along: 0.3, above: 0, lift: 0 },
  { along: 0.55, above: 0, lift: 0 },
  { along: 0.76, above: 0, lift: 0 },
  { along: 1, above: 0.0072, lift: 0.0003 },
  { along: 1, above: 0.0062, lift: -0.0001 },
  { along: 1, above: 0.0052, lift: 0.0006 },
  { along: 1, above: 0.0009, lift: 0.0007 },
  { along: 1, above: 0, lift: 0.0002 },
  { along: 1, above: 0.0012, lift: -0.0023 },
];

export interface ShortsPlan {
  readonly side: LegSide;
  readonly material: string;
}

export function hemAt(side: LegSide, out: Vector3): number {
  const outwards: number = side === 'left' ? out.x : -out.x;
  return SHORTS.hem.inner + (SHORTS.hem.outer - SHORTS.hem.inner) * smooth(-1, 1, outwards);
}

function startAt(leg: Soup, out: Vector3): number {
  for (let height: number = SHORTS.start; height >= SHORTS.lowestStart; height -= SHORTS.startStep) if (onLeg(leg, out, height, 0) !== null) return height;
  throw new Error('The shorts have nothing to start from');
}

function roomAt(start: number, height: number): number {
  return SHORTS.snug + (SHORTS.roomy - SHORTS.snug) * (1 - smooth(SHORTS.roomyAt, start, height));
}

export function shortsLeg(body: Soup, { side, material }: ShortsPlan): ClothPart {
  const { columns } = NET;
  const leg: Soup = legOnly(body, side);
  const strips: readonly (readonly Vector3[])[] = Array.from({ length: columns }, (_: unknown, column: number): readonly Vector3[] => {
    const out: Vector3 = outAt(side, column);
    const start: number = startAt(leg, out);
    const hem: number = hemAt(side, out);
    return RINGS.map(({ along, above, lift }: Ring): Vector3 => {
      const height: number = start + (hem - start) * along + above;
      const at: Vector3 | null = onLeg(leg, out, height, roomAt(start, height) + lift);
      if (at === null) throw new Error(`The leg is open at ${height}`);
      return at;
    });
  });
  const place = (row: number, column: number): Vector3 => {
    const found: Vector3 | undefined = strips[((column % columns) + columns) % columns]?.[Math.min(RINGS.length - 1, Math.max(0, row))];
    if (found === undefined) throw new Error(`No shorts at ${row}, ${column}`);
    return found;
  };
  const part: ClothPart = emptyPart(material);
  for (let row: number = 0; row < RINGS.length; row += 1) {
    for (let column: number = 0; column <= columns; column += 1) {
      const at: Vector3 = place(row, column);
      const around: Vector3 = place(row, column + 1).clone().sub(place(row, column - 1));
      const down: Vector3 = place(row + 1, column).clone().sub(place(row - 1, column));
      addVertex(part, at, down.cross(around).normalize(), (SHORTS.uvPerMetre * SHORTS.girth * column) / columns, -at.y * SHORTS.uvPerMetre);
    }
  }
  addFaces(part, 0, RINGS.length - 1);
  return part;
}
