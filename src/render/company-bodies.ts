import type { Object3D } from 'three';
import type { SummonDelivery } from '../../sim/content/minion-types.ts';
import type { SkillDef } from '../../sim/content/types.ts';
import type { MinionState } from '../../sim/world/minion-types.ts';
import type { World } from '../../sim/world/types.ts';
import { companyLook, minionRig } from './company-wear.ts';
import type { ActorView } from './actor-view.ts';
import type { MinionFigure } from './minion-body.ts';
import { workPaced, type FramePacer } from './paced-work.ts';

const COMPANY_BODIES = { retryFrames: 30 } as const;

export type BodyWarmer = (roots: readonly Object3D[]) => Promise<void>;

export interface CompanyBody {
  readonly view: Pick<ActorView, 'face' | 'dispose'> & { readonly rig: { readonly def: { readonly id: string }; readonly root: Object3D; setOpacity(opacity: number): void } };
  dressed: boolean;
}

interface Waiting<Body> {
  readonly figure: MinionFigure;
  readonly body: Body;
  look: string;
}

export interface CompanyBodies<Body> {
  prepare(world: World): Promise<Object3D[]>;
  watch(world: World): void;
  take(world: World, minion: MinionState): Body | null;
  changed(): void;
}

export interface CompanyBodiesDeps<Body> {
  readonly make: (world: World, figure: MinionFigure) => Body | null;
  readonly dress: (world: World, figure: MinionFigure, body: Body) => boolean;
  readonly pacer: FramePacer;
  readonly warm: BodyWarmer | null;
  readonly warn: (text: string) => void;
}

export function companyOnBar(world: World): MinionFigure[] {
  const summons: SummonDelivery[] = world.player.skills.flatMap((skill: SkillDef | null): SummonDelivery[] => (skill?.delivery.type === 'summon' && skill.delivery.companyHome !== undefined ? [skill.delivery] : []));
  const [call]: readonly SummonDelivery[] = summons;
  const def = call === undefined ? undefined : world.content.minions.get(call.minion);
  if (call?.companyHome === undefined || def === undefined) return [];
  const { companyHome } = call;
  return Array.from({ length: Math.max(1, Math.round(call.count)) }, (_: unknown, member: number): MinionFigure => ({ def, ownerId: world.player.id, companyHome, member, facing: 0 }));
}

function ownCompany(world: World, minion: MinionFigure): boolean {
  return minion.companyHome !== undefined && minion.ownerId === world.player.id;
}

export function createCompanyBodies<Body extends CompanyBody>({ make, dress, pacer, warm, warn }: CompanyBodiesDeps<Body>): CompanyBodies<Body> {
  const kept: Map<number, Waiting<Body>> = new Map<number, Waiting<Body>>();
  let building: Promise<Object3D[]> | null = null;
  let restFrames: number = 0;
  let checkLooks: boolean = false;

  const discard = ({ figure, body }: Waiting<Body>): void => {
    body.view.dispose();
    kept.delete(figure.member);
  };
  const suits = (world: World, { figure, body }: Waiting<Body>, asked: MinionFigure): boolean => figure.def === asked.def && figure.companyHome === asked.companyHome && body.view.rig.def.id === minionRig(world.content, world, asked);
  const missing = (world: World, wanted: readonly MinionFigure[]): readonly MinionFigure[] =>
    wanted.filter((figure: MinionFigure): boolean => {
      const waiting: Waiting<Body> | undefined = kept.get(figure.member);
      return waiting === undefined || !suits(world, waiting, figure);
    });
  const build = async (world: World): Promise<Object3D[]> => {
    const wanted: readonly MinionFigure[] = companyOnBar(world);
    for (const waiting of kept.values()) if (!wanted.some((figure: MinionFigure): boolean => figure.member === waiting.figure.member && suits(world, waiting, figure))) discard(waiting);
    const made: Object3D[] = [];
    const add = (figure: MinionFigure): void => {
      if (kept.has(figure.member)) return;
      const body: Body | null = make(world, figure);
      if (body === null) return;
      body.view.rig.setOpacity(figure.def.look.opacity);
      kept.set(figure.member, { figure, body, look: companyLook(world, figure) });
      made.push(body.view.rig.root);
    };
    await workPaced(missing(world, wanted), add, pacer, 0);
    return made;
  };
  const start = (world: World): Promise<Object3D[]> => {
    building ??= build(world).finally((): void => {
      restFrames = missing(world, companyOnBar(world)).length === 0 ? 0 : COMPANY_BODIES.retryFrames;
      building = null;
    });
    return building;
  };
  const warmed = async (roots: Promise<readonly Object3D[]>): Promise<void> => {
    const ready: readonly Object3D[] = await roots;
    if (warm !== null && ready.length > 0) await warm(ready);
  };
  const behind = (roots: Promise<readonly Object3D[]>): void => {
    warmed(roots).catch((error: unknown): void => {
      warn(`Preparing the Echoes failed: ${String(error)}`);
    });
  };
  const redress = (world: World): void => {
    if (checkLooks) {
      checkLooks = false;
      for (const waiting of kept.values()) if (companyLook(world, waiting.figure) !== waiting.look) waiting.body.dressed = false;
    }
    for (const waiting of kept.values()) {
      if (waiting.body.dressed || !dress(world, waiting.figure, waiting.body)) continue;
      waiting.body.dressed = true;
      waiting.look = companyLook(world, waiting.figure);
      behind(Promise.resolve([waiting.body.view.rig.root]));
      return;
    }
  };

  return {
    async prepare(world: World): Promise<Object3D[]> {
      if (building !== null) await building;
      await start(world);
      return [...kept.values()].map((waiting: Waiting<Body>): Object3D => waiting.body.view.rig.root);
    },
    watch(world: World): void {
      const wanted: readonly MinionFigure[] = companyOnBar(world);
      restFrames = Math.max(0, restFrames - 1);
      if (building !== null) return;
      const spare: Waiting<Body> | undefined = kept.size === 0 ? undefined : [...kept.values()].find((waiting: Waiting<Body>): boolean => !wanted.some((figure: MinionFigure): boolean => figure.member === waiting.figure.member));
      if (spare !== undefined) discard(spare);
      if (wanted.length === 0) return;
      redress(world);
      if (missing(world, wanted).length === 0 || restFrames > 0 || world.minions.some((minion: MinionState): boolean => ownCompany(world, minion))) return;
      behind(start(world));
    },
    take(world: World, minion: MinionState): Body | null {
      const waiting: Waiting<Body> | undefined = ownCompany(world, minion) ? kept.get(minion.member) : undefined;
      if (waiting === undefined) return null;
      if (!suits(world, waiting, minion)) {
        discard(waiting);
        return null;
      }
      kept.delete(minion.member);
      waiting.body.view.face(minion.facing);
      return waiting.body;
    },
    changed(): void {
      checkLooks = true;
    },
  };
}
