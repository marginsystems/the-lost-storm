import { Vector3 } from 'three';
import { outermost, smooth, type Soup } from './mage-cloth-shape.ts';

export const RIBS = { low: 1.046, covered: 1.085, open: 1.1, middle: 0.02, reach: 0.2, under: 0.003, loose: 0.01 } as const;

export function drawnIn(at: Vector3, top: Soup): Vector3 {
  if (at.y < RIBS.low || at.y > RIBS.open) return at.clone();
  const heart: Vector3 = new Vector3(0, at.y, RIBS.middle);
  const out: Vector3 = at.clone().sub(heart);
  const far: number = out.length();
  const wall: number = outermost(top, heart, out.normalize(), RIBS.reach);
  const open: number = smooth(RIBS.covered, RIBS.open, at.y);
  const most: number = wall - RIBS.under * (1 - open) + RIBS.loose * open;
  return wall === 0 || far <= most ? at.clone() : heart.addScaledVector(out, most);
}
