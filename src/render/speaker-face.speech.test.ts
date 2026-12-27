import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial, ShaderLib, Vector2, type IUniform } from 'three';
import { speechPose, speechTrack, STILL_LIPS } from '../audio/speech-shapes.ts';
import { createSpeakerFace } from './speaker-face.ts';

for (const frame of ['man', 'woman'] as const) {
  void test(`the ${frame} portrait rounds and spreads in opposite directions with isolated enamel and lip compression`, (): void => {
    const rest = new BufferGeometry();
    const top = frame === 'man' ? 1.62206 : 1.58461;
    rest.setAttribute('position', new Float32BufferAttribute([0.012, top, 0.091, 0.04, top, 0.091], 3));
    const skin = new MeshStandardMaterial();
    const head = new Mesh(rest, skin);
    head.name = 'Head';
    const face = createSpeakerFace(head, frame);
    const uniforms: Record<string, IUniform<unknown>> = {};
    const shader = { uniforms, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
    const compile: unknown = Reflect.get(head.material, 'onBeforeCompile');
    assert.ok(typeof compile === 'function');
    Reflect.apply(compile, head.material, [shader, {}]);
    const consonants = uniforms['uConsonants']?.value;
    assert.ok(consonants instanceof Vector2);
    assert.match(shader.vertexShader, /uConsonants.y .* weight/u);
    assert.match(shader.fragmentShader, /enamel \* inside/u);
    const shape = head.geometry.morphAttributes.position?.[2];
    assert.ok(shape !== undefined && shape.getX(0) < 0);
    assert.equal(Math.abs(shape.getX(1)), 0);
    const curve = (word: string): number => {
      face.update(100, speechPose(speechTrack(word, 1000), { level: 1, progress: 0.5 }));
      return head.morphTargetInfluences?.[2] ?? 0;
    };
    assert.ok(curve('oo') > 0.9);
    assert.ok(curve('ee') < -0.7);
    curve('f');
    assert.deepEqual(consonants.toArray(), [1, 0]);
    curve('m');
    assert.deepEqual(consonants.toArray(), [0, 1]);
    assert.equal(head.morphTargetInfluences?.[1], 0);
    face.update(130, STILL_LIPS);
    assert.deepEqual(consonants.toArray(), [0, 0]);
    face.dispose();
    assert.equal(head.material, skin);
    rest.dispose();
    skin.dispose();
  });
}
