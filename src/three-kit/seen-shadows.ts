import type { Camera, DirectionalLight, Plane, Sphere } from 'three';
import { Frustum, Matrix4, Vector3 } from 'three';

export const SEEN_SHADOWS = { spare: 0.5, level: 1e-9 } as const;

export interface SeenShadows {
  during(viewer: Camera, draw: () => void): void;
}

export function shadowReaches({ center, radius }: Sphere, along: Vector3, planes: readonly Plane[]): boolean {
  let from: number = 0;
  let to: number = Infinity;
  for (const plane of planes) {
    const room: number = plane.distanceToPoint(center) + radius + SEEN_SHADOWS.spare;
    const pace: number = plane.normal.dot(along);
    if (Math.abs(pace) < SEEN_SHADOWS.level) {
      if (room < 0) return false;
      continue;
    }
    if (pace > 0) from = Math.max(from, -room / pace);
    else to = Math.min(to, -room / pace);
    if (from > to) return false;
  }
  return true;
}

class SeenCasters extends Frustum {
  private readonly view: Frustum = new Frustum();
  private readonly bounds: readonly Plane[] = [...this.view.planes, ...this.planes];
  private readonly along: Vector3 = new Vector3();
  private readonly lens: Matrix4 = new Matrix4();

  aim(box: Frustum, light: Camera, viewer: Camera): this {
    this.copy(box);
    this.view.setFromProjectionMatrix(this.lens.multiplyMatrices(viewer.projectionMatrix, viewer.matrixWorldInverse), viewer.coordinateSystem, viewer.reversedDepth);
    this.along.setFromMatrixColumn(light.matrixWorld, 2).normalize().negate();
    return this;
  }

  override intersectsSphere(sphere: Sphere): boolean {
    return super.intersectsSphere(sphere) && shadowReaches(sphere, this.along, this.bounds);
  }
}

export function seenShadows({ shadow }: Pick<DirectionalLight, 'shadow'>): SeenShadows {
  const whole: () => Frustum = shadow.getFrustum.bind(shadow);
  const casters: SeenCasters = new SeenCasters();
  const state: { viewer: Camera | null } = { viewer: null };
  shadow.getFrustum = (): Frustum => (state.viewer === null ? whole() : casters.aim(whole(), shadow.camera, state.viewer));
  return {
    during(viewer: Camera, draw: () => void): void {
      state.viewer = viewer;
      try {
        draw();
      } finally {
        state.viewer = null;
      }
    },
  };
}
