import type { Color } from 'three';
import type { SkillDef } from '../../sim/content/types.ts';
import type { AbilityCues } from './ability-cues.ts';
import { novaLook } from './ability-cues.ts';
import type { Strokes } from './effects-strokes.ts';
import type { MendPulses } from './mend-pulse.ts';
import type { Shockwave } from './shockwave.ts';
import { charged } from './shockwave.ts';
import type { BreakerKit } from './water-look.ts';
import { breaker } from './water-look.ts';

export interface NovaBurstKit extends BreakerKit {
  readonly cues: Pick<AbilityCues, 'whirl' | 'gust' | 'gale' | 'blaze'>;
  readonly mends: Pick<MendPulses, 'pulse'>;
  readonly shockwave: Shockwave;
  readonly ring: Strokes['ring'];
  readonly ringTime: number;
  readonly colorOf: (hex: string) => Color;
}

export type NovaBurst = (x: number, z: number, radius: number, skill: SkillDef, landing?: number) => void;

export function createNovaBurst(kit: NovaBurstKit): NovaBurst {
  const { cues } = kit;
  return (x: number, z: number, radius: number, skill: SkillDef, landing?: number): void => {
    const color: Color = kit.colorOf(skill.vfx.color);
    if (skill.vfx.water !== null) {
      breaker(kit, { x, z }, radius, kit.colorOf(skill.vfx.water.foam), color);
      return;
    }
    switch (novaLook(skill.vfx.style)) {
      case 'shockwave':
        kit.shockwave(x, z, radius, color, skill, landing);
        break;
      case 'whirl':
        cues.whirl(x, z, radius, skill.vfx.lightning === null ? color : charged(color));
        break;
      case 'gust':
        cues.gust(x, z, radius, color, skill.vfx.light);
        break;
      case 'gale':
        cues.gale(x, z, radius, color);
        break;
      case 'blaze':
        cues.blaze(x, z, radius, color);
        break;
      case 'mend':
        kit.mends.pulse(x, z, radius, color);
        break;
      case 'ring':
        kit.ring(x, z, radius, color, kit.ringTime);
        break;
      case 'claw':
        break;
    }
  };
}
