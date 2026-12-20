import type { Camera, Object3D } from 'three';
import { BufferAttribute, BufferGeometry, DataTexture, InterleavedBuffer, InterleavedBufferAttribute, Material, Mesh, RedFormat, RGBAFormat, RGFormat, SkinnedMesh, Texture } from 'three';

const CORNERS = 3;
const BLANK_BYTES = 4;
const MORPHED = ['position', 'normal', 'color'] as const;

type Vertices = BufferAttribute | InterleavedBufferAttribute;

export interface FirstDrawRenderer {
  readonly properties: { get(object: unknown): unknown };
  render(scene: Object3D, camera: Camera): void;
}

export interface FirstDraws {
  note(posed: Object3D, drawn: () => void): void;
  draw(scene: Object3D, camera: Camera): boolean;
  dispose(): void;
}

interface Waiting {
  readonly mesh: Mesh<BufferGeometry, Material>;
  readonly program: object;
  readonly drawn: () => void;
}

function isVertices(value: unknown): value is Vertices {
  return value instanceof BufferAttribute || value instanceof InterleavedBufferAttribute;
}

function isMaterial(value: unknown): value is Material {
  return value instanceof Material;
}

function isGeometry(value: unknown): value is BufferGeometry {
  return value instanceof BufferGeometry;
}

function isTexture(value: unknown): value is Texture {
  return value instanceof Texture;
}

function attributeLayout(name: string, value: unknown): string {
  if (!isVertices(value)) return name;
  const stride: number = value instanceof InterleavedBufferAttribute ? value.data.stride : value.itemSize;
  const offset: number = value instanceof InterleavedBufferAttribute ? value.offset : 0;
  return [name, value.array.constructor.name, value.itemSize, value.normalized, stride, offset].join(':');
}

export function layoutOf(geometry: BufferGeometry): string {
  return Object.entries(geometry.attributes).map(([name, value]: [string, unknown]): string => attributeLayout(name, value)).toSorted().join('|');
}

export function oneTriangle(geometry: BufferGeometry): BufferGeometry {
  const small: BufferGeometry = new BufferGeometry();
  const shared: Map<InterleavedBuffer, InterleavedBuffer> = new Map<InterleavedBuffer, InterleavedBuffer>();
  const cut = (source: Vertices): Vertices => {
    if (source instanceof BufferAttribute) return new BufferAttribute(source.array.slice(0, CORNERS * source.itemSize).fill(0), source.itemSize, source.normalized);
    const { data } = source;
    const buffer: InterleavedBuffer = shared.get(data) ?? new InterleavedBuffer(data.array.slice(0, CORNERS * data.stride).fill(0), data.stride);
    shared.set(data, buffer);
    return new InterleavedBufferAttribute(buffer, source.itemSize, source.offset, source.normalized);
  };
  for (const [name, value] of Object.entries(geometry.attributes)) if (isVertices(value)) small.setAttribute(name, cut(value));
  for (const name of MORPHED) {
    const list: readonly Vertices[] | undefined = geometry.morphAttributes[name];
    if (list !== undefined) small.morphAttributes[name] = list.map(cut);
  }
  small.morphTargetsRelative = geometry.morphTargetsRelative;
  if (geometry.index !== null) small.setIndex(new BufferAttribute(geometry.index.array.slice(0, CORNERS).fill(0), 1));
  return small;
}

export function withBlankTextures(material: Material, blank: (texture: Texture) => Texture, work: () => void): void {
  const own: [string, Texture][] = [];
  for (const [name, value] of Object.entries(material)) if (isTexture(value)) own.push([name, value]);
  for (const [name, texture] of own) Reflect.set(material, name, blank(texture));
  try {
    work();
  } finally {
    for (const [name, texture] of own) Reflect.set(material, name, texture);
  }
}

function programOf(renderer: FirstDrawRenderer, material: Material): object | null {
  const held: unknown = renderer.properties.get(material);
  if (typeof held !== 'object' || held === null) return null;
  const program: unknown = Reflect.get(held, 'currentProgram');
  return typeof program === 'object' ? program : null;
}

function isReady(program: object): boolean {
  const check: unknown = Reflect.get(program, 'isReady');
  return typeof check === 'function' && Reflect.apply(check, program, []) === true;
}

export function createFirstDraws(renderer: FirstDrawRenderer): FirstDraws {
  const seen: WeakMap<object, Set<string>> = new WeakMap<object, Set<string>>();
  const blanks: Map<string, Texture> = new Map<string, Texture>();
  const waiting: Waiting[] = [];
  const blank = (texture: Texture): Texture => {
    const format = texture.format === RGFormat || texture.format === RedFormat ? texture.format : RGBAFormat;
    const key: string = [format, texture.channel, texture.colorSpace].join(' ');
    const known: Texture | undefined = blanks.get(key);
    if (known !== undefined) return known;
    const made: DataTexture = new DataTexture(new Uint8Array(BLANK_BYTES), 1, 1, format);
    made.channel = texture.channel;
    made.colorSpace = texture.colorSpace;
    made.needsUpdate = true;
    blanks.set(key, made);
    return made;
  };
  const isNew = (program: object, layout: string): boolean => {
    const layouts: Set<string> = seen.get(program) ?? new Set<string>();
    seen.set(program, layouts);
    if (layouts.has(layout)) return false;
    layouts.add(layout);
    return true;
  };
  const finish = (entry: Waiting): void => {
    entry.mesh.geometry.dispose();
    entry.drawn();
  };
  return {
    note(posed: Object3D, drawn: () => void): void {
      const fresh: Omit<Waiting, 'drawn'>[] = [];
      posed.traverse((node: Object3D): void => {
        if (!(node instanceof Mesh) || node instanceof SkinnedMesh) return;
        const material: unknown = node.material;
        const geometry: unknown = node.geometry;
        if (!isMaterial(material) || !isGeometry(geometry)) return;
        const program: object | null = programOf(renderer, material);
        if (program === null || !isNew(program, layoutOf(geometry))) return;
        const mesh: Mesh<BufferGeometry, Material> = new Mesh<BufferGeometry, Material>(oneTriangle(geometry), material);
        mesh.frustumCulled = false;
        fresh.push({ mesh, program });
      });
      if (fresh.length === 0) {
        drawn();
        return;
      }
      let left: number = fresh.length;
      const one = (): void => {
        left -= 1;
        if (left === 0) drawn();
      };
      for (const entry of fresh) waiting.push({ ...entry, drawn: one });
    },
    draw(scene: Object3D, camera: Camera): boolean {
      const at: number = waiting.findIndex((entry: Waiting): boolean => isReady(entry.program));
      const next: Waiting | undefined = waiting[at];
      if (next === undefined) return false;
      waiting.splice(at, 1);
      scene.add(next.mesh);
      try {
        withBlankTextures(next.mesh.material, blank, (): void => renderer.render(scene, camera));
      } finally {
        next.mesh.removeFromParent();
        finish(next);
      }
      return true;
    },
    dispose(): void {
      for (const entry of waiting.splice(0)) finish(entry);
      for (const texture of blanks.values()) texture.dispose();
      blanks.clear();
    },
  };
}
