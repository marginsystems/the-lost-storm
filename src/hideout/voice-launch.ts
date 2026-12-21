export async function loadVoiceProcessor(context: AudioContext): Promise<void> {
  const processor = await import('./voice-processor.ts?worker&url');
  await context.audioWorklet.addModule(processor.default);
}
