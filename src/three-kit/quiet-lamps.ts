import type { Material, Matrix4, Scene } from 'three';
import { Color, Vector3 } from 'three';

export interface LampRenderer {
  readonly properties: { get(object: object): unknown };
  readonly renderLists: { get(scene: Scene, depth: number): { readonly opaque: readonly { readonly material: Material }[] } };
}

const quiet: WeakSet<object> = new WeakSet<object>();

function part(holder: unknown, name: string): unknown {
  return typeof holder === 'object' && holder !== null ? Reflect.get(holder, name) : undefined;
}

function dark({ r, g, b }: Color): boolean {
  return r === 0 && g === 0 && b === 0;
}

function quieten(lamp: unknown): boolean {
  if (typeof lamp !== 'object' || lamp === null || quiet.has(lamp)) return false;
  const color: unknown = part(lamp, 'color');
  const position: unknown = part(lamp, 'position');
  if (!(color instanceof Color) || !(position instanceof Vector3)) return false;
  const seenFrom: (view: Matrix4) => Vector3 = position.applyMatrix4.bind(position);
  position.applyMatrix4 = (view: Matrix4): Vector3 => (dark(color) ? position.set(0, 0, 0) : seenFrom(view));
  quiet.add(lamp);
  return true;
}

function lampsOf(renderer: LampRenderer, scene: Scene): readonly unknown[] {
  for (const { material } of renderer.renderLists.get(scene, 0).opaque) {
    const lamps: unknown = part(part(part(renderer.properties.get(material), 'uniforms'), 'pointLights'), 'value');
    if (Array.isArray(lamps) && lamps.length > 0) return lamps;
  }
  return [];
}

export function quietLamps(renderer: LampRenderer, scene: Scene): number {
  let quieted: number = 0;
  for (const lamp of lampsOf(renderer, scene)) if (quieten(lamp)) quieted += 1;
  return quieted;
}
