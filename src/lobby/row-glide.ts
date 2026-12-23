export const ROW_GLIDE = {
  glidingClass: 'row-gliding',
  from: '--row-from',
  leastPixels: 0.5,
} as const;

export interface GlideFrame {
  readonly getBoundingClientRect: () => Pick<DOMRect, 'top'>;
}

export interface GlideRow extends GlideFrame {
  readonly isConnected: boolean;
  readonly classList: Pick<DOMTokenList, 'add' | 'remove'>;
  readonly style: { readonly setProperty: (name: string, value: string) => void };
}

export function glideRows(frame: GlideFrame, rows: readonly GlideRow[], change: () => void): void {
  const placeOf = (row: GlideRow): number => row.getBoundingClientRect().top - frame.getBoundingClientRect().top;
  const before: readonly number[] = rows.map(placeOf);
  change();
  for (const row of rows) row.classList.remove(ROW_GLIDE.glidingClass);
  const shifts: readonly number[] = rows.map((row: GlideRow, index: number): number => (row.isConnected ? (before[index] ?? 0) - placeOf(row) : 0));
  rows.forEach((row: GlideRow, index: number): void => {
    const shift: number = shifts[index] ?? 0;
    if (Math.abs(shift) < ROW_GLIDE.leastPixels) return;
    row.style.setProperty(ROW_GLIDE.from, `${shift}px`);
    row.classList.add(ROW_GLIDE.glidingClass);
  });
}
