import { createDropdown } from '../hud/dropdown.ts';
import type { Dropdown, DropdownChoice } from '../hud/dropdown.ts';
import { button, node } from './view.ts';

export interface Segments {
  readonly element: HTMLElement;
  select(value: string): void;
}

export function segments(name: string, choices: readonly DropdownChoice[], value: string, onChange: (value: string) => void): Segments {
  const element: HTMLElement = node('div', '', 'segments');
  element.setAttribute('role', 'group');
  element.setAttribute('aria-label', name);
  element.style.setProperty('--count', String(choices.length));
  const buttons: HTMLButtonElement[] = choices.map((choice: DropdownChoice): HTMLButtonElement => button(choice.label, (): void => {
    if (choice.value === current) return;
    select(choice.value);
    onChange(choice.value);
  }, false));
  let current: string = value;
  function select(next: string): void {
    current = next;
    const at: number = Math.max(0, choices.findIndex((choice: DropdownChoice): boolean => choice.value === next));
    element.style.setProperty('--at', String(at));
    buttons.forEach((entry: HTMLButtonElement, index: number): void => entry.setAttribute('aria-pressed', String(index === at)));
  }
  select(value);
  element.append(node('span', '', 'thumb'), ...buttons);
  return { element, select };
}

export function picker(parent: HTMLElement, layer: HTMLElement, name: string, choices: readonly DropdownChoice[], value: string, onChange: (value: string) => void): Dropdown {
  return createDropdown(parent, { layer, host: layer, name, choices, value, onChange });
}

export function field(name: string): HTMLInputElement {
  const input: HTMLInputElement = node('input', '', 'field');
  input.type = 'text';
  input.placeholder = name;
  input.autocomplete = 'off';
  input.setAttribute('aria-label', name);
  return input;
}
