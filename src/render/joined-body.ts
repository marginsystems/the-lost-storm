import type { BufferGeometry, Object3D, SkinnedMesh } from 'three';
import type { Work } from '../../sim/work.ts';
import type { BodyDraws } from '../settings/settings.ts';
import type { ArmourTrim } from './armour-finish.ts';
import type { CornerPiece } from './corner-paint.ts';
import { cornerWork, emptyCorners, picturesReady } from './corner-paint.ts';
import type { PictureReader } from './corner-picture.ts';
import type { CasterCache, CasterRange } from './shadow-caster.ts';
import { cullAlike } from './skin-sight.ts';

export const JOINED_BODY = {
  mark: 'joinedBody',
  fewest: 2,
  patience: 100,
} as const;

let draws: BodyDraws = 'pieces';

export function drawBodies(as: BodyDraws): void {
  draws = as;
}

export function bodyDraws(): BodyDraws {
  return draws;
}

export function bodiesFor(wanted: BodyDraws, samples: number): BodyDraws {
  return samples > 0 ? 'pieces' : wanted;
}

export interface JoinPart {
  readonly mesh: SkinnedMesh;
  readonly piece: CornerPiece;
}

export interface JoinedBodyDeps {
  readonly shape: () => SkinnedMesh;
  readonly seat: Object3D;
  readonly cache: CasterCache;
  readonly pictures: PictureReader;
  readonly parts: () => readonly JoinPart[];
}

export interface JoinedBody {
  apart(): void;
  join(): void;
  step(): void;
  advance(): boolean;
  ahead(): readonly SkinnedMesh[];
  dispose(): void;
}

interface Asked {
  readonly key: string;
  readonly meshes: readonly SkinnedMesh[];
  readonly pieces: readonly CornerPiece[];
  work: Work<BufferGeometry> | null;
}

interface Away {
  readonly mesh: SkinnedMesh;
  readonly home: Object3D;
}

interface Turn {
  holder: JoinedBody | null;
  waited: number;
}

const turn: Turn = { holder: null, waited: 0 };

function takesTurn(body: JoinedBody): boolean {
  if (turn.holder !== null && turn.holder !== body && turn.waited < JOINED_BODY.patience) {
    turn.waited += 1;
    return false;
  }
  turn.holder = body;
  turn.waited = 0;
  return true;
}

function endTurn(body: JoinedBody): void {
  if (turn.holder === body) turn.holder = null;
}

const waiting: Set<JoinedBody> = new Set<JoinedBody>();

export function* joinWaiting(): Work {
  for (const body of waiting) while (waiting.has(body) && body.advance()) yield;
}

const seated: WeakMap<Object3D, JoinedBody> = new WeakMap<Object3D, JoinedBody>();

export function bodiesAhead(scene: Object3D): readonly SkinnedMesh[] {
  const found: SkinnedMesh[] = [];
  scene.traverseVisible((object: Object3D): void => void found.push(...(seated.get(object)?.ahead() ?? [])));
  return found;
}

function shownKey(ranges: readonly CasterRange[] | null): string {
  return ranges === null ? 'whole' : ranges.map(({ start, count }: CasterRange): string => `${start}+${count}`).join(',');
}

function trimKey(trim: ArmourTrim | null): string {
  return trim === null ? 'plain' : [trim.edging.getHexString(), trim.plain, ...trim.panel.toArray(), ...trim.craft.toArray()].join(',');
}

export function partKey({ piece }: Pick<JoinPart, 'piece'>): string {
  const { geometry, material, ranges, look, placed }: CornerPiece = piece;
  return [geometry.id, shownKey(ranges), material.color.getHexString(), material.roughness, material.metalness, material.map?.source.uuid ?? '', look.skin, look.eye, look.worn, trimKey(look.trim), placed?.elements.join(',') ?? ''].join(':');
}

export function createJoinedBody({ shape, seat, cache, pictures, parts }: JoinedBodyDeps): JoinedBody {
  let drawn: BodyDraws = draws;
  let made: SkinnedMesh | null = null;
  let fitted: string | null = null;
  let asked: Asked | null = null;
  let away: readonly Away[] = [];

  const release = (): void => {
    if (fitted !== null) cache.leave(fitted);
    fitted = null;
  };
  const fit = (one: SkinnedMesh, { key, meshes }: Asked, build: () => BufferGeometry): void => {
    const geometry: BufferGeometry = cache.take(key, build);
    release();
    fitted = key;
    asked = null;
    waiting.delete(own);
    one.geometry = geometry;
    one.renderOrder = meshes[0]?.renderOrder ?? 0;
    one.visible = true;
    away = meshes.map((mesh: SkinnedMesh): Away => ({ mesh, home: mesh.parent ?? seat }));
    for (const { mesh } of away) {
      cullAlike(one, mesh);
      mesh.removeFromParent();
    }
  };
  const apart = (): void => {
    asked = null;
    waiting.delete(own);
    for (const { mesh, home } of away) {
      home.add(mesh);
      if (made !== null) cullAlike(mesh, made);
    }
    away = [];
    if (made === null) return;
    made.visible = false;
    made.removeFromParent();
  };
  const join = (): void => {
    apart();
    const joined: readonly JoinPart[] = drawn === 'joined' ? parts() : [];
    if (joined.length < JOINED_BODY.fewest) {
      release();
      return;
    }
    made ??= shape();
    seat.add(made);
    asked = { key: joined.map(partKey).join('|'), meshes: joined.map(({ mesh }: JoinPart): SkinnedMesh => mesh), pieces: joined.map(({ piece }: JoinPart): CornerPiece => piece), work: null };
    waiting.add(own);
    if (cache.has(asked.key)) fit(made, asked, emptyCorners);
  };
  const work = (one: SkinnedMesh, now: Asked, polite: boolean): boolean => {
    if (cache.has(now.key)) {
      fit(one, now, emptyCorners);
      return true;
    }
    if (now.work === null && !picturesReady(now.pieces, pictures)) return false;
    if (polite && !takesTurn(own)) return false;
    now.work ??= cornerWork(now.pieces, pictures);
    const step: IteratorResult<void, BufferGeometry> = now.work.next();
    if (step.done === true) fit(one, now, (): BufferGeometry => step.value);
    return true;
  };
  const own: JoinedBody = {
    apart,
    join,
    step(): void {
      if (drawn !== draws) {
        drawn = draws;
        join();
      }
      if (made !== null && asked !== null) work(made, asked, true);
      if (asked === null) endTurn(own);
    },
    advance: (): boolean => made !== null && asked !== null && work(made, asked, false),
    ahead(): readonly SkinnedMesh[] {
      if (drawn === draws) return [];
      if (draws === 'pieces') return away.map(({ mesh }: Away): SkinnedMesh => mesh);
      if (parts().length < JOINED_BODY.fewest) return [];
      made ??= shape();
      return [made];
    },
    dispose(): void {
      apart();
      release();
      endTurn(own);
    },
  };
  seated.set(seat, own);
  return own;
}
