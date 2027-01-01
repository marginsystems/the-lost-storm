import type { BufferGeometry, GeometryGroup, Material, Object3D } from 'three';
import { Matrix4, MeshStandardMaterial, SkinnedMesh } from 'three';
import type { CasterFit } from './caster-fit.ts';
import { createCasterFit } from './caster-fit.ts';
import type { LoadedRig } from './character-library.ts';
import { GHOST_LAYERS } from './ghost-layers.ts';
import type { CornerLook } from './corner-paint.ts';
import { cornerLookOf, emptyCorners } from './corner-paint.ts';
import { PICTURES } from './corner-picture.ts';
import type { JoinedBody, JoinPart } from './joined-body.ts';
import { createJoinedBody, JOINED_BODY } from './joined-body.ts';
import { fullShape, leanShape } from './lean-shape.ts';
import type { CasterCache, CasterPiece, CasterRange } from './shadow-caster.ts';
import { castersOf, castsTogether, createCasterCache, createShadowCaster, ENEMY_CASTER_LIMIT, shownWithin } from './shadow-caster.ts';
import { maskHidden, shareWearGeometry, type BodyMesh } from './wearables.ts';

export type RigShadows = 'pieces' | 'together' | 'undrawn';

export interface BodyCastDeps {
  readonly rig: LoadedRig;
  readonly model: Object3D;
  readonly anchor: SkinnedMesh;
  readonly seat: Object3D;
  readonly bodies: readonly BodyMesh[];
  readonly shadows: RigShadows;
  readonly lean: boolean;
  readonly joined: (() => MeshStandardMaterial) | null;
  readonly made: (mesh: SkinnedMesh) => void;
  readonly cloth: SkinnedMesh | null;
  readonly cover: () => string;
  readonly neutral: (mesh: SkinnedMesh, base?: BufferGeometry) => BufferGeometry;
  readonly liftsHem: (mesh: SkinnedMesh) => boolean;
  readonly unshape: (mesh: SkinnedMesh) => void;
  readonly reshape: (mesh: SkinnedMesh) => void;
}

export interface BodyCast {
  apart(): void;
  gather(worn: ReadonlyMap<string, readonly SkinnedMesh[]>, shownParts: readonly string[]): void;
  step(): void;
  dispose(): void;
}

const joinedShapes: WeakMap<object, CasterCache> = new WeakMap<object, CasterCache>();
const bareShapes: WeakMap<BufferGeometry, BufferGeometry> = new WeakMap<BufferGeometry, BufferGeometry>();

function shapesOf(rig: object): CasterCache {
  const found: CasterCache = joinedShapes.get(rig) ?? createCasterCache();
  joinedShapes.set(rig, found);
  return found;
}

function joinedShape(geometry: BufferGeometry): BufferGeometry {
  if (fullShape(geometry) !== geometry || geometry.morphAttributes.position === undefined) return geometry;
  const known: BufferGeometry | undefined = bareShapes.get(geometry);
  if (known !== undefined) return known;
  const bare: BufferGeometry = shareWearGeometry(geometry);
  bare.morphAttributes = {};
  for (const { start, count, materialIndex } of geometry.groups) bare.addGroup(start, count, materialIndex);
  const lean: BufferGeometry = leanShape(bare);
  bareShapes.set(geometry, lean);
  return lean;
}

function drawnOnce(anchor: SkinnedMesh, material: MeshStandardMaterial, casts: boolean): SkinnedMesh {
  const mesh: SkinnedMesh = new SkinnedMesh(emptyCorners(), material);
  mesh.name = JOINED_BODY.mark;
  mesh.visible = false;
  mesh.castShadow = casts;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  mesh.position.copy(anchor.position);
  mesh.quaternion.copy(anchor.quaternion);
  mesh.scale.copy(anchor.scale);
  mesh.bind(anchor.skeleton, anchor.bindMatrix);
  mesh.boundingSphere = anchor.boundingSphere.clone();
  return mesh;
}

function whole(): null {
  return null;
}

function painted({ piece }: JoinPart): boolean {
  return piece.material.map !== null;
}

function layerOf({ mesh }: JoinPart): number {
  return Math.max(mesh.renderOrder, GHOST_LAYERS.clothes);
}

