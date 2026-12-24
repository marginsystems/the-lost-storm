export const TITLE_MAKER = { leavingClasses: ['opening', 'gone'] } as const;

export interface MakerTitle {
  readonly classList: { contains(token: string): boolean };
}

export function makerRests(title: MakerTitle): boolean {
  return TITLE_MAKER.leavingClasses.some((name: string): boolean => title.classList.contains(name));
}

export function restMaker(title: HTMLElement, maker: HTMLElement | null): void {
  if (maker === null) return;
  const sync = (): void => {
    maker.inert = makerRests(title);
  };
  sync();
  new MutationObserver(sync).observe(title, { attributes: true, attributeFilter: ['class'] });
}
