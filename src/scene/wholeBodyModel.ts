import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadPctToRgb } from '../biomechanics/loadScale.ts';
import {
  evaluateSportPose,
  SPORT_CONFIGS,
  sampleBoxingGuardTrack,
  sampleBreaststrokeAnkle,
  sampleBreaststrokePalmTarget,
  sampleCrawlIkTrack,
  sampleCrawlPalmTarget,
  sampleGolfTrack,
} from '../biomechanics/sports.ts';
import type {
  BodyLayerMode,
  DerivedAnthropometry,
  JointId,
  JointSide,
  SportFrameMetrics,
  SportId,
  SportPoseAngles,
} from '../biomechanics/types.ts';
import {
  createFusiformMuscleGeometry,
  createLoftedGeometry,
  createSculptedLongBone,
  type LoftSample,
} from './anatomyGeo.ts';
import { AnatomyBodyRig } from './anatomyBodyRig.ts';
import { HumanSkinRig, type ProceduralSourcePivots } from './humanSkinRig.ts';
import type { ProceduralTextureSet } from './textures.ts';

interface TriLayerJointIndicator {
  jointId: JointId;
  side: JointSide;
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
  coreMat: THREE.MeshPhysicalMaterial;
  ringMat: THREE.MeshBasicMaterial;
  haloMat: THREE.SpriteMaterial;
  haloSprite: THREE.Sprite;
}

interface MuscleGroupRef {
  meshes: THREE.Mesh[];
  baseScale: THREE.Vector3[];
  material: THREE.MeshPhysicalMaterial;
}

export interface HeroJointWorldPositions {
  leftShoulder: THREE.Vector3;
  rightShoulder: THREE.Vector3;
  leftKnee: THREE.Vector3;
  rightKnee: THREE.Vector3;
  pelvis: THREE.Vector3;
}

export interface WholeBodyRig {
  root: THREE.Group;
  pickables: THREE.Object3D[];
  attachHumanGlb: (gltf: GLTF) => void;
  attachFemaleGlb: (gltf: GLTF) => void;
  attachSkeletonGlb: (gltf: GLTF) => void;
  attachMusclesGlb: (gltf: GLTF) => void;
  getHeroJointWorldPositions: (out: HeroJointWorldPositions) => void;
  update: (
    metrics: SportFrameMetrics,
    derived: DerivedAnthropometry,
    selectedJoint: { id: JointId; side: JointSide } | null,
    bodyLayer?: BodyLayerMode
  ) => void;
  dispose: () => void;
}

function makeCurveTube(
  points: [number, number, number][],
  radius: number,
  tubularSegs: number,
  radialSegs: number,
  closed = false
): THREE.TubeGeometry {
  const vecs = points.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(vecs, closed), tubularSegs, radius, radialSegs, closed);
}

function srgbToLinear(c: number): number {
  const clamped = Math.max(0, Math.min(1, c));
  return clamped <= 0.04045 ? clamped / 12.92 : Math.pow((clamped + 0.055) / 1.055, 2.4);
}

/**
 * Shared parametric surface of a classical athletic human head:
 * - Eye line at t = 0.50 (y = 0.200), brow at t = 0.60, straight Grecian nose tip at t = 0.382,
 *   sculpted Cupid's bow lips at t = 0.246, crisp athletic chin at t = 0.125 with flat submental jaw.
 */
function sampleHumanHeadSurface(
  t: number,
  theta: number,
  offset: number,
  out: THREE.Vector3
): void {
  const phi = t * Math.PI; // 0 = chin/throat base, PI = cranial crown
  const sinP = Math.sin(phi);
  const cosP = Math.cos(phi);
  // Strictly monotonic vertical profile (zero bottom-pole pinch or dimple!)
  const y = 0.204 - cosP * 0.106; // 0.098 .. 0.310

  // Realistic athletic adult cranial-to-mandible profile (defined jawline, never pointed V-chin)
  const jawTaper =
    t < 0.38
      ? 0.56 + 0.44 * Math.pow(t / 0.38, 0.68)
      : 1.0 + 0.075 * Math.sin(((t - 0.38) / 0.62) * Math.PI);
  const rxBase = Math.max(0.0005, 0.074 * sinP * jawTaper);
  const rzBase = Math.max(
    0.0005,
    0.090 *
      sinP *
      (t < 0.36
        ? 0.76 + 0.24 * Math.pow(t / 0.36, 0.78)
        : 1.0 + 0.04 * Math.sin((t - 0.36) * Math.PI))
  );

  const c = Math.cos(theta); // +X left, -X right
  const s = Math.sin(theta); // +Z face front, -Z occiput back
  const absC = Math.abs(c);

  let rx = rxBase;
  let rz = rzBase;

  if (s > 0) {
    const front = s;
    const front2 = s * s;

    // Prominent athletic cheekbones (zygomatic arches) + subtle temple & sub-malar sculpting
    const cheekZone = Math.exp(-Math.pow((t - 0.415) / 0.068, 2));
    const templeHollow = Math.exp(-Math.pow((t - 0.61) / 0.085, 2)) * Math.exp(-Math.pow((absC - 0.86) / 0.16, 2));
    const subMalarHollow = Math.exp(-Math.pow((t - 0.27) / 0.065, 2)) * Math.exp(-Math.pow((absC - 0.62) / 0.18, 2));
    const jawAngle = Math.exp(-Math.pow((t - 0.22) / 0.062, 2)) * Math.exp(-Math.pow((absC - 0.80) / 0.16, 2));

    rx +=
      Math.exp(-Math.pow((absC - 0.62) / 0.20, 2)) * cheekZone * 0.009 +
      jawAngle * 0.0055 -
      templeHollow * 0.0045 -
      subMalarHollow * 0.0045;

    // Supraorbital brow ridge + subtle nasion dip between eyes
    const browZone = Math.exp(-Math.pow((t - 0.595) / 0.044, 2));
    const browArch = Math.exp(-Math.pow((absC - 0.36) / 0.26, 2)) * browZone * 0.0105 * front2;
    const nasionDip = Math.exp(-Math.pow((t - 0.535) / 0.025, 2)) * Math.exp(-Math.pow(c / 0.13, 2)) * 0.0045 * front;

    // Smooth recessed orbital eye hollows
    const eyeZone = Math.exp(-Math.pow((t - 0.498) / 0.056, 2));
    const orbitRecess = Math.exp(-Math.pow((absC - 0.385) / 0.148, 2)) * eyeZone * 0.0175 * front;

    // Classical straight athletic human nose: straight triangular ramp from nasion (0.53) -> crisp tip (0.382) -> clean underside cut (0.338)
    let noseProfile = 0;
    if (t >= 0.382 && t <= 0.535) {
      const u = (0.535 - t) / (0.535 - 0.382); // 0 at bridge -> 1 at nose tip
      noseProfile = (0.002 + 0.0225 * Math.pow(u, 0.92)) * Math.exp(-Math.pow(c / 0.098, 2));
    } else if (t >= 0.335 && t < 0.382) {
      const u = (t - 0.335) / (0.382 - 0.335); // 0 at subnasale -> 1 at nose tip
      noseProfile = 0.0245 * Math.pow(u, 0.72) * Math.exp(-Math.pow(c / 0.102, 2));
    }
    const noseWings = Math.exp(-Math.pow((t - 0.366) / 0.022, 2)) * Math.exp(-Math.pow((absC - 0.132) / 0.060, 2)) * 0.0085;
    const subnasaleStep = Math.exp(-Math.pow((t - 0.326) / 0.018, 2)) * Math.exp(-Math.pow(c / 0.15, 2)) * 0.0042;

    // Sculpted human lips (Cupid's bow upper lip, crisp parting crease, full lower lip) + philtrum
    const mouthWidth = Math.exp(-Math.pow(c / 0.255, 2));
    const cupidDip = 1 - 0.20 * Math.exp(-Math.pow(c / 0.052, 2));
    const upperLip = Math.exp(-Math.pow((t - 0.268) / 0.018, 2)) * mouthWidth * cupidDip * 0.0135;
    const lipPart = Math.exp(-Math.pow((t - 0.246) / 0.009, 2)) * mouthWidth * 0.0068;
    const lowerLip = Math.exp(-Math.pow((t - 0.220) / 0.020, 2)) * Math.exp(-Math.pow(c / 0.225, 2)) * 0.0130;
    const philtrum = Math.exp(-Math.pow((t - 0.298) / 0.024, 2)) * Math.exp(-Math.pow(c / 0.048, 2)) * 0.0030;

    // Mentolabial crease, forward athletic chin & clean submental cut back into throat
    const chinCleft = Math.exp(-Math.pow((t - 0.175) / 0.022, 2)) * Math.exp(-Math.pow(c / 0.24, 2)) * 0.0055;
    const chinPush = Math.exp(-Math.pow((t - 0.126) / 0.036, 2)) * Math.exp(-Math.pow(c / 0.24, 2)) * 0.0145 * front;
    const submentalCut = t < 0.115 ? Math.pow(1 - t / 0.115, 1.35) * 0.56 : 0;

    // Subtle maxilla/cheek forward fullness framing nose & mouth
    const cheekForward = cheekZone * Math.exp(-Math.pow((absC - 0.44) / 0.24, 2)) * 0.0060 * front;

    rz = Math.max(
      0.0005,
      (rzBase +
        browArch +
        noseProfile +
        noseWings +
        cheekForward +
        upperLip +
        lowerLip +
        chinPush -
        nasionDip -
        orbitRecess -
        subnasaleStep -
        philtrum -
        lipPart -
        chinCleft) *
        (1 - submentalCut)
    );
  } else {
    // Classic rounded human occiput & clean sub-occipital curve into the nape of the neck
    const occiputFull = Math.exp(-Math.pow((t - 0.58) / 0.22, 2)) * 0.008;
    const napeCut = t < 0.34 ? Math.pow(1 - t / 0.34, 1.3) * 0.48 : 0;
    rz = Math.max(0.0005, (rzBase + occiputFull) * (1 - napeCut));
  }

  const zCenter = s > 0 ? 0.007 * sinP : 0.0;
  const x = c * rx;
  const z = s * rz + zCenter;
  if (offset === 0) {
    out.set(x, y, z);
    return;
  }
  // Outward radial normal relative to cranial center (0, 0.205, 0)
  const nx = x;
  const ny = y - 0.205;
  const nz = z;
  const len = Math.hypot(nx, ny, nz) || 1;
  out.set(x + (nx / len) * offset, y + (ny / len) * offset, z + (nz / len) * offset);
}

/**
 * High-resolution sculpted classical human head with true sRGB->Linear warm human skin shading
 * (soft orbital AO, subtle rosy cheek warmth, defined terracotta-rose lips, nostril shadows & jawline depth).
 */
function createSculptedHumanHeadGeometry(): THREE.BufferGeometry {
  const slices: LoftSample[] = [];
  const rings = 52;
  const radialSegs = 60;
  for (let i = 0; i <= rings; i += 1) {
    const t = i / rings;
    slices.push({
      v: t,
      point: (theta, out) => sampleHumanHeadSurface(t, theta, 0, out),
    });
  }
  const geo = createLoftedGeometry(slices, radialSegs, true, true);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = Math.max(0, Math.min(1, (y - 0.095) / 0.217));
    const absX = Math.abs(x);
    const isFront = z > 0.012;

    // Warm natural sculptural human skin tone in sRGB (#dfb497), converted accurately to Linear below!
    let r = 0.875;
    let g = 0.706;
    let b = 0.592;

    if (isFront) {
      // Soft realistic orbital AO shading around eye hollows & under brow arch
      const eyeAo =
        Math.exp(-Math.pow((absX - 0.029) / 0.018, 2)) *
        Math.exp(-Math.pow((y - 0.203) / 0.016, 2));
      // Subtle warm shadow beneath nose tip & sculpted nostril openings
      const underNoseAo =
        Math.exp(-Math.pow(absX / 0.015, 2)) *
        Math.exp(-Math.pow((y - 0.146) / 0.0085, 2));
      const nostrilAo =
        Math.exp(-Math.pow((absX - 0.0075) / 0.0042, 2)) *
        Math.exp(-Math.pow((y - 0.148) / 0.0042, 2));
      // Warm sculpted lips (vermilion terracotta-rose tint + crisp mouth parting line)
      const upperLipMask =
        Math.exp(-Math.pow(absX / 0.022, 2)) *
        Math.exp(-Math.pow((y - 0.1265) / 0.0052, 2));
      const lowerLipMask =
        Math.exp(-Math.pow(absX / 0.020, 2)) *
        Math.exp(-Math.pow((y - 0.1145) / 0.0058, 2));
      const lipMask = Math.min(1, upperLipMask + lowerLipMask);
      const mouthCrease =
        Math.exp(-Math.pow(absX / 0.023, 2)) *
        Math.exp(-Math.pow((y - 0.1205) / 0.0028, 2));
      // Subtle under-chin & jawline contour shading
      const jawShadow = y < 0.114 ? Math.min(1, (0.114 - y) / 0.022) * 0.22 : 0;
      const chinHollow =
        Math.exp(-Math.pow(absX / 0.020, 2)) *
        Math.exp(-Math.pow((y - 0.106) / 0.006, 2)) *
        0.07;
      // Healthy rosy subsurface cheek warmth & nose bridge/forehead highlight
      const cheekWarmth =
        Math.exp(-Math.pow((absX - 0.042) / 0.019, 2)) *
        Math.exp(-Math.pow((y - 0.174) / 0.018, 2));
      const noseBridgeHi =
        Math.exp(-Math.pow(absX / 0.007, 2)) *
        Math.exp(-Math.pow((y - 0.172) / 0.022, 2)) *
        0.035;

      const ao = eyeAo * 0.14 + underNoseAo * 0.13 + nostrilAo * 0.34 + jawShadow + chinHollow;
      r = r * (1 - ao) + cheekWarmth * 0.035 + noseBridgeHi;
      g = g * (1 - ao * 1.08) - cheekWarmth * 0.015 + noseBridgeHi * 0.8;
      b = b * (1 - ao * 1.12) - cheekWarmth * 0.022 + noseBridgeHi * 0.6;

      // Blend vermilion lip color (#b66d5e) cleanly over skin
      r = r * (1 - lipMask * 0.55) + 0.715 * (lipMask * 0.55);
      g = g * (1 - lipMask * 0.62) + 0.425 * (lipMask * 0.62);
      b = b * (1 - lipMask * 0.62) + 0.370 * (lipMask * 0.62);

      // Crisp dark-warm lip parting crease
      r *= 1 - mouthCrease * 0.36;
      g *= 1 - mouthCrease * 0.44;
      b *= 1 - mouthCrease * 0.44;
    } else {
      // Soft warm shadow along occipital nape behind ears
      const napeAo = t < 0.36 ? (1 - t / 0.36) * 0.18 : 0;
      r *= 1 - napeAo;
      g *= 1 - napeAo * 1.05;
      b *= 1 - napeAo * 1.08;
    }

    colors[i * 3] = srgbToLinear(r);
    colors[i * 3 + 1] = srgbToLinear(g);
    colors[i * 3 + 2] = srgbToLinear(b);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/**
 * Modern sculpted athletic short haircut with natural temple hairline, subtle swept front crown volume,
 * tapered fade sides, sideburns, and organic longitudinal strand contour ridges.
 */
function createAthleticHairGeometry(): THREE.BufferGeometry {
  const rows = 24;
  const cols = 52;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const pt = new THREE.Vector3();

  for (let r = 0; r <= rows; r += 1) {
    const v = r / rows; // 0 = hairline border, 1 = cranial crown
    for (let c = 0; c <= cols; c += 1) {
      const u = c / cols;
      const theta = u * Math.PI * 2;
      const s = Math.sin(theta); // +1 front forehead, -1 back occiput
      const absC = Math.abs(Math.cos(theta));

      // Natural athletic hairline: gentle brow curve, recessed temple corners, tapered sideburns, clean nape
      const frontWeight = Math.max(0, s);
      const backWeight = Math.max(0, -s);
      const templeRecess =
        frontWeight * Math.exp(-Math.pow((absC - 0.56) / 0.18, 2)) * 0.055;
      const sideburnDip =
        Math.exp(-Math.pow((absC - 0.94) / 0.12, 2)) * (s > -0.15 ? 0.075 : 0.03);
      const tStart =
        0.57 + frontWeight * 0.165 + templeRecess - backWeight * 0.21 - sideburnDip;
      const t = tStart + v * (0.996 - tStart);

      // Modern athletic volume: fuller slightly-swept front/top crown (11mm) tapering cleanly along sides/nape (4mm)
      const edgeTaper = v < 0.14 ? v / 0.14 : 1.0;
      const topBias = Math.pow(v, 0.65);
      const frontQuiff = frontWeight * Math.sin(v * Math.PI) * 0.0055 * Math.exp(-Math.pow(absC / 0.62, 2));
      const baseVol = 0.0038 + 0.0062 * topBias + frontQuiff;
      const strandWave =
        (Math.sin(theta * 22 + v * 4.5) * 0.0009 + Math.cos(theta * 35 - v * 3.0) * 0.0005) *
        Math.sin(v * Math.PI);
      const offset = 0.0012 + (baseVol + strandWave) * edgeTaper;

      sampleHumanHeadSurface(t, theta, offset, pt);
      positions.push(pt.x, pt.y, pt.z);
      uvs.push(u * 4, v * 2);
    }
  }

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const a = r * (cols + 1) + c;
      const b = (r + 1) * (cols + 1) + c;
      const d = r * (cols + 1) + (c + 1);
      const e = (r + 1) * (cols + 1) + (c + 1);
      indices.push(a, b, d);
      indices.push(b, e, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Procedural bright neutral-grayscale hair strand texture tinted cleanly by hairMat.color
 * (enables realistic chestnut-to-silver-white hair graying across ages 14..85!).
 */
function createAthleticHairTexture(): THREE.Texture {
  if (typeof document === 'undefined') {
    const tex = new THREE.DataTexture(new Uint8Array([208, 208, 208, 255]), 1, 1);
    tex.needsUpdate = true;
    return tex;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#c4c4c4';
  ctx.fillRect(0, 0, 256, 256);

  // Fine multi-tone neutral hair strands flowing toward the crown
  for (let i = 0; i < 650; i += 1) {
    const x = (i * 37) % 256;
    const tone = i % 3 === 0 ? '#ededed' : i % 3 === 1 ? '#d4d4d4' : '#949494';
    ctx.strokeStyle = tone;
    ctx.lineWidth = i % 4 === 0 ? 1.6 : 1.0;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + 4, 85, x - 4, 170, x + 2, 256);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural carbon-fiber perforated Padel racket face texture (matte 3K weave + aerodynamic hole grid + cyan pro graphics).
 */
function createPadelFaceTexture(): THREE.Texture {
  if (typeof document === 'undefined') {
    const tex = new THREE.DataTexture(new Uint8Array([25, 32, 42, 255]), 1, 1);
    tex.needsUpdate = true;
    return tex;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#18202c';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle diagonal 3K carbon fiber weave
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.10)';
  ctx.lineWidth = 2;
  for (let i = -256; i < 512; i += 8) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 256, 256);
    ctx.stroke();
  }

  // Sporty cyan-lime pro accent chevron
  ctx.strokeStyle = '#06b6d4';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(42, 168);
  ctx.lineTo(128, 92);
  ctx.lineTo(214, 168);
  ctx.stroke();
  ctx.strokeStyle = '#a3e635';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(64, 184);
  ctx.lineTo(128, 126);
  ctx.lineTo(192, 184);
  ctx.stroke();

  // Iconic aerodynamic perforated padel hole grid
  for (let r = 0; r < 7; r += 1) {
    const y = 36 + r * 30;
    const cols = r === 0 || r === 6 ? 4 : r === 1 || r === 5 ? 6 : 7;
    const spacing = 26;
    const xStart = 128 - ((cols - 1) * spacing) / 2;
    for (let c = 0; c < cols; c += 1) {
      const x = xStart + c * spacing;
      ctx.beginPath();
      ctx.arc(x, y, 6.2, 0, Math.PI * 2);
      ctx.fillStyle = '#04070c';
      ctx.fill();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural glossy human iris texture mapped cleanly onto the curved anterior cornea disc
 * (detailed radial slate-blue/hazel fibers, dark limbal ring, crisp pupil & catchlight).
 */
function createHumanEyeTexture(): THREE.Texture {
  if (typeof document === 'undefined') {
    const tex = new THREE.DataTexture(new Uint8Array([60, 95, 120, 255]), 1, 1);
    tex.needsUpdate = true;
    return tex;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);

  // Dark outer limbal ring
  ctx.beginPath();
  ctx.arc(64, 64, 61, 0, Math.PI * 2);
  ctx.fillStyle = '#14202e';
  ctx.fill();

  // Layered natural steel-blue / warm-hazel iris gradient
  const irisGrad = ctx.createRadialGradient(64, 64, 16, 64, 64, 56);
  irisGrad.addColorStop(0, '#5a6f7c');
  irisGrad.addColorStop(0.38, '#3f7293');
  irisGrad.addColorStop(0.82, '#244760');
  irisGrad.addColorStop(1, '#152536');
  ctx.beginPath();
  ctx.arc(64, 64, 56, 0, Math.PI * 2);
  ctx.fillStyle = irisGrad;
  ctx.fill();

  // Fine radial stroma fibers
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.28)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 28; i += 1) {
    const ang = (i / 28) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(64 + Math.cos(ang) * 24, 64 + Math.sin(ang) * 24);
    ctx.lineTo(64 + Math.cos(ang) * 52, 64 + Math.sin(ang) * 52);
    ctx.stroke();
  }

  // Crisp pupil
  ctx.beginPath();
  ctx.arc(64, 64, 24, 0, Math.PI * 2);
  ctx.fillStyle = '#070a10';
  ctx.fill();

  // Subtle upper-left specular studio catchlight
  ctx.beginPath();
  ctx.arc(50, 48, 8.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(78, 76, 3.2, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Sculpted anatomical human ear (outer C-curve helix + inner concha recess + earlobe).
 */
function createHumanEarGeometry(sideSign: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.022);
  shape.bezierCurveTo(0.016, 0.026, 0.022, 0.010, 0.018, -0.008);
  shape.bezierCurveTo(0.015, -0.022, 0.007, -0.027, 0.001, -0.023);
  shape.bezierCurveTo(-0.004, -0.018, -0.005, 0.016, 0, 0.022);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.007,
    bevelEnabled: true,
    bevelThickness: 0.0035,
    bevelSize: 0.003,
    bevelSegments: 2,
    curveSegments: 12,
  });
  geo.translate(0, 0, -0.0035);
  // Orient ear sweeping backward (-Z) with natural 15-deg outward flare (+X), then mirror cleanly for right side (-X)
  geo.rotateY(Math.PI * 0.42);
  if (sideSign < 0) {
    geo.scale(-1, 1, 1);
    // Flip winding after negative X mirror
    const idx = geo.index;
    if (idx) {
      for (let i = 0; i < idx.count; i += 3) {
        const b = idx.getX(i + 1);
        idx.setX(i + 1, idx.getX(i + 2));
        idx.setX(i + 2, b);
      }
    } else {
      const pos = geo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i += 3) {
        const x1 = pos.getX(i + 1), y1 = pos.getY(i + 1), z1 = pos.getZ(i + 1);
        pos.setXYZ(i + 1, pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2));
        pos.setXYZ(i + 2, x1, y1, z1);
      }
    }
    geo.computeVertexNormals();
  }
  return geo;
}

/**
 * Sculpted anatomical iliac wing (ExtrudeGeometry with organic bevels & curvature).
 */
function createIliacWingGeometry(sideSign: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0.02, -0.055);
  shape.bezierCurveTo(0.065, -0.068, 0.105, -0.04, 0.125, 0.005);
  shape.bezierCurveTo(0.142, 0.048, 0.118, 0.078, 0.075, 0.075);
  shape.bezierCurveTo(0.042, 0.072, 0.022, 0.035, 0.018, -0.01);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.007,
    bevelSegments: 3,
    curveSegments: 14,
  });
  geo.translate(0, 0, -0.009);

  // Curve the iliac blade organically forward around the pelvic bowl
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const curl = Math.pow(x / 0.13, 1.55) * 0.075;
    pos.setXYZ(i, x * sideSign, y, z + curl - 0.042);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted anatomical scapula blade with curved contour.
 */
