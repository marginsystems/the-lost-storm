import { Texture } from 'three';
import type { Loader, TextureSource } from 'three';

type PictureSource = TextureSource<unknown>;

export const EMBEDDED_IMAGES = {
  name: 'storm_shared_embedded_images',
  types: ['image/png', 'image/jpeg', 'image/webp'],
} as const;

const SHARED_TYPES: ReadonlySet<string> = new Set<string>(EMBEDDED_IMAGES.types);

export type ImageDigest = (bytes: ArrayBuffer) => Promise<string>;

export interface ImageParser {
  readonly textureLoader: Loader;
  getDependency(type: 'bufferView', index: number): Promise<unknown>;
  loadImageSource(sourceIndex: number, loader: Loader): Promise<Texture>;
}

export interface EmbeddedImagePlugin {
  readonly name: string;
  beforeRoot(): Promise<void>;
}

export interface EmbeddedImages {
  plugin(parser: ImageParser): EmbeddedImagePlugin;
  reused(): number;
}

export interface EmbeddedImage {
  readonly index: number;
  readonly bufferView: number;
  readonly mimeType: string;
}

type Kept = { readonly kind: 'loading'; readonly source: Promise<PictureSource | null> } | { readonly kind: 'kept'; readonly source: WeakRef<PictureSource> };

export function embeddedImagesOf(json: unknown): readonly EmbeddedImage[] {
  if (json === null || typeof json !== 'object') return [];
  const images: unknown = Reflect.get(json, 'images');
  if (!Array.isArray(images)) return [];
  const list: readonly unknown[] = images;
  const found: EmbeddedImage[] = [];
  list.forEach((image: unknown, index: number): void => {
    if (image === null || typeof image !== 'object') return;
    const bufferView: unknown = Reflect.get(image, 'bufferView');
    const mimeType: unknown = Reflect.get(image, 'mimeType');
    if (typeof bufferView !== 'number' || typeof mimeType !== 'string' || !SHARED_TYPES.has(mimeType)) return;
    found.push({ index, bufferView, mimeType });
  });
  return found;
}

export async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const digest: Uint8Array = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, (byte: number): string => byte.toString(16).padStart(2, '0')).join('');
}

function keptSource(kept: Kept | undefined): Promise<PictureSource | null> | null {
  if (kept === undefined) return null;
  if (kept.kind === 'loading') return kept.source;
  const source: PictureSource | undefined = kept.source.deref();
  return source === undefined ? null : Promise.resolve(source);
}

function sharing(source: PictureSource, mimeType: string): Texture {
  const texture: Texture = new Texture();
  texture.source = source;
  texture.userData = { mimeType };
  return texture;
}

export function createEmbeddedImages(digest: ImageDigest): EmbeddedImages {
  const kept: Map<string, Kept> = new Map<string, Kept>();
  let reused: number = 0;

  const settle = async (key: string, entry: Kept & { readonly kind: 'loading' }): Promise<void> => {
    const found: PictureSource | null = await entry.source;
    if (kept.get(key) !== entry) return;
    if (found === null) kept.delete(key);
    else kept.set(key, { kind: 'kept', source: new WeakRef(found) });
  };

  const remember = (key: string, loading: Promise<Texture>): void => {
    const source: Promise<PictureSource | null> = loading.then(
      (texture: Texture): PictureSource => texture.source,
      (): null => null,
    );
    const entry: Kept & { readonly kind: 'loading' } = { kind: 'loading', source };
    kept.set(key, entry);
    void settle(key, entry);
  };

  return {
    plugin(parser: ImageParser): EmbeddedImagePlugin {
      const own = (cache: object, image: EmbeddedImage): Promise<Texture> => {
        Reflect.deleteProperty(cache, image.index);
        return parser.loadImageSource(image.index, parser.textureLoader);
      };
      const share = async (cache: object, image: EmbeddedImage): Promise<void> => {
        const bytes: unknown = await parser.getDependency('bufferView', image.bufferView);
        if (!(bytes instanceof ArrayBuffer)) return;
        const hash: string | null = await digest(bytes).catch((): null => null);
        if (hash === null) return;
        const key: string = `${image.mimeType}:${hash}`;
        const known: Promise<PictureSource | null> | null = keptSource(kept.get(key));
        if (known === null) {
          remember(key, parser.loadImageSource(image.index, parser.textureLoader));
          return;
        }
        Reflect.set(
          cache,
          image.index,
          known.then((source: PictureSource | null): Texture | Promise<Texture> => {
            if (source === null) return own(cache, image);
            reused += 1;
            return sharing(source, image.mimeType);
          }),
        );
      };
      return {
        name: EMBEDDED_IMAGES.name,
        async beforeRoot(): Promise<void> {
          const cache: unknown = Reflect.get(parser, 'sourceCache');
          if (cache === null || typeof cache !== 'object') return;
          await Promise.all(embeddedImagesOf(Reflect.get(parser, 'json')).map((image: EmbeddedImage): Promise<void> => share(cache, image)));
        },
      };
    },
    reused(): number {
      return reused;
    },
  };
}
