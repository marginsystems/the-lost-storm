export const ASK_FOR_BAG: string = 'hud-ask-for-bag';

export function askForBag(from: HTMLElement): void {
  from.dispatchEvent(new CustomEvent(ASK_FOR_BAG, { bubbles: true }));
}
