import { Vector2, type WebGLRenderer } from 'three';

export type SizedCanvas = Pick<WebGLRenderer, 'getPixelRatio' | 'setPixelRatio' | 'getSize' | 'setDrawingBufferSize'>;

export interface CanvasScale {
  readonly whole: number;
  readonly drawn: number;
  fit(ratio: number, width: number, height: number): void;
  scaleTo(scale: number): boolean;
  forScene(): void;
  forLobby(): void;
}

export function createCanvasScale(canvas: SizedCanvas): CanvasScale {
  let whole: number = canvas.getPixelRatio();
  let scale: number = 1;
  const logical: Vector2 = new Vector2();
  const sizeTo = (ratio: number): void => {
    if (canvas.getPixelRatio() !== ratio) canvas.setPixelRatio(ratio);
  };
  return {
    get whole(): number {
      return whole;
    },
    get drawn(): number {
      return whole * scale;
    },
    fit(ratio: number, width: number, height: number): void {
      whole = ratio;
      const drawn: number = whole * scale;
      canvas.getSize(logical);
      if (width !== logical.x || height !== logical.y || canvas.getPixelRatio() !== drawn) canvas.setDrawingBufferSize(width, height, drawn);
    },
    scaleTo(next: number): boolean {
      if (next === scale) return false;
      scale = next;
      return true;
    },
    forScene(): void {
      sizeTo(whole * scale);
    },
    forLobby(): void {
      sizeTo(whole);
    },
  };
}
