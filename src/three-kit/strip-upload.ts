import type { Texture } from 'three';
import { LinearFilter, NearestFilter, RGBAFormat, UnsignedByteType } from 'three';

export const STRIP_UPLOAD = {
  stripBytes: 4 * 1024 * 1024,
  bytesPerTexel: 4,
} as const;

export interface StripState {
  activeTexture(slot: number): void;
  bindTexture: (type: number, texture: WebGLTexture, slot?: number) => void;
  unbindTexture(): void;
  pixelStorei(name: number, value: number | boolean): void;
  getParameter(name: number): unknown;
}

export interface StripRenderer {
  readonly properties: { get(object: unknown): unknown };
  readonly state: StripState;
  readonly capabilities: { readonly maxTextureSize: number };
  initTexture(texture: Texture): void;
  getContext(): unknown;
}

export interface StripRows {
  readonly from: number;
  readonly rows: number;
}

export interface TextureStrips {
  next(): boolean;
  finish(): void;
}

export interface StripPlatform {
  bitmap(image: unknown): image is ImageBitmap;
  webgl2(gl: unknown): gl is WebGL2RenderingContext;
  glTexture(value: unknown): value is WebGLTexture;
}

interface Guard {
  readonly pending: Map<WebGLTexture, TextureStrips>;
  readonly bind: StripState['bindTexture'];
  readonly guarded: StripState['bindTexture'];
  writing: boolean;
}

const guards: WeakMap<StripRenderer, Guard> = new WeakMap<StripRenderer, Guard>();
interface Job {
  readonly image: ImageBitmap;
  readonly live: () => boolean;
  readonly join: (member: Texture) => void;
}

const jobs: WeakMap<TextureStrips, Job> = new WeakMap<TextureStrips, Job>();

export const BROWSER_STRIPS: StripPlatform = {
  bitmap(image: unknown): image is ImageBitmap {
    return typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap;
  },
  webgl2(gl: unknown): gl is WebGL2RenderingContext {
    return typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
  },
  glTexture(value: unknown): value is WebGLTexture {
    return typeof WebGLTexture !== 'undefined' && value instanceof WebGLTexture;
  },
};

function plainImage(texture: Texture): boolean {
  const kinds: readonly string[] = ['isRenderTargetTexture', 'isCubeTexture', 'isDataTexture', 'isCompressedTexture', 'isVideoTexture', 'isDataArrayTexture', 'isData3DTexture', 'isExternalTexture', 'isDepthTexture'];
  return kinds.every((kind: string): boolean => Reflect.get(texture, kind) !== true);
}

function mipmapped(texture: Texture): boolean {
  return texture.generateMipmaps && texture.minFilter !== NearestFilter && texture.minFilter !== LinearFilter;
}

export function stripRows(width: number, height: number, stripBytes: number = STRIP_UPLOAD.stripBytes): readonly StripRows[] {
  const perStrip: number = Math.max(1, Math.floor(stripBytes / (width * STRIP_UPLOAD.bytesPerTexel)));
  const strips: StripRows[] = [];
  for (let from: number = 0; from < height; from += perStrip) strips.push({ from, rows: Math.min(perStrip, height - from) });
  return strips;
}

export function stripPlan(texture: Texture, maxSize: number, platform: StripPlatform = BROWSER_STRIPS): readonly StripRows[] | null {
  const image: unknown = texture.image;
  if (!platform.bitmap(image) || !plainImage(texture) || texture.format !== RGBAFormat || texture.type !== UnsignedByteType || texture.flipY || texture.mipmaps.length > 0 || texture.version === 0 || !texture.source.dataReady) return null;
  const { width, height } = image;
  if (width <= 0 || height <= 0 || width > maxSize || height > maxSize) return null;
  const strips: readonly StripRows[] = stripRows(width, height);
  return strips.length > 1 ? strips : null;
}

function guardOf(renderer: StripRenderer): Guard {
  const known: Guard | undefined = guards.get(renderer);
  if (known !== undefined) return known;
  const pending: Map<WebGLTexture, TextureStrips> = new Map<WebGLTexture, TextureStrips>();
  const bind: StripState['bindTexture'] = renderer.state.bindTexture;
  const guard: Guard = {
    pending,
    bind,
    guarded: (type: number, texture: WebGLTexture, slot?: number): void => {
      if (!guard.writing) pending.get(texture)?.finish();
      bind(type, texture, slot);
    },
    writing: false,
  };
  guards.set(renderer, guard);
  return guard;
}

function hold(renderer: StripRenderer, guard: Guard, target: WebGLTexture, strips: TextureStrips): void {
  guard.pending.set(target, strips);
  if (renderer.state.bindTexture === guard.bind) renderer.state.bindTexture = guard.guarded;
}

function release(renderer: StripRenderer, guard: Guard, target: WebGLTexture, owner: TextureStrips): void {
  if (guard.pending.get(target) !== owner) return;
  guard.pending.delete(target);
  if (guard.pending.size === 0 && renderer.state.bindTexture === guard.guarded) renderer.state.bindTexture = guard.bind;
}

