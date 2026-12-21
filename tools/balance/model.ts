import { writeFileSync } from 'node:fs';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import { resolveSkill } from '../../sim/stats.ts';
import { shapeArena } from '../../test/shape-support.ts';

const content = loadContent();
const wheel = process.argv[3] === 'discount'
  ? resolveSkill(content, must(content.skills.get('cleave'), 'Cleave'), ['whirling_cleave', 'endless_turn', 'unbroken_rhythm'], [], [], 'blade')
  : must(content.skills.get('cleave_millwheel'), 'Millwheel');
const turn = must(wheel.momentum, 'momentum');
if (wheel.press?.type !== 'channel') throw new Error('missing channel');
const duration: number = wheel.press.interval;
const regen: number = must(turn.timedRegenLimit, 'timed drain') * duration;
const cap: number = content.world.recovery.leechCap * 100;
const pool: number = shapeArena([]).player.stats.maxMana;
const constants = { Pool: pool, Cost: wheel.manaCost, Contact: turn.manaPerHit, Kill: turn.manaOnKill ?? 0, Regen: regen, Cap: cap, Refill: cap * duration };
const config: string[] = ['SPECIFICATION Spec', 'INVARIANT Safe', 'PROPERTY Stops', 'CONSTANTS'];
for (const [name, value] of Object.entries(constants)) {
  const scaled: number = Math.round(value * 100);
  if (Math.abs(value * 100 - scaled) > 1e-7) throw new Error('Increase model precision for ' + name);
  config.push(name + ' = ' + scaled);
}
writeFileSync(must(process.argv[2], 'config path'), config.join('\n') + '\n');
