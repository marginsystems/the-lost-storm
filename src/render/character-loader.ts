import { createWayfarerBlink, type Blink } from './wayfarer-blink.ts';
import { createVisitorCloth, SETTLED_VISITOR, type VisitorCloth } from './visitor-cloth.ts';
import { mageCharm } from './mage-charm.ts';
import { isBareSkin } from './bare-skin.ts';
import { finishEnemy, ironDye, type BodySkin } from './enemy-finish.ts';
import { fitCloak, type TravelCloak } from './travel-cloak.ts';
import { dressRegalia } from './enemy-regalia.ts';
import { dressDialArmour } from './dial-armour.ts';
import { finishArmour } from './armour-finish.ts';
import type { BodyLook } from './body-build.ts';
import { MONSTER_FINISHES, RIG_FINISHES } from '../../sim/content/encounter-looks.ts';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import type { Bone, BufferGeometry, Group, IUniform, Material, Object3D } from 'three';
import { AnimationMixer, Color, Mesh, MeshBasicMaterial, MeshStandardMaterial, PropertyBinding, SkinnedMesh } from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { boundSkins, disposeSkeletons, shareSkeletons } from './skeletons.ts';
import { setSkinCulling } from './skin-sight.ts';
import { poseOncePerTick } from '../three-kit/pose-once.ts';
import { quietBones } from '../three-kit/quiet-bones.ts';
import { seatFor } from '../../sim/content/seat.ts';
import type { InnerLight } from '../../sim/content/rig-types.ts';
import type { Content, MonsterDef, RigDef, RigSocket, WearAccent, WearableDef } from '../../sim/content/types.ts';
import { bodyProportions, type HeroAppearance } from '../../sim/appearance.ts';
import { wearKey } from '../../sim/wear.ts';
import { CHARACTER_INSIDE } from './character-inside.ts';
import { CHARACTER, CHARACTER_FEATHER, CHARACTER_SHADE, EMISSIVE_MAP } from './character-light.ts';
import { MOON_EDGE, MOON_EDGE_HEAD } from './moon-edge.ts';
import { markUniforms, WEAR_MARK_HEADER, WEAR_MARK_LIGHT, wearAccentFor } from './wear-accent.ts';
import { applyHiddenParts, collectBodyMeshes, maskHidden, skinnedMeshes, type BodyMesh } from './wearables.ts';
import { fittedPieces, type FittedWearable } from './wear-fit.ts';
import { fullShape, leanShape } from './lean-shape.ts';
import { bodyLayer, wornLayer } from './ghost-layers.ts';
import type { GhostUniforms, RigGlow, VisitorFade } from './ghost-material.ts';
import { aimFlash, createRigGlow, FLASH, FLASH_UNIFORMS, flashLift, makeGhost } from './ghost-material.ts';
import { fadeMaterials } from './body-swap.ts';
import { cutCloth } from './cut-cloth.ts';
import { anyUnsettled, dropSettled, sameIds, springTo, WEAR_FADE, type Springy } from './wear-spring.ts';
import { plantHeld } from './held-plant.ts';
import type { HeldPiece } from './held-piece.ts';
import { createHeldPiece, heldIn, heldStance, inHands, reclaimHeldPiece, showHeldWeapon, stepHeldPiece } from './held-piece.ts';
import { bindShade, seeThrough, shadedCopy, shadeHeld, SHADOW_LIGHT, SHADOW_UNIFORMS } from './shadow-shade.ts';
import { patchZoneLightMaterial } from './zone-light-bake.ts';
import { patchZoneBounceMaterial } from './zone-bounce.ts';
import type { MeshLooks, RestLooks } from './rest-looks.ts';
import { createMeshLooks, glowAtRest, isMesh, REST_GLOW, restLook, trackMeshes } from './rest-looks.ts';
import type { CharacterLibrary, LoadedAttachment, LoadedRig, LoadedWearable, RigClipSet, StanceClipSet } from './character-library.ts';
import { wornOn } from './character-library.ts';
import { RestingGroup } from '../three-kit/resting-group.ts';
import { markSeeThrough } from './see-through.ts';
import type { CasterPiece, CasterRange } from './shadow-caster.ts';
import { castersOf, castsTogether, createShadowCaster, ENEMY_CASTER_LIMIT, shownWithin } from './shadow-caster.ts';
import type { CasterFit } from './caster-fit.ts';
import { createCasterFit } from './caster-fit.ts';
import { createAppearanceMaterials, hasCustomIris, type AppearanceMaterials } from './hero-appearance.ts';
import { darkenFieldGear } from './riding-coat.ts';
import { createMantle, type HeroMantle } from './hero-mantle.ts';
import { createHeroPhysique, type HeroPhysique } from './hero-physique.ts';
import { createHeroSecondaryMotion, type HeroSecondaryMotion, type SkirtCut } from './hero-secondary-motion.ts';
import { MAGE_RIG } from '../../sim/mage-looks.ts';
import { createCoveredHair, type CoveredHair } from './hair-cover.ts';
import { createMageAppearance, type MageAppearance } from './mage-appearance.ts';
import { createMageFace, type MageFace } from './mage-face.ts';
import { createBoneDynamics, hangingDynamics, type BoneDynamics } from './bone-dynamics.ts';
import { createMageCloth, type MageCloth } from './mage-cloth.ts';

