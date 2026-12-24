import type { Object3D } from 'three';
import { Group } from 'three';

export class StillGroup extends Group {
  private placed: boolean = false;

  override add(...objects: Object3D[]): this {
    this.loosen();
    return super.add(...objects);
  }

  override updateMatrixWorld(force?: boolean): void {
    if (this.placed) return;
    super.updateMatrixWorld(force);
    this.placed = true;
  }

  protected loosen(): void {
    this.placed = false;
  }
}

export function addStanding(still: StillGroup, parent: Object3D, objects: readonly Object3D[], moving: readonly Object3D[]): void {
  for (const object of objects) (moving.includes(object) ? parent : still).add(object);
}
