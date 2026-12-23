export const LOBBY_ORBIT = {
  pitchUpRadians: 0.6,
  floorClearance: 0.6,
  radiansPerPixel: 0.006,
  pitchReturnSpring: { freq: 1.25, damping: 0.78 },
  swayRadians: 0.04,
  swaySeconds: 26,
  resumeAfterSeconds: 6,
  homeSpring: { freq: 0.16, damping: 1 },
  flingFriction: 3.2,
  flingMaxSpeed: 9,
  flingRestBelow: 0.01,
  flingStillSeconds: 0.1,
  flingSmoothSeconds: 0.05,
  flingShortestSeconds: 1 / 240,
  restBelowRadians: 0.002,
  zoomSpring: { freq: 1.6, damping: 1 },
  zoomPerWheelPixel: 0.0016,
  zoomRestBelow: 0.002,
  far: { distance: 10.2, lookHeight: 1.02 },
  near: { distance: 3.4, lookHeight: 1.85 },
  height: 0.88,
  activeWithinMs: 250,
  maxSubstepsPerSecond: 480,
} as const;

export interface Spring {
  x: number;
  v: number;
}

export interface LobbyOrbit {
  held: boolean;
  idleSeconds: number;
  seconds: number;
  movedAt: number;
  swaySeconds: number;
  homeSpeed: number;
  readonly yaw: Spring;
  readonly pitch: Spring;
  readonly zoom: Spring;
  zoomTarget: number;
}

export interface OrbitView {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly lookHeight: number;
  readonly zoom: number;
}

export function createLobbyOrbit(): LobbyOrbit {
  return { held: false, idleSeconds: LOBBY_ORBIT.resumeAfterSeconds, seconds: 0, movedAt: 0, swaySeconds: 0, homeSpeed: 0, yaw: { x: 0, v: 0 }, pitch: { x: 0, v: 0 }, zoom: { x: 0, v: 0 }, zoomTarget: 0 };
}

export function stepSpring(spring: Spring, target: number, freq: number, damping: number, dt: number): number {
  const stiffness: number = (2 * Math.PI * freq) ** 2;
  const friction: number = 2 * damping * 2 * Math.PI * freq;
  const steps: number = Math.max(1, Math.ceil(dt * LOBBY_ORBIT.maxSubstepsPerSecond));
  const step: number = dt / steps;
  for (let index: number = 0; index < steps; index += 1) {
    spring.v += (stiffness * (target - spring.x) - friction * spring.v) * step;
    spring.x += spring.v * step;
  }
  return spring.x;
}

function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

export function grab(orbit: LobbyOrbit): void {
  orbit.held = true;
  orbit.yaw.v = 0;
  orbit.pitch.v = 0;
  orbit.movedAt = orbit.seconds;
}

export function release(orbit: LobbyOrbit): void {
  orbit.held = false;
  if (orbit.seconds - orbit.movedAt > LOBBY_ORBIT.flingStillSeconds) orbit.yaw.v = 0;
}

export function orbitBy(orbit: LobbyOrbit, dxPixels: number, dyPixels: number, seconds: number): void {
  if (!orbit.held) return;
  const step: number = -dxPixels * LOBBY_ORBIT.radiansPerPixel;
  orbit.yaw.x = wrapAngle(orbit.yaw.x + step);
  const interval: number = Math.max(seconds, LOBBY_ORBIT.flingShortestSeconds);
  const blend: number = 1 - Math.exp(-interval / LOBBY_ORBIT.flingSmoothSeconds);
  const speed: number = orbit.yaw.v + (step / interval - orbit.yaw.v) * blend;
  orbit.yaw.v = Math.max(-LOBBY_ORBIT.flingMaxSpeed, Math.min(LOBBY_ORBIT.flingMaxSpeed, speed));
  orbit.pitch.x = Math.min(LOBBY_ORBIT.pitchUpRadians, orbit.pitch.x + dyPixels * LOBBY_ORBIT.radiansPerPixel);
  orbit.pitch.v = 0;
  orbit.movedAt = orbit.seconds;
}

export type LobbyWheel = 'zoom' | 'zoomAndScroll' | 'block' | 'pass';

export interface LobbyWheelInput {
  readonly overStage: boolean;
  readonly pageZoom: boolean;
  readonly pageScrolls: boolean;
}

