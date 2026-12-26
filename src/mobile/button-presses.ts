import type { Command } from '../../sim/world/types.ts';
import { buttonKey } from './touch-map.ts';
import type { TouchButton } from './touch-map.ts';

interface Contact {
  readonly button: TouchButton;
  fingers: number;
  state: 'pending' | 'active' | 'cancelled';
}

export interface ButtonPresses {
  readonly lifted: Set<number>;
  press(button: TouchButton): void;
  release(button: TouchButton, cancelled: boolean): boolean;
  held(button: TouchButton): boolean;
  hold(button: Exclude<TouchButton, { kind: 'flask' }>, commands: Command[]): void;
  drop(button: TouchButton): void;
  reset(): void;
  take(): ReadonlySet<string>;
}

export function createButtonPresses(): ButtonPresses {
  const contacts = new Map<string, Contact>();
  const taps = new Set<string>();
  const lifted = new Set<number>();

  const drop = (button: TouchButton): void => {
    const key = buttonKey(button);
    const contact = contacts.get(key);
    if (contact?.state === 'active' && button.kind !== 'flask') lifted.add(button.slot);
    contacts.delete(key);
    taps.delete(key);
  };

  return {
    lifted,
    drop,
    press(button: TouchButton): void {
      const key = buttonKey(button);
      const contact = contacts.get(key);
      if (contact === undefined) contacts.set(key, { button, fingers: 1, state: 'pending' });
      else contact.fingers += 1;
    },
    release(button: TouchButton, cancelled: boolean): boolean {
      const key = buttonKey(button);
      const contact = contacts.get(key);
      if (contact === undefined) return false;
      if (cancelled && contact.state === 'pending') contact.state = 'cancelled';
      contact.fingers -= 1;
      if (contact.fingers > 0) return false;
      if (contact.state === 'active') drop(button);
      else {
        contacts.delete(key);
        if (contact.state === 'pending') taps.add(key);
      }
      return true;
    },
    held(button: TouchButton): boolean {
      return contacts.get(buttonKey(button))?.state === 'active';
    },
    hold(button: Exclude<TouchButton, { kind: 'flask' }>, commands: Command[]): void {
      const { slot } = button;
      if (lifted.delete(slot)) commands.push({ type: 'hold', slot, down: false });
      commands.push({ type: 'hold', slot, down: true });
      if (contacts.get(buttonKey(button))?.state !== 'active') lifted.add(slot);
    },
    reset(): void {
      for (const contact of contacts.values()) drop(contact.button);
      taps.clear();
    },
    take(): ReadonlySet<string> {
      const pressed = new Set<string>(taps);
      taps.clear();
      for (const [key, contact] of contacts) {
        if (contact.state !== 'pending') continue;
        pressed.add(key);
        contact.state = 'active';
      }
      return pressed;
    },
  };
}
