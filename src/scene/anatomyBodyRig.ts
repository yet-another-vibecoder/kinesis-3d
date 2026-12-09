import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadPctToRgb } from '../biomechanics/loadScale.ts';
import type { BodyLayerMode, DerivedAnthropometry } from '../biomechanics/types.ts';
import type { ProceduralSourcePivots } from './humanSkinRig.ts';
import type { ProceduralTextureSet } from './textures.ts';

interface RigRestMeta {
  statureM: number;
  anatRestQ: Record<string, [number, number, number, number]>;
}

const ANATOMY_BONES = [
  'pelvis',
  'spine_01',
  'spine_02',
  'spine_03',
  'neck_01',
  'head',
  'clavicle_l',
  'upperarm_l',
  'lowerarm_l',
  'hand_l',
  'clavicle_r',
  'upperarm_r',
  'lowerarm_r',
  'hand_r',
  'thigh_l',
  'calf_l',
  'foot_l',
  'thigh_r',
  'calf_r',
  'foot_r',
] as const;

type AnatomyBoneName = (typeof ANATOMY_BONES)[number];

export interface MuscleMvcState {
  torso: number;
  shoulderArm: number;
  quads: number;
  hamGlute: number;
  calves: number;
}

interface RigInstance {
  scene: THREE.Group;
  bones: Map<string, THREE.Bone>;
  bindOffsets: Map<AnatomyBoneName, THREE.Quaternion>;
  lowerSwingOffsets: Map<'lowerarm_l' | 'lowerarm_r', THREE.Quaternion>;
}

function initRigInstance(gltf: GLTF): RigInstance {
  const scene = gltf.scene;
  const bones = new Map<string, THREE.Bone>();
  let restMeta: RigRestMeta = { statureM: 1.785, anatRestQ: {} };

  scene.traverse((obj) => {
    if (obj.userData && typeof obj.userData.rigRestMeta === 'string') {
      try {
        restMeta = JSON.parse(obj.userData.rigRestMeta) as RigRestMeta;
      } catch {
        // fallback defaults
      }
    }
    if ((obj as THREE.Bone).isBone) {
      bones.set(obj.name, obj as THREE.Bone);
    }
  });

  scene.updateMatrixWorld(true);
  const bindOffsets = new Map<AnatomyBoneName, THREE.Quaternion>();
  const lowerSwingOffsets = new Map<'lowerarm_l' | 'lowerarm_r', THREE.Quaternion>();
  const qAnat = new THREE.Quaternion();
  const qGlbW = new THREE.Quaternion();
  const vDown = new THREE.Vector3(0, -1, 0);
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vDir = new THREE.Vector3();

  for (const bName of ANATOMY_BONES) {
    const bone = bones.get(bName);
    if (!bone) continue;
    bone.getWorldQuaternion(qGlbW);
    const arr = restMeta.anatRestQ[bName];
    if (arr && arr.length === 4) {
      qAnat.set(arr[0], arr[1], arr[2], arr[3]).normalize();
    } else {
      qAnat.identity();
    }
    bindOffsets.set(bName, qAnat.clone().invert().multiply(qGlbW));

    if (bName === 'lowerarm_l' || bName === 'lowerarm_r') {
      const handB = bones.get(bName === 'lowerarm_l' ? 'hand_l' : 'hand_r');
      if (handB) {
        bone.getWorldPosition(vA);
        handB.getWorldPosition(vB);
        vDir.subVectors(vB, vA).normalize();
        const qSwing = new THREE.Quaternion().setFromUnitVectors(vDown, vDir);
        lowerSwingOffsets.set(bName, qSwing.invert().multiply(qGlbW));
      }
    }
  }

  return { scene, bones, bindOffsets, lowerSwingOffsets };
}

/**
 * Drives the Blender-rigged Z-Anatomy Full-Body MRI Skeleton (`athlete_skeleton.glb`)
 * and Full-Body MRI Superficial Musculature (`athlete_muscles.glb`) directly from
 * Kinesis 3D's verified biomechanics & IK pivots, with live Green-Yellow-Red % MVC
 * activation on all 5 real MRI muscle groups and cortical bone aging.
 */
export class AnatomyBodyRig {
  public readonly group = new THREE.Group();
  private readonly textures: ProceduralTextureSet;
  private skeletonInst: RigInstance | null = null;
  private musclesInst: RigInstance | null = null;

  private boneMat: THREE.MeshPhysicalMaterial | null = null;
  private cartMat: THREE.MeshPhysicalMaterial | null = null;
  private tendonMat: THREE.MeshPhysicalMaterial | null = null;
  private readonly muscleGroupMats = new Map<
    'torso' | 'shoulderArm' | 'quads' | 'hamGlute' | 'calves',
    THREE.MeshPhysicalMaterial
  >();

