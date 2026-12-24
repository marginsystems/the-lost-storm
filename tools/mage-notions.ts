import { CatmullRomCurve3, ExtrudeGeometry, Matrix4, Shape, SphereGeometry, TubeGeometry, Vector3 } from 'three';
import type { BufferGeometry } from 'three';
import type { ClothPart } from './mage-cloth-shape.ts';
import { addVertex, emptyPart } from './mage-cloth-shape.ts';
import { mix, need, raised, sewn, sheet, softened, steps, type Cloth, type Facing, type Grid, type Spot } from './mage-tailor.ts';

const NOTIONS = {
  stud: { around: 10, up: 4 },
  tube: { sides: 6 },
  perWave: 8,
  bow: { around: 18, across: 4, pinch: 0.32, rear: 0.7, knotWide: 0.16, knotTall: 0.36, knotDeep: 0.5, tailRows: 7, tailLean: 0.42, tailWave: 0.16, tailWide: 0.62, notch: 0.12 },
} as const;

export function placedOn(spot: Spot, up: Vector3, lift: number = 0): Matrix4 {
  const out: Vector3 = spot.normal.clone().normalize();
  const right: Vector3 = up.clone().cross(out).normalize();
  return new Matrix4().makeBasis(right, out.clone().cross(right), out).setPosition(raised(spot, lift));
}

export function carved(geometry: BufferGeometry, material: string, place: Matrix4): ClothPart {
  const part: ClothPart = emptyPart(material);
  const [position, uv, order] = [geometry.getAttribute('position'), geometry.getAttribute('uv'), geometry.getIndex()];
  for (let index: number = 0; index < position.count; index += 1) addVertex(part, new Vector3().fromBufferAttribute(position, index).applyMatrix4(place), new Vector3(0, 1, 0), uv.getX(index), uv.getY(index));
  for (let slot: number = 0; slot < (order?.count ?? position.count); slot += 1) part.indices.push(order?.getX(slot) ?? slot);
  return softened(part);
}

export function stud(material: string, spot: Spot, radius: number, tall: number): ClothPart {
  const { around, up } = NOTIONS.stud;
  const dome: SphereGeometry = new SphereGeometry(1, around, up, 0, Math.PI * 2, 0, Math.PI / 2);
  dome.rotateX(Math.PI / 2).scale(radius, radius, tall);
  return carved(dome, material, placedOn(spot, new Vector3(0, 1, 0.001)));
}

export function piping(material: string, path: readonly Vector3[], radius: number, closed: boolean = false, sides: number = NOTIONS.tube.sides): ClothPart {
  const curve: CatmullRomCurve3 = new CatmullRomCurve3([...path], closed, 'centripetal');
  return carved(new TubeGeometry(curve, Math.max(2, path.length * 2 - 2), radius, sides, closed), material, new Matrix4());
}

export function emblem(material: string, outline: Shape, spot: Spot, { size, deep, up = new Vector3(0, 1, 0.001), lift = 0 }: { readonly size: number; readonly deep: number; readonly up?: Vector3; readonly lift?: number }): ClothPart {
  const body: ExtrudeGeometry = new ExtrudeGeometry(outline, { depth: deep / size, bevelEnabled: true, bevelThickness: deep / size / 2, bevelSize: 0.05, bevelSegments: 2, curveSegments: 10 });
  return carved(body.scale(size, size, size), material, placedOn(spot, up, lift));
}

export function heart(): Shape {
  const shape: Shape = new Shape();
  shape.moveTo(0, -0.5);
  shape.bezierCurveTo(-0.62, -0.05, -0.6, 0.46, -0.28, 0.46);
  shape.bezierCurveTo(-0.1, 0.46, 0, 0.32, 0, 0.2);
  shape.bezierCurveTo(0, 0.32, 0.1, 0.46, 0.28, 0.46);
  shape.bezierCurveTo(0.6, 0.46, 0.62, -0.05, 0, -0.5);
  return shape;
}

