import { auditSteps } from '../../sim/audit/audit.ts';
import type { GearAudit } from '../../sim/audit/audit.ts';
import { toSave } from '../../sim/save.ts';
import type { World } from '../../sim/world/types.ts';

export type AuditSteps = Generator<void, GearAudit, void>;

export interface WayfarerAudit {
  ask(world: World | null): void;
  frame(): void;
  read(): GearAudit | null;
}

export function worldAudit(world: World): AuditSteps {
  return auditSteps(world.content, toSave(world));
}

export function createWayfarerAudit(start: (world: World) => AuditSteps = worldAudit): WayfarerAudit {
  let steps: AuditSteps | null = null;
  let found: GearAudit | null = null;
  const busy = (): boolean => steps !== null;
  const guarded = (act: () => AuditSteps | null): void => {
    try {
      steps = act();
    } catch {
      steps = null;
      found = null;
    }
  };
  const frame = (): void => {
    const running: AuditSteps | null = steps;
    if (running === null) return;
    guarded((): AuditSteps | null => {
      const step: IteratorResult<void, GearAudit> = running.next();
      if (step.done !== true) return running;
      found = step.value;
      return null;
    });
  };
  return {
    ask(world: World | null): void {
      found = null;
      guarded((): AuditSteps | null => (world === null ? null : start(world)));
    },
    frame,
    read(): GearAudit | null {
      while (busy()) frame();
      return found;
    },
  };
}
