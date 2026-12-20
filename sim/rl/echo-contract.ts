import type { Technique } from '../world/company-combat.ts';
import type { ShadeNet } from './shade-net.ts';

export const ECHO_POLICY = {
  version: 2,
  heads: ['ash', 'pip', 'vesper', 'rook'],
  fields: ['reach', 'interval', 'windup', 'arc', 'force', 'projectile', 'gap', 'margin', 'clear', 'cooldown', 'attack', 'move', 'life', 'heroThreat', 'casting', 'flank', 'extraHits', 'claimed', 'space', 'heroDistance', 'held'],
  range: 10,
  circle: 180,
  threat: 6,
  separation: 2,
  neighbours: 3,
} as const;

export function echoFingerprint(): string {
  const layout = JSON.stringify(ECHO_POLICY);
  let hash = 0x811c9dc5;
  for (let i = 0; i < layout.length; i += 1) hash = Math.imul(hash ^ layout.charCodeAt(i), 0x01000193) >>> 0;
  return hash.toString(16).padStart(8, '0');
}

export function echoNetFits(net: ShadeNet): boolean {
  return net.fingerprint === echoFingerprint() && net.layers[0]?.inputs === ECHO_POLICY.fields.length && net.layers.at(-1)?.outputs === ECHO_POLICY.heads.length;
}

export interface EchoOption {
  readonly style: Technique;
  readonly gap: number;
  readonly clear: boolean;
  readonly cooldown: number;
  readonly attack: boolean;
  readonly move: boolean;
  readonly life: number;
  readonly heroThreat: number;
  readonly casting: boolean;
  readonly flank: number;
  readonly extraHits: number;
  readonly claimed: number;
  readonly space: number;
  readonly heroDistance: number;
  readonly held: boolean;
}

export function echoInput(o: EchoOption): Float32Array {
  const s = o.style;
  const scale = ECHO_POLICY.range;
  return Float32Array.of(s.reach / scale, s.every, s.windup, s.arc / ECHO_POLICY.circle, s.force, Number(s.missile !== undefined),
    o.gap / scale, (s.reach - o.gap) / scale, Number(o.clear), o.cooldown, Number(o.attack), Number(o.move), o.life,
    o.heroThreat, Number(o.casting), o.flank, o.extraHits / ECHO_POLICY.neighbours, o.claimed / ECHO_POLICY.neighbours,
    o.space, o.heroDistance / scale, Number(o.held));
}
