export const CAMERA_FALL = {
  closer: 0.2,
  lower: 0.62,
  downRate: 3.2,
  upRate: 7,
} as const;

export interface CameraFall {
  readonly share: number;
  readonly speed: number;
  readonly down: boolean;
}

export interface FallPose {
  readonly zoomScale: number;
  readonly lower: number;
}

export const UPRIGHT: CameraFall = { share: 0, speed: 0, down: false };

export function stepFall(fall: CameraFall, dt: number): CameraFall {
  const goal: number = fall.down ? 1 : 0;
  const rate: number = fall.down ? CAMERA_FALL.downRate : CAMERA_FALL.upRate;
  const away: number = fall.share - goal;
  const pull: number = fall.speed + rate * away;
  const decay: number = Math.exp(-rate * dt);
  return { share: goal + (away + pull * dt) * decay, speed: (fall.speed - rate * pull * dt) * decay, down: fall.down };
}

export function fallPose(fall: CameraFall): FallPose {
  const share: number = Math.min(1, Math.max(0, fall.share));
  return { zoomScale: 1 - CAMERA_FALL.closer * share, lower: CAMERA_FALL.lower * share };
}
