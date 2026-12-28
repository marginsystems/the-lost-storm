import { Color, Vector3 } from 'three';

const DIAL = {
  arc: 60, radius: 0.611, rise: 0.115, rear: 0.246, cant: 0.31,
  first: 2, last: 20, gap: 10, notch: 0.028, trim: 0.013,
  inner: 0.103, lip: 0.029, back: 0.091, face: 0.016,
  scale: 0.15, tick: 5, accent: 0.38, seam: 0.064, width: 0.059,
  point: 0.116, long: 0.188, short: 0.15, prong: 7,
  heel: 0.76, taper: 0.42, relief: 0.028, sweep: 0.28, shoulder: 0.51,
  nicks: new Set<number>([-18, -11, -5, 3, 9, 15, 19]), depth: 0.011, rivet: 0.02,
  bronze: '#bd935e', patina: '#45699f', silver: '#a2b4c3', iron: '#1d303e', crystal: '#9ed7de',
} as const;

const SHELL = {
  cuts: 8, lames: 3, step: 0.084, depth: 0.173, height: 0.194, across: 0.154,
  curve: 0.28, arc: 0.27, flare: 0.048, thickness: 0.012, rims: [0.91, 0.952, 0.86], fold: 0.62,
  overlap: 0.74, crown: 0.26, inset: 0.006, taper: 0.012, drop: 0.027, stepDown: 0.046,
  ridge: 0.029, flareUp: 0.081, sweep: 0.033, under: 0.041,
  pins: { steps: [2, 6], inner: 0.52, outer: 0.98, waist: 0.77, halfWidth: 0.32, bed: 0.006, lip: 0.017, relief: 0.031 },
  boss: { reach: 0.472, drop: 0.124, inset: 0.02, rim: 0.042, size: 0.57 },
  chisel: 0.014, flute: 0.15, point: 0.42, toe: 0.79,
  blue: '#2a4550', seam: '#192432', rim: '#a0b1b8', end: '#aa8147', bright: '#e8c488',
  silver: '#568ed0', pewter: '#3c6fa7', bevel: '#27466a',
} as const;

const GORGET = {
  nape: [0.164, 0.012, -0.14], throat: [0.08, 0.046, 0.094], clasp: [0.211, 0.007, 0.154],
  shoulder: [0.172, -0.077, 0.17], flank: [0.153, -0.126, 0.168], lip: [0.158, -0.151, 0.156],
  neck: [0, -0.055, 0.177], boss: [0, -0.145, 0.208], point: [0, -0.215, 0.187], tip: [0, -0.24, 0.181],
  top: [0, -0.071, 0.195], foot: [0, -0.205, 0.199], corner: [0.043, -0.135, 0.206], jewel: [0, -0.14, 0.224],
} as const;

const HELM = {
  facets: 16, depth: 0.142, width: 0.123, centre: 0.012, crown: 0.27, tilt: 0.028,
  lip: [1.09, 0.138, 0.046], brow: [1.04, 0.157, 0.028],
  shoulder: [0.94, 0.196, 0.01], peak: [0.64, 0.237, 0],
  ribs: [2, 5, 8, 11, 14], flute: 0.21, bevel: [1.03, 0.205, 0.01],
  steel: '#305791', silver: '#87aac8', iron: '#142941', bronze: '#ba8a54',
  keel: [
    [0.009, 0.139, 0.16, 0.141, 0.18],
    [0.024, 0.192, 0.14, 0.203, 0.169],
    [0.019, 0.234, 0.102, 0.262, 0.126],
    [0.016, 0.265, -0.028, 0.321, -0.048],
    [0.009, 0.225, -0.082, 0.246, -0.091],
  ],
} as const;

type Panel = (a: Vector3, b: Vector3, c: Vector3, d: Vector3, colour: Color, heat?: number) => void;
type Face = (a: Vector3, b: Vector3, c: Vector3, colour: Color, heat?: number) => void;
type Hoop = readonly [scale: number, height: number, fall: number];

