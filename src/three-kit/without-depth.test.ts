import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DepthTexture, WebGLRenderTarget } from 'three';
import { missingLines, threeFunction, threeSource } from '../../test/three-source-support.ts';
import type { DepthOwner } from './without-depth.ts';
import { drawWithoutDepth } from './without-depth.ts';

interface Rig {
  readonly owner: DepthOwner;
  readonly target: WebGLRenderTarget;
  readonly handle: object;
  readonly calls: string[];
  readonly attached: () => object | null;
}

function rig(options: { readonly samples?: number; readonly known?: boolean } = {}): Rig {
  const handle: object = {};
  const calls: string[] = [];
  const target: WebGLRenderTarget = new WebGLRenderTarget(4, 4, { samples: options.samples ?? 0, depthTexture: new DepthTexture(4, 4) });
  let attached: object | null = handle;
  const owner: DepthOwner = {
    properties: { get: (object: unknown): unknown => (object === target.depthTexture && options.known !== false ? { __webglTexture: handle } : {}) },
    getContext: () => ({
      FRAMEBUFFER: 36160,
      DEPTH_ATTACHMENT: 36096,
      TEXTURE_2D: 3553,
      framebufferTexture2D(where: number, attachment: number, kind: number, texture: WebGLTexture | null, level: number): void {
        assert.deepEqual([where, attachment, kind, level], [36160, 36096, 3553, 0]);
        attached = texture;
        calls.push(texture === null ? 'depth off' : 'depth on');
      },
    }),
    setRenderTarget(next: WebGLRenderTarget | null): void {
      assert.equal(next, target);
      calls.push('target');
    },
  };
  return { owner, target, handle, calls, attached: (): object | null => attached };
}

void test('the target has no depth of its own while the draw runs, and the same depth again after', (): void => {
  const { owner, target, handle, calls, attached }: Rig = rig();
  const during: (object | null)[] = [];
  drawWithoutDepth(owner, target, (): void => {
    calls.push('draw');
    during.push(attached());
  });
  assert.deepEqual(during, [null]);
  assert.equal(attached(), handle);
  assert.deepEqual(calls, ['target', 'depth off', 'draw', 'target', 'depth on']);
});

void test('a draw that fails, or that leaves another target set, still gives the depth back to the right one', (): void => {
  const { owner, target, handle, calls, attached }: Rig = rig();
  assert.throws((): void => drawWithoutDepth(owner, target, (): void => {
    throw new Error('lost');
  }), /lost/);
  assert.equal(attached(), handle);
  assert.deepEqual(calls.slice(-2), ['target', 'depth on']);
});

void test('a target with several samples, or one three has not made yet, is drawn into as it is', (): void => {
  for (const made of [rig({ samples: 4 }), rig({ known: false })]) {
    drawWithoutDepth(made.owner, made.target, (): void => void made.calls.push('draw'));
    assert.deepEqual(made.calls, ['target', 'draw']);
  }
});

void test('three still attaches a depth texture this way, keeps its handle there, and does not attach it again on every bind', (): void => {
  const textures: string = threeFunction(threeSource('renderers', 'webgl', 'WebGLTextures.js'), 'function setupDepthTexture');
  assert.deepEqual(missingLines(textures, [
    'const webglDepthTexture = textureProperties.__webglTexture;',
    'const glAttachmentType = renderTarget.depthTexture.format === DepthStencilFormat ? _gl.DEPTH_STENCIL_ATTACHMENT : _gl.DEPTH_ATTACHMENT;',
    '_gl.framebufferTexture2D( _gl.FRAMEBUFFER, glAttachmentType, glTextureType, webglDepthTexture, 0 );',
  ]), []);
  const renderer: string = threeSource('renderers', 'WebGLRenderer.js');
  assert.deepEqual(missingLines(renderer, ['if ( renderTargetProperties.__boundDepthTexture !== depthTexture ) {', 'const framebufferBound = state.bindFramebuffer( _gl.FRAMEBUFFER, framebuffer );']), []);
});
