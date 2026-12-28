import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { MantleCut } from '../../sim/content/regalia.ts';
import type { MonsterDef, RigDef } from '../../sim/content/types.ts';
import { finishDialCasting } from './dial-armour.ts';
import { forgeDialShoulder, forgeGateDial } from './gate-aureole.ts';
import { bodyJoints } from './body-joints.ts';
import { crestFor, CREST_SOURCE, mountCrest } from './boss-crests.ts';
import type { LoadedRig } from './character-library.ts';
import { finishCrest } from './enemy-finish.ts';
import type { RigGlow } from './ghost-material.ts';
import { REST_GLOW, restLook, type RestLooks } from './rest-looks.ts';

type Lance = readonly [reach: number, rise: number, sweep: number];

interface Mantle {
  readonly width: number;
  readonly layers: number;
  readonly left: readonly Lance[];
  readonly right: readonly Lance[];
  readonly tails: readonly number[];
}

const STALKER: Mantle = {
  width: 0.9, layers: 1,
  left: [[0.35, 0.19, 0.29], [0.41, 0.06, 0.19]],
  right: [],
  tails: [0.29, 0.52, 0.34],
};
const ARCHER: Mantle = {
  width: 0.93, layers: 1,
  left: [[0.24, 0.37, 0.31]],
  right: [[0.26, 0.32, 0.32]],
  tails: [0.49, 0.34, 0.59],
};
const CHANTER: Mantle = {
  width: 0.98, layers: 1,
  left: [[0.14, 0.39, 0.25], [0.22, 0.27, 0.32]],
  right: [[0.16, 0.42, 0.24], [0.23, 0.28, 0.32]],
  tails: [0.62, 0.41, 0.56, 0.28],
};
const REAVER: Mantle = {
  width: 1.02, layers: 2,
  left: [[0.4, 0.21, 0.19]],
  right: [[0.44, 0.18, 0.25]],
  tails: [0.42, 0.28, 0.33],
};
const BREAKER: Mantle = {
  width: 1.12, layers: 3,
  left: [[0.29, 0.34, 0.29], [0.41, 0.23, 0.27], [0.47, 0.11, 0.2]],
  right: [[0.33, 0.25, 0.26], [0.45, 0.16, 0.22]],
  tails: [0.36, 0.5, 0.31, 0.44],
};
const SOVEREIGN: Mantle = {
  width: 1.25, layers: 3,
  left: [[0.09, 0.74, 0.38], [0.22, 0.59, 0.46], [0.37, 0.69, 0.3], [0.46, 0.42, 0.42], [0.58, 0.51, 0.29], [0.54, 0.25, 0.32], [0.66, 0.19, 0.14]],
  right: [[0.07, 0.61, 0.44], [0.25, 0.77, 0.34], [0.32, 0.5, 0.35], [0.43, 0.58, 0.27], [0.49, 0.4, 0.44], [0.61, 0.35, 0.23], [0.63, 0.12, 0.2]],
  tails: [0.64, 0.49, 0.77, 0.56, 0.38],
};

const DIAL: Mantle = {
  width: 1.22, layers: 0, left: [], right: [], tails: [],
};

const RIME: Mantle = {
  ...SOVEREIGN, width: 1.16,
  left: [[0.12, 0.43, 0.29], [0.29, 0.66, 0.43], [0.36, 0.46, 0.51], [0.45, 0.5, 0.31], [0.48, 0.24, 0.47], [0.63, 0.3, 0.23], [0.53, 0.12, 0.14]],
  right: [[0.1, 0.5, 0.37], [0.19, 0.42, 0.55], [0.35, 0.72, 0.31], [0.42, 0.36, 0.47], [0.56, 0.46, 0.2], [0.49, 0.19, 0.34], [0.64, 0.1, 0.27]],
};

const ICE = {
  waist: 0.083, shoulder: 0.58, bevel: 0.28, taper: 0.7, gap: 0.05, tilt: 0.36,
  body: '#88afc3', fracture: '#deeff6', blue: '#42687e', rim: 0.18, scatter: 0.085,
} as const;

