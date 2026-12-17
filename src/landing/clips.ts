import { connectionType, MEDIA, reducedMotion, saveData, shouldStream } from './media-play.ts';

export function mountClips(root: ParentNode): void {
  const frame: HTMLElement | null = root.querySelector('.clip-frame');
  const clips: HTMLVideoElement[] = [...root.querySelectorAll<HTMLVideoElement>('video.clip-video')];
  const choices: HTMLButtonElement[] = [...root.querySelectorAll<HTMLButtonElement>('.shots button')];
  const first: HTMLVideoElement | undefined = clips[0];
  if (frame === null || first === undefined) return;
  let current: HTMLVideoElement = first;
  let visible: boolean = false;
  let resume: boolean = shouldStream(reducedMotion(), saveData(), connectionType());

  const start = (): void => {
    if (document.hidden || !visible || !resume || !current.muted) return;
    void current.play().catch((): void => undefined);
  };

  const update = (): void => {
    if (visible && !document.hidden) {
      start();
    } else if (!current.paused) {
      resume = current.muted;
      current.pause();
    }
  };

  for (const clip of clips) {
    clip.addEventListener('pause', (): void => {
      if (clip === current && visible && !document.hidden && clip.paused) resume = false;
    });
    clip.addEventListener('play', (): void => {
      if (clip !== current || document.hidden) clip.pause();
    });
    clip.addEventListener('waiting', (): void => {
      if (clip === current) frame.classList.add('buffering');
    });
    for (const event of ['playing', 'pause', 'error', 'canplay']) {
      clip.addEventListener(event, (): void => {
        if (clip === current) frame.classList.remove('buffering');
      });
    }
  }

  for (const button of choices) {
    button.addEventListener('click', (): void => {
      const next: HTMLVideoElement | undefined = clips.find((clip: HTMLVideoElement): boolean => clip.id === button.getAttribute('aria-controls'));
      if (next === undefined || next === current) return;
      current.pause();
      current.muted = true;
      current.hidden = true;
      frame.classList.remove('buffering');
      current = next;
      current.hidden = false;
      current.currentTime = 0;
      for (const choice of choices) choice.setAttribute('aria-pressed', String(choice === button));
      resume = true;
      start();
    });
  }

  new IntersectionObserver((entries: IntersectionObserverEntry[], observer: IntersectionObserver): void => {
    if (!entries.some((entry: IntersectionObserverEntry): boolean => entry.isIntersecting)) return;
    for (const clip of clips) clip.poster = clip.dataset['poster'] ?? '';
    observer.disconnect();
  }, { rootMargin: MEDIA.nearMargin }).observe(frame);

  new IntersectionObserver((entries: IntersectionObserverEntry[]): void => {
    for (const entry of entries) visible = entry.isIntersecting && entry.intersectionRatio >= MEDIA.playShare;
    update();
  }, { threshold: [0, MEDIA.playShare] }).observe(frame);
  document.addEventListener('visibilitychange', update);
}