  private readonly boneYoung = new THREE.Color(0xf6efe2);
  private readonly boneAged = new THREE.Color(0xdccca9);
  private readonly whiteBase = new THREE.Color(0xffffff);
  private readonly scratchRgb = new THREE.Color();

  // Zero-allocation scratch transforms
  private readonly rootInv = new THREE.Matrix4();
  private readonly qRootInv = new THREE.Quaternion();
  private readonly qPelvis = new THREE.Quaternion();
  private readonly qSpine = new THREE.Quaternion();
  private readonly qThorax = new THREE.Quaternion();
  private readonly qHead = new THREE.Quaternion();
  private readonly qSrcW = new THREE.Quaternion();
  private readonly qSrcAux = new THREE.Quaternion();
  private readonly qParentW = new THREE.Quaternion();
  private readonly qBoneW = new THREE.Quaternion();
  private readonly vPelvisTarget = new THREE.Vector3();
  private readonly vPelvisNow = new THREE.Vector3();
  private readonly vFootL = new THREE.Vector3();
  private readonly vFootR = new THREE.Vector3();
  private readonly vBallL = new THREE.Vector3();
  private readonly vBallR = new THREE.Vector3();

  private currentLayer: BodyLayerMode = 'skin';

  constructor(textures: ProceduralTextureSet) {
    this.textures = textures;
    this.group.name = 'BlenderAnatomyBodyRig';
  }

  public hasSkeleton(): boolean {
    return this.skeletonInst !== null;
  }

  public hasMuscles(): boolean {
    return this.musclesInst !== null;
  }

  public attachSkeletonGlb(gltf: GLTF): void {
    if (this.skeletonInst) return;
    this.skeletonInst = initRigInstance(gltf);
    this.group.add(this.skeletonInst.scene);

    this.boneMat = new THREE.MeshPhysicalMaterial({
      map: this.textures.boneMap,
      normalMap: this.textures.boneNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: this.textures.boneRoughness,
      vertexColors: true,
      color: 0xf6efe2,
      roughness: 0.46,
      metalness: 0.02,
      clearcoat: 0.16,
      clearcoatRoughness: 0.40,
    });
    this.cartMat = new THREE.MeshPhysicalMaterial({
      map: this.textures.cartilageMap,
      vertexColors: true,
      color: 0xcfe8ff,
      roughness: 0.22,
      metalness: 0.02,
      clearcoat: 0.78,
      clearcoatRoughness: 0.16,
    });

    this.skeletonInst.scene.traverse((obj) => {
      if (!(obj as THREE.SkinnedMesh).isSkinnedMesh) return;
      const sm = obj as THREE.SkinnedMesh;
      sm.frustumCulled = false;
      sm.castShadow = true;
      sm.receiveShadow = true;
      const origMat = Array.isArray(sm.material) ? sm.material[0] : sm.material;
      const isCart =
        sm.name.includes('Cartilage') ||
        (origMat?.name ?? '').includes('Cartilage') ||
        sm.name.toLowerCase().includes('disc');
      sm.material = isCart ? this.cartMat! : this.boneMat!;
    });

    this.applyVisibility();
  }