const FIT = {
  shoulder: 0.21, neck: 0.08, narrow: 0.84, broad: 1.26, brute: 1.2,
  plate: 0.145, step: 0.048, overlap: 0.033, arch: 6, fall: 0.14, lip: 0.14,
  spur: 0.034, flute: 0.04, lance: 0.063, facet: 0.75, inset: 0.22, point: 0.39, tilt: 0.12,
  yoke: 0.25, pleat: 0.04, split: 0.62, seam: 0.57, fray: 0.035,
  metal: 0.64, rough: 0.38, trim: 0.51, heat: 0.6, seamHeat: 0.22,
  iron: '#1a2228', steel: '#56616a', edge: '#a0a7a3', frost: '#99adba', silver: '#e5eee8', gold: '#b8895c', soot: '#221e23', lining: '#552e2c',
} as const;

const MANTLE_SOURCE: MeshStandardMaterial = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, metalness: FIT.metal, roughness: FIT.rough });

const DIAL_METAL = {
  mantle: new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, color: new Color().setScalar(0.59), metalness: 0.56, roughness: 0.49 }),
  crest: new MeshStandardMaterial({ vertexColors: true, color: new Color().setScalar(0.46), metalness: 0.49, roughness: 0.56 }),
} as const;

const CUTS: Readonly<Record<MantleCut, Mantle>> = {
  stalker: STALKER, archer: ARCHER, chanter: CHANTER, reaver: REAVER,
  breaker: BREAKER, sovereign: SOVEREIGN, rime: RIME, dial: DIAL,
};

function defaultCut(enemy: MonsterDef): MantleCut {
  if (enemy.boss !== null) return 'sovereign';
  if (enemy.support !== null) return 'chanter';
  if (enemy.behaviour.type === 'ranged') return 'archer';
  if (enemy.behaviour.type === 'stalker') return 'stalker';
  if (enemy.scale >= FIT.brute || enemy.bodyMaterial === 'armour') return 'breaker';
  return 'reaver';
}