export { CHARACTER, CHARACTER_FEATHER, CHARACTER_SHADE } from './character-light.ts';
export type { ActionClip, CharacterLibrary, Dresser, GaitClip, LoadedAttachment, LoadedRig, LoadedWearable, RigClipSet, StanceClipSet } from './character-library.ts';
export { forgetModel, hasWear, loadCharacters, loadDroppedWear, loadKeptModel, loadModel, loadNeeds, loadNeedsAhead, loadNeedsPaced, loadRemainingCharacters, startPrivateAssets, usePrivateClips } from './character-library.ts';

const PORTRAIT = { millisecondsPerSecond: 1000 } as const;

export interface RigLook extends BodySkin {
  readonly hero?: Content;
  readonly enemy?: MonsterDef;
  readonly wear?: BodyLook;
  readonly tint: string;
  readonly glow: string;
  readonly ghost: GhostUniforms | VisitorFade | null;
  readonly feather: boolean;
  readonly appearance?: HeroAppearance;
  readonly secondaryMotion?: boolean;
  readonly inner?: InnerLight | undefined;
}

export interface RigInstance {
  readonly model: Object3D;
  readonly def: RigDef;
  readonly root: Group;
  readonly mixer: AnimationMixer;
  readonly clips: RigClipSet;
  setGear(attachmentIds: readonly string[]): void;
  setPlanted(attachmentIds: readonly string[]): void;
  showWeapon?(visible: boolean): void;
  armed(): boolean;
  inHands?(this: void): readonly Object3D[];
  holding(this: void, socket: string): boolean;
  stance(): StanceClipSet | null;
  setWear(wearableIds: readonly string[], hiddenParts: readonly string[]): void;
  setAppearance(appearance: HeroAppearance): void;
  restoreSecondaryMotion?(this: void): void;
  stepSecondaryMotion?(this: void, dt: number, gait: number, turn: number | null, reduced?: boolean, sourcePose?: boolean, fallen?: boolean): void;
  stepWear(dt: number): void;
  sharedLook(): boolean;
  setFlash(color: Color, amount: number, from?: ReadonlyVec2 | null): void;
  setHover(color: Color, amount: number): void;
  setOpacity(opacity: number): void;
  setFade(amount: number): void;
  setShade(color: Color, amount: number, see: boolean, wet: number): void;
  setRankRim(color: Color, amount: number): void;
  setInnerLight(level: number, wounds?: number): void;
  dispose(): void;
}

export function updateRigAnimation(rig: RigInstance, step: number | null): void {
  rig.restoreSecondaryMotion?.();
  if (step !== null) rig.mixer.update(step);
}

interface WornPiece {
  readonly region: WearableDef['region'];
  readonly def: WearableDef;
  readonly meshes: SkinnedMesh[];
  readonly materials: MeshStandardMaterial[];
}

export const RIM_LIGHT: IUniform<Color> = { value: new Color(0x000000) };
export const WAKE_LAMPS: IUniform<number> = { value: 0 };
const LAMP_HOLD: string = '#include <opaque_fragment>';

const DEGREES: number = Math.PI / 180;
const FLASH_KEY: string = 'storm-flash-rim';
const WHITE: string = '#ffffff';
const UNSEEN: Material = new MeshBasicMaterial({ visible: false });
const disableShadows = (root: Object3D): void => root.traverse((object: Object3D): void => { if (object instanceof Mesh) object.castShadow = false; });

function recolourEmissiveMap(material: MeshStandardMaterial, glow: string): void {
  if (material.emissiveMap === null) return;
  material.emissive.set(glow);
  material.emissiveIntensity = CHARACTER.glowBoost;
}

export type KeptMaps = 'all' | 'roughness' | 'none';

export function keptMaps(material: MeshStandardMaterial): KeptMaps {
  if (material.metalness >= CHARACTER.metalFrom) return 'all';
  return material.userData['heroSurface'] === true ? 'roughness' : 'none';
}