export function forgeDialHelm(face: Face, mount: number, back: number): void {
  const h = HELM;
  const steel = new Color(h.steel);
  const silver = new Color(h.silver);
  const iron = new Color(h.iron);
  const bronze = new Color(h.bronze);
  const crown = new Vector3(0, h.crown - mount, -h.tilt - back);
  const at = (step: number, [scale, height, fall]: Hoop): Vector3 => {
    const angle: number = step * 2 * Math.PI / h.facets;
    const y: number = height - fall * (1 - Math.cos(angle));
    return new Vector3(h.width * scale * Math.sin(angle), y - mount, h.depth * scale * Math.cos(angle) + h.centre - back);
  };
  for (let i: number = 0; i < h.facets; i++) {
    const next: number = i + 1;
    const ridge: boolean = i === 0 || next === h.facets;
    const band = (from: Hoop, to: Hoop, tint: Color): void => {
      face(at(i, from), at(next, from), at(next, to), tint);
      face(at(next, to), at(i, to), at(i, from), tint);
    };
    band(h.lip, h.brow, bronze);
    band(h.brow, h.shoulder, ridge ? steel : iron);
    band(h.shoulder, h.peak, ridge ? silver : steel);
    face(at(i, h.peak), at(next, h.peak), crown, ridge ? silver : steel);
  }
  for (const rib of h.ribs) {
    const base = at(rib, h.brow);
    const left = at(rib - h.flute, h.shoulder);
    const right = at(rib + h.flute, h.shoulder);
    const seam = at(rib, h.bevel);
    const tip = at(rib, h.peak);
    face(left, base, seam, bronze);
    face(base, right, seam, iron);
    face(right, tip, seam, silver);
    face(tip, left, seam, bronze);
  }
  for (const side of [-1, 1]) {
    let previous: Vector3 | undefined;
    let edge: Vector3 | undefined;
    for (const [width, y, z, top, forward] of h.keel) {
      const outer = new Vector3(side * width, y - mount, z - back);
      const inner = new Vector3(0, top - mount, forward - back);
      if (previous !== undefined && edge !== undefined) {
        const left: Vector3 = side < 0 ? edge : previous;
        const right: Vector3 = side < 0 ? previous : edge;
        const a: Vector3 = side < 0 ? outer : inner;
        const b: Vector3 = side < 0 ? inner : outer;
        face(left, right, b, bronze);
        face(b, a, left, side < 0 ? steel : silver);
      }
      previous = inner;
      edge = outer;
    }
  }
}

