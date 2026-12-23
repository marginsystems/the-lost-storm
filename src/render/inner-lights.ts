import type { RigDef } from '../../sim/content/types.ts';
import type { MonsterState } from '../../sim/world/types.ts';
import { stepSpring, type Spring } from '../hud/character-spring.ts';
import { createWounds, type Woundable, type Wounds } from './body-wounds.ts';
import { INNER_LIGHT, stepInnerClock } from './inner-light.ts';
import { bodyLife, windupShare } from './monster-accent.ts';

export const INNER_LIGHTS = {
  flare: 1.3,
  flareSpan: 0.5,
  windup: 1,
  gutter: 0.55,
  quick: 41,
  slow: 17,
} as const;

export type LitMonster = Pick<MonsterState, 'aggro' | 'deadTime' | 'action'> & Woundable;

export interface LitRig {
  readonly def: Pick<RigDef, 'innerLight'>;
  setInnerLight(level: number, wounds?: number): void;
}

interface Lit {
  readonly spring: Spring;
  aware: boolean;
  flare: number;
}

export interface InnerLights {
  step(dt: number): void;
  show(monster: LitMonster, rig: LitRig, dt: number): void;
}

function gutter(monster: LitMonster): number {
  if (monster.alive) return 1;
  return 1 - INNER_LIGHTS.gutter * (0.5 + 0.5 * Math.sin(monster.deadTime * INNER_LIGHTS.quick) * Math.sin(monster.deadTime * INNER_LIGHTS.slow));
}

function firstLight(monster: LitMonster): Lit {
  const level: number = monster.aggro ? INNER_LIGHT.steady : INNER_LIGHT.asleep;
  return { spring: { value: level, velocity: 0, target: level }, aware: monster.aggro, flare: 0 };
}

export function createInnerLights(): InnerLights {
  const known: WeakMap<LitMonster, Lit> = new WeakMap<LitMonster, Lit>();
  const wounds: Wounds = createWounds();
  return {
    step: stepInnerClock,
    show(monster: LitMonster, rig: LitRig, dt: number): void {
      if (rig.def.innerLight === undefined) {
        rig.setInnerLight(bodyLife(monster), wounds.of(monster, dt));
        return;
      }
      const lit: Lit = known.get(monster) ?? firstLight(monster);
      known.set(monster, lit);
      if (monster.aggro && !lit.aware) lit.flare = 1;
      lit.aware = monster.aggro;
      const awake: number = INNER_LIGHT.steady + INNER_LIGHTS.flare * lit.flare + INNER_LIGHTS.windup * windupShare(monster);
      lit.spring.target = (lit.aware || !monster.alive ? awake : INNER_LIGHT.asleep) * bodyLife(monster);
      stepSpring(lit.spring, dt);
      lit.flare = Math.max(0, lit.flare - dt / INNER_LIGHTS.flareSpan);
      rig.setInnerLight(Math.max(0, lit.spring.value) * gutter(monster), wounds.of(monster, dt));
    },
  };
}
