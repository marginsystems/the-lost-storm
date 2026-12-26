export type GateWindowName = 'wide' | 'tall';

export interface GateWindow {
  readonly left: number;
  readonly right: number;
  readonly low: number;
  readonly high: number;
}

export interface GateView {
  readonly name: GateWindowName;
  readonly window: GateWindow;
}

export const GATE_EYE = { y: -17, z: 1.55 } as const;

export const GATE_WINDOWS: Readonly<Record<GateWindowName | 'door' | 'passage', GateWindow>> = {
  wide: { left: -12.6, right: 12.6, low: -3.1, high: 11.075 },
  tall: { left: -5.3, right: 5.3, low: -7.2, high: 15.74 },
  door: { left: -3.75, right: 3.75, low: -0.2, high: 7 },
  passage: { left: -3.2, right: 3.2, low: 0.1, high: 6.4 },
};

export const GATE_PASSAGE_EYE = -6;

export const GATE_FRAME = {
  tallBelow: 0.7,
  near: 0.2,
  far: 160,
  keystone: 8.88,
  middle: 4.35,
  head: { from: 0.155, fades: 0.08, atAspect: 16 / 9 },
  aside: { above: 2.12, lowAbove: 1.95, lowBelow: 840, head: 0.07 },
} as const;

export function gateAside(width: number, height: number): boolean {
  const { above, lowAbove, lowBelow } = GATE_FRAME.aside;
  const aspect: number = width / Math.max(1, height);
  return aspect >= above || (aspect >= lowAbove && height <= lowBelow);
}

function gateTop(width: number, height: number, up: number): number {
  const { keystone, middle, head, aside } = GATE_FRAME;
  const aspect: number = width / Math.max(1, height);
  const room: number = gateAside(width, height) ? aside.head : head.from - head.fades * (aspect - head.atAspect);
  return Math.min(GATE_WINDOWS.wide.high, keystone + room * up, middle + up / 2);
}

export function gateView(width: number, height: number, plate?: GateWindowName): GateView {
  const aspect: number = width / Math.max(1, height);
  const name: GateWindowName = plate ?? (aspect <= GATE_FRAME.tallBelow ? 'tall' : 'wide');
  const whole: GateWindow = GATE_WINDOWS[name];
  const across: number = whole.right - whole.left;
  const up: number = whole.high - whole.low;
  const metre: number = Math.max(width / across, height / up);
  const halfAcross: number = width / metre / 2;
  const halfUp: number = height / metre / 2;
  const high: number = name === 'tall' ? (whole.low + whole.high) / 2 + halfUp : gateTop(width, height, halfUp * 2);
  return { name, window: { left: -halfAcross, right: halfAcross, low: high - 2 * halfUp, high } };
}

export function focusedWindow(window: GateWindow, zoom: number): GateWindow {
  if (zoom === 1) return window;
  const middle: number = (window.low + window.high) / 2;
  return { left: window.left / zoom, right: window.right / zoom, low: middle + (window.low - middle) / zoom, high: middle + (window.high - middle) / zoom };
}

export function gateLens(window: GateWindow): Float32Array {
  const { near, far } = GATE_FRAME;
  const reach: number = -GATE_EYE.y;
  const across: number = window.right - window.left;
  const up: number = window.high - window.low;
  const rise: number = window.high + window.low - 2 * GATE_EYE.z;
  return new Float32Array([
    (2 * reach) / across, 0, 0, 0,
    -(window.right + window.left) / across, -rise / up, (far + near) / (far - near), 1,
    0, (2 * reach) / up, 0, 0,
    0, 0, (-2 * far * near) / (far - near), 0,
  ]);
}

export function pictureSpot(window: GateWindow, x: number, y: number, z: number): readonly [number, number] {
  const share: number = -GATE_EYE.y / (y - GATE_EYE.y);
  return [(x * share - window.left) / (window.right - window.left), (GATE_EYE.z + (z - GATE_EYE.z) * share - window.low) / (window.high - window.low)];
}
