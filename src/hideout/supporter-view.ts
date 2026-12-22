import type { Scene } from 'three';
import { gestureOf } from '../../sim/content/gestures.ts';
import { SUPPORTER_PERKS } from '../../sim/content/supporter.ts';
import type { SupporterTier } from '../../sim/content/supporter.ts';
import type { LiveEvent } from '../backend/live.ts';
import type { LiveAct } from '../backend/live-protocol.ts';
import type { Others } from '../render/others.ts';
import type { ParticleSystem } from '../render/particles.ts';
import type { PortalLook } from '../render/portal-look.ts';
import { PORTAL_LOOKS } from '../render/portal-look.ts';
import type { StormCalls } from '../render/storm-call.ts';
import { createStormCalls } from '../render/storm-call.ts';
import type { AuraBearer, SupporterAuras } from '../render/supporter-aura.ts';
import { createSupporterAuras } from '../render/supporter-aura.ts';
import type { SupporterMarks } from './supporter-marks.ts';
import { createSupporterMarks } from './supporter-marks.ts';

const OWN_ID: string = 'own';

export interface OwnFigure {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly act: LiveAct | null;
}

export interface SupporterViewDeps {
  readonly scene: Scene;
  readonly particles: ParticleSystem;
  readonly reducedMotion: () => boolean;
  readonly dressPortal: (look: PortalLook) => void;
}

export interface SupporterView {
  handle(event: LiveEvent): void;
  tier(): SupporterTier | null;
  portalOf(id: string): PortalLook;
  arrived(x: number, z: number): void;
  frame(dt: number, own: OwnFigure | null, others: Pick<Others, 'present' | 'groundOf' | 'performing'>, floorAt: (x: number, z: number) => number): void;
  clear(): void;
}

export function callsStorm(act: LiveAct | null, seen: LiveAct | null): boolean {
  return act !== null && gestureOf(act.id)?.effect === 'storm_call' && !(seen?.id === act.id && seen.at === act.at);
}

export function createSupporterView(deps: SupporterViewDeps): SupporterView {
  const marks: SupporterMarks = createSupporterMarks();
  const auras: SupporterAuras = createSupporterAuras(deps.scene);
  const calls: StormCalls = createStormCalls(deps);
  const seen: Map<string, LiveAct> = new Map<string, LiveAct>();

  const heed = (id: string, act: LiveAct | null, x: number, z: number): void => {
    if (callsStorm(act, seen.get(id) ?? null)) calls.call(x, z);
    if (act === null) seen.delete(id);
    else seen.set(id, act);
  };

  return {
    handle(event: LiveEvent): void {
      marks.handle(event);
      if (event.type === 'supporter') deps.dressPortal(marks.owns(SUPPORTER_PERKS.portal) ? PORTAL_LOOKS.storm : PORTAL_LOOKS.plain);
    },
    tier: (): SupporterTier | null => marks.own()?.tier ?? null,
    portalOf: (id: string): PortalLook => (marks.reaches(id, SUPPORTER_PERKS.portal) ? PORTAL_LOOKS.storm : PORTAL_LOOKS.plain),
    arrived: (x: number, z: number): void => calls.call(x, z, 0),
    frame(dt: number, own: OwnFigure | null, others: Pick<Others, 'present' | 'groundOf' | 'performing'>, floorAt: (x: number, z: number) => number): void {
      const bearers: AuraBearer[] = [];
      if (own !== null) {
        heed(OWN_ID, own.act, own.x, own.z);
        if (marks.owns(SUPPORTER_PERKS.aura)) bearers.push({ id: OWN_ID, x: own.x, y: own.y, z: own.z });
      }
      for (const id of others.present()) {
        const ground: { readonly x: number; readonly z: number } | null = others.groundOf(id);
        if (ground === null) continue;
        heed(id, others.performing(id), ground.x, ground.z);
        if (marks.reaches(id, SUPPORTER_PERKS.aura)) bearers.push({ id, x: ground.x, y: floorAt(ground.x, ground.z), z: ground.z });
      }
      auras.update(dt, bearers, deps.reducedMotion());
      calls.step(dt);
    },
    clear(): void {
      auras.clear();
      calls.clear();
      seen.clear();
    },
  };
}
