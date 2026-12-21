import { faceAt } from '../../test/facing-support.ts';
import { dummy, offset, shapeArena, SHAPE_DT } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import { refreshPlayer } from '../../sim/world/character.ts';
import { stepWorld } from '../../sim/world/step.ts';
import type { WorldEvent } from '../../sim/world/types.ts';

export interface Sample {
  readonly id: string;
  readonly count: number;
  readonly speed: number;
  readonly flat: number;
  readonly seconds: number;
  readonly hits: number;
  readonly healing: number;
  readonly violation: number;
  readonly end: string;
}

export function channel(id: string, count: number, speed: number, flat: number): Sample {
  const world = shapeArena([]);
  const hero = world.player;
  const aim = offset(4, 0);
  hero.learned.push(id);
  hero.bar = [id, null, null, null, null, null];
  refreshPlayer(world);
  faceAt(hero, aim);
  const skill = must(hero.skills[0], id);
  if (skill.id !== id) throw new Error(id);
  hero.skills[0] = { ...skill, lifeOnHit: skill.lifeOnHit + flat };
  hero.stats = { ...hero.stats, attackSpeed: speed, lifeRegen: 0 };
  hero.mana = hero.stats.maxMana;
  for (let i = 0; i < count; i += 1) {
    const angle: number = 2 * Math.PI * i / count;
    dummy(world, offset(1.4 * Math.cos(angle), 1.4 * Math.sin(angle)));
  }
  let healing: number = 0;
  let hits: number = 0;
  let debt: number = 0;
  let violation: number = 0;
  let frames: number = 0;
  let end: string = 'timeout';
  const rate: number = hero.maxLife * world.content.world.recovery.leechCap;
  while (frames < 30 / SHAPE_DT) {
    hero.life = hero.maxLife / 4;
    const events: WorldEvent[] = stepWorld(world, frames === 0 ? [{ type: 'hold', slot: 0, down: true }, { type: 'skill', slot: 0, aim, targetId: null }] : [{ type: 'steer', aim }], SHAPE_DT);
    frames += 1;
    debt = Math.max(0, debt - rate * SHAPE_DT);
    for (const event of events) {
      if (event.type === 'mend' && event.actorId === hero.id) {
        debt += event.amount;
        healing += event.amount;
      }
      if (event.type === 'damage' && event.targetId !== hero.id) hits += 1;
      if (event.type === 'channel_end') end = 'ended';
    }
    if (debt > rate + 1e-7 && violation === 0) violation = frames;
    if (events.some((event: WorldEvent): boolean => event.type === 'notice' && event.reason === 'no_mana')) end = 'dry';
    if (end !== 'timeout') break;
  }
  return { id, count, speed, flat, seconds: frames * SHAPE_DT, hits, healing, violation, end };
}
