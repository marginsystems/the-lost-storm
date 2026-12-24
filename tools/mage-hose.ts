import type { Vector3 } from 'three';
import type { ClothPart, Soup } from './mage-cloth-shape.ts';
import { legRun, type BareLeg, type RunPlan } from './mage-leg-run.ts';
import { legCentre, legOnly, NET, onLeg, outAt, type LegSide } from './mage-net-shape.ts';
import { frill } from './mage-notions.ts';
import { need, sewn, sheet, steps, type Cloth, type Grid, type Spot } from './mage-tailor.ts';

export const HOSE = {
  top: 0.7,
  band: 0.026,
  close: 0.0032,
  lift: 0.0052,
  lace: { width: 0.012, waves: 18, swing: 0.0012, lift: 0.0002, stand: 0.0016, rows: 2 },
  weave: 5.4,
  run: { around: 1, along: 5.4 },
} as const;

function ringOf(leg: Soup, side: LegSide, height: number, lift: number): readonly Spot[] {
  const centre: Vector3 = legCentre(leg, height);
  return steps(NET.columns).map((share: number): Spot => {
    const out: Vector3 = outAt(side, share * NET.columns);
    return { at: need(onLeg(leg, out, height, lift) ?? undefined, `leg at ${height}`), normal: need(onLeg(leg, out, height, lift) ?? undefined, 'leg').clone().sub(centre).normalize() };
  });
}

export function hoseLeg(skin: BareLeg, side: LegSide, shoe: Pick<RunPlan, 'last' | 'end'>, material: string): ClothPart {
  const thigh: Soup = legOnly(skin.thigh, side);
  const { top, band, close, lift, lace, weave, run } = HOSE;
  const rows: readonly (readonly [number, number])[] = [[top, close], [top, lift], [top - band / 2, lift * 1.1], [top - band, lift], [top - band, close]];
  const grid: Grid = rows.map(([height, over]: readonly [number, number]): readonly Vector3[] => ringOf(thigh, side, height, over).map((spot: Spot): Vector3 => spot.at));
  const welt: Cloth = { grid, facing: 1 };
  const edge: Cloth = frill(ringOf(thigh, side, top - 0.001, lift * 0.7), 1, lace);
  return sewn(material, [legRun(skin, side, { ...shoe, ...run, top, lift: close, material }), sheet(material, welt, weave), sheet(material, edge, weave)]);
}