export function lobbyWheel(input: LobbyWheelInput): LobbyWheel {
  if (!input.overStage) return input.pageZoom ? 'block' : 'pass';
  return input.pageScrolls && !input.pageZoom ? 'zoomAndScroll' : 'zoom';
}

export function steered(orbit: LobbyOrbit): boolean {
  const zoomMoving: boolean = Math.abs(orbit.zoom.x - orbit.zoomTarget) > LOBBY_ORBIT.zoomRestBelow || Math.abs(orbit.zoom.v) > LOBBY_ORBIT.zoomRestBelow;
  return orbit.held || orbit.yaw.v !== 0 || zoomMoving;
}

export function zoomBy(orbit: LobbyOrbit, amount: number): void {
  orbit.zoomTarget = Math.min(1, Math.max(0, orbit.zoomTarget + amount));
  orbit.idleSeconds = 0;
}

function stepHome(orbit: LobbyOrbit, dt: number): void {
  orbit.swaySeconds = (orbit.swaySeconds + dt) % LOBBY_ORBIT.swaySeconds;
  const front: number = LOBBY_ORBIT.swayRadians * Math.sin((2 * Math.PI * orbit.swaySeconds) / LOBBY_ORBIT.swaySeconds);
  const away: Spring = { x: wrapAngle(orbit.yaw.x - front), v: orbit.homeSpeed };
  stepSpring(away, 0, LOBBY_ORBIT.homeSpring.freq, LOBBY_ORBIT.homeSpring.damping, dt);
  orbit.yaw.x = wrapAngle(front + away.x);
  orbit.homeSpeed = away.v;
}

function stepTurn(orbit: LobbyOrbit, dt: number, still: boolean): void {
  if (orbit.held) {
    orbit.idleSeconds = 0;
    orbit.homeSpeed = 0;
    return;
  }
  orbit.idleSeconds += dt;
  const resting: boolean = orbit.idleSeconds >= LOBBY_ORBIT.resumeAfterSeconds;
  orbit.yaw.x = wrapAngle(orbit.yaw.x + orbit.yaw.v * dt);
  orbit.yaw.v *= Math.exp(-LOBBY_ORBIT.flingFriction * dt);
  if (Math.abs(orbit.yaw.v) < LOBBY_ORBIT.flingRestBelow) orbit.yaw.v = 0;
  if (!resting) return;
  if (!still) stepHome(orbit, dt);
  stepSpring(orbit.pitch, 0, LOBBY_ORBIT.pitchReturnSpring.freq, LOBBY_ORBIT.pitchReturnSpring.damping, dt);
  if (Math.abs(orbit.pitch.x) < LOBBY_ORBIT.restBelowRadians && Math.abs(orbit.pitch.v) < LOBBY_ORBIT.restBelowRadians) {
    orbit.pitch.x = 0;
    orbit.pitch.v = 0;
  }
}

export function stepOrbit(orbit: LobbyOrbit, dt: number, still: boolean = false): OrbitView {
  orbit.seconds += dt;
  stepTurn(orbit, dt, still);
  const zoom: number = stepSpring(orbit.zoom, orbit.zoomTarget, LOBBY_ORBIT.zoomSpring.freq, LOBBY_ORBIT.zoomSpring.damping, dt);
  const lookHeight: number = LOBBY_ORBIT.far.lookHeight + (LOBBY_ORBIT.near.lookHeight - LOBBY_ORBIT.far.lookHeight) * zoom;
  const distance: number = LOBBY_ORBIT.far.distance + (LOBBY_ORBIT.near.distance - LOBBY_ORBIT.far.distance) * zoom;
  const settled: number = Math.atan2(LOBBY_ORBIT.height - LOBBY_ORBIT.far.lookHeight, LOBBY_ORBIT.far.distance);
  const lowest: number = -Math.asin(Math.min(1, Math.max(0, (lookHeight - LOBBY_ORBIT.floorClearance) / distance)));
  if (settled + orbit.pitch.x < lowest) {
    orbit.pitch.x = lowest - settled;
    orbit.pitch.v = Math.max(0, orbit.pitch.v);
  }
  const rise: number = settled + orbit.pitch.x;
  return {
    x: Math.sin(orbit.yaw.x) * Math.cos(rise) * distance,
    y: lookHeight + Math.sin(rise) * distance,
    z: Math.cos(orbit.yaw.x) * Math.cos(rise) * distance,
    lookHeight,
    zoom,
  };
}