export function forgeGateDial(panel: Panel, face: Face): void {
  const f = DIAL;
  const bronze = new Color(f.bronze);
  const patina = new Color(f.patina);
  const silver = new Color(f.silver);
  const iron = new Color(f.iron);
  const crystal = new Color(f.crystal);
  for (const wing of [-1, 1]) {
    const at = (hour: number, inset: number, z: number): Vector3 => {
      const a: number = wing * hour * 2 * Math.PI / f.arc;
      const chip: number = inset === 0 && f.nicks.has(wing * hour) ? f.depth : 0;
      const radius: number = f.radius - inset - chip;
      const y: number = radius * Math.cos(a);
      return new Vector3(radius * Math.sin(a), y + f.rise, z - f.rear - y * f.cant);
    };
    const end: number = f.last + wing;
    const cap = (hour: number): void => {
      const outer = at(hour, 0, 0);
      const faceEdge = at(hour, f.trim, f.face);
      const inner = at(hour, f.inner, f.face);
      const rear = at(hour, f.inner, -f.back);
      const heel = at(hour, 0, -f.back);
      const lip = at(hour, f.lip, 0);
      const bed = at(hour, f.inner - f.trim, 0);
      face(heel, outer, faceEdge, silver, f.seam);
      face(heel, faceEdge, lip, bronze);
      panel(heel, lip, bed, rear, patina);
      face(rear, bed, inner, silver, f.seam);
    };
    cap(f.first);
    cap(end);
    if (wing < 0) {
      cap(f.gap);
      cap(f.gap + 1);
    }
    for (let i: number = f.first; i < end; i++) {
      if (wing < 0 && i === f.gap) continue;
      const next: number = i + 1;
      const faceBand = (a: number, az: number, b: number, bz: number, metal: Color, heat: number = 0): void => {
        panel(at(i, a, az), at(next, a, az), at(next, b, bz), at(i, b, bz), metal, heat);
      };
      const wide: boolean = (i - f.first) % f.tick === 0;
      faceBand(0, -f.back, 0, 0, wide ? bronze : patina);
      faceBand(0, 0, f.trim, f.face, silver, f.seam);
      faceBand(f.trim, f.face, f.lip, 0, bronze);
      faceBand(f.lip, 0, f.inner - f.trim, 0, wide ? patina : iron);
      faceBand(f.inner - f.trim, 0, f.inner, f.face, wide ? bronze : patina);
      faceBand(f.inner, f.face, f.inner, -f.back, wide ? bronze : patina, f.seam);
      faceBand(f.inner, -f.back, f.trim, -f.back, wide ? bronze : patina);
      faceBand(f.trim, -f.back, 0, -f.back, silver, f.seam);
      const mark: number = i + 0.5;
      const side: number = wide ? f.accent : f.scale;
      const left: Vector3 = at(mark - side, f.trim, f.face);
      const right: Vector3 = at(mark + side, f.trim, f.face);
      const tip: Vector3 = at(mark, f.inner + (wide ? f.notch : -f.notch), f.face);
      if (!wide) {
        face(left, right, tip, silver);
        continue;
      }
      const peak: Vector3 = at(mark, f.width, f.lip);
      face(left, peak, tip, silver, f.accent);
      face(peak, right, tip, crystal, f.accent);
      face(left, right, peak, iron);
      const reverse = at(mark, f.trim, -f.back);
      const anchor = at(mark, f.inner, -f.back - f.rivet);
      face(reverse, at(mark - side, f.width, -f.back), anchor, silver);
      face(reverse, at(mark + side, f.width, -f.back), anchor, bronze);
      const reach: number = i === f.prong ? (wing < 0 ? f.long : f.short) : f.point;
      const width: number = i === f.first ? f.accent : f.heel;
      const ridge = at(mark, -reach * f.shoulder, f.relief);
      const foot = at(mark, f.trim, f.lip);
      const apex = at(mark - f.sweep, -reach, -f.trim);
      const root = at(mark, f.trim, -f.back);
      for (const flank of [-1, 1]) {
        const base = at(mark + flank * width, f.trim, 0);
        const point = at(mark + flank * f.taper, -reach * f.shoulder, 0);
        const rear = at(mark + flank * f.taper, -reach * f.shoulder, -f.back);
        panel(foot, base, point, ridge, flank < 0 ? silver : patina);
        face(ridge, point, apex, flank < 0 ? bronze : silver);
        face(apex, point, rear, bronze);
        face(root, apex, rear, patina);
        face(base, rear, point, iron);
        face(base, rear, root, iron);
      }
    }
  }
}