function glTextureOf(renderer: StripRenderer, texture: Texture, platform: StripPlatform): WebGLTexture | null {
  const held: unknown = renderer.properties.get(texture);
  if (held === null || typeof held !== 'object') return null;
  const gl: unknown = Reflect.get(held, '__webglTexture');
  return platform.glTexture(gl) ? gl : null;
}

function activeUnitOf(renderer: StripRenderer, gl: WebGL2RenderingContext): number {
  const value: unknown = renderer.state.getParameter(gl.ACTIVE_TEXTURE);
  return typeof value === 'number' ? value : gl.TEXTURE0;
}

function skipRowsOf(renderer: StripRenderer, gl: WebGL2RenderingContext): number {
  const value: unknown = renderer.state.getParameter(gl.UNPACK_SKIP_ROWS);
  return typeof value === 'number' ? value : 0;
}

function flagOf(renderer: StripRenderer, name: number): boolean {
  const value: unknown = renderer.state.getParameter(name);
  return value === true || value === 1;
}

export function stripUpload(renderer: StripRenderer, texture: Texture, platform: StripPlatform = BROWSER_STRIPS): TextureStrips | null {
  const gl: unknown = renderer.getContext();
  const image: unknown = texture.image;
  if (!platform.webgl2(gl) || !platform.bitmap(image)) return null;
  const plan: readonly StripRows[] | null = stripPlan(texture, renderer.capabilities.maxTextureSize, platform);
  if (plan === null) return null;
  const guard: Guard = guardOf(renderer);
  texture.source.dataReady = false;
  guard.writing = true;
  try {
    renderer.initTexture(texture);
  } finally {
    texture.source.dataReady = true;
    guard.writing = false;
  }
  const target: WebGLTexture | null = glTextureOf(renderer, texture, platform);
  if (target === null) {
    texture.needsUpdate = true;
    return null;
  }
  const running: TextureStrips | undefined = guard.pending.get(target);
  const job: Job | undefined = running === undefined ? undefined : jobs.get(running);
  if (running !== undefined && job !== undefined && job.image === image && job.live()) {
    job.join(texture);
    return running;
  }
  const members: Map<Texture, number> = new Map<Texture, number>();
  const live = (): boolean => {
    for (const [member, version] of members) {
      if (member.version === version && member.image === image) return true;
    }
    return false;
  };
  let next: number = 0;
  let gone: boolean = false;
  const owner: { strips: TextureStrips | null } = { strips: null };
  const stop = (): void => {
    gone = true;
    if (owner.strips !== null) release(renderer, guard, target, owner.strips);
    for (const member of members.keys()) member.removeEventListener('dispose', drop);
    members.clear();
  };
  const drop = (event: { readonly target: Texture }): void => {
    event.target.removeEventListener('dispose', drop);
    members.delete(event.target);
    if (!live()) stop();
  };
  const join = (member: Texture): void => {
    members.set(member, member.version);
    member.addEventListener('dispose', drop);
  };
  join(texture);
  const flip: boolean = texture.flipY;
  const alpha: boolean = texture.premultiplyAlpha;
  const alignment: number = texture.unpackAlignment;
  const mipmaps: boolean = mipmapped(texture);
  const write = (strip: StripRows, last: boolean): void => {
    const { state } = renderer;
    const skipRows: number = skipRowsOf(renderer, gl);
    const unit: number = activeUnitOf(renderer, gl);
    const flipY: boolean = flagOf(renderer, gl.UNPACK_FLIP_Y_WEBGL);
    const premultiply: boolean = flagOf(renderer, gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL);
    guard.writing = true;
    try {
      state.activeTexture(gl.TEXTURE0);
      state.bindTexture(gl.TEXTURE_2D, target);
      state.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip);
      state.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, alpha);
      state.pixelStorei(gl.UNPACK_ALIGNMENT, alignment);
      state.pixelStorei(gl.UNPACK_SKIP_ROWS, strip.from);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, strip.from, image.width, strip.rows, gl.RGBA, gl.UNSIGNED_BYTE, image);
      if (last && mipmaps) gl.generateMipmap(gl.TEXTURE_2D);
    } finally {
      state.pixelStorei(gl.UNPACK_SKIP_ROWS, skipRows);
      state.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flipY);
      state.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply);
      state.unbindTexture();
      state.activeTexture(unit);
      guard.writing = false;
    }
  };
  const strips: TextureStrips = {
    next(): boolean {
      if (gone) return true;
      const strip: StripRows | undefined = plan[next];
      if (strip === undefined || !live() || guard.pending.get(target) !== strips) {
        stop();
        return true;
      }
      next += 1;
      const last: boolean = next === plan.length;
      write(strip, last);
      if (!last) return false;
      stop();
      return true;
    },
    finish(): void {
      const first: StripRows | undefined = plan[next];
      if (gone || first === undefined || !live() || guard.pending.get(target) !== strips) {
        stop();
        return;
      }
      const end: StripRows | undefined = plan.at(-1);
      const until: number = end === undefined ? first.from + first.rows : end.from + end.rows;
      next = plan.length;
      write({ from: first.from, rows: until - first.from }, true);
      stop();
    },
  };
  owner.strips = strips;
  hold(renderer, guard, target, strips);
  jobs.set(strips, { image, live, join });
  return strips;
}
