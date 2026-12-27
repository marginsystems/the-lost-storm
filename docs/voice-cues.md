# Recording the mouth movements

The portraits use `data/voice-cues.json`. The file contains only line IDs, timing and mouth shapes. The shipped game plays the original recording in every text language. New lines without a matching track still use the reading cues in `src/audio/speech-shapes.ts`.

## Refreshing the tracks

Use a private Mergestorm worktree with the same audio manifest and voice files as the release. Keep all recordings out of Git. Install FFmpeg and [PocketSphinx 5.1.1](https://github.com/cmusphinx/pocketsphinx/tree/511126b492dcb267cf30d49d631946d7b61a9530) with its US English model on the remote machine. Both tools must be on the path. Run the following command from the game root on the machine.

```sh
node tools/align-voices.ts /path/to/manifest.json /path/to/share/pocketsphinx/model/en-us/cmudict-en-us.dict
```

The tool pairs each line in `data/lines.json` with its MP3 from the manifest. It decodes mono audio at 16 kHz and uses [phone alignment](https://github.com/cmusphinx/pocketsphinx/blob/511126b492dcb267cf30d49d631946d7b61a9530/README.md) against the spoken English words. Keep the pronunciations for words absent from the dictionary in `tools/align-voices.ts`. A missing recording, unrecognised phone, gap or incomplete word sequence stops the refresh. No recognizer, model, recording or extra transcript is bundled with these cues.

Each entry records the release version of the MP3 and its decoded duration and leading trim in milliseconds. The release filename includes the first ten hexadecimal digits of the file’s SHA-256 digest. A different version signals a replacement take, so the portrait uses the reading cues until the timing is refreshed. Unversioned development files use a duration check.

Each letter in `cues` selects one mouth shape in `src/audio/voice-animation.ts`. Its following number counts 10 ms frames. An underscore marks a pause. For example, `b9a7i5_49` holds the lips together for 90 ms, opens for 70 ms, spreads for 50 ms and rests for 490 ms.

Check a close-up of both speakers with a muted browser. Check lip closure on M, B and P, contact on F and V, an open and a rounded vowel, and the rests between phrases. Test late starts, skips, replays and a suspended audio context. The portrait should follow the sound reaching the output and stay still during a pause. The muted preview uses the same cue times. Automatic alignment can miss a sound if the actor changes the wording or takes a breath mid-word. Recheck the spoken text after replacing a take, even if the file length stays the same.
