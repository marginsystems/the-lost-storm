import { Ray, Vector3 } from 'three';
import { smooth, type Soup } from './mage-cloth-shape.ts';
import { blended, type Shares } from './mage-worn-parts.ts';

export interface HoodRoom {
  readonly wider: number;
  readonly higher: number;
}

export interface Aim {
  readonly from: Vector3;
  readonly way: Vector3;
  readonly far: number;
}

export interface Settling {
  readonly gap: number;
  readonly ease: number;
}

export const HOOD_HEAD = { middle: 1.4, back: -0.02 } as const;
export const HOOD_TURN = {
  shoulders: 1.25,
  steps: [['DEF-spine.004', 1.29], ['DEF-spine.005', 1.325], ['DEF-spine.006', 1.365]],
} as const;
const CROWN = { from: 1.36, to: 1.45 } as const;
const RIM = { out: 0.02, top: 1.32, full: 1.265, side: -0.03, behind: -0.085 } as const;
const UP: Vector3 = new Vector3(0, 1, 0);
const AXES: readonly [Vector3, Vector3, Vector3] = [new Vector3(1, 0, 0), UP, new Vector3(0, 0, 1)];
const SLOPE_STEP: number = 1e-4;

export function reshaped(at: Vector3, { wider, higher }: HoodRoom): Vector3 {
  const share: number = smooth(CROWN.from, CROWN.to, at.y);
  const rim: number = smooth(RIM.top, RIM.full, at.y) * smooth(RIM.side, RIM.behind, at.z);
  return new Vector3(at.x * (1 + wider * share), at.y + higher * share, at.z - RIM.out * rim);
}

export function facing(at: Vector3, normal: Vector3, room: HoodRoom): Vector3 {
  const along = (axis: Vector3): Vector3 => reshaped(at.clone().addScaledVector(axis, SLOPE_STEP), room).sub(reshaped(at.clone().addScaledVector(axis, -SLOPE_STEP), room));
  const [x, y, z]: readonly [Vector3, Vector3, Vector3] = [along(AXES[0]), along(AXES[1]), along(AXES[2])];
  return y.clone().cross(z).multiplyScalar(normal.x).addScaledVector(z.clone().cross(x), normal.y).addScaledVector(x.clone().cross(y), normal.z).normalize();
}

function shouldersOf(shares: Shares): Shares {
  const above: ReadonlySet<string> = new Set<string>(HOOD_TURN.steps.map(([joint]): string => joint));
  const kept: readonly (readonly [string, number])[] = [...shares].filter(([joint]: readonly [string, number]): boolean => !above.has(joint));
  return new Map<string, number>(kept.length === 0 ? shares : kept);
}

function whole(shares: Shares): Shares {
  const total: number = [...shares.values()].reduce((sum: number, share: number): number => sum + share, 0);
  return new Map<string, number>([...shares].map(([joint, share]: readonly [string, number]): readonly [string, number] => [joint, share / total]));
}

export function turning(hold: (at: Vector3) => Shares): (at: Vector3) => Shares {
  return (at: Vector3): Shares => {
    let shares: Shares = new Map<string, number>();
    let height: number = HOOD_TURN.shoulders;
    if (at.y < HOOD_TURN.steps[0][1]) shares = whole(shouldersOf(hold(new Vector3(at.x, Math.min(at.y, HOOD_TURN.shoulders), at.z))));
    for (const [joint, next] of HOOD_TURN.steps) {
      shares = blended(shares, new Map<string, number>([[joint, 1]]), smooth(height, next, at.y));
      height = next;
    }
    return shares;
  };
}

export function aimAt(point: Vector3): Aim {
  const from: Vector3 = new Vector3(0, Math.min(point.y, HOOD_HEAD.middle), HOOD_HEAD.back);
  const far: number = from.distanceTo(point);
  return { from, way: far === 0 ? UP.clone() : point.clone().sub(from).divideScalar(far), far };
}

export function wallAlong(soup: Soup, { from, way }: Aim): number {
  const ray: Ray = new Ray(from, way);
  const [a, b, c, met]: readonly [Vector3, Vector3, Vector3, Vector3] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  let near: number = Infinity;
  for (let face: number = 0; face < soup.corners.length; face += 9) {
    a.fromArray(soup.corners, face);
    b.fromArray(soup.corners, face + 3);
    c.fromArray(soup.corners, face + 6);
    if (ray.intersectTriangle(a, b, c, false, met) !== null) near = Math.min(near, met.distanceTo(from));
  }
  return near;
}

export function settled(far: number, wall: number, { gap, ease }: Settling): number {
  const start: number = wall - gap - ease;
  return far <= start ? far : start + ease * (1 - Math.exp((start - far) / ease));
}
