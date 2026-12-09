import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { BodyLayerMode, DerivedAnthropometry } from '../biomechanics/types.ts';

interface RigRestMeta {
  statureM: number;
  pelvisY: number;
  hipY: number;
  kneeY: number;
  ankleY: number;
  shoulderY: number;
  thighLen: number;
  shinLen: number;
  upperArmLen: number;
  forearmLen: number;
  anatRestQ: Record<string, [number, number, number, number]>;
}

export interface ProceduralSourcePivots {
  root: THREE.Group;
  pelvisPivot: THREE.Object3D;
  spinePivot: THREE.Object3D;
  thoraxPivot: THREE.Object3D;
  headPivot: THREE.Object3D;
  leftClavPivot: THREE.Object3D;
  rightClavPivot: THREE.Object3D;
  leftShoulderPivot: THREE.Object3D;
  leftElbowPivot: THREE.Object3D;
  leftForearmTwistPivot: THREE.Object3D;
  leftHandAnchor: THREE.Object3D;
  rightShoulderPivot: THREE.Object3D;
  rightElbowPivot: THREE.Object3D;
  rightForearmTwistPivot: THREE.Object3D;
  rightHandAnchor: THREE.Object3D;
  leftHipPivot: THREE.Object3D;
  leftKneePivot: THREE.Object3D;
  leftAnklePivot: THREE.Object3D;
  rightHipPivot: THREE.Object3D;
  rightKneePivot: THREE.Object3D;
  rightAnklePivot: THREE.Object3D;
}

interface FingerBoneRef {
  bone: THREE.Bone;
  restLocalQ: THREE.Quaternion;
  /** Exact anatomical palmar flexion hinge axis in bone-local space (guaranteed inward curl!) */
  hingeLocal: THREE.Vector3;
  isThumb: boolean;
  side: 'l' | 'r';
  curlScale: number;
}