  public attachMusclesGlb(gltf: GLTF): void {
    if (this.musclesInst) return;
    this.musclesInst = initRigInstance(gltf);
    this.group.add(this.musclesInst.scene);

    const makeMusclePhysMat = () =>
      new THREE.MeshPhysicalMaterial({
        normalMap: this.textures.muscleNormal,
        normalScale: new THREE.Vector2(0.82, 0.82),
        vertexColors: true,
        color: 0xffffff,
        roughness: 0.40,
        metalness: 0.02,
        clearcoat: 0.22,
        clearcoatRoughness: 0.34,
        sheen: 0.32,
        sheenRoughness: 0.52,
        sheenColor: new THREE.Color(0xffbcc6),
      });

    this.tendonMat = new THREE.MeshPhysicalMaterial({
      map: this.textures.ligamentMap,
      normalMap: this.textures.ligamentNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      vertexColors: true,
      color: 0xf4eee4,
      roughness: 0.34,
      metalness: 0.02,
      clearcoat: 0.32,
      sheen: 0.48,
      sheenColor: new THREE.Color(0xffffff),
    });

    this.musclesInst.scene.traverse((obj) => {
      if (!(obj as THREE.SkinnedMesh).isSkinnedMesh) return;
      const sm = obj as THREE.SkinnedMesh;
      sm.frustumCulled = false;
      sm.castShadow = true;
      sm.receiveShadow = true;
      const origMat = Array.isArray(sm.material) ? sm.material[0] : sm.material;
      const tag = `${sm.name} ${origMat?.name ?? ''}`;

      if (tag.includes('Tendons') || tag.includes('fascia')) {
        sm.material = this.tendonMat!;
      } else if (tag.includes('ShoulderArm') || tag.includes('ulnaris')) {
        const m = this.muscleGroupMats.get('shoulderArm') ?? makeMusclePhysMat();
        this.muscleGroupMats.set('shoulderArm', m);
        sm.material = m;
      } else if (tag.includes('Quads') || tag.includes('Vastus')) {
        const m = this.muscleGroupMats.get('quads') ?? makeMusclePhysMat();
        this.muscleGroupMats.set('quads', m);
        sm.material = m;
      } else if (tag.includes('HamGlute') || tag.includes('femoris')) {
        const m = this.muscleGroupMats.get('hamGlute') ?? makeMusclePhysMat();
        this.muscleGroupMats.set('hamGlute', m);
        sm.material = m;
      } else if (tag.includes('Calves') || tag.includes('Tibialis')) {
        const m = this.muscleGroupMats.get('calves') ?? makeMusclePhysMat();
        this.muscleGroupMats.set('calves', m);
        sm.material = m;
      } else {
        const m = this.muscleGroupMats.get('torso') ?? makeMusclePhysMat();
        this.muscleGroupMats.set('torso', m);
        sm.material = m;
      }
    });

    this.applyVisibility();
  }

  public setLayerMode(mode: BodyLayerMode): void {
    this.currentLayer = mode;
    this.applyVisibility();
  }

  private applyVisibility(): void {
    const showSkel = this.currentLayer === 'skeleton' || this.currentLayer === 'ecorche';
    const showMusc = this.currentLayer === 'ecorche';
    this.group.visible = showSkel;
    if (this.skeletonInst) this.skeletonInst.scene.visible = showSkel;
    if (this.musclesInst) this.musclesInst.scene.visible = showMusc;
  }

