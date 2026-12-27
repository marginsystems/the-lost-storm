import { Color } from 'three';
import type { BufferGeometry } from 'three';
import type { ArmourMaterial } from '../../sim/content/types.ts';
import { ridingCoat } from './riding-coat.ts';
import { mix, Pattern, smooth, type Cut, type Hand, type Mount, type Panel, type Shoulder, type Stitch } from './mantle-pattern.ts';

const IRON = {
  steel: new Color('#313e50'), ridge: new Color('#859099'), silver: new Color('#a9b8bd'),
  black: new Color('#121b26'), brass: new Color('#b47b42'), gold: new Color('#f2cb86'),
  patina: new Color('#49928d'), glass: new Color('#83dce4').multiplyScalar(2.25), flame: new Color('#ff9051').multiplyScalar(2),
  frost: new Color('#dae9ec').multiplyScalar(2.5),
  bosses: 12, diameter: 0.1, size: 0.087, fan: 1.88, arch: 0.123, rows: 18,
} as const;

const DESIGN = {
  cloth: { plates: 1, scale: 0.87, face: IRON.black },
  leather: { plates: 1, scale: 0.94, face: IRON.steel },
  mail: { plates: 2, scale: 0.99, face: IRON.ridge },
  plate: { plates: 3, scale: 1.06, face: IRON.steel },
} as const;

type Shell = (u: number, v: number, raise: number, tone: Color) => Stitch;

function shoulder(cut: Cut, hand: Hand, style: ArmourMaterial, row: number): Shell {
  const s = DESIGN[style];
  const joint: Shoulder = hand === 1 ? cut.left : cut.right;
  const tilt: number = cut.tilt;
  const scale: number = s.scale * cut.scale * (cut.mage ? 0.84 : 1);
  return (u: number, v: number, raise: number, tone: Color): Stitch => {
    const theta: number = (2 * u - 1) * IRON.fan;
    const crest: number = Math.abs(Math.cos(theta * 2.55));
    const point: number = Math.pow(Math.max(0, Math.cos(theta)), 7);
    const span: number = mix(-0.083 + row * 0.068, 0.082 + row * 0.058 + 0.027 * point + 0.015 * crest, v);
    const r: number = (IRON.arch - row * 0.011 - 0.039 * Math.pow(1 - v, 3) - 0.015 * v + 0.008 * crest + raise) * scale;
    const height: number = Math.cos(theta) * r;
    const reach: number = span * scale;
    const x: number = hand * (cut.shoulder + reach * Math.cos(tilt) + height * Math.sin(tilt));
    const y: number = cut.height + height * Math.cos(tilt) - reach * Math.sin(tilt);
    const z: number = cut.depth + r * Math.sin(theta);
    const weight: number = 0.09 + 0.8 * smooth((span + 0.07) / 0.225);
    return { x, y, z, joint: [joint.clavicle, joint.arm, weight], tone };
  };
}

function pauldron(metal: Pattern, cut: Cut, hand: Hand, style: ArmourMaterial): void {
  const f = IRON;
  const s = DESIGN[style];
  const rim: Color = cut.wight ? f.patina : f.brass;
  const edge: Color = cut.wight ? f.silver : f.gold;
  const count: number = style === 'cloth' && hand < 0 ? 0 : s.plates;
  for (let row: number = 0; row < count; row += 1) {
    const shell: Shell = shoulder(cut, hand, style, row);
    metal.panel(f.rows, 7, (u: number, v: number): Stitch => shell(u, v, 0, s.face.clone().lerp(f.black, 0.67 * (1 - v))));
    metal.panel(f.rows, 3, (u: number, v: number): Stitch => shell(u, 1 - v * 0.075, v === 0 ? -0.012 : 0.003, v > 0.5 ? edge : rim));
    metal.panel(f.rows, 1, (u: number, v: number): Stitch => shell(u, 0.82 + v * 0.019, 0.003, f.silver));
    if (row !== 0) continue;
    for (const stem of [-2, -1, 0, 1, 2]) {
      metal.panel(4, 8, (u: number, v: number): Stitch => {
        const tooth: number = 1 - Math.abs(2 * u - 1);
        const taper: number = Math.sin(Math.PI * v);
        const width: number = (0.017 + 0.029 * taper) * (stem === 0 ? 1 : 0.75);
        const fin: number = stem === 0 ? 0.051 : 0.027;
        const arch: number = fin * tooth * taper * (cut.mage ? 1.19 : 1);
        return shell(0.5 + stem * (0.161 + v * 0.043) + width * (2 * u - 1), 0.08 + v * 0.88, arch + 0.003, tooth === 1 ? edge : tooth > 0 ? f.ridge : f.black);
      });
    }
  }
}