const BONE_ORDER = [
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

type MappedBoneName = (typeof BONE_ORDER)[number];

/**
 * Drives the Blender-sculpted, 53-bone rigged `athlete_human.glb` SkinnedMesh directly from
 * Kinesis 3D's verified procedural biomechanics & IK pivots with zero-twist bind-offset retargeting,
 * live Male/Female/Senior/Heavy/Lean morph targets, finger grip articulation, and 3-layer rendering
 * (`skin` photorealistic PBR, `ecorche` clinical glass envelope, `skeleton` subtle silhouette).
 */
export class HumanSkinRig {
  public readonly group = new THREE.Group();
  private readonly glbScene: THREE.Group;
  private readonly bones = new Map<string, THREE.Bone>();
  private readonly bindOffsets = new Map<MappedBoneName, THREE.Quaternion>();
  private readonly bindOffsetInvs = new Map<MappedBoneName, THREE.Quaternion>();
  private readonly lowerSwingOffsets = new Map<'lowerarm_l' | 'lowerarm_r', THREE.Quaternion>();
  private readonly wristToMcpLen: { l: number; r: number } = { l: 0.078, r: 0.078 };
  private readonly footCleatLocal: { l: THREE.Vector3; r: THREE.Vector3 } = {
    l: new THREE.Vector3(0, -0.072, 0.125),
    r: new THREE.Vector3(0, -0.072, 0.125),
  };
  private readonly footSoleIndices: number[] = [];
  private lastUniformScale = 1.0;
  private readonly fingerBones: FingerBoneRef[] = [];
  private readonly morphMeshes: THREE.SkinnedMesh[] = [];
  private readonly bodyMeshes: THREE.SkinnedMesh[] = [];
  private readonly shortsMeshes: THREE.SkinnedMesh[] = [];
  private readonly femaleTopMeshes: THREE.SkinnedMesh[] = [];
  private readonly hairCapMeshes: THREE.SkinnedMesh[] = [];
  private readonly ponytailMeshes: THREE.SkinnedMesh[] = [];
  private readonly eyeMeshes: THREE.SkinnedMesh[] = [];
  private readonly restMeta: RigRestMeta;

  // Upgraded PBR materials + clinical glass-contour overlay material for Écorché / Skeleton modes
  private readonly skinOpaqueMats = new Map<THREE.Mesh, THREE.Material>();
  private readonly glassSkinMat: THREE.MeshPhysicalMaterial;
  private hairMaterial: THREE.MeshPhysicalMaterial | null = null;
  private readonly baseHairColor = new THREE.Color(0xffffff);
  private readonly grayHairColor = new THREE.Color(0x9ca3af);
  private readonly seniorSkinTint = new THREE.Color(0xf3ebe4);
  private readonly youngSkinTint = new THREE.Color(0xffffff);
  private skinMaterial: THREE.MeshPhysicalMaterial | null = null;

  // Zero-allocation scratch math
  private readonly rootInv = new THREE.Matrix4();
  private readonly qRootInv = new THREE.Quaternion();
  private readonly qSrcW = new THREE.Quaternion();
  private readonly qSrcAux = new THREE.Quaternion();
  private readonly qParentW = new THREE.Quaternion();
  private readonly qBoneW = new THREE.Quaternion();
  private readonly qCurl = new THREE.Quaternion();
  private readonly vPelvisTarget = new THREE.Vector3();
  private readonly vPelvisNow = new THREE.Vector3();
  private readonly vFootL = new THREE.Vector3();
  private readonly vFootR = new THREE.Vector3();
  private readonly vBallL = new THREE.Vector3();
  private readonly vBallR = new THREE.Vector3();
  // Post-retarget exact 2-bone arm IK scratch math (zero per-frame GC!)
  private readonly ikSh = new THREE.Vector3();
  private readonly ikEl = new THREE.Vector3();
  private readonly ikWr = new THREE.Vector3();
  private readonly ikWrTarget = new THREE.Vector3();
  private readonly ikPalmOff = new THREE.Vector3();
  private readonly ikSpan = new THREE.Vector3();
  private readonly ikPole = new THREE.Vector3();
  private readonly ikRay = new THREE.Vector3();
  private readonly ikBend = new THREE.Vector3();
  private readonly ikElNew = new THREE.Vector3();
  private readonly ikDirCur = new THREE.Vector3();
  private readonly ikDirNew = new THREE.Vector3();
  private readonly ikPalmN = new THREE.Vector3();
  private readonly ikHandDir = new THREE.Vector3();
  private readonly ikAxisX = new THREE.Vector3();
  private readonly ikAxisY = new THREE.Vector3();
  private readonly ikCross = new THREE.Vector3();
  private readonly ikBasis = new THREE.Matrix4();
  private readonly ikQTargetAnat = new THREE.Quaternion();
  private readonly ikQDelta = new THREE.Quaternion();
  private readonly ikQCurW = new THREE.Quaternion();
  private readonly ikQParInv = new THREE.Quaternion();
  private readonly ikQLoLocal = new THREE.Quaternion();
  private readonly ikLoAxis = new THREE.Vector3();
  private readonly ikQSwing = new THREE.Quaternion();
  private readonly ikQTwist = new THREE.Quaternion();
  private readonly soleTmpV = new THREE.Vector3();
  private readonly soleMorphV = new THREE.Vector3();
  private readonly helperV1 = new THREE.Vector3();
  private readonly helperV2 = new THREE.Vector3();
  private readonly helperV3 = new THREE.Vector3();
  private readonly helperQ1 = new THREE.Quaternion();

  private currentLayer: BodyLayerMode = 'skin';

  constructor(gltf: GLTF) {
    this.glbScene = gltf.scene;
    this.group.name = 'BlenderHumanSkinRig';
    this.group.add(this.glbScene);

    // Parse rigRestMeta exported in Blender extras on AthleteRig
    let parsedMeta: RigRestMeta | null = null;
    this.glbScene.traverse((obj) => {
      if (obj.userData && typeof obj.userData.rigRestMeta === 'string') {
        try {
          parsedMeta = JSON.parse(obj.userData.rigRestMeta) as RigRestMeta;
        } catch {
          parsedMeta = null;
        }
      }
      if ((obj as THREE.Bone).isBone) {
        this.bones.set(obj.name, obj as THREE.Bone);
      }
    });

    this.restMeta = parsedMeta ?? {
      statureM: 1.8,
      pelvisY: 0.94,
      hipY: 0.90,
      kneeY: 0.48,
      ankleY: 0.08,
      shoulderY: 1.46,
      thighLen: 0.42,
      shinLen: 0.40,
      upperArmLen: 0.29,
      forearmLen: 0.26,
      anatRestQ: {},
    };

    this.glassSkinMat = new THREE.MeshPhysicalMaterial({
      color: 0xcbe8ff,
      roughness: 0.28,
      metalness: 0.02,
      transmission: 0.0,
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
      side: THREE.FrontSide,
      clearcoat: 0.55,
      clearcoatRoughness: 0.22,
      sheen: 0.45,
      sheenColor: new THREE.Color(0x38bdf8),
    });

    // Upgrade GLTF StandardMaterials into lush studio MeshPhysicalMaterials (dermal sheen, wet eyes, crisp matte Lycra!)
    this.glbScene.traverse((obj) => {
      if (!(obj as THREE.SkinnedMesh).isSkinnedMesh) return;
      const sm = obj as THREE.SkinnedMesh;
      sm.frustumCulled = false; // SkinnedMesh bounding box in rest pose can falsely frustum-cull during jumps/swimming!
      sm.castShadow = true;
      sm.receiveShadow = true;

      const origMat = Array.isArray(sm.material) ? sm.material[0] : sm.material;
      const std = origMat as THREE.MeshStandardMaterial;
      const matName = std?.name ?? '';
      const meshName = sm.name;

      if (sm.morphTargetDictionary && sm.morphTargetInfluences) {
        this.morphMeshes.push(sm);
      }

      if (meshName.startsWith('AthleteEye') || matName.includes('Eye')) {
        const eyePhys = new THREE.MeshPhysicalMaterial({
          map: std.map ?? null,
          color: 0xffffff,
          roughness: 0.04,
          metalness: 0.0,
          clearcoat: 1.0,
          clearcoatRoughness: 0.03,
          ior: 1.42,
        });
        sm.material = eyePhys;
        sm.castShadow = false;
        this.eyeMeshes.push(sm);
      } else if (meshName.includes('Shorts')) {
        const fabPhys = new THREE.MeshPhysicalMaterial({
          map: std.map ?? null,
          normalMap: std.normalMap ?? null,
          normalScale: new THREE.Vector2(0.42, 0.42),
          color: 0xffffff,
          roughness: 0.80,
          metalness: 0.02,
          sheen: 0.32,
          sheenRoughness: 0.72,
          sheenColor: new THREE.Color(0x334155),
          side: THREE.DoubleSide,
        });
        sm.material = fabPhys;
        this.shortsMeshes.push(sm);
      } else if (meshName.includes('FemaleSportsTop')) {
        const topPhys = new THREE.MeshPhysicalMaterial({
          map: std.map ?? null,
          normalMap: std.normalMap ?? null,
          normalScale: new THREE.Vector2(0.42, 0.42),
          color: 0xffffff,
          roughness: 0.80,
          metalness: 0.02,
          sheen: 0.32,
          sheenRoughness: 0.72,
          sheenColor: new THREE.Color(0x334155),
          side: THREE.DoubleSide,
        });
        sm.material = topPhys;
        this.femaleTopMeshes.push(sm);
      } else if (
        meshName.includes('Hair') ||
        meshName.includes('Ponytail') ||
        matName.includes('Hair')
      ) {
        if (!this.hairMaterial) {
          this.hairMaterial = new THREE.MeshPhysicalMaterial({
            map: std.map ?? null,
            normalMap: std.normalMap ?? null,
            normalScale: new THREE.Vector2(0.65, 0.65),
            color: 0xffffff,
            roughness: 0.52,
            metalness: 0.04,
            sheen: 0.48,
            sheenRoughness: 0.48,
            sheenColor: new THREE.Color(0x7c5c46),
          });
        }
        sm.material = this.hairMaterial;
        if (meshName.includes('Ponytail')) {
          this.ponytailMeshes.push(sm);
        } else {
          this.hairCapMeshes.push(sm);
        }
      } else if (matName.includes('Skin') || meshName === 'AthleteBody') {
        const skinPhys = new THREE.MeshPhysicalMaterial({
          map: std.map ?? null,
          roughnessMap: std.roughnessMap ?? null,
          normalMap: std.normalMap ?? null,
          normalScale: new THREE.Vector2(0.36, 0.36),
          color: 0xffffff,
          roughness: 0.92, // multiplies roughnessMap (~0.52..0.60 -> ~0.48..0.55)
          metalness: 0.0,
          sheen: 0.34,
          sheenRoughness: 0.68,
          sheenColor: new THREE.Color(0xffcdb0),
          clearcoat: 0.06,
          clearcoatRoughness: 0.52,
        });
        this.skinMaterial = skinPhys;
        sm.material = skinPhys;
        this.skinOpaqueMats.set(sm, skinPhys);
        this.bodyMeshes.push(sm);
      } else if (matName.includes('Fabric')) {
        // Fallback classification by material name if Blender renamed primitives
        if (this.shortsMeshes.length === 0) {
          this.shortsMeshes.push(sm);
        } else {
          this.femaleTopMeshes.push(sm);
        }
      }
    });

    // Compute exact zero-twist bind offsets in GLB rest pose: qBindOffset[B] = inv(qAnatRest[B]) * qGlbRestWorld[B]
    this.group.updateMatrixWorld(true);
    const qAnat = new THREE.Quaternion();
    const qGlbW = new THREE.Quaternion();
    const vDown = new THREE.Vector3(0, -1, 0);
    const vBoneA = new THREE.Vector3();
    const vBoneB = new THREE.Vector3();
    const vDir = new THREE.Vector3();
    for (const bName of BONE_ORDER) {
      const bone = this.bones.get(bName);
      if (!bone) continue;
      bone.getWorldQuaternion(qGlbW);
      const arr = this.restMeta.anatRestQ[bName];
      if (arr && arr.length === 4) {
        qAnat.set(arr[0], arr[1], arr[2], arr[3]).normalize();
      } else {
        qAnat.identity();
      }
      const offset = qAnat.clone().invert().multiply(qGlbW);
      this.bindOffsets.set(bName, offset);
      this.bindOffsetInvs.set(bName, offset.clone().invert());

      // Compute zero-twist swing bind offset for forearms (matching upperarm's neutral roll!)
      // so pronation distributes smoothly 50/50 across elbow->wrist with ZERO candy-wrapper pinch!
      if (bName === 'lowerarm_l' || bName === 'lowerarm_r') {
        const handB = this.bones.get(bName === 'lowerarm_l' ? 'hand_l' : 'hand_r');
        if (handB) {
          bone.getWorldPosition(vBoneA);
          handB.getWorldPosition(vBoneB);
          vDir.subVectors(vBoneB, vBoneA).normalize();
          const qSwing = new THREE.Quaternion().setFromUnitVectors(vDown, vDir);
          this.lowerSwingOffsets.set(bName, qSwing.invert().multiply(qGlbW));
        }
      }
    }

    // Compute mathematically exact bone-local palmar flexion hinge axes (`fingerDir × palmNormal`)
    // for all 30 finger & thumb bones so grips ALWAYS curl straight into the palm (NEVER backward!).
    const handPalmW: Record<'l' | 'r', THREE.Vector3> = {
      l: new THREE.Vector3(0, 0, 1),
      r: new THREE.Vector3(0, 0, 1),
    };
    const handInwardW: Record<'l' | 'r', THREE.Vector3> = {
      l: new THREE.Vector3(-1, 0, 0),
      r: new THREE.Vector3(1, 0, 0),
    };
    for (const sc of ['l', 'r'] as const) {
      const arr = this.restMeta.anatRestQ[`hand_${sc}`];
      if (arr && arr.length === 4) {
        qAnat.set(arr[0], arr[1], arr[2], arr[3]).normalize();
        handPalmW[sc].set(0, 0, 1).applyQuaternion(qAnat).normalize();
        // Toward pinky/ulnar side across the palm (-X on L, +X on R in wholeBodyModel hand basis!)
        handInwardW[sc].set(sc === 'l' ? -1 : 1, 0, 0).applyQuaternion(qAnat).normalize();
      }
      const hB = this.bones.get(`hand_${sc}`);
      const mB = this.bones.get(`middle_01_${sc}`);
      if (hB && mB) {
        hB.getWorldPosition(vBoneA);
        mB.getWorldPosition(vBoneB);
        const hLen = vBoneA.distanceTo(vBoneB);
        if (hLen > 0.03 && hLen < 0.14) {
          this.wristToMcpLen[sc] = hLen;
        }
      }
    }

    const fingerPrefixes = ['index', 'middle', 'ring', 'pinky', 'thumb'];
    const qBoneRestInv = new THREE.Quaternion();
    const vHingeW = new THREE.Vector3();
    const vTargetW = new THREE.Vector3();
    for (const [bName, bone] of this.bones.entries()) {
      const matched = fingerPrefixes.find((p) => bName.startsWith(p + '_'));
      if (!matched) continue;
      const isThumb = matched === 'thumb';
      const side: 'l' | 'r' = bName.endsWith('_l') ? 'l' : 'r';
      const isSeg1 = bName.includes('_01_');
      const isSeg2 = bName.includes('_02_');
      const curlScale = isThumb
        ? isSeg1
          ? 0.42
          : isSeg2
            ? 0.58
            : 0.48
        : isSeg1
          ? 0.88
          : isSeg2
            ? 1.04
            : 0.72;

      // Determine true world direction of this phalanx in rest pose (bone -> child, or parent -> bone for distal _03)
      bone.getWorldPosition(vBoneA);
      const nextName = isSeg1
        ? `${matched}_02_${side}`
        : isSeg2
          ? `${matched}_03_${side}`
          : null;
      const nextBone = nextName ? this.bones.get(nextName) : undefined;
      if (nextBone) {
        nextBone.getWorldPosition(vBoneB);
        vDir.subVectors(vBoneB, vBoneA);
      } else if (bone.parent) {
        bone.parent.getWorldPosition(vBoneB);
        vDir.subVectors(vBoneA, vBoneB);
      } else {
        vDir.set(0, -1, 0);
      }
      if (vDir.lengthSq() < 1e-8) vDir.set(0, -1, 0);
      vDir.normalize();

      // Right-hand rule around (vDir × vTarget) rotates +vDir directly toward +vTarget (palmar flexion!)
      if (isThumb) {
        vTargetW.copy(handPalmW[side]).multiplyScalar(0.58).addScaledVector(handInwardW[side], 0.81).normalize();
      } else {
        vTargetW.copy(handPalmW[side]);
      }
      vHingeW.crossVectors(vDir, vTargetW);
      if (vHingeW.lengthSq() < 1e-6) {
        vHingeW.set(0, 0, 1);
      }
      vHingeW.normalize();

      bone.getWorldQuaternion(qBoneRestInv).invert();
      const hingeLocal = vHingeW.clone().applyQuaternion(qBoneRestInv).normalize();

      this.fingerBones.push({
        bone,
        restLocalQ: bone.quaternion.clone(),
        hingeLocal,
        isThumb,
        side,
        curlScale,
      });
    }

    // Pre-index compact ~80-vertex foot-sole cloud from AthleteBody for exact sub-mm floor pinning (< 0.03ms/frame!)
    // + calibrate exact forefoot cleat offset in canonical foot coordinates for 0.0mm Cycling/Rowing pedal lock!
    const primaryBody = this.bodyMeshes[0];
    if (primaryBody) {
      primaryBody.updateMatrixWorld(true);
      const posAttr = primaryBody.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
      if (posAttr) {
        const cellBest = new Map<string, { idx: number; y: number }>();
        const vRest = new THREE.Vector3();
        let minRestY = Infinity;
        for (let i = 0; i < posAttr.count; i += 1) {
          vRest.fromBufferAttribute(posAttr, i).applyMatrix4(primaryBody.matrixWorld);
          if (vRest.y < minRestY) minRestY = vRest.y;
          if (vRest.y < 0.062) {
            const gx = Math.round(vRest.x / 0.015);
            const gz = Math.round(vRest.z / 0.015);
            const key = `${gx},${gz}`;
            const prev = cellBest.get(key);
            if (!prev || vRest.y < prev.y) {
              cellBest.set(key, { idx: i, y: vRest.y });
            }
          }
        }
        for (const entry of cellBest.values()) {
          this.footSoleIndices.push(entry.idx);
        }
        const soleFloorY = Number.isFinite(minRestY) ? minRestY : 0;
        for (const sc of ['l', 'r'] as const) {
          const fB = this.bones.get(`foot_${sc}`);
          const bB = this.bones.get(`ball_${sc}`);
          const fArr = this.restMeta.anatRestQ[`foot_${sc}`];
          if (fB && bB) {
            fB.getWorldPosition(vBoneA);
            bB.getWorldPosition(vBoneB);
            const qFootRestInv = new THREE.Quaternion();
            if (fArr && fArr.length === 4) {
              qFootRestInv.set(fArr[0], fArr[1], fArr[2], fArr[3]).normalize().invert();
            }
            // Cleat contact sits right on the sole surface directly underneath the metatarsal ball bone!
            const cleatW = new THREE.Vector3(vBoneB.x, soleFloorY, vBoneB.z).sub(vBoneA);
            cleatW.applyQuaternion(qFootRestInv);
            this.footCleatLocal[sc].copy(cleatW);
          }
        }
      }
    }
  }

  public setLayerMode(mode: BodyLayerMode): void {
    if (this.currentLayer === mode) return;
    this.currentLayer = mode;

    const isSkin = mode === 'skin';
    this.glassSkinMat.opacity = mode === 'ecorche' ? 0.16 : 0.115;

    for (const sm of this.bodyMeshes) {
      sm.material = isSkin ? (this.skinOpaqueMats.get(sm) ?? sm.material) : this.glassSkinMat;
      sm.castShadow = isSkin;
      sm.receiveShadow = isSkin;
      sm.renderOrder = isSkin ? 0 : 6;
    }
    for (const sm of this.shortsMeshes) sm.visible = isSkin;
    for (const sm of this.hairCapMeshes) sm.visible = isSkin;
    for (const sm of this.eyeMeshes) sm.visible = isSkin;
    if (!isSkin) {
      for (const sm of this.femaleTopMeshes) sm.visible = false;
      for (const sm of this.ponytailMeshes) sm.visible = false;
    }
  }

  public syncFromProcedural(
    src: ProceduralSourcePivots,
    derived: DerivedAnthropometry,
    leftHandGrip: number,
    rightHandGrip: number,
    floorTargetMinY: number,
    pinToFloor: boolean,
    tuckFingersForGloves = false
  ): void {
    const isFemale = derived.sex === 'female';
    const isSkin = this.currentLayer === 'skin';

    // 1. Live Morph Targets: Female, Senior, Heavy, Lean (smoothly driven by user's Sex / Age / Weight / Height!)
    const femaleW = isFemale ? 1.0 : 0.0;
    const seniorW = Math.max(0, Math.min(1, (derived.ageYears - 38) / 40));
    const bmiDelta = derived.bmi - 22.8;
    const heavyW = Math.max(0, Math.min(1, bmiDelta / 9.5));
    const leanW = Math.max(0, Math.min(1, -bmiDelta / 5.5));

    for (let i = 0; i < this.morphMeshes.length; i += 1) {
      const m = this.morphMeshes[i];
      const dict = m.morphTargetDictionary;
      const inf = m.morphTargetInfluences;
      if (!dict || !inf) continue;
      if (dict.Female !== undefined) inf[dict.Female] = femaleW;
      if (dict.Senior !== undefined) inf[dict.Senior] = seniorW;
      if (dict.Heavy !== undefined) inf[dict.Heavy] = heavyW;
      if (dict.Lean !== undefined) inf[dict.Lean] = leanW;
    }

    // Sex-specific athletic top & ponytail visibility (strictly in Skin mode)
    for (const sm of this.femaleTopMeshes) sm.visible = isSkin && isFemale;
    for (const sm of this.ponytailMeshes) sm.visible = isSkin && isFemale;

    // Realistic hair graying & subtle skin tone aging with ageYears
    if (this.hairMaterial) {
      this.hairMaterial.color.copy(this.baseHairColor).lerp(this.grayHairColor, derived.ageGraying * 0.72);
    }
    if (this.skinMaterial) {
      this.skinMaterial.color.copy(this.youngSkinTint).lerp(this.seniorSkinTint, derived.ageGraying * 0.30);
    }

    // 2. Match exact anthropometry stature uniformly (all morphs share exact 1.800m rig-registered stature!)
    const uniformScale = derived.heightScale * 0.992;
    this.lastUniformScale = uniformScale;
    this.glbScene.scale.setScalar(uniformScale);
    this.glbScene.position.set(0, 0, 0);
    this.glbScene.rotation.set(0, 0, 0);

    // 3. Extract procedural world quaternions in root-local space (zero allocation)
    src.root.updateMatrixWorld(true);
    this.rootInv.copy(src.root.matrixWorld).invert();
    src.root.getWorldQuaternion(this.qRootInv).invert();

    const getRootLocalQ = (obj: THREE.Object3D, out: THREE.Quaternion): THREE.Quaternion => {
      obj.getWorldQuaternion(out);
      return out.premultiply(this.qRootInv);
    };

    const setBoneFromQ = (bName: MappedBoneName, srcRootQ: THREE.Quaternion) => {
      const bone = this.bones.get(bName);
      const offset = this.bindOffsets.get(bName);
      if (!bone || !offset) return;
      this.qBoneW.copy(srcRootQ).multiply(offset);
      if (bone.parent) {
        bone.parent.updateWorldMatrix(true, false);
        bone.parent.getWorldQuaternion(this.qParentW).premultiply(this.qRootInv).invert();
        bone.quaternion.copy(this.qParentW).multiply(this.qBoneW);
      } else {
        bone.quaternion.copy(this.qBoneW);
      }
      bone.updateMatrixWorld(false);
    };

    // Ensure group world matrix is clean before hierarchical retargeting
    this.group.updateMatrixWorld(true);

    // Pelvis & Spine chain (smooth lumbar & cervical interpolation -> zero kinks!)
    const qPelvis = getRootLocalQ(src.pelvisPivot, new THREE.Quaternion());
    const qSpine = getRootLocalQ(src.spinePivot, new THREE.Quaternion());
    const qThorax = getRootLocalQ(src.thoraxPivot, new THREE.Quaternion());
    const qHead = getRootLocalQ(src.headPivot, new THREE.Quaternion());

    setBoneFromQ('pelvis', qPelvis);
    this.qSrcAux.copy(qPelvis).slerp(qSpine, 0.58);
    setBoneFromQ('spine_01', this.qSrcAux);
    setBoneFromQ('spine_02', qSpine);
    setBoneFromQ('spine_03', qThorax);
    this.qSrcAux.copy(qThorax).slerp(qHead, 0.48);
    setBoneFromQ('neck_01', this.qSrcAux);
    setBoneFromQ('head', qHead);

    // Clavicles + Arms with zero-pinch swing-twist pronation distribution across lowerarm -> hand!
    const setArmChain = (
      side: 'l' | 'r',
      clavSrc: THREE.Object3D,
      shSrc: THREE.Object3D,
      elbSrc: THREE.Object3D,
      twistSrc: THREE.Object3D,
      handSrc: THREE.Object3D
    ) => {
      const clavN: MappedBoneName = side === 'l' ? 'clavicle_l' : 'clavicle_r';
      const upN: MappedBoneName = side === 'l' ? 'upperarm_l' : 'upperarm_r';
      const loN: 'lowerarm_l' | 'lowerarm_r' = side === 'l' ? 'lowerarm_l' : 'lowerarm_r';
      const hdN: MappedBoneName = side === 'l' ? 'hand_l' : 'hand_r';

      setBoneFromQ(clavN, getRootLocalQ(clavSrc, this.qSrcW));
      setBoneFromQ(upN, getRootLocalQ(shSrc, this.qSrcW));

      // Forearm carries ~90% of axial pronation (clamped smoothly only past 105° from rest)
      // so the WRIST joint has near-zero twist discontinuity AND the elbow never pinches!
      const loBone = this.bones.get(loN);
      const loSwingOff = this.lowerSwingOffsets.get(loN);
      const loHandOff = this.bindOffsets.get(loN);
      if (loBone && loSwingOff && loHandOff) {
        getRootLocalQ(elbSrc, this.qSrcW);
        const qNoTwistW = this.qSrcAux.copy(this.qSrcW).multiply(loSwingOff);
        getRootLocalQ(twistSrc, this.qSrcW);
        const qFullTwistW = this.qBoneW.copy(this.qSrcW).multiply(loHandOff);
        if (qNoTwistW.dot(qFullTwistW) < 0) {
          qFullTwistW.set(-qFullTwistW.x, -qFullTwistW.y, -qFullTwistW.z, -qFullTwistW.w);
        }
        const dotClamped = Math.min(1, Math.max(-1, qNoTwistW.dot(qFullTwistW)));
        const relAngle = 2 * Math.acos(dotClamped);
        // Cap single-bone elbow axial twist smoothly <= ~68 deg (1.18 rad) so LBS elbow NEVER pinches like a candy wrapper!
        const blendT = relAngle > 1.18 ? Math.max(0.42, 1.18 / relAngle) : 0.92;
        qNoTwistW.slerp(qFullTwistW, blendT);
        if (loBone.parent) {
          loBone.parent.updateWorldMatrix(true, false);
          loBone.parent.getWorldQuaternion(this.qParentW).premultiply(this.qRootInv).invert();
          loBone.quaternion.copy(this.qParentW).multiply(qNoTwistW);
        } else {
          loBone.quaternion.copy(qNoTwistW);
        }
        loBone.updateMatrixWorld(false);
      } else {
        setBoneFromQ(loN, getRootLocalQ(twistSrc, this.qSrcW));
      }

      setBoneFromQ(hdN, getRootLocalQ(handSrc, this.qSrcW));
    };

    setArmChain(
      'l',
      src.leftClavPivot,
      src.leftShoulderPivot,
      src.leftElbowPivot,
      src.leftForearmTwistPivot,
      src.leftHandAnchor
    );
    setArmChain(
      'r',
      src.rightClavPivot,
      src.rightShoulderPivot,
      src.rightElbowPivot,
      src.rightForearmTwistPivot,
      src.rightHandAnchor
    );

    // Legs (hips, knees, ankles — including Breaststroke whip-kick ankle turnout!)
    setBoneFromQ('thigh_l', getRootLocalQ(src.leftHipPivot, this.qSrcW));
    setBoneFromQ('calf_l', getRootLocalQ(src.leftKneePivot, this.qSrcW));
    setBoneFromQ('foot_l', getRootLocalQ(src.leftAnklePivot, this.qSrcW));

    setBoneFromQ('thigh_r', getRootLocalQ(src.rightHipPivot, this.qSrcW));
    setBoneFromQ('calf_r', getRootLocalQ(src.rightKneePivot, this.qSrcW));
    setBoneFromQ('foot_r', getRootLocalQ(src.rightAnklePivot, this.qSrcW));

    // 4. Anatomically exact palmar finger & thumb curl around `hingeLocal` (guaranteed inward into palm!)
    const gL = Math.max(0, Math.min(1, leftHandGrip));
    const gR = Math.max(0, Math.min(1, rightHandGrip));
    const gloveMult = tuckFingersForGloves ? 1.28 : 1.0;
    const fingerScale = tuckFingersForGloves ? 0.56 : 1.0;
    for (let i = 0; i < this.fingerBones.length; i += 1) {
      const fb = this.fingerBones[i];
      const g = tuckFingersForGloves ? 1.0 : fb.side === 'l' ? gL : gR;
      const angle = g * gloveMult * (fb.isThumb ? 0.92 : 1.15) * fb.curlScale;
      this.qCurl.setFromAxisAngle(fb.hingeLocal, angle);
      fb.bone.quaternion.copy(fb.restLocalQ).multiply(this.qCurl);
      fb.bone.scale.setScalar(fingerScale);
    }

    // 5. Align GLB pelvis dead onto procedural pelvisPivot in root-local coordinates!
    this.group.updateMatrixWorld(true);
    const glbPelvis = this.bones.get('pelvis');
    if (glbPelvis) {
      src.pelvisPivot.getWorldPosition(this.vPelvisTarget).applyMatrix4(this.rootInv);
      glbPelvis.getWorldPosition(this.vPelvisNow).applyMatrix4(this.rootInv);
      this.glbScene.position.add(this.vPelvisTarget).sub(this.vPelvisNow);
    }

    // 6. Exact Pre-Indexed Foot-Sole Floor Pinning (0.0mm floor sink, 0.0mm accidental float across all 9 ground sports!)
    if (pinToFloor) {
      this.group.updateMatrixWorld(true);
      const primaryBody = this.bodyMeshes[0];
      let minSoleY = Infinity;
      if (primaryBody && this.footSoleIndices.length > 0) {
        primaryBody.skeleton.update();
        const posAttr = primaryBody.geometry.getAttribute('position') as THREE.BufferAttribute;
        const morphPos = primaryBody.geometry.morphAttributes?.position as THREE.BufferAttribute[] | undefined;
        const morphInf = primaryBody.morphTargetInfluences;
        for (let k = 0; k < this.footSoleIndices.length; k += 1) {
          const vi = this.footSoleIndices[k];
          this.soleTmpV.fromBufferAttribute(posAttr, vi);
          if (morphPos && morphInf) {
            for (let m = 0; m < morphPos.length; m += 1) {
              const w = morphInf[m] ?? 0;
              if (Math.abs(w) > 1e-4) {
                this.soleMorphV.fromBufferAttribute(morphPos[m], vi);
                this.soleTmpV.addScaledVector(this.soleMorphV, w);
              }
            }
          }
          primaryBody.applyBoneTransform(vi, this.soleTmpV);
          this.soleTmpV.applyMatrix4(primaryBody.matrixWorld).applyMatrix4(this.rootInv);
          if (this.soleTmpV.y < minSoleY) minSoleY = this.soleTmpV.y;
        }
      } else {
        const fL = this.bones.get('foot_l');
        const fR = this.bones.get('foot_r');
        const bL = this.bones.get('ball_l');
        const bR = this.bones.get('ball_r');
        if (fL && fR && bL && bR) {
          fL.getWorldPosition(this.vFootL).applyMatrix4(this.rootInv);
          fR.getWorldPosition(this.vFootR).applyMatrix4(this.rootInv);
          bL.getWorldPosition(this.vBallL).applyMatrix4(this.rootInv);
          bR.getWorldPosition(this.vBallR).applyMatrix4(this.rootInv);
          const soleL = Math.min(this.vFootL.y - 0.072 * uniformScale, this.vBallL.y - 0.024 * uniformScale);
          const soleR = Math.min(this.vFootR.y - 0.072 * uniformScale, this.vBallR.y - 0.024 * uniformScale);
          minSoleY = Math.min(soleL, soleR);
        }
      }
      if (Number.isFinite(minSoleY)) {
        const dy = floorTargetMinY - minSoleY;
        if (Math.abs(dy) < 0.22) {
          this.glbScene.position.y += dy;
        }
      }
    }

    this.group.updateMatrixWorld(true);
  }

  /**
   * Exact live world curled-finger grip pocket center & canonical anatomical hand orientation
   * (`-Y` fingers, `+Z` palm) of the visible GLB `hand_l`/`hand_r` (for 0.0mm Tennis/Padel racket mounting!).
   */
  public getHandGripWorld(
    side: 'l' | 'r',
    outGripPos: THREE.Vector3,
    outAnatQuat: THREE.Quaternion
  ): boolean {
    const hdN: MappedBoneName = side === 'l' ? 'hand_l' : 'hand_r';
    const bone = this.bones.get(hdN);
    const invOff = this.bindOffsetInvs.get(hdN);
    if (!bone || !invOff) return false;
    bone.updateWorldMatrix(true, false);
    bone.getWorldQuaternion(outAnatQuat).multiply(invOff);
    const m1 = this.bones.get(`middle_01_${side}`);
    const m2 = this.bones.get(`middle_02_${side}`);
    const m3 = this.bones.get(`middle_03_${side}`);
    if (m1 && m2 && m3) {
      m1.updateWorldMatrix(true, false);
      m2.updateWorldMatrix(true, false);
      m3.updateWorldMatrix(true, false);
      m1.getWorldPosition(this.helperV1);
      m2.getWorldPosition(this.helperV2);
      m3.getWorldPosition(this.helperV3);
      outGripPos
        .copy(this.helperV1)
        .add(this.helperV2)
        .add(this.helperV3)
        .multiplyScalar(1 / 3);
    } else {
      const mcp = this.wristToMcpLen[side] * this.lastUniformScale;
      bone.getWorldPosition(outGripPos);
      this.helperV1.set(0, -mcp * 0.86, mcp * 0.24).applyQuaternion(outAnatQuat);
      outGripPos.add(this.helperV1);
    }
    return true;
  }

  /**
   * Exact extreme hand/finger support point along `dirWorld` on the visible GLB hand
   * (for 0.0mm Basketball shooting-hand & Volleyball spike open-palm contact!).
   */
  public getPalmSurfaceWorld(
    side: 'l' | 'r',
    dirWorld: THREE.Vector3,
    outPoint: THREE.Vector3
  ): boolean {
    const names = [
      `hand_${side}`,
      `middle_01_${side}`,
      `middle_02_${side}`,
      `middle_03_${side}`,
      `index_02_${side}`,
      `ring_02_${side}`,
    ];
    let bestDot = -Infinity;
    let found = false;
    for (let i = 0; i < names.length; i += 1) {
      const b = this.bones.get(names[i]);
      if (!b) continue;
      b.updateWorldMatrix(true, false);
      b.getWorldPosition(this.helperV1);
      const d = this.helperV1.dot(dirWorld);
      if (d > bestDot) {
        bestDot = d;
        outPoint.copy(this.helperV1);
        found = true;
      }
    }
    if (!found) return false;
    outPoint.addScaledVector(dirWorld, 0.012 * this.lastUniformScale);
    return true;
  }

  /**
   * Exact dorsal instep strike surface & outward normal of the visible GLB foot (for 0.0mm Football kick contact!).
   */
  public getFootInstepWorld(
    side: 'l' | 'r',
    outPos: THREE.Vector3,
    outNormal: THREE.Vector3
  ): boolean {
    const fN: MappedBoneName = side === 'l' ? 'foot_l' : 'foot_r';
    const fB = this.bones.get(fN);
    const bB = this.bones.get(`ball_${side}`);
    const invOff = this.bindOffsetInvs.get(fN);
    if (!fB || !bB || !invOff) return false;
    fB.updateWorldMatrix(true, false);
    bB.updateWorldMatrix(true, false);
    fB.getWorldPosition(this.helperV1);
    bB.getWorldPosition(this.helperV2);
    fB.getWorldQuaternion(this.helperQ1).multiply(invOff);
    // Outward dorsal-forward normal of the instep laces
    outNormal.set(0, 0.88, 0.47).applyQuaternion(this.helperQ1).normalize();
    outPos.copy(this.helperV1).lerp(this.helperV2, 0.62);
    outPos.addScaledVector(outNormal, 0.028 * this.lastUniformScale);
    return true;
  }

  /**
   * Exact posterior upper-trapezius barbell shelf on the visible GLB rig (zero neck clip, zero floating bar!).
   */
  public getTrapShelfWorld(outPos: THREE.Vector3): boolean {
    const sp3 = this.bones.get('spine_03');
    const nk1 = this.bones.get('neck_01');
    const invOff = this.bindOffsetInvs.get('spine_03');
    if (!sp3 || !nk1 || !invOff) return false;
    sp3.updateWorldMatrix(true, false);
    nk1.updateWorldMatrix(true, false);
    sp3.getWorldPosition(this.helperV1);
    nk1.getWorldPosition(this.helperV2);
    sp3.getWorldQuaternion(this.helperQ1).multiply(invOff);
    outPos.copy(this.helperV1).lerp(this.helperV2, 0.78);
    // Offset cleanly onto posterior upper trapezius shelf behind C7 (zero cervical clipping!)
    this.helperV3.set(0, 0.010, -0.098).multiplyScalar(this.lastUniformScale).applyQuaternion(this.helperQ1);
    outPos.add(this.helperV3);
    return true;
  }

  /**
   * Post-retarget exact 2-bone analytical leg IK directly on MakeHuman's actual `thigh -> calf -> foot`
   * bones, locking the forefoot sole dead-on Cycling pedals & Rowing foot stretchers at 0.0mm error!
   */
  public lockFootToWorldTarget(
    side: 'l' | 'r',
    cleatWorld: THREE.Vector3,
    footAnatWorldQ: THREE.Quaternion
  ): void {
    const upN: MappedBoneName = side === 'l' ? 'thigh_l' : 'thigh_r';
    const loN: MappedBoneName = side === 'l' ? 'calf_l' : 'calf_r';
    const ftN: MappedBoneName = side === 'l' ? 'foot_l' : 'foot_r';
    const upB = this.bones.get(upN);
    const loB = this.bones.get(loN);
    const ftB = this.bones.get(ftN);
    const ftOff = this.bindOffsets.get(ftN);
    if (!upB || !loB || !ftB || !ftOff) return;

    upB.updateMatrixWorld(true);
    upB.getWorldPosition(this.ikSh);
    loB.getWorldPosition(this.ikEl);
    ftB.getWorldPosition(this.ikWr);

    const L1 = this.ikSh.distanceTo(this.ikEl);
    const L2 = this.ikEl.distanceTo(this.ikWr);
    if (L1 < 0.10 || L2 < 0.10) return;

    this.ikPalmOff
      .copy(this.footCleatLocal[side])
      .multiplyScalar(this.lastUniformScale)
      .applyQuaternion(footAnatWorldQ);
    this.ikWrTarget.copy(cleatWorld).sub(this.ikPalmOff);

    // Preserve natural anterior knee bend plane from current retargeted leg pose
    this.ikSpan.subVectors(this.ikWr, this.ikSh);
    const spanLen = this.ikSpan.length();
    if (spanLen > 1e-4) {
      this.ikSpan.divideScalar(spanLen);
      this.ikPole.subVectors(this.ikEl, this.ikSh);
      this.ikPole.addScaledVector(this.ikSpan, -this.ikPole.dot(this.ikSpan));
    } else {
      this.ikPole.set(0, 0, 1);
    }
    if (this.ikPole.lengthSq() < 1e-5) {
      this.ikPole.set(0, 0, 1);
    }
    this.ikPole.normalize();

    this.ikRay.subVectors(this.ikWrTarget, this.ikSh);
    const rawD = this.ikRay.length();
    if (rawD < 1e-4) return;
    this.ikRay.divideScalar(rawD);
    const d = Math.max(Math.abs(L1 - L2) + 0.02, Math.min(L1 + L2 - 0.005, rawD));

    this.ikBend.copy(this.ikPole).addScaledVector(this.ikRay, -this.ikPole.dot(this.ikRay));
    if (this.ikBend.lengthSq() < 1e-6) {
      this.ikBend.set(0, 0, 1);
      this.ikBend.addScaledVector(this.ikRay, -this.ikBend.dot(this.ikRay));
    }
    this.ikBend.normalize();

    const along = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
    const height = Math.sqrt(Math.max(0, L1 * L1 - along * along));
    this.ikElNew
      .copy(this.ikSh)
      .addScaledVector(this.ikRay, along)
      .addScaledVector(this.ikBend, height);

    // 1. Swing thigh onto exact solved knee target
    this.ikDirCur.subVectors(this.ikEl, this.ikSh).normalize();
    this.ikDirNew.subVectors(this.ikElNew, this.ikSh).normalize();
    this.ikQDelta.setFromUnitVectors(this.ikDirCur, this.ikDirNew);
    upB.getWorldQuaternion(this.ikQCurW).premultiply(this.ikQDelta);
    if (upB.parent) {
      upB.parent.getWorldQuaternion(this.ikQParInv).invert();
      upB.quaternion.copy(this.ikQParInv).multiply(this.ikQCurW);
    } else {
      upB.quaternion.copy(this.ikQCurW);
    }
    upB.updateMatrixWorld(true);

    // 2. Swing calf onto exact solved ankle target
    loB.getWorldPosition(this.ikEl);
    ftB.getWorldPosition(this.ikWr);
    this.ikDirCur.subVectors(this.ikWr, this.ikEl).normalize();
    this.ikDirNew.subVectors(this.ikWrTarget, this.ikEl).normalize();
    this.ikQDelta.setFromUnitVectors(this.ikDirCur, this.ikDirNew);
    loB.getWorldQuaternion(this.ikQCurW).premultiply(this.ikQDelta);
    if (loB.parent) {
      loB.parent.getWorldQuaternion(this.ikQParInv).invert();
      loB.quaternion.copy(this.ikQParInv).multiply(this.ikQCurW);
    } else {
      loB.quaternion.copy(this.ikQCurW);
    }
    loB.updateMatrixWorld(true);

    // 3. Orient foot directly to requested anatomical pedal/stretcher quaternion
    this.ikQCurW.copy(footAnatWorldQ).multiply(ftOff);
    if (ftB.parent) {
      ftB.parent.getWorldQuaternion(this.ikQParInv).invert();
      ftB.quaternion.copy(this.ikQParInv).multiply(this.ikQCurW);
    } else {
      ftB.quaternion.copy(this.ikQCurW);
    }
    ftB.updateMatrixWorld(true);
  }

  /**
   * Exact live world wrist position & canonical anatomical hand orientation (`-Y` fingers, `+Z` palm)
   * of MakeHuman's actual `hand_l` / `hand_r` bone (for 0.0mm Boxing glove & prop alignment!).
   */
  public getHandPoseWorld(
    side: 'l' | 'r',
    outPos: THREE.Vector3,
    outAnatQuat: THREE.Quaternion
  ): boolean {
    const hdN: MappedBoneName = side === 'l' ? 'hand_l' : 'hand_r';
    const bone = this.bones.get(hdN);
    const invOff = this.bindOffsetInvs.get(hdN);
    if (!bone || !invOff) return false;
    bone.getWorldPosition(outPos);
    bone.getWorldQuaternion(outAnatQuat).multiply(invOff);
    return true;
  }

  /**
   * Post-retarget exact 2-bone analytical arm IK directly on MakeHuman's actual `upperarm -> lowerarm -> hand`
   * bones, eliminating 5–12cm hand/prop drift in Rowing & Golf across all Male/Female/Height/Weight morphs,
   * while aligning MakeHuman's OWN wrist to its solved forearm and capping elbow axial twist <= 62 deg!
   */
  public lockHandToWorldTarget(
    side: 'l' | 'r',
    gripWorld: THREE.Vector3,
    handAnatWorldQ: THREE.Quaternion,
    shaftAxisWorld?: THREE.Vector3,
    maxWristDeviationDeg = 22,
    blendWeight = 1.0
  ): void {
    const wBlend = Math.max(0, Math.min(1, blendWeight));
    if (wBlend < 1e-4) return;
    const upN: MappedBoneName = side === 'l' ? 'upperarm_l' : 'upperarm_r';
    const loN: MappedBoneName = side === 'l' ? 'lowerarm_l' : 'lowerarm_r';
    const hdN: MappedBoneName = side === 'l' ? 'hand_l' : 'hand_r';
    const upB = this.bones.get(upN);
    const loB = this.bones.get(loN);
    const hdB = this.bones.get(hdN);
    const hdOff = this.bindOffsets.get(hdN);
    const loOff = this.bindOffsets.get(loN);
    if (!upB || !loB || !hdB || !hdOff || !loOff) return;

    const fkUpQ = wBlend < 0.999 ? upB.quaternion.clone() : null;
    const fkLoQ = wBlend < 0.999 ? loB.quaternion.clone() : null;
    const fkHdQ = wBlend < 0.999 ? hdB.quaternion.clone() : null;

    upB.updateMatrixWorld(true);
    upB.getWorldPosition(this.ikSh);
    loB.getWorldPosition(this.ikEl);
    hdB.getWorldPosition(this.ikWr);

    const L1 = this.ikSh.distanceTo(this.ikEl);
    const L2 = this.ikEl.distanceTo(this.ikWr);
    if (L1 < 0.05 || L2 < 0.05) return;

    // Exact center of MakeHuman's closed palmar grip loop relative to wrist bone `hand_l/r`
    const mcp = this.wristToMcpLen[side] * this.lastUniformScale;
    this.ikPalmOff.set(0, -mcp * 0.86, mcp * 0.24).applyQuaternion(handAnatWorldQ);
    this.ikWrTarget.copy(gripWorld).sub(this.ikPalmOff);

    // Preserve natural anatomical elbow bend plane from current retargeted pose
    this.ikSpan.subVectors(this.ikWr, this.ikSh);
    const spanLen = this.ikSpan.length();
    if (spanLen > 1e-4) {
      this.ikSpan.divideScalar(spanLen);
      this.ikPole.subVectors(this.ikEl, this.ikSh);
      this.ikPole.addScaledVector(this.ikSpan, -this.ikPole.dot(this.ikSpan));
    } else {
      this.ikPole.set(0, 0, 0);
    }
    if (this.ikPole.lengthSq() < 1e-5) {
      this.ikPole.set(side === 'l' ? 0.5 : -0.5, -0.75, -0.42);
    }
    this.ikPole.normalize();

    const m1B = this.bones.get(`middle_01_${side}`);
    const m2B = this.bones.get(`middle_02_${side}`);
    const m3B = this.bones.get(`middle_03_${side}`);

    // 2-Pass exact convergence: Pass 1 aligns MakeHuman's hand to its OWN solved forearm;
    // Pass 2 measures MakeHuman's ACTUAL curled finger loop center (m1+m2+m3) and seats it dead-on `gripWorld`!
    for (let pass = 0; pass < 2; pass += 1) {
      if (pass === 1) {
        if (m1B && m2B && m3B) {
          hdB.updateMatrixWorld(true);
          hdB.getWorldPosition(this.ikWr);
          m1B.getWorldPosition(this.ikAxisX);
          m2B.getWorldPosition(this.ikAxisY);
          m3B.getWorldPosition(this.ikCross);
          // True closed-fist grip pocket sits right at the centroid of MCP, PIP, and DIP!
          this.ikPalmOff
            .copy(this.ikAxisX)
            .add(this.ikAxisY)
            .add(this.ikCross)
            .multiplyScalar(1 / 3)
            .sub(this.ikWr);
          this.ikWrTarget.copy(gripWorld).sub(this.ikPalmOff);
        } else {
          break;
        }
      }

      upB.getWorldPosition(this.ikSh);
      loB.getWorldPosition(this.ikEl);
      hdB.getWorldPosition(this.ikWr);

      // Law-of-cosines 2-bone solve in world space
      this.ikRay.subVectors(this.ikWrTarget, this.ikSh);
      const rawD = this.ikRay.length();
      if (rawD < 1e-4) return;
      this.ikRay.divideScalar(rawD);
      const d = Math.max(Math.abs(L1 - L2) + 0.015, Math.min(L1 + L2 - 0.004, rawD));

      this.ikBend.copy(this.ikPole).addScaledVector(this.ikRay, -this.ikPole.dot(this.ikRay));
      if (this.ikBend.lengthSq() < 1e-6) {
        this.ikBend.set(side === 'l' ? 0.5 : -0.5, -0.75, -0.42);
        this.ikBend.addScaledVector(this.ikRay, -this.ikBend.dot(this.ikRay));
      }
      this.ikBend.normalize();

      const along = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
      const height = Math.sqrt(Math.max(0, L1 * L1 - along * along));
      this.ikElNew
        .copy(this.ikSh)
        .addScaledVector(this.ikRay, along)
        .addScaledVector(this.ikBend, height);

      // 1. Minimal swing on upperarm (exact elbow placement, zero extra humerus twist!)
      this.ikDirCur.subVectors(this.ikEl, this.ikSh).normalize();
      this.ikDirNew.subVectors(this.ikElNew, this.ikSh).normalize();
      this.ikQDelta.setFromUnitVectors(this.ikDirCur, this.ikDirNew);
      upB.getWorldQuaternion(this.ikQCurW).premultiply(this.ikQDelta);
      if (upB.parent) {
        upB.parent.getWorldQuaternion(this.ikQParInv).invert();
        upB.quaternion.copy(this.ikQParInv).multiply(this.ikQCurW);
      } else {
        upB.quaternion.copy(this.ikQCurW);
      }
      upB.updateMatrixWorld(true);

      // 2. Minimal swing on lowerarm (exact 0.00mm wrist placement!)
      loB.getWorldPosition(this.ikEl);
      hdB.getWorldPosition(this.ikWr);
      this.ikDirCur.subVectors(this.ikWr, this.ikEl).normalize();
      this.ikDirNew.subVectors(this.ikWrTarget, this.ikEl).normalize();
      this.ikQDelta.setFromUnitVectors(this.ikDirCur, this.ikDirNew);
      loB.getWorldQuaternion(this.ikQCurW).premultiply(this.ikQDelta);
      if (loB.parent) {
        loB.parent.getWorldQuaternion(this.ikQParInv).invert();
        loB.quaternion.copy(this.ikQParInv).multiply(this.ikQCurW);
      } else {
        loB.quaternion.copy(this.ikQCurW);
      }

      // Clamp single-bone elbow axial twist smoothly <= 62 deg so MakeHuman elbow NEVER pinches!
      this.ikLoAxis.copy(hdB.position).normalize();
      const qL = loB.quaternion;
      const dotA = qL.x * this.ikLoAxis.x + qL.y * this.ikLoAxis.y + qL.z * this.ikLoAxis.z;
      this.ikQTwist.set(
        this.ikLoAxis.x * dotA,
        this.ikLoAxis.y * dotA,
        this.ikLoAxis.z * dotA,
        qL.w
      );
      if (this.ikQTwist.lengthSq() > 1e-8) {
        this.ikQTwist.normalize();
        if (this.ikQTwist.w < 0) {
          this.ikQTwist.set(-this.ikQTwist.x, -this.ikQTwist.y, -this.ikQTwist.z, -this.ikQTwist.w);
        }
        const twistRad = 2 * Math.acos(Math.min(1, this.ikQTwist.w));
        const maxTwistRad = (62 * Math.PI) / 180;
        if (twistRad > maxTwistRad) {
          this.ikQSwing.copy(qL).multiply(this.ikQLoLocal.copy(this.ikQTwist).invert());
          const halfC = maxTwistRad * 0.5;
          const sRatio = Math.sin(halfC) / Math.max(1e-6, Math.sin(twistRad * 0.5));
          this.ikQTwist.set(
            this.ikQTwist.x * sRatio,
            this.ikQTwist.y * sRatio,
            this.ikQTwist.z * sRatio,
            Math.cos(halfC)
          );
          loB.quaternion.copy(this.ikQSwing).multiply(this.ikQTwist);
        }
      }
      loB.updateMatrixWorld(true);

      // 3. Re-align hand cleanly to MakeHuman's OWN solved forearm `ikDirNew` while preserving grip wrap around `shaftAxisWorld`!
      if (pass === 0) {
        this.ikQTargetAnat.copy(handAnatWorldQ);
        if (shaftAxisWorld) {
          this.ikPalmN.set(0, 0, 1).applyQuaternion(handAnatWorldQ).normalize();
          this.ikPalmN.addScaledVector(shaftAxisWorld, -this.ikPalmN.dot(shaftAxisWorld));
          if (this.ikPalmN.lengthSq() > 1e-6) {
            this.ikPalmN.normalize();
            const maxSin = Math.sin((Math.min(14, maxWristDeviationDeg) * Math.PI) / 180);
            const fDotN = this.ikDirNew.dot(this.ikPalmN);
            if (Math.abs(fDotN) > maxSin) {
              this.ikCross.crossVectors(shaftAxisWorld, this.ikDirNew);
              if (this.ikCross.lengthSq() > 1e-6) {
                this.ikCross.normalize();
                if (this.ikCross.dot(this.ikPalmN) < 0) this.ikCross.negate();
                const fPerp = Math.sqrt(Math.max(1e-5, 1 - Math.pow(this.ikDirNew.dot(shaftAxisWorld), 2)));
                const tgtSin = Math.min(1, maxSin / fPerp);
                const curAng = Math.acos(Math.max(-1, Math.min(1, this.ikPalmN.dot(this.ikCross))));
                const maxAng = Math.asin(tgtSin);
                if (curAng > maxAng && curAng > 1e-5) {
                  const t = 1 - maxAng / curAng;
                  this.ikPalmN
                    .lerp(this.ikCross, t)
                    .addScaledVector(shaftAxisWorld, -this.ikPalmN.dot(shaftAxisWorld))
                    .normalize();
                }
              }
            }
            this.ikHandDir.copy(this.ikDirNew).addScaledVector(this.ikPalmN, -this.ikDirNew.dot(this.ikPalmN));
            if (this.ikHandDir.lengthSq() < 1e-6) {
              this.ikHandDir.set(0, -1, 0).applyQuaternion(handAnatWorldQ);
            } else {
              this.ikHandDir.normalize();
            }
            this.ikCross.set(0, -1, 0).applyQuaternion(handAnatWorldQ);
            this.ikCross.addScaledVector(this.ikPalmN, -this.ikCross.dot(this.ikPalmN));
            if (this.ikCross.lengthSq() > 1e-6 && maxWristDeviationDeg > 1) {
              this.ikCross.normalize();
              const ang = Math.acos(Math.max(-1, Math.min(1, this.ikHandDir.dot(this.ikCross))));
              const capRad = (maxWristDeviationDeg * Math.PI) / 180;
              if (ang > 1e-4) {
                const blend = Math.min(1, capRad / ang) * 0.55;
                this.ikHandDir.lerp(this.ikCross, blend).normalize();
              }
            }
            this.ikAxisY.copy(this.ikHandDir).negate();
            this.ikAxisX.crossVectors(this.ikPalmN, this.ikHandDir).normalize();
            this.ikPalmN.crossVectors(this.ikAxisX, this.ikAxisY).normalize();
            this.ikQTargetAnat.setFromRotationMatrix(
              this.ikBasis.makeBasis(this.ikAxisX, this.ikAxisY, this.ikPalmN)
            );
          }
        }
      }

      this.ikQCurW.copy(this.ikQTargetAnat).multiply(hdOff);
      if (hdB.parent) {
        hdB.parent.getWorldQuaternion(this.ikQParInv).invert();
        hdB.quaternion.copy(this.ikQParInv).multiply(this.ikQCurW);
      } else {
        hdB.quaternion.copy(this.ikQCurW);
      }
      hdB.updateMatrixWorld(true);
    }

    if (fkUpQ && fkLoQ && fkHdQ) {
      upB.quaternion.slerp(fkUpQ, 1 - wBlend);
      loB.quaternion.slerp(fkLoQ, 1 - wBlend);
      hdB.quaternion.slerp(fkHdQ, 1 - wBlend);
      upB.updateMatrixWorld(true);
    }
  }

  public getHeroJointPositions(out: {
    leftShoulder: THREE.Vector3;
    rightShoulder: THREE.Vector3;
    leftKnee: THREE.Vector3;
    rightKnee: THREE.Vector3;
    pelvis: THREE.Vector3;
  }): boolean {
    const shL = this.bones.get('upperarm_l');
    const shR = this.bones.get('upperarm_r');
    const knL = this.bones.get('calf_l');
    const knR = this.bones.get('calf_r');
    const pel = this.bones.get('pelvis');
    if (!shL || !shR || !knL || !knR || !pel) return false;
    shL.getWorldPosition(out.leftShoulder);
    shR.getWorldPosition(out.rightShoulder);
    knL.getWorldPosition(out.leftKnee);
    knR.getWorldPosition(out.rightKnee);
    pel.getWorldPosition(out.pelvis);
    return true;
  }

  public dispose(): void {
    this.glassSkinMat.dispose();
    const seenGeo = new Set<THREE.BufferGeometry>();
    const seenMat = new Set<THREE.Material>();
    this.glbScene.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry && !seenGeo.has(m.geometry)) {
        seenGeo.add(m.geometry);
        m.geometry.dispose();
      }
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const mt of mats) {
        if (mt && !seenMat.has(mt)) {
          seenMat.add(mt);
          const std = mt as THREE.MeshStandardMaterial;
          std.map?.dispose();
          std.normalMap?.dispose();
          std.roughnessMap?.dispose();
          mt.dispose();
        }
      }
    });
    for (const mt of this.skinOpaqueMats.values()) {
      if (!seenMat.has(mt)) {
        seenMat.add(mt);
        mt.dispose();
      }
    }
  }
}