export function forgeDialShoulder(panel: Panel, face: Face, span: number): void {
  const s = SHELL;
  const blue = new Color(s.blue);
  const seam = new Color(s.seam);
  const rim = new Color(s.rim);
  const end = new Color(s.end);
  const bright = new Color(s.bright);
  const bevel = new Color(s.bevel);
  const plates: readonly Color[] = [new Color(s.silver), new Color(s.pewter), blue];
  const g = GORGET;
  const plate = ([x, y, z]: readonly [number, number, number]): Vector3 => new Vector3(x * span, y, z);
  face(plate(g.nape), plate(g.clasp), plate(g.throat), blue);
  panel(plate(g.throat), plate(g.clasp), plate(g.shoulder), plate(g.neck), bevel);
  panel(plate(g.neck), plate(g.shoulder), plate(g.flank), plate(g.boss), plates[0] ?? rim);
  face(plate(g.boss), plate(g.flank), plate(g.point), blue);
  panel(plate(g.point), plate(g.flank), plate(g.lip), plate(g.tip), end);
  face(plate(g.top), plate(g.corner), plate(g.jewel), bright);
  face(plate(g.corner), plate(g.foot), plate(g.jewel), rim);
  for (let layer: number = 0; layer < s.lames; layer++) {
    const edge: number = s.rims[layer] ?? s.rims[0];
    const at = (step: number, u: number, raise: number = 0): Vector3 => {
      const t: number = step / s.cuts * (Math.PI + 2 * s.arc) - s.arc;
      const hump: number = Math.sin(t);
      const lip: number = u * u;
      const reach: number = s.across + s.step * layer + s.depth * u * (s.overlap + s.crown * hump);
      const nick: number = step === (span < 0 ? s.cuts - 2 - layer : 2 + layer) ? s.chisel * lip : 0;
      const x: number = reach - s.flare * (1 - hump) - u * layer * s.inset - nick;
      const radius: number = s.height + raise + s.thickness * Math.sin(Math.PI * u) - layer * s.taper;
      const keel: number = Math.pow(Math.max(0, hump), 3);
      const y: number = radius * hump - s.drop - layer * s.stepDown - lip * s.curve * s.depth + keel * (s.ridge + lip * s.flareUp);
      return new Vector3(x * span, y, radius * Math.cos(t) - keel * u * s.sweep);
    };
    for (let step: number = 0; step < s.cuts; step++) {
      const band = (a: number, b: number, from: number, to: number, tint: Color): void => {
        panel(at(step, a, from), at(step, b, to), at(step + 1, b, to), at(step + 1, a, from), tint);
      };
      band(0, s.fold, 0, s.thickness, plates[layer] ?? blue);
      band(s.fold, edge, s.thickness, 0, bevel);
      band(edge, 1, 0, s.thickness, layer === 1 ? end : rim);
      band(1, 1, s.thickness, -s.under, seam);
      if (layer === s.lames - 1) {
        const boss = s.boss;
        const centre = new Vector3(boss.reach * span, -boss.drop, -boss.inset);
        const left = at(step, 1, -s.under);
        const right = at(step + 1, 1, -s.under);
        const a: Vector3 = left.clone().lerp(centre, boss.size);
        const b: Vector3 = right.clone().lerp(centre, boss.size);
        a.x = (boss.reach - boss.rim) * span;
        b.x = a.x;
        panel(left, right, b, a, step % 2 === 0 ? blue : bevel);
        face(a, b, centre, step % 2 === 0 ? end : rim);
      }
    }
    const pins = s.pins;
    const crest: number = s.cuts / 2;
    const toe = at(crest, s.toe, pins.lip);
    const back = at(crest, 0, pins.bed);
    const ridge = at(crest, s.point, pins.relief);
    for (const flank of [-1, 1]) {
      const wing = at(crest + flank * s.flute, s.point, pins.bed);
      face(back, wing, ridge, flank < 0 ? bevel : end);
      face(wing, toe, ridge, flank < 0 ? end : bright);
    }
    for (const side of pins.steps) {
      const a: Vector3 = at(side, pins.inner, pins.bed);
      const b: Vector3 = at(side, pins.outer, pins.lip);
      const c: Vector3 = at(side - pins.halfWidth, pins.waist, pins.bed);
      const d: Vector3 = at(side + pins.halfWidth, pins.waist, pins.bed);
      const pin: Vector3 = at(side, pins.waist, pins.relief);
      face(a, c, pin, bright);
      face(c, b, pin, end);
      face(b, d, pin, rim);
      face(d, a, pin, bright);
    }
  }
}
