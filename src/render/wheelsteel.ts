import { Mesh, MeshStandardMaterial, type IUniform, type Object3D, type WebGLProgramParametersWithUniforms } from 'three';

const STEEL = {
  name: 'Wheelsteel',
  gain: 0.86,
  cool: 9,
  black: 0.003,
} as const;

const TEMPER: WeakMap<MeshStandardMaterial, IUniform<number>> = new WeakMap();

const INLAY: string = `
{
  float blade = smoothstep(0.18, 0.27, vSteel.y);
  float ridge = 1.0 - smoothstep(0.012, 0.022 + min(fwidth(vSteel.x), 0.02), abs(vSteel.x));
  float glow = max(totalEmissiveRadiance.r, max(totalEmissiveRadiance.g, totalEmissiveRadiance.b));
  float etched = smoothstep(0.018, 0.19, glow);
  float hot = uTemper * blade;
  vec3 firelight = mix(vec3(1.0, 0.085, 0.006), vec3(1.8, 0.69, 0.074), etched);
  float bevel = smoothstep(0.38, 0.83, diffuseColor.b);
  totalEmissiveRadiance += vec3(0.20, 0.055, 0.008) * etched * blade;
  totalEmissiveRadiance += firelight * hot * (0.82 * ridge + etched + 0.22 * bevel);
  totalEmissiveRadiance += vec3(0.31, 0.31, 0.27) * blade * bevel * (1.0 - ridge);
}
`;

export function registerSteel(material: MeshStandardMaterial): IUniform<number> | null {
  if (material.name !== STEEL.name) return null;
  const temperature: IUniform<number> = { value: 0 };
  TEMPER.set(material, temperature);
  return temperature;
}

export function forgeSteel(shader: Pick<WebGLProgramParametersWithUniforms, 'vertexShader' | 'fragmentShader' | 'uniforms'>, temperature: IUniform<number>): void {
  shader.uniforms['uTemper'] = temperature;
  shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying vec2 vSteel;\nvoid main() {\nvSteel = position.xy;');
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', 'varying vec2 vSteel;\nuniform float uTemper;\nvoid main() {')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + INLAY);
}

export interface HotSteel {
  take(holder: Object3D | null): void;
  step(dt: number, strength: number): void;
  clear(): void;
}

export function createHotSteel(): HotSteel {
  const surfaces: IUniform<number>[] = [];
  const clear = (): void => {
    for (const surface of surfaces) surface.value = 0;
    surfaces.length = 0;
  };
  return {
    take(holder: Object3D | null): void {
      clear();
      holder?.traverse((piece: Object3D): void => {
        if (!(piece instanceof Mesh) || !(piece.material instanceof MeshStandardMaterial)) return;
        const surface: IUniform<number> | undefined = TEMPER.get(piece.material);
        if (surface !== undefined) surfaces.push(surface);
      });
    },
    step(dt: number, strength: number): void {
      for (const surface of surfaces) {
        const heat: number = Math.max(strength * STEEL.gain, surface.value * Math.exp(-dt * STEEL.cool));
        surface.value = heat > STEEL.black ? heat : 0;
      }
    },
    clear,
  };
}
