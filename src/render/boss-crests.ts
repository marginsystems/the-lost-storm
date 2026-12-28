import { Bone, BufferGeometry, Color, Float32BufferAttribute, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { MonsterDef } from '../../sim/content/types.ts';
import { forgeDialHelm } from './gate-aureole.ts';

type Form = 'tusk' | 'rime' | 'loom' | 'eclipse' | 'wing' | 'spire' | 'fork' | 'dial' | 'thorn' | 'quill' | 'bell' | 'coronet';
type Enemy = Pick<MonsterDef, 'id' | 'rig' | 'faction' | 'boss'>;
interface Crest {
  readonly form: Form;
  readonly alloy: string;
  readonly fire: string;
  readonly count: number;
  readonly span: number;
  readonly height: number;
}

const FORGE = {
  slices: 8, arcSteps: 48, curveSteps: 8, seam: 0.72, glaze: 0.52,
  mount: 0.15, back: -0.115, arch: 0.22, ridge: 0.022, needle: 0.006, socket: 0.051,
  dark: '#221d2a', border: '#fff0cc', low: 0.33, high: 1.23, flare: 0.28,
  ring: 0.81, stud: 0.014, gap: 0.035, breadth: 0.045, depth: 0.036,
  edge: 0.85, sweep: 0.45, lean: 0.4, lock: 0.86, lift: 0.6, split: 0.65,
  gloss: 0.32, metal: 0.56, core: 0.77, ruby: 0.62,
} as const;

interface Mount { readonly bone: string; readonly size: number; readonly rise: number; readonly back: number }
const MASK = {
  bridge: 0.11, front: 0.137, keeper: 0.246, armoured: 0.202, heavy: 0.179, skeleton: 0.114,
  low: 0.054, corner: 0.104, nose: 0.043, cheek: 0.082, brow: 0.026,
  taper: 0.017, drop: 0.116, flare: 0.025, inset: 0.014, eye: 0.009, gem: 0.028,
  mouth: 0.068, hook: 0.035, side: 0.124,
} as const;

function maskDepth(rig: string, custom: boolean): number | null {
  if (rig === 'sundercoil' || rig === 'serpent' || rig === 'loom_frame' || rig === 'still_monolith') return null;
  if (rig === 'golem') return null;
  if (rig === 'skeleton_hero') return MASK.skeleton;
  if (custom && rig === 'timekeeper') return MASK.keeper;
  if (custom && rig === 'timekeeper_armoured') return MASK.armoured;
  if (custom && (rig === 'echo_colossus' || rig === 'still_heavy')) return MASK.heavy;
  return MASK.front;
}

const HUMAN: Mount = { bone: 'Head', size: 1, rise: 0, back: 0 };
const MOUNTS: ReadonlyMap<string, Mount> = new Map([
  ['skeleton_hero', { ...HUMAN, bone: 'DEF-head' }],
  ['serpent', { bone: 'Head', size: 0.65, rise: -0.034, back: 0.025 }],
  ['sundercoil', { bone: 'Head_Venom', size: 0.82, rise: -0.055, back: 0.03 }],
  ['golem', { bone: 'Head', size: 2.85, rise: 0.008, back: 0.15 }],
  ['loom_frame', { bone: 'chassis', size: 2, rise: 0.63, back: 0.07 }],
  ['still_monolith', { bone: 'core_high', size: 2.6, rise: 0.1, back: 0.04 }],
]);

function design(form: Form, alloy: string, fire: string, count: number, span: number, height: number): Crest {
  return { form, alloy, fire, count, span, height };
}

export const BOSSES: ReadonlyMap<string, Crest> = new Map([
  ['unfinished_colossus', design('tusk', '#b06a42', '#ff5325', 2, 0.42, 0.31)],
  ['first_to_stop', design('rime', '#bbdbe5', '#96faff', 5, 0.34, 0.39)],
  ['the_loom', design('loom', '#ce9366', '#ff405f', 4, 0.38, 0.28)],
  ['the_seeker', design('eclipse', '#e8b654', '#ffde65', 11, 0.31, 0.35)],
  ['sluice_warden', design('fork', '#479c91', '#69ffd8', 3, 0.32, 0.27)],
  ['crossing_marshal', design('wing', '#b78a53', '#ff683d', 5, 0.43, 0.31)],
  ['threshold_custodian', design('spire', '#9984ad', '#d385ff', 3, 0.29, 0.44)],
  ['timekeeper_gatekeeper', design('coronet', '#709bd0', '#a7dff0', 3, 0.25, 0.29)],
  ['stormcaller_rival', design('thorn', '#617fac', '#6dcbff', 3, 0.39, 0.35)],
  ['sundercoil', design('wing', '#a2b357', '#d5ff36', 4, 0.37, 0.23)],
  ['timekeeper_reclaimer', design('dial', '#f1cc7b', '#52e9ff', 12, 0.32, 0.34)],
  ['ledger_keeper', design('quill', '#cd9554', '#ffbd54', 3, 0.35, 0.28)],
  ['the_usurper', design('tusk', '#982f40', '#ff2542', 3, 0.36, 0.48)],
  ['seam_auditor', design('loom', '#bda8df', '#ee64ff', 3, 0.29, 0.39)],
  ['dam_archivist', design('fork', '#77b3b9', '#52e1fd', 4, 0.41, 0.32)],
  ['harbour_extinguisher', design('bell', '#8c745e', '#85eacf', 5, 0.32, 0.38)],
  ['remnant_stitcher', design('thorn', '#bd725d', '#ff6156', 5, 0.32, 0.28)],
  ['margin_clerk', design('quill', '#ab8e8c', '#fc83a2', 5, 0.32, 0.41)],
  ['first_author', design('eclipse', '#f2d8a1', '#95b6ff', 7, 0.41, 0.49)],
]);

const OTHER: ReadonlyMap<string, Crest> = new Map([
  ['unfinished_heavy/unfinished', design('spire', '#cd8147', '#ffa537', 4, 0.35, 0.32)],
  ['serpent/beasts', design('rime', '#928066', '#eaff78', 3, 0.4, 0.22)],
  ['loom_frame/menders', design('loom', '#b6916a', '#ff557c', 5, 0.34, 0.35)],
  ['still_monolith/still', design('bell', '#be9354', '#bbfcff', 4, 0.36, 0.28)],
  ['golem/beasts', design('tusk', '#76938c', '#73f6de', 2, 0.35, 0.32)],
  ['timekeeper/timekeepers', design('dial', '#dfa76b', '#e68cff', 6, 0.3, 0.39)],
  ['unfinished_heavy/stormcallers', design('wing', '#8d99cf', '#6ddaff', 4, 0.36, 0.28)],
  ['timekeeper_armoured/timekeepers', design('quill', '#936572', '#ff4262', 4, 0.34, 0.33)],
]);

const FALLBACK: Crest = design('spire', '#be995f', '#ffb03c', 3, 0.28, 0.3);

export function crestFor(enemy: Enemy): Crest | undefined {
  if (enemy.boss === null) return undefined;
  return BOSSES.get(enemy.id) ?? OTHER.get(enemy.rig + '/' + enemy.faction) ?? FALLBACK;
}

type Path = (t: number) => Vector3;
const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

export function forgeCrest(c: Crest, face: number | null = null): BufferGeometry {
  const f = FORGE;
  const points: number[] = [];
  const colours: number[] = [];
  const fire: number[] = [];
  const faces: number[] = [];
  const alloy = new Color(c.alloy);
  const dark = new Color(f.dark).lerp(alloy, f.low);
  const gem = new Color(c.fire);
  const bright = alloy.clone().lerp(new Color(f.border), f.glaze);
  const sweep = (path: Path, radius: (t: number) => number, colour: Color, steps: number, lit: boolean = false): void => {
    const start: number = fire.length;
    for (let i: number = 0; i <= steps; i++) {
      const t: number = i / steps;
      const center: Vector3 = path(t);
      const along: Vector3 = path(Math.min(1, t + 1 / steps)).sub(path(Math.max(0, t - 1 / steps))).normalize();
      const side: Vector3 = V(0, 0, 1).cross(along).normalize();
      const front: Vector3 = along.cross(side);
      for (let j: number = 0; j < f.slices; j++) {
        const angle: number = j * Math.PI * 2 / f.slices;
        const r: number = radius(t);
        const point: Vector3 = center.clone().addScaledVector(side, r * Math.cos(angle)).addScaledVector(front, r * Math.sin(angle));
        points.push(point.x, point.y, point.z);
        const shade: number = j % 2 === 0 ? f.high : f.seam;
        colours.push(colour.r * shade, colour.g * shade, colour.b * shade);
        fire.push(lit ? 1 : 0);
        if (i === steps) continue;
        const a: number = start + i * f.slices + j;
        const b: number = start + i * f.slices + (j + 1) % f.slices;
        faces.push(a, b, a + f.slices, b, b + f.slices, a + f.slices);
      }
    }
  };
  const bar = (a: Vector3, b: Vector3, r: number, tone: Color): void => sweep((t: number): Vector3 => a.clone().lerp(b, t), (): number => r, tone, 1, tone === gem);
  const jewel = (p: Vector3, r: number): void => {
    for (const inset of [false, true]) {
      const size: number = inset ? r * f.ruby : r;
      sweep((t: number): Vector3 => V(p.x, p.y + (2 * t - 1) * size * f.high, p.z + (inset ? r * f.glaze : 0)), (t: number): number => Math.sin(t * Math.PI) * size, inset ? gem : bright, 2, inset);
    }
  };
  const arc = (size: number, z: number, width: number, tone: Color): void => {
    sweep((t: number): Vector3 => V(Math.cos(t * Math.PI * 2) * size, Math.sin(t * Math.PI * 2) * size, z), (): number => width, tone, f.arcSteps, tone === gem);
  };
  const { span, height, count, form } = c;
  if (form === 'coronet') {
    forgeDialHelm((a: Vector3, b: Vector3, tip: Vector3, tint: Color): void => {
      for (const p of [a, b, tip]) {
        faces.push(fire.length);
        points.push(p.x, p.y, p.z);
        colours.push(tint.r, tint.g, tint.b);
        fire.push(0);
      }
    }, f.mount, f.back);
  }
  if (form === 'dial' || form === 'eclipse') {
    arc(span * f.ring, 0, f.ridge, dark);
    arc(span * f.ring, f.ridge, f.needle, gem);
    arc(span * f.split, 0, f.needle, bright);
    for (let i: number = 0; i < count; i++) {
      const theta: number = i * Math.PI * 2 / count;
      const ray = (r: number): Vector3 => V(Math.sin(theta) * r, Math.cos(theta) * r, 0);
      const length: number = form === 'dial' ? span : span + (i % 2 === 0 ? height * f.flare : 0);
      bar(ray(span * f.split), ray(span * f.ring), f.stud, alloy);
      sweep((t: number): Vector3 => ray(span * f.ring * (1 - t) + length * t), (t: number): number => f.ridge * (1 - t), bright, 2);
      jewel(ray(span * f.ring).add(V(0, 0, f.ridge)), f.stud);
    }
  } else {
    for (const sign of [-1, 1]) {
      const at = (x: number, y: number, z: number = 0): Vector3 => V(sign * x, y, z);
      const root: Vector3 = at(f.mount, -f.gap, 0);
      bar(at(0, -f.gap), root, f.ridge, dark);
      let last: Vector3 = root;
      for (let i: number = 0; i < count; i++) {
        const u: number = i / (count - 1);
        const foot: Vector3 = at(f.mount + u * f.gap, -u * f.mount, 0);
        let x: number = span * (1 - u * f.sweep);
        let y: number = height * (1 - u * f.lock);
        let bend: number = 0;
        switch (form) {
          case 'tusk': bend = span * f.lean; x *= f.core; break;
          case 'rime': x = span * (f.low + u); y -= u * f.arch; break;
          case 'loom': x = span * (f.glaze + u * f.glaze); y = height - u * f.gap; break;
          case 'fork': x = span * (f.lean + u * f.split); bend = -f.gap; break;
          case 'thorn': bend = i % 2 === 0 ? f.arch * f.glaze : -f.gap; break;
          case 'quill': x = span * (f.sweep + u * f.lift); bend = -f.depth; break;
          case 'wing': x = span * (1 - u * f.flare); y -= u * f.mount; break;
          case 'bell': x = span * (f.lean + u * f.glaze); y *= f.lift; bend = f.gap; break;
          case 'coronet':
          case 'spire': x = span * (f.low + u * f.core); break;
        }
        const tip: Vector3 = at(x, y, -f.depth);
        const point = (t: number): Vector3 => foot.clone().lerp(tip, t).add(at(bend * Math.sin(t * Math.PI), 0, -f.depth * Math.sin(t * Math.PI)));
        const width: number = form === 'loom' ? f.stud : f.breadth * (1 - u * f.lean);
        sweep(point, (t: number): number => width * (1 - t * t), i % 2 === 0 ? alloy : dark, f.curveSteps);
        sweep((t: number): Vector3 => point(t).add(V(0, 0, width * (1 - t * t))), (t: number): number => f.needle * (1 - t), i % 2 === 0 ? gem : bright, f.curveSteps, i % 2 === 0);
        if (form === 'loom' || form === 'bell') {
          if (i > 0) bar(last, tip, f.needle, gem);
          jewel(tip, f.ridge);
        }
        if (form === 'bell') jewel(at(x, -f.mount - u * f.gap), f.ridge);
        if (form === 'bell') bar(tip, at(x, -f.mount - u * f.gap), f.needle, alloy);
        last = tip;
      }
      jewel(root.add(V(0, 0, f.breadth)), f.socket);
    }
  }
  if (face !== null) {
    const m = MASK;
    const eye: number = m.bridge - f.mount;
    const z: number = face - f.back;
    const center: Vector3 = V(0, eye, z);
    for (const sign of [-1, 1]) {
      const temple: Vector3 = V(sign * f.mount, 0, 0);
      const corner: Vector3 = V(sign * m.side, eye + m.low, z - m.mouth);
      const cheek: Vector3 = V(sign * m.cheek, eye - m.inset, z - m.flare);
      const lens: Vector3 = V(sign * m.nose, eye - m.inset, z);
      const tip: Vector3 = V(sign * m.nose, eye - m.drop, z + m.hook);
      const brow: Vector3 = V(sign * m.corner, eye + m.low, z - m.mouth);
      const plate: Vector3 = V(sign * m.nose, eye + m.low, z - m.flare);
      bar(temple, brow, m.brow, dark);
      bar(brow, plate, m.brow, dark);
      bar(plate, center, m.brow, alloy);
      bar(temple, cheek, m.taper, alloy);
      bar(corner, center, m.brow, dark);
      bar(corner.clone().add(V(0, m.taper, 0)), center.clone().add(V(0, m.taper, m.taper)), f.needle, bright);
      bar(lens, V(sign * m.corner, eye + m.taper, z - m.flare), m.eye, gem);
      sweep((t: number): Vector3 => cheek.clone().lerp(tip, t).add(V(sign * m.flare * Math.sin(t * Math.PI), 0, 0)), (t: number): number => m.taper * (1 - t), alloy, f.curveSteps);
      jewel(corner, m.taper);
    }
    jewel(center.clone().add(V(0, m.taper, m.brow)), m.gem);
    sweep((t: number): Vector3 => center.clone().add(V(0, -m.drop * t, m.hook * t)), (t: number): number => m.brow * (1 - t), dark, 2);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colours, 3));
  geometry.setAttribute('ember', new Float32BufferAttribute(fire, 1));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  return geometry;
}

export const CREST_SOURCE = new MeshStandardMaterial({ vertexColors: true, roughness: FORGE.gloss, metalness: FORGE.metal });

export function mountCrest(model: Object3D, enemy: Enemy, crest: Crest, material: MeshStandardMaterial, custom: boolean = false): BufferGeometry | null {
  const mount: Mount = MOUNTS.get(enemy.rig) ?? HUMAN;
  const bone = model.getObjectsByProperty('name', mount.bone).find((node: Object3D): boolean => node instanceof Bone);
  if (bone === undefined) return null;
  const geometry: BufferGeometry = forgeCrest(crest, maskDepth(enemy.rig, custom));
  const mesh = new Mesh(geometry, material);
  mesh.name = 'BossCrest';
  mesh.scale.setScalar(mount.size);
  mesh.position.set(0, FORGE.mount * mount.size + mount.rise, FORGE.back * mount.size + mount.back);
  bone.updateWorldMatrix(true, false);
  const rotation = new Matrix4().copy(bone.matrixWorld).setPosition(0, 0, 0).invert().multiply(new Matrix4().copy(model.matrixWorld).setPosition(0, 0, 0));
  mesh.applyMatrix4(rotation);
  bone.add(mesh);
  return geometry;
}
