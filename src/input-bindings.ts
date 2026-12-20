export interface MouseButton {
  readonly binding: string;
  readonly name: string;
  readonly button: number;
  readonly bit: number;
}

export interface PointerReport {
  readonly button: number;
  readonly buttons: number;
}

export interface BindingTurn {
  readonly fresh: Set<string>;
  readonly up: Set<string>;
}

export interface BindingTracker {
  readonly isHeld: (binding: string) => boolean;
  readonly press: (binding: string) => void;
  readonly lift: (binding: string) => void;
  readonly liftMouse: () => void;
  readonly follow: (event: PointerReport) => void;
  readonly releaseAll: () => void;
  readonly releaseKeys: () => void;
  readonly tap: (binding: string) => void;
  readonly wasPressed: (binding: string) => boolean;
  readonly take: () => BindingTurn;
}

export const MOUSE_BUTTONS: readonly MouseButton[] = [
  { binding: 'mouse_left', name: 'left', button: 0, bit: 1 },
  { binding: 'mouse_right', name: 'right', button: 2, bit: 2 },
];

export function buttonDown(buttons: number, mouseButton: MouseButton): boolean {
  return Math.floor(buttons / mouseButton.bit) % 2 === 1;
}

export function createBindingTracker(): BindingTracker {
  const held: Set<string> = new Set<string>();
  const pressed: string[] = [];
  const lifted: string[] = [];
  const lift = (binding: string): void => {
    if (!held.delete(binding)) return;
    lifted.push(binding);
  };
  const liftMouse = (): void => {
    for (const mouseButton of MOUSE_BUTTONS) lift(mouseButton.binding);
  };
  return {
    isHeld(binding: string): boolean {
      return held.has(binding);
    },
    press(binding: string): void {
      if (held.has(binding)) return;
      held.add(binding);
      pressed.push(binding);
    },
    lift,
    liftMouse,
    follow(event: PointerReport): void {
      for (const mouseButton of MOUSE_BUTTONS) {
        if (!buttonDown(event.buttons, mouseButton)) lift(mouseButton.binding);
        else if (event.button === mouseButton.button) {
          held.add(mouseButton.binding);
          pressed.push(mouseButton.binding);
        }
      }
    },
    releaseAll(): void {
      for (const binding of held) lifted.push(binding);
      held.clear();
    },
    releaseKeys(): void {
      for (const binding of held) if (!MOUSE_BUTTONS.some((mouseButton: MouseButton): boolean => mouseButton.binding === binding)) lift(binding);
    },
    tap(binding: string): void {
      pressed.push(binding);
      lifted.push(binding);
    },
    wasPressed(binding: string): boolean {
      return pressed.includes(binding);
    },
    take(): BindingTurn {
      return { fresh: new Set<string>(pressed.splice(0, pressed.length)), up: new Set<string>(lifted.splice(0, lifted.length)) };
    },
  };
}