function createScapulaGeometry(sideSign: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0.02, 0.02);
  shape.lineTo(0.115, 0.025);
  shape.bezierCurveTo(0.125, -0.01, 0.095, -0.075, 0.045, -0.125);
  shape.bezierCurveTo(0.022, -0.11, 0.016, -0.04, 0.02, 0.02);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.009,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
  });
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const wrap = Math.pow(x / 0.12, 1.8) * 0.048;
    pos.setXYZ(i, x * sideSign, y, z + wrap - 0.074);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createWholeBodyRig(textures: ProceduralTextureSet): WholeBodyRig {
  const root = new THREE.Group();
  const bodyScaleGroup = new THREE.Group();
  root.add(bodyScaleGroup);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const pickables: THREE.Object3D[] = [];
  const indicators: TriLayerJointIndicator[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // High-realism PBR Anatomical Materials
  const boneMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: textures.boneMap,
      normalMap: textures.boneNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: textures.boneRoughness,
      color: 0xf0e7d6,
      roughness: 0.52,
      metalness: 0.02,
      clearcoat: 0.12,
      clearcoatRoughness: 0.48,
    })
  );

  const cartilageMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: textures.cartilageMap,
      color: 0xcbe3f7,
      roughness: 0.24,
      metalness: 0.04,
      clearcoat: 0.72,
      clearcoatRoughness: 0.2,
    })
  );

  const tendonMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: textures.ligamentMap,
      normalMap: textures.ligamentNormal,
      normalScale: new THREE.Vector2(0.6, 0.6),
      color: 0xe9e3d8,
      roughness: 0.36,
      sheen: 0.5,
      sheenColor: new THREE.Color(0xffffff),
    })
  );

  const fasciaMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: textures.fasciaMap,
      color: 0xe2e8f0,
      roughness: 0.32,
      metalness: 0.04,
      clearcoat: 0.38,
      sheen: 0.45,
      sheenColor: new THREE.Color(0xffffff),
      transparent: true,
      opacity: 0.88,
    })
  );

  const deepCoreMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b131b,
      roughness: 0.68,
      metalness: 0.05,
      transparent: true,
      opacity: 0.62,
    })
  );

  const makeMuscleMat = (opacity = 0.92) =>
    trackMat(
      new THREE.MeshPhysicalMaterial({
        map: textures.muscleMap,
        normalMap: textures.muscleNormal,
        normalScale: new THREE.Vector2(0.9, 0.9),
        color: 0xffffff,
        roughness: 0.42,
        metalness: 0.02,
        clearcoat: 0.20,
        clearcoatRoughness: 0.38,
        sheen: 0.25,
        sheenColor: new THREE.Color(0xffccd5),
        transparent: opacity < 1,
        opacity,
      })
    );

  const torsoMuscleMat = makeMuscleMat(0.78); // Subtle translucency reveals sculpted open ribcage
  const shoulderMuscleMat = makeMuscleMat(0.92);
  const quadMuscleMat = makeMuscleMat(0.93);
  const hamMuscleMat = makeMuscleMat(0.93);
  const calfMuscleMat = makeMuscleMat(0.93);

  const torsoMuscles: MuscleGroupRef = { meshes: [], baseScale: [], material: torsoMuscleMat };
  const shoulderMuscles: MuscleGroupRef = { meshes: [], baseScale: [], material: shoulderMuscleMat };
  const quadMuscles: MuscleGroupRef = { meshes: [], baseScale: [], material: quadMuscleMat };
  const hamMuscles: MuscleGroupRef = { meshes: [], baseScale: [], material: hamMuscleMat };
  const calfMuscles: MuscleGroupRef = { meshes: [], baseScale: [], material: calfMuscleMat };

  const addFusiform = (
    parent: THREE.Object3D,
    pts: [number, number, number][],
    rx: number,
    rz: number,
    groupRef: MuscleGroupRef,
    peakPos = 0.46,
    castShadow = false
  ) => {
    const geo = trackGeo(createFusiformMuscleGeometry(pts, rx, rz, 12, 10, peakPos));
    const mesh = new THREE.Mesh(geo, groupRef.material);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    groupRef.meshes.push(mesh);
    groupRef.baseScale.push(new THREE.Vector3(1, 1, 1));
    return mesh;
  };

  // Clean Clinical Thermal Load Hotspots + Invisible Click Hit-Zones (zero awkward floating hoops!)
  const indicatorCoreGeo = trackGeo(new THREE.SphereGeometry(0.044, 14, 12));
  const indicatorRingGeo = trackGeo(new THREE.TorusGeometry(0.044, 0.0036, 8, 16));

  const createJointIndicator = (
    parent: THREE.Object3D,
    jointId: JointId,
    side: JointSide,
    pos: [number, number, number],
    scale = 1
  ) => {
    const g = new THREE.Group();
    g.position.set(pos[0], pos[1], pos[2]);
    g.scale.setScalar(scale);

    // Invisible raycast hit-sphere (reveals compact cyan focus pin ONLY when clicked/selected)
    const coreMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x22d3ee,
        emissive: 0x22d3ee,
        emissiveIntensity: 1.1,
        roughness: 0.16,
        metalness: 0.1,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        depthTest: false,
      })
    );
    const core = new THREE.Mesh(indicatorCoreGeo, coreMat);
    core.renderOrder = 22;
    core.userData = { pickType: 'joint', jointId, side };
    pickables.push(core);
    g.add(core);

    // Keep ringMesh permanently hidden (eliminates distracting floating circles around joints)
    const ringMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x22c55e,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );
    const ring = new THREE.Mesh(indicatorRingGeo, ringMat);
    ring.visible = false;
    g.add(ring);

    // Soft subdermal thermal stress glow (activates smoothly ONLY on stressed shoulders/knees or selected joint)
    const haloMat = trackMat(
      new THREE.SpriteMaterial({
        map: textures.glowSpriteMap,
        color: 0x22c55e,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
      })
    );
    const haloSprite = new THREE.Sprite(haloMat);
    haloSprite.renderOrder = 18;
    haloSprite.visible = false;
    haloSprite.scale.set(0.14, 0.14, 0.14);
    g.add(haloSprite);

    parent.add(g);
    indicators.push({ jointId, side, group: g, coreMesh: core, ringMesh: ring, coreMat, ringMat, haloMat, haloSprite });
  };

  const sphereGeo = trackGeo(new THREE.SphereGeometry(1, 18, 14));
  const vertebraGeo = trackGeo(new THREE.CylinderGeometry(0.021, 0.023, 0.025, 14));
  const spinousGeo = trackGeo(new THREE.BoxGeometry(0.008, 0.016, 0.026));
  const discGeo = trackGeo(new THREE.CylinderGeometry(0.020, 0.020, 0.0085, 14));

  // =========================================================================
  // 1. SCULPTED PELVIS (Curved Iliac Wings, Sacrum, Pubic Arch, Glutes)
  // =========================================================================
  const pelvisPivot = new THREE.Group();
  pelvisPivot.position.set(0, 0.94, 0);
  bodyScaleGroup.add(pelvisPivot);

  const pelvisMeshGroup = new THREE.Group();
  pelvisPivot.add(pelvisMeshGroup);

  // Sacrum
  const sacrumGeo = trackGeo(
    createSculptedLongBone(0.115, 0.044, 0.022, 0.032, 0.018, 0.012, 0.010, -0.015, 14, 10)
  );
  const sacrum = new THREE.Mesh(sacrumGeo, boneMat);
  sacrum.position.set(0, 0.045, -0.042);
  sacrum.castShadow = true;
  pelvisMeshGroup.add(sacrum);

  // Left & Right sculpted iliac blades + pubic symphysis arch
  for (const s of [-1, 1]) {
    const ilium = new THREE.Mesh(trackGeo(createIliacWingGeometry(s)), boneMat);
    ilium.castShadow = true;
    ilium.receiveShadow = true;
    pelvisMeshGroup.add(ilium);

    const pubicArcGeo = trackGeo(
      makeCurveTube(
        [
          [s * 0.095, -0.046, 0.012],
          [s * 0.068, -0.088, 0.034],
          [s * 0.012, -0.064, 0.056],
        ],
        0.012,
        10,
        8
      )
    );
    pelvisMeshGroup.add(new THREE.Mesh(pubicArcGeo, boneMat));
  }

  // Sculpted Gluteus Maximus & Medius hugged tightly around posterior/lateral pelvis
  for (const s of [-1, 1]) {
    addFusiform(
      pelvisMeshGroup,
      [
        [s * 0.026, 0.022, -0.052],
        [s * 0.072, -0.024, -0.070],
        [s * 0.095, -0.092, -0.026],
      ],
      0.042,
      0.036,
      hamMuscles,
      0.48
    );
    addFusiform(
      pelvisMeshGroup,
      [
        [s * 0.078, 0.048, -0.024],
        [s * 0.105, 0.002, -0.006],
        [s * 0.104, -0.056, 0.002],
      ],
      0.024,
      0.028,
      hamMuscles,
      0.44
    );
  }

  // =========================================================================
  // 2. SPINE, OPEN RIBCAGE (8 PAIRS OF BEVELED RIBS), STERNUM, SCAPULAE, CLAVICLES
  // =========================================================================
  const spinePivot = new THREE.Group();
  spinePivot.position.set(0, 0.055, -0.022);
  pelvisPivot.add(spinePivot);

  createJointIndicator(spinePivot, 'lumbar', 'center', [0, 0.055, 0.01], 1.04);

  // 5 Lumbar vertebrae on spinePivot (lower trunk)
  for (let i = 0; i < 5; i += 1) {
    const y = 0.02 + i * 0.031;
    const zCurve = 0.015;
    const sScale = 1.06 - i * 0.020;

    const v = new THREE.Mesh(vertebraGeo, boneMat);
    v.position.set(0, y, zCurve);
    v.scale.set(sScale, 1, sScale);
    spinePivot.add(v);

    const sp = new THREE.Mesh(spinousGeo, boneMat);
    sp.position.set(0, y - 0.005, zCurve - 0.024);
    sp.rotation.x = 0.35;
    spinePivot.add(sp);

    const d = new THREE.Mesh(discGeo, cartilageMat);
    d.position.set(0, y + 0.015, zCurve);
    d.scale.set(sScale * 0.98, 1, sScale * 0.98);
    spinePivot.add(d);
  }

  // Separate Upper Thorax Pivot for realistic counter-rotation & hip-shoulder separation!
  const thoraxPivot = new THREE.Group();
  thoraxPivot.position.set(0, 0.175, 0.008);
  spinePivot.add(thoraxPivot);

  // 10 Thoracic vertebrae on thoraxPivot
  for (let i = 0; i < 10; i += 1) {
    const y = i * 0.0305;
    const zCurve = Math.sin(((i + 5) / 14) * Math.PI) * -0.022;
    const sScale = 0.96 - i * 0.018;

    const v = new THREE.Mesh(vertebraGeo, boneMat);
    v.position.set(0, y, zCurve);
    v.scale.set(sScale, 1, sScale);
    thoraxPivot.add(v);

    const sp = new THREE.Mesh(spinousGeo, boneMat);
    sp.position.set(0, y - 0.005, zCurve - 0.024);
    sp.rotation.x = 0.35;
    thoraxPivot.add(sp);

    if (i < 9) {
      const d = new THREE.Mesh(discGeo, cartilageMat);
      d.position.set(0, y + 0.015, zCurve);
      d.scale.set(sScale * 0.98, 1, sScale * 0.98);
      thoraxPivot.add(d);
    }
  }

  const ribcageGroup = new THREE.Group();
  ribcageGroup.position.set(0, 0.04, -0.008);
  thoraxPivot.add(ribcageGroup);

  // Sculpted 3-part Sternum (Manubrium + Body + Xiphoid)
  const sternumGeo = trackGeo(
    createSculptedLongBone(0.21, 0.032, 0.010, 0.022, 0.008, 0.012, 0.006, 0.014, 12, 12)
  );
  const sternum = new THREE.Mesh(sternumGeo, boneMat);
  sternum.position.set(0, 0.232, 0.095);
  sternum.rotation.x = -0.10;
  ribcageGroup.add(sternum);

  // 8 pairs of curved open ribs + anterior costal cartilage segments
  for (let r = 0; r < 8; r += 1) {
    const t = r / 7;
    const yBack = 0.235 - r * 0.028;
    const yFront = 0.210 - r * 0.027 - t * 0.024;
    const wMax = 0.090 + Math.sin(t * Math.PI * 0.82) * 0.066;
    const zFront = r < 6 ? 0.094 : 0.072 - (r - 5) * 0.022;
    const xFront = r < 5 ? 0.020 : 0.036 + (r - 5) * 0.024;

    for (const s of [-1, 1]) {
      const ribBoneGeo = trackGeo(
        makeCurveTube(
          [
            [s * 0.018, yBack, -0.026],
            [s * wMax * 0.80, yBack - 0.008, -0.044],
            [s * wMax, (yBack + yFront) * 0.5, 0.022],
            [s * (wMax * 0.68), yFront + 0.004, zFront * 0.86],
          ],
          0.0065,
          14,
          7
        )
      );
      const ribMesh = new THREE.Mesh(ribBoneGeo, boneMat);
      ribMesh.scale.set(1, 1.35, 0.85); // anatomically flattened rib cross-section
      ribcageGroup.add(ribMesh);

      // Costal cartilage joining rib to sternum
      const costalGeo = trackGeo(
        makeCurveTube(
          [
            [s * (wMax * 0.68), yFront + 0.004, zFront * 0.86],
            [s * xFront, yFront, zFront],
          ],
          0.0055,
          6,
          6
        )
      );
      ribcageGroup.add(new THREE.Mesh(costalGeo, cartilageMat));
    }
  }

  // Shoulder Girdle (Articulated Left/Right Clavicles + Scapulae mounted on thoraxPivot)
  const shoulderGirdleGroup = new THREE.Group();
  shoulderGirdleGroup.position.set(0, 0.28, 0.002);
  thoraxPivot.add(shoulderGirdleGroup);

  const leftClavPivot = new THREE.Group();
  leftClavPivot.position.set(0.018, 0.004, 0.082);
  shoulderGirdleGroup.add(leftClavPivot);

  const rightClavPivot = new THREE.Group();
  rightClavPivot.position.set(-0.018, 0.004, 0.082);
  shoulderGirdleGroup.add(rightClavPivot);

  for (const s of [-1, 1]) {
    const clavParent = s === 1 ? leftClavPivot : rightClavPivot;
    const clavGeo = trackGeo(
      makeCurveTube(
        [
          [0, 0, 0],
          [s * 0.060, 0.014, 0.010],
          [s * 0.127, 0.012, -0.032],
          [s * 0.177, 0.008, -0.068],
        ],
        0.0088,
        14,
        8
      )
    );
    const clav = new THREE.Mesh(clavGeo, boneMat);
    clav.castShadow = true;
    clavParent.add(clav);

    const scap = new THREE.Mesh(trackGeo(createScapulaGeometry(s)), boneMat);
    scap.position.set(-s * 0.018, -0.014, -0.082);
    scap.castShadow = true;
    clavParent.add(scap);
  }

  // Subtle deep anatomical core inside lower thorax/abdomen + Linea Alba & Thoracolumbar Fascia
  const deepCoreGeo = trackGeo(
    createSculptedLongBone(0.36, 0.095, 0.068, 0.082, 0.060, 0.072, 0.052, 0.008, 16, 10)
  );
  const deepCore = new THREE.Mesh(deepCoreGeo, deepCoreMat);
  deepCore.position.set(0, 0.145, 0.008);
  ribcageGroup.add(deepCore);

  // Silvery Linea Alba along abdominal midline
  const lineaAlba = new THREE.Mesh(
    trackGeo(makeCurveTube([[0, 0.065, 0.092], [0, -0.065, 0.088], [0, -0.220, 0.066]], 0.007, 10, 6)),
    fasciaMat
  );
  lineaAlba.scale.set(1.6, 1, 0.45);
  ribcageGroup.add(lineaAlba);

  // Silvery Thoracolumbar Fascia diamond across posterior lumbar spine
  const tlFascia = new THREE.Mesh(
    trackGeo(createFusiformMuscleGeometry([[0, 0.04, -0.048], [0, -0.09, -0.056], [0, -0.21, -0.048]], 0.068, 0.012, 10, 10, 0.5)),
    fasciaMat
  );
  ribcageGroup.add(tlFascia);

  // Multi-headed Torso Musculature (Broad Pectorals, Cohesive Rectus Abdominis & Obliques, Lats)
  for (const s of [-1, 1]) {
    // Pectoralis Major (clavicular + upper sternal + lower sternal fan bundles)
    addFusiform(
      ribcageGroup,
      [
        [s * 0.018, 0.228, 0.096],
        [s * 0.105, 0.220, 0.088],
        [s * 0.195, 0.225, 0.022],
      ],
      0.026,
      0.015,
      torsoMuscles,
      0.44
    );
    addFusiform(
      ribcageGroup,
      [
        [s * 0.018, 0.175, 0.104],
        [s * 0.108, 0.184, 0.094],
        [s * 0.195, 0.212, 0.020],
      ],
      0.032,
      0.017,
      torsoMuscles,
      0.44
    );
    addFusiform(
      ribcageGroup,
      [
        [s * 0.022, 0.125, 0.102],
        [s * 0.102, 0.145, 0.092],
        [s * 0.192, 0.198, 0.018],
      ],
      0.024,
      0.014,
      torsoMuscles,
      0.42
    );

    // Rectus Abdominis (cohesive paired vertical strips from costal arch to pubis)
    addFusiform(
      ribcageGroup,
      [
        [s * 0.032, 0.075, 0.088],
        [s * 0.030, -0.055, 0.084],
        [s * 0.020, -0.225, 0.064],
      ],
      0.030,
      0.014,
      torsoMuscles,
      0.42
    );

    // External Obliques tapering cleanly from lower ribs onto iliac crest (no floating gap!)
    addFusiform(
      ribcageGroup,
      [
        [s * 0.118, 0.085, 0.048],
        [s * 0.098, -0.045, 0.058],
        [s * 0.088, -0.185, 0.044],
      ],
      0.032,
      0.026,
      torsoMuscles,
      0.46
    );
    // Serratus Anterior lateral rib digitations (3 anatomical muscular slips hugging lower lateral ribs!)
    for (let d = 0; d < 3; d += 1) {
      const dy = 0.088 - d * 0.026;
      addFusiform(
        ribcageGroup,
        [
          [s * 0.118, dy + 0.014, -0.022],
          [s * 0.132, dy + 0.002, 0.018],
          [s * 0.095, dy - 0.010, 0.068],
        ],
        0.012,
        0.008,
        torsoMuscles,
        0.48
      );
    }

    addFusiform(
      ribcageGroup,
      [
        [s * 0.032, 0.015, -0.056],
        [s * 0.114, 0.115, -0.052],
        [s * 0.184, 0.210, -0.010],
      ],
      0.034,
      0.018,
      torsoMuscles,
      0.52
    );
  }

  // Tasteful anatomical female anterior chest contour (shown strictly when sex === 'female')
  const femaleChestGroup = new THREE.Group();
  const femaleChestMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xd9ad90,
      roughness: 0.48,
      metalness: 0.0,
      sheen: 0.30,
      sheenColor: new THREE.Color(0xffd2b5),
      transparent: true,
      opacity: 0.88,
    })
  );
  const femaleChestGeo = trackGeo(new THREE.SphereGeometry(0.056, 20, 16));
  for (const s of [-1, 1]) {
    const contour = new THREE.Mesh(femaleChestGeo, femaleChestMat);
    contour.position.set(s * 0.064, 0.148, 0.105);
    contour.scale.set(0.98, 0.92, 0.72);
    contour.rotation.y = s * 0.16;
    contour.rotation.x = 0.12;
    femaleChestGroup.add(contour);
  }
  femaleChestGroup.visible = false;
  ribcageGroup.add(femaleChestGroup);

  // =========================================================================
  // 3. CERVICAL SPINE, NECK MUSCLES, SCULPTED SKULL & JAW
  // =========================================================================
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.31, -0.008);
  thoraxPivot.add(headPivot);

  for (let c = 0; c < 4; c += 1) {
    const cv = new THREE.Mesh(vertebraGeo, boneMat);
    cv.position.set(0, 0.016 + c * 0.023, -0.006);
    cv.scale.set(0.64, 0.82, 0.64);
    headPivot.add(cv);
  }

  // Dynamic bone-anchored Neck & Upper-Back Trapezius Rig (0 floating wings at any head/clavicle angle!)
  interface DynamicNeckStrap {
    mesh: THREE.Mesh;
    originNode: THREE.Object3D;
    originLocal: THREE.Vector3;
    insertNode: THREE.Object3D;
    insertLocal: THREE.Vector3;
    outwardRef: THREE.Vector3;
    muscleKind: 'shoulder' | 'torso';
  }
  const dynamicNeckStraps: DynamicNeckStrap[] = [];

  const addDynamicNeckStrap = (
    originNode: THREE.Object3D,
    originLocal: [number, number, number],
    insertNode: THREE.Object3D,
    insertLocal: [number, number, number],
    widthR: number,
    thickR: number,
    bowZ: number,
    outwardRef: [number, number, number],
    muscleKind: 'shoulder' | 'torso',
    peakPos = 0.48
  ) => {
    const geo = trackGeo(
      createFusiformMuscleGeometry(
        [
          [0, 0, 0],
          [0, 0.5, bowZ],
          [0, 1, 0],
        ],
        widthR,
        thickR,
        14,
        10,
        peakPos
      )
    );
    const mat = muscleKind === 'shoulder' ? shoulderMuscles.material : torsoMuscles.material;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    thoraxPivot.add(mesh);
    dynamicNeckStraps.push({
      mesh,
      originNode,
      originLocal: new THREE.Vector3(...originLocal),
      insertNode,
      insertLocal: new THREE.Vector3(...insertLocal),
      outwardRef: new THREE.Vector3(...outwardRef).normalize(),
      muscleKind,
    });
  };

  for (const s of [-1, 1]) {
    const clavNode = s === 1 ? leftClavPivot : rightClavPivot;

    // 1. Sternocleidomastoid (manubrium/medial clavicle -> mastoid process tucked behind ear)
    addDynamicNeckStrap(
      clavNode,
      [s * 0.002, 0.002, -0.004],
      headPivot,
      [s * 0.041, 0.132, -0.018],
      0.0105,
      0.007,
      0.005,
      [s * 0.55, 0.08, 0.82],
      'torso',
      0.46
    );

    // 2. Deep Posterior Neck Extensors (Splenius / Semispinalis: T1 -> tucked cleanly under occipital base)
    addDynamicNeckStrap(
      thoraxPivot,
      [s * 0.015, 0.285, -0.042],
      headPivot,
      [s * 0.019, 0.122, -0.038],
      0.017,
      0.0085,
      0.005,
      [s * 0.10, 0.05, -0.99],
      'torso',
      0.50
    );

    // 3. Upper Trapezius — Descending Occipito-Acromial Sheet (seamless under occiput -> full acromion/lateral clavicle!)
    addDynamicNeckStrap(
      headPivot,
      [s * 0.013, 0.118, -0.040],
      clavNode,
      [s * 0.168, 0.008, -0.068],
      0.024,
      0.007,
      0.007,
      [s * 0.22, 0.34, -0.91],
      'shoulder',
      0.46
    );

    // 4. Upper-Mid Trapezius — C7-to-Acromial Spine Sheet (anchored on lower neck/C7 -> lateral scapular spine)
    addDynamicNeckStrap(
      thoraxPivot,
      [s * 0.008, 0.304, -0.047],
      clavNode,
      [s * 0.140, 0.002, -0.100],
      0.028,
      0.0065,
      0.009,
      [s * 0.12, 0.16, -0.98],
      'shoulder',
      0.46
    );

    // 5. Middle Trapezius — Broad Transverse Upper-Back Sheet (T2-T4 midline -> mid scapular spine, overlaps cleanly!)
    addDynamicNeckStrap(
      thoraxPivot,
      [s * 0.007, 0.244, -0.052],
      clavNode,
      [s * 0.108, -0.010, -0.124],
      0.032,
      0.0065,
      0.012,
      [s * 0.04, 0.04, -0.99],
      'shoulder',
      0.44
    );

    // 6. Lower Trapezius — Cohesive Ascending Diamond Sheet (T9-T10 midline -> medial scapular spine root)
    addDynamicNeckStrap(
      thoraxPivot,
      [s * 0.006, 0.076, -0.048],
      clavNode,
      [s * 0.074, -0.012, -0.136],
      0.028,
      0.0065,
      0.011,
      [s * 0.04, -0.04, -0.99],
      'shoulder',
      0.44
    );
  }

  // Sculpted Human Anatomical Head (warm natural skin, ears, alert expressive eyes, eyelids, brows & textured athletic hair)
  const headSkinMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      color: 0xffffff,
      roughness: 0.48,
      metalness: 0.0,
      clearcoat: 0.06,
      clearcoatRoughness: 0.58,
      sheen: 0.30,
      sheenRoughness: 0.68,
      sheenColor: new THREE.Color(0xffd2b5),
    })
  );
  const earSkinMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xd9ad90,
      roughness: 0.50,
      metalness: 0.0,
      sheen: 0.28,
      sheenColor: new THREE.Color(0xffd2b5),
    })
  );
  const hairTex = createAthleticHairTexture();
  const hairMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: hairTex,
      bumpMap: hairTex,
      bumpScale: 0.0025,
      color: 0x3f2d22,
      roughness: 0.56,
      metalness: 0.04,
      sheen: 0.35,
      sheenRoughness: 0.55,
      sheenColor: new THREE.Color(0x7a5944),
    })
  );
  const browMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b2a20,
      roughness: 0.78,
    })
  );
  const lashMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x201713,
      roughness: 0.68,
    })
  );
  const scleraMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xf7f2ec,
      roughness: 0.08,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
    })
  );
  const eyeTex = createHumanEyeTexture();
  const irisMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: eyeTex,
      transparent: true,
      roughness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
    })
  );

  // Solid warm-skin anatomical throat core anchoring jawline naturally to thorax while SCM & trapezius wrap around it
  const neckCoreGeo = trackGeo(new THREE.CylinderGeometry(0.040, 0.044, 0.122, 20));
  const neckCore = new THREE.Mesh(
    neckCoreGeo,
    trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xd6a88b,
        roughness: 0.52,
        sheen: 0.25,
        sheenColor: new THREE.Color(0xffd2b5),
      })
    )
  );
  neckCore.position.set(0, 0.056, -0.008);
  headPivot.add(neckCore);

  const headMesh = new THREE.Mesh(trackGeo(createSculptedHumanHeadGeometry()), headSkinMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headPivot.add(headMesh);

  // Clinical Bone Skull visible strictly in Skeleton (`Скелет`) mode inside the ghosted head contour!
  const skullMesh = new THREE.Mesh(headMesh.geometry, boneMat);
  skullMesh.scale.set(0.93, 0.94, 0.92);
  skullMesh.position.set(0, 0.004, -0.003);
  skullMesh.visible = false;
  headPivot.add(skullMesh);

  const hairMesh = new THREE.Mesh(trackGeo(createAthleticHairGeometry()), hairMat);
  hairMesh.castShadow = true;
  hairMesh.receiveShadow = true;
  headPivot.add(hairMesh);

  // Sculpted Female Athletic Hairstyle (sleek pulled-back crown + elastic tie + dynamic multi-strand ponytail!)
  const femaleHairGroup = new THREE.Group();
  const femaleCrownMesh = new THREE.Mesh(trackGeo(createAthleticHairGeometry()), hairMat);
  femaleCrownMesh.scale.set(1.015, 1.015, 1.025);
  femaleCrownMesh.castShadow = true;
  femaleHairGroup.add(femaleCrownMesh);

  const hairTieMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.45 }));
  const hairTie = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.020, 0.0055, 8, 18)), hairTieMat);
  hairTie.position.set(0, 0.218, -0.098);
  hairTie.rotation.x = 0.35;
  femaleHairGroup.add(hairTie);

  const ponytailPivot = new THREE.Group();
  ponytailPivot.position.set(0, 0.216, -0.100);
  femaleHairGroup.add(ponytailPivot);

  const ponyMain = new THREE.Mesh(
    trackGeo(
      createFusiformMuscleGeometry(
        [
          [0, 0, 0],
          [0, -0.028, -0.048],
          [0, -0.115, -0.068],
          [0, -0.215, -0.046],
        ],
        0.026,
        0.022,
        16,
        12,
        0.34
      )
    ),
    hairMat
  );
  ponyMain.castShadow = true;
  ponytailPivot.add(ponyMain);

  for (const ps of [-1, 1]) {
    const strand = new THREE.Mesh(
      trackGeo(
        createFusiformMuscleGeometry(
          [
            [ps * 0.006, 0, 0],
            [ps * 0.020, -0.036, -0.042],
            [ps * 0.016, -0.130, -0.056],
            [ps * 0.005, -0.198, -0.038],
          ],
          0.013,
          0.012,
          12,
          8,
          0.38
        )
      ),
      hairMat
    );
    ponytailPivot.add(strand);
  }
  femaleHairGroup.visible = false;
  headPivot.add(femaleHairGroup);

  const lidSkinMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xd8ab8e,
      roughness: 0.48,
      metalness: 0.0,
      sheen: 0.28,
      sheenColor: new THREE.Color(0xffd2b5),
      side: THREE.DoubleSide,
    })
  );
  const eyeBallGeo = trackGeo(new THREE.SphereGeometry(0.0112, 18, 14));

  // Conformal curved cornea/iris disc preserving radial planar UVs on the 0.0114m eye sphere
  const irisDiscGeo = trackGeo(new THREE.CircleGeometry(0.0061, 24));
  {
    const iPos = irisDiscGeo.getAttribute('position') as THREE.BufferAttribute;
    const rIris = 0.01142;
    for (let i = 0; i < iPos.count; i += 1) {
      const ix = iPos.getX(i);
      const iy = iPos.getY(i);
      const iz = Math.sqrt(Math.max(0.00001, rIris * rIris - ix * ix - iy * iy));
      iPos.setZ(i, iz);
    }
    irisDiscGeo.computeVertexNormals();
  }

  // Calm, confident human eyelids: upper lid gently overlaps top edge of iris, lower lid kisses bottom rim!
  const upperLidGeo = trackGeo(new THREE.SphereGeometry(0.0120, 18, 8, 0, Math.PI, 0.05, Math.PI * 0.345));
  const lowerLidGeo = trackGeo(new THREE.SphereGeometry(0.0119, 18, 8, 0, Math.PI, Math.PI * 0.625, Math.PI * 0.31));

  // Fine dark upper eyelash rim tracing the lower margin of the upper eyelid (phi = 0.395 * PI)
  const lashPts: [number, number, number][] = [];
  {
    const phiLash = Math.PI * 0.395;
    const rLash = 0.01222;
    for (let k = 0; k <= 8; k += 1) {
      const th = (0.14 + (k / 8) * 0.72) * Math.PI;
      lashPts.push([
        -rLash * Math.sin(phiLash) * Math.cos(th),
        rLash * Math.cos(phiLash),
        rLash * Math.sin(phiLash) * Math.sin(th),
      ]);
    }
  }
  const upperLashGeo = trackGeo(makeCurveTube(lashPts, 0.0008, 10, 6));

  const browTmp = new THREE.Vector3();
  for (const s of [-1, 1]) {
    // Sculpted anatomical ear
    const ear = new THREE.Mesh(trackGeo(createHumanEarGeometry(s)), earSkinMat);
    ear.position.set(s * 0.0725, 0.198, -0.006);
    ear.castShadow = true;
    headPivot.add(ear);

    // Layered human eye nestled organically inside the orbital recess (zero bulbous pop-out!)
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(s * 0.0290, 0.204, 0.0752);
    eyeGroup.rotation.y = s * 0.11;
    headPivot.add(eyeGroup);

    const sclera = new THREE.Mesh(eyeBallGeo, scleraMat);
    eyeGroup.add(sclera);

    const iris = new THREE.Mesh(irisDiscGeo, irisMat);
    eyeGroup.add(iris);

    const upperLid = new THREE.Mesh(upperLidGeo, lidSkinMat);
    eyeGroup.add(upperLid);

    const upperLash = new THREE.Mesh(upperLashGeo, lashMat);
    eyeGroup.add(upperLash);

    const lowerLid = new THREE.Mesh(lowerLidGeo, lidSkinMat);
    eyeGroup.add(lowerLid);

    // Calm, confident athletic eyebrow seated cleanly over the supraorbital ridge (no surprised high arch!)
    const browPts: [number, number, number][] = [];
    for (let k = 0; k <= 6; k += 1) {
      const u = k / 6;
      const cVal = s * (0.14 + 0.46 * u);
      const theta = Math.acos(cVal);
      const tVal = 0.562 + 0.011 * Math.sin(u * Math.PI * 0.80) - 0.007 * u;
      sampleHumanHeadSurface(tVal, theta, 0.0014, browTmp);
      browPts.push([browTmp.x, browTmp.y, browTmp.z]);
    }
    const browGeo = trackGeo(createFusiformMuscleGeometry(browPts, 0.0017, 0.0029, 12, 8, 0.30));
    const browMesh = new THREE.Mesh(browGeo, browMat);
    headPivot.add(browMesh);
  }

  // =========================================================================
  // 4. ARMS (Sculpted Humerus, Radius+Ulna, 3-Phalanx Articulated Hands, Multi-Head Muscles)
  // =========================================================================
  interface FingerJointChain {
    joints: [THREE.Group, THREE.Group, THREE.Group];
    openQuats: [THREE.Quaternion, THREE.Quaternion, THREE.Quaternion];
    gripQuats: [THREE.Quaternion, THREE.Quaternion, THREE.Quaternion];
  }

  interface ArmRig {
    shoulderPivot: THREE.Group;
    elbowPivot: THREE.Group;
    forearmTwistPivot: THREE.Group;
    handAnchor: THREE.Group;
    fingerGroup: THREE.Group;
    fingerChains: FingerJointChain[];
    thumbChain: FingerJointChain;
  }

  // Exact verified right-hand cylindrical grip joint centers (hand-local, MCP->PIP->DIP->Tip)
  const RIGHT_FINGER_GRIP_PTS: [number, number, number][][] = [
    // Index
    [
      [-0.01725, -0.07000, 0.00200],
      [-0.01410, -0.07968, 0.02240],
      [-0.01271, -0.08396, 0.03725],
      [-0.01516, -0.07644, 0.04366],
    ],
    // Middle
    [
      [-0.00575, -0.07000, 0.00200],
      [-0.00336, -0.07736, 0.02592],
      [-0.00291, -0.07874, 0.04298],
      [-0.00610, -0.06893, 0.04743],
    ],
    // Ring
    [
      [0.00575, -0.07000, 0.00200],
      [0.00705, -0.07400, 0.02679],
      [0.00782, -0.07637, 0.04373],
      [0.00455, -0.06629, 0.04746],
    ],
    // Little
    [
      [0.01725, -0.07000, 0.00200],
      [0.01748, -0.07071, 0.02478],
      [0.01764, -0.07119, 0.04029],
      [0.01508, -0.06331, 0.04622],
    ],
  ];
  const RIGHT_THUMB_GRIP_PTS: [number, number, number][] = [
    [-0.02200, -0.02600, 0.00800],
    [-0.02600, -0.04200, 0.01600],
    [-0.02605, -0.04183, 0.04000],
    [-0.02166, -0.05537, 0.05102],
  ];

  const bindDown = new THREE.Vector3(0, -1, 0);
  const buildPhalanxChain = (
    parent: THREE.Object3D,
    ptsRight: [number, number, number][],
    mirrorX: number,
    baseRadius: number,
    isThumb: boolean,
    parentOffset: [number, number, number]
  ): FingerJointChain => {
    const pts = ptsRight.map((p) => new THREE.Vector3(p[0] * mirrorX, p[1], p[2]));
    const d0 = new THREE.Vector3().subVectors(pts[1], pts[0]);
    const d1 = new THREE.Vector3().subVectors(pts[2], pts[1]);
    const d2 = new THREE.Vector3().subVectors(pts[3], pts[2]);
    const l0 = d0.length();
    const l1 = d1.length();
    const l2 = d2.length();

    const q0Hand = new THREE.Quaternion().setFromUnitVectors(bindDown, d0.clone().normalize());
    const q1Hand = new THREE.Quaternion().setFromUnitVectors(bindDown, d1.clone().normalize());
    const q2Hand = new THREE.Quaternion().setFromUnitVectors(bindDown, d2.clone().normalize());

    const gq0 = q0Hand.clone();
    const gq1 = q0Hand.clone().invert().multiply(q1Hand);
    const gq2 = q1Hand.clone().invert().multiply(q2Hand);

    const oq0 = isThumb
      ? new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.08, 0, -mirrorX * 0.48))
      : new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.06, 0, 0));
    const oq1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(isThumb ? -0.10 : -0.14, 0, 0));
    const oq2 = new THREE.Quaternion().setFromEuler(new THREE.Euler(isThumb ? -0.08 : -0.10, 0, 0));

    const j0 = new THREE.Group();
    j0.position.set(
      pts[0].x - parentOffset[0],
      pts[0].y - parentOffset[1],
      pts[0].z - parentOffset[2]
    );
    parent.add(j0);
    const m0 = new THREE.Mesh(
      trackGeo(createSculptedLongBone(l0, baseRadius, baseRadius, baseRadius * 0.88, baseRadius * 0.88, baseRadius * 0.82, baseRadius * 0.82, 0.001, 6, 6)),
      boneMat
    );
    j0.add(m0);

    const j1 = new THREE.Group();
    j1.position.set(0, -l0, 0);
    j0.add(j1);
    const m1 = new THREE.Mesh(
      trackGeo(createSculptedLongBone(l1, baseRadius * 0.84, baseRadius * 0.84, baseRadius * 0.76, baseRadius * 0.76, baseRadius * 0.70, baseRadius * 0.70, 0.001, 6, 6)),
      boneMat
    );
    j1.add(m1);

    const j2 = new THREE.Group();
    j2.position.set(0, -l1, 0);
    j1.add(j2);
    const m2 = new THREE.Mesh(
      trackGeo(createSculptedLongBone(l2, baseRadius * 0.72, baseRadius * 0.72, baseRadius * 0.62, baseRadius * 0.62, baseRadius * 0.50, baseRadius * 0.50, 0.0005, 6, 6)),
      boneMat
    );
    j2.add(m2);

    return {
      joints: [j0, j1, j2],
      openQuats: [oq0, oq1, oq2],
      gripQuats: [gq0, gq1, gq2],
    };
  };

  const applyHandGrip = (arm: ArmRig, grip01: number) => {
    const g = Math.max(0, Math.min(1, grip01));
    for (let f = 0; f < arm.fingerChains.length; f += 1) {
      const ch = arm.fingerChains[f];
      for (let k = 0; k < 3; k += 1) {
        ch.joints[k].quaternion.copy(ch.openQuats[k]).slerp(ch.gripQuats[k], g);
      }
    }
    const th = arm.thumbChain;
    for (let k = 0; k < 3; k += 1) {
      th.joints[k].quaternion.copy(th.openQuats[k]).slerp(th.gripQuats[k], g);
    }
  };

  const buildArm = (side: 'left' | 'right'): ArmRig => {
    const s = side === 'left' ? 1 : -1;
    const mirrorX = -s; // right hand (-1) -> +1 (native table), left hand (+1) -> -1 (mirrored X)
    const clavParent = side === 'left' ? leftClavPivot : rightClavPivot;
    const shoulderPivot = new THREE.Group();
    shoulderPivot.rotation.order = 'YXZ';
    shoulderPivot.position.set(s * 0.187, -0.004, -0.082);
    clavParent.add(shoulderPivot);

    createJointIndicator(shoulderPivot, 'shoulder', side, [0, 0, 0], 0.94);

    // Sculpted Humerus with head & distal epicondyles
    const humerus = new THREE.Mesh(
      trackGeo(createSculptedLongBone(0.285, 0.026, 0.025, 0.014, 0.014, 0.025, 0.016, 0.004)),
      boneMat
    );
    humerus.castShadow = true;
    shoulderPivot.add(humerus);

    // 3-Headed Deltoid (Anterior, Lateral, Posterior)
    addFusiform(
      shoulderPivot,
      [
        [s * -0.015, 0.018, 0.032],
        [s * 0.022, -0.032, 0.032],
        [s * 0.016, -0.102, 0.008],
      ],
      0.022,
      0.018,
      shoulderMuscles,
      0.42
    );
    addFusiform(
      shoulderPivot,
      [
        [s * 0.005, 0.024, 0.0],
        [s * 0.038, -0.038, 0.0],
        [s * 0.020, -0.108, 0.0],
      ],
      0.024,
      0.024,
      shoulderMuscles,
      0.42
    );
    addFusiform(
      shoulderPivot,
      [
        [s * -0.018, 0.016, -0.034],
        [s * 0.022, -0.034, -0.030],
        [s * 0.016, -0.102, -0.006],
      ],
      0.021,
      0.018,
      shoulderMuscles,
      0.42
    );

    // Biceps Brachii & Triceps Brachii
    addFusiform(
      shoulderPivot,
      [
        [0, -0.045, 0.022],
        [0, -0.145, 0.032],
        [0, -0.265, 0.014],
      ],
      0.026,
      0.024,
      shoulderMuscles,
      0.52
    );
    addFusiform(
      shoulderPivot,
      [
        [s * 0.008, -0.045, -0.022],
        [s * 0.006, -0.138, -0.032],
        [0, -0.265, -0.016],
      ],
      0.027,
      0.024,
      shoulderMuscles,
      0.45
    );

    // Elbow Hinge Pivot (flexion/extension) + Distal Forearm Twist Pivot (pronation/supination!)
    const elbowPivot = new THREE.Group();
    elbowPivot.position.set(0, -0.285, 0);
    shoulderPivot.add(elbowPivot);

    createJointIndicator(elbowPivot, 'elbow', side, [0, 0, 0], 0.86);

    // Ulna stays on elbow hinge; Radius + pronator muscles + hand rotate with forearmTwistPivot!
    const ulna = new THREE.Mesh(
      trackGeo(createSculptedLongBone(0.245, 0.014, 0.014, 0.0085, 0.0085, 0.009, 0.009, -0.004, 10, 10)),
      boneMat
    );
    ulna.position.set(-s * 0.012, 0, -0.004);
    elbowPivot.add(ulna);

    const forearmTwistPivot = new THREE.Group();
    elbowPivot.add(forearmTwistPivot);

    const radius = new THREE.Mesh(
      trackGeo(createSculptedLongBone(0.245, 0.011, 0.011, 0.0085, 0.0085, 0.014, 0.011, 0.005, 10, 10)),
      boneMat
    );
    radius.position.set(s * 0.013, 0, 0.004);
    forearmTwistPivot.add(radius);

    // Forearm Brachioradialis & Flexor muscle bellies tapering to wrist tendons
    addFusiform(
      forearmTwistPivot,
      [
        [s * 0.018, 0.015, 0.012],
        [s * 0.022, -0.075, 0.016],
        [s * 0.012, -0.220, 0.006],
      ],
      0.021,
      0.020,
      shoulderMuscles,
      0.34
    );
    addFusiform(
      elbowPivot,
      [
        [-s * 0.014, -0.005, -0.008],
        [-s * 0.016, -0.085, -0.012],
        [-s * 0.008, -0.225, -0.004],
      ],
      0.020,
      0.018,
      shoulderMuscles,
      0.35
    );

    // Distal biceps tendon crossing anterior elbow & silvery wrist flexor retinaculum band
    const bicepsTendon = new THREE.Mesh(
      trackGeo(makeCurveTube([[0, -0.235, 0.018], [s * 0.010, -0.295, 0.012]], 0.0055, 6, 6)),
      tendonMat
    );
    shoulderPivot.add(bicepsTendon);

    const wristBand = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.021, 0.0038, 6, 16)),
      fasciaMat
    );
    wristBand.rotation.x = Math.PI / 2;
    wristBand.scale.set(1.18, 0.72, 1);
    wristBand.position.set(0, -0.236, 0);
    forearmTwistPivot.add(wristBand);

    // Sculpted Hand (metacarpal palm + 3-phalanx articulated fingers & opposed 3-segment thumb!)
    const handAnchor = new THREE.Group();
    handAnchor.position.set(0, -0.248, 0);
    forearmTwistPivot.add(handAnchor);

    const palm = new THREE.Mesh(
      trackGeo(createSculptedLongBone(0.074, 0.022, 0.011, 0.026, 0.011, 0.024, 0.009, 0.004, 12, 8)),
      boneMat
    );
    handAnchor.add(palm);

    const fingerGroup = new THREE.Group();
    fingerGroup.position.set(0, -0.070, 0.002);
    handAnchor.add(fingerGroup);

    const fingerChains: FingerJointChain[] = [];
    for (let f = 0; f < 4; f += 1) {
      fingerChains.push(
        buildPhalanxChain(fingerGroup, RIGHT_FINGER_GRIP_PTS[f], mirrorX, 0.0045, false, [0, -0.070, 0.002])
      );
    }
    const thumbChain = buildPhalanxChain(handAnchor, RIGHT_THUMB_GRIP_PTS, mirrorX, 0.0054, true, [0, 0, 0]);

    return {
      shoulderPivot,
      elbowPivot,
      forearmTwistPivot,
      handAnchor,
      fingerGroup,
      fingerChains,
      thumbChain,
    };
  };

  const leftArm = buildArm('left');
  const rightArm = buildArm('right');

  // =========================================================================
  // 5. LEGS (Sculpted Femur, Patella, Tibia+Fibula, Arched Feet, Quads/Hams/Calves)
  // =========================================================================
  interface LegRig {
    hipPivot: THREE.Group;
    kneePivot: THREE.Group;
    anklePivot: THREE.Group;
    soleAnchor: THREE.Object3D;
    foot: THREE.Mesh;
    footVertsAnkle: Float32Array;
  }

  const buildLeg = (side: 'left' | 'right'): LegRig => {
    const s = side === 'left' ? 1 : -1;
    const hipPivot = new THREE.Group();
    hipPivot.rotation.order = 'YXZ';
    hipPivot.position.set(s * 0.098, -0.048, 0.01);
    pelvisPivot.add(hipPivot);

    createJointIndicator(hipPivot, 'hip', side, [0, 0, 0], 1.0);

    // Sculpted Femur (head, neck, greater trochanter, bowed shaft, distal condyles)
    const femur = new THREE.Mesh(
      trackGeo(createSculptedLongBone(0.425, 0.032, 0.028, 0.019, 0.020, 0.038, 0.028, 0.012, 16, 16)),
      boneMat
    );
    femur.castShadow = true;
    hipPivot.add(femur);

    // Sculpted Quadriceps (Rectus Femoris + Vastus Lateralis + Vastus Medialis Obliquus)
    addFusiform(
      hipPivot,
      [
        [0, -0.02, 0.034],
        [0, -0.19, 0.050],
        [0, -0.39, 0.032],
      ],
      0.032,
      0.028,
      quadMuscles,
      0.44,
      true
    );
    addFusiform(
      hipPivot,
      [
        [s * 0.034, -0.05, 0.012],
        [s * 0.046, -0.21, 0.020],
        [s * 0.024, -0.39, 0.024],
      ],
      0.030,
      0.032,
      quadMuscles,
      0.46,
      true
    );
    // Silvery Iliotibial (IT) Band running along lateral thigh from hip to lateral knee
    const itBand = new THREE.Mesh(
      trackGeo(
        createFusiformMuscleGeometry(
          [
            [s * 0.052, -0.015, 0.002],
            [s * 0.060, -0.215, 0.005],
            [s * 0.036, -0.435, 0.012],
          ],
          0.008,
          0.022,
          12,
          8,
          0.35
        )
      ),
      fasciaMat
    );
    hipPivot.add(itBand);
    addFusiform(
      hipPivot,
      [
        [-s * 0.024, -0.11, 0.020],
        [-s * 0.036, -0.28, 0.026],
        [-s * 0.018, -0.40, 0.026],
      ],
      0.028,
      0.026,
      quadMuscles,
      0.62
    );

    // Adductor Magnus / Gracilis (inner thigh cohesion bridging pubis to medial femur)
    addFusiform(
      hipPivot,
      [
        [-s * 0.056, -0.025, 0.008],
        [-s * 0.040, -0.175, 0.002],
        [-s * 0.024, -0.345, -0.004],
      ],
      0.024,
      0.024,
      hamMuscles,
      0.38
    );

    // Hamstrings (Biceps Femoris lateral + Semitendinosus medial)
    addFusiform(
      hipPivot,
      [
        [s * 0.012, -0.04, -0.032],
        [s * 0.028, -0.21, -0.044],
        [s * 0.026, -0.41, -0.022],
      ],
      0.028,
      0.026,
      hamMuscles,
      0.46
    );
    addFusiform(
      hipPivot,
      [
        [-s * 0.012, -0.04, -0.032],
        [-s * 0.026, -0.21, -0.044],
        [-s * 0.024, -0.41, -0.020],
      ],
      0.027,
      0.025,
      hamMuscles,
      0.44
    );

    // Knee Pivot
    const kneePivot = new THREE.Group();
    kneePivot.position.set(0, -0.425, 0);
    hipPivot.add(kneePivot);

    createJointIndicator(kneePivot, 'knee', side, [0, 0, 0], 1.02);

    // Distal Quadriceps Tendon bridging thigh quads cleanly into patella!
    const miniQuadTendon = new THREE.Mesh(
      trackGeo(makeCurveTube([[0, 0.072, 0.036], [0, 0.018, 0.040]], 0.012, 6, 8)),
      tendonMat
    );
    miniQuadTendon.scale.set(1.25, 1, 0.45);
    kneePivot.add(miniQuadTendon);

    // Small anatomical patella & patellar tendon on whole-body knee
    const miniPatella = new THREE.Mesh(sphereGeo, boneMat);
    miniPatella.position.set(0, 0.01, 0.038);
    miniPatella.scale.set(0.020, 0.023, 0.011);
    kneePivot.add(miniPatella);

    const miniPatTendon = new THREE.Mesh(
      trackGeo(makeCurveTube([[0, -0.005, 0.038], [0, -0.065, 0.032]], 0.008, 6, 6)),
      tendonMat
    );
    kneePivot.add(miniPatTendon);

    // Sculpted Tibia + Fibula
    const tibia = new THREE.Mesh(
      trackGeo(createSculptedLongBone(0.405, 0.036, 0.028, 0.017, 0.019, 0.024, 0.020, 0.004, 14, 14)),
      boneMat
    );
    tibia.castShadow = true;
    kneePivot.add(tibia);

    const fibula = new THREE.Mesh(
      trackGeo(createSculptedLongBone(0.382, 0.012, 0.012, 0.007, 0.007, 0.011, 0.010, -0.002, 10, 12)),
      boneMat
    );
    fibula.position.set(s * 0.024, -0.018, -0.010);
    kneePivot.add(fibula);

    // Gastrocnemius (Medial & Lateral diamond heads) + Tibialis Anterior + Achilles Tendon
    addFusiform(
      kneePivot,
      [
        [-s * 0.014, -0.02, -0.026],
        [-s * 0.022, -0.125, -0.044],
        [0, -0.275, -0.022],
      ],
      0.026,
      0.024,
      calfMuscles,
      0.42
    );
    addFusiform(
      kneePivot,
      [
        [s * 0.016, -0.02, -0.026],
        [s * 0.024, -0.118, -0.042],
        [0, -0.275, -0.022],
      ],
      0.024,
      0.022,
      calfMuscles,
      0.40
    );
    addFusiform(
      kneePivot,
      [
        [s * 0.014, -0.045, 0.016],
        [s * 0.016, -0.165, 0.024],
        [s * 0.004, -0.355, 0.014],
      ],
      0.016,
      0.015,
      calfMuscles,
      0.38
    );

    // Deep Soleus belly peeking beneath gastrocnemius & tapering smoothly into Achilles tendon
    addFusiform(
      kneePivot,
      [
        [0, -0.10, -0.022],
        [0, -0.22, -0.034],
        [0, -0.34, -0.028],
      ],
      0.028,
      0.018,
      calfMuscles,
      0.48
    );

    const achilles = new THREE.Mesh(
      trackGeo(makeCurveTube([[0, -0.24, -0.026], [0, -0.398, -0.034]], 0.009, 8, 8)),
      tendonMat
    );
    kneePivot.add(achilles);

    // Ankle Pivot & Anatomically Detailed Arched Foot (malleoli, calcaneus heel, retinaculum & 5 toes!)
    const anklePivot = new THREE.Group();
    anklePivot.position.set(0, -0.405, 0);
    kneePivot.add(anklePivot);

    createJointIndicator(anklePivot, 'ankle', side, [0, 0, 0], 0.90);

    // Medial (higher) & Lateral (lower) Ankle Malleoli bony landmarks + extensor retinaculum
    const medMalleolus = new THREE.Mesh(sphereGeo, boneMat);
    medMalleolus.position.set(-s * 0.026, 0.006, 0.002);
    medMalleolus.scale.set(0.011, 0.014, 0.013);
    anklePivot.add(medMalleolus);

    const latMalleolus = new THREE.Mesh(sphereGeo, boneMat);
    latMalleolus.position.set(s * 0.027, -0.004, -0.006);
    latMalleolus.scale.set(0.010, 0.013, 0.012);
    anklePivot.add(latMalleolus);

    const ankleRetinaculum = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.027, 0.0036, 6, 16)),
      fasciaMat
    );
    ankleRetinaculum.rotation.x = Math.PI / 2 - 0.25;
    ankleRetinaculum.scale.set(0.95, 1.15, 1);
    ankleRetinaculum.position.set(0, -0.004, 0.012);
    anklePivot.add(ankleRetinaculum);

    // Sculpted Calcaneus heel prominence
    const calcaneus = new THREE.Mesh(sphereGeo, boneMat);
    calcaneus.position.set(0, -0.026, -0.044);
    calcaneus.scale.set(0.023, 0.016, 0.024);
    anklePivot.add(calcaneus);

    // Arched foot skeleton (heel + medial longitudinal arch + forefoot metatarsals — exact contact mesh!)
    const footGeo = trackGeo(
      makeCurveTube(
        [
          [0, -0.032, -0.044],
          [0, -0.016, 0.022],
          [0, -0.034, 0.105],
          [0, -0.040, 0.165],
        ],
        0.021,
        14,
        10
      )
    );
    const foot = new THREE.Mesh(footGeo, boneMat);
    foot.scale.set(1.58, 0.68, 1);
    foot.castShadow = true;
    anklePivot.add(foot);

    // 5 Distinct sculpted anatomical toe silhouettes (hallux medial -> pinky lateral, flush above sole plane!)
    const physicalFootMeshes: THREE.Mesh[] = [foot, calcaneus];
    const toeOffsets: [number, number, number][] = [
      [-s * 0.020, 0.172, 0.0085], // Hallux (big toe)
      [-s * 0.008, 0.174, 0.0062],
      [s * 0.004, 0.168, 0.0058],
      [s * 0.015, 0.160, 0.0052],
      [s * 0.025, 0.150, 0.0048],
    ];
    for (const [tx, tz, tr] of toeOffsets) {
      const toe = new THREE.Mesh(sphereGeo, boneMat);
      toe.position.set(tx, -0.036, tz);
      toe.scale.set(tr, tr * 0.72, tr * 1.45);
      anklePivot.add(toe);
      physicalFootMeshes.push(toe);
    }

    // Bake ALL physical foot + calcaneus + 5 toes vertices in anklePivot-local space (zero floor penetrations on ANY mesh!)
    let totalFootVerts = 0;
    for (const fm of physicalFootMeshes) {
      fm.updateMatrix();
      totalFootVerts += (fm.geometry.getAttribute('position') as THREE.BufferAttribute).count;
    }
    const footVertsAnkle = new Float32Array(totalFootVerts * 3);
    const bakeV = new THREE.Vector3();
    let vOff = 0;
    for (const fm of physicalFootMeshes) {
      const posAttr = fm.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i += 1) {
        bakeV.fromBufferAttribute(posAttr, i).applyMatrix4(fm.matrix);
        footVertsAnkle[vOff++] = bakeV.x;
        footVertsAnkle[vOff++] = bakeV.y;
        footVertsAnkle[vOff++] = bakeV.z;
      }
    }

    const soleAnchor = new THREE.Object3D();
    soleAnchor.position.set(0, -0.044, 0.055);
    anklePivot.add(soleAnchor);

    return { hipPivot, kneePivot, anklePivot, soleAnchor, foot, footVertsAnkle };
  };

  const leftLeg = buildLeg('left');
  const rightLeg = buildLeg('right');

  // Partition procedural anatomical body meshes (bones vs soft muscles/head) BEFORE mounting props/gloves
  // so 3-layer switching (`skin` / `ecorche` / `skeleton`) is O(N) toggle with zero prop interference!
  const indicatorGroupSet = new Set<THREE.Object3D>(indicators.map((ind) => ind.group));
  const isInsideIndicator = (obj: THREE.Object3D): boolean => {
    let cur: THREE.Object3D | null = obj;
    while (cur && cur !== bodyScaleGroup) {
      if (indicatorGroupSet.has(cur)) return true;
      cur = cur.parent;
    }
    return false;
  };
  const proceduralBoneMeshes: THREE.Mesh[] = [];
  const proceduralSoftMeshes: THREE.Mesh[] = [];
  bodyScaleGroup.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh || isInsideIndicator(obj) || obj === skullMesh) return;
    const mesh = obj as THREE.Mesh;
    if (mesh.material === boneMat || mesh.material === cartilageMat) {
      proceduralBoneMeshes.push(mesh);
    } else {
      proceduralSoftMeshes.push(mesh);
    }
  });

  // Blender Photorealistic SkinnedMesh Native Male & Female Rigs + Full-Body MRI Skeleton & Muscles Layers!
  let humanSkinRig: HumanSkinRig | null = null;
  let femaleSkinRig: HumanSkinRig | null = null;
  const anatomyBodyRig = new AnatomyBodyRig(textures);
  root.add(anatomyBodyRig.group);
  let activeLayerMode: BodyLayerMode = 'skin';
  let activeIsFemale = false;
  let lastAppliedLayerMode: BodyLayerMode | null = null;
  let lastAppliedAssetMask = -1;

  const getActiveSkinRig = (isFemale: boolean): HumanSkinRig | null =>
    isFemale && femaleSkinRig ? femaleSkinRig : humanSkinRig;

  const sourcePivots: ProceduralSourcePivots = {
    root,
    pelvisPivot,
    spinePivot,
    thoraxPivot,
    headPivot,
    leftClavPivot,
    rightClavPivot,
    leftShoulderPivot: leftArm.shoulderPivot,
    leftElbowPivot: leftArm.elbowPivot,
    leftForearmTwistPivot: leftArm.forearmTwistPivot,
    leftHandAnchor: leftArm.handAnchor,
    rightShoulderPivot: rightArm.shoulderPivot,
    rightElbowPivot: rightArm.elbowPivot,
    rightForearmTwistPivot: rightArm.forearmTwistPivot,
    rightHandAnchor: rightArm.handAnchor,
    leftHipPivot: leftLeg.hipPivot,
    leftKneePivot: leftLeg.kneePivot,
    leftAnklePivot: leftLeg.anklePivot,
    rightHipPivot: rightLeg.hipPivot,
    rightKneePivot: rightLeg.kneePivot,
    rightAnklePivot: rightLeg.anklePivot,
  };

  const applyLayerVisibility = (layer: BodyLayerMode, isFemale: boolean) => {
    activeLayerMode = layer;
    activeIsFemale = isFemale;
    const activeRig = getActiveSkinRig(isFemale);
    const hasSkin = activeRig !== null;
    const hasSkel = anatomyBodyRig.hasSkeleton();
    const hasMusc = anatomyBodyRig.hasMuscles();
    const assetMask =
      (humanSkinRig ? 1 : 0) |
      (hasSkel ? 2 : 0) |
      (hasMusc ? 4 : 0) |
      (femaleSkinRig ? 8 : 0) |
      (isFemale ? 16 : 0);

    // Hide procedural fallback bones/muscles cleanly the instant their Blender MRI GLB replacements are ready!
    const useProcBones =
      (layer === 'skin' && !hasSkin) ||
      (layer === 'skeleton' && !hasSkel) ||
      (layer === 'ecorche' && !hasSkel);
    const useProcSoft =
      (layer === 'skin' && !hasSkin) ||
      (layer === 'ecorche' && !hasMusc);

    if (lastAppliedLayerMode !== layer || lastAppliedAssetMask !== assetMask) {
      lastAppliedLayerMode = layer;
      lastAppliedAssetMask = assetMask;

      for (let i = 0; i < proceduralBoneMeshes.length; i += 1) {
        proceduralBoneMeshes[i].visible = useProcBones;
      }
      for (let i = 0; i < proceduralSoftMeshes.length; i += 1) {
        proceduralSoftMeshes[i].visible = useProcSoft;
      }
      const showSkinObj = layer === 'skin' || (layer === 'ecorche' && !hasMusc) || (layer === 'skeleton' && !hasSkel);
      if (humanSkinRig) {
        humanSkinRig.group.visible = showSkinObj && activeRig === humanSkinRig;
        humanSkinRig.setLayerMode(layer);
      }
      if (femaleSkinRig) {
        femaleSkinRig.group.visible = showSkinObj && activeRig === femaleSkinRig;
        femaleSkinRig.setLayerMode(layer);
      }
      anatomyBodyRig.setLayerMode(layer);

      for (let i = 0; i < indicators.length; i += 1) {
        const ind = indicators[i];
        ind.coreMesh.visible = true; // invisible raycast hit-sphere unless selected
        ind.ringMesh.visible = false;
      }
    }

    // Respect sex-specific procedural meshes ONLY when procedural soft layer is active!
    hairMesh.visible = useProcSoft && !isFemale;
    femaleHairGroup.visible = useProcSoft && isFemale;
    femaleChestGroup.visible = useProcSoft && isFemale;
    skullMesh.visible = layer === 'skeleton' && !hasSkel;
  };

  const attachHumanGlb = (gltf: GLTF) => {
    if (humanSkinRig) return;
    humanSkinRig = new HumanSkinRig(gltf);
    root.add(humanSkinRig.group);
    lastAppliedAssetMask = -1;
  };

  const attachFemaleGlb = (gltf: GLTF) => {
    if (femaleSkinRig) return;
    femaleSkinRig = new HumanSkinRig(gltf);
    femaleSkinRig.group.visible = false;
    root.add(femaleSkinRig.group);
    lastAppliedAssetMask = -1;
  };

  const attachSkeletonGlb = (gltf: GLTF) => {
    anatomyBodyRig.attachSkeletonGlb(gltf);
    lastAppliedAssetMask = -1;
  };

  const attachMusclesGlb = (gltf: GLTF) => {
    anatomyBodyRig.attachMusclesGlb(gltf);
    lastAppliedAssetMask = -1;
  };

  // Dynamic Ground Contact Shadows under Left & Right feet + Subtle GRF Pedestal Ring
  const contactShadowGeo = trackGeo(new THREE.PlaneGeometry(0.32, 0.42));
  const leftShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.shadowBlobMap,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
  );
  const rightShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.shadowBlobMap,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
  );
  const leftContactShadow = new THREE.Mesh(contactShadowGeo, leftShadowMat);
  leftContactShadow.rotation.x = -Math.PI / 2;
  leftContactShadow.position.y = 0.003;
  root.add(leftContactShadow);

  const rightContactShadow = new THREE.Mesh(contactShadowGeo, rightShadowMat);
  rightContactShadow.rotation.x = -Math.PI / 2;
  rightContactShadow.position.y = 0.003;
  root.add(rightContactShadow);

  const grfRingGeo = trackGeo(new THREE.RingGeometry(0.42, 0.465, 48));
  const grfRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const grfRing = new THREE.Mesh(grfRingGeo, grfRingMat);
  grfRing.rotation.x = -Math.PI / 2;
  grfRing.position.y = 0.004;
  root.add(grfRing);

  // =========================================================================
  // 6. HIGH-DETAIL TEXTURED 3D SPORT PROPS (13 SPORTS)
  // =========================================================================
  const propsGroup = new THREE.Group();
  root.add(propsGroup);

  const propContainers: Record<SportId, THREE.Group> = {
    football: new THREE.Group(),
    basketball: new THREE.Group(),
    tennis: new THREE.Group(),
    padel: new THREE.Group(),
    golf: new THREE.Group(),
    running: new THREE.Group(),
    cycling: new THREE.Group(),
    swimming: new THREE.Group(),
    breaststroke: new THREE.Group(),
    weightlifting: new THREE.Group(),
    volleyball: new THREE.Group(),
    rowing: new THREE.Group(),
    boxing: new THREE.Group(),
  };

  for (const key of Object.keys(propContainers) as SportId[]) {
    propContainers[key].visible = false;
    propsGroup.add(propContainers[key]);
  }

  // 1. Football (Soccer ball)
  const soccerBallMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: textures.soccerMap,
      roughness: 0.35,
      clearcoat: 0.28,
      transparent: true,
      opacity: 1,
    })
  );
  const soccerBall = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.112, 28, 22)),
    soccerBallMat
  );
  soccerBall.position.set(-0.12, 0.115, 0.34);
  soccerBall.castShadow = true;
  propContainers.football.add(soccerBall);

  // 2. Basketball
  const basketBallMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.basketballMap,
      roughness: 0.68,
      transparent: true,
      opacity: 1,
    })
  );
  const basketBall = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.122, 28, 22)),
    basketBallMat
  );
  basketBall.castShadow = true;
  propContainers.basketball.add(basketBall);

  // 3. Adult Pro Tennis Racket (0.686 m rigid world-frame, octagonal grip, sculpted Y-throat, elliptically clipped strings!)
  const racketSocket = new THREE.Object3D();
  {
    const D = Math.PI / 180;
    const grip = new THREE.Vector3(0, -0.055, 0.030);
    const shaft = new THREE.Vector3(-Math.cos(18 * D), -Math.sin(18 * D), 0);
    const face = new THREE.Vector3(0, 0, 1).applyAxisAngle(shaft, -45 * D);
    const across = new THREE.Vector3().crossVectors(shaft, face);
    racketSocket.position.copy(grip).addScaledVector(shaft, 0.160);
    racketSocket.quaternion.setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(across, shaft, face)
    );
    rightArm.handAnchor.add(racketSocket);
  }

  const racketGroup = new THREE.Group();
  const racketCarbonMat = trackMat(
    new THREE.MeshPhysicalMaterial({ color: 0x0ea5e9, metalness: 0.55, roughness: 0.25, clearcoat: 0.6 })
  );
  const gripMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85 }));
  const buttCapMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 }));

  // Octagonal pro grip (y in [-0.25, -0.05], radius 0.016, 8 bevels starting at -pi/8)
  const racketHandle = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.20, 8, 1, false, -Math.PI / 8)),
    gripMat
  );
  racketHandle.position.set(0, -0.15, 0);
  racketGroup.add(racketHandle);

  const buttCap = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0175, 0.019, 0.018, 8, 1, false, -Math.PI / 8)),
    buttCapMat
  );
  buttCap.position.set(0, -0.25, 0);
  racketGroup.add(buttCap);

  // Aerodynamic Y-throat joining handle (-0.05) cleanly onto the oval rim at (±0.065, 0.137)
  for (const ts of [-1, 1]) {
    const throatArm = new THREE.Mesh(
      trackGeo(makeCurveTube([[0, -0.05, 0], [ts * 0.028, 0.042, 0], [ts * 0.065, 0.137, 0]], 0.0085, 8, 8)),
      racketCarbonMat
    );
    racketGroup.add(throatArm);
  }
  const throatBridge = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0065, 0.0065, 0.108, 8)),
    racketCarbonMat
  );
  throatBridge.rotation.z = Math.PI / 2;
  throatBridge.position.set(0, 0.118, 0);
  racketGroup.add(throatBridge);

  // Adult oval aero rim centered at (0, 0.270, 0), exact inner semiaxes a = 0.1296, b = 0.1539
  const racketRim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.135, 0.0105, 12, 36)), racketCarbonMat);
  racketRim.position.set(0, 0.270, 0);
  racketRim.scale.set(0.96, 1.14, 1);
  racketGroup.add(racketRim);

  // Elliptically clipped woven string bed (zero strings protruding outside the rim!)
  const stringMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf1f5f9, transparent: true, opacity: 0.78 }));
  const unitStringGeo = trackGeo(new THREE.CylinderGeometry(0.0014, 0.0014, 1.0, 4));
  const rimA = 0.1296;
  const rimB = 0.1539;
  for (let i = -6; i <= 6; i += 1) {
    const sx = i * 0.0185;
    const ratio = sx / rimA;
    if (ratio * ratio >= 0.94) continue;
    const len = 2 * rimB * Math.sqrt(1 - ratio * ratio);
    const vStr = new THREE.Mesh(unitStringGeo, stringMat);
    vStr.scale.set(1, len, 1);
    vStr.position.set(sx, 0.270, 0);
    racketGroup.add(vStr);
  }
  for (let j = -7; j <= 7; j += 1) {
    const sy = j * 0.0195;
    const ratio = sy / rimB;
    if (ratio * ratio >= 0.94) continue;
    const len = 2 * rimA * Math.sqrt(1 - ratio * ratio);
    const hStr = new THREE.Mesh(unitStringGeo, stringMat);
    hStr.rotation.z = Math.PI / 2;
    hStr.scale.set(1, len, 1);
    hStr.position.set(0, 0.270 + sy, 0);
    racketGroup.add(hStr);
  }
  propContainers.tennis.add(racketGroup);

  const tennisBallMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.tennisBallMap,
      roughness: 0.85,
      transparent: true,
      opacity: 1,
    })
  );
  const tennisBall = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.036, 18, 14)),
    tennisBallMat
  );
  tennisBall.position.set(-0.71, 1.19, 0.95);
  propContainers.tennis.add(tennisBall);

  // 4. Running Track Lanes
  const trackLineMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.35 })
  );
  const trackLineGeo = trackGeo(new THREE.BoxGeometry(0.028, 0.004, 2.5));
  for (const lx of [-0.42, 0.42]) {
    const line = new THREE.Mesh(trackLineGeo, trackLineMat);
    line.position.set(lx, 0.004, 0);
    propContainers.running.add(line);
  }

  // 5. Cycling (Detailed Profile-Fitted 3D Road Bike with Drop Bars, Brake Hoods, Crank Arms & Rotating Pedals!)
  const bikeFrameMat = trackMat(
    new THREE.MeshPhysicalMaterial({ color: 0x06b6d4, metalness: 0.7, roughness: 0.22, clearcoat: 0.8 })
  );
  const tireMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 }));
  const barTapeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 }));
  const rimChromeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.2 }));
  const wheelGeo = trackGeo(new THREE.TorusGeometry(0.32, 0.022, 12, 36));
  const rimInnerGeo = trackGeo(new THREE.TorusGeometry(0.295, 0.009, 8, 36));
  for (const wz of [-0.52, 0.56]) {
    const w = new THREE.Mesh(wheelGeo, tireMat);
    w.rotation.y = Math.PI / 2;
    w.position.set(0, 0.34, wz);
    propContainers.cycling.add(w);
    const rim = new THREE.Mesh(rimInnerGeo, rimChromeMat);
    rim.rotation.y = Math.PI / 2;
    rim.position.set(0, 0.34, wz);
    propContainers.cycling.add(rim);
  }
  // Carbon road frame diamond + front fork
  propContainers.cycling.add(
    new THREE.Mesh(
      trackGeo(makeCurveTube([[0, 0.34, -0.52], [0, 0.78, -0.15], [0, 0.78, 0.38], [0, 0.34, 0.56]], 0.017, 16, 10)),
      bikeFrameMat
    )
  );
  propContainers.cycling.add(
    new THREE.Mesh(
      trackGeo(makeCurveTube([[0, 0.78, -0.15], [0, 0.34, 0.02], [0, 0.78, 0.38]], 0.017, 12, 10)),
      bikeFrameMat
    )
  );
  propContainers.cycling.add(
    new THREE.Mesh(
      trackGeo(makeCurveTube([[0, 0.34, -0.52], [0, 0.34, 0.02]], 0.013, 6, 8)),
      bikeFrameMat
    )
  );

  // Adjustable Seatpost + Contoured Road Saddle (fitted dynamically to pelvis height!)
  const seatPost = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 1.0, 10)), tireMat);
  propContainers.cycling.add(seatPost);
  const saddleGroup = new THREE.Group();
  const saddleRear = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.145, 0.028, 0.135)), tireMat);
  saddleRear.position.set(0, -0.014, -0.035);
  saddleGroup.add(saddleRear);
  const saddleNose = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.052, 0.022, 0.125)), tireMat);
  saddleNose.position.set(0, -0.022, 0.075);
  saddleGroup.add(saddleNose);
  propContainers.cycling.add(saddleGroup);

  // Adjustable Stem + Drop Handlebar Cockpit with Left/Right Brake Hoods & Levers!
  const bikeCockpitGroup = new THREE.Group();
  propContainers.cycling.add(bikeCockpitGroup);
  const bikeStemMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.014, 0.014, 1.0, 10)), tireMat);
  bikeCockpitGroup.add(bikeStemMesh);
  const bikeCrossBar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.013, 0.013, 1.0, 10)), barTapeMat);
  bikeCrossBar.rotation.z = Math.PI / 2;
  bikeCockpitGroup.add(bikeCrossBar);

  const dropBarMeshGeo = (sideSign: number) =>
    trackGeo(
      makeCurveTube(
        [
          [0, -0.015, -0.085],
          [0, 0, 0],
          [sideSign * 0.004, -0.055, 0.035],
          [sideSign * 0.006, -0.120, 0.0],
          [sideSign * 0.006, -0.125, -0.065],
        ],
        0.013,
        16,
        8
      )
    );
  const leftDropGroup = new THREE.Group();
  const rightDropGroup = new THREE.Group();
  for (const s of [-1, 1]) {
    const grp = s === 1 ? leftDropGroup : rightDropGroup;
    grp.add(new THREE.Mesh(dropBarMeshGeo(s), barTapeMat));
    // Ergonomic rubber brake hood right at (0, 0, 0) where the hand socket locks!
    const hoodBody = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.017, 0.065, 6, 10)), tireMat);
    hoodBody.rotation.x = Math.PI / 2 - 0.18;
    hoodBody.position.set(0, 0.006, 0.005);
    grp.add(hoodBody);
    const brakeLever = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.011, 0.085, 0.014)), rimChromeMat);
    brakeLever.position.set(0, -0.048, 0.044);
    brakeLever.rotation.x = 0.22;
    grp.add(brakeLever);
    bikeCockpitGroup.add(grp);
  }

  // Separate Left/Right Crank Arms, Chainring, Pedal Spindles & Rotating Clipless Pedal Platforms!
  const bikeCrank = new THREE.Group();
  bikeCrank.position.set(0, 0.34, 0.02);
  bikeCrank.add(
    new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.095, 0.095, 0.010, 28)), rimChromeMat).rotateZ(Math.PI / 2)
  );
  const leftCrankArm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.016, 1.0, 0.026)), rimChromeMat);
  const rightCrankArm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.016, 1.0, 0.026)), rimChromeMat);
  const leftSpindle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.007, 0.007, 0.075, 8)), rimChromeMat);
  leftSpindle.rotation.z = Math.PI / 2;
  const rightSpindle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.007, 0.007, 0.075, 8)), rimChromeMat);
  rightSpindle.rotation.z = Math.PI / 2;
  const leftPedalPlat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.085, 0.018, 0.105)), tireMat);
  const rightPedalPlat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.085, 0.018, 0.105)), tireMat);
  propContainers.cycling.add(bikeCrank, leftCrankArm, rightCrankArm, leftSpindle, rightSpindle, leftPedalPlat, rightPedalPlat);

  // 6. Swimming (Glistening Translucent Water Surface + Lane Ropes)
  const waterPlane = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(2.8, 2.9)),
    trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x0284c7,
        transparent: true,
        opacity: 0.26,
        roughness: 0.08,
        metalness: 0.1,
        clearcoat: 1.0,
        side: THREE.DoubleSide,
      })
    )
  );
  waterPlane.rotation.x = -Math.PI / 2;
  waterPlane.position.set(0, 0.86, 0);
  propContainers.swimming.add(waterPlane);
  const laneRopeGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 2.7, 10));
  const laneRopeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35 }));
  for (const rx of [-0.68, 0.68]) {
    const rope = new THREE.Mesh(laneRopeGeo, laneRopeMat);
    rope.rotation.x = Math.PI / 2;
    rope.position.set(rx, 0.86, 0);
    propContainers.swimming.add(rope);
  }

  // 7. Olympic Barbell (Chrome bar, collars, metallic hubs, Blue 20 kg + Yellow 15 kg plates)
  const barbellGroup = new THREE.Group();
  const barShaft = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.015, 0.015, 2.08, 16)), rimChromeMat);
  barShaft.rotation.z = Math.PI / 2;
  barbellGroup.add(barShaft);

  const blue20Mat = trackMat(new THREE.MeshPhysicalMaterial({ color: 0x2563eb, roughness: 0.35, clearcoat: 0.3 }));
  const yellow15Mat = trackMat(new THREE.MeshPhysicalMaterial({ color: 0xeab308, roughness: 0.35, clearcoat: 0.3 }));
  const plate20Geo = trackGeo(new THREE.CylinderGeometry(0.225, 0.225, 0.048, 32));
  const plate15Geo = trackGeo(new THREE.CylinderGeometry(0.195, 0.195, 0.038, 32));
  const hubGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 0.054, 18));

  for (const sx of [-1, 1]) {
    const p20 = new THREE.Mesh(plate20Geo, blue20Mat);
    p20.rotation.z = Math.PI / 2;
    p20.position.set(sx * 0.71, 0, 0);
    p20.castShadow = true;
    barbellGroup.add(p20);

    const h20 = new THREE.Mesh(hubGeo, rimChromeMat);
    h20.rotation.z = Math.PI / 2;
    h20.position.set(sx * 0.71, 0, 0);
    barbellGroup.add(h20);

    const p15 = new THREE.Mesh(plate15Geo, yellow15Mat);
    p15.rotation.z = Math.PI / 2;
    p15.position.set(sx * 0.77, 0, 0);
    p15.castShadow = true;
    barbellGroup.add(p15);
  }
  propContainers.weightlifting.add(barbellGroup);

  // 8. Volleyball
  const volleyballMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: textures.volleyballMap,
      roughness: 0.42,
      clearcoat: 0.2,
      transparent: true,
      opacity: 1,
    })
  );
  const volleyball = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.105, 28, 22)),
    volleyballMat
  );
  volleyball.castShadow = true;
  propContainers.volleyball.add(volleyball);

  // 9. Rowing Ergometer (Monorail, Flywheel, Sliding Seat, Angled Foot Stretchers, Rigid Handle & Chain!)
  const ergoMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.35 }));
  const ergoRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.10, 0.055, 2.05)), ergoMat);
  ergoRail.position.set(0, 0.26, 0.05);
  propContainers.rowing.add(ergoRail);

  const ergoRearLeg = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.26, 0.05)), ergoMat);
  ergoRearLeg.position.set(0, 0.13, -0.92);
  propContainers.rowing.add(ergoRearLeg);
  const ergoFrontLeg = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.34, 0.06)), ergoMat);
  ergoFrontLeg.position.set(0, 0.17, 0.85);
  propContainers.rowing.add(ergoFrontLeg);

  const flywheel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.21, 0.21, 0.08, 28)), bikeFrameMat);
  flywheel.rotation.z = Math.PI / 2;
  flywheel.position.set(0, 0.44, 0.98);
  propContainers.rowing.add(flywheel);

  const slidingSeat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.26, 0.048, 0.22)), tireMat);
  slidingSeat.position.set(0, 0.32, 0);
  propContainers.rowing.add(slidingSeat);

  // Angled Foot Stretchers (-35 deg) with toe straps
  const leftFootStretcher = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.11, 0.024, 0.26)), ergoMat);
  const rightFootStretcher = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.11, 0.024, 0.26)), ergoMat);
  propContainers.rowing.add(leftFootStretcher, rightFootStretcher);

  const rowHandle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.015, 0.015, 0.40, 12)), rimChromeMat);
  rowHandle.rotation.z = Math.PI / 2;
  propContainers.rowing.add(rowHandle);

  const rowChain = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.004, 0.004, 1.0, 6)), rimChromeMat);
  propContainers.rowing.add(rowChain);

  // 10. Sculpted 12oz Leather Boxing Gloves + Thumb Pads + Snug Wrist Cuffs (synced directly to visible hand bones!)
  const gloveGeo = trackGeo(new THREE.SphereGeometry(0.068, 22, 18));
  const gloveThumbGeo = trackGeo(new THREE.SphereGeometry(0.028, 14, 12));
  const cuffGeo = trackGeo(new THREE.CylinderGeometry(0.043, 0.039, 0.076, 16));
  const gloveMat = trackMat(
    new THREE.MeshPhysicalMaterial({ color: 0xb91c1c, roughness: 0.30, metalness: 0.08, clearcoat: 0.48 })
  );
  const cuffMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.72 }));

  const makeGlove = (sideSign: number) => {
    const g = new THREE.Group();
    const m = new THREE.Mesh(gloveGeo, gloveMat);
    m.position.set(0, -0.072, 0.014);
    m.scale.set(0.98, 1.24, 1.15);
    m.castShadow = true;
    g.add(m);
    const thumbPad = new THREE.Mesh(gloveThumbGeo, gloveMat);
    thumbPad.position.set(sideSign * 0.044, -0.056, 0.036);
    thumbPad.scale.set(0.95, 1.35, 1.0);
    g.add(thumbPad);
    const cuff = new THREE.Mesh(cuffGeo, cuffMat);
    cuff.position.set(0, 0.014, 0.004);
    g.add(cuff);
    g.visible = false;
    return g;
  };
  const leftGlove = makeGlove(1);
  const rightGlove = makeGlove(-1);
  propContainers.boxing.add(leftGlove, rightGlove);

  // 11. Padel (Solid 38mm Perforated Carbon Teardrop Paddle + Wrist Lanyard + Ball + Glass Court Wall!)
  const padelFaceTex = createPadelFaceTexture();
  const padelSocket = new THREE.Object3D();
  {
    const D = Math.PI / 180;
    const grip = new THREE.Vector3(0, -0.055, 0.030);
    const shaft = new THREE.Vector3(-Math.cos(18 * D), -Math.sin(18 * D), 0);
    // Continental-Eastern padel grip (-22 deg) for crisp flat/slice control
    const face = new THREE.Vector3(0, 0, 1).applyAxisAngle(shaft, -22 * D);
    const across = new THREE.Vector3().crossVectors(shaft, face);
    padelSocket.position.copy(grip).addScaledVector(shaft, 0.125);
    padelSocket.quaternion.setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(across, shaft, face)
    );
    rightArm.handAnchor.add(padelSocket);
  }

  const padelGroup = new THREE.Group();
  const padelRimMat = trackMat(
    new THREE.MeshPhysicalMaterial({ color: 0x0f172a, metalness: 0.45, roughness: 0.28, clearcoat: 0.7 })
  );
  const padelFaceMat = trackMat(
    new THREE.MeshPhysicalMaterial({ map: padelFaceTex, roughness: 0.42, metalness: 0.15, clearcoat: 0.35 })
  );
  const padelAccentMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.35 }));

  // Compact octagonal padel grip (0.135m) + butt cap + mandatory safety wrist lanyard loop
  const padelHandle = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0155, 0.0155, 0.135, 8, 1, false, -Math.PI / 8)),
    gripMat
  );
  padelHandle.position.set(0, -0.125, 0);
  padelGroup.add(padelHandle);

  const padelButt = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.017, 0.0185, 0.016, 8, 1, false, -Math.PI / 8)),
    buttCapMat
  );
  padelButt.position.set(0, -0.195, 0);
  padelGroup.add(padelButt);

  const padelLanyard = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.025, 0.0026, 6, 18)), padelAccentMat);
  padelLanyard.position.set(0, -0.208, 0.004);
  padelLanyard.rotation.set(0.28, Math.PI / 4, -0.35);
  padelGroup.add(padelLanyard);

  // Iconic open-heart padel throat bridge
  for (const ps of [-1, 1]) {
    const throatLeg = new THREE.Mesh(
      trackGeo(makeCurveTube([[0, -0.058, 0], [ps * 0.042, 0.008, 0], [ps * 0.068, 0.062, 0]], 0.011, 8, 8)),
      padelRimMat
    );
    padelGroup.add(throatLeg);
  }
  const padelHeartBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.072, 0.014, 0.024)), padelAccentMat);
  padelHeartBar.position.set(0, 0.036, 0);
  padelGroup.add(padelHeartBar);

  // Solid 38mm teardrop carbon head with perforated face textures on both sides
  const padelEdge = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1, 1, 0.038, 36)), padelRimMat);
  padelEdge.rotation.x = Math.PI / 2;
  padelEdge.scale.set(0.128, 1, 0.144);
  padelEdge.position.set(0, 0.172, 0);
  padelEdge.castShadow = true;
  padelGroup.add(padelEdge);

  const padelFaceGeo = trackGeo(new THREE.CircleGeometry(1, 36));
  const padelFrontFace = new THREE.Mesh(padelFaceGeo, padelFaceMat);
  padelFrontFace.scale.set(0.122, 0.138, 1);
  padelFrontFace.position.set(0, 0.172, 0.0195);
  padelGroup.add(padelFrontFace);

  const padelBackFace = new THREE.Mesh(padelFaceGeo, padelFaceMat);
  padelBackFace.rotation.y = Math.PI;
  padelBackFace.scale.set(0.122, 0.138, 1);
  padelBackFace.position.set(0, 0.172, -0.0195);
  padelGroup.add(padelBackFace);
  propContainers.padel.add(padelGroup);

  const padelBallMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.tennisBallMap,
      roughness: 0.82,
      transparent: true,
      opacity: 1,
    })
  );
  const padelBall = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.034, 18, 14)),
    padelBallMat
  );
  padelBall.position.set(-0.55, 1.12, 0.85);
  propContainers.padel.add(padelBall);

  // Subtle translucent blue padel glass back-wall court backdrop
  const padelGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.08,
      roughness: 0.12,
      metalness: 0.1,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const padelGlassWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.75, 1.48, 0.014)), padelGlassMat);
  padelGlassWall.position.set(0, 0.74, -0.92);
  propContainers.padel.add(padelGlassWall);
  const padelPostGeo = trackGeo(new THREE.BoxGeometry(0.028, 1.50, 0.032));
  for (const gx of [-0.88, 0.88]) {
    const post = new THREE.Mesh(padelPostGeo, ergoMat);
    post.position.set(gx, 0.75, -0.92);
    propContainers.padel.add(post);
  }
  const padelTopRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.79, 0.028, 0.032)), padelAccentMat);
  padelTopRail.position.set(0, 1.49, -0.92);
  propContainers.padel.add(padelTopRail);

  // 12. Golf (Tour 460cc Titanium Driver locked in BOTH hands + Golf Ball on Wooden Tee + Turf Pad!)
  const golfClubGroup = new THREE.Group();
  const golfShaftMat = trackMat(
    new THREE.MeshPhysicalMaterial({ color: 0x334155, metalness: 0.72, roughness: 0.24, clearcoat: 0.6 })
  );
  const driverCrownMat = trackMat(
    new THREE.MeshPhysicalMaterial({ color: 0x0f172a, metalness: 0.45, roughness: 0.16, clearcoat: 0.95 })
  );
  const driverFaceMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.88, roughness: 0.22 })
  );

  // Rubber tour grip (y in [-0.21, +0.06], left hand at y=0, right hand locked at y=-0.082!)
  const golfGripMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0145, 0.0128, 0.32, 14)), gripMat);
  golfGripMesh.position.set(0, -0.085, 0);
  golfClubGroup.add(golfGripMesh);

  const golfButtCap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0155, 0.0148, 0.014, 14)), padelAccentMat);
  golfButtCap.position.set(0, 0.080, 0);
  golfClubGroup.add(golfButtCap);

  // Tapered graphite driver shaft + hosel ferrule
  const golfShaftMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0072, 0.0046, 0.78, 12)), golfShaftMat);
  golfShaftMesh.position.set(0, -0.60, 0);
  golfShaftMesh.castShadow = true;
  golfClubGroup.add(golfShaftMesh);

  const golfHosel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0068, 0.0078, 0.048, 12)), rimChromeMat);
  golfHosel.position.set(0, -0.995, 0);
  golfClubGroup.add(golfHosel);

  // Sculpted 460cc Titanium Driver Head tilted cleanly to exact 56-deg lie angle so sole sits flat on turf!
  const driverHeadGroup = new THREE.Group();
  driverHeadGroup.position.set(0, -1.015, 0);
  driverHeadGroup.rotation.z = (34 * Math.PI) / 180;
  golfClubGroup.add(driverHeadGroup);

  const driverBody = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.056, 22, 16)), driverCrownMat);
  driverBody.scale.set(1.12, 0.56, 0.84);
  driverBody.position.set(-0.056, 0.014, -0.022);
  driverBody.castShadow = true;
  driverHeadGroup.add(driverBody);

  const driverFace = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.098, 0.050, 0.010)), driverFaceMat);
  driverFace.position.set(-0.056, 0.014, 0.022);
  driverFace.rotation.x = -0.16; // realistic 9.5-deg driver loft!
  driverHeadGroup.add(driverFace);

  const driverAccent = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.068, 0.008, 0.016)), padelAccentMat);
  driverAccent.position.set(-0.060, -0.012, -0.018);
  driverHeadGroup.add(driverAccent);
  propContainers.golf.add(golfClubGroup);

  // Golf Ball + Wooden Tee + Subtle Green Tee-Box Pad
  // Bake all 3 driver-head meshes in golfClubGroup-local space + exact driverFace front marker & normal!
  driverHeadGroup.updateMatrix();
  driverBody.updateMatrix();
  driverFace.updateMatrix();
  driverAccent.updateMatrix();
  const driverHeadToClub = driverHeadGroup.matrix;
  const driverFaceToClub = new THREE.Matrix4().multiplyMatrices(driverHeadToClub, driverFace.matrix);
  const driverFaceMarkerClub = new THREE.Vector3(0, 0, 0.005).applyMatrix4(driverFaceToClub);
  const driverFaceNormalClub = new THREE.Vector3(0, 0, 1)
    .applyMatrix3(new THREE.Matrix3().setFromMatrix4(driverFaceToClub))
    .normalize();
  const driverHeadMeshes = [driverBody, driverFace, driverAccent];
  let totalDriverVerts = 0;
  for (const dm of driverHeadMeshes) {
    totalDriverVerts += (dm.geometry.getAttribute('position') as THREE.BufferAttribute).count;
  }
  const driverHeadVertsClub = new Float32Array(totalDriverVerts * 3);
  {
    const dmMat = new THREE.Matrix4();
    const dmV = new THREE.Vector3();
    let dOff = 0;
    for (const dm of driverHeadMeshes) {
      dmMat.multiplyMatrices(driverHeadToClub, dm.matrix);
      const posAttr = dm.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i += 1) {
        dmV.fromBufferAttribute(posAttr, i).applyMatrix4(dmMat);
        driverHeadVertsClub[dOff++] = dmV.x;
        driverHeadVertsClub[dOff++] = dmV.y;
        driverHeadVertsClub[dOff++] = dmV.z;
      }
    }
  }

  const golfBallMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xf8fafc,
      roughness: 0.25,
      clearcoat: 0.65,
      transparent: true,
      opacity: 1,
    })
  );
  const golfBall = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.024, 18, 14)), golfBallMat);
  golfBall.castShadow = true;
  propContainers.golf.add(golfBall);

  const golfTeeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.6 }));
  const golfTee = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0045, 0.0022, 0.052, 8)), golfTeeMat);
  propContainers.golf.add(golfTee);

  const golfTurfPad = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.18, 28)),
    trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x16a34a,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    )
  );
  golfTurfPad.rotation.x = -Math.PI / 2;
  propContainers.golf.add(golfTurfPad);

  // 13. Breaststroke Swimming Pool Surface & Lane Ropes
  const breastWater = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(2.8, 2.9)),
    trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x0284c7,
        transparent: true,
        opacity: 0.26,
        roughness: 0.08,
        metalness: 0.1,
        clearcoat: 1.0,
        side: THREE.DoubleSide,
      })
    )
  );
  breastWater.rotation.x = -Math.PI / 2;
  breastWater.position.set(0, 0.86, 0);
  propContainers.breaststroke.add(breastWater);
  for (const rx of [-0.68, 0.68]) {
    const rope = new THREE.Mesh(laneRopeGeo, laneRopeMat);
    rope.rotation.x = Math.PI / 2;
    rope.position.set(rx, 0.86, 0);
    propContainers.breaststroke.add(rope);
  }

  // Scratch vectors, matrices & quaternions (zero per-frame GC allocations)
  const scratchColor = new THREE.Color();
  const baseMuscleTint = new THREE.Color(0xffffff);
  const scratchHighlight = new THREE.Color(0x22d3ee);
  const leftSoleWorld = new THREE.Vector3();
  const rightSoleWorld = new THREE.Vector3();
  const trapSocketWorld = new THREE.Vector3();
  const trapSocket = new THREE.Object3D();
  trapSocket.position.set(0, 0.29, -0.065);
  thoraxPivot.add(trapSocket);

  const qPelvisA = new THREE.Quaternion();
  const qPelvisB = new THREE.Quaternion();
  const qPelvisC = new THREE.Quaternion();
  const axX = new THREE.Vector3(1, 0, 0);
  const axY = new THREE.Vector3(0, 1, 0);
  const axZ = new THREE.Vector3(0, 0, 1);
  const strapP0 = new THREE.Vector3();
  const strapP1 = new THREE.Vector3();
  const strapX = new THREE.Vector3();
  const strapY = new THREE.Vector3();
  const strapZ = new THREE.Vector3();
  const strapBasis = new THREE.Matrix4();

  // Floor support & 2-bone analytical IK scratch math (0 allocations per frame!)
  const rootInv = new THREE.Matrix4();
  const footToRoot = new THREE.Matrix4();
  const ikInv = new THREE.Matrix4();
  const ikBasis = new THREE.Matrix4();
  const ikParentToRoot = new THREE.Matrix4();
  const ikLin = new THREE.Matrix3();
  const ikLinInv = new THREE.Matrix3();
  const ikLinT = new THREE.Matrix3();
  const ikTargetW = new THREE.Vector3();
  const ikRay = new THREE.Vector3();
  const ikOffset = new THREE.Vector3();
  const ikBend = new THREE.Vector3();
  const ikProx = new THREE.Vector3();
  const ikDist = new THREE.Vector3();
  const ikHinge = new THREE.Vector3();
  const ikAxisY = new THREE.Vector3();
  const ikAxisZ = new THREE.Vector3();
  const ikQUpper = new THREE.Quaternion();
  const ikQLower = new THREE.Quaternion();
  const ikQRel = new THREE.Quaternion();
  const ikTipQ = new THREE.Quaternion();
  const ikPole = new THREE.Vector3();
  const ikGripH = new THREE.Vector3();
  const ikGripN = new THREE.Vector3();
  const ikGripX = new THREE.Vector3();
  const ikGripY = new THREE.Vector3();
  const cylMid = new THREE.Vector3();
  const cylDir = new THREE.Vector3();
  const cylPtA = new THREE.Vector3();
  const cylPtB = new THREE.Vector3();
  const tmpV1 = new THREE.Vector3();
  const tmpV2 = new THREE.Vector3();
  const tmpV3 = new THREE.Vector3();
  const postLockLWorld = new THREE.Vector3();
  const postLockRWorld = new THREE.Vector3();
  const postLockShaftWorld = new THREE.Vector3();
  const postLockHandQL = new THREE.Quaternion();
  const postLockHandQR = new THREE.Quaternion();
  const postLockFootQ = new THREE.Quaternion();
  const postLockCleatW = new THREE.Vector3();
  const propGripWorld = new THREE.Vector3();
  const propHandWorldQ = new THREE.Quaternion();
  const supportDirWorld = new THREE.Vector3();
  const supportPtWorld = new THREE.Vector3();
  const instepPosW = new THREE.Vector3();
  const instepNormW = new THREE.Vector3();
  const trapShelfWorld = new THREE.Vector3();
  const gloveWorldPos = new THREE.Vector3();
  const gloveWorldQ = new THREE.Quaternion();
  const rootQuatInv = new THREE.Quaternion();
  const neckClearCtr = new THREE.Vector3();
  const neckClearSeg = new THREE.Vector3();
  const neckClearDiff = new THREE.Vector3();
  const rowForearmVec = new THREE.Vector3();
  const rowPalmAligned = new THREE.Vector3();
  const racketMat = new THREE.Matrix4();
  const racketLin = new THREE.Matrix3();
  const racketLinInvT = new THREE.Matrix3();

  // Constant local sockets (verified directly on rendered meshes!)
  const ZERO_VEC = new THREE.Vector3(0, 0, 0);
  const GRIP_SOCKET = new THREE.Vector3(0, -0.055, 0.030);
  const GLOVE_SOCKET = new THREE.Vector3(0, -0.058, 0.015);
  const CLEAT_SOCKET = new THREE.Vector3(0, -0.03644, 0.10104);
  const FOREFOOT_SOCKET = new THREE.Vector3(0, -0.036, 0.14);
  const BIKE_HOOD_TANGENT = new THREE.Vector3(0, 0.54, 0.84).normalize();
  const BARBELL_PALM_N = new THREE.Vector3(0, -0.34, 0.94).normalize();
  const ROW_PALM_N = new THREE.Vector3(0, -0.96, -0.20).normalize();
  const BBALL_DIR = new THREE.Vector3(0, 0.82, 0.57).normalize();
  const VBALL_DIR = new THREE.Vector3(0, -0.22, 1.0).normalize();
  const PADEL_TARGET_N = new THREE.Vector3(0.05, 0.12, 1.0).normalize();
  const GOLF_AXIS = new THREE.Vector3(0, Math.cos((57 * Math.PI) / 180), Math.sin((57 * Math.PI) / 180)).normalize();
  const GOLF_Y0 = new THREE.Vector3(0, Math.sin((57 * Math.PI) / 180), -Math.cos((57 * Math.PI) / 180)).normalize();
  const GOLF_Z0 = new THREE.Vector3(1, 0, 0);
  const GOLF_X0 = new THREE.Vector3().crossVectors(GOLF_Y0, GOLF_Z0).normalize();
  const GOLF_Q_BASE = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(GOLF_X0, GOLF_Y0, GOLF_Z0)
  );
  const GOLF_ARM_V = new THREE.Vector3(0, -0.255, 0.155);

  // Collect hand palm/finger bone meshes (excluding boxing gloves) for exact surface-tangent ball contact!
  const collectHandMeshes = (handAnchor: THREE.Object3D, exclude: THREE.Object3D): THREE.Mesh[] => {
    const out: THREE.Mesh[] = [];
    handAnchor.traverse((obj) => {
      if (obj === exclude || obj.parent === exclude) return;
      if ((obj as THREE.Mesh).isMesh) out.push(obj as THREE.Mesh);
    });
    return out;
  };
  const rightHandSurfaceMeshes = collectHandMeshes(rightArm.handAnchor, rightGlove);

  // C2 quintic smoothstep S(u) = 6u^5 - 15u^4 + 10u^3
  const smooth5 = (u: number): number => {
    const c = Math.max(0, Math.min(1, u));
    return c * c * c * (c * (c * 6 - 15) + 10);
  };

  // Profile-cached sport fits & impact landmarks (zero per-frame allocations!)
  let cachedBikeAnthKey = '';
  let bikeCrankR = 0.165;
  let bikePelvisY = 1.08;
  let bikePelvisZ = -0.16;
  const bikeHoodLeft = new THREE.Vector3(0.206, 0.95, 0.576);
  const bikeHoodRight = new THREE.Vector3(-0.206, 0.95, 0.576);

  let cachedTennisAnthKey = '';
  const cachedTennisImpact = new THREE.Vector3(-0.712, 1.194, 0.948);

  let cachedPadelAnthKey = '';
  const cachedPadelImpact = new THREE.Vector3(-0.56, 1.10, 0.84);

  let cachedFootballAnthKey = '';
  const cachedFootballBall = new THREE.Vector3(-0.205, 0.114, 0.564);
  const cachedFootballAnkle = new THREE.Vector3(-0.205, 0.18, 0.42);
  const cachedFootballPlant = new THREE.Vector3(0.08, 0.04, 0.20);

  let cachedBasketballAnthKey = '';
  const cachedBasketballRelease = new THREE.Vector3(-0.14, 2.05, 0.28);

  let cachedVolleyballAnthKey = '';
  const cachedVolleyballContact = new THREE.Vector3(-0.18, 2.35, 0.22);

  let cachedBoxingAnthKey = '';
  const cachedBoxingLeftForefoot = new THREE.Vector3(0.14, 0.002, 0.18);
  const cachedBoxingRightForefoot = new THREE.Vector3(-0.14, 0.002, -0.18);

  let cachedGolfAnthKey = '';
  let cachedGolfClubScale = 0.92;
  let cachedGolfDropY = 0;
  const cachedGolfG0 = new THREE.Vector3(0, 0.82, 0.18);
  const cachedGolfTeePos = new THREE.Vector3(0.08, 0.056, 0.58);
  const cachedGolfLaunchDir = new THREE.Vector3(1, 0.22, -0.04).normalize();

  // Extra scratch math for multi-sport IK & prop solvers (zero GC per frame)
  const golfQClub = new THREE.Quaternion();
  const golfQSpin = new THREE.Quaternion();
  const golfAxisX = new THREE.Vector3();
  const golfClubS = new THREE.Vector3();
  const golfClubF = new THREE.Vector3();
  const golfForearmEst = new THREE.Vector3();
  const golfPalmN = new THREE.Vector3();
  const golfHDes = new THREE.Vector3();
  const golfPoleRoot = new THREE.Vector3();
  const golfCrossTmp = new THREE.Vector3();
  const golfProjTmp = new THREE.Vector3();
  const golfShL = new THREE.Vector3();
  const golfShR = new THREE.Vector3();
  const golfAuthGrip = new THREE.Vector3();
  const golfOR = new THREE.Vector3();
  const golfMid = new THREE.Vector3();
  const golfFront = new THREE.Vector3();
  const golfRotV0 = new THREE.Vector3();
  const golfRotV = new THREE.Vector3();
  const golfP = new THREE.Vector3();
  const golfA = new THREE.Vector3();
  const golfTrial = new THREE.Vector3();
  const golfLo = new THREE.Vector3();
  const golfHi = new THREE.Vector3();
  const golfTipQL = new THREE.Quaternion();
  const golfTipQR = new THREE.Quaternion();
  const golfLinInvL = new THREE.Matrix3();
  const golfLinInvR = new THREE.Matrix3();
  const golfCheckE = new THREE.Vector3();
  const golfCheckL = new THREE.Vector3();
  const golfCheckW = new THREE.Vector3();
  const footQScratch = new THREE.Quaternion();
  const footQScratchB = new THREE.Quaternion();
  const footQPelvInv = new THREE.Quaternion();
  const footOffScratch = new THREE.Vector3();
  const fkUpperQ = new THREE.Quaternion();
  const fkLowerQ = new THREE.Quaternion();
  const fkTwistQ = new THREE.Quaternion();
  const fkTipQ = new THREE.Quaternion();
  const padelBlendQ = new THREE.Quaternion();
  const padelTargetQ = new THREE.Quaternion();
  const supportMat = new THREE.Matrix4();
  const rowParentInv = new THREE.Matrix4();
  const rowLinInv = new THREE.Matrix3();
  const rowVecA = new THREE.Vector3();
  const rowVecB = new THREE.Vector3();
  const crawlShW = new THREE.Vector3();
  const crawlWTarget = new THREE.Vector3();
  const crawlETarget = new THREE.Vector3();
  const crawlPoleP = new THREE.Vector3();
  const crawlTipQ = new THREE.Quaternion();
  const cheekLocal = new THREE.Vector3();
  const cheekNormLocal = new THREE.Vector3();
  const cheekTargetRoot = new THREE.Vector3();
  const triA = new THREE.Vector3();
  const triB = new THREE.Vector3();
  const triC = new THREE.Vector3();
  const triN = new THREE.Vector3();
  const triCentroid = new THREE.Vector3();
  const triM4 = new THREE.Matrix4();

  // Sex & Age morphing target colors (zero per-frame allocations)
  const hairMaleYoung = new THREE.Color(0x3e2b20);
  const hairFemaleYoung = new THREE.Color(0x523424);
  const hairSilver = new THREE.Color(0xdce2ea);
  const hairSheenYoung = new THREE.Color(0x7a5944);
  const hairSheenSilver = new THREE.Color(0xf8fafc);
  const browYoung = new THREE.Color(0x3b2a20);
  const browSilver = new THREE.Color(0xc2cad4);
  const boneYoung = new THREE.Color(0xf3e9d6);
  const boneAged = new THREE.Color(0xdfd0b2);

  const placeCylinderBetween = (mesh: THREE.Mesh, pA: THREE.Vector3, pB: THREE.Vector3) => {
    cylMid.addVectors(pA, pB).multiplyScalar(0.5);
    cylDir.subVectors(pB, pA);
    const len = Math.max(1e-4, cylDir.length());
    cylDir.divideScalar(len);
    mesh.position.copy(cylMid);
    mesh.quaternion.setFromUnitVectors(axY, cylDir);
    mesh.scale.set(1, len, 1);
  };

  /**
   * Exact minimum Y of ALL physical foot meshes (arched foot tube + calcaneus heel + 5 toes!)
   * in pedestal (`root`) coordinates, guaranteeing ZERO vertices of ANY foot mesh dip below floor!
   */
  const minFootY = (
    leg: LegRig,
    rInv: THREE.Matrix4,
    outContact: THREE.Vector3
  ): number => {
    footToRoot.multiplyMatrices(rInv, leg.anklePivot.matrixWorld);
    const e = footToRoot.elements;
    const verts = leg.footVertsAnkle;
    let minY = Infinity;
    let bestX = 0;
    let bestZ = 0;
    for (let i = 0; i < verts.length; i += 3) {
      const px = verts[i];
      const py = verts[i + 1];
      const pz = verts[i + 2];
      const y = e[1] * px + e[5] * py + e[9] * pz + e[13];
      if (y < minY) {
        minY = y;
        bestX = e[0] * px + e[4] * py + e[8] * pz + e[12];
        bestZ = e[2] * px + e[6] * py + e[10] * pz + e[14];
      }
    }
    outContact.set(bestX, minY, bestZ);
    return minY;
  };

  /**
   * Minimum Y of all physical foot/heel/toe vertices in unscaled ankle coordinates after rotating by `qFoot`.
   */
  const lowestRotatedFootY = (leg: LegRig, qFoot: THREE.Quaternion): number => {
    const verts = leg.footVertsAnkle;
    let minY = Infinity;
    for (let i = 0; i < verts.length; i += 3) {
      tmpV1.set(verts[i], verts[i + 1], verts[i + 2]).applyQuaternion(qFoot);
      if (tmpV1.y < minY) minY = tmpV1.y;
    }
    return minY;
  };

  /**
   * Finds the exact rendered hand-surface vertex (palm + fingers) maximizing dot(v_root, dirRoot),
   * eliminating ball air-gaps & hand penetration in Basketball & Volleyball!
   */
  const findHandSupportPoint = (
    meshes: THREE.Mesh[],
    dirRoot: THREE.Vector3,
    rInv: THREE.Matrix4,
    outPt: THREE.Vector3
  ) => {
    let bestDot = -Infinity;
    let bx = 0;
    let by = 0;
    let bz = 0;
    for (let m = 0; m < meshes.length; m += 1) {
      const mesh = meshes[m];
      supportMat.multiplyMatrices(rInv, mesh.matrixWorld);
      const e = supportMat.elements;
      const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i += 1) {
        const px = pos.getX(i);
        const py = pos.getY(i);
        const pz = pos.getZ(i);
        const rx = e[0] * px + e[4] * py + e[8] * pz + e[12];
        const ry = e[1] * px + e[5] * py + e[9] * pz + e[13];
        const rz = e[2] * px + e[6] * py + e[10] * pz + e[14];
        const d = rx * dirRoot.x + ry * dirRoot.y + rz * dirRoot.z;
        if (d > bestDot) {
          bestDot = d;
          bx = rx;
          by = ry;
          bz = rz;
        }
      }
    }
    outPt.set(bx, by, bz);
  };

  const boneFrame = (out: THREE.Quaternion, hingeX: THREE.Vector3, dir: THREE.Vector3) => {
    ikAxisY.copy(dir).normalize().negate(); // bind bones point down -Y
    ikAxisZ.crossVectors(hingeX, ikAxisY).normalize();
    out.setFromRotationMatrix(ikBasis.makeBasis(hingeX, ikAxisY, ikAxisZ));
  };

  /**
   * Computes exact target hand/grip quaternion in `parent` coordinates preserving both
   * physical shaft tangent (`shaftRoot`) and palm normal (`palmNormalRoot`) under non-uniform scaling!
   */
  const computeGripTipQ = (
    parent: THREE.Object3D,
    shaftRoot: THREE.Vector3,
    palmNormalRoot: THREE.Vector3,
    sideSign: number,
    outTipQ: THREE.Quaternion
  ) => {
    parent.updateWorldMatrix(true, false);
    rootInv.copy(root.matrixWorld).invert();
    ikParentToRoot.multiplyMatrices(rootInv, parent.matrixWorld);
    ikLin.setFromMatrix4(ikParentToRoot);
    ikLinInv.copy(ikLin).invert();
    ikLinT.copy(ikLin).transpose();

    ikGripH.copy(shaftRoot).applyMatrix3(ikLinInv).normalize();
    ikGripN.copy(palmNormalRoot).applyMatrix3(ikLinT).normalize();
    ikGripN.addScaledVector(ikGripH, -ikGripN.dot(ikGripH)).normalize();

    ikGripX.copy(ikGripH).multiplyScalar(sideSign);
    ikGripY.crossVectors(ikGripN, ikGripH).normalize().multiplyScalar(sideSign);
    outTipQ.setFromRotationMatrix(ikBasis.makeBasis(ikGripX, ikGripY, ikGripN));
  };

  /**
   * Zero-allocation exact 3D 2-bone analytical IK in proximal joint's parent coordinates.
   * Removes inherited non-uniform anthropometry scaling & shear cleanly; splits forearm twist!
   */
  const solveContact = (
    upper: THREE.Object3D,
    lower: THREE.Object3D,
    tip: THREE.Object3D,
    targetRoot: THREE.Vector3,
    socket: THREE.Vector3,
    tipQ: THREE.Quaternion,
    pole: THREE.Vector3,
    isArm: boolean,
    twistPivot?: THREE.Object3D
  ): boolean => {
    const parent = upper.parent;
    if (!parent) return false;
    root.updateWorldMatrix(true, false);
    parent.updateWorldMatrix(true, false);
    ikTargetW.copy(targetRoot).applyMatrix4(root.matrixWorld);
    ikInv.copy(parent.matrixWorld).invert();

    ikRay.copy(ikTargetW).applyMatrix4(ikInv).sub(upper.position);
    ikRay.sub(ikOffset.copy(socket).applyQuaternion(tipQ));

    let d = ikRay.length();
    const a = -lower.position.y;
    const b = -tip.position.y;
    const minReach = Math.abs(a - b) + 1e-4;
    const maxReach = a + b - 1e-4;
    if (d < 1e-8) return false;
    ikRay.multiplyScalar(1 / d);
    if (d < minReach) d = minReach;
    else if (d > maxReach) d = maxReach;

    ikBend.copy(pole).addScaledVector(ikRay, -pole.dot(ikRay));
    if (ikBend.lengthSq() < 1e-10) {
      ikBend.set(Math.abs(ikRay.x) < 0.8 ? 1 : 0, Math.abs(ikRay.x) < 0.8 ? 0 : 1, 0);
      ikBend.addScaledVector(ikRay, -ikBend.dot(ikRay));
    }
    ikBend.normalize();

    const along = (a * a - b * b + d * d) / (2 * d);
    const height = Math.sqrt(Math.max(0, a * a - along * along));
    ikProx.copy(ikRay).multiplyScalar(along).addScaledVector(ikBend, height);
    ikDist.copy(ikRay).multiplyScalar(d).sub(ikProx);

    ikHinge.crossVectors(ikBend, ikRay).normalize();
    if (isArm) ikHinge.negate(); // elbow flexes around -X, knee around +X
    boneFrame(ikQUpper, ikHinge, ikProx);
    boneFrame(ikQLower, ikHinge, ikDist);

    upper.quaternion.copy(ikQUpper);
    lower.quaternion.copy(ikQUpper).invert().multiply(ikQLower);
    if (twistPivot) {
      ikQRel.copy(ikQLower).invert().multiply(tipQ);
      const tau = 2 * Math.atan2(ikQRel.y, ikQRel.w);
      twistPivot.quaternion.setFromAxisAngle(axY, tau);
      tip.quaternion.setFromAxisAngle(axY, -tau).multiply(ikQRel);
    } else {
      tip.quaternion.copy(ikQLower).invert().multiply(tipQ);
    }
    return true;
  };

  /**
   * Synchronizes any rigid world-frame hand-held prop (Tennis or Padel) directly onto the visible GLB
   * curled-finger grip pocket (falling back cleanly to procedural `handAnchor` if GLB isn't visible).
   */
  const syncRigidHandProp = (
    propGroup: THREE.Group,
    socket: THREE.Object3D,
    handAnchor: THREE.Object3D,
    handleOffsetAlongY: number
  ) => {
    root.updateMatrixWorld(true);
    rootInv.copy(root.matrixWorld).invert();
    const activeRig = getActiveSkinRig(activeIsFemale);
    if (
      activeRig &&
      activeRig.group.visible &&
      activeRig.getHandGripWorld('r', propGripWorld, propHandWorldQ)
    ) {
      root.getWorldQuaternion(rootQuatInv).invert();
      ikTargetW.copy(propGripWorld).applyMatrix4(rootInv);
      propGroup.quaternion.copy(rootQuatInv).multiply(propHandWorldQ).multiply(socket.quaternion);
      tmpV2.set(0, 1, 0).applyQuaternion(propGroup.quaternion);
      propGroup.position.copy(ikTargetW).addScaledVector(tmpV2, handleOffsetAlongY);
      propGroup.updateMatrixWorld(true);
      return;
    }

    racketMat.multiplyMatrices(rootInv, socket.matrixWorld);
    racketLin.setFromMatrix4(racketMat);
    racketLinInvT.copy(racketLin).invert().transpose();

    // Y = normalize(A * ey), Z = normalize(A^-T * ez), X = Y x Z
    tmpV2.set(0, 1, 0).applyMatrix3(racketLin).normalize();
    tmpV3.set(0, 0, 1).applyMatrix3(racketLinInvT).normalize();
    tmpV3.addScaledVector(tmpV2, -tmpV3.dot(tmpV2)).normalize();
    tmpV1.crossVectors(tmpV2, tmpV3).normalize();

    ikTargetW.copy(GRIP_SOCKET).applyMatrix4(handAnchor.matrixWorld).applyMatrix4(rootInv);
    propGroup.position.copy(ikTargetW).addScaledVector(tmpV2, handleOffsetAlongY);
    propGroup.quaternion.setFromRotationMatrix(ikBasis.makeBasis(tmpV1, tmpV2, tmpV3));
    propGroup.updateMatrixWorld(true);
  };

  /**
   * Computes exact right-hand support surface along `dirRoot` on the visible GLB athlete hand
   * (falling back cleanly to procedural right hand when GLB skin rig isn't active).
   */
  const getVisibleRightHandSupport = (dirRoot: THREE.Vector3, outRoot: THREE.Vector3) => {
    const activeRig = getActiveSkinRig(activeIsFemale);
    if (activeRig && activeRig.group.visible) {
      supportDirWorld.copy(dirRoot).transformDirection(root.matrixWorld).normalize();
      if (activeRig.getPalmSurfaceWorld('r', supportDirWorld, supportPtWorld)) {
        outRoot.copy(supportPtWorld).applyMatrix4(rootInv);
        return;
      }
    }
    findHandSupportPoint(rightHandSurfaceMeshes, dirRoot, rootInv, outRoot);
  };

  /**
   * Synchronizes the Padel carbon racket with controlled face orientation near .54 contact
   * (blends cleanly toward N = normalize(0.05, 0.12, 1) over .49-.53 and back off over .55-.62!).
   */
  const syncPadelRacket = (phase01: number) => {
    syncRigidHandProp(padelGroup, padelSocket, rightArm.handAnchor, 0.125);
    const wIn = smooth5((phase01 - 0.49) / 0.04);
    const wOut = 1 - smooth5((phase01 - 0.55) / 0.07);
    const wFace = wIn * wOut;
    if (wFace > 1e-4) {
      // Preserve rigid grip point ikTargetW while orienting face cleanly toward PADEL_TARGET_N
      tmpV2.set(0, 1, 0).applyQuaternion(padelGroup.quaternion);
      tmpV2.addScaledVector(PADEL_TARGET_N, -tmpV2.dot(PADEL_TARGET_N));
      if (tmpV2.lengthSq() < 1e-6) tmpV2.set(0, 1, 0);
      tmpV2.normalize();
      tmpV1.crossVectors(tmpV2, PADEL_TARGET_N).normalize();
      padelTargetQ.setFromRotationMatrix(ikBasis.makeBasis(tmpV1, tmpV2, PADEL_TARGET_N));
      padelBlendQ.copy(padelGroup.quaternion).slerp(padelTargetQ, wFace);
      padelGroup.quaternion.copy(padelBlendQ);
      tmpV2.set(0, 1, 0).applyQuaternion(padelBlendQ);
      padelGroup.position.copy(ikTargetW).addScaledVector(tmpV2, 0.125);
      padelGroup.updateMatrixWorld(true);
    }
  };

  /**
   * Constraint-tested Golf Driver Swing Solver:
   * - Forefoot-planted Lead leg (flat, yaw +14 deg) & Trail leg (pivots up onto toe around fixed forefoot!)
   * - Tilted 57-deg driver swing plane with exact profile-fitted shaft length & >= 20mm floor clearance
   * - Exact dual-hand IK locking BOTH left and right hands onto the black grip at 0.00 mm residual!
   */
  const solveGolfRig = (
    phase01: number,
    H: number,
    T: number,
    fitMode: boolean
  ) => {
    const D = Math.PI / 180;
    const gTrack = sampleGolfTrack(phase01);

    // 1. Solve forefoot-planted legs for both Lead (s=+1) and Trail (s=-1)
    const applyGolfLegs = (dropY: number) => {
      pelvisPivot.position.set(gTrack.pelvisX, gTrack.pelvisY - dropY / H, 0);
      root.updateMatrixWorld(true);
      footQPelvInv.copy(pelvisPivot.quaternion).invert();

      for (const s of [-1, 1]) {
        const leg = s === 1 ? leftLeg : rightLeg;
        const yawRad = (s === 1 ? 14 : gTrack.trailFootYawDeg) * D;
        const pitchRad = (s === 1 ? 0 : gTrack.trailFootPitchDeg) * D;
        footQScratch.setFromAxisAngle(axY, yawRad);
        footQScratchB.setFromAxisAngle(axX, pitchRad);
        footQScratch.multiply(footQScratchB);

        footOffScratch.copy(FOREFOOT_SOCKET).applyQuaternion(footQScratch);
        const low = lowestRotatedFootY(leg, footQScratch);
        tmpV1.set(
          (s * 0.19 - footOffScratch.x) * T,
          0.002001 - H * low,
          (0.11 - footOffScratch.z) * T
        );
        ikTipQ.copy(footQPelvInv).multiply(footQScratch);
        ikPole.set(s * 0.23, 0, 1).applyQuaternion(footQPelvInv).normalize();
        solveContact(leg.hipPivot, leg.kneePivot, leg.anklePivot, tmpV1, ZERO_VEC, ikTipQ, ikPole, false);
      }
      root.updateMatrixWorld(true);
    };

    applyGolfLegs(fitMode ? 0 : cachedGolfDropY);
    rootInv.copy(root.matrixWorld).invert();

    // Record pre-IK left GRIP_SOCKET as authoredGrip seed
    golfAuthGrip.copy(GRIP_SOCKET).applyMatrix4(leftArm.handAnchor.matrixWorld).applyMatrix4(rootInv);
    leftArm.shoulderPivot.getWorldPosition(golfShL);
    golfShL.applyMatrix4(rootInv);
    rightArm.shoulderPivot.getWorldPosition(golfShR);
    golfShR.applyMatrix4(rootInv);

    // 2. Double-pendulum tilted 57-deg swing-plane club orientation Q(p) with radial wrist cock, PGA forearm roll & wrap-around finish!
    const armPhiRad = gTrack.armPhiDeg * D;
    const clubPhiRad = gTrack.clubPhiDeg * D;
    const wrapYawRad = gTrack.clubWrapYawDeg * D;
    golfQSpin.setFromAxisAngle(GOLF_AXIS, clubPhiRad);
    golfQClub.copy(golfQSpin).multiply(GOLF_Q_BASE);
    if (Math.abs(wrapYawRad) > 1e-4) {
      footQScratch.setFromAxisAngle(axY, wrapYawRad);
      golfQClub.premultiply(footQScratch);
    }
    // Authentic PGA forearm release roll around club's own longitudinal shaft (+Y_club):
    // exactly 0° at .54 impact (100% square clubface!), smoothly toe-up on backswing & follow-through!
    const shaftRollRad = Math.atan((clubPhiRad - 4 * D) * 1.15) * (95 / 90);
    if (Math.abs(shaftRollRad) > 1e-5) {
      footQScratch.setFromAxisAngle(axY, shaftRollRad);
      golfQClub.multiply(footQScratch);
    }

    if (fitMode) {
      // Profile-fit driver length k & pelvis drop at .54 impact so head meets realistic tee height!
      cachedGolfG0
        .addVectors(golfShL, golfShR)
        .multiplyScalar(0.5)
        .add(tmpV1.set(-0.082 * T, -0.448 * Math.min(H, 1.0), 0.182 * T));
      tmpV2.copy(driverFaceMarkerClub).applyQuaternion(golfQClub);
      const dy = Math.max(0.35, -tmpV2.y);
      const kFit = Math.min(1.13, Math.max(0.72, (cachedGolfG0.y - 0.085) / dy));
      const dropFit = cachedGolfG0.y - 0.085 - kFit * dy;
      cachedGolfClubScale = kFit;
      cachedGolfDropY = dropFit;
      cachedGolfG0.y -= dropFit;

      // Re-solve planted legs with final dropFit and refresh shoulder/authoredGrip landmarks
      applyGolfLegs(dropFit);
      rootInv.copy(root.matrixWorld).invert();
      golfAuthGrip.copy(GRIP_SOCKET).applyMatrix4(leftArm.handAnchor.matrixWorld).applyMatrix4(rootInv);
      leftArm.shoulderPivot.getWorldPosition(golfShL);
      golfShL.applyMatrix4(rootInv);
      rightArm.shoulderPivot.getWorldPosition(golfShR);
      golfShR.applyMatrix4(rootInv);
    }

    const k = cachedGolfClubScale;
    // Clean 9.2cm stacked dual-hand grip separation (Lead Left at y=0, Trail Right at y=-0.092*k -> zero finger clash!)
    golfOR.set(0, -0.092 * k, 0).applyQuaternion(golfQClub);

    // Exact floor clearance constraint across ALL 3 driver-head meshes' vertices (min head Y >= +20.2 mm!)
    let minHeadVertY = Infinity;
    for (let i = 0; i < driverHeadVertsClub.length; i += 3) {
      tmpV1.set(driverHeadVertsClub[i], driverHeadVertsClub[i + 1], driverHeadVertsClub[i + 2]).applyQuaternion(golfQClub);
      if (tmpV1.y < minHeadVertY) minHeadVertY = tmpV1.y;
    }
    const minGripY = 0.0202 - k * minHeadVertY;

    // 3. Build physiologically constrained root-space hand orientations for BOTH Lead (L) & Trail (R) hands
    //    wrapping cleanly around cylindrical grip shaft (+Y_club) while capping wrist flexion/ulnar bend <= 36°!
    golfClubS.set(0, 1, 0).applyQuaternion(golfQClub).normalize(); // butt-cap shaft axis
    golfClubF.set(0, 0, 1).applyQuaternion(golfQClub).normalize(); // clubface normal (perp to shaft)
    const buildPhysGolfHandTipQ = (
      parent: THREE.Object3D,
      sideSign: number,
      shPosRoot: THREE.Vector3,
      gripPosRoot: THREE.Vector3,
      poleParentX: number,
      poleParentY: number,
      poleParentZ: number,
      outTipQ: THREE.Quaternion,
      outLinInv: THREE.Matrix3
    ) => {
      parent.updateWorldMatrix(true, false);
      ikParentToRoot.multiplyMatrices(rootInv, parent.matrixWorld);
      ikLin.setFromMatrix4(ikParentToRoot);
      outLinInv.copy(ikLin).invert();
      ikLinT.copy(ikLin).transpose();

      // Exact 2-bone analytical forearm direction estimate in root space matching solveContact
      golfPoleRoot.set(poleParentX, poleParentY, poleParentZ).normalize().applyMatrix3(ikLin).normalize();
      golfForearmEst.subVectors(gripPosRoot, shPosRoot);
      const rawD = golfForearmEst.length();
      if (rawD > 1e-4) {
        const aLen = 0.285 * Math.min(H, 1.15);
        const bLen = 0.248 * Math.min(H, 1.15);
        const dClamped = Math.max(Math.abs(aLen - bLen) + 0.01, Math.min(aLen + bLen - 0.005, rawD));
        golfForearmEst.multiplyScalar(1 / rawD); // unit shoulder -> grip
        golfProjTmp.copy(golfPoleRoot).addScaledVector(golfForearmEst, -golfPoleRoot.dot(golfForearmEst));
        if (golfProjTmp.lengthSq() > 1e-8) {
          golfProjTmp.normalize();
          const along = (aLen * aLen - bLen * bLen + dClamped * dClamped) / (2 * dClamped);
          const height = Math.sqrt(Math.max(0, aLen * aLen - along * along));
          // forearm vector = grip - elbow = (d - along)*u - height*bend
          golfForearmEst.multiplyScalar(dClamped - along).addScaledVector(golfProjTmp, -height).normalize();
        }
      } else {
        golfForearmEst.set(0, -1, 0);
      }

      // Ideal opposing palm normal perpendicular to club shaft S (-F for Lead Left, +F for Trail Right)
      golfPalmN.copy(golfClubF).multiplyScalar(-sideSign);
      // Keep palm normal strictly perp to shaft S while smoothly capping out-of-plane wrist flexion/extension <= 15°
      const maxSinFlex = 0.258; // sin(15°)
      const fDotP = golfForearmEst.dot(golfPalmN);
      if (Math.abs(fDotP) > maxSinFlex) {
        // Rotate palmN around shaft S toward the zero-flexion normal N0 = normalize(S x fEst)
        golfCrossTmp.crossVectors(golfClubS, golfForearmEst);
        if (golfCrossTmp.lengthSq() > 1e-6) {
          golfCrossTmp.normalize();
          if (golfCrossTmp.dot(golfPalmN) < 0) golfCrossTmp.negate();
          // Solve for minimal rotation angle around S bringing |fEst · palmN| <= maxSinFlex
          const fPerpLen = Math.sqrt(Math.max(1e-6, 1 - Math.pow(golfForearmEst.dot(golfClubS), 2)));
          const targetSin = Math.min(1, maxSinFlex / fPerpLen);
          const curCos = Math.max(-1, Math.min(1, golfPalmN.dot(golfCrossTmp)));
          const curAngle = Math.acos(curCos);
          const maxAllowedAngle = Math.asin(targetSin);
          if (curAngle > maxAllowedAngle && curAngle > 1e-5) {
            const blend = 1 - maxAllowedAngle / curAngle;
            golfPalmN.lerp(golfCrossTmp, blend).addScaledVector(golfClubS, -golfPalmN.dot(golfClubS)).normalize();
          }
        }
      }

      // Project forearm into palm plane (perp to palmN) and cock slightly (<= 22°) toward down-shaft (-S)
      golfHDes.copy(golfForearmEst).addScaledVector(golfPalmN, -golfForearmEst.dot(golfPalmN));
      if (golfHDes.lengthSq() < 1e-6) {
        golfHDes.copy(golfClubS).negate();
      } else {
        golfHDes.normalize();
      }
      // Down-shaft (-S) also lies in palm plane since palmN ⊥ S!
      golfProjTmp.copy(golfClubS).negate();
      const cosAng = Math.max(-1, Math.min(1, golfHDes.dot(golfProjTmp)));
      const angToShaft = Math.acos(cosAng);
      const maxCockRad = 18 * D;
      if (angToShaft > 1e-4) {
        const stepRad = Math.min(maxCockRad, angToShaft * 0.45);
        // Rotate golfHDes toward -S by stepRad in the palm plane
        golfCrossTmp.copy(golfProjTmp).addScaledVector(golfHDes, -cosAng);
        if (golfCrossTmp.lengthSq() > 1e-8) {
          golfCrossTmp.normalize();
          golfHDes.multiplyScalar(Math.cos(stepRad)).addScaledVector(golfCrossTmp, Math.sin(stepRad)).normalize();
        }
      }

      // Convert root-space (hDesired = -Y_hand, palmN = +Z_hand) into exact parent-space tip quaternion:
      // X_hand = palmN x hDesired, so ikGripH = sideSign * X_hand gives -Y_hand === hDesired on BOTH sides!
      golfAxisX.crossVectors(golfPalmN, golfHDes).normalize();
      ikGripX.copy(golfAxisX).applyMatrix3(outLinInv).normalize();
      ikGripN.copy(golfPalmN).applyMatrix3(ikLinT).normalize();
      ikGripN.addScaledVector(ikGripX, -ikGripN.dot(ikGripX)).normalize();
      ikGripY.crossVectors(ikGripN, ikGripX).normalize();
      outTipQ.setFromRotationMatrix(ikBasis.makeBasis(ikGripX, ikGripY, ikGripN));
    };

    // 4. Construct tilted swing-arc grip path P + bisect A -> P to guarantee exact dual-hand reachability!
    ikParentToRoot.multiplyMatrices(rootInv, thoraxPivot.matrixWorld);
    ikLin.setFromMatrix4(ikParentToRoot);
    golfFront.set(0, 0, 1).applyMatrix3(ikLin).normalize();

    golfMid.addVectors(golfShL, golfShR).sub(golfOR).multiplyScalar(0.5);
    golfRotV0.copy(GOLF_ARM_V).applyAxisAngle(GOLF_AXIS, 4 * D);
    golfRotV.copy(GOLF_ARM_V).applyAxisAngle(GOLF_AXIS, armPhiRad);
    golfP.copy(cachedGolfG0).sub(golfRotV0).add(golfRotV);
    const halfD = (armPhiRad - 4 * D) * 0.5;
    const wArc = Math.sin(halfD) * Math.sin(halfD);
    // Keep wide athletic lead-arm arc on backswing (armPhi < 0); blend softly toward left-ear PGA finish on follow-through!
    if (armPhiRad < 0) {
      golfP.lerp(golfAuthGrip, Math.min(0.45, 0.55 * wArc));
      tmpV1.subVectors(golfP, golfShL);
      const dSL = tmpV1.length();
      if (dSL > 1e-5) {
        tmpV1.multiplyScalar(0.495 / dSL).add(golfShL);
        golfP.lerp(tmpV1, wArc * 0.85);
      }
    } else {
      // High balanced PGA finish: hands stay clearly outside & forward-left of head so club wraps BEHIND left shoulder, NEVER through neck!
      const wFin = Math.min(1, Math.max(0, (armPhiRad - 42 * D) / (66 * D)));
      tmpV1.set(
        golfShL.x + 0.18 * T,
        golfShL.y + 0.16 * H,
        golfShL.z + 0.28 * T
      );
      golfP.lerp(tmpV1, wFin * 0.78);
    }
    const frontDot = tmpV1.subVectors(golfP, golfMid).dot(golfFront);
    if (frontDot < 0.22) {
      golfP.addScaledVector(golfFront, 0.22 - frontDot);
    }

    // Explicit CRANIAL HEAD & NECK shaft-clearance guard: keeps club shaft >= 19cm clear of head/jaw/neck at follow-through!
    for (const yOff of [0.09, 0.21]) {
      headMesh.getWorldPosition(neckClearCtr).applyMatrix4(rootInv);
      neckClearCtr.y += yOff * H;
      neckClearSeg.copy(golfClubS).negate(); // down-shaft unit vector
      const shaftCheckLen = 0.75 * k;
      neckClearDiff.subVectors(neckClearCtr, golfP);
      const tClose = Math.max(0, Math.min(shaftCheckLen, neckClearDiff.dot(neckClearSeg)));
      tmpV1.copy(golfP).addScaledVector(neckClearSeg, tClose);
      neckClearDiff.subVectors(tmpV1, neckClearCtr);
      const minDist = (yOff > 0.15 ? 0.225 : 0.195) * T;
      const curDist = neckClearDiff.length();
      if (curDist < minDist) {
        if (curDist > 1e-4) {
          neckClearDiff.divideScalar(curDist);
        } else {
          neckClearDiff.set(0.65, 0.25, 0.72).normalize();
        }
        golfP.addScaledVector(neckClearDiff, minDist - curDist + 0.025);
      }
    }

    golfA.copy(golfMid).addScaledVector(golfFront, 0.23);
    if (golfA.y < minGripY) golfA.y = minGripY;
    if (golfP.y < minGripY) golfP.y = minGripY;

    const rPoleX = armPhiRad < 0 ? -0.56 : -0.44;
    const rPoleY = -0.74;
    const rPoleZ = armPhiRad < 0 ? -0.36 : -0.46;

    // Build initial physiological hand orientations at provisional grip P for exact reach check
    tmpV1.copy(golfP).add(golfOR);
    buildPhysGolfHandTipQ(leftArm.shoulderPivot.parent!, 1, golfShL, golfP, 0.44, -0.75, -0.45, golfTipQL, golfLinInvL);
    buildPhysGolfHandTipQ(rightArm.shoulderPivot.parent!, -1, golfShR, tmpV1, rPoleX, rPoleY, rPoleZ, golfTipQR, golfLinInvR);

    // Exact convex reach check in solver coordinates (<= 0.495 leaves clean reach margin for MakeHuman arms -> 0.00mm detach!)
    const isGolfGripValid = (gCandidate: THREE.Vector3): boolean => {
      // Left arm check (offset = 0)
      golfCheckE.subVectors(gCandidate, golfShL);
      golfCheckL.copy(golfCheckE).applyMatrix3(golfLinInvL);
      golfCheckW.copy(GRIP_SOCKET).applyQuaternion(golfTipQL);
      golfCheckL.sub(golfCheckW);
      const wLenL = golfCheckL.length();
      if (wLenL > 0.495 || wLenL < 0.045) return false;

      // Right arm check (offset = golfOR)
      golfCheckE.copy(gCandidate).add(golfOR).sub(golfShR);
      golfCheckL.copy(golfCheckE).applyMatrix3(golfLinInvR);
      golfCheckW.copy(GRIP_SOCKET).applyQuaternion(golfTipQR);
      golfCheckL.sub(golfCheckW);
      const wLenR = golfCheckL.length();
      if (wLenR > 0.495 || wLenR < 0.045) return false;
      return true;
    };

    if (!isGolfGripValid(golfP)) {
      golfLo.copy(golfA);
      golfHi.copy(golfP);
      if (isGolfGripValid(golfLo)) {
        for (let iter = 0; iter < 32; iter += 1) {
          golfTrial.addVectors(golfLo, golfHi).multiplyScalar(0.5);
          if (isGolfGripValid(golfTrial)) golfLo.copy(golfTrial);
          else golfHi.copy(golfTrial);
        }
        golfP.copy(golfLo);
      } else {
        golfP.copy(golfA);
      }
    }

    // 5. Place rigid golf club, refresh hand orientations at final grip P, & solve BOTH arms to 0.00 mm grip contact!
    golfClubGroup.position.copy(golfP);
    golfClubGroup.quaternion.copy(golfQClub);
    golfClubGroup.scale.setScalar(k);
    golfClubGroup.updateMatrixWorld(true);

    tmpV1.copy(golfP).add(golfOR);
    buildPhysGolfHandTipQ(leftArm.shoulderPivot.parent!, 1, golfShL, golfP, 0.44, -0.75, -0.45, golfTipQL, golfLinInvL);
    buildPhysGolfHandTipQ(rightArm.shoulderPivot.parent!, -1, golfShR, tmpV1, rPoleX, rPoleY, rPoleZ, golfTipQR, golfLinInvR);

    ikPole.set(0.44, -0.75, -0.45).normalize();
    solveContact(
      leftArm.shoulderPivot,
      leftArm.elbowPivot,
      leftArm.handAnchor,
      golfP,
      GRIP_SOCKET,
      golfTipQL,
      ikPole,
      true,
      leftArm.forearmTwistPivot
    );
    applyHandGrip(leftArm, 1.0);

    tmpV1.copy(golfP).add(golfOR);
    ikPole.set(rPoleX, rPoleY, rPoleZ).normalize();
    solveContact(
      rightArm.shoulderPivot,
      rightArm.elbowPivot,
      rightArm.handAnchor,
      tmpV1,
      GRIP_SOCKET,
      golfTipQR,
      ikPole,
      true,
      rightArm.forearmTwistPivot
    );
    applyHandGrip(rightArm, 1.0);

    if (fitMode) {
      // Exact driver-face contact tangent (no artificial Y clamp!)
      tmpV2.copy(driverFaceNormalClub).applyQuaternion(golfQClub).normalize();
      cachedGolfLaunchDir.copy(tmpV2);
      cachedGolfTeePos
        .copy(driverFaceMarkerClub)
        .multiplyScalar(k)
        .applyQuaternion(golfQClub)
        .add(golfP)
        .addScaledVector(tmpV2, 0.024);
    }
  };

  /**
   * Applies base FK joint pose + live Male/Female & Age visual anatomy morphing.
   */
  const applyBasePose = (
    pose: SportPoseAngles,
    sportId: SportId,
    derived: DerivedAnthropometry
  ) => {
    const isFemale = derived.sex === 'female';
    const isSwim = sportId === 'swimming' || sportId === 'breaststroke';
    const kyphosis = isSwim ? 0 : derived.ageKyphosisRad;

    bodyScaleGroup.scale.set(
      derived.segmentThicknessScale,
      derived.heightScale,
      derived.segmentThicknessScale
    );
    pelvisMeshGroup.scale.set(
      derived.pelvisWidthScale,
      isFemale ? 0.94 : 1.0,
      isFemale ? 1.07 : 1.0
    );
    leftLeg.hipPivot.position.x = 0.098 * derived.pelvisWidthScale;
    rightLeg.hipPivot.position.x = -0.098 * derived.pelvisWidthScale;
    shoulderGirdleGroup.scale.set(derived.shoulderWidthScale, 1, 1);

    // Distinct Male vs Female cranial & chest morphology
    headMesh.scale.set(isFemale ? 0.94 : 1.0, isFemale ? 0.97 : 1.0, isFemale ? 0.95 : 1.0);
    const showProcSoft =
      (activeLayerMode === 'skin' && !getActiveSkinRig(isFemale)) ||
      (activeLayerMode === 'ecorche' && !anatomyBodyRig.hasMuscles());
    hairMesh.visible = showProcSoft && !isFemale;
    femaleHairGroup.visible = showProcSoft && isFemale;
    femaleChestGroup.visible = showProcSoft && isFemale;

    pelvisPivot.position.set(0, pose.pelvisY, pose.pelvisZ);
    if (isSwim) {
      qPelvisA.setFromAxisAngle(axX, pose.pelvisPitch);
      qPelvisB.setFromAxisAngle(axY, pose.pelvisRoll);
      pelvisPivot.quaternion.copy(qPelvisA).multiply(qPelvisB);
    } else {
      qPelvisA.setFromAxisAngle(axY, pose.pelvisYaw);
      qPelvisB.setFromAxisAngle(axX, pose.pelvisPitch);
      qPelvisC.setFromAxisAngle(axZ, pose.pelvisRoll);
      pelvisPivot.quaternion.copy(qPelvisA).multiply(qPelvisB).multiply(qPelvisC);
    }

    spinePivot.rotation.set(pose.spineFlex, pose.spineTwist, pose.spineRoll);
    thoraxPivot.rotation.set(pose.thoraxFlex + kyphosis, pose.thoraxTwist, pose.thoraxRoll);
    const breathScale =
      sportId === 'cycling'
        ? 1.0
        : 1 + 0.016 * Math.sin(pose.propProgress * Math.PI * 2);
    ribcageGroup.scale.set(
      breathScale * (isFemale ? 0.90 : 1.02),
      1,
      breathScale * (isFemale ? 0.93 : 1.0)
    );
    // Natural level-gaze compensation for subtle age thoracic kyphosis
    headPivot.rotation.set(pose.headPitch - kyphosis * 0.52, pose.headYaw, pose.headRoll);

    if (isFemale) {
      const thPony = pose.propProgress * Math.PI * 2;
      ponytailPivot.rotation.set(
        0.10 + 0.14 * Math.sin(thPony * 2) - pose.headPitch * 0.35,
        0,
        -pose.headRoll * 0.45 + 0.12 * Math.sin(thPony)
      );
    }

    leftClavPivot.rotation.set(0, 0, pose.leftClavicleElev);
    rightClavPivot.rotation.set(0, 0, -pose.rightClavicleElev);

    // Gimbal-free 'XZY' shoulder order for Swimming & Breaststroke eliminates 90-deg gimbal flip!
    const shOrder: THREE.EulerOrder = isSwim ? 'XZY' : 'YXZ';
    leftArm.shoulderPivot.rotation.set(pose.leftShoulderPitch, pose.leftShoulderYaw, pose.leftShoulderRoll, shOrder);
    leftArm.elbowPivot.rotation.set(-pose.leftElbowFlex, 0, 0);
    leftArm.forearmTwistPivot.rotation.set(0, pose.leftForearmTwist, 0);
    leftArm.handAnchor.rotation.set(-pose.leftWristFlex, 0, pose.leftWristRadial, 'XYZ');
    applyHandGrip(leftArm, pose.leftHandGrip);

    rightArm.shoulderPivot.rotation.set(pose.rightShoulderPitch, pose.rightShoulderYaw, pose.rightShoulderRoll, shOrder);
    rightArm.elbowPivot.rotation.set(-pose.rightElbowFlex, 0, 0);
    rightArm.forearmTwistPivot.rotation.set(0, pose.rightForearmTwist, 0);
    rightArm.handAnchor.rotation.set(-pose.rightWristFlex, 0, -pose.rightWristRadial, 'XYZ');
    applyHandGrip(rightArm, pose.rightHandGrip);

    leftLeg.hipPivot.rotation.set(pose.leftHipPitch, pose.leftHipYaw, pose.leftHipRoll);
    leftLeg.kneePivot.rotation.set(pose.leftKneeFlex, 0, 0);
    rightLeg.hipPivot.rotation.set(pose.rightHipPitch, pose.rightHipYaw, pose.rightHipRoll);
    rightLeg.kneePivot.rotation.set(pose.rightKneeFlex, 0, 0);

    if (sportId === 'breaststroke') {
      // Authentic breaststroke whip-kick ankle turnout (0..26 deg) & eversion (0..10 deg)!
      const D = Math.PI / 180;
      const bAnkle = sampleBreaststrokeAnkle(pose.propProgress);
      leftLeg.anklePivot.rotation.set(-pose.leftAnkleDorsi, bAnkle.turnDeg * D, bAnkle.eversionDeg * D, 'YXZ');
      rightLeg.anklePivot.rotation.set(-pose.rightAnkleDorsi, -bAnkle.turnDeg * D, -bAnkle.eversionDeg * D, 'YXZ');
    } else {
      leftLeg.anklePivot.rotation.set(-pose.leftAnkleDorsi, 0, 0, 'XYZ');
      rightLeg.anklePivot.rotation.set(-pose.rightAnkleDorsi, 0, 0, 'XYZ');
    }
  };

  /**
   * Computes profile-fitted road bike geometry (crank radius, seat height, saddle, seatpost, drop bars & hoods)
   * once whenever anthropometry changes, ensuring 4-point IK locks across 140..215 cm & 40..150 kg!
   */
  const fitBikeForProfile = (derived: DerivedAnthropometry) => {
    const H = derived.heightScale;
    const T = derived.segmentThicknessScale;
    const W = derived.pelvisWidthScale;
    const DEG = Math.PI / 180;

    bikeCrankR = Math.max(0.145, Math.min(0.175, 0.165 * H));
    const betaBDC = 18 * DEG;
    const bBDC = Math.atan2(T * Math.sin(betaBDC), H * Math.cos(betaBDC));
    const cleatY_BDC = 0.34 - bikeCrankR + 0.013 * Math.cos(betaBDC);
    const cleatZ_BDC = 0.02 + 0.013 * Math.sin(betaBDC);
    const ankleX = 0.095 / T;
    const ankleY =
      cleatY_BDC / H - (CLEAT_SOCKET.y * Math.cos(bBDC) - CLEAT_SOCKET.z * Math.sin(bBDC));
    const ankleZ =
      cleatZ_BDC / T - (CLEAT_SOCKET.y * Math.sin(bBDC) + CLEAT_SOCKET.z * Math.cos(bBDC));

    const hipX = 0.098 * W;
    const hipZ = 0.02 / T - 0.17;
    const d2 = 0.425 * 0.425 + 0.405 * 0.405 + 2 * 0.425 * 0.405 * Math.cos(34 * DEG);
    const hipY =
      ankleY +
      Math.sqrt(Math.max(0.05, d2 - (hipX - ankleX) * (hipX - ankleX) - (hipZ - ankleZ) * (hipZ - ankleZ)));

    const pitch24 = 24 * DEG;
    const hipOffY = -0.048 * Math.cos(pitch24) - 0.010 * Math.sin(pitch24);
    const hipOffZ = -0.048 * Math.sin(pitch24) + 0.010 * Math.cos(pitch24);
    bikePelvisY = hipY - hipOffY;
    bikePelvisZ = hipZ - hipOffZ;

    // Position contoured saddle & seatpost cleanly beneath seated pelvis!
    const seatZ = (bikePelvisZ + (-0.090 * Math.sin(pitch24) - 0.030 * Math.cos(pitch24))) * T;
    const seatTopY = (bikePelvisY + (-0.090 * Math.cos(pitch24) + 0.030 * Math.sin(pitch24))) * H + 0.012;
    saddleGroup.position.set(0, seatTopY, seatZ);
    cylPtA.set(0, 0.34, 0.02);
    cylPtB.set(0, seatTopY - 0.025, seatZ - 0.015);
    placeCylinderBetween(seatPost, cylPtA, cylPtB);

    // Measure seated world shoulder in root space to fit drop-bar brake hoods naturally!
    bodyScaleGroup.position.y = 0;
    pelvisPivot.position.set(0, bikePelvisY, bikePelvisZ);
    pelvisPivot.quaternion.setFromAxisAngle(axX, pitch24);
    spinePivot.rotation.set(20 * DEG, 0, 0);
    thoraxPivot.rotation.set(18 * DEG, 0, 0);
    ribcageGroup.scale.set(1, 1, 1);
    leftClavPivot.rotation.set(0, 0, 4 * DEG);
    rightClavPivot.rotation.set(0, 0, -4 * DEG);
    root.updateMatrixWorld(true);
    rootInv.copy(root.matrixWorld).invert();

    for (const s of [-1, 1]) {
      const arm = s === 1 ? leftArm : rightArm;
      const shW = tmpV1;
      arm.shoulderPivot.getWorldPosition(shW);
      shW.applyMatrix4(rootInv);
      const wristRefX = shW.x + s * 0.015 * T;
      const wristRefY = shW.y - 0.415 * H;
      const wristRefZ = shW.z + 0.295 * T;

      // Hood center = wristRef + rotated GRIP_SOCKET along hood basis (thumb forward-up, palm inward!)
      ikGripN.set(-s, 0, 0);
      computeGripTipQ(arm.shoulderPivot.parent!, BIKE_HOOD_TANGENT, ikGripN, s, ikTipQ);
      ikOffset.copy(GRIP_SOCKET).applyQuaternion(ikTipQ);
      // Transform local offset into root space through shoulder parent linear part
      ikParentToRoot.multiplyMatrices(rootInv, arm.shoulderPivot.parent!.matrixWorld);
      ikLin.setFromMatrix4(ikParentToRoot);
      ikOffset.applyMatrix3(ikLin);

      const outHood = s === 1 ? bikeHoodLeft : bikeHoodRight;
      outHood.set(wristRefX + ikOffset.x, wristRefY + ikOffset.y, wristRefZ + ikOffset.z);
    }

    // Position visible drop bars, brake hoods, crossbar, and stem onto exact hood targets!
    leftDropGroup.position.copy(bikeHoodLeft);
    rightDropGroup.position.copy(bikeHoodRight);
    const barW = Math.max(0.24, bikeHoodLeft.x - bikeHoodRight.x);
    const barY = (bikeHoodLeft.y + bikeHoodRight.y) * 0.5 - 0.015;
    const barZ = (bikeHoodLeft.z + bikeHoodRight.z) * 0.5 - 0.085;
    bikeCrossBar.position.set(0, barY, barZ);
    bikeCrossBar.scale.set(1, barW, 1);
    cylPtA.set(0, 0.78, 0.38);
    cylPtB.set(0, barY, barZ);
    placeCylinderBetween(bikeStemMesh, cylPtA, cylPtB);
  };

  const updateMuscleGroup = (group: MuscleGroupRef, mvcPct: number, muscleVol: number) => {
    const bulge = (1 + (mvcPct / 100) * 0.14) * muscleVol;
    const lenScale = 1 - (mvcPct / 100) * 0.03;
    for (let i = 0; i < group.meshes.length; i += 1) {
      const b = group.baseScale[i];
      group.meshes[i].scale.set(b.x * bulge, b.y * lenScale, b.z * bulge);
    }
    const [r, g, bl] = loadPctToRgb(mvcPct);
    scratchColor.setRGB(r, g, bl);
    group.material.color.copy(baseMuscleTint).lerp(scratchColor, 0.24);
  };

  const update = (
    metrics: SportFrameMetrics,
    derived: DerivedAnthropometry,
    selectedJoint: { id: JointId; side: JointSide } | null,
    bodyLayer: BodyLayerMode = 'ecorche'
  ) => {
    activeLayerMode = bodyLayer;
    const pose = metrics.pose;
    const p = metrics.phase01;
    const th = p * Math.PI * 2;
    const H = derived.heightScale;
    const T = derived.segmentThicknessScale;
    const W = derived.pelvisWidthScale;
    const isFemale = derived.sex === 'female';
    const graying = derived.ageGraying;
    const muscleVol = (isFemale ? 0.87 : 1.04) * derived.ageMuscleFactor;
    applyLayerVisibility(bodyLayer, isFemale);
    const cacheSkinRig = getActiveSkinRig(isFemale);
    const skinTag =
      cacheSkinRig && cacheSkinRig.group.visible ? (isFemale ? 'glbF' : 'glbM') : 'proc';
    const anthKey = `${H.toFixed(4)}|${T.toFixed(4)}|${W.toFixed(4)}|${derived.shoulderWidthScale.toFixed(4)}|${derived.sex}|${derived.ageKyphosisRad.toFixed(3)}|${skinTag}`;

    // Live Age & Sex Visual Morphing (hair & brow graying, skin maturity, subtle bone aging)
    hairMat.color.copy(isFemale ? hairFemaleYoung : hairMaleYoung).lerp(hairSilver, graying);
    hairMat.sheenColor.copy(hairSheenYoung).lerp(hairSheenSilver, graying);
    browMat.color.copy(browYoung).lerp(browSilver, graying);
    headSkinMat.roughness = 0.48 + graying * 0.10;
    boneMat.color.copy(boneYoung).lerp(boneAged, graying * 0.85);

    // Cache exact profile-dependent contact landmarks directly on the active visible rig whenever anthropometry/rig changes
    if (metrics.sportId === 'tennis' && cachedTennisAnthKey !== anthKey) {
      cachedTennisAnthKey = anthKey;
      const impactPose = evaluateSportPose('tennis', 0.54, H);
      bodyScaleGroup.position.y = 0;
      applyBasePose(impactPose, 'tennis', derived);
      root.updateMatrixWorld(true);
      rootInv.copy(root.matrixWorld).invert();
      const lMin = minFootY(leftLeg, rootInv, leftSoleWorld);
      const rMin = minFootY(rightLeg, rootInv, rightSoleWorld);
      const liftT = 0.002001 - Math.min(lMin, rMin);
      bodyScaleGroup.position.y = liftT;
      if (cacheSkinRig && cacheSkinRig.group.visible) {
        root.updateMatrixWorld(true);
        cacheSkinRig.syncFromProcedural(sourcePivots, derived, impactPose.leftHandGrip, impactPose.rightHandGrip, 0.002001, true, false);
      }
      syncRigidHandProp(racketGroup, racketSocket, rightArm.handAnchor, 0.160);
      cachedTennisImpact.set(0, 0.270, 0.0374).applyMatrix4(racketGroup.matrixWorld).applyMatrix4(rootInv);
    } else if (metrics.sportId === 'padel' && cachedPadelAnthKey !== anthKey) {
      cachedPadelAnthKey = anthKey;
      const impactPose = evaluateSportPose('padel', 0.54, H);
      bodyScaleGroup.position.y = 0;
      applyBasePose(impactPose, 'padel', derived);
      root.updateMatrixWorld(true);
      rootInv.copy(root.matrixWorld).invert();
      const lMin = minFootY(leftLeg, rootInv, leftSoleWorld);
      const rMin = minFootY(rightLeg, rootInv, rightSoleWorld);
      bodyScaleGroup.position.y = 0.002001 - Math.min(lMin, rMin);
      if (cacheSkinRig && cacheSkinRig.group.visible) {
        root.updateMatrixWorld(true);
        cacheSkinRig.syncFromProcedural(sourcePivots, derived, impactPose.leftHandGrip, impactPose.rightHandGrip, 0.002001, true, false);
      }
      syncPadelRacket(0.54);
      // Exact front-face surface offset: 0.0195 (face plane) + 0.034 (padel ball radius) = 0.0535!
      cachedPadelImpact.set(0, 0.172, 0.0535).applyMatrix4(padelGroup.matrixWorld).applyMatrix4(rootInv);
    } else if (metrics.sportId === 'golf' && cachedGolfAnthKey !== anthKey) {
      cachedGolfAnthKey = anthKey;
      const impactPose = evaluateSportPose('golf', 0.54, H);
      bodyScaleGroup.position.y = 0;
      applyBasePose(impactPose, 'golf', derived);
      solveGolfRig(0.54, H, T, true);
    } else if (metrics.sportId === 'football' && cachedFootballAnthKey !== anthKey) {
      cachedFootballAnthKey = anthKey;
      const D = Math.PI / 180;
      const impactPose = evaluateSportPose('football', 0.48, H);
      bodyScaleGroup.position.y = 0;
      applyBasePose(impactPose, 'football', derived);
      root.updateMatrixWorld(true);
      rootInv.copy(root.matrixWorld).invert();
      const lMin = minFootY(leftLeg, rootInv, leftSoleWorld);
      const rMin = minFootY(rightLeg, rootInv, rightSoleWorld);
      bodyScaleGroup.position.y = 0.002001 - Math.min(lMin, rMin);
      root.updateMatrixWorld(true);
      rootInv.copy(root.matrixWorld).invert();
      // Planted left forefoot landmark at .480
      cachedFootballPlant.copy(FOREFOOT_SOCKET).applyMatrix4(leftLeg.anklePivot.matrixWorld).applyMatrix4(rootInv);

      // Authentic locked-ankle 40-deg dorsal instep strike (NOT vertical ballerina pointe!)
      const fGeo = rightLeg.foot.geometry;
      const idx = fGeo.getIndex();
      const posAttr = fGeo.getAttribute('position') as THREE.BufferAttribute;
      const i0 = idx ? idx.getX(702) : 702;
      const i1 = idx ? idx.getX(703) : 703;
      const i2 = idx ? idx.getX(704) : 704;
      rightLeg.foot.updateMatrix();
      footQScratch.setFromAxisAngle(axX, 40 * D);
      footQScratchB.setFromAxisAngle(axY, 10 * D);
      footQScratch.multiply(footQScratchB);
      triM4.makeRotationFromQuaternion(footQScratch).multiply(rightLeg.foot.matrix);
      triA.fromBufferAttribute(posAttr, i0).applyMatrix4(triM4);
      triB.fromBufferAttribute(posAttr, i1).applyMatrix4(triM4);
      triC.fromBufferAttribute(posAttr, i2).applyMatrix4(triM4);
      triA.set(triA.x * T, triA.y * H, triA.z * T);
      triB.set(triB.x * T, triB.y * H, triB.z * T);
      triC.set(triC.x * T, triC.y * H, triC.z * T);
      triCentroid.copy(triA).add(triB).add(triC).multiplyScalar(1 / 3);
      tmpV1.subVectors(triB, triA);
      tmpV2.subVectors(triC, triA);
      triN.crossVectors(tmpV1, tmpV2).normalize();
      if (triN.z < 0) triN.negate(); // outward dorsal-forward normal

      // Ankle-to-ball offset O = F + 0.112 * N -> solve right ankle A at 32-deg knee flexion!
      tmpV3.copy(triCentroid).addScaledVector(triN, 0.112);
      const bx = cachedFootballPlant.x - 0.215 * T;
      const by = 0.114;
      const ax = bx - tmpV3.x;
      const ay = by - tmpV3.y;
      rightLeg.hipPivot.getWorldPosition(tmpV1);
      tmpV1.applyMatrix4(rootInv); // right hip J in root space
      const d2 = 0.425 * 0.425 + 0.405 * 0.405 + 2 * 0.425 * 0.405 * Math.cos(32 * D);
      const dxN = (ax - tmpV1.x) / T;
      const dyN = (ay - tmpV1.y) / H;
      const az = tmpV1.z + T * Math.sqrt(Math.max(0.01, d2 - dxN * dxN - dyN * dyN));
      cachedFootballAnkle.set(ax, ay, az);
      cachedFootballBall.set(bx, by, az + tmpV3.z);

      // Re-align ball flush against visible GLB dorsal instep surface at exact .480 strike!
      if (cacheSkinRig && cacheSkinRig.group.visible) {
        footQPelvInv.copy(pelvisPivot.quaternion).invert();
        ikTipQ.copy(footQPelvInv).multiply(footQScratch);
        ikPole.set(0, 0, 1).applyQuaternion(footQPelvInv).normalize();
        solveContact(rightLeg.hipPivot, rightLeg.kneePivot, rightLeg.anklePivot, cachedFootballAnkle, ZERO_VEC, ikTipQ, ikPole, false);
        root.updateMatrixWorld(true);
        cacheSkinRig.syncFromProcedural(sourcePivots, derived, impactPose.leftHandGrip, impactPose.rightHandGrip, 0.002001, true, false);
        if (cacheSkinRig.getFootInstepWorld('r', instepPosW, instepNormW)) {
          instepPosW.applyMatrix4(rootInv);
          instepNormW.transformDirection(rootInv).normalize();
          if (instepNormW.z < 0.2) instepNormW.set(0, 0.45, 0.89).normalize();
          cachedFootballBall.set(
            instepPosW.x + instepNormW.x * 0.105,
            0.114,
            instepPosW.z + Math.max(0.095, instepNormW.z * 0.114)
          );
        }
      }
    } else if (metrics.sportId === 'basketball' && cachedBasketballAnthKey !== anthKey) {
      cachedBasketballAnthKey = anthKey;
      const relPose = evaluateSportPose('basketball', 0.48, H);
      bodyScaleGroup.position.y = 0;
      applyBasePose(relPose, 'basketball', derived);
      root.updateMatrixWorld(true);
      rootInv.copy(root.matrixWorld).invert();
      const lMin = minFootY(leftLeg, rootInv, leftSoleWorld);
      const rMin = minFootY(rightLeg, rootInv, rightSoleWorld);
      const airY = 0.002001 + Math.max(0, relPose.airborneHeight);
      bodyScaleGroup.position.y = airY - Math.min(lMin, rMin);
      root.updateMatrixWorld(true);
      rootInv.copy(root.matrixWorld).invert();
      if (cacheSkinRig && cacheSkinRig.group.visible) {
        cacheSkinRig.syncFromProcedural(sourcePivots, derived, relPose.leftHandGrip, relPose.rightHandGrip, airY, true, false);
      }
      getVisibleRightHandSupport(BBALL_DIR, cachedBasketballRelease);
      cachedBasketballRelease.addScaledVector(BBALL_DIR, 0.122);
    } else if (metrics.sportId === 'volleyball' && cachedVolleyballAnthKey !== anthKey) {
      cachedVolleyballAnthKey = anthKey;
      const spikePose = evaluateSportPose('volleyball', 0.54, H);
      bodyScaleGroup.position.y = 0;
      applyBasePose(spikePose, 'volleyball', derived);
      root.updateMatrixWorld(true);
      rootInv.copy(root.matrixWorld).invert();
      const lMin = minFootY(leftLeg, rootInv, leftSoleWorld);
      const rMin = minFootY(rightLeg, rootInv, rightSoleWorld);
      const airY = 0.002001 + Math.max(0, spikePose.airborneHeight);
      bodyScaleGroup.position.y = airY - Math.min(lMin, rMin);
      root.updateMatrixWorld(true);
      rootInv.copy(root.matrixWorld).invert();
      if (cacheSkinRig && cacheSkinRig.group.visible) {
        cacheSkinRig.syncFromProcedural(sourcePivots, derived, spikePose.leftHandGrip, spikePose.rightHandGrip, airY, true, false);
      }
      getVisibleRightHandSupport(VBALL_DIR, cachedVolleyballContact);
      cachedVolleyballContact.addScaledVector(VBALL_DIR, 0.108);
    } else if (metrics.sportId === 'boxing' && cachedBoxingAnthKey !== anthKey) {
      cachedBoxingAnthKey = anthKey;
      // Wide, athletic staggered orthodox boxing stance forefeet (left lead forward-left, right rear back-right)
      cachedBoxingLeftForefoot.set(0.18 * T, 0.002001, 0.275 * T);
      cachedBoxingRightForefoot.set(-0.205 * T, 0.002001, -0.22 * T);
    }

    // 1. Reset ground lift & apply base FK pose
    bodyScaleGroup.position.y = 0;
    applyBasePose(pose, metrics.sportId, derived);

    // 2. Sport-specific 4-point / 2-point Analytical 3D IK & All-Mesh Exact Floor Pinning!
    const isSwimSport = metrics.sportId === 'swimming' || metrics.sportId === 'breaststroke';
    const isGroundedOrJump =
      metrics.sportId === 'football' ||
      metrics.sportId === 'basketball' ||
      metrics.sportId === 'tennis' ||
      metrics.sportId === 'padel' ||
      metrics.sportId === 'running' ||
      metrics.sportId === 'volleyball' ||
      metrics.sportId === 'boxing';

    if (metrics.sportId === 'cycling') {
      if (cachedBikeAnthKey !== anthKey) {
        cachedBikeAnthKey = anthKey;
        fitBikeForProfile(derived);
        applyBasePose(pose, 'cycling', derived);
      }
      pelvisPivot.position.set(0, bikePelvisY, bikePelvisZ);
      const pitch24 = (24 * Math.PI) / 180;
      pelvisPivot.quaternion.setFromAxisAngle(axX, pitch24);
      root.updateMatrixWorld(true);

      bikeCrank.rotation.x = th;
      const DEG = Math.PI / 180;
      for (const s of [-1, 1]) {
        const leg = s === 1 ? leftLeg : rightLeg;
        const c = s * Math.cos(th);
        const v = s * Math.sin(th);
        const spX = s * 0.095;
        const spY = 0.34 + bikeCrankR * c;
        const spZ = 0.02 + bikeCrankR * v;

        const armMesh = s === 1 ? leftCrankArm : rightCrankArm;
        const spMesh = s === 1 ? leftSpindle : rightSpindle;
        const platMesh = s === 1 ? leftPedalPlat : rightPedalPlat;

        cylPtA.set(s * 0.058, 0.34, 0.02);
        cylPtB.set(s * 0.058, spY, spZ);
        placeCylinderBetween(armMesh, cylPtA, cylPtB);
        spMesh.position.set(s * 0.095, spY, spZ);

        const beta = (10 - 8 * c + 4 * v) * DEG;
        platMesh.position.set(spX, spY, spZ);
        platMesh.rotation.set(beta, 0, 0);

        tmpV1.set(spX, spY + 0.013 * Math.cos(beta), spZ + 0.013 * Math.sin(beta));
        const bLocal = Math.atan2(T * Math.sin(beta), H * Math.cos(beta));
        ikTipQ.setFromAxisAngle(axX, bLocal - pitch24);
        ikPole.set(0, -Math.sin(pitch24), Math.cos(pitch24));
        solveContact(leg.hipPivot, leg.kneePivot, leg.anklePivot, tmpV1, CLEAT_SOCKET, ikTipQ, ikPole, false);
      }

      for (const s of [-1, 1]) {
        const arm = s === 1 ? leftArm : rightArm;
        const hoodTarget = s === 1 ? bikeHoodLeft : bikeHoodRight;
        ikGripN.set(-s, 0, 0);
        computeGripTipQ(arm.shoulderPivot.parent!, BIKE_HOOD_TANGENT, ikGripN, s, ikTipQ);
        ikPole.set(s * 0.28, -0.78, -0.56).normalize();
        solveContact(
          arm.shoulderPivot,
          arm.elbowPivot,
          arm.handAnchor,
          hoodTarget,
          GRIP_SOCKET,
          ikTipQ,
          ikPole,
          true,
          arm.forearmTwistPivot
        );
        applyHandGrip(arm, 1.0);
      }
    } else if (metrics.sportId === 'rowing') {
      const DEG = Math.PI / 180;
      const footAnglePhys = -35 * DEG;
      const bLocal = Math.atan2(T * Math.sin(footAnglePhys), H * Math.cos(footAnglePhys));
      const seatTopY = 0.344;
      const pelvisYBody = seatTopY / H + 0.088;

      const cleatBodyY = 0.20;
      const cleatBodyZ = 0.53;
      const ankleBodyY =
        cleatBodyY - (CLEAT_SOCKET.y * Math.cos(bLocal) - CLEAT_SOCKET.z * Math.sin(bLocal));
      const ankleBodyZ =
        cleatBodyZ - (CLEAT_SOCKET.y * Math.sin(bLocal) + CLEAT_SOCKET.z * Math.cos(bLocal));

      const pitch = pose.pelvisPitch;
      const hipOffY = -0.048 * Math.cos(pitch) - 0.010 * Math.sin(pitch);
      const hipOffZ = -0.048 * Math.sin(pitch) + 0.010 * Math.cos(pitch);
      const hipBodyY = pelvisYBody + hipOffY;
      const kneeClamped = Math.max(12 * DEG, Math.min(126 * DEG, pose.leftKneeFlex));
      const d2 = 0.425 * 0.425 + 0.405 * 0.405 + 2 * 0.425 * 0.405 * Math.cos(kneeClamped);
      const dy = hipBodyY - ankleBodyY;
      const hipBodyZ = ankleBodyZ - Math.sqrt(Math.max(0.02, d2 - dy * dy));
      const pelvisZBody = hipBodyZ - hipOffZ;

      pelvisPivot.position.set(0, pelvisYBody, pelvisZBody);
      slidingSeat.position.set(0, 0.32, pelvisZBody * T);
      root.updateMatrixWorld(true);

      for (const s of [-1, 1]) {
        const leg = s === 1 ? leftLeg : rightLeg;
        const stretcher = s === 1 ? leftFootStretcher : rightFootStretcher;
        const fx = s * 0.098 * W * T;
        const fy = cleatBodyY * H;
        const fz = cleatBodyZ * T;
        stretcher.position.set(fx, fy - 0.014 * Math.cos(footAnglePhys), fz - 0.014 * Math.sin(footAnglePhys));
        stretcher.rotation.set(footAnglePhys, 0, 0);

        tmpV1.set(fx, fy, fz);
        ikTipQ.setFromAxisAngle(axX, bLocal - pitch);
        ikPole.set(0, Math.cos(pitch), Math.sin(pitch));
        solveContact(leg.hipPivot, leg.kneePivot, leg.anklePivot, tmpV1, CLEAT_SOCKET, ikTipQ, ikPole, false);
      }

      // Codex exact quadratic handle-Z solver matching desired elbowFlex (12 deg straight catch -> 94 deg finish!)
      root.updateMatrixWorld(true);
      rootInv.copy(root.matrixWorld).invert();
      leftArm.shoulderPivot.getWorldPosition(tmpV1);
      tmpV1.applyMatrix4(rootInv);
      const targetElbow = Math.max(10 * DEG, Math.min(105 * DEG, pose.leftElbowFlex));
      const rowFinishT = Math.max(0, Math.min(1, (targetElbow - 18 * DEG) / (76 * DEG)));
      // Smoothly elevate handle toward lower sternum at Finish so forearms stay horizontal & Concept2 wrists stay 0° flat!
      const handleY = tmpV1.y - (0.205 - 0.055 * rowFinishT) * H;

      ROW_PALM_N.set(0, -0.98, -0.18 + 0.20 * rowFinishT).normalize();
      ikGripH.set(-1, 0, 0);
      const lParent = leftArm.shoulderPivot.parent!;
      computeGripTipQ(lParent, ikGripH, ROW_PALM_N, 1, ikTipQ);
      lParent.updateWorldMatrix(true, false);
      rowParentInv.copy(lParent.matrixWorld).invert().multiply(root.matrixWorld);
      rowLinInv.setFromMatrix4(rowParentInv);

      rowVecA.set(0.15, handleY, 0).applyMatrix4(rowParentInv).sub(leftArm.shoulderPivot.position);
      ikOffset.copy(GRIP_SOCKET).applyQuaternion(ikTipQ);
      rowVecA.sub(ikOffset);
      rowVecB.set(0, 0, 1).applyMatrix3(rowLinInv);

      const armD2 = 0.285 * 0.285 + 0.248 * 0.248 + 2 * 0.285 * 0.248 * Math.cos(targetElbow);
      const b2 = Math.max(1e-6, rowVecB.lengthSq());
      const ab = rowVecA.dot(rowVecB);
      const disc = ab * ab - b2 * (rowVecA.lengthSq() - armD2);
      const handleZ =
        disc >= 0
          ? (-ab + Math.sqrt(disc)) / b2
          : Math.max(tmpV1.z + 0.14 * T, -ab / b2);

      rowHandle.position.set(0, handleY, handleZ);
      flywheel.position.set(0, 0.44, Math.max(0.96, handleZ + 0.26, cleatBodyZ * T + 0.38));
      flywheel.rotation.x = p * Math.PI * 6;
      cylPtA.set(0, handleY, handleZ);
      cylPtB.set(0, 0.44, flywheel.position.z - 0.12);
      placeCylinderBetween(rowChain, cylPtA, cylPtB);

      // 2-Pass Exact 0° Flat Concept2 Wrists: Pass 1 solves elbows -> Pass 2 aligns palm normal strictly perp to solved forearm & bar!
      for (const s of [-1, 1]) {
        const arm = s === 1 ? leftArm : rightArm;
        tmpV1.set(s * 0.15, handleY, handleZ);
        ikGripH.set(-s, 0, 0);
        computeGripTipQ(arm.shoulderPivot.parent!, ikGripH, ROW_PALM_N, s, ikTipQ);
        ikPole.set(s * 0.48, -0.56, -0.66).normalize();
        solveContact(
          arm.shoulderPivot,
          arm.elbowPivot,
          arm.handAnchor,
          tmpV1,
          GRIP_SOCKET,
          ikTipQ,
          ikPole,
          true,
          arm.forearmTwistPivot
        );
        // Pass 2: read solved elbow -> wrist forearm axis & build exact flat-wrist palm normal (0° flexion/extension kink!)
        arm.shoulderPivot.updateMatrixWorld(true);
        arm.elbowPivot.getWorldPosition(tmpV2).applyMatrix4(rootInv);
        arm.handAnchor.getWorldPosition(rowForearmVec).applyMatrix4(rootInv);
        rowForearmVec.sub(tmpV2).normalize();
        // Cross bar axis (1, 0, 0) with forearm axis -> strictly perp to BOTH bar and forearm, pointing downward (-Y)!
        rowPalmAligned.set(0, -rowForearmVec.z, rowForearmVec.y);
        if (rowPalmAligned.lengthSq() < 1e-5) {
          rowPalmAligned.set(0, -1, 0);
        } else {
          rowPalmAligned.normalize();
          if (rowPalmAligned.y > 0) rowPalmAligned.negate();
        }
        ikGripH.set(-s, 0, 0);
        computeGripTipQ(arm.shoulderPivot.parent!, ikGripH, rowPalmAligned, s, ikTipQ);
        solveContact(
          arm.shoulderPivot,
          arm.elbowPivot,
          arm.handAnchor,
          tmpV1,
          GRIP_SOCKET,
          ikTipQ,
          ikPole,
          true,
          arm.forearmTwistPivot
        );
        applyHandGrip(arm, 1.0);
      }
    } else if (metrics.sportId === 'weightlifting') {
      // Codex exact Bar-over-Midfoot Squat Solver: motionless feet (±0.150, 0) yawed ±12 deg, 0.0mm bar drift!
      const D = Math.PI / 180;
      const yaw12 = 12 * D;
      footQScratch.setFromAxisAngle(axY, yaw12);
      const lowFootBody = lowestRotatedFootY(leftLeg, footQScratch);
      const ankleYBody = 0.002001 / H - lowFootBody;

      // Measure trapSocket Z at pelvis (0, 0, 0) -> center barbell shaft dead over midfoot marker!
      pelvisPivot.position.set(0, 0, 0);
      root.updateMatrixWorld(true);
      rootInv.copy(root.matrixWorld).invert();
      trapSocket.getWorldPosition(trapSocketWorld);
      trapSocketWorld.applyMatrix4(rootInv);
      const trapZBody = trapSocketWorld.z / T;
      const pelvisZBody = 0.055 * Math.cos(yaw12) - trapZBody;

      // Measure hip J in body space with pelvis (0, 0, pelvisZBody) -> exact pelvisY for keyed kneeFlex!
      pelvisPivot.position.set(0, 0, pelvisZBody);
      root.updateMatrixWorld(true);
      rootInv.copy(root.matrixWorld).invert();
      leftLeg.hipPivot.getWorldPosition(tmpV1);
      tmpV1.applyMatrix4(rootInv);
      const hipXBody = tmpV1.x / T;
      const hipYBody0 = tmpV1.y / H;
      const hipZBody = tmpV1.z / T;
      const kneeRad = Math.max(6 * D, Math.min(132 * D, pose.leftKneeFlex));
      const d2 = 0.425 * 0.425 + 0.405 * 0.405 + 2 * 0.425 * 0.405 * Math.cos(kneeRad);
      const dxA = 0.150 - hipXBody;
      const dzA = 0 - hipZBody;
      const pelvisYBody = ankleYBody + Math.sqrt(Math.max(0.02, d2 - dxA * dxA - dzA * dzA)) - hipYBody0;

      pelvisPivot.position.set(0, pelvisYBody, pelvisZBody);
      root.updateMatrixWorld(true);
      footQPelvInv.copy(pelvisPivot.quaternion).invert();

      for (const s of [-1, 1]) {
        const leg = s === 1 ? leftLeg : rightLeg;
        footQScratch.setFromAxisAngle(axY, s * yaw12);
        tmpV1.set(s * 0.150 * T, ankleYBody * H, 0);
        ikTipQ.copy(footQPelvInv).multiply(footQScratch);
        ikPole.set(s * Math.sin(yaw12), 0, Math.cos(yaw12)).applyQuaternion(footQPelvInv).normalize();
        solveContact(leg.hipPivot, leg.kneePivot, leg.anklePivot, tmpV1, ZERO_VEC, ikTipQ, ikPole, false);
      }

      root.updateMatrixWorld(true);
      rootInv.copy(root.matrixWorld).invert();
      minFootY(leftLeg, rootInv, leftSoleWorld);
      minFootY(rightLeg, rootInv, rightSoleWorld);

      // Place 90kg Olympic barbell on trapSocket & lock BOTH hands onto bar shaft (±0.360)!
      trapSocket.getWorldPosition(trapSocketWorld);
      trapSocketWorld.applyMatrix4(rootInv);
      barbellGroup.position.copy(trapSocketWorld);
      for (const s of [-1, 1]) {
        const arm = s === 1 ? leftArm : rightArm;
        tmpV1.set(trapSocketWorld.x + s * 0.36, trapSocketWorld.y, trapSocketWorld.z);
        ikGripH.set(-s, 0, 0);
        computeGripTipQ(arm.shoulderPivot.parent!, ikGripH, BARBELL_PALM_N, s, ikTipQ);
        ikPole.set(s * 0.40, -0.80, -0.44).normalize();
        solveContact(
          arm.shoulderPivot,
          arm.elbowPivot,
          arm.handAnchor,
          tmpV1,
          GRIP_SOCKET,
          ikTipQ,
          ikPole,
          true,
          arm.forearmTwistPivot
        );
        applyHandGrip(arm, 1.0);
      }
    } else if (metrics.sportId === 'golf') {
      // Full forefoot-planted legs + tilted 57-deg driver swing plane + exact dual-hand 0.00mm grip IK!
      solveGolfRig(p, H, T, false);
      root.updateMatrixWorld(true);
      rootInv.copy(root.matrixWorld).invert();
      minFootY(leftLeg, rootInv, leftSoleWorld);
      minFootY(rightLeg, rootInv, rightSoleWorld);
    } else if (isGroundedOrJump) {
      // Exact ALL-MESH floor pin (foot tube + calcaneus + 5 toes!): ZERO vertices EVER dip below +2.0mm!
      root.updateMatrixWorld(true);
      rootInv.copy(root.matrixWorld).invert();
      const lMin = minFootY(leftLeg, rootInv, leftSoleWorld);
      const rMin = minFootY(rightLeg, rootInv, rightSoleWorld);
      const surface = 0.002001;
      const lift = surface + Math.max(0, pose.airborneHeight) - Math.min(lMin, rMin);
      bodyScaleGroup.position.y += lift;
      leftSoleWorld.y += lift;
      rightSoleWorld.y += lift;

      if (metrics.sportId === 'football') {
        // Blend right striking leg onto exact .480 dorsal-forefoot moving contact path (0.0mm ball gap, zero pass-through!)
        const wIn = smooth5((p - 0.445) / 0.030);
        const wOut = 1 - smooth5((p - 0.488) / 0.047);
        const wKick = wIn * wOut;
        if (wKick > 1e-4) {
          root.updateMatrixWorld(true);
          fkUpperQ.copy(rightLeg.hipPivot.quaternion);
          fkLowerQ.copy(rightLeg.kneePivot.quaternion);
          fkTipQ.copy(rightLeg.anklePivot.quaternion);

          const D = Math.PI / 180;
          const tau = (p - 0.48) / SPORT_CONFIGS.football.naturalHz;
          tmpV1.copy(cachedFootballAnkle);
          tmpV1.z += 8.0 * tau;
          footQPelvInv.copy(pelvisPivot.quaternion).invert();
          footQScratch.setFromAxisAngle(axX, 40 * D);
          footQScratchB.setFromAxisAngle(axY, 10 * D);
          footQScratch.multiply(footQScratchB);
          ikTipQ.copy(footQPelvInv).multiply(footQScratch);
          ikPole.set(0, 0, 1).applyQuaternion(footQPelvInv).normalize();
          solveContact(rightLeg.hipPivot, rightLeg.kneePivot, rightLeg.anklePivot, tmpV1, ZERO_VEC, ikTipQ, ikPole, false);

          rightLeg.hipPivot.quaternion.slerp(fkUpperQ, 1 - wKick);
          rightLeg.kneePivot.quaternion.slerp(fkLowerQ, 1 - wKick);
          rightLeg.anklePivot.quaternion.slerp(fkTipQ, 1 - wKick);
        }
      } else if (metrics.sportId === 'basketball') {
        // Exact left guide-hand IK cradling lateral ball surface (+0.122 X) during gather, peeling cleanly off over .405-.445!
        const wGuide = p < 0.45 ? 1 - smooth5((p - 0.405) / 0.040) : 0;
        if (wGuide > 1e-4) {
          root.updateMatrixWorld(true);
          rootInv.copy(root.matrixWorld).invert();
          findHandSupportPoint(rightHandSurfaceMeshes, BBALL_DIR, rootInv, tmpV2);
          tmpV2.addScaledVector(BBALL_DIR, 0.122); // live held ball center B
          // Authentic guide hand sits slightly front-lateral on the 12.2cm ball sphere (0.122 * normalize(0.88, 0.14, 0.45))!
          ikGripN.set(-0.88, -0.14, -0.45).normalize(); // inward palm normal toward ball center
          tmpV1.copy(tmpV2).addScaledVector(ikGripN, -0.122); // exact spherical ball surface contact

          fkUpperQ.copy(leftArm.shoulderPivot.quaternion);
          fkLowerQ.copy(leftArm.elbowPivot.quaternion);
          fkTwistQ.copy(leftArm.forearmTwistPivot.quaternion);
          fkTipQ.copy(leftArm.handAnchor.quaternion);

          // Project left shoulder -> ball contact vector into the guide-hand palm plane (perp to ikGripN)
          leftArm.shoulderPivot.getWorldPosition(tmpV3);
          tmpV3.applyMatrix4(rootInv);
          tmpV3.subVectors(tmpV1, tmpV3);
          tmpV3.y += 0.18; // gentle upward basketball cup angle
          tmpV3.addScaledVector(ikGripN, -tmpV3.dot(ikGripN));
          if (tmpV3.lengthSq() < 1e-6) tmpV3.set(-0.25, 0.65, 0.72);
          tmpV3.normalize();
          ikGripH.crossVectors(ikGripN, tmpV3).normalize(); // Left (s=+1): H = N x fingers => -Y_hand === fingers!
          computeGripTipQ(leftArm.shoulderPivot.parent!, ikGripH, ikGripN, 1, ikTipQ);
          ikPole.set(0.52, -0.72, -0.45).normalize();
          solveContact(
            leftArm.shoulderPivot,
            leftArm.elbowPivot,
            leftArm.handAnchor,
            tmpV1,
            GRIP_SOCKET,
            ikTipQ,
            ikPole,
            true,
            leftArm.forearmTwistPivot
          );

          leftArm.shoulderPivot.quaternion.slerp(fkUpperQ, 1 - wGuide);
          leftArm.elbowPivot.quaternion.slerp(fkLowerQ, 1 - wGuide);
          leftArm.forearmTwistPivot.quaternion.slerp(fkTwistQ, 1 - wGuide);
          leftArm.handAnchor.quaternion.slerp(fkTipQ, 1 - wGuide);
        }
      } else if (metrics.sportId === 'boxing') {
        // Dual planted-canvas boxing stance: stationary lead left foot + forefoot-pivoting rear right foot + cheek-hugging guard!
        const D = Math.PI / 180;
        const bTrack = sampleBoxingGuardTrack(p);
        bodyScaleGroup.position.y = 0;
        root.updateMatrixWorld(true);
        footQPelvInv.copy(pelvisPivot.quaternion).invert();

        // Lead (left) foot stays solidly planted on canvas (zero sliding during .48 power cross!)
        footQScratch.setFromAxisAngle(axY, 18 * D);
        footOffScratch.copy(FOREFOOT_SOCKET).applyQuaternion(footQScratch);
        const lLow = lowestRotatedFootY(leftLeg, footQScratch);
        tmpV1.set(
          cachedBoxingLeftForefoot.x - footOffScratch.x * T,
          0.002001 - H * lLow,
          cachedBoxingLeftForefoot.z - footOffScratch.z * T
        );
        ikTipQ.copy(footQPelvInv).multiply(footQScratch);
        ikPole.set(0.22, 0, 1).applyQuaternion(footQPelvInv).normalize();
        solveContact(leftLeg.hipPivot, leftLeg.kneePivot, leftLeg.anklePivot, tmpV1, ZERO_VEC, ikTipQ, ikPole, false);

        // Rear (right) foot pivots smoothly around its planted forefoot ball during .48 power cross
        footQScratch.setFromAxisAngle(axY, bTrack.rightFootYawDeg * D);
        footQScratchB.setFromAxisAngle(axX, bTrack.rightFootPitchDeg * D);
        footQScratch.multiply(footQScratchB);
        footOffScratch.copy(FOREFOOT_SOCKET).applyQuaternion(footQScratch);
        const rLow = lowestRotatedFootY(rightLeg, footQScratch);
        tmpV1.set(
          cachedBoxingRightForefoot.x - footOffScratch.x * T,
          0.002001 - H * rLow,
          cachedBoxingRightForefoot.z - footOffScratch.z * T
        );
        ikTipQ.copy(footQPelvInv).multiply(footQScratch);
        ikPole.set(-0.18, 0, 1).applyQuaternion(footQPelvInv).normalize();
        solveContact(rightLeg.hipPivot, rightLeg.kneePivot, rightLeg.anklePivot, tmpV1, ZERO_VEC, ikTipQ, ikPole, false);

        // Final micro floor clamp (if any extreme profile toe dips by sub-mm)
        root.updateMatrixWorld(true);
        rootInv.copy(root.matrixWorld).invert();
        const lMinB = minFootY(leftLeg, rootInv, leftSoleWorld);
        const rMinB = minFootY(rightLeg, rootInv, rightSoleWorld);
        const liftB = Math.max(0, 0.002001 - Math.min(lMinB, rMinB));
        if (liftB > 0) {
          bodyScaleGroup.position.y += liftB;
          leftSoleWorld.y += liftB;
          rightSoleWorld.y += liftB;
        }
        root.updateMatrixWorld(true);
        rootInv.copy(root.matrixWorld).invert();

        // Cheek-hugging high-guard IK for Left & Right gloves (clean orthodox spacing, zero forearm overlap!)
        for (const s of [-1, 1]) {
          const wGuard = s === 1 ? bTrack.leftGuardW : bTrack.rightGuardW;
          if (wGuard < 1e-3) continue;
          const arm = s === 1 ? leftArm : rightArm;
          const thetaCheek = s === 1 ? 0.54 : Math.PI - 0.64;
          sampleHumanHeadSurface(0.35, thetaCheek, 0, cheekLocal);
          cheekNormLocal.set(cheekLocal.x, cheekLocal.y - 0.205, cheekLocal.z).normalize();
          // Transform cheek point & outward normal into root space + offset by glove radius (0.072) + clearance!
          cheekTargetRoot.copy(cheekLocal).applyMatrix4(headMesh.matrixWorld).applyMatrix4(rootInv);
          ikParentToRoot.multiplyMatrices(rootInv, headMesh.matrixWorld);
          ikLin.setFromMatrix4(ikParentToRoot);
          tmpV2.copy(cheekNormLocal).applyMatrix3(ikLin).normalize();
          cheekTargetRoot.addScaledVector(tmpV2, (s === 1 ? 0.095 : 0.088) * T);
          // Lead (left) guard sits slightly further forward of cheekbone at neutral guard; tucks tighter on rear cross (.48)!
          const leadForwardBoost = s === 1 ? (1 - bTrack.rightGuardW) * 0.01 + bTrack.rightGuardW * 0.048 : 0.016;
          cheekTargetRoot.z += leadForwardBoost * T;

          fkUpperQ.copy(arm.shoulderPivot.quaternion);
          fkLowerQ.copy(arm.elbowPivot.quaternion);
          fkTwistQ.copy(arm.forearmTwistPivot.quaternion);
          fkTipQ.copy(arm.handAnchor.quaternion);

          // Taped boxing wrist stays straight along the true solved elbow->glove forearm!
          // Pass 1 computes exact forearm direction with anatomically tucked ribs-down pole; Pass 2 aligns glove directly with it!
          ikPole.set(s * 0.22, -0.92, s === 1 ? 0.34 : -0.18).normalize();
          arm.shoulderPivot.getWorldPosition(tmpV3);
          tmpV3.applyMatrix4(rootInv);
          tmpV3.set(
            tmpV3.x + s * 0.04 * T,
            tmpV3.y - 0.25 * H,
            tmpV3.z + (s === 1 ? 0.08 : -0.06) * T
          );
          tmpV3.subVectors(cheekTargetRoot, tmpV3).normalize();
          ikGripN.set(-s * 0.76, -0.08, -0.64).normalize();
          ikGripN.addScaledVector(tmpV3, -ikGripN.dot(tmpV3));
          if (ikGripN.lengthSq() < 1e-6) ikGripN.set(-s, 0, 0);
          ikGripN.normalize();
          ikGripH.crossVectors(ikGripN, tmpV3).multiplyScalar(s).normalize();
          computeGripTipQ(arm.shoulderPivot.parent!, ikGripH, ikGripN, s, ikTipQ);
          solveContact(
            arm.shoulderPivot,
            arm.elbowPivot,
            arm.handAnchor,
            cheekTargetRoot,
            GLOVE_SOCKET,
            ikTipQ,
            ikPole,
            true,
            arm.forearmTwistPivot
          );
          // Exact Pass 2: read solved elbow -> wrist direction so glove & wrist have <= 8° physiological alignment!
          arm.shoulderPivot.updateMatrixWorld(true);
          arm.elbowPivot.getWorldPosition(tmpV2).applyMatrix4(rootInv);
          arm.handAnchor.getWorldPosition(tmpV3).applyMatrix4(rootInv);
          tmpV3.sub(tmpV2).normalize();
          ikGripN.set(-s * 0.76, -0.08, -0.64).normalize();
          ikGripN.addScaledVector(tmpV3, -ikGripN.dot(tmpV3));
          if (ikGripN.lengthSq() < 1e-6) ikGripN.set(-s, 0, 0);
          ikGripN.normalize();
          ikGripH.crossVectors(ikGripN, tmpV3).multiplyScalar(s).normalize();
          computeGripTipQ(arm.shoulderPivot.parent!, ikGripH, ikGripN, s, ikTipQ);
          solveContact(
            arm.shoulderPivot,
            arm.elbowPivot,
            arm.handAnchor,
            cheekTargetRoot,
            GLOVE_SOCKET,
            ikTipQ,
            ikPole,
            true,
            arm.forearmTwistPivot
          );

          arm.shoulderPivot.quaternion.slerp(fkUpperQ, 1 - wGuard);
          arm.elbowPivot.quaternion.slerp(fkLowerQ, 1 - wGuard);
          arm.forearmTwistPivot.quaternion.slerp(fkTwistQ, 1 - wGuard);
          arm.handAnchor.quaternion.slerp(fkTipQ, 1 - wGuard);
        }
      } else if (metrics.sportId === 'running') {
        // Treadmill stance-foot contact solver: support forefoot grips the belt and sweeps cleanly rearward [0..0.20] & [0.50..0.70]!
        const D = Math.PI / 180;
        root.updateMatrixWorld(true);
        footQPelvInv.copy(pelvisPivot.quaternion).invert();
        for (const s of [-1, 1]) {
          const leg = s === 1 ? leftLeg : rightLeg;
          const uSide = s === 1 ? p : (p + 0.5) % 1;
          // Active stance window [0.00..0.20] with smooth entry/release fade
          const wRunStance =
            uSide <= 0.22
              ? 1 - smooth5((uSide - 0.185) / 0.035)
              : uSide >= 0.97
                ? smooth5((uSide - 0.97) / 0.03)
                : 0;
          if (wRunStance < 1e-4) continue;

          const stU = uSide >= 0.97 ? 0 : Math.min(1, uSide / 0.20);
          const zFore = (0.135 - 0.345 * stU) * T; // constant rearward treadmill belt travel
          // Smooth foot rocker: slight midfoot touchdown (-4°) -> flat midstance (0°) -> toe-off push (+24°)
          const footPitchDeg = stU < 0.35 ? -4 * (1 - stU / 0.35) : 24 * smooth5((stU - 0.35) / 0.65);
          footQScratch.setFromAxisAngle(axX, footPitchDeg * D);
          footOffScratch.copy(FOREFOOT_SOCKET).applyQuaternion(footQScratch);
          const lowRun = lowestRotatedFootY(leg, footQScratch);

          fkUpperQ.copy(leg.hipPivot.quaternion);
          fkLowerQ.copy(leg.kneePivot.quaternion);
          fkTipQ.copy(leg.anklePivot.quaternion);

          tmpV1.set(
            s * 0.095 * T,
            0.002001 - H * lowRun,
            zFore - footOffScratch.z * T
          );
          ikTipQ.copy(footQPelvInv).multiply(footQScratch);
          ikPole.set(s * 0.06, 0, 1).applyQuaternion(footQPelvInv).normalize();
          solveContact(leg.hipPivot, leg.kneePivot, leg.anklePivot, tmpV1, ZERO_VEC, ikTipQ, ikPole, false);

          leg.hipPivot.quaternion.slerp(fkUpperQ, 1 - wRunStance);
          leg.kneePivot.quaternion.slerp(fkLowerQ, 1 - wRunStance);
          leg.anklePivot.quaternion.slerp(fkTipQ, 1 - wRunStance);
        }
        // Re-verify all-mesh floor clearance after treadmill stance solve
        root.updateMatrixWorld(true);
        rootInv.copy(root.matrixWorld).invert();
        const lMinR = minFootY(leftLeg, rootInv, leftSoleWorld);
        const rMinR = minFootY(rightLeg, rootInv, rightSoleWorld);
        const runMinY = Math.min(lMinR, rMinR);
        const runLift = Math.max(0, 0.002001 + Math.max(0, pose.airborneHeight) - runMinY);
        if (runLift > 0) {
          bodyScaleGroup.position.y += runLift;
          leftSoleWorld.y += runLift;
          rightSoleWorld.y += runLift;
        }
      }
    } else if (isSwimSport) {
      // Exact analytical forearm pronation solver: aligns palm normal (+Z of handAnchor) to desired world-space
      // downward/propulsive normal under non-uniform anthropometry scaling without altering wrist position!
      const alignSwimPalm = (
        arm: ArmRig,
        nx: number,
        ny: number,
        nz: number,
        wristCupRad: number
      ) => {
        arm.elbowPivot.updateWorldMatrix(true, false);
        ikParentToRoot.multiplyMatrices(rootInv, arm.elbowPivot.matrixWorld);
        ikLin.setFromMatrix4(ikParentToRoot);
        ikLinT.copy(ikLin).transpose(); // normal-preserving pullback: L^T * n_root -> n_local!
        tmpV1.set(nx, ny, nz).normalize().applyMatrix3(ikLinT);
        const pronationRad = Math.atan2(tmpV1.x, tmpV1.z);
        arm.forearmTwistPivot.rotation.set(0, pronationRad, 0);
        arm.handAnchor.rotation.set(wristCupRad, 0, 0, 'XYZ');
      };

      if (metrics.sportId === 'swimming') {
        // Codex cyclic 3D wrist + elbow-pole IK: deep high-elbow underwater pull + true over-water elbow/wrist clearance!
        root.updateMatrixWorld(true);
        rootInv.copy(root.matrixWorld).invert();
        for (const s of [-1, 1]) {
          const arm = s === 1 ? leftArm : rightArm;
          const uSide = s === 1 ? p : (p + 0.5) % 1;
          const cTrack = sampleCrawlIkTrack(uSide);

          // Preserve analytical hand orientation in shoulderPivot.parent space as natural wrist seed
          const shParent = arm.shoulderPivot.parent!;
          shParent.updateWorldMatrix(true, false);
          ikInv.copy(shParent.matrixWorld).invert();
          supportMat.multiplyMatrices(ikInv, arm.handAnchor.matrixWorld);
          crawlTipQ.setFromRotationMatrix(supportMat);

          arm.shoulderPivot.getWorldPosition(crawlShW);
          crawlShW.applyMatrix4(rootInv);
          crawlWTarget.set(
            crawlShW.x + s * T * cTrack.wristDx,
            0.86 + H * (cTrack.wristY - 0.86),
            crawlShW.z + T * cTrack.wristDz
          );
          crawlETarget.set(
            crawlShW.x + s * T * cTrack.elbowDx,
            0.86 + H * (cTrack.elbowY - 0.86),
            crawlShW.z + T * cTrack.elbowDz
          );
          // Convert elbow landmark into shoulder-parent pole vector
          crawlPoleP
            .copy(crawlETarget)
            .applyMatrix4(root.matrixWorld)
            .applyMatrix4(ikInv)
            .sub(arm.shoulderPivot.position);
          if (crawlPoleP.lengthSq() < 1e-6) crawlPoleP.set(s, 0, -1);
          crawlPoleP.normalize();

          solveContact(
            arm.shoulderPivot,
            arm.elbowPivot,
            arm.handAnchor,
            crawlWTarget,
            ZERO_VEC,
            crawlTipQ,
            crawlPoleP,
            true,
            arm.forearmTwistPivot
          );
          // Exact hydrodynamic palm pronation: palms ALWAYS down (-Y) in glide/recovery & backward (-Z) in pull!
          const pTarget = sampleCrawlPalmTarget(uSide);
          alignSwimPalm(arm, s * pTarget.nx, pTarget.ny, pTarget.nz, pTarget.wristCupRad);
        }
      } else if (metrics.sportId === 'breaststroke') {
        // Exact hydrodynamic palm pronation for Breaststroke: palms flat DOWN in glide/shoot, pitched out/back in outsweep & in/back in insweep!
        root.updateMatrixWorld(true);
        rootInv.copy(root.matrixWorld).invert();
        const bPalm = sampleBreaststrokePalmTarget(p);
        for (const s of [-1, 1]) {
          const arm = s === 1 ? leftArm : rightArm;
          alignSwimPalm(arm, s * bPalm.nx, bPalm.ny, bPalm.nz, bPalm.wristCupRad);
        }
      }

      root.updateMatrixWorld(true);
      rootInv.copy(root.matrixWorld).invert();
      const lMin = minFootY(leftLeg, rootInv, leftSoleWorld);
      const rMin = minFootY(rightLeg, rootInv, rightSoleWorld);
      const minY = Math.min(lMin, rMin);
      if (minY < 0.002001) {
        bodyScaleGroup.position.y += 0.002001 - minY;
      }
    }

    // Re-sync world matrices after all IK & floor adjustments
    root.updateMatrixWorld(true);

    // Sync Blender Photorealistic Human SkinnedMesh & 3-Layer Visibility (`skin` / `ecorche` / `skeleton`)
    applyLayerVisibility(bodyLayer, isFemale);
    const pinHumanToFloor =
      !isSwimSport && metrics.sportId !== 'cycling' && metrics.sportId !== 'rowing';
    const targetMinSoleY = Math.min(leftSoleWorld.y, rightSoleWorld.y);
    const isBoxingSport = metrics.sportId === 'boxing';
    const activeSkinRig = getActiveSkinRig(isFemale);
    if (activeSkinRig && activeSkinRig.group.visible) {
      activeSkinRig.syncFromProcedural(
        sourcePivots,
        derived,
        pose.leftHandGrip,
        pose.rightHandGrip,
        targetMinSoleY,
        pinHumanToFloor,
        isBoxingSport
      );
    }

    // Update ground-contact shadow blobs directly from each foot's true lowest vertex!
    const showShadows =
      !isSwimSport &&
      metrics.sportId !== 'cycling' &&
      metrics.sportId !== 'rowing';
    leftContactShadow.visible = showShadows;
    rightContactShadow.visible = showShadows;
    if (showShadows) {
      const lH = Math.max(0, leftSoleWorld.y);
      const rH = Math.max(0, rightSoleWorld.y);
      leftContactShadow.position.set(leftSoleWorld.x, 0.003, leftSoleWorld.z);
      rightContactShadow.position.set(rightSoleWorld.x, 0.003, rightSoleWorld.z);
      leftShadowMat.opacity = Math.max(0.08, 0.72 - lH * 1.1);
      rightShadowMat.opacity = Math.max(0.08, 0.72 - rH * 1.1);
      const lSc = 1 + lH * 0.45;
      const rSc = 1 + rH * 0.45;
      leftContactShadow.scale.set(lSc, lSc, 1);
      rightContactShadow.scale.set(rSc, rSc, 1);
    }

    // Subtle GRF reactive force-plate ring (no 3D arrows!)
    grfRing.visible = !isSwimSport;
    if (grfRing.visible) {
      const grfNorm = Math.min(100, (metrics.grfBw / 3.4) * 100);
      const [gr, gg, gb] = loadPctToRgb(grfNorm);
      grfRingMat.color.setRGB(gr, gg, gb);
      grfRingMat.opacity = 0.16 + (grfNorm / 100) * 0.34;
      const ringSc = 0.88 + (grfNorm / 100) * 0.42;
      grfRing.scale.set(ringSc, ringSc, 1);
    }

    // 3. Anatomically-Mapped Muscle Contraction (by ID, NOT blind array slot!)
    let quadMvc = 32;
    let hamMvc = 30;
    let torsoMvc = 32;
    let shoulderMvc = 28;
    let calfMvc = 30;
    for (const m of metrics.muscles) {
      if (m.id === 'quads') quadMvc = m.mvcPct;
      else if (m.id === 'hamstrings' || m.id === 'glutes') hamMvc = Math.max(hamMvc, m.mvcPct);
      else if (m.id === 'calves') calfMvc = m.mvcPct;
      else if (m.id === 'deltoids' || m.id === 'forearm' || m.id === 'biceps' || m.id === 'traps') {
        shoulderMvc = Math.max(shoulderMvc, m.mvcPct);
      } else if (m.id === 'core' || m.id === 'obliques' || m.id === 'erectors' || m.id === 'lats') {
        torsoMvc = Math.max(torsoMvc, m.mvcPct);
      }
    }
    updateMuscleGroup(quadMuscles, quadMvc, muscleVol);
    updateMuscleGroup(hamMuscles, hamMvc, muscleVol);
    updateMuscleGroup(torsoMuscles, torsoMvc, muscleVol);
    updateMuscleGroup(shoulderMuscles, shoulderMvc, muscleVol);
    updateMuscleGroup(calfMuscles, calfMvc, muscleVol);

    // Drive real Blender Z-Anatomy MRI Skeleton & Superficial Musculature with live % MVC colors!
    if (bodyLayer === 'ecorche' || bodyLayer === 'skeleton') {
      anatomyBodyRig.syncFromProcedural(
        sourcePivots,
        derived,
        {
          torso: torsoMvc,
          shoulderArm: shoulderMvc,
          quads: quadMvc,
          hamGlute: hamMvc,
          calves: calfMvc,
        },
        targetMinSoleY,
        pinHumanToFloor,
        isBoxingSport
      );
    }

    // 3a. Post-retarget exact 0.00mm Multi-Sport Prop & Contact IK on visible MakeHuman & MRI GLB rigs:
    //     Rowing (hands + stretchers), Golf (dual hands), Cycling (4-pt hoods + pedals),
    //     Weightlifting (traps shelf + dual hands <=20° wrist), Boxing (visible hand gloves)!
    if (metrics.sportId === 'rowing' || metrics.sportId === 'golf') {
      root.updateMatrixWorld(true);
      if (metrics.sportId === 'rowing') {
        postLockLWorld
          .set(0.15, rowHandle.position.y, rowHandle.position.z)
          .applyMatrix4(root.matrixWorld);
        postLockRWorld
          .set(-0.15, rowHandle.position.y, rowHandle.position.z)
          .applyMatrix4(root.matrixWorld);
        postLockShaftWorld.set(1, 0, 0).transformDirection(root.matrixWorld).normalize();
      } else {
        golfClubGroup.updateMatrixWorld(true);
        // Seat Lead Left palm cleanly below the butt cap (y=-0.022) & Trail Right cleanly below Left (y=-0.114)!
        postLockLWorld.set(0, -0.022, 0).applyMatrix4(golfClubGroup.matrixWorld);
        postLockRWorld.set(0, -0.114, 0).applyMatrix4(golfClubGroup.matrixWorld);
        postLockShaftWorld.set(0, 1, 0).transformDirection(golfClubGroup.matrixWorld).normalize();
      }
      leftArm.handAnchor.getWorldQuaternion(postLockHandQL);
      rightArm.handAnchor.getWorldQuaternion(postLockHandQR);

      const maxWristDeg = metrics.sportId === 'rowing' ? 4 : 20;
      if (activeSkinRig && activeSkinRig.group.visible) {
        activeSkinRig.lockHandToWorldTarget('l', postLockLWorld, postLockHandQL, postLockShaftWorld, maxWristDeg);
        activeSkinRig.lockHandToWorldTarget('r', postLockRWorld, postLockHandQR, postLockShaftWorld, maxWristDeg);
        if (metrics.sportId === 'rowing') {
          for (const side of ['l', 'r'] as const) {
            const st = side === 'l' ? leftFootStretcher : rightFootStretcher;
            st.updateMatrixWorld(true);
            postLockCleatW.set(0, 0.015, 0).applyMatrix4(st.matrixWorld);
            st.getWorldQuaternion(postLockFootQ);
            activeSkinRig.lockFootToWorldTarget(side, postLockCleatW, postLockFootQ);
          }
        }
      }
      if (bodyLayer === 'ecorche' || bodyLayer === 'skeleton') {
        anatomyBodyRig.lockHandToWorldTarget('l', postLockLWorld, postLockHandQL, postLockShaftWorld, maxWristDeg);
        anatomyBodyRig.lockHandToWorldTarget('r', postLockRWorld, postLockHandQR, postLockShaftWorld, maxWristDeg);
      }
    } else if (metrics.sportId === 'cycling') {
      root.updateMatrixWorld(true);
      postLockLWorld.copy(bikeHoodLeft).applyMatrix4(root.matrixWorld);
      postLockRWorld.copy(bikeHoodRight).applyMatrix4(root.matrixWorld);
      postLockShaftWorld.copy(BIKE_HOOD_TANGENT).transformDirection(root.matrixWorld).normalize();
      leftArm.handAnchor.getWorldQuaternion(postLockHandQL);
      rightArm.handAnchor.getWorldQuaternion(postLockHandQR);
      if (activeSkinRig && activeSkinRig.group.visible) {
        activeSkinRig.lockHandToWorldTarget('l', postLockLWorld, postLockHandQL, postLockShaftWorld, 16);
        activeSkinRig.lockHandToWorldTarget('r', postLockRWorld, postLockHandQR, postLockShaftWorld, 16);
        for (const side of ['l', 'r'] as const) {
          const plat = side === 'l' ? leftPedalPlat : rightPedalPlat;
          plat.updateMatrixWorld(true);
          postLockCleatW.set(0, 0.014, 0).applyMatrix4(plat.matrixWorld);
          plat.getWorldQuaternion(postLockFootQ);
          activeSkinRig.lockFootToWorldTarget(side, postLockCleatW, postLockFootQ);
        }
      }
      if (bodyLayer === 'ecorche' || bodyLayer === 'skeleton') {
        anatomyBodyRig.lockHandToWorldTarget('l', postLockLWorld, postLockHandQL, postLockShaftWorld, 16);
        anatomyBodyRig.lockHandToWorldTarget('r', postLockRWorld, postLockHandQR, postLockShaftWorld, 16);
      }
    } else if (metrics.sportId === 'weightlifting') {
      root.updateMatrixWorld(true);
      rootInv.copy(root.matrixWorld).invert();
      if (activeSkinRig && activeSkinRig.group.visible && activeSkinRig.getTrapShelfWorld(trapShelfWorld)) {
        // Seat Olympic barbell directly onto the visible GLB posterior upper-trapezius shelf!
        barbellGroup.position.copy(trapShelfWorld).applyMatrix4(rootInv);
        barbellGroup.updateMatrixWorld(true);
      }
      const gripHalfSpan = isFemale ? 0.325 * derived.heightScale : 0.365 * derived.heightScale;
      postLockLWorld
        .set(barbellGroup.position.x + gripHalfSpan, barbellGroup.position.y, barbellGroup.position.z)
        .applyMatrix4(root.matrixWorld);
      postLockRWorld
        .set(barbellGroup.position.x - gripHalfSpan, barbellGroup.position.y, barbellGroup.position.z)
        .applyMatrix4(root.matrixWorld);
      postLockShaftWorld.set(1, 0, 0).transformDirection(root.matrixWorld).normalize();
      leftArm.handAnchor.getWorldQuaternion(postLockHandQL);
      rightArm.handAnchor.getWorldQuaternion(postLockHandQR);
      if (activeSkinRig && activeSkinRig.group.visible) {
        activeSkinRig.lockHandToWorldTarget('l', postLockLWorld, postLockHandQL, postLockShaftWorld, 20);
        activeSkinRig.lockHandToWorldTarget('r', postLockRWorld, postLockHandQR, postLockShaftWorld, 20);
      }
      if (bodyLayer === 'ecorche' || bodyLayer === 'skeleton') {
        anatomyBodyRig.lockHandToWorldTarget('l', postLockLWorld, postLockHandQL, postLockShaftWorld, 20);
        anatomyBodyRig.lockHandToWorldTarget('r', postLockRWorld, postLockHandQR, postLockShaftWorld, 20);
      }
    } else if (isBoxingSport) {
      root.updateMatrixWorld(true);
      rootInv.copy(root.matrixWorld).invert();
      root.getWorldQuaternion(rootQuatInv).invert();
      const gloveScale = derived.heightScale * (isFemale ? 0.94 : 1.0);
      for (const side of ['l', 'r'] as const) {
        const glove = side === 'l' ? leftGlove : rightGlove;
        const arm = side === 'l' ? leftArm : rightArm;
        let ok = false;
        if (activeSkinRig && activeSkinRig.group.visible) {
          ok = activeSkinRig.getHandPoseWorld(side, gloveWorldPos, gloveWorldQ);
        } else if (bodyLayer === 'ecorche' || bodyLayer === 'skeleton') {
          ok = anatomyBodyRig.getHandPoseWorld(side, gloveWorldPos, gloveWorldQ);
        }
        if (!ok) {
          arm.handAnchor.getWorldPosition(gloveWorldPos);
          arm.handAnchor.getWorldQuaternion(gloveWorldQ);
        }
        glove.position.copy(gloveWorldPos).applyMatrix4(rootInv);
        glove.quaternion.copy(rootQuatInv).multiply(gloveWorldQ);
        glove.scale.setScalar(gloveScale);
      }
    }

    // 3b. Dynamic bone-locked Neck & Trapezius Straps
    for (let i = 0; i < dynamicNeckStraps.length; i += 1) {
      const strap = dynamicNeckStraps[i];
      strapP0.copy(strap.originLocal);
      if (strap.originNode !== thoraxPivot) {
        strap.originNode.localToWorld(strapP0);
        thoraxPivot.worldToLocal(strapP0);
      }
      strapP1.copy(strap.insertLocal);
      if (strap.insertNode !== thoraxPivot) {
        strap.insertNode.localToWorld(strapP1);
        thoraxPivot.worldToLocal(strapP1);
      }
      strapY.subVectors(strapP1, strapP0);
      const len = Math.max(0.01, strapY.length());
      strapY.divideScalar(len);

      strapZ.copy(strap.outwardRef).addScaledVector(strapY, -strap.outwardRef.dot(strapY));
      if (strapZ.lengthSq() < 1e-5) strapZ.set(0, 0, -1);
      strapZ.normalize();
      strapX.crossVectors(strapY, strapZ).normalize();
      strapBasis.makeBasis(strapX, strapY, strapZ);

      strap.mesh.position.copy(strapP0);
      strap.mesh.quaternion.setFromRotationMatrix(strapBasis);
      const mvc = strap.muscleKind === 'shoulder' ? shoulderMvc : torsoMvc;
      const bulge = (1 + (mvc / 100) * 0.10) * muscleVol;
      strap.mesh.scale.set(bulge, len, bulge);
    }

    // 4. Clean Subdermal Thermal Stress Glows (hero joints: Knee & Shoulder) + Clickable Hit Zones
    for (const ind of indicators) {
      const jl = metrics.joints[ind.jointId];
      const pct =
        ind.side === 'left'
          ? jl.leftPct
          : ind.side === 'right'
            ? jl.rightPct
            : jl.loadPct;
      const [r, g, b] = loadPctToRgb(pct);
      scratchColor.setRGB(r, g, b);

      const isSelected =
        selectedJoint !== null &&
        selectedJoint.id === ind.jointId &&
        (selectedJoint.side === ind.side || ind.side === 'center');
      const isHero = ind.jointId === 'knee' || ind.jointId === 'shoulder';

      ind.ringMesh.visible = false;

      if (isSelected) {
        // Show clean compact cyan pin ONLY on the explicitly selected joint
        ind.coreMat.color.copy(scratchHighlight);
        ind.coreMat.emissive.copy(scratchHighlight);
        ind.coreMat.emissiveIntensity = 1.25;
        ind.coreMat.opacity = 0.92;
        ind.coreMesh.scale.setScalar(0.32);
      } else {
        // Keep generous invisible hit-sphere for easy 3D clicking with zero visual clutter
        ind.coreMat.opacity = 0;
        ind.coreMesh.scale.setScalar(1.0);
      }

      if (isSelected) {
        ind.haloSprite.visible = true;
        ind.haloMat.color.copy(scratchHighlight);
        ind.haloMat.opacity = 0.42;
        ind.haloSprite.scale.setScalar(0.165);
      } else if (isHero && pct >= 38) {
        // Soft subdermal thermal stress glow: quiet below 38%, warm amber 45-74%, crisp clinical red >=75%
        const tHeat = Math.min(1, (pct - 38) / 62);
        ind.haloSprite.visible = true;
        ind.haloMat.color.copy(scratchColor);
        ind.haloMat.opacity = pct >= 75 ? 0.28 + tHeat * 0.24 : 0.06 + tHeat * 0.18;
        const glowSc = 0.115 + tHeat * 0.075;
        ind.haloSprite.scale.setScalar(glowSc);
      } else {
        ind.haloSprite.visible = false;
        ind.haloMat.opacity = 0;
      }
      ind.group.scale.setScalar(1.0);
    }

    // 5. Sport Props visibility & animation
    for (const key of Object.keys(propContainers) as SportId[]) {
      propContainers[key].visible = key === metrics.sportId;
    }
    leftGlove.visible = metrics.sportId === 'boxing';
    rightGlove.visible = metrics.sportId === 'boxing';

    switch (metrics.sportId) {
      case 'football': {
        // Stationary ball at exact .480 dorsal-instep contact B; launches ballistically after .480 with clean fade/reset!
        const hz = SPORT_CONFIGS.football.naturalHz;
        if (p < 0.48) {
          soccerBall.position.copy(cachedFootballBall);
          soccerBall.rotation.set(0, 0, 0);
          soccerBallMat.opacity = 1;
        } else if (p < 0.88) {
          const tau = (p - 0.48) / hz;
          const by = Math.max(0.112, cachedFootballBall.y + 3.2 * tau - 4.905 * tau * tau);
          soccerBall.position.set(
            cachedFootballBall.x - 0.35 * tau,
            by,
            cachedFootballBall.z + 9.2 * tau
          );
          soccerBall.rotation.set(tau * 14, 0, 0);
          soccerBallMat.opacity = p < 0.78 ? 1 : 1 - smooth5((p - 0.78) / 0.10);
        } else {
          soccerBall.position.copy(cachedFootballBall);
          soccerBall.rotation.set(0, 0, 0);
          soccerBallMat.opacity = smooth5((p - 0.90) / 0.08);
        }
        break;
      }
      case 'basketball': {
        // Exact visible right-hand surface tangent through .480 release -> ballistic shot with -X backspin -> smooth fade/reset!
        const hz = SPORT_CONFIGS.basketball.naturalHz;
        rootInv.copy(root.matrixWorld).invert();
        if (p < 0.48) {
          getVisibleRightHandSupport(BBALL_DIR, tmpV1);
          basketBall.position.copy(tmpV1).addScaledVector(BBALL_DIR, 0.122);
          basketBall.rotation.set(0, 0, 0);
          basketBallMat.opacity = p < 0.05 ? smooth5(p / 0.05) : 1;
          // Smoothly lock visible GLB left guide hand onto lateral ball side, peeling cleanly off over .385-.440!
          const wGuideGlb = p < 0.44 ? 1 - smooth5((p - 0.385) / 0.055) : 0;
          if (wGuideGlb > 1e-3 && activeSkinRig && activeSkinRig.group.visible) {
            postLockLWorld
              .set(basketBall.position.x + 0.112, basketBall.position.y + 0.012, basketBall.position.z + 0.042)
              .applyMatrix4(root.matrixWorld);
            leftArm.handAnchor.getWorldQuaternion(postLockHandQL);
            activeSkinRig.lockHandToWorldTarget('l', postLockLWorld, postLockHandQL, undefined, 24, wGuideGlb);
          }
        } else if (p < 0.92) {
          const tau = (p - 0.48) / hz;
          basketBall.position.set(
            cachedBasketballRelease.x,
            Math.max(0.122, cachedBasketballRelease.y + 4.7 * tau - 4.905 * tau * tau),
            cachedBasketballRelease.z + 4.0 * tau
          );
          basketBall.rotation.set(-tau * 12, 0, 0); // authentic shooter's backspin about -X!
          basketBallMat.opacity = p < 0.80 ? 1 : 1 - smooth5((p - 0.80) / 0.12);
        } else {
          getVisibleRightHandSupport(BBALL_DIR, tmpV1);
          basketBall.position.copy(tmpV1).addScaledVector(BBALL_DIR, 0.122);
          basketBall.rotation.set(0, 0, 0);
          basketBallMat.opacity = smooth5((p - 0.92) / 0.07);
        }
        break;
      }
      case 'tennis': {
        // Rigid adult racket + authentic .33 court bounce rising ballistically into exact .54 string sweet-spot!
        syncRigidHandProp(racketGroup, racketSocket, rightArm.handAnchor, 0.160);
        const hz = SPORT_CONFIGS.tennis.naturalHz;
        const bounceX = cachedTennisImpact.x - 0.12;
        const bounceY = 0.036;
        const bounceZ = cachedTennisImpact.z + 1.55;
        if (p < 0.33) {
          // Incoming descent to court bounce at .33
          const dtPre = (0.33 - p) / hz;
          const uFade = smooth5((p - 0.06) / 0.10);
          tennisBall.position.set(
            bounceX - 0.08 * dtPre,
            Math.max(0.036, bounceY + 2.8 * dtPre + 4.905 * dtPre * dtPre * 0.25),
            bounceZ + 4.2 * dtPre
          );
          tennisBallMat.opacity = p < 0.06 ? 0 : uFade;
        } else if (p <= 0.54) {
          // True ballistic rise from court bounce (.33) straight into exact .54 string-bed contact!
          const dtBC = (0.54 - 0.33) / hz;
          const u = (p - 0.33) / (0.54 - 0.33);
          tennisBall.position.set(
            bounceX + (cachedTennisImpact.x - bounceX) * u,
            (1 - u) * bounceY + u * cachedTennisImpact.y + 0.5 * 9.81 * dtBC * dtBC * u * (1 - u),
            bounceZ + (cachedTennisImpact.z - bounceZ) * u
          );
          tennisBall.rotation.x = u * 8;
          tennisBallMat.opacity = 1;
        } else {
          // High-speed topspin forehand launch downrange (+Z) with smooth fade before next rally ball!
          const tau = (p - 0.54) / hz;
          tennisBall.position.set(
            cachedTennisImpact.x + 0.8 * tau,
            Math.max(0.036, cachedTennisImpact.y + 2.2 * tau - 4.905 * tau * tau),
            cachedTennisImpact.z + 11.5 * tau
          );
          tennisBall.rotation.x = tau * 32; // heavy topspin about +X for travel toward +Z!
          tennisBallMat.opacity = p < 0.76 ? 1 : 1 - smooth5((p - 0.76) / 0.14);
        }
        break;
      }
      case 'padel': {
        // Controlled-face 38mm carbon paddle + AUTHENTIC 3-EVENT BACK-GLASS RALLY (floor .22 -> glass .35 -> contact .54)!
        syncPadelRacket(p);
        const hz = SPORT_CONFIGS.padel.naturalHz;
        const wallZ = -0.879; // front of glass (-0.913) + ball radius (0.034)
        const wallX = Math.max(-0.82, Math.min(0.82, cachedPadelImpact.x - 0.16));
        const dtGlassToHit = (0.54 - 0.35) / hz;
        const dtFloorToHit = (0.54 - 0.22) / hz;
        const vzAfter = (cachedPadelImpact.z - wallZ) / dtGlassToHit;
        const vzBefore = -vzAfter / 0.82; // normal glass restitution ~0.82!
        const dtFloorToGlass = (0.35 - 0.22) / hz;
        const floorZ = wallZ - vzBefore * dtFloorToGlass;
        const floorX = wallX - 0.06;
        const floorY = 0.034;

        if (p < 0.22) {
          // Incoming lob dropping onto court floor bounce at .22
          const dtPre = (0.22 - p) / hz;
          padelBall.position.set(
            floorX + 0.04 * dtPre,
            Math.max(0.034, floorY + 2.4 * dtPre + 2.2 * dtPre * dtPre),
            floorZ - vzBefore * dtPre * 0.65
          );
          padelBallMat.opacity = p < 0.05 ? 0 : smooth5((p - 0.05) / 0.08);
        } else if (p <= 0.54) {
          // Continuous gravity arc across floor (.22) -> BACK GLASS REBOUND (.35) -> exact paddle contact (.54)!
          const uAll = (p - 0.22) / (0.54 - 0.22);
          const yBall =
            (1 - uAll) * floorY +
            uAll * cachedPadelImpact.y +
            0.5 * 9.81 * dtFloorToHit * dtFloorToHit * uAll * (1 - uAll);
          if (p <= 0.35) {
            const uFG = (p - 0.22) / (0.35 - 0.22);
            padelBall.position.set(
              floorX + (wallX - floorX) * uFG,
              yBall,
              floorZ + (wallZ - floorZ) * uFG
            );
          } else {
            const uGC = (p - 0.35) / (0.54 - 0.35);
            padelBall.position.set(
              wallX + (cachedPadelImpact.x - wallX) * uGC,
              yBall,
              wallZ + (cachedPadelImpact.z - wallZ) * uGC
            );
          }
          padelBall.rotation.x = uAll * 10;
          padelBallMat.opacity = 1;
        } else {
          // Crisp flat/slice return forward out of the court with smooth fade!
          const tau = (p - 0.54) / hz;
          padelBall.position.set(
            cachedPadelImpact.x + 0.45 * tau,
            Math.max(0.034, cachedPadelImpact.y + 1.4 * tau - 4.905 * tau * tau),
            cachedPadelImpact.z + 10.5 * tau
          );
          padelBall.rotation.x = -tau * 16;
          padelBallMat.opacity = p < 0.78 ? 1 : 1 - smooth5((p - 0.78) / 0.14);
        }
        break;
      }
      case 'golf': {
        // Exact un-clamped driver-face tee contact (+12.5 deg loft); launches downrange (+X) & resets cleanly before address!
        const hz = SPORT_CONFIGS.golf.naturalHz;
        const teeH = Math.max(0.018, cachedGolfTeePos.y - 0.022);
        golfTee.scale.set(1, teeH / 0.052, 1);
        golfTee.position.set(cachedGolfTeePos.x, teeH * 0.5, cachedGolfTeePos.z);
        golfTurfPad.position.set(cachedGolfTeePos.x, 0.0035, cachedGolfTeePos.z);

        if (p < 0.54) {
          golfBall.position.copy(cachedGolfTeePos);
          golfBallMat.opacity = 1;
        } else if (p < 0.88) {
          const tau = (p - 0.54) / hz;
          const speed = 13.5;
          golfBall.position.set(
            cachedGolfTeePos.x + cachedGolfLaunchDir.x * speed * tau,
            Math.max(0.024, cachedGolfTeePos.y + cachedGolfLaunchDir.y * speed * tau - 4.905 * tau * tau * 0.35),
            cachedGolfTeePos.z + cachedGolfLaunchDir.z * speed * tau
          );
          golfBallMat.opacity = p < 0.76 ? 1 : 1 - smooth5((p - 0.76) / 0.12);
        } else {
          golfBall.position.copy(cachedGolfTeePos);
          golfBallMat.opacity = smooth5((p - 0.89) / 0.08);
        }
        break;
      }
      case 'volleyball': {
        // Independent ballistic descending set arriving into exact .54 open-palm contact (0mm penetration) -> explosive spike!
        const hz = SPORT_CONFIGS.volleyball.naturalHz;
        if (p <= 0.54) {
          const dtBefore = (0.54 - p) / hz;
          // Reverse ballistic trace of incoming set peaking visibly right above hitter at 40..50% -> exact .54 contact!
          volleyball.position.set(
            cachedVolleyballContact.x - 0.18 * dtBefore,
            Math.max(0.105, cachedVolleyballContact.y + 0.65 * dtBefore - 2.6 * dtBefore * dtBefore),
            cachedVolleyballContact.z + 0.45 * dtBefore
          );
          volleyball.rotation.set(-dtBefore * 4, 0, 0);
          volleyballMat.opacity = p < 0.12 ? 0 : smooth5((p - 0.12) / 0.10);
        } else {
          const tau = (p - 0.54) / hz;
          volleyball.position.set(
            cachedVolleyballContact.x + 0.4 * tau,
            Math.max(0.105, cachedVolleyballContact.y - 4.0 * tau - 4.905 * tau * tau),
            cachedVolleyballContact.z + 11.0 * tau
          );
          volleyball.rotation.set(tau * 22, 0, 0);
          volleyballMat.opacity = p < 0.76 ? 1 : 1 - smooth5((p - 0.76) / 0.14);
        }
        break;
      }
      default:
        break;
    }
  };

  const getHeroJointWorldPositions = (out: HeroJointWorldPositions) => {
    const activeRig = getActiveSkinRig(activeIsFemale);
    if (activeRig && activeRig.group.visible && activeRig.getHeroJointPositions(out)) {
      return;
    }
    if (
      (activeLayerMode === 'ecorche' || activeLayerMode === 'skeleton') &&
      anatomyBodyRig.getHeroJointPositions(out)
    ) {
      return;
    }
    leftArm.shoulderPivot.getWorldPosition(out.leftShoulder);
    rightArm.shoulderPivot.getWorldPosition(out.rightShoulder);
    leftLeg.kneePivot.getWorldPosition(out.leftKnee);
    rightLeg.kneePivot.getWorldPosition(out.rightKnee);
    pelvisPivot.getWorldPosition(out.pelvis);
  };

  const dispose = () => {
    humanSkinRig?.dispose();
    femaleSkinRig?.dispose();
    anatomyBodyRig.dispose();
    eyeTex.dispose();
    hairTex.dispose();
    padelFaceTex.dispose();
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
  };

  return {
    root,
    pickables,
    attachHumanGlb,
    attachFemaleGlb,
    attachSkeletonGlb,
    attachMusclesGlb,
    getHeroJointWorldPositions,
    update,
    dispose,
  };
}
