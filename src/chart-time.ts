import { chartCommand, studyChart } from '../sim/world/step.ts';
import type { Command, World, WorldEvent } from '../sim/world/types.ts';

export type ChartTime = 'closed' | 'paused' | 'live';

export function chartTime(open: boolean, world: World, connected: boolean, watching: boolean): ChartTime {
  if (!open) return 'closed';
  return connected || watching || world.run.active !== null || world.party !== null || world.zone.duel !== null || world.heroes.length > 1 ? 'live' : 'paused';
}

export function whileStudying(command: Command): boolean {
  return command.type === 'stop' || (command.type === 'hold' && !command.down) || chartCommand(command);
}

export function studyFrame(world: World, queue: Command[]): readonly WorldEvent[] {
  if (queue.length === 0) return [];
  const pending: Command[] = queue.splice(0);
  for (const command of pending) {
    if (chartCommand(command) || command.type === 'skill' || command.type === 'move' || command.type === 'walk' || command.type === 'steer' || (command.type === 'hold' && command.down)) continue;
    queue.push(command);
  }
  return studyChart(world, pending);
}
