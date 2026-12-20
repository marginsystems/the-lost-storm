import type { GatePass } from '../title-gate.ts';

export interface GateEntryParts {
  readonly ready: () => Promise<boolean>;
  readonly hold: (ready: Promise<boolean>) => Promise<void>;
  readonly approach: () => void;
  readonly reveal: () => void;
  readonly covered: () => Promise<void>;
}

export async function enterThroughGate(pass: GatePass, parts: GateEntryParts): Promise<void> {
  const ready: Promise<boolean> = parts.ready().catch((): boolean => false);
  await pass.opened;
  await parts.hold(ready);
  if (!(await ready)) {
    await parts.covered();
    return;
  }
  parts.approach();
  await pass.cross();
  parts.reveal();
}
