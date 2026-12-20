import { createRng } from '../../sim/rng.ts';
import { ECHO_POLICY, echoFingerprint, echoInput } from '../../sim/rl/echo-contract.ts';
import { sampleOption, trialReturns } from '../../sim/rl/echo-training.ts';

const rng = createRng(Number(process.argv[2]));
const count = Number(process.argv[3]);
const width = ECHO_POLICY.fields.length + ECHO_POLICY.heads.length;
const data = new Float32Array(count * width);
for (let i = 0; i < count; i += 1) {
  const option = sampleOption(rng);
  data.set(echoInput(option), i * width);
  data.set(trialReturns(option, rng), i * width + ECHO_POLICY.fields.length);
}
process.stdout.write(JSON.stringify({ fingerprint: echoFingerprint(), inputs: ECHO_POLICY.fields.length, outputs: ECHO_POLICY.heads.length }) + '\n');
process.stdout.write(Buffer.from(data.buffer));
