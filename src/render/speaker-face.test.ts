import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, ShaderLib, Vector3 } from 'three';
import type { IUniform } from 'three';
import { createSpeakerFace } from './speaker-face.ts';

const SEAMS = [
  { frame: 'man', top: 1.62206, lower: 1.6219, eye: 1.699 },
  { frame: 'woman', top: 1.58461, lower: 1.58426, eye: 1.656 },
] as const;

for (const { frame, top, lower, eye } of SEAMS) {
  void test(`the ${frame} speaker shades the lip opening after morphing and releases only the portrait material`, (): void => {
    const skin: MeshStandardMaterial = new MeshStandardMaterial();
    const rest: BufferGeometry = new BufferGeometry();
    rest.setAttribute('position', new Float32BufferAttribute([0, top, 0.091, 0, lower, 0.091], 3));
    const head = new Mesh(rest, skin);
    head.name = 'Head';
    const face = createSpeakerFace(head, frame);
    const portrait = head.material;
    assert.notEqual(portrait, skin);
    assert.notEqual(portrait.customProgramCacheKey(), skin.customProgramCacheKey());
    const uniforms: Record<string, IUniform<unknown>> = {};
    const shader = { uniforms, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
    const compile: unknown = Reflect.get(portrait, 'onBeforeCompile');
    assert.ok(typeof compile === 'function');
    Reflect.apply(compile, portrait, [shader, {}]);
    assert.match(shader.vertexShader, /<morphtarget_vertex>[\s\S]*vLip = transformed;[\s\S]*<skinning_vertex>/u);
    assert.match(shader.fragmentShader, /outgoingLight \*= mix[\s\S]*<opaque_fragment>/u);
    const speech: unknown = uniforms['uSpeech']?.value;
    assert.ok(speech instanceof Vector3);
    assert.ok(Math.abs(speech.x - top) < 0.001);
    face.update(100, 0.8, 0.5);
    assert.equal(speech.y, 0.8);
    assert.equal(speech.z, 0.4);
    face.update(200, 0, 0.5);
    assert.equal(speech.y, 0);
    assert.equal(speech.z, 0);
    let released: boolean = false;
    portrait.addEventListener('dispose', (): void => { released = true; });
    face.dispose();
    assert.ok(released);
    assert.equal(head.material, skin);
    skin.dispose();
    rest.dispose();
  });

  void test(`the ${frame} speaker parts the actual lip seam, preserves brow motion and leaves the world mesh alone`, (): void => {
    const rest: BufferGeometry = new BufferGeometry();
    rest.setAttribute('position', new Float32BufferAttribute([0, top, 0.091, 0, lower, 0.091, 0.035, eye, 0.077, 0, lower, -0.08], 3));
    rest.setAttribute('normal', new Float32BufferAttribute([0, -0.99, 0.1, 0, 0.98, 0.14, 0, 0, 1, 0, 0, -1], 3));
    if (frame === 'man') {
      rest.morphTargetsRelative = true;
      rest.morphAttributes.position = [new Float32BufferAttribute(new Float32Array(12), 3)];
      rest.morphAttributes.normal = [new Float32BufferAttribute(new Float32Array(12), 3)];
    }
    const head: Mesh = new Mesh(rest);
    if (frame === 'man') head.morphTargetDictionary = { close_eyes: 0 };
    head.userData['name'] = 'Head';
    const other: Mesh = head.clone();
    const face = createSpeakerFace(new Group().add(head), frame);
    assert.notEqual(head.geometry, rest);
    const shapes: BufferGeometry = head.geometry;
    const jaw = shapes.morphAttributes.position?.[1];
    assert.ok(jaw !== undefined);
    assert.ok(jaw.getY(0) > 0 && jaw.getY(1) < -0.01);
    assert.equal(jaw.getY(2), 0);
    assert.equal(Math.abs(jaw.getY(3)), 0);
    if (frame === 'man') assert.equal(shapes.morphAttributes.normal?.length, 3);
    face.update(3276, 0.8, 0.5);
    assert.deepEqual(head.morphTargetInfluences, [1, 0.8, 0.4]);
    assert.equal(other.geometry, rest);
    assert.ok(other.morphTargetInfluences === undefined || other.morphTargetInfluences.every((n: number): boolean => n === 0));
    face.update(3400, 0, 0);
    assert.deepEqual(head.morphTargetInfluences, [0, 0, 0]);
    face.dispose();
    assert.equal(head.geometry, rest);
  });
}
