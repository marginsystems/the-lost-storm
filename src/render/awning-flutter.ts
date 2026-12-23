import { BufferAttribute, DynamicDrawUsage } from 'three';
import type { BufferGeometry } from 'three';
import type { AwningWind } from '../../sim/content/zone-types.ts';

const FLUTTER = {
  step: 1 / 24,
  reach: 0.11,
  metresPerWindUnit: 0.019,
  lift: 0.24,
  bias: 0.55,
  ripple: 0.42,
  rippleRate: 3.7,
  across: 4.2,
  hem: 1.6,
} as const;

interface HemVertex {
  readonly index: number;
  readonly y: number;
  readonly z: number;
  readonly weight: number;
  readonly phase: number;
}

export interface AwningFlutter {
  readonly geometry: BufferGeometry;
  update(time: number, wind: number, density: number): void;
  dispose(): void;
}

export function hangsInWind(material: string, hem: AwningWind): boolean {
  return material === hem.material || material.startsWith(`${hem.material}_`);
}

export function createAwningFlutter(source: BufferGeometry, hem: AwningWind): AwningFlutter | null {
  if (!source.hasAttribute('position')) return null;
  const original = source.getAttribute('position');
  const vertices: HemVertex[] = [];
  const positions: BufferAttribute = new BufferAttribute(new Float32Array(original.count * 3), 3).setUsage(DynamicDrawUsage);
  for (let index: number = 0; index < original.count; index += 1) {
    const x: number = original.getX(index);
    const y: number = original.getY(index);
    const z: number = original.getZ(index);
    positions.setXYZ(index, x, y, z);
    if (z < hem.edgeZ || y >= hem.pinY) continue;
    const hang: number = Math.min(1, (hem.pinY - y) / hem.hemDepth);
    vertices.push({ index, y, z, weight: hang * hang, phase: x * FLUTTER.across + hang * FLUTTER.hem });
  }
  if (vertices.length === 0) return null;

  const geometry: BufferGeometry = source.clone();
  geometry.setAttribute('position', positions);
  geometry.computeBoundingBox();
  geometry.boundingBox?.expandByScalar(FLUTTER.reach);
  geometry.computeBoundingSphere();
  if (geometry.boundingSphere !== null) geometry.boundingSphere.radius += FLUTTER.reach;
  let next: number = -Infinity;
  let wasMoving: boolean = false;
  return {
    geometry,
    update(time: number, wind: number, density: number): void {
      const moving: boolean = density > 0 && wind !== 0;
      if (!moving && !wasMoving) return;
      if (moving && time < next) return;
      wasMoving = moving;
      next = time + FLUTTER.step;
      const gust: number = Math.max(-FLUTTER.reach, Math.min(FLUTTER.reach, wind * FLUTTER.metresPerWindUnit)) * density;
      for (const vertex of vertices) {
        const wave: number = FLUTTER.bias + FLUTTER.ripple * Math.sin(time * FLUTTER.rippleRate - vertex.phase);
        const deflect: number = gust * wave * vertex.weight;
        positions.setY(vertex.index, vertex.y + Math.abs(deflect) * FLUTTER.lift);
        positions.setZ(vertex.index, vertex.z + deflect);
      }
      positions.needsUpdate = true;
    },
    dispose(): void {
      geometry.dispose();
    },
  };
}
