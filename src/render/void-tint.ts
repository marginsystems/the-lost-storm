import { Color } from 'three';

export interface StormShade {
  readonly shown: Color;
  readonly calm: number;
  readonly storm: number;
}

export function stormTint(shades: readonly StormShade[]): (amount: number) => void {
  const toward: Color = new Color();
  let last: number = 0;
  return (amount: number): void => {
    if (last === amount) return;
    last = amount;
    for (const { shown, calm, storm } of shades) shown.setHex(calm).lerp(toward.setHex(storm), amount);
  };
}