export function createBodyCast(deps: BodyCastDeps): BodyCast {
  const { rig, model, anchor, seat, bodies, shadows, lean, neutral }: BodyCastDeps = deps;
  const caster: SkinnedMesh | null = shadows === 'together' ? createShadowCaster(anchor) : null;
  const casting: CasterFit | null = caster === null ? null : createCasterFit({ caster, cache: castersOf(rig), anchorBind: anchor.bindMatrix, limit: lean ? ENEMY_CASTER_LIMIT : undefined, unshape: deps.unshape, reshape: deps.reshape });
  if (caster !== null) seat.add(caster);
  const fromAnchor: Matrix4 = anchor.bindMatrix.clone().invert();
  let worn: ReadonlyMap<string, readonly SkinnedMesh[]> = new Map<string, readonly SkinnedMesh[]>();
  let shownParts: readonly string[] = [];

  const shownRanges = ({ mesh }: BodyMesh, geometry: BufferGeometry): readonly CasterRange[] | null => {
    const masks: readonly number[] | undefined = rig.bodyMasks.get(mesh.name);
    if (shownParts.length === 0 || masks === undefined) return null;
    return geometry.groups.filter(({ materialIndex }: GeometryGroup): boolean => !maskHidden(masks[materialIndex ?? 0] ?? 0, rig.bodyParts, shownParts));
  };
  const partOf = (mesh: SkinnedMesh, base: BufferGeometry, material: Material | Material[], ranges: (geometry: BufferGeometry) => readonly CasterRange[] | null): JoinPart[] => {
    if (!(material instanceof MeshStandardMaterial) || mesh.skeleton !== anchor.skeleton || !castsTogether(base)) return [];
    const look: CornerLook | null = cornerLookOf(material);
    if (look === null) return [];
    const geometry: BufferGeometry = joinedShape(base);
    const placed: Matrix4 = new Matrix4().multiplyMatrices(fromAnchor, mesh.bindMatrix);
    return [{ mesh, piece: { geometry, material, look, ranges: ranges(geometry), placed: mesh.bindMatrix.equals(anchor.bindMatrix) ? null : placed } }];
  };
  const parts = (): readonly JoinPart[] => {
    const skin: readonly JoinPart[] = bodies.filter(({ mesh }: BodyMesh): boolean => shownWithin(mesh, model)).flatMap((body: BodyMesh): JoinPart[] => partOf(body.mesh, body.baseGeometry, body.skin, (geometry: BufferGeometry): readonly CasterRange[] | null => shownRanges(body, geometry)));
    const clothes: readonly JoinPart[] = [...worn.values()].flat().flatMap((mesh: SkinnedMesh): JoinPart[] => partOf(mesh, mesh.geometry, mesh.material, whole));
    if (clothes.length === 0 && skin.some(painted)) return [];
    return [...skin, ...clothes].toSorted((a: JoinPart, b: JoinPart): number => layerOf(a) - layerOf(b));
  };
  const paint: (() => MeshStandardMaterial) | null = deps.joined;
  const joined: JoinedBody | null = paint === null ? null : createJoinedBody({
    shape(): SkinnedMesh {
      const mesh: SkinnedMesh = drawnOnce(anchor, paint(), shadows === 'pieces');
      deps.made(mesh);
      return mesh;
    },
    seat,
    cache: shapesOf(rig),
    pictures: PICTURES,
    parts,
  });

  const cast = (): void => {
    if (shadows === 'pieces') return;
    const own: BodyMesh[] = bodies.filter((body: BodyMesh): boolean => body.mesh !== deps.cloth && castsTogether(body.baseGeometry) && shownWithin(body.mesh, model));
    const wornCast: SkinnedMesh[] = [...worn.values()].flat().filter((mesh: SkinnedMesh): boolean => !deps.liftsHem(mesh) && castsTogether(mesh.geometry));
    for (const body of own) body.mesh.castShadow = false;
    for (const mesh of wornCast) mesh.castShadow = false;
    if (casting === null) return;
    const key: string = `${[...worn.keys()].join('|')}#${shownParts.join('|')}#${deps.cloth !== null}#${deps.cover()}#${lean}`;
    const pieces: CasterPiece[] = [
      ...own.map((body: BodyMesh): CasterPiece => {
        const geometry: BufferGeometry = neutral(body.mesh, body.baseGeometry);
        return { geometry, bindMatrix: body.mesh.bindMatrix, ranges: shownRanges(body, geometry) };
      }),
      ...wornCast.map((mesh: SkinnedMesh): CasterPiece => ({ geometry: neutral(mesh), bindMatrix: mesh.bindMatrix, ranges: null })),
    ];
    casting.want(key, pieces);
  };
  const apart = (): void => joined?.apart();
  return {
    apart,
    gather(nowWorn: ReadonlyMap<string, readonly SkinnedMesh[]>, nowShown: readonly string[]): void {
      apart();
      worn = nowWorn;
      shownParts = nowShown;
      cast();
      joined?.join();
    },
    step(): void {
      casting?.step();
      joined?.step();
    },
    dispose(): void {
      casting?.dispose();
      joined?.dispose();
    },
  };
}
