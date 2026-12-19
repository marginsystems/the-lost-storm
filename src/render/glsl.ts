export function glsl(value: number): string {
  return Number.isInteger(value) ? `${value}.0` : `${value}`;
}
