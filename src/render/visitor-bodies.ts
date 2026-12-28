import { Object3D } from 'three';
import type { Content } from '../../sim/content/types.ts';
import type { Worn } from '../backend/live-protocol.ts';
import type { GearCompiler } from './gear-ready.ts';
import { gearCompiler } from './gear-ready.ts';
import type { Dressed } from './others-rigs.ts';
import { dressedFor } from './others-rigs.ts';
import type { FramePacer, GpuWork } from './paced-work.ts';
import { browserPacer, gpuPaced } from './paced-work.ts';
import type { AheadStage } from './shaders-ahead.ts';

export const VISITOR_BODIES = {
  linksAtOnce: 2,
  stepsPerFrame: 6,
} as const;

export type BodyPreparer = (root: Object3D, wanted: () => boolean) => Promise<void>;

export interface Visitor {
  readonly id: string;
  readonly hero: string | null;
  readonly worn: Worn;
}

export interface VisitorBody {
  readonly key: string;
  readonly view: { readonly rig: { readonly root: Object3D } };
}

export interface VisitorBodies<Who, Body> {
  next(visitor: Who, shown: string | null, frame?: number): Body | null;
  leave(id: string): void;
}

export interface Wardrobe<Rig> {
  ready(dressed: Dressed): Rig | null;
  request(dressed: Dressed): void;
}

export interface VisitorBodiesDeps<Who, Rig, Body> {
  readonly content: Content;
  readonly rigs: Wardrobe<Rig>;
  readonly rigLoaded: (rig: string) => boolean;
  readonly make: (visitor: Who, dressed: Dressed, loaded: Rig) => Body;
  readonly discard: (body: Body) => void;
  readonly prepare: BodyPreparer | null;
  readonly warn: (text: string) => void;
}

interface Waiting<Body> {
  readonly body: Body;
  ready: boolean;
  wanted: boolean;
}

interface Outfit {
  readonly hero: string | null;
  readonly worn: Worn;
  readonly dressed: Dressed;
}

export interface BodyStage extends AheadStage {
  readonly gpu: GpuWork;
}

function visitorPacer(frames: FramePacer, gpu: GpuWork): FramePacer {
  let upcoming: Promise<void> | null = null;
  let steps: number = 0;
  const now = (): number => frames.now();
  const advance = (): Promise<void> => {
    upcoming ??= frames.next().finally((): void => {
      upcoming = null;
      steps = 0;
    });
    return upcoming;
  };
  const paced: FramePacer = gpuPaced({ now, next: advance }, gpu);
  const take = async (): Promise<void> => {
    if (steps < VISITOR_BODIES.stepsPerFrame) {
      steps += 1;
      return;
    }
    await advance();
    await take();
  };
  return {
    now,
    async next(): Promise<void> {
      await paced.next();
      await take();
    },
  };
}

export function bodyPreparer(stage: BodyStage, frames: FramePacer = browserPacer()): BodyPreparer {
  const pacer: FramePacer = visitorPacer(frames, stage.gpu);
  const compile: GearCompiler = gearCompiler(stage, stage.camera, stage.scene, { build: pacer, draw: pacer, links: VISITOR_BODIES.linksAtOnce });
  const nothingKnown: Object3D = new Object3D();
  return (root: Object3D, wanted: () => boolean): Promise<void> => compile(root, nothingKnown, wanted);
}

export function createVisitorBodies<Who extends Visitor, Rig, Body extends VisitorBody>({ content, rigs, rigLoaded, make, discard, prepare, warn }: VisitorBodiesDeps<Who, Rig, Body>): VisitorBodies<Who, Body> {
  const waiting: Map<string, Waiting<Body>> = new Map<string, Waiting<Body>>();
  const outfits: WeakMap<Who, Outfit> = new WeakMap<Who, Outfit>();
  let lastFit: number | undefined;

  const outfit = (visitor: Who): Dressed => {
    const { hero, worn } = visitor;
    const saved: Outfit | undefined = outfits.get(visitor);
    if (saved?.hero === hero && saved.worn === worn) return saved.dressed;
    const dressed: Dressed = dressedFor(content, hero, worn);
    outfits.set(visitor, { hero, worn, dressed });
    return dressed;
  };

  const leave = (id: string): void => {
    const kept: Waiting<Body> | undefined = waiting.get(id);
    if (kept === undefined) return;
    kept.wanted = false;
    waiting.delete(id);
    discard(kept.body);
  };

  const begin = async (id: string, body: Body, ready: BodyPreparer): Promise<void> => {
    const fresh: Waiting<Body> = { body, ready: false, wanted: true };
    waiting.set(id, fresh);
    try {
      await ready(body.view.rig.root, (): boolean => fresh.wanted);
    } catch (error: unknown) {
      warn(`Preparing a visitor failed: ${String(error)}`);
    }
    fresh.ready = true;
  };

  const fitted = (visitor: Who, dressed: Dressed, frame: number | undefined): Body | null => {
    const kept: Waiting<Body> | undefined = waiting.get(visitor.id);
    if (kept?.body.key === dressed.key) {
      if (!kept.ready) return null;
      waiting.delete(visitor.id);
      return kept.body;
    }
    const loaded: Rig | null = rigs.ready(dressed);
    if (loaded === null) {
      rigs.request(dressed);
      return null;
    }
    leave(visitor.id);
    if (frame !== undefined && lastFit === frame) return null;
    lastFit = frame;
    const body: Body = make(visitor, dressed, loaded);
    if (prepare === null) return body;
    void begin(visitor.id, body, prepare);
    return null;
  };

  return {
    next(visitor: Who, shown: string | null, frame?: number): Body | null {
      const dressed: Dressed = outfit(visitor);
      if (shown === dressed.key) {
        leave(visitor.id);
        return null;
      }
      const whole: Body | null = fitted(visitor, dressed, frame);
      if (whole !== null || shown !== null || rigs.ready(dressed) !== null || !rigLoaded(dressed.rig)) return whole;
      const plain: Dressed = dressedFor(content, visitor.hero, {});
      return plain.key === dressed.key ? null : fitted(visitor, plain, frame);
    },
    leave,
  };
}
