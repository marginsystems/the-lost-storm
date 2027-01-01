export interface CheckedRenderer {
  readonly debug: { checkShaderErrors: boolean };
}

export function checkShaders(renderer: CheckedRenderer, wanted: boolean): void {
  renderer.debug.checkShaderErrors = wanted;
}
