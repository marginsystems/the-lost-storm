export function glsl(value: number): string {
  return Number.isInteger(value) ? `${value}.0` : `${value}`;
}

export type ShaderLook = Readonly<Record<string, Readonly<Record<string, number>>>>;

export function filledShader(source: string, look: ShaderLook): string {
  let text: string = source;
  for (const [part, values] of Object.entries(look)) for (const [name, value] of Object.entries(values)) text = text.replaceAll(`$${part}.${name}$`, glsl(value));
  return text;
}
