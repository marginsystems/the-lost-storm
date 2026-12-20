import { straightRows } from './pixel-readback.ts';
import { encodePng } from './png.ts';

export interface PictureRequest {
  readonly id: number;
  readonly bitmap: ImageBitmap;
}

export type PictureReply = { readonly id: number; readonly ok: true; readonly png: Blob } | { readonly id: number; readonly ok: false; readonly error: string };

export interface BitmapPixels {
  readonly pixels: Uint8Array;
  readonly width: number;
  readonly height: number;
}

interface WorkerScope {
  postMessage(message: PictureReply, transfer: Transferable[]): void;
  addEventListener(type: string, listener: (event: MessageEvent<unknown>) => void): void;
}

function isWorkerScope(value: unknown): value is WorkerScope {
  if (typeof value !== 'object' || value === null) return false;
  return typeof Reflect.get(value, 'postMessage') === 'function' && typeof Reflect.get(value, 'addEventListener') === 'function' && Reflect.get(value, 'document') === undefined;
}

function isPictureRequest(value: unknown): value is PictureRequest {
  if (typeof value !== 'object' || value === null) return false;
  return typeof Reflect.get(value, 'id') === 'number' && typeof Reflect.get(value, 'bitmap') === 'object' && Reflect.get(value, 'bitmap') !== null;
}

export function bitmapReader(): (bitmap: ImageBitmap) => BitmapPixels {
  let gl: WebGL2RenderingContext | null = null;
  return (bitmap: ImageBitmap): BitmapPixels => {
    gl ??= new OffscreenCanvas(1, 1).getContext('webgl2');
    if (gl === null) throw new Error('no WebGL2 in the picture worker');
    const { width, height } = bitmap;
    const texture: WebGLTexture = gl.createTexture();
    const framebuffer: WebGLFramebuffer = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    const pixels: Uint8Array = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    const error: number = gl.getError();
    gl.deleteFramebuffer(framebuffer);
    gl.deleteTexture(texture);
    if (error !== gl.NO_ERROR) throw new Error(`the picture worker could not read a bitmap: ${error}`);
    return { pixels, width, height };
  };
}

export async function answerPicture(payload: unknown, read: (bitmap: ImageBitmap) => BitmapPixels): Promise<PictureReply | null> {
  if (!isPictureRequest(payload)) return null;
  const { id, bitmap } = payload;
  try {
    const { pixels, width, height } = read(bitmap);
    return { id, ok: true, png: await encodePng(straightRows(pixels, width, height, 'top'), width, height) };
  } catch (error: unknown) {
    return { id, ok: false, error: String(error) };
  } finally {
    bitmap.close();
  }
}

export function attachPictureWorker(scope: unknown = globalThis): boolean {
  if (!isWorkerScope(scope)) return false;
  const read: (bitmap: ImageBitmap) => BitmapPixels = bitmapReader();
  const answer = async (payload: unknown): Promise<void> => {
    const reply: PictureReply | null = await answerPicture(payload, read);
    if (reply !== null) scope.postMessage(reply, []);
  };
  scope.addEventListener('message', (event: MessageEvent<unknown>): void => {
    void answer(event.data);
  });
  return true;
}

attachPictureWorker();
