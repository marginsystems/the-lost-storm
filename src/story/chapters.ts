export interface ChapterToggle {
  readonly button: HTMLButtonElement;
  readonly panel: HTMLElement;
  readonly label: HTMLElement;
}

export function chapterLabel(open: boolean, act: string): string {
  return open ? `Close ${act}` : `Read ${act}`;
}

export function chapterAct(raw: string | undefined): string {
  const act: string = (raw ?? '').trim();
  return act.length > 0 ? act : 'the chapter';
}

export function setChapter(toggle: ChapterToggle, open: boolean): void {
  const act: string = chapterAct(toggle.button.dataset['act']);
  toggle.button.setAttribute('aria-expanded', String(open));
  toggle.panel.classList.toggle('open', open);
  toggle.panel.inert = !open;
  toggle.label.textContent = chapterLabel(open, act);
}

export function mountChapters(root: ParentNode): readonly ChapterToggle[] {
  const toggles: ChapterToggle[] = [];
  for (const button of root.querySelectorAll<HTMLButtonElement>('button[data-chapter]')) {
    const id: string | null = button.getAttribute('aria-controls');
    const panel: HTMLElement | null = id === null ? null : document.getElementById(id);
    const label: HTMLElement | null = button.querySelector<HTMLElement>('[data-chapter-label]');
    if (panel === null || label === null) continue;
    const toggle: ChapterToggle = { button, panel, label };
    setChapter(toggle, false);
    button.addEventListener('click', (): void => {
      setChapter(toggle, button.getAttribute('aria-expanded') !== 'true');
    });
    toggles.push(toggle);
  }
  return toggles;
}
