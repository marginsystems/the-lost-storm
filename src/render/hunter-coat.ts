import { Color, Float32BufferAttribute } from 'three';
import type { BufferGeometry } from 'three';
import { mix, Pattern, smooth, type Cut, type Hand, type Mount, type Panel, type Stitch } from './mantle-pattern.ts';

const CLOTH = {
  seams: 24, rows: 24, falls: 4, gap: 0.043, length: 1.15, split: 0.35,
  lining: new Color('#6e2630'), braid: new Color('#c49b63'), shadow: new Color('#101824'),
  velvet: new Color('#c72d35'), oxblood: new Color('#521422'), thread: new Color('#ffd693'), fray: new Color('#5b5662'), shroud: new Color('#204746'),
  wine: new Color('#532738'), lapel: new Color('#2b3040'), hem: new Color('#8e633c'),
  gather: { hip: 0.896, reach: 0.587, lift: 0.26, fan: 0.24, wrap: 0.071 },
  collar: 0.099, nape: 0.123, spread: 0.115, sweep: 0.27,
} as const;

function panelOf(cut: Cut, side: Hand): Panel {
  const c = CLOTH;
  const cloth: Color = cut.wight ? c.shroud : cut.mage ? c.wine : c.velvet;
  return (u: number, t: number): Stitch => {
    const free: number = smooth((t - 0.3) / 0.7);
    const fall: number = smooth((t - 0.55) / 0.45);
    const scallop: number = Math.abs(Math.sin(u * Math.PI * c.falls));
    const fold: number = Math.cos(u * Math.PI * 6 - t * 1.6 + side * t * t);
    const edge: number = Math.pow(u, 2);
    const notch: number = Math.max(0, 1 - u * 3) * c.split + edge * 0.18;
    const hem: number = notch - scallop * (cut.wight ? 0.105 : 0.052) - side * 0.026;
    const slit: number = c.gap * fall - 0.006 * (1 - fall);
    const span: number = cut.width + cut.scale * (0.023 - 0.034 * Math.sin(t * Math.PI * 1.6) + free * c.spread);
    const x: number = side * mix(slit, span, u) + t * t * 0.035;
    const y: number = cut.neck - cut.scale * (0.028 + t * c.length - hem * fall);
    const spine: number = cut.mage ? 0.073 + 0.045 * smooth(t * 4) : 0.093 + 0.068 * smooth(t * 4);
    const stand: number = spine + t * t * c.sweep;
    const z: number = cut.centre + cut.scale * (-stand + edge * (0.064 + free * 0.043) + (0.009 + free * 0.023) * fold);
    const joint: Mount = [cut.ribs, cut.hips, smooth((t - 0.095) / 0.34)];
    const pale: boolean = cut.wight || cut.mage;
    const tone: Color = (pale ? c.shadow : c.oxblood).clone().lerp(cloth, 0.58 - 0.29 * fold).lerp(c.fray, (pale ? 0.23 : 0.13) * fall);
    return { x, y, z, tone, joint, free };
  };
}

function tails(coat: Pattern, cut: Cut, side: Hand): void {
  const c = CLOTH;
  const cloth: Panel = panelOf(cut, side);
  coat.panel(c.seams, c.rows, cloth);
  const edge = (u: number, t: number, tone: Color, offset: number): Stitch => {
    const base: Stitch = cloth(u, t);
    return { ...base, tone, z: base.z - offset };
  };
  for (const seam of [0, 1]) {
    coat.panel(3, c.rows, (u: number, t: number): Stitch => edge(Math.abs(seam - u * 0.073), t, u === 1 ? c.braid : c.lining, 0.004));
  }
  coat.panel(c.seams, 3, (u: number, v: number): Stitch => edge(u, 1 - v * 0.028, v === 1 ? c.braid : c.lining, 0.005));
  coat.panel(c.seams, 1, (u: number, v: number): Stitch => edge(u, 0.959 - v * 0.005, c.hem, 0.005));
  if (cut.wight || cut.mage) {
    coat.panel(1, c.rows, (u: number, t: number): Stitch => edge(0.33 + u * 0.017, t, c.hem, 0.004));
    return;
  }
  const bolt = (a: number, b: number, y: number, h: number, start: number, end: number): void => {
    coat.panel(2, 16, (u: number, v: number): Stitch => {
      const width: number = mix(start, end, v);
      const x: number = mix(a, b, v) + (u - 0.5) * width;
      return edge(x, y + v * h, u === 0.5 ? c.thread : c.hem, 0.006);
    });
  };
  bolt(0.74, 0.31, 0.39, 0.235, 0.028, 0.19);
  bolt(0.31, 0.63, 0.625, -0.057, 0.19, 0.16);
  bolt(0.63, 0.26, 0.568, 0.28, 0.16, 0.014);
}

