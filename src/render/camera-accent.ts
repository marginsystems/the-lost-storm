export const CAMERA_ACCENT = {
  hitPullback: 0.012,
  hitShift: 0.22,
  hitRise: 0.05,
  hitTotal: 0.46,
  hitReturn: 2.4,
  levelPushIn: 0.032,
  levelLift: 0.15,
  levelRise: 0.34,
  levelTotal: 1.35,
} as const;

export interface CameraAccent {
  readonly hitAge: number;
  readonly hitStrength: number;
  readonly hitFromPull: number;
  readonly hitTargetPull: number;
  readonly hitFromX: number;
  readonly hitFromZ: number;
  readonly hitTargetX: number;
  readonly hitTargetZ: number;
  readonly levelAge: number;
  readonly levelFrom: number;
  readonly levelActive: boolean;
}

export interface AccentPose {
  readonly zoomScale: number;
  readonly shiftX: number;
  readonly shiftZ: number;
  readonly liftY: number;
}

export const STILL_ACCENT_POSE: AccentPose = {
  zoomScale: 1,
  shiftX: 0,
  shiftZ: 0,
  liftY: 0,
};

export function stillAccent(): CameraAccent {
  return {
    hitAge: CAMERA_ACCENT.hitTotal,
    hitStrength: 0,
    hitFromPull: 0,
    hitTargetPull: 0,
    hitFromX: 0,
    hitFromZ: 0,
    hitTargetX: 0,
    hitTargetZ: 0,
    levelAge: CAMERA_ACCENT.levelTotal,
    levelFrom: 0,
    levelActive: false,
  };
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function smooth(value: number): number {
  const t: number = clamp01(value);
  return t * t * (3 - 2 * t);
}

function thrown(value: number): number {
  const left: number = 1 - clamp01(value);
  return 1 - left * left;
}

function settle(age: number): number {
  const left: number = 1 - clamp01((age - CAMERA_ACCENT.hitRise) / (CAMERA_ACCENT.hitTotal - CAMERA_ACCENT.hitRise));
  return left ** CAMERA_ACCENT.hitReturn;
}

function sampleHit(accent: CameraAccent): { readonly pull: number; readonly shiftX: number; readonly shiftZ: number } {
  if (accent.hitStrength <= 0 || accent.hitAge >= CAMERA_ACCENT.hitTotal) return { pull: 0, shiftX: 0, shiftZ: 0 };
  if (accent.hitAge < CAMERA_ACCENT.hitRise) {
    const u: number = thrown(accent.hitAge / CAMERA_ACCENT.hitRise);
    return {
      pull: accent.hitFromPull + (accent.hitTargetPull - accent.hitFromPull) * u,
      shiftX: accent.hitFromX + (accent.hitTargetX - accent.hitFromX) * u,
      shiftZ: accent.hitFromZ + (accent.hitTargetZ - accent.hitFromZ) * u,
    };
  }
  const fall: number = settle(accent.hitAge);
  return {
    pull: accent.hitTargetPull * fall,
    shiftX: accent.hitTargetX * fall,
    shiftZ: accent.hitTargetZ * fall,
  };
}

function sampleLevel(accent: CameraAccent): number {
  if (!accent.levelActive || accent.levelAge >= CAMERA_ACCENT.levelTotal) return 0;
  if (accent.levelAge < CAMERA_ACCENT.levelRise) {
    const u: number = smooth(accent.levelAge / CAMERA_ACCENT.levelRise);
    return accent.levelFrom + (1 - accent.levelFrom) * u;
  }
  return 1 - smooth((accent.levelAge - CAMERA_ACCENT.levelRise) / (CAMERA_ACCENT.levelTotal - CAMERA_ACCENT.levelRise));
}

export function triggerHitAccent(accent: CameraAccent, strength: number, dirX: number = 0, dirZ: number = 0): CameraAccent {
  const clamped: number = clamp01(strength);
  if (clamped <= 0) return accent;
  const dirLen: number = Math.hypot(dirX, dirZ);
  const hasDir: boolean = dirLen > 1e-6;
  const nx: number = hasDir ? dirX / dirLen : 0;
  const nz: number = hasDir ? dirZ / dirLen : 0;
  const active: boolean = accent.hitStrength > 0 && accent.hitAge < CAMERA_ACCENT.hitTotal;
  if (!active) {
    return {
      ...accent,
      hitAge: 0,
      hitStrength: clamped,
      hitFromPull: 0,
      hitTargetPull: clamped * CAMERA_ACCENT.hitPullback,
      hitFromX: 0,
      hitFromZ: 0,
      hitTargetX: nx * clamped * CAMERA_ACCENT.hitShift,
      hitTargetZ: nz * clamped * CAMERA_ACCENT.hitShift,
    };
  }
  const left: number = accent.hitAge < CAMERA_ACCENT.hitRise ? 1 : settle(accent.hitAge);
  if (clamped <= accent.hitStrength * left) return accent;
  const current = sampleHit(accent);
  return {
    ...accent,
    hitAge: 0,
    hitStrength: clamped,
    hitFromPull: current.pull,
    hitTargetPull: clamped * CAMERA_ACCENT.hitPullback,
    hitFromX: current.shiftX,
    hitFromZ: current.shiftZ,
    hitTargetX: nx * clamped * CAMERA_ACCENT.hitShift,
    hitTargetZ: nz * clamped * CAMERA_ACCENT.hitShift,
  };
}

export function triggerLevelAccent(accent: CameraAccent): CameraAccent {
  const current: number = sampleLevel(accent);
  return { ...accent, levelAge: 0, levelFrom: current, levelActive: true };
}

export function stepAccent(accent: CameraAccent, dt: number): CameraAccent {
  if (dt <= 0) return accent;
  const hitActive: boolean = accent.hitStrength > 0 && accent.hitAge < CAMERA_ACCENT.hitTotal;
  const levelActive: boolean = accent.levelActive && accent.levelAge < CAMERA_ACCENT.levelTotal;
  if (!hitActive && !levelActive) return accent;
  const nextHitAge: number = hitActive ? accent.hitAge + dt : CAMERA_ACCENT.hitTotal;
  const hitDone: boolean = !hitActive || nextHitAge >= CAMERA_ACCENT.hitTotal;
  const nextLevelAge: number = levelActive ? accent.levelAge + dt : CAMERA_ACCENT.levelTotal;
  const levelDone: boolean = !levelActive || nextLevelAge >= CAMERA_ACCENT.levelTotal;
  return {
    hitAge: hitDone ? CAMERA_ACCENT.hitTotal : nextHitAge,
    hitStrength: hitDone ? 0 : accent.hitStrength,
    hitFromPull: hitDone ? 0 : accent.hitFromPull,
    hitTargetPull: hitDone ? 0 : accent.hitTargetPull,
    hitFromX: hitDone ? 0 : accent.hitFromX,
    hitFromZ: hitDone ? 0 : accent.hitFromZ,
    hitTargetX: hitDone ? 0 : accent.hitTargetX,
    hitTargetZ: hitDone ? 0 : accent.hitTargetZ,
    levelAge: levelDone ? CAMERA_ACCENT.levelTotal : nextLevelAge,
    levelFrom: levelDone ? 0 : accent.levelFrom,
    levelActive: !levelDone,
  };
}

export function sampleAccent(accent: CameraAccent): AccentPose {
  const hit = sampleHit(accent);
  const levelWave: number = sampleLevel(accent);
  if (hit.pull <= 0 && hit.shiftX === 0 && hit.shiftZ === 0 && levelWave <= 0) return STILL_ACCENT_POSE;
  return {
    zoomScale: 1 + hit.pull - levelWave * CAMERA_ACCENT.levelPushIn,
    shiftX: hit.shiftX,
    shiftZ: hit.shiftZ,
    liftY: levelWave * CAMERA_ACCENT.levelLift,
  };
}
