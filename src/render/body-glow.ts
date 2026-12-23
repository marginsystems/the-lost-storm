import { Color } from 'three';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import type { Spring } from '../hud/character-spring.ts';
import { springTo, stepSpring } from '../hud/character-spring.ts';
import type { Blow } from './body-recoil.ts';
import type { RigInstance } from './character-loader.ts';
import { FLIGHT } from './flight-body.ts';
import { hitCompression } from './motion-blend.ts';

const GLOW = {
  flashDecay: 9,
  hoverGlow: 1,
  heldGlow: 0.42,
  heldPulse: 0.35,
  heldPulseRate: 5.2,
  heldTint: 0xa9bfdc,
} as const;

export type BlowSide = Pick<Blow, 'x' | 'z' | 'pulled'>;

export interface BodyGlow {
  hit(color: Color, strength: number, blow?: BlowSide | null): void;
  hover(on: boolean): void;
  unpunch(): void;
  step(dt: number, held: boolean, wallDt?: number): number;
  paint(dt: number, dead: boolean, heat: number): void;
}

export function createBodyGlow(rig: Pick<RigInstance, 'setFlash' | 'setHover'>, hoverTint: number): BodyGlow {
  let flash: number = 0;
  let from: ReadonlyVec2 | null = null;
  let punch: number = 0;
  let punchAge: number = Infinity;
  let hover: boolean = false;
  const hoverLevel: Spring = { value: 0, velocity: 0, target: 0 };
  const heldLevel: Spring = { value: 0, velocity: 0, target: 0 };
  let heldClock: number = 0;
  const flashColor: Color = new Color(0xffffff);
  const heldColor: Color = new Color(GLOW.heldTint);
  const fireColor: Color = new Color(FLIGHT.fire);
  const glowColor: Color = new Color();
  const hoverColor: Color = new Color(hoverTint);
  return {
    hit(color: Color, strength: number, blow: BlowSide | null = null): void {
      flashColor.copy(color);
      const side: number = blow?.pulled === true ? 1 : -1;
      from = blow === null ? null : { x: blow.x * side, z: blow.z * side };
      flash = Math.max(flash, strength);
      if (strength > 0) {
        punch = Math.min(1, strength);
        punchAge = 0;
      }
    },
    hover(on: boolean): void {
      hover = on;
    },
    unpunch(): void {
      punchAge = Infinity;
    },
    step(dt: number, held: boolean, wallDt: number = dt): number {
      springTo(heldLevel, held ? 1 : 0);
      stepSpring(heldLevel, dt);
      heldClock = heldLevel.value > 0 ? heldClock + dt : 0;
      flash = Math.max(0, flash - GLOW.flashDecay * wallDt);
      punchAge += dt;
      return punch * hitCompression(punchAge);
    },
    paint(dt: number, dead: boolean, heat: number): void {
      springTo(hoverLevel, hover && !dead ? GLOW.hoverGlow : 0);
      stepSpring(hoverLevel, dt);
      const cool: number = Math.max(0, heldLevel.value) * GLOW.heldGlow * (1 - GLOW.heldPulse * (0.5 - 0.5 * Math.cos(heldClock * GLOW.heldPulseRate)));
      glowColor.copy(flashColor).lerp(heldColor, flash + cool > 0 ? cool / (flash + cool) : 0);
      glowColor.lerp(fireColor, flash + cool + heat > 0 ? heat / (flash + cool + heat) : 0);
      rig.setFlash(glowColor, Math.max(flash, cool, heat), flash >= cool && flash >= heat ? from : null);
      rig.setHover(hoverColor, Math.max(0, hoverLevel.value));
    },
  };
}