export function evenly(path: readonly Spot[], count: number): readonly Spot[] {
  const run: number[] = [0];
  for (let index: number = 1; index < path.length; index += 1) run.push(need(run[index - 1], 'run') + need(path[index], 'spot').at.distanceTo(need(path[index - 1], 'spot').at));
  const whole: number = need(run.at(-1), 'length');
  return steps(count).map((share: number): Spot => {
    const far: number = share * whole;
    const next: number = Math.max(1, run.findIndex((value: number): boolean => value >= far - 1e-12));
    const [before, after] = [need(path[next - 1], 'spot'), need(path[next], 'spot')];
    const span: number = need(run[next], 'run') - need(run[next - 1], 'run');
    const part: number = span === 0 ? 0 : (far - need(run[next - 1], 'run')) / span;
    return { at: before.at.clone().lerp(after.at, part), normal: before.normal.clone().lerp(after.normal, part).normalize() };
  });
}

export interface FrillPlan {
  readonly width: number;
  readonly waves: number;
  readonly swing: number;
  readonly lift: number;
  readonly stand: number;
  readonly rows?: number;
  readonly taper?: number;
}

export function frill(path: readonly Spot[], side: Facing, { width, waves, swing, lift, stand, rows = 3, taper = 0 }: FrillPlan): Cloth {
  const line: readonly Spot[] = evenly(path, waves * NOTIONS.perWave);
  const last: number = line.length - 1;
  const grid: Grid = steps(rows).map((down: number): readonly Vector3[] => line.map((spot: Spot, index: number): Vector3 => {
    const along: Vector3 = need(line[Math.min(last, index + 1)], 'spot').at.clone().sub(need(line[Math.max(0, index - 1)], 'spot').at).normalize();
    const out: Vector3 = spot.normal.clone().cross(along).multiplyScalar(side).normalize();
    const share: number = index / last;
    const full: number = taper === 0 ? 1 : Math.min(1, Math.min(share, 1 - share) / taper) ** 0.6;
    const wave: number = Math.sin((index * Math.PI * 2) / NOTIONS.perWave);
    return raised(spot, lift + down * (stand + swing * wave) * full).addScaledVector(out, width * down * full);
  }));
  return { grid, facing: side > 0 ? -1 : 1 };
}

export interface BowPlan {
  readonly wide: number;
  readonly tall: number;
  readonly deep: number;
  readonly tilt: number;
  readonly tail: number;
}

export function bow(material: string, place: Matrix4, { wide, tall, deep, tilt, tail }: BowPlan): ClothPart {
  const { around, across, pinch, rear, knotWide, knotTall, knotDeep, tailRows, tailLean, tailWave, tailWide, notch } = NOTIONS.bow;
  const parts: ClothPart[] = [];
  for (const side of [-1, 1] as const) {
    const loop: Grid = steps(across).map((down: number): readonly Vector3[] => steps(around).map((share: number): Vector3 => {
      const turn: number = share * Math.PI * 2;
      const open: number = (1 - Math.cos(turn)) / 2;
      const half: number = tall * mix(pinch, 1, open) * (Math.sin(turn) < 0 ? mix(1, rear, Math.abs(Math.sin(turn))) : 1);
      return new Vector3(side * wide * open, half * (1 - 2 * down) + tilt * wide * open, deep * Math.sin(turn) * (0.35 + 0.65 * open));
    }));
    parts.push(sheet(material, { grid: loop, facing: side }, 1));
    if (tail > 0) {
      const strip: Grid = steps(tailRows).map((down: number): readonly Vector3[] => steps(2).map((share: number): Vector3 => {
        const half: number = tall * tailWide * mix(pinch, 1, Math.min(1, down * 1.6));
        const cut: number = down === 1 && share === 0.5 ? notch * tail : 0;
        const lean: number = tailLean * tail * down;
        return new Vector3(side * lean + half * (2 * share - 1), -tail * down + cut - side * (2 * share - 1) * half * tailLean, deep * 0.2 + tail * tailWave * Math.sin(down * Math.PI * 1.4));
      }));
      parts.push(sheet(material, { grid: strip, facing: 1 }, 1));
    }
  }
  const knot: SphereGeometry = new SphereGeometry(1, 10, 8);
  parts.push(carved(knot.scale(wide * knotWide, tall * knotTall * 1.6, deep * knotDeep), material, new Matrix4()));
  const whole: ClothPart = sewn(material, parts);
  for (let index: number = 0; index < whole.positions.length; index += 3) new Vector3().fromArray(whole.positions, index).applyMatrix4(place).toArray(whole.positions, index);
  return softened(whole);
}
