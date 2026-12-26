import type { Accessor, Document, Node, Primitive } from '@gltf-transform/core';
import { Vector3 } from 'three';
import { fitOver, followSkin, type FitOptions, type Influence, type PreparedBody } from './fit-over.ts';
import { softened } from './mage-tailor.ts';
import { smooth, type ClothPart } from './mage-cloth-shape.ts';
import { held, jointIn, required, type Shares, type Skinned } from './mage-worn-parts.ts';

const COLLAR: FitOptions = { gap: 0.007, depth: 0.019, reach: 0.031, blend: 0.012, follow: 0.026 };

const CALF = {
  low: 0.479, high: 0.569, leg: 0.092, centre: -0.051, width: 0.648, depth: 0.818,
} as const;

const BELTS = {
  upper: { centre: 1.21, seat: 1.2, width: 0.57, ease: 0 },
  lower: { centre: 1.152, seat: 1.159, width: 0.72, ease: 0.0035 },
  back: 0.114, takeIn: 0.009, spine: 0.006, flank: 0.065,
  front: 0.066, buckle: 0.112, relief: 0.56, inset: 0.003,
  clasp: 0.044, loop: 0.098, taper: 0.18,
} as const;

const SHOULDER = {
  lower: 1.419, upper: 1.495, start: 0.168, end: 0.214, fold: 0.016, drop: 0.023,
} as const;
const SAMPLE = 0.0005;

export function fitCollar(cut: ClothPart, neck: PreparedBody, follow: (at: Vector3) => Shares, joints: readonly string[]): Skinned {
  const fitted: ClothPart = softened({ ...cut, positions: fitOver(cut.positions, cut.indices, neck, COLLAR) });
  return held(fitted, (at: Vector3): Shares => {
    const shares: Influence[] = Array.from(follow(at), ([joint, weight]: [string, number]): Influence => ({ joint, weight }));
    const worn: Influence[] = required(followSkin(at.toArray(), [shares], neck, COLLAR)[0], 'collar influences');
    return new Map(worn.map(({ joint, weight }: Influence): [string, number] => [joint, weight]));
  }, (bone: string): number => jointIn(joints, bone));
}

export function settle(point: Vector3): Vector3 {
  const { x, y } = point;
  const side: number = smooth(SHOULDER.start, SHOULDER.end, Math.abs(x));
  const turn: number = side * smooth(SHOULDER.lower, SHOULDER.upper, y);
  point.x = x - Math.sign(x) * turn * SHOULDER.fold;
  point.y = y - turn * SHOULDER.drop;
  return point;
}

export function fitBelts(document: Document): void {
  for (const node of document.getRoot().listNodes()) {
    const name: string = node.getName();
    if (name !== 'Ranger_Belt_1' && name !== 'Ranger_Belt_2') continue;
    const strap = name === 'Ranger_Belt_1' ? BELTS.upper : BELTS.lower;
    for (const part of required(node.getMesh(), name).listPrimitives()) {
      const width: number = part.getMaterial()?.getName() === 'trim' ? 1 : strap.width;
      shape(part, (point: Vector3): Vector3 => {
        point.y = strap.seat + (point.y - strap.centre) * width;
        const rear: number = smooth(0, BELTS.back, -point.z);
        const front: number = smooth(BELTS.front, BELTS.buckle, point.z);
        const clasp: number = 1 - smooth(BELTS.clasp, BELTS.loop, Math.abs(point.x));
        const back: number = BELTS.takeIn + BELTS.spine * (1 - smooth(0, BELTS.flank, Math.abs(point.x)));
        point.x *= 1 - front * clasp * BELTS.taper;
        point.x += Math.sign(point.x) * strap.ease * (1 - smooth(0, BELTS.flank, Math.abs(point.z)));
        const tip: number = Math.max(0, point.z - BELTS.buckle);
        point.z += rear * back - front * BELTS.inset - tip * (1 - BELTS.relief);
        return point;
      });
    }
  }
}

function tuck(point: Vector3): Vector3 {
  const { x, y, z } = point;
  const cx: number = Math.sign(x) * CALF.leg;
  const share: number = 1 - smooth(CALF.low, CALF.high, y);
  point.x = x + (cx - x) * (1 - CALF.width) * share;
  point.z = z + (CALF.centre - z) * (1 - CALF.depth) * share;
  return point;
}

export function shape(part: Primitive, adjust: (point: Vector3) => Vector3): void {
  const pos: Accessor = required(part.getAttribute('POSITION'), 'garment');
  const normal: Accessor = required(part.getAttribute('NORMAL'), 'garment normals');
  for (let index: number = 0; index < pos.getCount(); index += 1) {
    const at: Vector3 = new Vector3().fromArray(pos.getElement(index, []));
    const fitted: Vector3 = adjust(at.clone());
    if (fitted.equals(at)) continue;
    const gradient = (axis: number): Vector3 => {
      const plus: Vector3 = at.clone().setComponent(axis, at.getComponent(axis) + SAMPLE);
      const minus: Vector3 = at.clone().setComponent(axis, at.getComponent(axis) - SAMPLE);
      return adjust(plus).sub(adjust(minus));
    };
    const dx: Vector3 = gradient(0);
    const dy: Vector3 = gradient(1);
    const dz: Vector3 = gradient(2);
    const n: Vector3 = new Vector3().fromArray(normal.getElement(index, []));
    const tilt: Vector3 = dy.clone().cross(dz).multiplyScalar(n.x).addScaledVector(dz.clone().cross(dx), n.y).addScaledVector(dx.clone().cross(dy), n.z);
    pos.setElement(index, fitted.toArray());
    normal.setElement(index, tilt.normalize().toArray());
  }
}

export function tailorFit(document: Document): void {
  const nodes: readonly Node[] = document.getRoot().listNodes();
  for (const node of nodes) {
    const name: string = node.getName();
    if (name !== 'Peasant_Legs' && name !== 'Traveller_Body') continue;
    for (const part of required(node.getMesh(), name).listPrimitives()) shape(part, name === 'Peasant_Legs' ? tuck : settle);
  }
}
