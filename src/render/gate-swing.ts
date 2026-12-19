import type { ZoneDef } from '../../sim/content/types.ts';
import { lineWalkable, type NavGrid } from '../../sim/nav/grid.ts';
import type { GateSite } from './gate-sites.ts';

export const SWING = {
  inset: 0.62, gap: 2.45, tip: 0.045, stock: 5.42, margin: 0.31, step: 0.2,
  crown: 30, pinion: 14, upperTeeth: 36, centre: 1.1, offset: 0.9,
  lower: 3.42, upper: 3.74, depth: 0.4,
} as const;

export function swingAngle(span: number): number {
  const pivot: number = span / 2 - SWING.inset;
  return Math.acos((pivot - SWING.gap / 2) / (pivot - SWING.tip));
}

export function swingRoom(site: GateSite, zone: ZoneDef, grid: NavGrid): boolean {
  const pivot: number = site.width / 2 - SWING.inset;
  const length: number = pivot - SWING.tip;
  const angle: number = swingAngle(site.width);
  for (const side of [-1, 1]) {
    const steps: number = Math.ceil(length * angle / SWING.step);
    for (let i: number = -steps; i <= steps; i++) {
      const turn: number = angle * i / steps;
      const across: number = side * (pivot - length * Math.cos(turn));
      const along: number = length * Math.sin(turn);
      const from = { x: site.x + (site.acrossX ? side * pivot : 0), z: site.z + (site.acrossX ? 0 : side * pivot) };
      const to = { x: site.x + (site.acrossX ? across : along), z: site.z + (site.acrossX ? along : across) };
      if (!lineWalkable(grid, from, to)) return false;
      for (const prop of zone.props) {
        const dx: number = to.x - from.x;
        const dz: number = to.z - from.z;
        const t: number = Math.max(0, Math.min(1, ((prop.x - from.x) * dx + (prop.z - from.z) * dz) / (length * length)));
        if (Math.hypot(from.x + t * dx - prop.x, from.z + t * dz - prop.z) < SWING.margin + SWING.depth) return false;
      }
    }
  }
  return true;
}
