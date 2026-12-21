import { createDropdown } from '../hud/dropdown.ts';
import { t } from '../../sim/text/translate.ts';
import type { AudioControls } from '../audio/settings.ts';
import type { VoiceChannel, RadioFrame } from '../backend/live-protocol.ts';
import type { VoiceLink } from '../backend/live.ts';
import type { ChatLanguage } from './chat-language.ts';
import type { Recognition } from './push-to-talk.ts';
import { browserRecognition } from './speech-recognition.ts';
import { microphoneRefused, voiceAudio } from './voice-audio.ts';
import { createVoiceSession } from './voice-session.ts';
import type { VoiceSession, VoiceStep } from './voice-session.ts';

const RADIO = { subtitleMs: 8000, speakerMs: 700, maxHoldMs: 30000, captionChars: 240 } as const;

export interface VoiceChat {
  frame(playing: boolean, party: boolean, nearby: boolean): void;
  lost(): void;
}

export function voiceChat(link: VoiceLink, controls: AudioControls, ui: ChatLanguage): VoiceChat {
  const audio = voiceAudio(controls);
  let group = false;
  let local = false;
  const select = createDropdown(ui.bar, {
    layer: ui.layer, host: ui.bar, name: t('Voice chat'), value: 'off',
    choices: [{ value: 'off', label: t('Voice off') }, { value: 'party', label: t('Party') }, { value: 'nearby', label: t('Nearby') }],
    onChange: (value: string): void => choose(value),
  });
  select.list.classList.add('language-list');
  const hold = document.createElement('button');
  hold.type = 'button';
  hold.textContent = t('Hold B');
  hold.hidden = true;
  hold.style.touchAction = 'none';
  const label = document.createElement('label');
  const captions = document.createElement('input');
  captions.type = 'checkbox';
  label.append(captions, t('Share my captions'));
  const hint = document.createElement('small');
  hint.textContent = t('Captions use your selected language. Your browser may send speech to its recognition service.');
  ui.voiceOptions.hidden = false;
  ui.voiceOptions.append(label, hint);
  ui.bar.prepend(select.button, hold);
  const subtitle = document.createElement('div');
  subtitle.className = 'chat-caption';
  subtitle.setAttribute('aria-live', 'polite');
  ui.bar.before(subtitle);
  const session: VoiceSession = createVoiceSession();
  let held = false;
  let version = 0;
  let recognition: Recognition | null = null;
  let subtitleTimer = 0;
  let speakerTimer = 0;
  let timeout = 0;
  const show = (name: string, text: string): void => {
    subtitle.textContent = t('CC · {name} · {text}', { name, text });
    ui.line(subtitle, text);
    window.clearTimeout(subtitleTimer);
    subtitleTimer = window.setTimeout((): void => { subtitle.textContent = ''; }, RADIO.subtitleMs);
  };
  const stopCaptions = (cancel: boolean): void => {
    const current = recognition;
    if (cancel) recognition = null;
    try {
      if (cancel) current?.abort();
      else current?.stop();
    } catch {
      recognition = null;
    }
  };
  const release = (cancel: boolean): void => {
    held = false;
    window.clearTimeout(timeout);
    audio.stop();
    hold.textContent = t('Hold B');
    hold.classList.remove('sending');
    stopCaptions(cancel);
  };
  const reset = (): void => {
    version++;
    release(true);
    if (session.wanted() !== null) link.select(null);
    session.choose(null);
    select.select('off');
    hold.hidden = true;
    audio.close();
    subtitle.textContent = '';
    ui.feedback.textContent = '';
    window.clearTimeout(speakerTimer);
  };
  const follow = (step: VoiceStep): void => {
    switch (step) {
      case 'same':
        return;
      case 'lost':
        release(true);
        window.clearTimeout(speakerTimer);
        hold.hidden = true;
        ui.feedback.textContent = t('Voice is reconnecting…');
        return;
      case 'live':
        hold.hidden = false;
        ui.feedback.textContent = '';
        link.select(session.live());
        return;
      case 'off':
        reset();
        return;
    }
  };
  const choose = (value: string): void => {
    reset();
    select.button.blur();
    if (value !== 'party' && value !== 'nearby') return;
    const current = version;
    if (value === 'party' ? !group : !local) {
      ui.feedback.textContent = value === 'party' ? t('Join a party first') : t('Enter the Hideout first');
      return;
    }
    select.select(value);
    session.choose(value);
    void audio.enable().then((): void => {
      if (current !== version) return;
      follow(session.opened());
      return;
    }).catch((): void => {
      if (current !== version) return;
      reset();
      ui.feedback.textContent = t('Audio unavailable');
    });
  };
  const transcribe = (active: VoiceChannel): void => {
    let count = 0;
    const failed = (): void => { ui.feedback.textContent = t('Captions unavailable'); };
    const made = browserRecognition(window, 'captions')(ui.spoken.value(), {
      heard: (results): void => {
        if (recognition !== made || !captions.checked || session.live() !== active) return;
        const text = results.slice(count).filter((line): boolean => line.final).map((line): string => line.transcript).join(' ').trim();
        count = results.filter((line): boolean => line.final).length;
        if (text === '') return;
        const caption = Array.from(text).slice(-RADIO.captionChars).join('');
        const bounded = caption.length > RADIO.captionChars ? caption.slice(-RADIO.captionChars).replace(/^[\uDC00-\uDFFF]/u, '') : caption;
        link.transmit(active, { type: 'caption', text: bounded });
        show(t('You'), bounded);
      },
      fault: (): void => { if (recognition === made) failed(); },
      ended: (): void => { if (recognition === made) recognition = null; },
    });
    recognition = made;
    if (made === null) failed();
    else {
      try {
        made.start();
      } catch {
        recognition = null;
        failed();
      }
    }
  };
  captions.addEventListener('change', (): void => {
    if (!captions.checked) stopCaptions(true);
  });
  const press = (): void => {
    const active = session.live();
    if (active === null || held || !link.ready(active) || document.hidden) return;
    release(true);
    held = true;
    const current = ++version;
    hold.textContent = t('Starting…');
    timeout = window.setTimeout((): void => release(true), RADIO.maxHoldMs);
    void audio.start((data: string): void => {
      if (held && current === version) link.transmit(active, { type: 'voice', audio: data });
    }).then((): void => {
      if (!held || current !== version) return;
      hold.textContent = t('Talking');
      hold.classList.add('sending');
      if (captions.checked) transcribe(active);
      return;
    }).catch((fault: unknown): void => {
      if (!held || current !== version) return;
      release(true);
      ui.feedback.textContent = microphoneRefused(fault) ? t('Check microphone access') : t('Audio unavailable');
    });
  };
  hold.addEventListener('pointerdown', (event: PointerEvent): void => {
    if (event.button !== 0) return;
    event.preventDefault();
    hold.setPointerCapture(event.pointerId);
    press();
  });
  hold.addEventListener('lostpointercapture', (): void => { if (held) release(false); });
  window.addEventListener('keydown', (event: KeyboardEvent): void => {
    if (event.code !== 'KeyB' || session.live() === null || event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
    if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest('input,textarea,select'))) return;
    press();
  });
  window.addEventListener('keyup', (event: KeyboardEvent): void => {
    if (event.code === 'KeyB' && held) release(false);
  }, true);
  window.addEventListener('blur', (): void => release(true));
  window.addEventListener('pagehide', reset);
  document.addEventListener('visibilitychange', (): void => { if (document.hidden) release(true); });
  link.listen((frame: RadioFrame): void => {
    if (frame.channel !== session.live()) return;
    if (frame.type === 'caption') {
      show(frame.name, frame.text);
      return;
    }
    audio.play(frame.name, frame.audio);
    ui.feedback.textContent = frame.name;
    window.clearTimeout(speakerTimer);
    speakerTimer = window.setTimeout((): void => { ui.feedback.textContent = ''; }, RADIO.speakerMs);
  });
  return {
    lost: (): void => follow(session.lost()),
    frame(playing: boolean, grouped: boolean, here: boolean): void {
      group = playing && grouped && link.ready('party');
      local = playing && here && link.ready('nearby');
      follow(session.frame({ playing, linked: link.ready('party'), party: group, nearby: local }, performance.now()));
    },
  };
}
