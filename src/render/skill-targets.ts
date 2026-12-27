import { Color, Vector3, type OrthographicCamera, type Scene } from 'three';
import type { Content } from '../../sim/content/types.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import { ACTOR, poseOf, type ActorView } from './actor-view.ts';
import { blowOn, impactFlash, type DamageEvent } from './body-recoil.ts';
import type { CharacterLibrary } from './character-loader.ts';
import { createMonsterBodyMaker, type MonsterBodyMaker } from './monster-body.ts';
import { strikeHolds, type StrikeHolds } from './strike-holds.ts';

const MARK = {
  height: 270,
  width: 50,
  barHeight: 5,
  inset: 3,
  gap: 0.31,
  clearance: 8,
  lag: 4.5,
  fall: 0.46,
  fade: 0.26,
  linger: 0.58,
  drift: 19,
  lead: 0.08,
  pulse: 0.15,
  size: 23,
  edge: '#bc9467',
  dark: '#100e15',
  life: '#c74a37',
  shine: '#ff9a69',
  trail: '#ffda9a',
  hit: '#fff2cf',
  critical: '#ffc062',
  fire: '#ff9557',
  blur: 4,
} as const;

const white: Color = new Color(MARK.hit);
const ember: Color = new Color(MARK.fire);

interface Target {
  readonly actor: ActorView;
  readonly monster: MonsterState;
  trail: number;
  height: number;
  age: number;
  damage: number;
  crit: boolean;
}

export interface SkillTargets {
  prepare(world: World): void;
  step(world: World, dt: number): void;
  rate(id: number): number;
  paint(canvas: HTMLCanvasElement): void;
  dispose(): void;
}

function struck(target: Target, event: DamageEvent, world: World): void {
  const { actor, monster } = target;
  const strength: number = impactFlash(event, monster.maxLife, false);
  actor.hit(event.burn ? ember : white, strength, event.staggered === true && !event.killed, event.burn ? null : blowOn(world, monster, event));
  target.damage = (target.age < MARK.lead ? target.damage : 0) + event.amount;
  target.crit = (target.age < MARK.lead && target.crit) || event.crit;
  target.age = 0;
}

function health(context: CanvasRenderingContext2D, target: Target, x: number, y: number): void {
  const { age, monster } = target;
  const left: number = x - MARK.width / 2;
  const life: number = Math.max(0, monster.life / monster.maxLife);
  const fade: number = monster.alive ? 1 : Math.max(0, 1 - monster.deadTime / MARK.fall);
  context.globalAlpha = fade;
  context.fillStyle = MARK.dark;
  context.fillRect(left - 2, y - 2, MARK.width + 4, MARK.barHeight + 4);
  context.fillStyle = MARK.edge;
  context.fillRect(left - 1, y - 1, MARK.width + 2, MARK.barHeight + 2);
  context.fillStyle = MARK.dark;
  context.fillRect(left, y, MARK.width, MARK.barHeight);
  context.fillStyle = MARK.trail;
  context.fillRect(left, y, target.trail * MARK.width, MARK.barHeight);
  context.fillStyle = MARK.life;
  context.fillRect(left, y, life * MARK.width, MARK.barHeight);
  context.fillStyle = MARK.shine;
  context.fillRect(left, y, life * MARK.width, 1);
  if (age > MARK.linger || target.damage <= 0) return;
  const amount: string = String(target.damage);
  const top: number = Math.max(MARK.size, y - MARK.clearance - MARK.drift * age);
  const grow: number = 1 + MARK.pulse * Math.max(0, 1 - age / MARK.lead);
  context.globalAlpha = Math.min(1, (MARK.linger - age) / MARK.fade);
  context.font = `bold ${Math.round(MARK.size * grow)}px "Alegreya Sans", sans-serif`;
  context.lineWidth = MARK.blur;
  context.strokeStyle = MARK.dark;
  context.strokeText(amount, x, top);
  context.fillStyle = target.crit ? MARK.critical : MARK.hit;
  context.fillText(amount, x, top);
}

export function createSkillTargets(content: Content, library: CharacterLibrary, scene: Scene, camera: OrthographicCamera): SkillTargets {
  const make: MonsterBodyMaker = createMonsterBodyMaker(library, content, false);
  const pool: Target[] = [];
  const holds: StrikeHolds = strikeHolds();
  const point: Vector3 = new Vector3();
  let count: number = 0;
  return {
    prepare(world: World): void {
      holds.clear();
      count = world.monsters.length;
      for (const [index, target] of pool.entries()) if (index >= count) target.actor.detach();
      for (const [index, monster] of world.monsters.entries()) {
        const previous: Target | undefined = pool[index];
        const actor: ActorView | null = previous?.actor ?? make({ def: monster.def, facing: monster.facing });
        if (actor === null) throw new Error(`Cannot display ${monster.def.name} in a skill preview`);
        if (previous !== undefined) actor.revive();
        actor.face(monster.facing);
        if (actor.rig.root.parent === null) scene.add(actor.rig.root);
        pool[index] = { actor, monster, trail: 1, height: actor.height, age: MARK.linger, damage: 0, crit: false };
      }
    },
    rate: (id: number): number => holds.rate(id),
    step(world: World, dt: number): void {
      holds.handle(world.events, world);
      const fallen: number[] = holds.step(dt);
      for (const [index, target] of pool.entries()) {
        if (index >= count) break;
        const { actor, monster } = target;
        target.age += dt;
        for (const event of world.events) if (event.type === 'damage' && event.targetId === monster.id) struck(target, event, world);
        const life: number = Math.max(0, monster.life / monster.maxLife);
        if (target.age > MARK.lead) target.trail += (life - target.trail) * (1 - Math.exp(-MARK.lag * dt));
        if (fallen.includes(monster.id)) actor.die(true);
        actor.sync(dt * holds.rate(monster.id), poseOf(monster, null), { rise: 1, floor: 0, turnRate: ACTOR.turnRate, monsterTurn: true, seen: true, wallDt: dt });
        if (monster.alive) target.height = actor.headRise(dt);
      }
    },
    paint(canvas: HTMLCanvasElement): void {
      const context: CanvasRenderingContext2D | null = canvas.getContext('2d');
      if (context === null) return;
      const scale: number = canvas.height / MARK.height;
      const width: number = canvas.width / scale;
      const edge: number = MARK.width / 2 + MARK.inset;
      context.save();
      context.scale(scale, scale);
      context.textAlign = 'center';
      context.lineJoin = 'round';
      for (const [index, target] of pool.entries()) {
        if (index >= count) break;
        const { x, z } = target.monster.pos;
        point.set(x, target.height + MARK.gap, z).project(camera);
        if (Math.abs(point.x) > 1 || point.y < -1) continue;
        const across: number = Math.max(edge, Math.min(width - edge, (point.x + 1) * width / 2));
        const above: number = Math.max(MARK.size + MARK.clearance, (1 - point.y) * MARK.height / 2);
        health(context, target, Math.round(across), Math.round(above));
      }
      context.restore();
    },
    dispose(): void {
      for (const target of pool) target.actor.dispose();
      pool.length = 0;
      count = 0;
    },
  };
}
