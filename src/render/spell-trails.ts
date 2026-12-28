import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Mesh, ShaderMaterial } from 'three';
import type { Scene } from 'three';
import type { SkillDef } from '../../sim/content/types.ts';
import type { VfxStyle } from '../../sim/content/vfx-types.ts';
import type { Vec2 } from '../../sim/math.ts';
import { findActor } from '../../sim/world/combat.ts';
import type { World, WorldEvent } from '../../sim/world/types.ts';
import { isSolid } from './shot-bodies.ts';
import { floorUp } from './terrain-lift.ts';

type Shape = 'steel' | 'cut' | 'cinder' | 'fork' | 'spire' | 'coil' | 'gust' | 'lance' | 'weave' | 'fall' | 'dial' | 'tide';
interface Volley {
  readonly shape: Shape;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly angle: number;
  readonly spread: number;
  readonly radius: number;
  readonly color: Color;
  readonly rank: Rank;
  readonly seed: number;
  readonly life: number;
  age: number;
}

export interface SpellTrails {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  take(event: WorldEvent, world: World): void;
  update(dt: number, mobile: boolean): void;
  clear(): void;
}

const STEPS = 12;
const LIMIT = 144;
const TRAILS = {
  mobile: 44, volleys: 20, count: { common: 3, boss: 16 }, dial: 24,
  steel: 0.15, brief: 0.24, duration: 0.43, bossLife: 1.42, echoDelay: 0.2,
  projectile: 1.1, chain: 0.94, beam: 0.92, blink: 1.13, self: 0.65, launch: 1.45, cast: 1.2,
} as const;
const BLOWS: ReadonlySet<VfxStyle> = new Set<VfxStyle>(['claw', 'slash', 'heave', 'gap']);
type Rank = 'common' | 'boss';

function rankOf(world: World, id: number): Rank | null {
  const actor = findActor(world, id);
  if (actor?.kind !== 'monster') return null;
  return actor.def.boss === null ? 'common' : 'boss';
}

export function throwsLight({ vfx, delivery, leap }: Pick<SkillDef, 'vfx' | 'delivery' | 'leap'>): boolean {
  if (vfx.lightning !== null) return true;
  if (vfx.punch !== null || isSolid(vfx.body)) return false;
  if (vfx.style === 'shockwave') return delivery.type !== 'arc' && leap === null;
  return !BLOWS.has(vfx.style);
}

const FULL = Math.PI * 2;

function shapeOf(skill: SkillDef): Shape {
  switch (skill.form) {
    case 'loom_every_thread': case 'stitcher_bind_room': return 'weave';
    case 'colossus_everything_falls': case 'rival_bring_down': return 'fall';
    case 'reclaimer_reclaim': case 'seeker_shatter_hour': return 'dial';
    case 'sluice_open': case 'tide_crash': case 'sluice_backwash': return 'tide';
  }
  switch (skill.vfx.style) {
    case 'fire': case 'firebird': case 'brand': case 'blaze': return 'cinder';
    case 'storm': case 'fork': case 'beam': case 'bolt': return 'fork';
    case 'wind': case 'wave': case 'roll': case 'gale': return 'gust';
    case 'orb': case 'mend': case 'mist': return 'coil';
    case 'claw': case 'heave': case 'slash': case 'shockwave': case 'gap': break;
  }
  return 'spire';
}

function trailMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
    vertexShader: `
      attribute vec3 alongTrail;
      attribute vec3 tint;
      attribute vec2 edge;
      varying vec3 lightTint;
      varying float across;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.);
        vec2 d = (modelViewMatrix * vec4(alongTrail, 0.)).xy;
        p.xy += vec2(-d.y,d.x) * edge.x * inversesqrt(max(dot(d,d),.000001));
        gl_Position = projectionMatrix * p;
        across = edge.y;
        lightTint = tint;
      }`,
    fragmentShader: `
      varying vec3 lightTint;
      varying float across;
      void main() {
        float a = max(0.,1.-abs(across));
        float core = pow(a, 9.);
        gl_FragColor = vec4(lightTint * (.54*a*a + 1.7*core) + .28*core*lightTint.gbr, 1.);
        #include <colorspace_fragment>
      }`,
  });
}