function flashOne(entry: MeshStandardMaterial, look: RigLook, glow: RigGlow, wakeLamps: number, skinTint: string, accent?: WearAccent, appearance?: AppearanceMaterials): MeshStandardMaterial {
  const material: MeshStandardMaterial = entry.clone();
  material.color.multiply(new Color(isBareSkin(entry.name) ? skinTint : look.tint));
  if (look.ghost === null) cutCloth(material);
  material.alphaToCoverage = look.feather && material.alphaTest > 0;
  const maps: KeptMaps = keptMaps(entry);
  if (entry.userData['heroSurface'] === true) {
    for (const texture of [material.map, material.normalMap, material.roughnessMap, material.metalnessMap]) {
      if (texture !== null) texture.anisotropy = CHARACTER.heroAnisotropy;
    }
  }
  if (maps !== 'all') {
    material.roughness = Math.max(material.roughness, CHARACTER.matteRoughness);
    if (maps === 'none') material.roughnessMap = null;
    material.metalness = 0;
    material.metalnessMap = null;
  }
  recolourEmissiveMap(material, look.glow);
  if (accent?.mark === null) {
    material.emissive.set(accent.color);
    material.emissiveIntensity = accent.strength;
  }
  if (look.ghost === null) {
    const iris: AppearanceMaterials | undefined = hasCustomIris(material) ? appearance : undefined;
    const mark = material.map === null ? null : markUniforms(accent);
    const markHeader: string = mark === null ? '' : `${WEAR_MARK_HEADER}\n`;
    const shade: string = mark === null ? CHARACTER_SHADE : CHARACTER_SHADE.replace(EMISSIVE_MAP, `${EMISSIVE_MAP}\n${WEAR_MARK_LIGHT}`);
    material.onBeforeCompile = (shader): void => {
      shader.uniforms['uFlash'] = glow.flash;
      shader.uniforms['uFlashFrom'] = glow.from;
      shader.uniforms['uFlashLift'] = glow.lift;
      shader.uniforms['uHover'] = glow.hover;
      bindShade(shader.uniforms, glow);
      shader.uniforms['uRim'] = RIM_LIGHT;
      shader.uniforms['uMoonEdge'] = MOON_EDGE;
      shader.uniforms['uRankRim'] = glow.rankRim;
      shader.uniforms['uWakeLamps'] = WAKE_LAMPS;
      shader.uniforms['uLampShare'] = { value: wakeLamps };
      if (mark !== null) Object.assign(shader.uniforms, mark);
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', `${markHeader}${FLASH_UNIFORMS}\nuniform vec3 uHover;\n${SHADOW_UNIFORMS}\nuniform vec3 uRim;\n${MOON_EDGE_HEAD}\nuniform vec3 uRankRim;\nuniform float uWakeLamps;\nuniform float uLampShare;\nvoid main() {`)
        .replace(LAMP_HOLD, `outgoingLight *= mix( 1.0, uLampShare, uWakeLamps );\n${LAMP_HOLD}`)
        .replace('#include <lights_physical_fragment>', `
          vec3 normalDx = dFdx(normal);
          vec3 normalDy = dFdy(normal);
          float spread = min(${CHARACTER.specularLimit}, ${CHARACTER.specularVariance} * (dot(normalDx, normalDx) + dot(normalDy, normalDy)));
          roughnessFactor = min(1.0, sqrt(roughnessFactor * roughnessFactor + spread));
          #include <lights_physical_fragment>`)
        .replace('#include <lights_fragment_end>', `${CHARACTER_INSIDE}\n${SHADOW_LIGHT}`)
        .replace(EMISSIVE_MAP, shade)
        .replace('#include <alphatest_fragment>', material.alphaToCoverage ? CHARACTER_FEATHER : '#include <alphatest_fragment>');
      iris?.bindEyes(shader);
    };
    const programKey: string = `${FLASH_KEY}${material.alphaToCoverage ? '-feather' : ''}${mark === null ? '' : '-wear-mark'}${iris === undefined ? '' : '-hero-iris'}`;
    material.customProgramCacheKey = (): string => programKey;
    patchZoneBounceMaterial(material);
    markSeeThrough(material);
  } else {
    makeGhost(material, glow, look.ghost);
  }
  return material;
}

interface WornSurface {
  readonly dial: boolean;
  readonly wearable: LoadedWearable;
  readonly geometry: BufferGeometry;
  readonly index: number;
}

function visitorPiece(cloth: VisitorCloth, source: SkinnedMesh, mesh: SkinnedMesh, wearable: LoadedWearable, feather: boolean, skinTint: string, dark: boolean): void {
  const { def } = wearable;
  cloth.keep(mesh, source.material, `${def.id}|${def.tint}|${skinTint}|${feather}|${dark}`, (entry: MeshStandardMaterial): MeshStandardMaterial => {
    const material = flashOne(entry, { tint: def.tint, glow: WHITE, ghost: SETTLED_VISITOR, feather }, REST_GLOW, def.wakeLamps, skinTint);
    finishArmour(material, mesh.geometry, wearable);
    if (dark) darkenFieldGear(material, def);
    return material;
  });
}

function flashing(source: unknown, look: RigLook, glow: RigGlow, wakeLamps: number, skinTint: string, rests: RestLooks | null, skinned: boolean, surface?: WornSurface, appearance?: AppearanceMaterials): MeshStandardMaterial[] {
  const wearable: WearableDef | undefined = surface?.wearable.def;
  const list: readonly unknown[] = Array.isArray(source) ? source : [source];
  const cloned: MeshStandardMaterial[] = [];
  for (const entry of list) {
    if (!(entry instanceof MeshStandardMaterial)) continue;
    const accent: WearAccent | undefined = look.ghost === null ? wearAccentFor(wearable, entry.name) : undefined;
    const make = (light: RigGlow): MeshStandardMaterial => {
      const result: MeshStandardMaterial = flashOne(entry, look, light, wakeLamps, skinTint, accent, appearance);
      if (surface !== undefined) finishArmour(result, surface.geometry, surface.wearable);
      if (surface?.dial === true) dressDialArmour(result, surface.wearable);
      if (look.enemy !== undefined && look.ghost === null) finishEnemy(result, look.enemy, look.wear, surface === undefined ? look.inner : undefined, light.inner, light.wounds, surface === undefined ? look : {});
      return result;
    };
    const material: MeshStandardMaterial = make(glow);
    appearance?.add(material, wearable?.region);
    if (rests !== null && look.ghost === null) {
      const piece: string = surface === undefined ? '' : `${surface.dial}|${surface.wearable.frame}|${surface.wearable.def.id}|${surface.index}`;
      const key: string = `flash|${skinned ? 'skin' : 'rigid'}|${look.tint}|${look.glow}|${skinTint}|${look.feather}|${wakeLamps}|${look.enemy?.id ?? ''}|${look.wear?.grain ?? 1}|${piece}`;
      rests.set(material, restLook(entry, key, (): MeshStandardMaterial => make(REST_GLOW)));
    }
    cloned.push(material);
  }
  return cloned;
}

