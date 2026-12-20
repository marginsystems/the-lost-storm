import type { WebGLRenderer } from 'three';

export interface LimitedRenderer {
  readonly capabilities: Pick<WebGLRenderer['capabilities'], 'getMaxAnisotropy'>;
}

export function askAnisotropyLimit(renderer: LimitedRenderer): void {
  renderer.capabilities.getMaxAnisotropy();
}
