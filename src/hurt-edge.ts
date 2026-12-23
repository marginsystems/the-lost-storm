import { Vector2 } from 'three';
import type { Vec2 } from '../sim/math.ts';
import type { World, WorldEvent } from '../sim/world/types.ts';
import type { IsoCamera } from './render/iso-camera.ts';

export const HURT_EDGE = {
  layers: 3,
  weakest: 0.36,
  perShare: 2.6,
  strongest: 0.96,
  gentle: 0.4,
  lean: 56,
  height: 1.2,
  sameSide: 0.5,
  strikes: ['strike-a', 'strike-b'],
} as const;

export interface EdgePlace {
  readonly x: number;
  readonly y: number;
}

export interface HurtEdge {
  show(happened: readonly WorldEvent[], world: World, gentle: boolean): void;
}

export interface Blows {
  readonly x: number;
  readonly z: number;
  readonly taken: number;
}

interface EdgeLayer {
  readonly element: HTMLElement;
  turn: number;
}

export function edgeStrength(share: number, gentle: boolean): number {
  const full: number = Math.min(HURT_EDGE.strongest, HURT_EDGE.weakest + Math.max(0, share) * HURT_EDGE.perShare);
  return gentle ? full * HURT_EDGE.gentle : full;
}

export function edgePlace(acrossX: number, acrossY: number): EdgePlace {
  const length: number = Math.hypot(acrossX, acrossY);
  if (length < 1e-6) return { x: 50, y: 50 + HURT_EDGE.lean };
  return { x: 50 + (acrossX / length) * HURT_EDGE.lean, y: 50 + (acrossY / length) * HURT_EDGE.lean };
}

function sameSide(blows: Blows, direction: Vec2): boolean {
  const gathered: number = Math.hypot(blows.x, blows.z);
  const added: number = Math.hypot(direction.x, direction.z);
  if (gathered === 0 || added === 0) return gathered === added;
  return blows.x * direction.x + blows.z * direction.z > HURT_EDGE.sameSide * gathered * added;
}

export function blowsOn(happened: readonly WorldEvent[], playerId: number): readonly Blows[] {
  const sides: Blows[] = [];
  for (const event of happened) {
    if (event.type !== 'damage' || event.burn || event.targetId !== playerId) continue;
    const lost: number = event.dealt ?? event.amount;
    if (lost <= 0) continue;
    const { direction } = event;
    const beside: number = sides.findIndex((side: Blows): boolean => sameSide(side, direction));
    const before: Blows = sides[beside] ?? { x: 0, z: 0, taken: 0 };
    const joined: Blows = { x: before.x + direction.x * lost, z: before.z + direction.z * lost, taken: before.taken + lost };
    if (beside < 0) sides.push(joined);
    else sides[beside] = joined;
  }
  return sides.toSorted((a: Blows, b: Blows): number => b.taken - a.taken).slice(0, HURT_EDGE.layers);
}

export function edgeOf(blows: Blows, at: Vec2, camera: Pick<IsoCamera, 'project'>): EdgePlace {
  const length: number = Math.hypot(blows.x, blows.z);
  const here: Vector2 = new Vector2();
  const there: Vector2 = new Vector2();
  camera.project(at.x, HURT_EDGE.height, at.z, here);
  camera.project(at.x - (length > 0 ? blows.x / length : 0), HURT_EDGE.height, at.z - (length > 0 ? blows.z / length : 0), there);
  return edgePlace(there.x - here.x, there.y - here.y);
}

export function createHurtEdge(overlays: HTMLElement, camera: Pick<IsoCamera, 'project'>): HurtEdge {
  const layers: EdgeLayer[] = Array.from({ length: HURT_EDGE.layers }, (): EdgeLayer => {
    const element: HTMLDivElement = document.createElement('div');
    element.className = 'hurt-edge';
    return { element, turn: 0 };
  });
  overlays.prepend(...layers.map((layer: EdgeLayer): HTMLElement => layer.element));
  let next: number = 0;
  const light = (place: EdgePlace, strength: number): void => {
    const layer: EdgeLayer | undefined = layers[next % layers.length];
    if (layer === undefined) return;
    next += 1;
    const { style, classList } = layer.element;
    style.setProperty('--from-x', `${place.x.toFixed(1)}%`);
    style.setProperty('--from-y', `${place.y.toFixed(1)}%`);
    style.setProperty('--strength', strength.toFixed(2));
    classList.remove(...HURT_EDGE.strikes);
    classList.add(HURT_EDGE.strikes[layer.turn % HURT_EDGE.strikes.length] ?? HURT_EDGE.strikes[0]);
    layer.turn += 1;
  };
  return {
    show(happened: readonly WorldEvent[], world: World, gentle: boolean): void {
      const { player } = world;
      for (const blows of blowsOn(happened, player.id)) light(edgeOf(blows, player.pos, camera), edgeStrength(blows.taken / player.maxLife, gentle));
    },
  };
}
