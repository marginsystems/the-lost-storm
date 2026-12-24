export const CLOSED_SHELLS = { openShare: 0.01, flatShare: 0.001, corners: 3, axes: 3, restSize: 4 } as const;

export interface ShellPart {
  readonly corners: Uint32Array;
  readonly welds: Uint32Array;
  readonly rest: Float32Array;
}

interface ShellSums {
  readonly volume: Float64Array;
  readonly area: Float64Array;
  readonly lean: Float64Array;
}

function shellsOf(parts: readonly ShellPart[], welded: number): (weld: number) => number {
  const leader: Uint32Array = new Uint32Array(welded);
  for (let weld: number = 0; weld < welded; weld += 1) leader[weld] = weld;
  const shellOf = (weld: number): number => {
    let at: number = weld;
    let above: number = leader[at] ?? at;
    while (above !== at) {
      const next: number = leader[above] ?? above;
      leader[at] = next;
      at = next;
      above = leader[at] ?? at;
    }
    return at;
  };
  for (const { corners, welds } of parts) {
    for (let corner: number = 0; corner + 2 < corners.length; corner += CLOSED_SHELLS.corners) {
      const first: number = welds[corners[corner] ?? 0] ?? 0;
      leader[shellOf(first)] = shellOf(welds[corners[corner + 1] ?? 0] ?? 0);
      leader[shellOf(first)] = shellOf(welds[corners[corner + 2] ?? 0] ?? 0);
    }
  }
  return shellOf;
}

function sumsOf(parts: readonly ShellPart[], faces: Float32Array, welded: number, shellOf: (weld: number) => number): ShellSums {
  const { corners: step, axes, restSize } = CLOSED_SHELLS;
  const volume: Float64Array = new Float64Array(welded);
  const area: Float64Array = new Float64Array(welded);
  const lean: Float64Array = new Float64Array(welded * axes);
  let face: number = 0;
  for (const { corners, rest, welds } of parts) {
    for (let corner: number = 0; corner + 2 < corners.length; corner += step) {
      const vertex: number = corners[corner] ?? 0;
      const shell: number = shellOf(welds[vertex] ?? 0);
      let long: number = 0;
      for (let axis: number = 0; axis < axes; axis += 1) {
        const across: number = (faces[face + axis] ?? 0) / 2;
        long += across * across;
        lean[shell * axes + axis] = (lean[shell * axes + axis] ?? 0) + across;
        volume[shell] = (volume[shell] ?? 0) + ((rest[vertex * restSize + axis] ?? 0) * across) / axes;
      }
      area[shell] = (area[shell] ?? 0) + Math.sqrt(long);
      face += axes;
    }
  }
  return { volume, area, lean };
}

export function insideOut(parts: readonly ShellPart[], faces: Float32Array, welded: number): Uint8Array {
  const { axes, flatShare, openShare } = CLOSED_SHELLS;
  const shellOf: (weld: number) => number = shellsOf(parts, welded);
  const { volume, area, lean } = sumsOf(parts, faces, welded, shellOf);
  const turned: Uint8Array = new Uint8Array(welded);
  for (let weld: number = 0; weld < welded; weld += 1) {
    const shell: number = shellOf(weld);
    const skin: number = area[shell] ?? 0;
    const open: number = Math.hypot(lean[shell * axes] ?? 0, lean[shell * axes + 1] ?? 0, lean[shell * axes + 2] ?? 0);
    if (open <= skin * openShare && (volume[shell] ?? 0) < -flatShare * skin ** 1.5) turned[weld] = 1;
  }
  return turned;
}