  private syncSingleRig(
    inst: RigInstance,
    src: ProceduralSourcePivots,
    scaleXZ: number,
    scaleY: number,
    floorTargetMinY: number,
    pinToFloor: boolean
  ): void {
    inst.scene.scale.set(scaleXZ, scaleY, scaleXZ);
    inst.scene.position.set(0, 0, 0);
    inst.scene.rotation.set(0, 0, 0);
    inst.scene.updateMatrixWorld(true);

    const getRootLocalQ = (obj: THREE.Object3D, out: THREE.Quaternion): THREE.Quaternion => {
      obj.getWorldQuaternion(out);
      return out.premultiply(this.qRootInv);
    };

    const setBone = (bName: AnatomyBoneName, srcQ: THREE.Quaternion) => {
      const bone = inst.bones.get(bName);
      const offset = inst.bindOffsets.get(bName);
      if (!bone || !offset) return;
      this.qBoneW.copy(srcQ).multiply(offset);
      if (bone.parent) {
        bone.parent.updateWorldMatrix(true, false);
        bone.parent.getWorldQuaternion(this.qParentW).premultiply(this.qRootInv).invert();
        bone.quaternion.copy(this.qParentW).multiply(this.qBoneW);
      } else {
        bone.quaternion.copy(this.qBoneW);
      }
      bone.updateMatrixWorld(false);
    };

    setBone('pelvis', this.qPelvis);
    this.qSrcAux.copy(this.qPelvis).slerp(this.qSpine, 0.58);
    setBone('spine_01', this.qSrcAux);
    setBone('spine_02', this.qSpine);
    setBone('spine_03', this.qThorax);
    this.qSrcAux.copy(this.qThorax).slerp(this.qHead, 0.48);
    setBone('neck_01', this.qSrcAux);
    setBone('head', this.qHead);

    const setArm = (
      side: 'l' | 'r',
      clavSrc: THREE.Object3D,
      shSrc: THREE.Object3D,
      elbSrc: THREE.Object3D,
      twistSrc: THREE.Object3D,
      handSrc: THREE.Object3D
    ) => {
      const clavN: AnatomyBoneName = side === 'l' ? 'clavicle_l' : 'clavicle_r';
      const upN: AnatomyBoneName = side === 'l' ? 'upperarm_l' : 'upperarm_r';
      const loN: 'lowerarm_l' | 'lowerarm_r' = side === 'l' ? 'lowerarm_l' : 'lowerarm_r';
      const hdN: AnatomyBoneName = side === 'l' ? 'hand_l' : 'hand_r';

      setBone(clavN, getRootLocalQ(clavSrc, this.qSrcW));
      setBone(upN, getRootLocalQ(shSrc, this.qSrcW));

      const loBone = inst.bones.get(loN);
      const loSwing = inst.lowerSwingOffsets.get(loN);
      const loHand = inst.bindOffsets.get(loN);
      if (loBone && loSwing && loHand) {
        getRootLocalQ(elbSrc, this.qSrcW);
        const qNoTwistW = this.qSrcAux.copy(this.qSrcW).multiply(loSwing);
        getRootLocalQ(twistSrc, this.qSrcW);
        const qFullW = this.qBoneW.copy(this.qSrcW).multiply(loHand);
        if (qNoTwistW.dot(qFullW) < 0) {
          qFullW.set(-qFullW.x, -qFullW.y, -qFullW.z, -qFullW.w);
        }
        const dotClamped = Math.min(1, Math.max(-1, qNoTwistW.dot(qFullW)));
        const relAngle = 2 * Math.acos(dotClamped);
        const blendT = relAngle > 1.75 ? Math.max(0.78, 1.65 / relAngle) : 0.96;
        qNoTwistW.slerp(qFullW, blendT);
        if (loBone.parent) {
          loBone.parent.updateWorldMatrix(true, false);
          loBone.parent.getWorldQuaternion(this.qParentW).premultiply(this.qRootInv).invert();
          loBone.quaternion.copy(this.qParentW).multiply(qNoTwistW);
        } else {
          loBone.quaternion.copy(qNoTwistW);
        }
        loBone.updateMatrixWorld(false);
      } else {
        setBone(loN, getRootLocalQ(twistSrc, this.qSrcW));
      }
      setBone(hdN, getRootLocalQ(handSrc, this.qSrcW));
    };

    setArm(
      'l',
      src.leftClavPivot,
      src.leftShoulderPivot,
      src.leftElbowPivot,
      src.leftForearmTwistPivot,
      src.leftHandAnchor
    );
    setArm(
      'r',
      src.rightClavPivot,
      src.rightShoulderPivot,
      src.rightElbowPivot,
      src.rightForearmTwistPivot,
      src.rightHandAnchor
    );

    setBone('thigh_l', getRootLocalQ(src.leftHipPivot, this.qSrcW));
    setBone('calf_l', getRootLocalQ(src.leftKneePivot, this.qSrcW));
    setBone('foot_l', getRootLocalQ(src.leftAnklePivot, this.qSrcW));

    setBone('thigh_r', getRootLocalQ(src.rightHipPivot, this.qSrcW));
    setBone('calf_r', getRootLocalQ(src.rightKneePivot, this.qSrcW));
    setBone('foot_r', getRootLocalQ(src.rightAnklePivot, this.qSrcW));

    // Align pelvis directly onto procedural pelvisPivot
    inst.scene.updateMatrixWorld(true);
    const pelv = inst.bones.get('pelvis');
    if (pelv) {
      src.pelvisPivot.getWorldPosition(this.vPelvisTarget).applyMatrix4(this.rootInv);
      pelv.getWorldPosition(this.vPelvisNow).applyMatrix4(this.rootInv);
      inst.scene.position.add(this.vPelvisTarget).sub(this.vPelvisNow);
    }

    // Floor clearance alignment (0mm float / 0mm sink!)
    if (pinToFloor) {
      inst.scene.updateMatrixWorld(true);
      const fL = inst.bones.get('foot_l');
      const fR = inst.bones.get('foot_r');
      const bL = inst.bones.get('ball_l');
      const bR = inst.bones.get('ball_r');
      if (fL && fR && bL && bR) {
        fL.getWorldPosition(this.vFootL).applyMatrix4(this.rootInv);
        fR.getWorldPosition(this.vFootR).applyMatrix4(this.rootInv);
        bL.getWorldPosition(this.vBallL).applyMatrix4(this.rootInv);
        bR.getWorldPosition(this.vBallR).applyMatrix4(this.rootInv);
        const soleL = Math.min(this.vFootL.y - 0.068 * scaleY, this.vBallL.y - 0.020 * scaleY);
        const soleR = Math.min(this.vFootR.y - 0.068 * scaleY, this.vBallR.y - 0.020 * scaleY);
        const dy = floorTargetMinY - Math.min(soleL, soleR);
        if (Math.abs(dy) < 0.16) {
          inst.scene.position.y += dy;
        }
      }
    }

    inst.scene.updateMatrixWorld(true);
  }

