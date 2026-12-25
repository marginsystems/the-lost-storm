import { setClass } from '../hud/dom.ts';
import type { SkillCountdown } from '../hud/skill-countdown.ts';
import type { FlaskVessel } from '../hud/flask-vessel.ts';
import type { SkillDef } from '../../sim/content/types.ts';
import type { FlaskState, World } from '../../sim/world/types.ts';
import { isTimeHeld } from '../../sim/world/movement.ts';
import { upgradeReady } from '../../sim/world/flask-tiers.ts';
import { readFlask } from '../hud/flask-gauge.ts';
import { cooldownTurn, TOUCH } from './touch-map.ts';
import type { TouchButton } from './touch-map.ts';

export interface ButtonView {
  readonly spec: TouchButton;
  readonly root: HTMLElement;
  readonly ring: HTMLElement;
  readonly vessel: FlaskVessel | null;
  readonly countdown: SkillCountdown | null;
  turn: number;
  dim: boolean | null;
}

export function paintTouchButtons(world: World, views: readonly ButtonView[]): void {
  const player = world.player;
  const frozen: boolean = player.alive && isTimeHeld(player);
  for (const view of views) {
    if (view.spec.kind === 'flask') {
      const flask: FlaskState | undefined = player.flasks[view.spec.slot];
      if (flask !== undefined) {
        view.vessel?.paint(readFlask(flask));
        view.vessel?.setMark(upgradeReady(world.content, player, flask));
      }
      continue;
    }
    const skill: SkillDef | null = view.spec.filled ? player.skills[view.spec.slot] ?? null : null;
    const remaining: number = skill === null ? 0 : player.cooldowns[skill.id] ?? 0;
    const cooldown: number = skill?.cooldown ?? 0;
    view.countdown?.update(remaining, cooldown);
    setClass(view.root, TOUCH.heldClass, frozen && skill !== null);
    const turn: number = cooldownTurn(remaining, cooldown);
    if (turn !== view.turn) {
      view.turn = turn;
      view.ring.style.setProperty('--cd', `${turn}deg`);
      view.root.classList.toggle('cooling', turn < TOUCH.fullTurn);
    }
    const dim: boolean = skill !== null && player.mana < skill.manaCost;
    if (dim !== view.dim) {
      view.dim = dim;
      view.root.classList.toggle('dim', dim);
    }
  }
}