export function createSpellTrails(scene: Scene): SpellTrails {
  const active: Volley[] = [];
  const shots: Map<number, Rank> = new Map();
  const geometry: BufferGeometry = new BufferGeometry();
  const buffer = (name: string, size: number): BufferAttribute => {
    const attr: BufferAttribute = new BufferAttribute(new Float32Array(LIMIT * (STEPS + 1) * 2 * size), size).setUsage(DynamicDrawUsage);
    geometry.setAttribute(name, attr);
    return attr;
  };
  const position: BufferAttribute = buffer('position', 3);
  const along: BufferAttribute = buffer('alongTrail', 3);
  const tint: BufferAttribute = buffer('tint', 3);
  const edge: BufferAttribute = buffer('edge', 2);
  const indices: number[] = [];
  for (let i = 0; i < LIMIT * (STEPS + 1); i++) {
    if (i % (STEPS + 1) === STEPS) continue;
    const j: number = i * 2;
    indices.push(j, j + 1, j + 2, j + 2, j + 1, j + 3);
  }
  geometry.setIndex(indices);
  geometry.setDrawRange(0, 0);
  const mesh = new Mesh(geometry, trailMaterial());
  mesh.name = 'SpellTrails';
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.material.forceSinglePass = true;
  scene.add(mesh);

  const emit = (skill: SkillDef, pos: Vec2, rank: Rank | null, radius: number, direction?: Vec2, arc?: number): void => {
    if (radius <= 0 || rank === null || (rank === 'common' && !throwsLight(skill))) return;
    const shape: Shape = arc === undefined
      ? direction === undefined ? shapeOf(skill) : 'lance'
      : throwsLight(skill) ? 'cut' : 'steel';
    const slot: number = active.findIndex((v: Volley): boolean => v.rank === 'common' && rank === 'boss');
    if (active.length >= TRAILS.volleys && slot < 0) return;
    const volley: Volley = {
      x: pos.x, z: pos.z, y: floorUp(pos.x, 0, pos.z), shape, rank, age: 0,
      radius: radius, color: new Color(skill.vfx.color),
      seed: Array.from(skill.form).reduce((hash: number, c: string): number => (hash * 31 + c.charCodeAt(0)) % 997, 0),
      angle: direction === undefined ? 0 : Math.atan2(direction.z, direction.x),
      spread: (arc ?? 0) * Math.PI / 180,
      life: shape === 'steel' ? TRAILS.steel : (shape === 'cut' || shape === 'lance' ? TRAILS.brief : TRAILS.duration) * (rank === 'boss' ? TRAILS.bossLife : 1),
    };
    active.splice(slot < 0 ? active.length : slot, 0, volley);
    if (active.length > TRAILS.volleys) active.pop();
  };

  let count = 0;
  const strand = (v: Volley, i: number, n: number): void => {
    const boss: boolean = v.rank === 'boss';
    const echo: boolean = boss && i >= n / 2;
    const phase: number = i * 2.39996 + v.seed;
    const noise: number = Math.sin(phase * 17.4);
    const delay: number = (echo ? TRAILS.echoDelay : 0) + 0.045 * (1 + noise);
    const t: number = (v.age / v.life - delay) / (1 - delay);
    if (t <= 0 || t >= 1) return;
    const head: number = 1 - (1 - t) ** 3;
    const tail: number = t * t;
    const energy: number = (v.shape === 'steel' ? 0.56 : boss ? 1.15 : 0.48) * Math.min(1, t * 12) * (1 - t ** 2);
    const scale: number = (boss ? Math.min(1.65, 0.44 + v.radius * 0.32) : 1) * (echo ? 0.56 : 1) * (1 + noise * 0.24);
    const height: number = Math.min(2.1, v.radius * 0.65) * scale;
    let px = 0, py = 0, pz = 0;
    for (let j = 0; j <= STEPS; j++) {
      const s: number = j / STEPS;
      const u: number = tail + (head - tail) * s;
      const arch: number = Math.sin(Math.PI * u);
      let a: number = phase;
      let r: number = v.radius * u * (0.81 + 0.15 * noise);
      let y: number = 0.28 + height * arch;
      let width = 0.14;
      switch (v.shape) {
        case 'weave': {
          const offset: number = ((i % 8) - 3.5) / 4;
          const across: number = Math.sqrt(1 - offset * offset) * (2 * u - 1);
          a = Math.atan2(offset, across) + (echo ? 1 : -1) * 0.72;
          r = Math.hypot(offset, across) * v.radius * 0.94;
          y = 0.42 + height * arch * (0.5 + 0.21 * Math.cos(u * FULL + phase));
          width = 0.085;
          break;
        }
        case 'dial':
          a = FULL * (i % 12) / 12 + (echo ? -u : 1 - u) * 0.38;
          r = v.radius * (1 - u * (echo ? 0.55 : 0.93));
          y = 0.36 + height * (1 - u) * (i % 3 === 0 ? 1 : 0.48);
          width = i % 3 === 0 ? 0.25 : 0.1;
          break;
        case 'fall':
          r = v.radius * (0.54 + 0.32 * noise + u * 0.12);
          y = 0.24 + height * (echo ? arch * 0.52 : 1.5 * (1 - u * u));
          width = echo ? 0.14 : 0.31;
          break;
        case 'tide':
          a += u * (echo ? -0.92 : 0.92);
          r = v.radius * (echo ? 0.86 - 0.44 * u : 0.9 * u);
          y = 0.36 + height * arch * u;
          width = 0.23;
          break;
        case 'steel':
          a = v.angle + v.spread * (u - 0.5);
          r = v.radius * 0.92;
          y = 0.56 + u * 0.36;
          width = 0.14;
          break;
        case 'cut':
          a = v.angle + v.spread * (u - 0.5) * (echo ? -1 : 1);
          r = v.radius * (0.88 + noise * 0.09);
          y = 0.98 + noise * 0.26 + (u - 0.5) * (echo ? -1 : 1);
          width = i === 0 ? 0.36 : 0.09;
          break;
        case 'lance':
          a = v.angle + Math.min(0.54, 0.6 / v.radius) * noise * (1 - u);
          r = u * v.radius;
          y = 1.16 + 0.62 * Math.cos(phase) * arch;
          break;
        case 'fork':
          a += Math.sin(j * 43 + phase) * 0.14;
          y = 0.52 + height * (0.35 * arch + 0.14 * Math.sin(j * 67 + phase) + (echo ? 1 - u : 0));
          width = 0.105;
          break;
        case 'cinder':
          a += u * 0.86;
          y += height * u * 0.52;
          width = 0.24;
          break;
        case 'spire':
          y = 0.21 + height * (echo ? u : arch * 0.56);
          if (echo) r = v.radius * (0.48 + u * 0.29 + 0.1 * noise);
          break;
        case 'coil':
          a += u * 3.8;
          r = v.radius * (0.48 + noise * 0.1) * (1 - 0.83 * u);
          y = 0.22 + height * u * 1.38;
          break;
        case 'gust':
          a -= u * 2.7;
          y = 0.42 + height * (0.35 + 0.28 * noise) * arch;
          break;
      }
      const x: number = v.x + Math.cos(a) * r;
      const z: number = v.z + Math.sin(a) * r;
      y += v.y;
      const k: number = 2 * (count * (STEPS + 1) + j);
      const taper: number = Math.sin(s * Math.PI) * (0.34 + s);
      const w: number = width * scale * taper;
      const power: number = energy * taper * (boss ? Math.min(1, v.radius * 0.23) : 1);
      for (let b = k; b <= k + 1; b++) {
        position.setXYZ(b, x, y, z);
        tint.setXYZ(b, v.color.r * power, v.color.g * power, v.color.b * power);
        edge.setXY(b, b === k ? -w : w, b === k ? -1 : 1);
        along.setXYZ(b, x - px, y - py, z - pz);
      }
      px = x;
      py = y;
      pz = z;
    }
    count++;
  };

  return {
    mesh,
    take(event: WorldEvent, world: World): void {
      if (event.type === 'projectile_spawn') {
        const rank: Rank | null = rankOf(world, event.projectile.ownerId);
        if (rank !== null) shots.set(event.projectile.id, rank);
        return;
      }
      if (event.type === 'projectile_end') {
        const rank: Rank | null = shots.get(event.id) ?? null;
        shots.delete(event.id);
        if (event.hit) emit(event.skill, event.pos, rank, TRAILS.projectile);
        return;
      }
      if (event.type === 'chain') {
        const rank: Rank | null = rankOf(world, event.actorId);
        for (const point of event.points.slice(1)) emit(event.skill, point, rank, TRAILS.chain);
      }
      if (event.type === 'damage' && !event.burn && event.skill.delivery.type === 'beam') emit(event.skill, event.pos, rankOf(world, event.sourceId), TRAILS.beam);
      if (event.type === 'blink') emit(event.skill, event.to, rankOf(world, event.actorId), TRAILS.blink);
      if (event.type !== 'skill_impact' && event.type !== 'hazard' && event.type !== 'area') return;
      if (event.type === 'hazard' && !event.burst) return;
      if (event.type === 'area' && event.stage !== 'start') return;
      const source = event.type === 'area' ? event.area : event.type === 'hazard' ? event.hazard : event;
      const rank: Rank | null = rankOf(world, 'ownerId' in source ? source.ownerId : source.actorId);
      const skill: SkillDef = source.skill;
      const d = skill.delivery;
      if (event.type === 'hazard') {
        if (d.type === 'mark') emit(skill, event.hazard.pos, rank, event.hazard.radius);
        return;
      }
      if (event.type === 'area') {
        if (d.type === 'area') emit(skill, event.area.pos, rank, event.area.reach > 0 ? event.area.reach : d.radius, event.area.reach > 0 ? event.area.toward : undefined);
        return;
      }
      switch (d.type) {
        case 'arc': emit(skill, event.origin, rank, d.reach, event.direction, d.arcDegrees); break;
        case 'nova': emit(skill, event.origin, rank, d.radius > 0 ? d.radius : TRAILS.self); break;
        case 'projectile': case 'beam': case 'chain': case 'dash':
          emit(skill, event.origin, rank, TRAILS.launch, event.direction);
          break;
        case 'field': case 'mark': case 'revive': case 'summon': case 'blink':
          emit(skill, event.origin, rank, TRAILS.cast);
          break;
        case 'area': break;
      }
    },
    update(dt: number, mobile: boolean): void {
      count = 0;
      const budget: number = mobile ? TRAILS.mobile : LIMIT;
      for (let i = 0; i < active.length;) {
        const v: Volley | undefined = active[i];
        if (v === undefined) break;
        v.age += dt;
        if (v.age >= v.life) {
          active.splice(i, 1);
          continue;
        }
        const n: number = v.shape === 'steel' ? 1 : v.rank === 'boss' && v.shape === 'dial' ? TRAILS.dial : TRAILS.count[v.rank];
        for (let j = 0; j < n; j++) {
          if (count >= budget) break;
          strand(v, j, n);
        }
        i++;
      }
      mesh.visible = count > 0;
      geometry.setDrawRange(0, count * STEPS * 6);
      if (!mesh.visible) return;
      for (const attr of [position, along, tint, edge]) {
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, count * (STEPS + 1) * 2 * attr.itemSize);
        attr.needsUpdate = true;
      }
    },
    clear(): void {
      shots.clear();
      active.length = 0;
      geometry.setDrawRange(0, 0);
      mesh.visible = false;
    },
  };
}
