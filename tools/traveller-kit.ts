import { Color, OctahedronGeometry, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { ClothPart, Soup } from './mage-cloth-shape.ts';
import { carved, piping, placedOn, stud } from './mage-notions.ts';
import { girthOf, onField, type Field, type Spot } from './mage-tailor.ts';
import type { Ornament } from './traveller-regalia.ts';

type Pad = readonly [width: number, height: number, depth: number, radius: number, x: number, y: number, stand: number];
type Mark = readonly [x: number, y: number, stand: number];

const MM: number = 0.001;
const BODY = { low: 1.09, high: 1.22, step: 0.01, angles: 64, middle: -0.046, reach: 0.23, passes: 2 } as const;
const KIT = {
  place: [[54, 1, 0.11], [-141, 0.86, -0.13]], seat: 1.157, lap: 0.006, hanger: 43,
  wrap: [110, 116, 46, 14, 0, -13, 20], inset: [98, 96, 31, 11, 0, -19, 32],
  lid: [119, 56, 56, 10, 0, 21, 24], flap: [112, 46, 11, 5, 0, 14, 51],
  tongue: [24, 58, 8, 4, 0, -18, 55], catch: [35, 21, 8, 4, 0, -22, 59],
  slot: [25, 13, 7, 2, 0, -22, 61], inlay: [11, 14, 4], pin: 3.5, thread: 1.45,
  border: [[-49, 30, 57], [-48, 6, 57], [-39, 0, 57], [0, -3, 57], [39, 0, 57], [48, 6, 57], [49, 30, 57]],
  hangers: [-37, 37], anchors: [-40, 40], segments: 1,
} as const;
const HIDE = { dark: '#321e1d', saddle: '#8a472d', fold: '#653126', bright: '#e8b461', metal: '#a76636', glass: '#42dfdb' } as const;

function pouch(body: Field, angle: number, scale: number, tilt: number): Ornament[] {
  const at: Vector3 = onField(body, angle, KIT.seat, KIT.lap);
  const across: Vector3 = onField(body, angle + 1, KIT.seat, 0).sub(onField(body, angle - 1, KIT.seat, 0)).normalize();
  const normal: Vector3 = across.clone().cross(new Vector3(0, 1, 0)).normalize();
  const up: Vector3 = normal.clone().cross(across).addScaledVector(across, tilt).normalize();
  const unit: number = scale * MM;
  const point = (x: number, y: number, z: number): Vector3 =>
    new Vector3(x, y, z).multiplyScalar(unit).applyMatrix4(placedOn({ at, normal }, up));
  const finish = (cut: ClothPart, hue: string): Ornament => ({ cut, color: new Color(hue), pin: at });
  const form = ([width, height, depth, radius, x, y, z]: Pad, hue: string, mat: string = 'strap'): Ornament => {
    const box = new RoundedBoxGeometry(width * unit, height * unit, depth * unit, KIT.segments, radius * unit);
    return finish(carved(box, mat, placedOn({ at: point(x, y, z), normal }, up)), hue);
  };
  const kit: Ornament[] = [
    form(KIT.wrap, HIDE.dark), form(KIT.inset, HIDE.fold), form(KIT.lid, HIDE.dark), form(KIT.flap, HIDE.saddle),
    form(KIT.tongue, HIDE.dark), form(KIT.catch, HIDE.bright, 'trim'), form(KIT.slot, HIDE.fold),
    finish(piping('trim', KIT.border.map(([x, y, z]: Mark): Vector3 => point(x, y, z)), KIT.thread * unit), HIDE.metal),
  ];
  for (const x of KIT.hangers) kit.push(form([18, 66, 26, 6, x, KIT.hanger / scale, 4], HIDE.fold));
  for (const x of KIT.anchors) {
    const rivet: Spot = { at: point(x, 10, 56), normal };
    kit.push(finish(stud('trim', rivet, unit * KIT.pin, unit * KIT.pin), HIDE.bright));
  }
  const [wide, tall, deep] = KIT.inlay;
  const gem = new OctahedronGeometry(unit).scale(wide, tall, deep);
  kit.push(finish(carved(gem, 'trim', placedOn({ at: point(0, 16, 57), normal }, up)), HIDE.bright));
  kit.push(finish(carved(gem.scale(0.66, 0.66, 1), 'trim', placedOn({ at: point(0, 16, 59), normal }, up)), HIDE.glass));
  return kit;
}

export function beltKit(soup: Soup): Ornament[] {
  const body: Field = girthOf(soup, BODY);
  return KIT.place.flatMap(([angle, scale, tilt]): Ornament[] => pouch(body, angle, scale, tilt));
}
