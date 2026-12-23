export const POINTER = {
  calm: 'var(--pointer-calm, default)',
  act: 'var(--pointer-act, pointer)',
  attack: 'var(--pointer-attack, crosshair)',
} as const;

export type PointerKind = keyof typeof POINTER;

export interface PointerSurface {
  readonly style: { cursor: string };
}

export function createPointer(surface: PointerSurface): (kind: PointerKind) => void {
  let shown: PointerKind | null = null;
  return (kind: PointerKind): void => {
    if (kind === shown) return;
    shown = kind;
    surface.style.cursor = POINTER[kind];
  };
}
