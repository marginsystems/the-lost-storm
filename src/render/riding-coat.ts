import { Color } from 'three';
import type { MeshStandardMaterial } from 'three';
import type { WearableDef } from '../../sim/content/types.ts';
import { mix, smooth, type Pattern, type Cut, type Hand, type Mount, type Stitch } from './mantle-pattern.ts';

const CLOTH = {
  ash: new Color('#515765'), sleeve: new Color('#4d545e'), trouser: new Color('#5e606b'), steel: new Color('#6a7482'),
  midnight: new Color('#1a202c'), fold: new Color('#30374a'), lining: new Color('#572b30'), seam: new Color('#92663b'),
  belt: new Color('#402f2c'), rim: new Color('#c09255'), buckle: new Color('#e6c480'), enamel: new Color('#437782'),
  beltWidth: 0.054, leaves: 20, pleats: 5,
} as const;

const SIZE = {
  man: { belt: 1.136, top: 1.241, radius: 0.157, chest: 0.154, rear: 0.131, front: 0.131, hip: 0.201, hem: 0.6 },
  woman: { belt: 1.127, top: 1.242, radius: 0.143, chest: 0.151, rear: 0.119, front: 0.141, hip: 0.21, hem: 0.61 },
  mage: { belt: 0.918, top: 1.062, radius: 0.132, chest: 0.104, rear: 0.095, front: 0.113, hip: 0.165, hem: 0.49 },
} as const;

export function darkenFieldGear(material: MeshStandardMaterial, def: WearableDef): void {
  const c = CLOTH;
  const name: string = material.name;
  if (def.id === 'mage_boots' && name === 'skin') {
    material.name = 'riding_hose';
    material.color.copy(c.fold);
    material.roughness = 0.78;
  } else if (name === 'MI_Ranger' || name === 'MI_Peasant' || material.userData['fieldCloth'] === true) {
    material.color.multiply(def.region === 'legs' ? c.trouser : c.sleeve);
  } else if (name === 'lining' || (name === 'outfit' && def.model === 'models/wear/mage/default.glb')) {
    material.color.multiply(c.ash);
  } else if (name === 'forge_steel' || name === 'Scene_-_Root' || name === 'steel' || name === 'plate') {
    material.color.multiply(c.steel);
  }
}

function waist(cut: Cut, coat: Pattern): void {
  const f = CLOTH;
  const s = cut.mage ? SIZE.mage : cut.wight && cut.scale < 1 ? SIZE.woman : SIZE.man;
  const shell = (a: number, v: number, depth: number, tone: Color): Stitch => {
    const front: number = Math.cos(a);
    const waistline: number = mix(s.belt, s.top, v) - 0.021 * (1 - v) * Math.pow(front, 6);
    const inset: number = Math.sin(Math.PI * v) * (cut.mage ? 0.32 : 1);
    const r: number = mix(s.radius, s.chest, v) + depth - inset * 0.014;
    const z: number = (front > 0 ? s.front : s.rear) - 0.012 * inset + depth;
    const joint: Mount = [cut.waist, cut.ribs, smooth(v) * 0.33];
    return { x: Math.sin(a) * r, y: waistline, z: front * z, tone, joint };
  };
  coat.panel(48, 8, (u: number, v: number): Stitch => {
    const a: number = Math.PI * 2 * u;
    const rib: number = Math.pow(0.5 + 0.5 * Math.cos(a * 12), 3);
    const tone: Color = f.midnight.clone().lerp(f.fold, rib);
    return shell(a, v, 0.004 * rib, v === 1 ? f.seam : tone);
  });
  for (const sign of [-1, 1]) {
    for (const x of [0.18, 0.64, 1.19]) {
      coat.panel(2, 6, (u: number, v: number): Stitch => shell(sign * (x * (1 + 0.32 * v) + 0.039 * (u - 0.5)), v, 0.006, u === 0.5 ? f.rim : f.belt));
    }
  }
  coat.panel(48, 8, (u: number, v: number): Stitch => {
    const p: Stitch = shell(u * Math.PI * 2, 0, 0.012, v === 0 || v === 1 ? f.seam : f.belt);
    return { ...p, y: p.y + f.beltWidth * (v - 0.5) };
  });
  coat.panel(8, 8, (u: number, v: number): Stitch => {
    const p: Stitch = shell(0, 0, 0.018, f.rim);
    const distance: number = Math.max(Math.abs(2 * u - 1), Math.abs(2 * v - 1));
    const tone: Color = distance === 1 ? f.buckle : distance <= 0.25 ? f.enamel : f.midnight;
    return { ...p, x: (u - v) * 0.047, y: p.y + (u + v - 1) * 0.045, z: p.z + 0.009 * (1 - distance), tone };
  });
}

function flap(cut: Cut, hand: Hand, coat: Pattern): void {
  const f = CLOTH;
  const s = cut.mage ? SIZE.mage : cut.wight && cut.scale < 1 ? SIZE.woman : SIZE.man;
  const thigh: number = hand === 1 ? cut.left.thigh : cut.right.thigh;
  const point = (u: number, v: number, depth: number, dye?: Color): Stitch => {
    const a: number = mix(0.025 + Math.pow(v, 1.3) * 0.49, 2.87, u);
    const front: number = Math.cos(a);
    const open: number = smooth(v * 3.6);
    const fold: number = 0.5 - 0.5 * Math.cos(u * Math.PI * 2 * f.pleats - 0.7 * v);
    const bevel: number = 0.018 * fold * v;
    const x: number = Math.sin(a) * (mix(s.radius, s.hip, open) + v * v * 0.077 + bevel + depth);
    const fluted: number = Math.abs(Math.sin(Math.PI * f.pleats * u));
    const length: number = s.hem + 0.18 * Math.pow(1 - u, 5) - 0.113 * u - 0.053 * fluted;
    const y: number = mix(s.belt - 0.021 * Math.pow(front, 6), length, v);
    const z: number = front * ((front > 0 ? s.front : s.rear) + open * (front > 0 ? 0.033 : 0.094) + depth + bevel) - 0.063 * v * v;
    const joint: Mount = v < 0.25 ? [cut.waist, cut.hips, smooth(v * 4)] : [cut.hips, thigh, smooth((v - 0.25) * 2.3) * (0.97 - u * u * 0.64)];
    const tone: Color = dye ?? f.midnight.clone().lerp(f.fold, fold * 0.81);
    return { x: x * hand, y, z, tone, joint };
  };
  coat.panel(f.leaves, 16, (u: number, v: number): Stitch => point(u, v, 0));
  coat.panel(5, 16, (u: number, v: number): Stitch => point(u * 0.094, v, 0.004, u === 1 || u === 0 ? f.seam : f.lining));
  coat.panel(f.leaves, 3, (u: number, v: number): Stitch => point(u, 1 - 0.058 * v, 0.005, v === 1 ? f.rim : f.lining));
  coat.panel(2, 16, (u: number, v: number): Stitch => point(0.193 + u * 0.014, v, 0.004, u === 0.5 ? f.rim : f.belt));
}

export function ridingCoat(cut: Cut, coat: Pattern): void {
  waist(cut, coat);
  flap(cut, -1, coat);
  flap(cut, 1, coat);
}
