import type { Object3D } from 'three';
import { Group } from 'three';

export class StillGroup extends Group {
  private placed: boolean = false;

  override add(...objects: Object3D[]): this {
    this.placed = false;
    return super.add(...objects);
  }

  override updateMatrixWorld(force?: boolean): void {
    if (this.placed) return;
    super.updateMatrixWorld(force);
    this.placed = true;
  }
}

export function stillGroupIn(parent: Object3D): StillGroup {
  const still: StillGroup = new StillGroup();
  parent.add(still);
  return still;
}

export function addStanding(still: StillGroup, parent: Object3D, objects: readonly Object3D[], moving: readonly Object3D[]): void {
  for (const object of objects) (moving.includes(object) ? parent : still).add(object);
}