function harness(metal: Pattern, cut: Cut, hand: Hand, front: Hand): void {
  const f = IRON;
  const rail = (u: number, v: number): Stitch => {
    const across: number = 2 * u - 1;
    const outer: number = Math.abs(across);
    const x: number = hand * cut.width * (v * 0.88 + 0.12 + across * 0.098);
    const y: number = cut.neck + cut.scale * (-0.119 + (front === 1 ? 0.112 : 0.129) * v - across * 0.017 + 0.021 * Math.sin(v * Math.PI));
    const distance: number = front === 1 ? (cut.mage ? 0.213 : 0.174) - (cut.mage ? 0.156 : 0.092) * v * v : 0.152 - 0.05 * v * v;
    const z: number = cut.centre + front * cut.scale * (distance + 0.007 * (1 - outer));
    const tone: Color = outer > 0.7 ? f.gold : outer < 0.25 ? f.brass : f.black;
    return { x, y, z, joint: [cut.ribs, cut.ribs, 0], tone };
  };
  metal.panel(8, 10, rail);
}

function reliquary(metal: Pattern, cut: Cut, side: Hand): void {
  const f = IRON;
  const front: boolean = side > 0;
  const size: number = (front ? f.diameter * 0.5 : f.size) * cut.scale;
  const jewel: Color = cut.wight || !front ? f.glass : f.flame;
  const joint: Mount = [cut.ribs, cut.ribs, 0];
  const place = (x: number, y: number, raise: number, tone: Color): Stitch => ({
    x: x * size,
    y: cut.neck - 0.123 * cut.scale + y * size,
    z: cut.centre + side * ((front ? (cut.mage ? 0.211 : 0.177) : 0.164) * cut.scale + size * raise),
    tone, joint,
  });
  const ring = (radius: number, width: number, depth: number, tone: Color): void => {
    metal.panel(36, 4, (u: number, v: number): Stitch => {
      const angle: number = Math.PI * 2 * u;
      const r: number = radius - v * width;
      const bevel: number = Math.sin(Math.PI * v);
      return place(Math.sin(angle) * r, Math.cos(angle) * r, depth + 0.07 * bevel, tone.clone().lerp(f.black, 0.61 * (1 - bevel)));
    });
  };
  metal.panel(36, 4, (u: number, v: number): Stitch => {
    const angle: number = Math.PI * 2 * u;
    const r: number = mix(0.98, 0.75, v);
    return place(Math.sin(angle) * r, Math.cos(angle) * r, -v * 0.59, v === 0 ? f.brass : f.steel);
  });
  ring(1, 0.99, -0.045, f.black);
  ring(1, 0.16, 0.013, cut.wight ? f.patina : f.brass);
  ring(0.78, 0.056, 0.04, f.gold);
  ring(0.46, 0.09, 0.086, f.silver);
  const spoke = (angle: number, inner: number, length: number, width: number, base: number, tone: Color): Panel => (u: number, v: number): Stitch => {
    const along: number = mix(inner, length, v);
    const across: number = (2 * u - 1) * width * (1 - Math.abs(2 * v - 1) * 0.97);
    const depth: number = base + Math.sin(u * Math.PI) * width;
    return place(Math.sin(angle) * along + Math.cos(angle) * across, Math.cos(angle) * along - Math.sin(angle) * across, depth, u === 0.5 ? tone : tone.clone().multiplyScalar(0.42));
  };
  for (let i: number = 0; i < f.bosses; i += 1) {
    const angle: number = Math.PI * 2 * i / f.bosses;
    const cross: boolean = i % 3 === 0;
    const length: number = i === f.bosses / 2 ? 1.73 : cross ? 1.12 : 0.98;
    metal.panel(2, 2, spoke(angle, cross ? 0.11 : 0.61, length, cross ? 0.132 : 0.064, 0.104, cross ? f.gold : f.silver));
  }
  metal.panel(2, 2, spoke(0, -0.52, 0.52, 0.29, 0.174, jewel));
  metal.panel(2, 2, spoke(0, -0.22, 0.27, 0.077, 0.43, f.frost));
}

export function vesperArmour(cut: Cut, style: ArmourMaterial, long: boolean): BufferGeometry {
  const metal: Pattern = new Pattern();
  for (const hand of [-1, 1] as const) {
    pauldron(metal, cut, hand, style);
    harness(metal, cut, hand, 1);
    if (!cut.mage) harness(metal, cut, hand, -1);
    if (hand > 0 || !cut.mage) reliquary(metal, cut, hand);
  }
  if (long) ridingCoat(cut, metal);
  return metal.finish(false);
}
