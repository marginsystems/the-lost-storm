import type { PushToTalk, TalkKey, TalkOutcome, TalkState } from './push-to-talk.ts';
import { talkKey } from './push-to-talk.ts';
import { key, t } from '../../sim/text/translate.ts';

export const TALK_VIEW = {
  label: key('Hold V to speak your line'),
  failed: key('Your words could not be heard. Try again.'),
  blocked: key('This page may not use the microphone, so speaking a line is off here.'),
  mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3.5" width="6" height="11" rx="3" fill="currentColor" stroke="none"/><path d="M6 11.5a6 6 0 0 0 12 0"/><path d="M12 17.5v3"/></svg>',
} as const;

export interface TalkViewOptions {
  readonly slot: HTMLElement;
  readonly events: Window;
  readonly talk: PushToTalk;
  readonly usable: () => boolean;
}

export interface TalkView {
  frame(shown: boolean): void;
  changed(state: TalkState): void;
  done(outcome: TalkOutcome): string | null;
}

function typingIn(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || (target instanceof HTMLElement && target.isContentEditable);
}

export function createTalkView(options: TalkViewOptions): TalkView {
  const button: HTMLButtonElement = document.createElement('button');
  button.type = 'button';
  button.className = 'chat-talk';
  button.setAttribute('aria-label', t(TALK_VIEW.label));
  button.innerHTML = TALK_VIEW.mic;
  button.inert = true;
  button.setAttribute('aria-hidden', 'true');
  options.slot.append(button);
  let shown: boolean = false;

  const expose = (visible: boolean): void => {
    shown = visible;
    button.classList.toggle('shown', visible);
    button.inert = !visible;
    button.setAttribute('aria-hidden', String(!visible));
  };

  const act = (pressed: TalkKey): void => {
    switch (pressed) {
      case 'press':
        options.talk.press();
        return;
      case 'release':
        options.talk.release();
        return;
      case null:
        return;
    }
  };

  const onKey = (event: KeyboardEvent): void => {
    const pressed: TalkKey = talkKey({ code: event.code, down: event.type === 'keydown', repeat: event.repeat, typing: typingIn(event.target) }, shown && options.usable(), options.talk.state());
    if (pressed === null) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    act(pressed);
  };
  options.events.addEventListener('keydown', onKey, true);
  options.events.addEventListener('keyup', onKey, true);
  options.events.addEventListener('blur', (): void => {
    if (options.talk.state() === 'listening') options.talk.release();
  });

  button.addEventListener('pointerdown', (event: PointerEvent): void => {
    if (event.button !== 0 || !shown || !options.usable()) return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    options.talk.press();
  });
  const letGo = (): void => {
    if (options.talk.state() === 'listening') options.talk.release();
  };
  button.addEventListener('pointerup', letGo);
  button.addEventListener('pointercancel', letGo);
  button.addEventListener('lostpointercapture', letGo);

  return {
    frame(next: boolean): void {
      const visible: boolean = next && !options.talk.blocked();
      if (visible === shown) return;
      expose(visible);
      if (!visible) options.talk.cancel();
    },
    changed(state: TalkState): void {
      button.classList.toggle('listening', state === 'listening');
      button.classList.toggle('finishing', state === 'finishing');
    },
    done(outcome: TalkOutcome): string | null {
      switch (outcome.kind) {
        case 'heard':
        case 'nothing':
          return null;
        case 'failed':
          return t(TALK_VIEW.failed);
        case 'blocked':
          expose(false);
          return t(TALK_VIEW.blocked);
      }
      return null;
    },
  };
}
