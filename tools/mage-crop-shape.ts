export interface Reach {
  readonly low: number;
  readonly high: number;
}

export interface Crop {
  readonly kept: readonly number[];
  readonly order: readonly number[];
}

export function cropOf(heights: readonly number[], order: readonly number[], reach: Reach): Crop {
  const renamed: Map<number, number> = new Map<number, number>();
  const kept: number[] = [];
  const next: number[] = [];
  const within = (corner: number): boolean => {
    const height: number = heights[corner] ?? Number.NaN;
    return height >= reach.low && height <= reach.high;
  };
  for (let at: number = 0; at < order.length; at += 3) {
    const corners: readonly number[] = order.slice(at, at + 3);
    if (!corners.every(within)) continue;
    for (const corner of corners) {
      const known: number = renamed.get(corner) ?? kept.length;
      if (known === kept.length) {
        renamed.set(corner, known);
        kept.push(corner);
      }
      next.push(known);
    }
  }
  return { kept, order: next };
}

export function tucked(crop: Crop, edges: readonly (readonly [number, number])[]): Crop {
  const kept: number[] = [...crop.kept];
  const order: number[] = [...crop.order];
  const under: Map<number, number> = new Map<number, number>();
  const beneath = (corner: number): number => {
    const known: number = under.get(corner) ?? kept.length;
    if (known === kept.length) {
      under.set(corner, known);
      kept.push(crop.kept[corner] ?? 0);
    }
    return known;
  };
  for (const [from, to] of edges) order.push(to, from, beneath(from), to, beneath(from), beneath(to));
  return { kept, order };
}
