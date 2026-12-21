import type { VoiceEncoder } from './voice-encode.ts';
import { createVoiceEncoder } from './voice-encode.ts';

declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare const sampleRate: number;
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void;

class VoiceProcessor extends AudioWorkletProcessor {
  private readonly encoder: VoiceEncoder = createVoiceEncoder(sampleRate, (packet: Uint8Array): void => this.port.postMessage(packet, []));

  process(inputs: Float32Array[][]): boolean {
    const input = inputs[0]?.[0];
    if (input !== undefined) this.encoder.push(input);
    return true;
  }
}

registerProcessor('voice-capture', VoiceProcessor);
