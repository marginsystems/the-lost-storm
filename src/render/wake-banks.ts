import { WAKE_ARCH } from '../opening/wake-reveal.ts';
import { filledShader } from './glsl.ts';

const LEAN: number = Math.hypot(WAKE_ARCH.offsetX, WAKE_ARCH.offsetZ);

export const WAKE_BANKS = {
  warp: { scale: 0.16, reach: 4.5 },
  billow: { scale: 0.13, driftX: 0.03, driftZ: 0.019, climb: 0.03, soft: 0.12 },
  wisp: { face: 1.3, crest: 0.8, middle: 0.44 },
  arch: { x: WAKE_ARCH.offsetX / LEAN, z: WAKE_ARCH.offsetZ / LEAN, spread: 0.9, dim: 0.42 },
  slope: { step: 0.12, gain: 3.2, level: 0.45 },
  crest: { from: 0.2, to: 0.52 },
  light: { base: 0.1, crest: 0.38, face: 0.55 },
  body: { from: 3.5, to: 9, colour: 0.92, density: 0.8, thin: 0.55, thick: 0.75, hollow: 0.5 },
} as const;

const SHAPE: string = `
uniform vec3 uBankCrest;
float bankFold(float n) { return 1.0 - sqrt((n * 2.0 - 1.0) * (n * 2.0 - 1.0) + $billow.soft$); }
float bankBillow(vec2 p) {
  return bankFold(voidNoise(p)) * 0.5 + bankFold(voidNoise(mat2(1.6, 1.2, -1.2, 1.6) * p)) * 0.25;
}
float bankFine(vec2 p) {
  return bankFold(voidNoise(mat2(1.12, 3.84, -3.84, 1.12) * p)) * 0.125;
}
`;

const LIT: string = `
  if (uWakeAir > 0.0) {
    vec2 bankWarp = voidPair(q * $warp.scale$) - 0.5;
    vec2 bankAt = (q + bankWarp * $warp.reach$) * $billow.scale$ + vec2(uTime * $billow.driftX$ + uHeight * $billow.climb$, uTime * $billow.driftZ$);
    vec2 bankWay = vec2($arch.x$, $arch.z$);
    float bankBroad = bankBillow(bankAt);
    float bankMass = bankBroad + bankFine(bankAt);
    float bankWisp = fray - $wisp.middle$;
    float bankFace = clamp($slope.level$ + (bankBroad - bankBillow(bankAt + bankWay * $slope.step$)) * $slope.gain$ + bankWisp * $wisp.face$, 0.0, 1.0);
    float bankCrest = smoothstep($crest.from$, $crest.to$, bankMass + bankWisp * $wisp.crest$);
    float bankSide = mix($arch.dim$, 1.0, smoothstep(-$arch.spread$, $arch.spread$, dot(rel, bankWay) / max(away, 0.001)));
    float bankLit = clamp($light.base$ + bankCrest * $light.crest$ + bankFace * $light.face$, 0.0, 1.0) * bankSide;
    float bankFar = smoothstep($body.from$, $body.to$, away) * uWakeAir;
    color = mix(color, mix(uDeep * $body.hollow$, mix(uMist, uBankCrest, bankCrest * bankSide), bankLit), bankFar * $body.colour$);
    density = mix(density, clamp(density * ($body.thin$ + bankCrest * $body.thick$), 0.0, 1.0), bankFar * $body.density$);
  }
`;

export const WAKE_BANKS_SHAPE: string = filledShader(SHAPE, WAKE_BANKS);
export const WAKE_BANKS_LIT: string = filledShader(LIT, WAKE_BANKS);
