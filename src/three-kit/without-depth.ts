import type { WebGLRenderTarget } from 'three';

export interface DepthSwitch {
  readonly FRAMEBUFFER: number;
  readonly DEPTH_ATTACHMENT: number;
  readonly TEXTURE_2D: number;
  framebufferTexture2D(target: number, attachment: number, kind: number, texture: WebGLTexture | null, level: number): void;
}

export interface DepthOwner {
  readonly properties: { get(object: unknown): unknown };
  getContext(): DepthSwitch;
  setRenderTarget(target: WebGLRenderTarget | null): void;
}

function heldDepth(owner: DepthOwner, target: WebGLRenderTarget): WebGLTexture | null {
  const held: unknown = target.depthTexture === null || target.samples > 0 ? null : owner.properties.get(target.depthTexture);
  const depth: unknown = typeof held === 'object' && held !== null ? Reflect.get(held, '__webglTexture') : null;
  return typeof depth === 'object' ? depth : null;
}

export function drawWithoutDepth(owner: DepthOwner, target: WebGLRenderTarget, draw: () => void): void {
  owner.setRenderTarget(target);
  const depth: WebGLTexture | null = heldDepth(owner, target);
  if (depth === null) {
    draw();
    return;
  }
  const gl: DepthSwitch = owner.getContext();
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, null, 0);
  try {
    draw();
  } finally {
    owner.setRenderTarget(target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
  }
}