  public syncFromProcedural(
    src: ProceduralSourcePivots,
    derived: DerivedAnthropometry,
    mvc: MuscleMvcState,
    floorTargetMinY: number,
    pinToFloor: boolean
  ): void {
    if (!this.group.visible) return;
    if (!this.skeletonInst && !this.musclesInst) return;

    // Pre-extract shared root & trunk quaternions once
    src.root.updateMatrixWorld(true);
    this.rootInv.copy(src.root.matrixWorld).invert();
    src.root.getWorldQuaternion(this.qRootInv).invert();
    src.pelvisPivot.getWorldQuaternion(this.qPelvis).premultiply(this.qRootInv);
    src.spinePivot.getWorldQuaternion(this.qSpine).premultiply(this.qRootInv);
    src.thoraxPivot.getWorldQuaternion(this.qThorax).premultiply(this.qRootInv);
    src.headPivot.getWorldQuaternion(this.qHead).premultiply(this.qRootInv);

    const scaleY = derived.heightScale;
    const scaleXZ = derived.segmentThicknessScale * (derived.sex === 'female' ? 0.95 : 1.0);

    if (this.skeletonInst && this.skeletonInst.scene.visible) {
      this.syncSingleRig(this.skeletonInst, src, scaleXZ, scaleY, floorTargetMinY, pinToFloor);
      if (this.boneMat) {
        this.boneMat.color.copy(this.boneYoung).lerp(this.boneAged, derived.ageGraying * 0.85);
      }
    }

    if (this.musclesInst && this.musclesInst.scene.visible) {
      this.syncSingleRig(this.musclesInst, src, scaleXZ, scaleY, floorTargetMinY, pinToFloor);
      // Drive live Green-Yellow-Red % MVC activation across all 5 real MRI muscle groups!
      const applyMvc = (
        key: 'torso' | 'shoulderArm' | 'quads' | 'hamGlute' | 'calves',
        pct: number
      ) => {
        const mat = this.muscleGroupMats.get(key);
        if (!mat) return;
        const [r, g, b] = loadPctToRgb(pct);
        this.scratchRgb.setRGB(r, g, b);
        // Preserve rich anatomical crimson myofibrils while clearly highlighting high-load muscles!
        const tint = Math.max(0.08, Math.min(0.42, (pct - 20) / 170));
        mat.color.copy(this.whiteBase).lerp(this.scratchRgb, tint);
        mat.emissive.copy(this.scratchRgb);
        mat.emissiveIntensity = pct >= 55 ? ((pct - 55) / 45) * 0.24 : 0.02;
      };
      applyMvc('torso', mvc.torso);
      applyMvc('shoulderArm', mvc.shoulderArm);
      applyMvc('quads', mvc.quads);
      applyMvc('hamGlute', mvc.hamGlute);
      applyMvc('calves', mvc.calves);
    }
  }

  public getHeroJointPositions(out: {
    leftShoulder: THREE.Vector3;
    rightShoulder: THREE.Vector3;
    leftKnee: THREE.Vector3;
    rightKnee: THREE.Vector3;
    pelvis: THREE.Vector3;
  }): boolean {
    const inst =
      this.musclesInst && this.musclesInst.scene.visible
        ? this.musclesInst
        : this.skeletonInst && this.skeletonInst.scene.visible
          ? this.skeletonInst
          : null;
    if (!inst) return false;
    const shL = inst.bones.get('upperarm_l');
    const shR = inst.bones.get('upperarm_r');
    const knL = inst.bones.get('calf_l');
    const knR = inst.bones.get('calf_r');
    const pel = inst.bones.get('pelvis');
    if (!shL || !shR || !knL || !knR || !pel) return false;
    shL.getWorldPosition(out.leftShoulder);
    shR.getWorldPosition(out.rightShoulder);
    knL.getWorldPosition(out.leftKnee);
    knR.getWorldPosition(out.rightKnee);
    pel.getWorldPosition(out.pelvis);
    return true;
  }

  public dispose(): void {
    this.boneMat?.dispose();
    this.cartMat?.dispose();
    this.tendonMat?.dispose();
    for (const m of this.muscleGroupMats.values()) m.dispose();
    const disposeScene = (s: THREE.Group | null) => {
      if (!s) return;
      const seen = new Set<THREE.BufferGeometry>();
      s.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.geometry && !seen.has(mesh.geometry)) {
          seen.add(mesh.geometry);
          mesh.geometry.dispose();
        }
      });
    };
    disposeScene(this.skeletonInst?.scene ?? null);
    disposeScene(this.musclesInst?.scene ?? null);
  }
}