export function skinOf(tint: string, skin: string): string {
  return `#${new Color(tint).multiply(new Color(skin)).getHexString()}`;
}

function dress(object: Object3D, look: RigLook, glow: RigGlow, sink: MeshStandardMaterial[], skinTint: string, rests: RestLooks | null, appearance?: AppearanceMaterials): void {
  if (!(object instanceof Mesh)) return;
  object.castShadow = true;
  object.receiveShadow = false;
  setSkinCulling(object, look.enemy !== undefined);
  const cloned: MeshStandardMaterial[] = flashing(object.material, look, glow, 1, skinTint, rests, object instanceof SkinnedMesh, undefined, appearance);
  sink.push(...cloned);
  const first: MeshStandardMaterial | undefined = cloned[0];
  if (first !== undefined) object.material = cloned.length === 1 ? first : cloned;
}

export function findNode(model: Object3D, name: string): Object3D | undefined {
  return model.getObjectByName(PropertyBinding.sanitizeNodeName(name)) ?? model.getObjectByName(name);
}

export type RigShadows = 'pieces' | 'together' | 'undrawn';

function heroMantle(rig: LoadedRig, anchor: SkinnedMesh | undefined, look: RigLook, shadows: RigShadows, glow: RigGlow, materials: MeshStandardMaterial[], physique: HeroPhysique | null): HeroMantle | null {
  return anchor === undefined || look.hero === undefined || rig.privateBody === true ? null : createMantle({
    rig, player: look.hero, anchor, physique, shadows: shadows !== 'undrawn',
    shade(source: MeshStandardMaterial): MeshStandardMaterial {
      const made: MeshStandardMaterial = flashOne(source, { ...look, tint: WHITE }, glow, 1, WHITE);
      if (look.ghost === null) patchZoneLightMaterial(made);
      materials.push(made);
      return made;
    },
  });
}

function fitMantle(mantle: HeroMantle, worn: Iterable<WornPiece>, frame: string, library: CharacterLibrary): void {
  const chest: WornPiece | undefined = [...worn].find((piece: WornPiece): boolean => piece.region === 'chest');
  const layer: LoadedWearable | undefined = chest === undefined ? undefined : library.wearables.get(wearKey(frame, chest.def.id));
  mantle.equip(layer?.finish?.material ?? 'cloth', chest?.def);
}

function actorCloak(rig: LoadedRig, look: RigLook, root: Object3D, model: Object3D, glow: RigGlow, materials: MeshStandardMaterial[], zoneLit: boolean): TravelCloak | null {
  return fitCloak(rig, look, root, model, materials, (source: MeshStandardMaterial): MeshStandardMaterial => {
    const made: MeshStandardMaterial = flashOne(source, { ...look, tint: WHITE }, glow, 0, WHITE);
    if (zoneLit) patchZoneLightMaterial(made);
    return made;
  });
}

