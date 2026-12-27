import type { SkillDef } from '../../sim/content/types.ts';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import type { WorldEvent } from '../../sim/world/types.ts';
import type { Mote } from './hit-matter.ts';
import type { Scatter } from './spark-spray.ts';

export const SPELL_DEBRIS = {
  budget: 48,
  groundCount: 24,
  hitCount: 7,
  reach: 4.2,
  hitReach: 1.35,
  groundHeight: 0.18,
  hitHeight: 1.05,
  heightNoise: 0.25,
  fan: 2.8,
  spokeNoise: 0.75,
  rayStretch: 0.035,
  raySize: 0.017,
  rayLife: 0.31,
  shardLife: 0.54,
  flightSpread: 0.48,
  gravity: 16,
  drag: 2.4,
  cloudLife: 0.72,
  cloudSize: 0.41,
  cloudDrag: 3.1,
  cloudLift: 0.84,
  cloudRise: -0.6,
  cloudCover: 0.44,
  glint: 2.9,
  shardCover: 0.74,
  variation: 0.43,
  speed: 3.5,
  lift: 4.8,
  sootShare: 4,
  chipShare: 3,
  rimShare: 0.22,
  plumeShare: 0.65,
  fire: { ray: 0xffbc50, chip: 0xff551c, haze: 0x32241f, size: 0.063, glow: 1.6 },
  ice: { ray: 0xddfbff, chip: 0x9cdcff, haze: 0x79a3bb, size: 0.11, glow: 1.85 },
  storm: { ray: 0x9acfff, chip: 0x94deff, haze: 0x455580, size: 0.045, glow: 1.45 },
  steel: { ray: 0xffe4b1, chip: 0xbf8c52, haze: 0x483633, size: 0.046, glow: 0.8 },
} as const;

type DebrisPalette = (typeof SPELL_DEBRIS)['fire' | 'ice' | 'storm' | 'steel'];
type Fragment = { -readonly [K in keyof Mote]: Mote[K] };
export type SpellDebris = (events: readonly WorldEvent[], density: number) => void;

function palette(skill: SkillDef): DebrisPalette | null {
  if (skill.vfx.water !== null || skill.vfx.shadow !== null || skill.vfx.impact === null) return null;
  if (skill.damage.type === 'frost') return SPELL_DEBRIS.ice;
  if (skill.vfx.lightning !== null || skill.damage.type === 'storm') return SPELL_DEBRIS.storm;
  if (skill.damage.type === 'fire') return SPELL_DEBRIS.fire;
  if (skill.delivery.type === 'arc' && skill.vfx.cue === 'blade') return SPELL_DEBRIS.steel;
  return null;
}

export function createSpellDebris(scatter: Scatter, random: () => number = Math.random): SpellDebris {
  const look = SPELL_DEBRIS;
  const pieces: Fragment[] = Array.from({ length: look.groundCount }, (): Fragment => ({
    kind: 'streak', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, size: 0, stretch: 0, gravity: 0, drag: 0, color: 0, glow: 0, cover: 0,
  }));
  const burst: Mote[] = [];
  let left: number = 0;
  const cast = (skill: SkillDef, at: ReadonlyVec2, radius: number, direction: ReadonlyVec2 | null, density: number): void => {
    const tint: DebrisPalette | null = palette(skill);
    if (tint === null || radius <= 0 || skill.vfx.light <= 0) return;
    const ground: boolean = direction === null;
    const count: number = Math.min(left, Math.round((ground ? look.groundCount : look.hitCount) * density));
    if (count < 1) return;
    const centre: number = direction === null ? random() * Math.PI * 2 : Math.atan2(direction.x, direction.z);
    const spread: number = ground ? Math.PI * 2 : look.fan;
    const reach: number = Math.min(radius, look.reach);
    burst.length = 0;
    for (let index: number = 0; index < count; index += 1) {
      const part: Fragment | undefined = pieces[index];
      if (part === undefined) break;
      const angle: number = centre + spread * ((index + look.spokeNoise * random()) / count - 0.5);
      const x: number = Math.sin(angle);
      const z: number = Math.cos(angle);
      const haze: boolean = (index + 1) % look.sootShare === 0;
      const chip: boolean = !haze && (index + 1) % look.chipShare === 0;
      const scatterFrom: number = ground ? reach * look.rimShare * random() : 0;
      const scale: number = 1 - random() * look.variation;
      const speed: number = reach * (haze ? look.plumeShare : look.speed) * (1 - random() * look.flightSpread);
      part.kind = haze ? 'puff' : 'streak';
      part.x = at.x + x * scatterFrom;
      part.y = (ground ? look.groundHeight : look.hitHeight) + random() * look.heightNoise;
      part.z = at.z + z * scatterFrom;
      part.vx = x * speed;
      part.vy = haze ? look.cloudLift : look.lift * random();
      part.vz = z * speed;
      part.life = scale * (haze ? look.cloudLife : chip ? look.shardLife : look.rayLife);
      part.size = scale * (haze ? look.cloudSize : chip ? tint.size : look.raySize);
      part.stretch = haze || chip ? 0 : look.rayStretch;
      part.gravity = haze ? look.cloudRise : look.gravity;
      part.drag = haze ? look.cloudDrag : look.drag;
      part.color = haze ? tint.haze : chip ? tint.chip : tint.ray;
      part.glow = haze ? look.cloudCover : chip ? tint.glow : look.glint;
      part.cover = haze ? look.cloudCover : chip ? look.shardCover : 0;
      burst.push(part);
    }
    left -= burst.length;
    scatter(at.x, at.z, burst);
  };
  return (events: readonly WorldEvent[], density: number): void => {
    const scale: number = Math.min(1, Math.max(0, density));
    left = Math.round(look.budget * scale);
    for (const event of events) {
      if (left <= 0) return;
      if (event.type === 'skill_impact' && !event.echo && event.fromPulse !== true && event.skill.delivery.type === 'nova') {
        cast(event.skill, event.origin, event.skill.delivery.radius, null, scale);
      } else if (event.type === 'hazard' && event.burst && event.hazard.skill.delivery.type === 'mark') {
        cast(event.hazard.skill, event.hazard.pos, event.hazard.radius, null, scale);
      } else if (event.type === 'area' && event.stage === 'start') {
        const { skill, pos } = event.area;
        if (skill.delivery.type === 'area' && skill.delivery.opening && skill.delivery.length === 0) cast(skill, pos, skill.delivery.radius, null, scale);
      } else if (event.type === 'damage' && !event.burn) {
        const delivery = event.skill.delivery.type;
        if (delivery === 'projectile' || delivery === 'arc') cast(event.skill, event.pos, look.hitReach, event.direction, scale);
      }
    }
  };
}
