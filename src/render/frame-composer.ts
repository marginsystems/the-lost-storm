import type { WebGLRenderTarget } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';

export class FrameComposer extends EffectComposer {
  private aside: WebGLRenderTarget | null = null;

  handOn(picture: WebGLRenderTarget): void {
    this.aside ??= this.readBuffer;
    this.readBuffer = picture;
  }

  override swapBuffers(): void {
    super.swapBuffers();
    if (this.aside === null) return;
    this.writeBuffer = this.aside;
    this.aside = null;
  }
}