export function instantiateRig(rig: LoadedRig, library: CharacterLibrary, look: RigLook, shadows: RigShadows = 'pieces', share: boolean = false): RigInstance {
  const def: RigDef = rig.def;
  boundSkins(rig.template);
  const model: Object3D = cloneSkinned(rig.template);
  shareSkeletons(model);
  const lean: boolean = look.enemy !== undefined && look.enemy.boss === null && def.id !== MAGE_RIG;
  if (lean) for (const mesh of skinnedMeshes(model)) mesh.geometry = leanShape(mesh.geometry);
  quietBones(model);
  if (shadows !== 'pieces') poseOncePerTick(model);
  model.scale.setScalar(def.scale);
  model.rotation.y = def.yawOffsetDegrees * DEGREES;
  const root: Group = new RestingGroup();
  root.add(model);
  const glow: RigGlow = createRigGlow();
  let faded: number = 1;
  let shadeSees: boolean = false;
  const materials: MeshStandardMaterial[] = [];
  const skinTint: string = skinOf(look.tint, def.skin);
  const selected: HeroAppearance | undefined = look.ghost === null ? look.appearance : undefined;
  const man: boolean = def.id === 'hero_man';
  const animateFace: boolean = man && look.secondaryMotion === true && look.ghost === null;
  const appearance: AppearanceMaterials | undefined = selected !== undefined || animateFace ? createAppearanceMaterials(selected, man) : undefined;
  const physique: HeroPhysique | null = createHeroPhysique(def.frame, selected === undefined ? undefined : bodyProportions(selected), man);
  const zoneLit: boolean = (RIG_FINISHES.get(def.id)?.zoneLight === true || (look.enemy !== undefined && MONSTER_FINISHES.get(look.enemy.id)?.zoneLight === true)) && look.ghost === null;
  const rests: RestLooks | null = share && !zoneLit && def.id !== MAGE_RIG && look.ghost === null && appearance === undefined ? new Map<Material, Material>() : null;
  const looks: MeshLooks = createMeshLooks(rests ?? new Map<Material, Material>());
  const clothLooks = look.ghost !== null && 'visitor' in look.ghost ? createVisitorCloth(look.ghost, glow) : null;
  const keepMeshes = (branch: Object3D): void => trackMeshes(branch, (mesh: Mesh): void => looks.keep(mesh));
  const forgetMeshes = (branch: Object3D): void => trackMeshes(branch, (mesh: Mesh): void => looks.forget(mesh));
  const shadeSharing = (copy: Object3D, sink: MeshStandardMaterial[]): void => {
    const sources: Map<Mesh, MeshStandardMaterial> = new Map<Mesh, MeshStandardMaterial>();
    copy.traverse((object: Object3D): void => {
      if (isMesh(object) && object.material instanceof MeshStandardMaterial) sources.set(object, object.material);
    });
    shadeHeld(copy, glow, sink);
    for (const material of sink) {
      patchZoneBounceMaterial(material);
      if (zoneLit) patchZoneLightMaterial(material);
    }
    if (rests === null) return;
    for (const [mesh, source] of sources) {
      if (mesh.material instanceof MeshStandardMaterial) rests.set(mesh.material, restLook(source, 'held', (): MeshStandardMaterial => patchZoneBounceMaterial(shadedCopy(source, REST_GLOW))));
      looks.keep(mesh);
    }
  };
  model.traverse((object: Object3D): void => dress(object, look, glow, materials, skinTint, rests, appearance));
  const enemy = look.ghost === null ? look.enemy : undefined;
  const releaseRegalia = enemy === undefined ? null : dressRegalia(model, rig, enemy, glow, materials, rests,
    (source: MeshStandardMaterial, light: RigGlow): MeshStandardMaterial => flashOne(source, { ...look, tint: WHITE }, light, 1, WHITE));
  if (zoneLit) for (const material of materials) patchZoneLightMaterial(material);
  const mage: MageAppearance | null = def.id === MAGE_RIG && look.ghost === null ? createMageAppearance(model, selected) : null;
  const face: MageFace | null = mage === null ? null : createMageFace(model);
  if (rests !== null) keepMeshes(model);
  for (const name of def.hiddenNodes) {
    const node: Object3D | undefined = findNode(model, name);
    if (node !== undefined) node.visible = false;
  }

  const mixer: AnimationMixer = new AnimationMixer(model);
  const held: Map<string, HeldPiece> = new Map<string, HeldPiece>();
  const lettingGo: HeldPiece[] = [];
  const planting: Springy = { value: 0, velocity: 0, target: 0 };
  let heldIds: readonly string[] | null = null;
  let gearDressed: boolean = false;
  let plantedBefore: boolean = false;
  let plantedIds: readonly string[] = [];
  const eyelids: Blink | null = animateFace ? createWayfarerBlink(model) : null;
  let blinkTime: number = 0;
  const bodies: BodyMesh[] = collectBodyMeshes(model, physique, lean);
  if (look.ghost !== null) for (const { mesh } of bodies) mesh.renderOrder = bodyLayer(mesh.name);
  const anchor: SkinnedMesh | undefined = bodies[0]?.mesh;
  const head: Bone | undefined = anchor?.skeleton.bones.find((bone: Bone): boolean => bone.name === def.bodyParts['head']?.[0]);
  const secondary: HeroSecondaryMotion | null = look.secondaryMotion === true && look.ghost === null ? createHeroSecondaryMotion(def.frame, mage === null ? head : anchor?.skeleton.bones.find((bone: Bone): boolean => bone.name === 'DEF-spine')) : null;
  const cloth: MageCloth | null = mage !== null && look.secondaryMotion === true ? createMageCloth(model, shadows === 'together') : null;
  const coveredHair: CoveredHair = createCoveredHair(def.id === MAGE_RIG ? model : null);
  const dynamics: BoneDynamics | null = createBoneDynamics(model, look.ghost === null ? def.dynamics : hangingDynamics(def.dynamics), () => cloth?.shadow ?? null, (): boolean => coveredHair.cover() !== 'none');
  const mantle: HeroMantle | null = heroMantle(rig, anchor, look, shadows, glow, materials, physique);
  const cloak: TravelCloak | null = mantle === null ? actorCloak(rig, look, root, model, glow, materials, zoneLit) : null;
  const refreshDynamics = (): void => {
    cloth?.reset();
    dynamics?.refresh();
  };
  const stepMotion: RigInstance['stepSecondaryMotion'] = look.ghost !== null && dynamics !== null ? (dt: number, _gait: number, _turn: number | null, reduced?: boolean): void => dynamics.step(dt, reduced === true) : dynamics === null && eyelids === null && mantle === null ? secondary?.step : (dt: number, gait: number, turn: number | null, reduced?: boolean, sourcePose?: boolean, fallen?: boolean): void => {
    face?.step(dt, reduced === true, sourcePose === true);
    if (eyelids !== null) {
      blinkTime = reduced === true ? 0 : blinkTime + dt * PORTRAIT.millisecondsPerSecond;
      eyelids.update(blinkTime, sourcePose, fallen);
    }
    dynamics?.step(dt, reduced === true);
    secondary?.step(dt, gait, turn, reduced);
    if (root.visible) mantle?.step(dt, gait, turn, reduced, sourcePose, fallen);
    if (root.visible) cloth?.step(dt, gait, turn, sourcePose);
  };
  const neutralGeometry = (mesh: SkinnedMesh, base: BufferGeometry = mesh.geometry): BufferGeometry => physique?.source(mesh) ?? fullShape(base);
  const caster: SkinnedMesh | null = shadows === 'together' && anchor !== undefined ? createShadowCaster(anchor) : null;
  const casting: CasterFit | null =
    caster === null || anchor === undefined
      ? null
      : createCasterFit({ caster, cache: castersOf(rig), anchorBind: anchor.bindMatrix, limit: lean ? ENEMY_CASTER_LIMIT : undefined, unshape: (mesh: SkinnedMesh): void => physique?.detach(mesh), reshape: (mesh: SkinnedMesh): void => physique?.attach(mesh) });
  if (caster !== null && anchor !== undefined) (anchor.parent ?? model).add(caster);
  const worn: Map<string, WornPiece> = new Map<string, WornPiece>();
  let shownParts: readonly string[] = [];
  let wearMoving: boolean = false;
  let dressedCache: MeshStandardMaterial[] | null = null;
  const shownRanges = (body: BodyMesh): readonly CasterRange[] | null => {
    const masks: readonly number[] | undefined = rig.bodyMasks.get(body.mesh.name);
    if (shownParts.length === 0 || masks === undefined) return null;
    return neutralGeometry(body.mesh, body.baseGeometry).groups.filter((_group: CasterRange, at: number): boolean => !maskHidden(masks[at] ?? 0, rig.bodyParts, shownParts));
  };
  const castTogether = (): void => {
    if (shadows === 'pieces' || anchor === undefined) return;
    const cast: BodyMesh[] = bodies.filter((body: BodyMesh): boolean => body.mesh !== cloth?.mesh && castsTogether(body.baseGeometry) && shownWithin(body.mesh, model));
    const wornCast: SkinnedMesh[] = [...worn.values()].flatMap((piece: WornPiece): SkinnedMesh[] => piece.meshes.filter((mesh: SkinnedMesh): boolean => secondary?.liftsHem(mesh) !== true && castsTogether(mesh.geometry)));
    for (const body of cast) body.mesh.castShadow = false;
    for (const mesh of wornCast) mesh.castShadow = false;
    if (casting === null) return;
    const key: string = `${[...worn.keys()].join('|')}#${shownParts.join('|')}#${cloth !== null}#${coveredHair.cover()}#${lean}`;
    const pieces: CasterPiece[] = [
      ...cast.map((body: BodyMesh): CasterPiece => ({ geometry: neutralGeometry(body.mesh, body.baseGeometry), bindMatrix: body.mesh.bindMatrix, ranges: shownRanges(body) })),
      ...wornCast.map((mesh: SkinnedMesh): CasterPiece => ({ geometry: neutralGeometry(mesh), bindMatrix: mesh.bindMatrix, ranges: null })),
    ];
    casting.want(key, pieces);
  };
  const hide = (parts: readonly string[]): void => {
    shownParts = parts;
    applyHiddenParts(bodies, rig.bodyMasks, rig.bodyParts, parts, UNSEEN, rests === null ? null : looks);
    castTogether();
  };
  let pendant: SkinnedMesh | null = null;
  const removePendant = (): void => {
    if (pendant === null) return;
    looks.forget(pendant);
    secondary?.detach(pendant);
    physique?.detach(pendant);
    pendant.removeFromParent();
    pendant.geometry.dispose();
    pendant = null;
  };
  const drop = (piece: WornPiece): void => {
    for (const mesh of piece.meshes) {
      looks.forget(mesh);
      clothLooks?.forget(mesh);
      secondary?.detach(mesh);
      physique?.detach(mesh);
      mesh.removeFromParent();
    }
    for (const material of piece.materials) {
      appearance?.remove(material);
      material.dispose();
    }
  };
  const build = (wearable: LoadedWearable, fitted: readonly BufferGeometry[], skinAnchor: SkinnedMesh): WornPiece => {
    const piece: WornPiece = { region: wearable.def.region, meshes: [], materials: [], def: wearable.def };
    const cut: SkirtCut = wearable.def.skirtCut ?? 'none';
    wearable.drawn.forEach((source: SkinnedMesh, index: number): void => {
      const geometry: BufferGeometry | undefined = fitted[index];
      if (geometry === undefined) return;
      const cloned: MeshStandardMaterial[] = flashing(source.material, { tint: enemy === undefined ? wearable.def.tint : ironDye(wearable.def.tint), glow: WHITE, ghost: look.ghost, feather: look.feather }, glow, wearable.def.wakeLamps, skinTint, rests, true, { wearable, geometry, index, dial: enemy?.mantle === 'dial' }, appearance);
      if (mantle !== null) for (const material of cloned) {
        darkenFieldGear(material, wearable.def);
        if (material.name === 'riding_hose') appearance?.remove(material);
      }
      const first: MeshStandardMaterial | undefined = cloned[0];
      if (first === undefined) return;
      const mesh: SkinnedMesh = new SkinnedMesh(lean ? leanShape(geometry) : geometry, cloned.length === 1 ? first : cloned);
      mesh.castShadow = true;
      if (look.ghost !== null) mesh.renderOrder = wornLayer(wearable.def.region);
      if (clothLooks !== null) visitorPiece(clothLooks, source, mesh, wearable, look.feather, skinTint, mantle !== null);
      setSkinCulling(mesh, look.enemy !== undefined);
      mesh.position.copy(skinAnchor.position);
      mesh.quaternion.copy(skinAnchor.quaternion);
      mesh.scale.copy(skinAnchor.scale);
      mesh.bind(skinAnchor.skeleton, skinAnchor.bindMatrix);
      mesh.boundingSphere = skinAnchor.boundingSphere.clone();
      physique?.attach(mesh);
      secondary?.attach(mesh, wearable.def.region, neutralGeometry(mesh), cut);
      (skinAnchor.parent ?? model).add(mesh);
      if (rests !== null) looks.keep(mesh);
      piece.meshes.push(mesh);
      for (const material of cloned) {
        mage?.dye(material);
        if (zoneLit) patchZoneLightMaterial(material);
      }
      piece.materials.push(...cloned);
    });
    if (look.ghost === null) {
      seeThrough(piece.materials, faded < 1 || shadeSees);
      if (faded < 1) fadeMaterials(piece.materials, faded);
    } else {
      seeThrough(piece.materials, true);
      for (const material of piece.materials) material.opacity = faded;
    }
    return piece;
  };
  const dressed = (): readonly MeshStandardMaterial[] => {
    if (dressedCache !== null) return dressedCache;
    const all: MeshStandardMaterial[] = [...materials];
    for (const piece of worn.values()) all.push(...piece.materials);
    for (const piece of held.values()) all.push(...piece.materials);
    for (const piece of lettingGo) all.push(...piece.materials);
    dressedCache = all;
    return all;
  };
  const release = (piece: HeldPiece): void => {
    forgetMeshes(piece.holder);
    piece.holder.removeFromParent();
    for (const material of piece.materials) material.dispose();
  };
  const stepPlanting = (dt: number): void => {
    const moving: boolean = springTo(planting, Math.min(dt, WEAR_FADE.longestStep), 1);
    if (!moving && planting.value === 0 && !plantedBefore) return;
    plantedBefore = planting.value > 0;
    for (const piece of held.values()) if (plantedIds.includes(piece.id)) plantHeld(piece.holder, piece.rest, planting.value);
  };
  const stepWearing = (dt: number): void => {
    if (!wearMoving) return;
    const step: number = Math.min(dt, WEAR_FADE.longestStep);
    for (const piece of held.values()) stepHeldPiece(piece, step);
    for (const piece of lettingGo) stepHeldPiece(piece, step);
    if (dropSettled(lettingGo, release)) dressedCache = null;
    wearMoving = lettingGo.length > 0 || anyUnsettled(held.values());
  };
  let wornKey: string = '';
  castTogether();

  return {
    def,
    root,
    model,
    mixer,
    clips: rig.clips,
    setGear(attachmentIds: readonly string[]): void {
      if (heldIds === null ? attachmentIds.length === 0 : sameIds(heldIds, attachmentIds)) return;
      heldIds = attachmentIds.every((id: string): boolean => library.attachments.has(id)) ? [...attachmentIds] : null;
      dressedCache = null;
      wearMoving = true;
      const instant: boolean = !gearDressed || look.ghost !== null;
      gearDressed = true;
      for (const [id, piece] of held) {
        if (attachmentIds.includes(id)) continue;
        held.delete(id);
        if (instant) release(piece);
        else {
          piece.target = 0;
          lettingGo.push(piece);
        }
      }
      for (const id of attachmentIds) {
        if (held.has(id)) continue;
        const returning: HeldPiece | undefined = reclaimHeldPiece(lettingGo, id);
        if (returning !== undefined) {
          returning.target = 1;
          plantHeld(returning.holder, returning.rest, plantedIds.includes(id) ? planting.value : 0);
          held.set(id, returning);
          continue;
        }
        const attachment: LoadedAttachment | undefined = library.attachments.get(id);
        const socket: RigSocket | undefined = attachment === undefined ? undefined : seatFor(def, attachment.def);
        const bone: Object3D | undefined = socket === undefined ? undefined : findNode(model, socket.bone);
        if (attachment === undefined || socket === undefined || bone === undefined) continue;
        const piece: HeldPiece = createHeldPiece(socket, id, instant);
        const copy: Object3D = attachment.template.clone(true);
        if (look.ghost !== null) copy.traverse((object: Object3D): void => dress(object, look, glow, piece.materials, skinTint, null));
        else shadeSharing(copy, piece.materials);
        if (look.enemy !== undefined && look.enemy.boss === null) disableShadows(copy);
        piece.holder.add(copy);
        bone.add(piece.holder);
        held.set(id, piece);
      }
    },
    showWeapon(visible: boolean): void {
      showHeldWeapon(held.values(), visible);
    },
    inHands: (): readonly Object3D[] => inHands(library.attachments, held),
    armed(): boolean {
      return held.size > 0;
    },
    holding(socket: string): boolean {
      return heldIn(library.attachments, held, socket);
    },
    stance(): StanceClipSet | null {
      return heldStance(rig.clips, library.attachments, held);
    },
    setWear(asked: readonly string[], askedHidden: readonly string[]): void {
      const wearableIds: readonly string[] = wornOn(rig, asked);
      const hiddenParts: readonly string[] = wornOn(rig, askedHidden);
      const key: string = `${wearableIds.join('|')}#${hiddenParts.join('|')}`;
      if (key === wornKey || anchor === undefined) return;
      const incoming: LoadedWearable[] = [];
      for (const id of wearableIds) {
        if (worn.has(id)) continue;
        const wearable: LoadedWearable | undefined = library.wearables.get(wearKey(def.frame, id));
        if (wearable === undefined) return;
        incoming.push(wearable);
      }
      const fitted: FittedWearable[] = incoming.map((wearable: LoadedWearable): FittedWearable => ({ wearable, geometry: fittedPieces(rig, wearable, anchor) }));
      for (const { wearable, geometry } of fitted) worn.set(wearable.def.id, build(wearable, geometry, anchor));
      wornKey = key;
      dressedCache = null;
      for (const [id, piece] of worn) {
        if (wearableIds.includes(id)) continue;
        worn.delete(id);
        drop(piece);
      }
      if (mage !== null) {
        removePendant();
        pendant = mageCharm([...worn.values()], neutralGeometry);
        if (pendant !== null) {
          physique?.attach(pendant);
          secondary?.attach(pendant, 'pendant', neutralGeometry(pendant));
          (anchor.parent ?? model).add(pendant);
          if (rests !== null) looks.keep(pendant);
        }
      }
      if (mantle !== null) fitMantle(mantle, worn.values(), def.frame, library);
      coveredHair.wear([...worn.values()].map((piece: WornPiece): WearableDef => piece.def));
      cloak?.equip([...worn.values()].some(({ def: piece }: WornPiece): boolean => piece.region === 'chest' && piece.overlay?.frame === def.frame));
      hide([...hiddenParts]);
      if (rests !== null) looks.settle(false);
      refreshDynamics();
    },
    setPlanted(attachmentIds: readonly string[]): void {
      if (attachmentIds.length > 0) plantedIds = attachmentIds;
      planting.target = attachmentIds.length > 0 ? 1 : 0;
    },
    setAppearance(next: HeroAppearance): void {
      appearance?.set(next);
      physique?.set(bodyProportions(next));
      mage?.set(next);
    },
    ...(stepMotion === undefined ? {} : { stepSecondaryMotion: stepMotion }),
    ...(dynamics === null ? {} : { restoreSecondaryMotion: dynamics.restore }),
    stepWear(dt: number): void {
      casting?.step();
      stepWearing(dt);
      stepPlanting(dt);
      cloak?.step(dt);
      clothLooks?.step(faded);
      if (rests !== null) looks.settle(glowAtRest(glow) && faded === 1 && !shadeSees && !wearMoving);
    },
    sharedLook(): boolean {
      return looks.resting();
    },
    setFlash(color: Color, amount: number, from: ReadonlyVec2 | null = null): void {
      aimFlash(glow.from.value, from);
      const reflected: number = from === null ? amount : amount * CHARACTER.strikeTint;
      glow.flash.value.copy(color).multiplyScalar(reflected * FLASH.boost);
      glow.lift.value = flashLift(reflected);
    },
    setHover(color: Color, amount: number): void {
      glow.hover.value.copy(color).multiplyScalar(amount * CHARACTER.hoverBoost);
    },
    setOpacity(opacity: number): void {
      if (look.ghost === null) return;
      faded = opacity;
      for (const material of dressed()) material.opacity = opacity;
      clothLooks?.step(faded);
    },
    setFade(amount: number): void {
      if (look.ghost !== null) return;
      faded = amount;
      seeThrough(dressed(), faded < 1 || shadeSees);
      fadeMaterials(dressed(), amount);
    },
    setShade(color: Color, amount: number, see: boolean, wet: number): void {
      if (look.ghost !== null) return;
      glow.shadeWet.value = wet;
      shadeSees = see && amount > 0;
      glow.shade.value.copy(color);
      glow.shadeMix.value = amount;
      seeThrough(dressed(), faded < 1 || (see && amount > 0));
    },
    setRankRim(color: Color, amount: number): void {
      glow.rankRim.value.copy(color).multiplyScalar(amount);
    },
    setInnerLight(level: number, wounds: number = 0): void {
      [glow.inner.value, glow.wounds.value] = [level, wounds];
    },
    dispose(): void {
      removePendant();
      releaseRegalia?.();
      cloak?.dispose();
      mantle?.dispose();
      secondary?.dispose();
      dynamics?.restore();
      cloth?.dispose();
      physique?.dispose();
      eyelids?.dispose();
      casting?.dispose();
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
      for (const material of dressed()) material.dispose();
      disposeSkeletons(model);
    },
  };
}
