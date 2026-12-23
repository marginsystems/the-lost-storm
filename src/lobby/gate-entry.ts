import type { GatePass } from '../title-gate.ts';

export interface GateEntryParts {
  readonly ready: () => Promise<boolean>;
  readonly approach: () => void;
  readonly reveal: () => void;
  readonly covered: () => Promise<void>;
}

export async function enterThroughGate(pass: GatePass, parts: GateEntryParts): Promise<void> {
  const ready: Promise<boolean> = parts.ready().catch((): boolean => false);
  await pass.opened;
  if (!(await ready)) {
    await parts.covered();
    return;
  }
  await pass.cross(parts.approach);
  parts.reveal();
}
