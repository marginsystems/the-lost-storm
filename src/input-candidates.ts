import { Box3, Vector2 } from 'three';
import type { Vector3 } from 'three';
import { heightAt } from '../sim/nav/terrain.ts';
import type { World } from '../sim/world/types.ts';
import type { PickCandidate, ScreenRect } from './pick.ts';
import { PICK } from './pick.ts';
import type { IsoCamera } from './render/iso-camera.ts';

export interface ActorCandidates {
  candidateFor(kind: PickCandidate['kind'], id: number, x: number, z: number, hit: Vector3 | null): PickCandidate;
}

export function createActorCandidates(world: World, camera: Pick<IsoCamera, 'project'>, boundsOf: (actorId: number, out: Box3) => boolean): ActorCandidates {
  const box: Box3 = new Box3();
  const corner: Vector2 = new Vector2();

  const screenRect = (id: number): ScreenRect | null => {
    if (!boundsOf(id, box)) return null;
    let minX: number = Infinity;
    let minY: number = Infinity;
    let maxX: number = -Infinity;
    let maxY: number = -Infinity;
    for (const x of [box.min.x, box.max.x]) {
      for (const y of [box.min.y, box.max.y]) {
        for (const z of [box.min.z, box.max.z]) {
          if (!camera.project(x, y, z, corner)) continue;
          minX = Math.min(minX, corner.x);
          minY = Math.min(minY, corner.y);
          maxX = Math.max(maxX, corner.x);
          maxY = Math.max(maxY, corner.y);
        }
      }
    }
    return minX > maxX ? null : { minX, minY, maxX, maxY };
  };

  return {
    candidateFor(kind: PickCandidate['kind'], id: number, x: number, z: number, hit: Vector3 | null): PickCandidate {
      const body: ScreenRect | null = screenRect(id);
      const onFloor: boolean = hit !== null && Math.abs(hit.y - heightAt(world.zone, x, z)) <= PICK.floorRise;
      return { id, kind, body, footGap: hit !== null && onFloor ? Math.hypot(hit.x - x, hit.z - z) : Infinity, depth: body === null ? 0 : -body.maxY };
    },
  };
}