function forgeMantle(enemy: MonsterDef): BufferGeometry {
  const f = FIT;
  const crest = crestFor(enemy);
  const style: MantleCut = enemy.mantle ?? (crest?.form === 'rime' ? 'rime' : defaultCut(enemy));
  const cut: Mantle = CUTS[style];
  const ice = style === 'rime' ? { colour: new Color(ICE.body), joint: new Color(ICE.fracture), dark: new Color(ICE.blue) } : null;
  const iron = new Color(f.iron);
  const steel = new Color(f.steel);
  const blade: Color = crest === undefined ? steel : new Color(f.frost);
  const edge = new Color(crest === undefined ? f.edge : f.silver);
  const trim = new Color(f.gold).lerp(new Color(crest?.alloy ?? enemy.crest?.metal ?? enemy.color), f.trim);
  const flame = new Color(crest?.fire ?? enemy.crest?.gem ?? enemy.innerColor ?? enemy.color);
  const soot = new Color(f.soot);
  const lining = new Color(f.lining);
  const points: number[] = [];
  const colours: number[] = [];
  const fire: number[] = [];
  const face = (a: Vector3, b: Vector3, c: Vector3, colour: Color, heat: number = 0): void => {
    for (const p of [a, b, c]) {
      points.push(p.x, p.y, p.z);
      colours.push(colour.r, colour.g, colour.b);
      fire.push(heat);
    }
  };
  const panel = (a: Vector3, b: Vector3, c: Vector3, d: Vector3, colour: Color, heat: number = 0): void => {
    face(a, b, c, colour, heat);
    face(c, d, a, colour, heat);
  };
  if (style === 'dial') forgeGateDial(panel, face);
  for (const sign of [-1, 1]) {
    const at = (x: number, y: number, z: number): Vector3 => new Vector3(sign * x * cut.width, y, z);
    if (style === 'dial') {
      forgeDialShoulder(panel, face, sign * cut.width);
      continue;
    }
    const blades: readonly Lance[] = sign < 0 ? cut.left : cut.right;
    const layers: number = blades.length === 0 ? 0 : cut.layers;
    for (let layer: number = 0; layer < layers; layer++) {
      const plate = (i: number, u: number): Vector3 => {
        const t: number = Math.PI * i / f.arch;
        const x: number = f.step * layer + f.plate * (1 + u) - f.spur * Math.abs(Math.cos(t));
        const y: number = f.fall * Math.sin(t) - f.overlap * layer - f.step - f.overlap * u * u;
        return at(x, y, f.plate * Math.cos(t));
      };
      for (let i: number = 0; i < f.arch; i++) {
        const band = (start: number, end: number, colour: Color): void => panel(plate(i, start), plate(i, end), plate(i + 1, end), plate(i + 1, start), colour);
        band(0, f.seam, layer === 0 ? steel : iron);
        band(f.seam, 1 - f.lip, iron);
        band(1 - f.lip, 1, layer === 0 ? trim : steel);
      }
    }
    for (const [index, [reach, rise, sweep]] of blades.entries()) {
      const t: number = (index + 1) / (blades.length + 1);
      const root: Vector3 = at(f.plate + f.step * t, 0, -f.plate * (1 - t));
      const tip: Vector3 = at(reach, rise, -sweep);
      const ridge: Vector3 = root.clone().lerp(tip, f.point);
      const along: Vector3 = tip.clone().sub(root).normalize();
      const side: Vector3 = new Vector3(along.y, -along.x, 0).normalize().multiplyScalar(ice === null ? (crest === undefined ? f.flute : f.lance) : ICE.waist);
      const front: Vector3 = side.clone().cross(along).multiplyScalar(f.facet);
      const a: Vector3 = ridge.clone().sub(side);
      const b: Vector3 = ridge.clone().add(side);
      const peak: Vector3 = ridge.clone().add(front);
      const back: Vector3 = ridge.clone().sub(front);
      const lip: Vector3 = a.clone().lerp(peak, f.inset);
      face(root, back, a, iron);
      const heel: Vector3 = root.clone().lerp(peak, f.seam);
      const cutEdge: Vector3 = peak.clone().lerp(a, f.facet);
      panel(root, a, cutEdge, heel, index % 2 === 0 ? trim : steel);
      face(heel, cutEdge, peak, flame, f.seamHeat);
      face(root, peak, b, iron);
      face(root, b, back, steel);
      if (ice !== null) {
        const chip: number = index % 2 === 0 ? ICE.tilt : -ICE.tilt;
        const top: Vector3 = ridge.clone().lerp(tip, ICE.shoulder + chip * ICE.bevel);
        const left: Vector3 = top.clone().addScaledVector(side, -ICE.taper);
        const right: Vector3 = top.clone().addScaledVector(side, ICE.taper).addScaledVector(along, chip * f.plate);
        const frontEdge: Vector3 = top.clone().addScaledVector(front, ICE.taper).addScaledVector(side, chip);
        const rear: Vector3 = top.clone().addScaledVector(front, -ICE.taper).addScaledVector(along, -ICE.gap);
        panel(a, back, rear, left, ice.dark, ICE.scatter);
        panel(back, b, right, rear, ice.colour, ICE.scatter);
        panel(b, peak, frontEdge, right, ice.dark, ICE.scatter);
        panel(peak, a, left, frontEdge, ice.colour, ICE.scatter);
        face(left, rear, tip, ice.colour, ICE.rim);
        face(rear, right, tip, ice.joint, ICE.rim);
        face(right, frontEdge, tip, ice.colour, ICE.scatter);
        face(frontEdge, left, tip, ice.joint, ICE.rim);
        const spur: Vector3 = peak.clone().lerp(tip, ICE.shoulder).addScaledVector(front, 1 + t).addScaledVector(side, chip);
        face(peak, a, spur, ice.joint, ICE.rim);
        face(b, peak, spur, ice.colour, ICE.scatter);
        face(a, b, spur, ice.dark, ICE.scatter);
        continue;
      }
      face(a, back, tip, blade);
      face(a, lip, tip, edge);
      face(lip, peak, tip, index % 2 === 0 ? blade : steel);
      const end: Vector3 = peak.clone().lerp(tip, f.tilt);
      face(peak, b, end, trim);
      face(end, b, tip, iron);
      face(b, back, tip, iron);
    }
    const length: number = cut.tails.length;
    for (const [index, drop] of cut.tails.entries()) {
      const x: number = index * f.yoke / length;
      const width: number = f.yoke / length;
      const fall: number = drop * (sign < 0 ? 1 : 1 - f.tilt);
      const fold = (u: number, v: number): Vector3 => at(x * (1 + f.seam * v) + u * width, -fall * v, -f.plate + x * x - f.plate * v - (index % 2 === 0 ? u : 1 - u) * f.pleat);
      const seam = (u: number): Vector3 => at(x + u * width, 0, -f.plate * f.facet);
      const left: Vector3 = fold(0, f.split);
      const right: Vector3 = fold(1, f.split);
      const rip: Vector3 = fold(f.seam, f.facet);
      panel(seam(0), seam(1), right, left, index % 2 === 0 ? soot : lining, -1);
      face(left, right, rip, soot, -1);
      face(left, rip, fold(0, 1), soot, -1);
      face(rip, right, fold(1, 1 - f.tilt), lining, -1);
    }
    const clasp: Vector3 = at(0, -f.plate, f.plate + f.pleat);
    const hinge: Vector3 = at(f.plate, 0, f.plate);
    const upper: Vector3 = at(f.plate, 0, -f.plate);
    const inner: Vector3 = at(f.neck, f.pleat, -f.neck);
    const outer: Vector3 = at(f.plate, f.pleat, 0);
    panel(inner, upper, outer, at(f.neck, f.pleat, f.neck), iron);
    panel(at(f.neck, f.pleat, f.neck), outer, hinge, clasp, steel);
    face(hinge, at(f.plate, -f.fray, f.plate), clasp, trim);
    face(clasp, at(f.fray, -f.plate, f.plate + f.pleat), at(0, -f.neck, f.plate + f.pleat), flame, f.heat);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colours, 3));
  geometry.setAttribute('ember', new Float32BufferAttribute(fire, 1));
  geometry.computeVertexNormals();
  return geometry;
}

