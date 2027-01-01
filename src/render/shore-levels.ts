import type { IUniform, Texture } from 'three';
import { Vector4 } from 'three';

export interface LaidPicture {
  readonly texture: Texture | null;
  readonly metres: number;
}

export interface ShoreLevels {
  readonly colour: IUniform<Vector4>;
  readonly bump: IUniform<Vector4>;
  refresh(): void;
}

export function pictureWidth(texture: Texture | null): number {
  const image: unknown = texture?.image;
  if (typeof image !== 'object' || image === null || !('width' in image) || typeof image.width !== 'number') return 0;
  return image.width;
}

export function levelAtOneMetre(width: number, metres: number): number {
  return width > 0 ? Math.log2(width / metres) : 0;
}

function follow(pictures: readonly LaidPicture[], into: Vector4): () => void {
  const widths: number[] = pictures.map((): number => 0);
  return (): void => {
    pictures.forEach(({ texture, metres }: LaidPicture, at: number): void => {
      const width: number = pictureWidth(texture);
      if (width === widths[at]) return;
      widths[at] = width;
      into.setComponent(at, levelAtOneMetre(width, metres));
    });
  };
}

export function createShoreLevels(colours: readonly LaidPicture[], bumps: readonly LaidPicture[]): ShoreLevels {
  const colour: IUniform<Vector4> = { value: new Vector4(0, 0, 0, 0) };
  const bump: IUniform<Vector4> = { value: new Vector4(0, 0, 0, 0) };
  const followColours: () => void = follow(colours, colour.value);
  const followBumps: () => void = follow(bumps, bump.value);
  return {
    colour,
    bump,
    refresh(): void {
      followColours();
      followBumps();
    },
  };
}
