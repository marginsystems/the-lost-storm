import type { Accessor, Document, Material, Node, Primitive } from '@gltf-transform/core';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { Color, Matrix4, Triangle, Vector3 } from 'three';
import { loadContent } from '../sim/content/content.ts';
import type { Content, PropDef, SurfaceDef, ZoneDef } from '../sim/content/types.ts';
import { zoneBakeScene } from '../src/render/zone-bake-scene.ts';

const USAGE = 'usage: node tools/prop-light.ts <zone>';
const PROP_LIGHT = { texels: 128, channels: 3, full: 255, digits: 4, red: 0.2126, green: 0.7152, blue: 0.0722 } as const;

export interface Patch {
  readonly area: number;
  readonly light: number;
}

export interface LightReader {
  surface(id: string): Promise<number>;
  prop(def: PropDef): Promise<number>;
}

export function luminance(color: Color): number {
  return color.r * PROP_LIGHT.red + color.g * PROP_LIGHT.green + color.b * PROP_LIGHT.blue;
}

export function meanLight(id: string, patches: readonly Patch[]): number {
  const area: number = patches.reduce((sum: number, patch: Patch): number => sum + patch.area, 0);
  const light: number = patches.reduce((sum: number, patch: Patch): number => sum + patch.light * patch.area, 0) / area;
  if (!Number.isFinite(light)) throw new Error(`${id} has no surface to measure`);
  return light;
}

async function meanColor(image: string | Uint8Array): Promise<Color> {
  const { texels, channels, full } = PROP_LIGHT;
  const pixels: Uint8Array = await sharp(image).resize(texels, texels, { fit: 'fill' }).removeAlpha().toColourspace('srgb').raw().toBuffer();
  const sum: Color = new Color(0, 0, 0);
  const texel: Color = new Color();
  for (let at: number = 0; at < pixels.length; at += channels) sum.add(texel.setRGB((pixels[at] ?? 0) / full, (pixels[at + 1] ?? 0) / full, (pixels[at + 2] ?? 0) / full).convertSRGBToLinear());
  return sum.multiplyScalar(channels / pixels.length);
}

async function ownColor(material: Material): Promise<Color> {
  const [red, green, blue]: readonly number[] = material.getBaseColorFactor();
  const image: Uint8Array | null = material.getBaseColorTexture()?.getImage() ?? null;
  return (image === null ? new Color(1, 1, 1) : await meanColor(image)).multiply(new Color().setRGB(red, green, blue));
}

function areaOf(primitive: Primitive, placed: Matrix4): number {
  const positions: Accessor | null = primitive.getAttribute('POSITION');
  if (positions === null) return 0;
  const indices: Accessor | null = primitive.getIndices();
  const corner = (at: number, into: Vector3): Vector3 => into.fromArray(positions.getElement(indices === null ? at : indices.getScalar(at), [0, 0, 0])).applyMatrix4(placed);
  const face: Triangle = new Triangle(new Vector3(), new Vector3(), new Vector3());
  let area: number = 0;
  for (let at: number = 0; at < (indices ?? positions).getCount(); at += 3) {
    corner(at, face.a);
    corner(at + 1, face.b);
    corner(at + 2, face.c);
    area += face.getArea();
  }
  return area;
}

export function createLightReader(content: Content): LightReader {
  const io: NodeIO = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const surfaces: Map<string, Promise<Color>> = new Map<string, Promise<Color>>();
  const models: Map<string, Promise<Document>> = new Map<string, Promise<Document>>();

  const surfaceColor = (id: string): Promise<Color> => {
    const def: SurfaceDef | undefined = content.surfaces.get(id);
    if (def === undefined) throw new Error(`No surface ${id}`);
    const known: Promise<Color> = surfaces.get(id) ?? meanColor(`public/${def.color}`).then((mean: Color): Color => mean.multiply(new Color(def.tint)));
    surfaces.set(id, known);
    return known;
  };

  const modelOf = async (path: string): Promise<Document> => {
    await MeshoptDecoder.ready;
    const known: Promise<Document> = models.get(path) ?? io.read(`public/${path}`);
    models.set(path, known);
    return known;
  };

  const patchOf = async (def: PropDef, primitive: Primitive, placed: Matrix4): Promise<Patch> => {
    const material: Material | null = primitive.getMaterial();
    if (material === null) throw new Error(`${def.id} has a part with no material`);
    const worn: string | undefined = def.surfaces[material.getName()];
    const color: Color = (worn === undefined ? await ownColor(material) : await surfaceColor(worn)).clone();
    if (def.tint !== null) color.multiply(new Color(def.tint));
    return { area: areaOf(primitive, placed), light: luminance(color) * (def.gain ?? 1) };
  };

  return {
    surface: async (id: string): Promise<number> => luminance(await surfaceColor(id)),
    prop: async (def: PropDef): Promise<number> => {
      const document: Document = await modelOf(def.model);
      const patches: readonly Patch[] = await Promise.all(
        document.getRoot().listNodes().flatMap((node: Node): readonly Promise<Patch>[] => {
          const placed: Matrix4 = new Matrix4().fromArray(node.getWorldMatrix());
          return (node.getMesh()?.listPrimitives() ?? []).map((primitive: Primitive): Promise<Patch> => patchOf(def, primitive, placed));
        }),
      );
      return meanLight(def.id, patches);
    },
  };
}

export function standingProps(content: Content, zone: ZoneDef): readonly PropDef[] {
  const ids: ReadonlySet<string> = new Set<string>(zoneBakeScene(content, zone).placements.map((placement): string => placement.prop));
  return [...ids].flatMap((id: string): PropDef[] => {
    const def: PropDef | undefined = content.props.get(id);
    return def === undefined ? [] : [def];
  });
}

async function main(): Promise<void> {
  const content: Content = loadContent();
  const zone: ZoneDef | undefined = content.zones.get(process.argv[2] ?? '');
  if (zone === undefined) {
    console.error(USAGE);
    process.exitCode = 1;
    return;
  }
  const reader: LightReader = createLightReader(content);
  const rows: readonly (readonly [string, number])[] = await Promise.all(standingProps(content, zone).map(async (def: PropDef): Promise<readonly [string, number]> => [def.id, await reader.prop(def)]));
  for (const [id, light] of rows.toSorted((a: readonly [string, number], b: readonly [string, number]): number => a[1] - b[1])) console.log(`${light.toFixed(PROP_LIGHT.digits)} ${id}`);
}

if (import.meta.main) await main();