interface Casting {
  readonly geometry: BufferGeometry;
  users: number;
}

const castings: WeakMap<MonsterDef, Casting> = new WeakMap<MonsterDef, Casting>();

interface MountedMantle {
  readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  dispose(): void;
}

function mountMantle(model: Object3D, rig: Pick<RigDef, 'bodyParts'>, enemy: MonsterDef): MountedMantle | null {
  if (rig.bodyParts['arms'] === undefined || rig.bodyParts['torso'] === undefined) return null;
  const { upperChest, neck, head, arms } = bodyJoints(model, rig.bodyParts);
  if (upperChest === undefined || head === undefined || arms.length < 2) return null;
  const local = (part: Object3D): Vector3 => model.worldToLocal(part.getWorldPosition(new Vector3()));
  const top: Vector3 = neck === undefined ? local(head).sub(new Vector3(0, FIT.neck, 0)) : local(neck);
  const reach: number = Math.max(...arms.map((arm: Object3D): number => Math.abs(local(arm).x - top.x)));
  const size: number = Math.min(FIT.broad, Math.max(FIT.narrow, reach / FIT.shoulder));
  const casting: Casting = castings.get(enemy) ?? { geometry: forgeMantle(enemy), users: 0 };
  if (casting.users === 0) castings.set(enemy, casting);
  casting.users++;
  const mesh = new Mesh(casting.geometry, MANTLE_SOURCE);
  mesh.name = 'EnemyMantle';
  mesh.position.copy(top);
  mesh.scale.setScalar(size);
  mesh.castShadow = enemy.boss !== null;
  upperChest.updateWorldMatrix(true, false);
  mesh.applyMatrix4(new Matrix4().copy(upperChest.matrixWorld).invert().multiply(model.matrixWorld));
  upperChest.add(mesh);
  let released: boolean = false;
  return {
    mesh,
    dispose(): void {
      if (released) return;
      released = true;
      mesh.removeFromParent();
      if (--casting.users !== 0) return;
      castings.delete(enemy);
      casting.geometry.dispose();
    },
  };
}

export function dressRegalia(model: Object3D, rig: LoadedRig, enemy: MonsterDef, glow: RigGlow, sink: MeshStandardMaterial[], rests: RestLooks | null, shade: (source: MeshStandardMaterial, light: RigGlow) => MeshStandardMaterial): () => void {
  const dial: boolean = enemy.mantle === 'dial';
  const metal = (source: MeshStandardMaterial): MeshStandardMaterial => {
    const make = (light: RigGlow): MeshStandardMaterial => {
      const material: MeshStandardMaterial = shade(source, light);
      finishCrest(material, light.inner);
      if (dial) finishDialCasting(material);
      return material;
    };
    const material: MeshStandardMaterial = make(glow);
    if (rests !== null) rests.set(material, restLook(source, 'regalia', (): MeshStandardMaterial => make(REST_GLOW)));
    sink.push(material);
    return material;
  };
  const mantle = mountMantle(model, rig.def, enemy);
  if (mantle !== null) mantle.mesh.material = metal(dial ? DIAL_METAL.mantle : MANTLE_SOURCE);
  const crest = crestFor(enemy);
  const ornament: BufferGeometry | null = crest === undefined ? null : mountCrest(model, enemy, crest, metal(dial ? DIAL_METAL.crest : CREST_SOURCE), rig.privateBody);
  return (): void => {
    mantle?.dispose();
    ornament?.dispose();
  };
}