function collar(coat: Pattern, cut: Cut): void {
  const c = CLOTH;
  const joint: Mount = [cut.ribs, cut.ribs, 0];
  const raised = (u: number, v: number): Stitch => {
    const angle: number = mix(-2.45, 2.45, u) * (1 - 0.17 * v);
    const radius: number = cut.scale * (c.collar + 0.046 * v) * (cut.mage ? 0.76 : 1);
    const back: number = 0.5 + 0.5 * Math.cos(angle);
    const high: number = (cut.mage ? 0.29 : 1) * cut.scale * (c.nape * (0.21 + back * 0.8) + 0.017 * Math.cos(angle * 4));
    const x: number = radius * Math.sin(angle);
    const z: number = cut.centre - radius * Math.cos(angle);
    const y: number = cut.neck + mix(-0.064, high, v);
    return { x, y, z, joint, tone: c.lapel.clone().lerp(c.lining, v * v * 0.43) };
  };
  coat.panel(36, 6, raised);
  coat.panel(36, 2, (u: number, v: number): Stitch => {
    const vertex: Stitch = raised(u, 1);
    return { ...vertex, tone: v === 0.5 ? c.braid : c.hem, y: vertex.y + (v - 1) * 0.009, x: vertex.x * 1.015, z: vertex.z * 1.015 };
  });
  for (const layer of [0, 1, 2]) {
    coat.panel(40, 5, (u: number, v: number): Stitch => {
      const angle: number = u * Math.PI * 2;
      const front: number = (1 - Math.cos(angle)) / 2;
      const r: number = cut.scale * (0.109 + (2 - layer) * 0.032 + 0.015 * Math.sin(Math.PI * v));
      const x: number = r * Math.sin(angle);
      const z: number = cut.centre - r * Math.cos(angle) * (cut.mage ? 0.56 + front * 0.21 : 0.9);
      const y: number = cut.neck + cut.scale * (layer * 0.029 - 0.045 + 0.05 * v - Math.pow(front, 4) * (0.054 + layer * 0.009) + 0.014 * Math.sin(angle * 2 + layer));
      const tone: Color = (layer === 1 ? c.lining : c.lapel).clone().multiplyScalar(0.48 + 0.68 * Math.sin(Math.PI * v));
      return { x, y, z, joint, tone };
    });
  }
}

function gatherTails(geometry: BufferGeometry, split: number): void {
  const hem = CLOTH.gather;
  const pos = geometry.getAttribute('position');
  const tucked = new Float32BufferAttribute(new Float32Array(pos.count * 3), 3);
  for (let i: number = 0; i < pos.count; i++) {
    const fold: number = smooth((hem.hip - pos.getY(i)) / hem.reach);
    if (fold === 0) continue;
    const side: Hand = i < split ? 1 : -1;
    tucked.setXYZ(i, side * fold * hem.fan, fold * hem.lift, fold * hem.wrap);
  }
  geometry.morphAttributes.position?.push(tucked);
  geometry.computeBoundingSphere();
}

export function hunterCoat(cut: Cut): BufferGeometry {
  const coat: Pattern = new Pattern();
  tails(coat, cut, 1);
  const split: number = coat.vertexCount;
  tails(coat, cut, -1);
  collar(coat, cut);
  const geometry: BufferGeometry = coat.finish(true);
  if (cut.mage) gatherTails(geometry, split);
  return geometry;
}
