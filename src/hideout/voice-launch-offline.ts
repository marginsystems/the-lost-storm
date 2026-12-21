export function loadVoiceProcessor(_context: AudioContext): Promise<void> {
  return Promise.reject(new Error('Voice chat needs the online game'));
}
