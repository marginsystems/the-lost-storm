declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void;

class VoiceProcessor extends AudioWorkletProcessor {
  private readonly samples: Uint8Array = new Uint8Array(640);
  private cursor: number = 0;

  process(inputs: Float32Array[][]): boolean {
    const input = inputs[0]?.[0];
    if (input === undefined) return true;
    for (const sample of input) {
      const magnitude: number = Math.min(1, Math.abs(sample));
      this.samples[this.cursor++] = (sample < 0 ? 128 : 0) + Math.round(127 * Math.log1p(255 * magnitude) / Math.log(256));
      if (this.cursor === this.samples.length) {
        this.port.postMessage(this.samples, []);
        this.cursor = 0;
      }
    }
    return true;
  }
}

registerProcessor('voice-capture', VoiceProcessor);
