import type { Group } from 'three';
import { Goldsmith, releaseInlay, type Inlay } from './inlay.ts';

const IRON = '#48403c';
const BRASS = '#b78347';
const SOOT = '#201c1b';

export function kilnWall(g: Goldsmith): void {
  g.bar('#403836', 0, 0.43, 0, 1.13, 1.06, 0.38);
  for (const y of [0.12, 0.88]) {
    g.bar(SOOT, 0, y, 0, 1.24, 0.18, 0.54);
    g.bar(IRON, 0, y + 0.07, 0, 1.29, 0.065, 0.58);
    for (const x of [-0.4, 0.4]) g.gem(BRASS, x, y, 0.27, 0.054, 0.054);
  }
  g.bar('#735337', 0, 0.54, 0.21, 0.17, 0.89, 0.08);
  g.bar('#89603a', 0, 0.99, -0.14, 0.17, 0.09, 0.77);
}

export interface KilnLock {
  update(progress: number, dt: number): void;
  dispose(): void;
}

function cover(): Inlay {
  const g = new Goldsmith();
  g.socket(SOOT, 0, 0.83, 0, 1.31, 1.32, 0.24);
  g.socket(IRON, 0, 0.96, 0, 1.13, 1.22, 0.1);
  g.socket(BRASS, 0, 1.02, 0, 0.91, 0.95, 0.055);
  g.socket(SOOT, 0, 1.05, 0, 0.83, 0.86, 0.07);
  for (const x of [-0.27, 0.27]) {
    g.bar(BRASS, x, 1.1, -0.31, 0.13, 0.14, 0.48);
    g.bar(BRASS, x, 1.1, -0.54, 0.13, 0.14, 0.16);
  }
  g.bar(BRASS, 0, 1.1, -0.6, 0.55, 0.14, 0.14);
  g.bar('#dfa657', 0, 1.15, 0.21, 1.02, 0.18, 0.67);
  g.socket(SOOT, 0, 1.25, 0.16, 0.15, 0.15, 0.03);
  g.bar(SOOT, 0, 1.25, 0.32, 0.15, 0.03, 0.27);
  return g.finish();
}

export function kilnLock(group: Group, x: number, y: number, z: number): KilnLock {
  const lid = cover();
  const g = new Goldsmith();
  g.socket('#ff812e', 0, 1.27, 0.16, 0.09, 0.09, 0.02);
  g.bar('#ff812e', 0, 1.27, 0.31, 0.08, 0.02, 0.19);
  const ember = g.finish();
  ember.material.emissive.set('#ff520b');
  lid.position.set(x, y, z);
  lid.rotation.y = Math.PI / 4;
  lid.add(ember);
  group.add(lid);
  let time = 0;
  return {
    update(progress, dt): void {
      time += dt;
      lid.visible = progress < 1;
      lid.scale.setScalar(1 - progress * progress);
      lid.position.y = y - progress * 0.54;
      ember.material.emissiveIntensity = 0.9 + 0.68 * Math.sin(time * 3) + 3 * progress;
    },
    dispose(): void {
      releaseInlay(ember);
      releaseInlay(lid);
    },
  };
}
