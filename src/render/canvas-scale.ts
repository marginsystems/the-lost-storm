import { Vector2, type WebGLRenderer } from 'three';

export type SizedCanvas = Pick<WebGLRenderer, 'getPixelRatio' | 'getSize' | 'setDrawingBufferSize'>;

export interface CanvasScale {
  readonly width: number;
  readonly height: number;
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
  const current: Vector2 = canvas.getSize(new Vector2());
  let width: number = current.x;
  let height: number = current.y;
  const sizeTo = (ratio: number): void => {
    canvas.getSize(current);
    if (width !== current.x || height !== current.y || canvas.getPixelRatio() !== ratio) canvas.setDrawingBufferSize(width, height, ratio);
  };
  return {
    get width(): number {
      return width;
    },
    get height(): number {
      return height;
    },
    get whole(): number {
      return whole;
    },
    get drawn(): number {
      return whole * scale;
    },
    fit(ratio: number, nextWidth: number, nextHeight: number): void {
      whole = ratio;
      width = nextWidth;
      height = nextHeight;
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
