import { Box3, BufferGeometry, Mesh, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { AttachmentDef, Content, WeaponKind } from '../../sim/content/types.ts';
import { actorBounds } from './actor-bounds.ts';
import type { Dresser } from './character-library.ts';
import { WeaponForge, type Section } from './weapon-forge.ts';

const SIDES = [-1, 1] as const;
const FIT = {
  minimum: 0.31,
  hand: 0.076,
  guardMax: 0.22,
  guardRest: 0.12,
  guardTall: 0.145,
  guardMin: 0.055,
  guardReach: 1.51,
  wing: 0.245,
  wingMax: 0.254,
  wingShort: 0.119,
  heavy: 1.23,
  shaft: 0.61,
  prong: 0.18,
  arm: 0.72,
  axle: 0.09,
  railHeight: 0.19,
  boot: 0.067,
  axeEye: 0.84,
  hammerEye: 0.88,
  mace: 0.114,
  flange: 1.48,
  setting: 0.041,
  minDepth: 0.039,
  shield: 1.27,
} as const;

const BLADE = {
  guard: [[0, 0.012, 0.038, 0.037], [0.24, 0.01, 0.033, 0.034], [0.54, 0.002, 0.022, 0.022], [0.76, 0.035, 0.031, 0.02], [1, 0.102, 0.002, 0.002]],
  quill: [[0.19, 0.035, 0.01, 0.017], [0.35, 0.052, 0.027, 0.022], [0.61, 0.136, 0.002, 0.002]],
  thorn: [[0.42, -0.002, 0.018, 0.017], [0.61, -0.03, 0.015, 0.012], [0.92, -0.021, 0.001, 0.001]],
  fuller: [[0, 0, 0.047, 0.027], [0.13, 0, 0.052, 0.029], [0.32, 0, 0.029, 0.02], [0.41, 0, 0.033, 0.018], [0.55, 0, 0.021, 0.017], [1, 0, 0.001, 0.003]],
  length: 0.45,
  small: 0.67,
  heavy: 0.62,
  gem: 0.039,
} as const satisfies Readonly<Record<string, number | Section>>;

const STAFF = {
  basket: [[0, 0.014, 0.019, 0.027], [0.23, 0.075, 0.024, 0.024], [0.37, 0.133, 0.027, 0.028], [0.57, 0.15, 0.017, 0.02], [0.76, 0.136, 0.022, 0.017], [1, 0.092, 0.002, 0.002]],
  finial: [[0.14, 0.054, 0.02, 0.019], [0.37, 0.077, 0.017, 0.021], [0.52, 0.063, 0.001, 0.001]],
  thorn: [[0.35, 0.137, 0.019, 0.016], [0.49, 0.179, 0.018, 0.016], [0.76, 0.202, 0.001, 0.001]],
  socket: [[-0.24, 0, 0.022, 0.024], [-0.11, 0, 0.046, 0.046], [0, 0, 0.066, 0.066], [0.13, 0, 0.046, 0.048], [0.22, 0, 0.035, 0.036]],
  mid: 0.37,
  eye: 0.133,
  narrow: 0.72,
  tall: 1.2,
  ordinary: 0.16,
} as const;

const BOW = {
  prod: [[0.047, -0.02, 0.034, 0.018], [0.26, 0.004, 0.041, 0.022], [0.48, 0.026, 0.031, 0.026], [0.62, 0.02, 0.03, 0.017], [0.78, -0.011, 0.029, 0.016], [0.98, -0.115, 0.001, 0.001]],
  spur: [[0.33, 0.02, 0.015, 0.017], [0.48, 0.066, 0.027, 0.018], [0.76, 0.092, 0.002, 0.001]],
  stock: [[-0.23, 0.017, 0.004, 0.005], [-0.13, 0.032, 0.016, 0.019], [-0.04, 0.036, 0.017, 0.024], [0.014, 0.042, 0.023, 0.036], [0.063, 0.037, 0.019, 0.028], [0.115, 0.029, 0.002, 0.002]],
  scope: [[0, 0, 0.019, 0.019], [0.03, 0, 0.02, 0.017], [0.065, 0, 0.001, 0.001]],
  recoil: -0.006,
  spring: 0.034,
  deck: 0.012,
  forward: 0.12,
  eye: 0.48,
  eyeRise: 0.026,
  radius: 0.023,
} as const;

const HEAD = {
  beard: [[-0.137, -0.092, 0.001, 0.002], [-0.101, -0.015, 0.031, 0.019], [-0.063, 0.014, 0.03, 0.024], [0, 0, 0.045, 0.039], [0.065, 0, 0.029, 0.019], [0.127, -0.042, 0.002, 0.003]],
  hook: [[-0.107, 0.061, 0.001, 0.001], [-0.071, 0.026, 0.019, 0.013], [0, 0, 0.022, 0.023]],
  collar: [[-0.205, 0, 0.017, 0.019], [-0.14, 0, 0.037, 0.036], [-0.098, 0, 0.031, 0.033], [-0.038, 0, 0.052, 0.046], [0.013, 0, 0.043, 0.041]],
  rib: [[-0.172, 0.02, 0.003, 0.004], [-0.103, 0.084, 0.026, 0.036], [-0.052, 0.114, 0.019, 0.037], [0.05, 0.114, 0.019, 0.037], [0.126, 0.101, 0.003, 0.003]],
  face: [[-0.17, 0, 0.017, 0.042], [-0.096, 0, 0.033, 0.077], [0, 0, 0.076, 0.122], [0.078, 0, 0.049, 0.098], [0.116, 0, 0.004, 0.03]],
  mace: 0.83,
  jewel: 0.053,
  boss: 0.112,
  pin: 0.03,
} as const;

const LENS: Section = [[-1, 0, 0.04, 0.75], [-0.11, 0, 0.7, 1.13], [0.23, 0, 0.48, 1.08], [1.4, 0, 0.04, 0.81]];
const BEZEL: Section = [[-1.27, 0, 0.041, 0.49], [-0.16, 0, 1.06, 0.86], [0.29, 0, 0.75, 0.81], [1.83, 0, 0.041, 0.43]];

function jewel(forge: WeaponForge, centre: Vector3, size: number, depth: number, warm: boolean): void {
  const at = (y: number, x: number, z: number): Vector3 => new Vector3(x * size, y * size, z * depth).add(centre);
  forge.forge(at, BEZEL, 'gilt');
  forge.forge(at, LENS, warm ? 'ember' : 'lens');
}

function blade(forge: WeaponForge, box: Box3, heavy: boolean): void {
  const reach: number = box.max.y;
  const width: number = Math.max(Math.abs(box.min.x), Math.abs(box.max.x));
  const scale: number = heavy ? FIT.heavy : Math.max(BLADE.small, Math.min(1, reach + FIT.hand));
  const guard: number = Math.min(FIT.guardMax, Math.max(FIT.hand + FIT.guardMin * scale, reach * (heavy ? FIT.guardTall : FIT.guardRest)));
  const span: number = Math.max(FIT.wingShort, Math.min(FIT.wingMax, reach * FIT.wing, width * FIT.guardReach));
  const length: number = (reach - guard) * (heavy ? BLADE.heavy : BLADE.length);
  for (const side of SIDES) {
    const place = (x: number, y: number, z: number): Vector3 => new Vector3(side * span * x, guard + y * scale, z * scale);
    forge.forge(place, BLADE.guard, 'damascene');
    forge.forge(place, BLADE.quill, 'gilt');
    if (heavy) forge.forge(place, BLADE.thorn, 'burning');
  }
  forge.forge((y: number, x: number, z: number): Vector3 => new Vector3(x * scale, guard + y * length, z * scale), BLADE.fuller, 'storm');
  jewel(forge, new Vector3(0, guard + BLADE.gem * scale, 0), BLADE.gem * scale, FIT.setting * scale, heavy);
}

function staff(forge: WeaponForge, box: Box3, centre: Vector3): void {
  const length: number = box.max.y - centre.y;
  const width: number = box.max.x - box.min.x;
  const size: number = Math.min(STAFF.tall, Math.max(STAFF.narrow, box.max.y * FIT.arm + Math.min(width, STAFF.ordinary)));
  const scale: number = width > box.max.y * FIT.prong ? size * STAFF.tall : size;
  const at = (t: number, x: number, z: number): Vector3 => new Vector3(x * scale, t * length, z * scale).add(centre);
  forge.forge(at, STAFF.socket, 'gilt');
  for (const side of SIDES) {
    const branch = (t: number, x: number, z: number): Vector3 => at(t, side * x, z);
    forge.forge(branch, STAFF.basket, 'storm');
    forge.forge(branch, STAFF.finial, 'damascene');
    forge.forge(branch, STAFF.thorn, 'gilt');
    jewel(forge, branch(STAFF.mid, STAFF.eye, 0), BOW.radius * scale, FIT.minDepth * scale, true);
  }
  jewel(forge, centre, FIT.setting * scale, FIT.boot * scale, false);
}

function crossbow(forge: WeaponForge, box: Box3, centre: Vector3): void {
  const span: number = (box.max.z - box.min.z) / 2;
  const depth: number = Math.min(1, (box.max.x - centre.x) / BOW.forward, (centre.x - FIT.hand) / -BOW.stock[0][0]);
  for (const side of SIDES) {
    const top = (z: number, x: number, y: number): Vector3 => new Vector3(x * depth, y + BOW.deck, side * span * z).add(centre);
    forge.forge(top, BOW.prod, 'damascene');
    forge.forge(top, BOW.spur, 'storm');
    forge.forge((x: number, z: number, y: number): Vector3 => new Vector3(x * depth, y, z * side).add(centre), BOW.stock, 'storm');
    forge.forge((y: number, z: number, x: number): Vector3 => new Vector3(x + BOW.recoil, y, side * (z + BOW.spring)).add(centre), BOW.scope, 'gilt');
    const seat: Vector3 = top(BOW.eye, BOW.eyeRise, 0);
    const lens = (x: number, z: number, y: number): Vector3 => new Vector3(x * BOW.radius * depth, z * BOW.spring, y * BOW.radius).add(seat);
    forge.forge(lens, BEZEL, 'gilt');
    forge.forge(lens, LENS, 'ember');
  }
}

function head(forge: WeaponForge, box: Box3, axe: boolean): void {
  const centre: Vector3 = new Vector3(0, box.max.y * (axe ? FIT.axeEye : FIT.hammerEye), 0);
  const mace: boolean = !axe && box.max.x < FIT.mace;
  const scale: number = mace ? HEAD.mace : 1;
  const height: number = Math.min(1, (box.max.y - centre.y) / (axe ? FIT.axle : HEAD.rib[4][0]));
  const place = (y: number, x: number, z: number): Vector3 => new Vector3(x * scale, y * height, z * scale).add(centre);
  forge.forge(place, HEAD.collar, 'gilt');
  if (axe) {
    const chop = (x: number, y: number, z: number): Vector3 => place(y, x, z);
    forge.forge(chop, HEAD.beard, 'damascene');
    forge.forge(chop, HEAD.hook, 'storm');
  } else {
    forge.forge(place, HEAD.face, 'burning');
    for (const side of SIDES) {
      const rib = (y: number, x: number, z: number): Vector3 => place(y, side * x, z * FIT.flange);
      forge.forge(rib, HEAD.rib, 'damascene');
    }
  }
  jewel(forge, centre, axe ? HEAD.pin : HEAD.jewel * height, axe ? HEAD.jewel : HEAD.boss * FIT.shield * scale, axe);
}

function isGeometry(value: unknown): value is BufferGeometry {
  return value instanceof BufferGeometry;
}

function shaftCentre(template: Object3D, box: Box3): Vector3 {
  const cut: Box3 = new Box3();
  const y: number = box.max.y * FIT.shaft;
  const a: Vector3 = new Vector3();
  const b: Vector3 = new Vector3();
  const contact: Vector3 = new Vector3();
  template.traverse((node: Object3D): void => {
    if (!(node instanceof Mesh)) return;
    const geometry: unknown = node.geometry;
    if (!isGeometry(geometry)) return;
    const positions = geometry.attributes['position'];
    if (positions === undefined) return;
    const indices = geometry.index;
    const count: number = indices?.count ?? positions.count;
    const corner = (point: Vector3, index: number): Vector3 => point.fromBufferAttribute(positions, indices?.getX(index) ?? index).applyMatrix4(node.matrixWorld);
    for (let i: number = 0; i + 2 < count; i += 3) {
      corner(a, i + 2);
      for (let j: number = i; j < i + 3; j++) {
        corner(b, j);
        if ((a.y < y) !== (b.y < y)) cut.expandByPoint(contact.lerpVectors(a, b, (y - a.y) / (b.y - a.y)));
        a.copy(b);
      }
    }
  });
  return cut.isEmpty() ? new Vector3(0, y, 0) : cut.getCenter(new Vector3());
}

function bowCentre(box: Box3): Vector3 {
  const centre: Vector3 = box.getCenter(new Vector3());
  centre.x = box.max.x * FIT.arm;
  centre.y += (box.max.y - box.min.y) * FIT.railHeight;
  return centre;
}

function weaponKind(content: Content, def: AttachmentDef): WeaponKind | null {
  for (const base of content.itemBases.values()) {
    if (base.visual === def.id && base.weaponKind !== null) return base.weaponKind;
  }
  return null;
}

export function fitWeapon(template: Object3D, content: Content, def: AttachmentDef, dresser: Dresser): void {
  const kind: WeaponKind | null = weaponKind(content, def);
  if (kind === null) return;
  template.updateMatrixWorld(true);
  const box: Box3 = actorBounds(template, new Box3());
  if ((kind === 'crossbow' ? box.max.x : box.max.y) < FIT.minimum) return;
  const forge: WeaponForge = new WeaponForge();
  switch (kind) {
    case 'blade':
    case 'greatsword':
      blade(forge, box, kind === 'greatsword');
      break;
    case 'staff':
      staff(forge, box, shaftCentre(template, box));
      break;
    case 'axe':
    case 'blunt':
      head(forge, box, kind === 'axe');
      break;
    case 'crossbow':
      crossbow(forge, box, bowCentre(box));
      break;
  }
  const fittings = forge.mesh(dresser);
  fittings.applyMatrix4(template.matrix.clone().invert());
  template.add(fittings);
}
