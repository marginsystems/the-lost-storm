import type { WebGLRenderer } from 'three';
import { UnsignedByteType, WebGLRenderTarget } from 'three';
import type { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import type { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

export class SmoothedOutput extends Pass {
  readonly shown: WebGLRenderTarget = new WebGLRenderTarget(1, 1, { type: UnsignedByteType, depthBuffer: false });
  private readonly output: OutputPass;
  private readonly smoothing: ShaderPass;

  constructor(output: OutputPass, smoothing: ShaderPass) {
    super();
    this.output = output;
    this.smoothing = smoothing;
    this.output.renderToScreen = false;
  }

  override setSize(width: number, height: number): void {
    this.shown.setSize(width, height);
    this.output.setSize(width, height);
    this.smoothing.setSize(width, height);
  }

  override render(renderer: WebGLRenderer, write: WebGLRenderTarget, read: WebGLRenderTarget, delta: number, masked: boolean): void {
    this.output.render(renderer, this.shown, read, delta, masked);
    this.smoothing.renderToScreen = this.renderToScreen;
    this.smoothing.render(renderer, write, this.shown, delta, masked);
  }

  override dispose(): void {
    this.shown.dispose();
    this.output.dispose();
    this.smoothing.dispose();
  }
}
