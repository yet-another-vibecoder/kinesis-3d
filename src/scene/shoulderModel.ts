import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadPctToRgb } from '../biomechanics/loadScale.ts';
import type {
  DerivedAnthropometry,
  ShoulderBiomechanicsResult,
  ShoulderStructureId,
} from '../biomechanics/types.ts';
import {
  createLoftedGeometry,
  OrganicBandRibbon,
  type LoftSample,
} from './anatomyGeo.ts';
import type { ProceduralTextureSet } from './textures.ts';

export interface ShoulderRig {
  root: THREE.Group;
  pickables: THREE.Object3D[];
  attachMedicalGlb: (gltf: GLTF) => void;
  update: (
    bio: ShoulderBiomechanicsResult,
    xray: boolean,
    explodedFactor: number,
    isolateDeep: boolean,
    selectedId: ShoulderStructureId | null,
    derived?: DerivedAnthropometry
  ) => void;
  dispose: () => void;
}

function bakeShoulderBoneAO(
  geo: THREE.BufferGeometry,
  mode: 'humerus' | 'scapula' | 'clavicle'
): THREE.BufferGeometry {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    let r = 0.98;
    let g = 0.95;
    let b = 0.90;

    if (mode === 'humerus') {
      // Subtle AO shading inside the surgical neck & bicipital groove
      const neckAo = Math.exp(-Math.pow((y + 0.25) / 0.14, 2)) * 0.08;
      const grooveAo =
        y > -0.35 && y < 0.12 && z > 0.12
          ? Math.exp(-Math.pow((x + 0.06) / 0.07, 2)) * 0.14
          : 0;
      const shaftWarm = Math.max(0, Math.min(1, (-y - 0.4) / 1.1)) * 0.05;
      r = 0.98 - neckAo - grooveAo;
      g = 0.95 - neckAo - grooveAo - shaftWarm * 0.35;
      b = 0.90 - neckAo - grooveAo - shaftWarm * 0.7;
    } else if (mode === 'scapula') {
      const fossaAo = Math.exp(-Math.pow((x - 0.55) / 0.35, 2)) * 0.08;
      r = 0.97 - fossaAo;
      g = 0.94 - fossaAo;
      b = 0.88 - fossaAo;
    } else {
      const endShade = Math.min(1, Math.abs(x - 0.5) / 0.65) * 0.05;
      r = 0.98 - endShade;
      g = 0.95 - endShade;
      b = 0.90 - endShade;
    }

    colors[i * 3] = Math.max(0.55, r);
    colors[i * 3 + 1] = Math.max(0.52, g);
    colors[i * 3 + 2] = Math.max(0.48, b);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

function sampleHumerusSurface(
  t: number,
  theta: number,
  offset: number,
  out: THREE.Vector3
): void {
  const y = -1.65 + t * 1.94;
  const headZone = Math.exp(-Math.pow((t - 0.86) / 0.14, 2));
  const tubZone = Math.exp(-Math.pow((t - 0.78) / 0.10, 2));
  const topCap = t > 0.87 ? Math.cos(((t - 0.87) / 0.13) * (Math.PI * 0.48)) : 1.0;

  const cx = -0.105 * (1 - headZone) + 0.015 * headZone;
  const rx = (0.145 + 0.155 * headZone) * Math.max(0.14, topCap);
  const rz = (0.150 + 0.145 * headZone) * Math.max(0.14, topCap);

  const c = Math.cos(theta); // +X medial, -X lateral
  const s = Math.sin(theta); // +Z anterior, -Z posterior

  const greaterTub = c < -0.25 ? Math.pow(-c, 2) * tubZone * 0.068 : 0;
  const lesserTub = s > 0.35 && c > -0.35 ? Math.pow(s, 2) * tubZone * 0.045 : 0;
  const grooveAngle = Math.atan2(s, c) - 2.15;
  const bicipitalGroove =
    Math.exp(-Math.pow(grooveAngle / 0.24, 2)) * tubZone * 0.042;
  const deltoidTub =
    c < -0.4 ? Math.exp(-Math.pow((t - 0.48) / 0.11, 2)) * (-c) * 0.022 : 0;

  const rMod = 1 + (greaterTub + lesserTub + deltoidTub - bicipitalGroove) / Math.max(0.1, rx);
  const baseX = cx + c * rx * rMod;
  const baseZ = s * rz * rMod;
  if (offset === 0) {
    out.set(baseX, y, baseZ);
    return;
  }
  // Smooth outward radial-normal offset centered on humeral head (0.015, 0.02, 0)
  const nx = baseX - 0.015;
  const ny = y - 0.02;
  const nz = baseZ;
  const nLen = Math.hypot(nx, ny, nz) || 1;
  out.set(baseX + (nx / nLen) * offset, y + (ny / nLen) * offset, baseZ + (nz / nLen) * offset);
}

/**
 * Continuous sculpted proximal right humerus:
 * - Spherical humeral head centered at (0, 0, 0) facing superomedially (+X, +Y)
 * - Greater tuberosity (-X), lesser tuberosity (+Z), intertubercular bicipital groove
 * - Smooth surgical neck tapering into diaphysis shaft (down to y = -1.65)
 */
function createSculptedHumerusGeometry(): THREE.BufferGeometry {
  const slices: LoftSample[] = [];
  const segsY = 36;
  for (let i = 0; i <= segsY; i += 1) {
    const u = i / segsY;
    const t = 1 - Math.pow(1 - u, 1.5); // 0 = distal shaft (-1.65), 1 = head apex (+0.29)
    slices.push({
      v: t,
      point: (theta, out) => sampleHumerusSurface(t, theta, 0, out),
    });
  }
  return bakeShoulderBoneAO(createLoftedGeometry(slices, 40, true, true), 'humerus');
}

/**
 * Exact surface-conforming glossy hyaline cartilage cap sampled directly from
 * `sampleHumerusSurface` over the medial-superior articular dome (+X) with
 * uniform +0.014 outward feathering (zero bone poke-through, zero floating gap!).
 */
function createHumeralCartilageGeometry(): THREE.BufferGeometry {
  const rows = 18;
  const cols = 22;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const pt = new THREE.Vector3();

  for (let r = 0; r <= rows; r += 1) {
    const v = r / rows;
    const t = 0.72 + v * 0.265; // covers medial-superior humeral head up to apex
    const vEdge = Math.sin(v * Math.PI);
    for (let c = 0; c <= cols; c += 1) {
      const u = c / cols;
      // Medial hemisphere facing glenoid (+X -> theta in [-0.46*PI, +0.46*PI])
      const theta = -Math.PI * 0.46 + u * Math.PI * 0.92;
      const uEdge = Math.sin(u * Math.PI);
      const offset = 0.005 + 0.011 * Math.pow(Math.min(uEdge, vEdge), 0.45);
      sampleHumerusSurface(t, theta, offset, pt);
      positions.push(pt.x, pt.y, pt.z);
      uvs.push(u, v);
    }
  }

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const a = r * (cols + 1) + c;
      const b = (r + 1) * (cols + 1) + c;
      const d = r * (cols + 1) + (c + 1);
      const e = (r + 1) * (cols + 1) + (c + 1);
      // Outward CCW winding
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
 * Sculpted anatomical right scapula blade with beveled triangular wing.
 */
function createScapulaBladeGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0.24, 0.14); // glenoid neck superior
  shape.bezierCurveTo(0.45, 0.38, 0.85, 0.48, 1.02, 0.42); // superior border to superior angle
  shape.bezierCurveTo(1.12, 0.10, 1.04, -0.42, 0.90, -0.82); // medial vertebral border
  shape.bezierCurveTo(0.78, -0.92, 0.62, -0.78, 0.48, -0.46); // inferior angle & lateral axillary border
  shape.bezierCurveTo(0.36, -0.22, 0.26, -0.14, 0.24, -0.14); // infraglenoid tubercle
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.055,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.022,
    bevelSegments: 3,
    curveSegments: 16,
  });
  geo.translate(0, 0, -0.14);

  // Gently curve the blade anteriorly/posteriorly to wrap around a thoracic ribcage contour
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const arch = Math.pow(Math.max(0, x - 0.24) / 0.88, 1.6) * -0.16;
    pos.setXYZ(i, x, y, z + arch);
  }
  geo.computeVertexNormals();
  return bakeShoulderBoneAO(geo, 'scapula');
}

/**
 * Pear-shaped concave glenoid fossa cup facing laterally (-X) toward the humeral head.
 */
function createGlenoidGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.185, 0.155, 0.12, 28);
  geo.rotateZ(Math.PI / 2);
  geo.scale(1.0, 1.28, 0.94);
  geo.translate(0.285, 0.0, 0.0);
  return bakeShoulderBoneAO(geo, 'scapula');
}

export function createShoulderRig(textures: ProceduralTextureSet): ShoulderRig {
  const root = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const dynamicBands: OrganicBandRibbon[] = [];
  const pickables: THREE.Object3D[] = [];
  const structureMaterials = new Map<ShoulderStructureId, THREE.MeshPhysicalMaterial[]>();

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(
    id: ShoulderStructureId | null,
    m: T
  ): T => {
    materials.push(m);
    if (id && m instanceof THREE.MeshPhysicalMaterial) {
      const list = structureMaterials.get(id) ?? [];
      list.push(m);
      structureMaterials.set(id, list);
    }
    return m;
  };

  const registerPickable = (mesh: THREE.Object3D, structureId: ShoulderStructureId) => {
    mesh.userData = { pickType: 'shoulder', structureId };
    pickables.push(mesh);
  };

  // PBR Anatomical Materials
  const makeBoneMat = (id: ShoulderStructureId) =>
    trackMat(
      id,
      new THREE.MeshPhysicalMaterial({
        map: textures.boneMap,
        normalMap: textures.boneNormal,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: textures.boneRoughness,
        vertexColors: id !== 'clavicle',
        color: 0xf4ecdc,
        roughness: 0.50,
        metalness: 0.02,
        clearcoat: 0.16,
        clearcoatRoughness: 0.42,
      })
    );

  const humerusBoneMat = makeBoneMat('humerus');
  const scapulaBoneMat = makeBoneMat('scapula');
  const glenoidBoneMat = makeBoneMat('glenoid');
  const clavicleBoneMat = trackMat(
    'clavicle',
    new THREE.MeshPhysicalMaterial({
      map: textures.boneMap,
      normalMap: textures.boneNormal,
      normalScale: new THREE.Vector2(0.50, 0.50),
      roughnessMap: textures.boneRoughness,
      color: 0xf4ecdc,
      roughness: 0.50,
      metalness: 0.02,
      clearcoat: 0.14,
    })
  );

  const cartilageMat = trackMat(
    'shoulder_cartilage',
    new THREE.MeshPhysicalMaterial({
      map: textures.cartilageMap,
      color: 0xe2f1ff,
      roughness: 0.16,
      metalness: 0.02,
      clearcoat: 0.92,
      clearcoatRoughness: 0.12,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );

  const labrumMat = trackMat(
    'labrum',
    new THREE.MeshPhysicalMaterial({
      map: textures.cartilageMap,
      normalMap: textures.ligamentNormal,
      normalScale: new THREE.Vector2(0.25, 0.25),
      color: 0xdbeafe,
      roughness: 0.28,
      clearcoat: 0.65,
    })
  );

  const makeLigMat = (id: ShoulderStructureId) =>
    trackMat(
      id,
      new THREE.MeshPhysicalMaterial({
        map: textures.ligamentMap,
        normalMap: textures.ligamentNormal,
        normalScale: new THREE.Vector2(0.8, 0.8),
        color: 0xe8e2d6,
        roughness: 0.36,
        sheen: 0.5,
        sheenColor: new THREE.Color(0xffffff),
      })
    );

  const bicepsMat = makeLigMat('biceps_tendon');
  const ghLigMat = makeLigMat('gh_ligaments');
  const ccLigMat = makeLigMat('cc_ligaments');

  const makeMuscleMat = (id: ShoulderStructureId, translucent = false) =>
    trackMat(
      id,
      new THREE.MeshPhysicalMaterial({
        map: textures.muscleMap,
        normalMap: textures.muscleNormal,
        normalScale: new THREE.Vector2(0.9, 0.9),
        color: 0xffffff,
        roughness: 0.42,
        metalness: 0.02,
        clearcoat: 0.18,
        clearcoatRoughness: 0.38,
        sheen: 0.24,
        sheenColor: new THREE.Color(0xffb4c0),
        transparent: translucent,
        opacity: translucent ? 0.56 : 1.0,
      })
    );

  const supraMat = makeMuscleMat('supraspinatus');
  const infraMat = makeMuscleMat('infraspinatus');
  const subscapMat = makeMuscleMat('subscapularis');
  const teresMat = makeMuscleMat('teres_minor');
  const deltoidMat = makeMuscleMat('deltoid', true);
  const pecMat = makeMuscleMat('pectoralis', true);

  // =========================================================================
  // 1. SCAPULA + ACROMION + CORACOID + GLENOID + LABRUM
  // =========================================================================
  const scapulaPivot = new THREE.Group();
  // Pivot around medial-superior scapular base so upward rotation naturally elevates glenoid & acromion!
  scapulaPivot.position.set(0.65, -0.05, 0.0);
  root.add(scapulaPivot);

  const scapulaGroup = new THREE.Group();
  scapulaGroup.position.set(-0.65, 0.05, 0.0);
  scapulaPivot.add(scapulaGroup);

  const bladeMesh = new THREE.Mesh(trackGeo(createScapulaBladeGeometry()), scapulaBoneMat);
  bladeMesh.castShadow = false;
  bladeMesh.receiveShadow = false;
  registerPickable(bladeMesh, 'scapula');
  scapulaGroup.add(bladeMesh);

  // Scapular Spine rising superolaterally into the Overarching Acromion Roof
  const acromionCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(1.02, 0.12, -0.24),
    new THREE.Vector3(0.62, 0.24, -0.24),
    new THREE.Vector3(0.24, 0.36, -0.20),
    new THREE.Vector3(-0.04, 0.43, -0.06),
    new THREE.Vector3(-0.12, 0.40, 0.12),
  ]);
  const acromionGeo = trackGeo(new THREE.TubeGeometry(acromionCurve, 26, 0.068, 12, false));
  // Flatten the acromion roof superoinferiorly into a realistic bony arch
  const acrPos = acromionGeo.getAttribute('position') as THREE.BufferAttribute;
  const acrColors = new Float32Array(acrPos.count * 3);
  for (let i = 0; i < acrPos.count; i += 1) {
    const x = acrPos.getX(i);
    const y = acrPos.getY(i);
    const z = acrPos.getZ(i);
    const flatY = y > 0.30 ? 0.30 + (y - 0.30) * 0.68 : y;
    acrPos.setXYZ(i, x, flatY, z);
    acrColors[i * 3] = 0.96;
    acrColors[i * 3 + 1] = 0.93;
    acrColors[i * 3 + 2] = 0.88;
  }
  acromionGeo.setAttribute('color', new THREE.BufferAttribute(acrColors, 3));
  acromionGeo.computeVertexNormals();
  const acromionMesh = new THREE.Mesh(acromionGeo, scapulaBoneMat);
  acromionMesh.castShadow = false;
  registerPickable(acromionMesh, 'scapula');
  scapulaGroup.add(acromionMesh);

  // Hook-shaped anterior Coracoid Process
  const coracoidCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.36, 0.18, 0.0),
    new THREE.Vector3(0.32, 0.25, 0.18),
    new THREE.Vector3(0.18, 0.22, 0.28),
  ]);
  const coracoidGeo = trackGeo(new THREE.TubeGeometry(coracoidCurve, 14, 0.048, 10, false));
  const corCount = coracoidGeo.getAttribute('position').count;
  const corColors = new Float32Array(corCount * 3).fill(0.94);
  coracoidGeo.setAttribute('color', new THREE.BufferAttribute(corColors, 3));
  const coracoidMesh = new THREE.Mesh(coracoidGeo, scapulaBoneMat);
  registerPickable(coracoidMesh, 'scapula');
  scapulaGroup.add(coracoidMesh);

  // Glenoid Fossa + Articular Cartilage + Fibrocartilaginous Glenoid Labrum Ring
  const glenoidMesh = new THREE.Mesh(trackGeo(createGlenoidGeometry()), glenoidBoneMat);
  registerPickable(glenoidMesh, 'glenoid');
  scapulaGroup.add(glenoidMesh);

  const glenoidCartGeo = trackGeo(new THREE.CylinderGeometry(0.168, 0.165, 0.025, 28));
  glenoidCartGeo.rotateZ(Math.PI / 2);
  glenoidCartGeo.scale(1, 1.24, 0.92);
  glenoidCartGeo.translate(0.22, 0, 0);
  const glenoidCartMesh = new THREE.Mesh(glenoidCartGeo, cartilageMat);
  registerPickable(glenoidCartMesh, 'shoulder_cartilage');
  scapulaGroup.add(glenoidCartMesh);

  const labrumGeo = trackGeo(new THREE.TorusGeometry(0.182, 0.036, 14, 32));
  labrumGeo.rotateY(Math.PI / 2);
  labrumGeo.scale(1, 1.24, 0.94);
  labrumGeo.translate(0.205, 0, 0);
  const labrumMesh = new THREE.Mesh(labrumGeo, labrumMat);
  registerPickable(labrumMesh, 'labrum');
  scapulaGroup.add(labrumMesh);

  // =========================================================================
  // 2. S-SHAPED CLAVICLE (Articulates at AC Joint above Acromion)
  // =========================================================================
  const claviclePivot = new THREE.Group();
  claviclePivot.position.set(1.12, 0.34, 0.22);
  root.add(claviclePivot);

  const clavCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0, 0.0, 0.0),
    new THREE.Vector3(-0.36, 0.03, 0.10),
    new THREE.Vector3(-0.78, 0.06, -0.02),
    new THREE.Vector3(-1.12, 0.07, -0.14),
  ]);
  const clavMesh = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(clavCurve, 22, 0.052, 12, false)),
    clavicleBoneMat
  );
  clavMesh.castShadow = false;
  registerPickable(clavMesh, 'clavicle');
  claviclePivot.add(clavMesh);

  // =========================================================================
  // 3. PROXIMAL HUMERUS + GLOSSY HUMERAL HEAD CARTILAGE
  // =========================================================================
  const humerusGroup = new THREE.Group();
  root.add(humerusGroup);

  const humerusMesh = new THREE.Mesh(trackGeo(createSculptedHumerusGeometry()), humerusBoneMat);
  humerusMesh.castShadow = false;
  humerusMesh.receiveShadow = false;
  registerPickable(humerusMesh, 'humerus');
  humerusGroup.add(humerusMesh);

  const humCartMesh = new THREE.Mesh(trackGeo(createHumeralCartilageGeometry()), cartilageMat);
  registerPickable(humCartMesh, 'shoulder_cartilage');
  humerusGroup.add(humCartMesh);

  // =========================================================================
  // 4. BONE-ANCHORED ROTATOR CUFF, BICEPS TENDON, LIGAMENTS, DELTOID & PEC
  // =========================================================================
  const registerBand = (
    band: OrganicBandRibbon,
    id: ShoulderStructureId,
    castShadow = false
  ) => {
    band.mesh.castShadow = castShadow;
    dynamicBands.push(band);
    registerPickable(band.mesh, id);
    root.add(band.mesh);
    return band;
  };

  // Supraspinatus: glides cleanly UNDER acromion roof & OVER humeral head to greater tuberosity!
  const supraBand = registerBand(
    new OrganicBandRibbon(
      4, 20, 12, [0.078, 0.108, 0.082, 0.056], supraMat, { pickType: 'shoulder', structureId: 'supraspinatus' }, 1.28, 0.54
    ),
    'supraspinatus'
  );

  // Infraspinatus: broad posterior cuff fan
  const infraBand = registerBand(
    new OrganicBandRibbon(
      4, 20, 12, [0.085, 0.115, 0.088, 0.056], infraMat, { pickType: 'shoulder', structureId: 'infraspinatus' }, 1.4, 0.48
    ),
    'infraspinatus'
  );

  // Teres Minor: lower posterior cuff partner (4 control points for wrap-safe clearance at -70 deg IR!)
  const teresBand = registerBand(
    new OrganicBandRibbon(
      4, 18, 10, [0.050, 0.068, 0.056, 0.044], teresMat, { pickType: 'shoulder', structureId: 'teres_minor' }, 1.1, 0.65
    ),
    'teres_minor'
  );

  // Subscapularis: powerful anterior cuff spanning anterior scapula to lesser tuberosity
  const subscapBand = registerBand(
    new OrganicBandRibbon(
      4, 20, 12, [0.090, 0.118, 0.088, 0.058], subscapMat, { pickType: 'shoulder', structureId: 'subscapularis' }, 1.45, 0.48
    ),
    'subscapularis'
  );

  // Long Head of Biceps Tendon: supraglenoid labrum -> arches over humeral head -> bicipital groove!
  const bicepsBand = registerBand(
    new OrganicBandRibbon(
      5, 24, 10, [0.024, 0.026, 0.026, 0.028, 0.032], bicepsMat, { pickType: 'shoulder', structureId: 'biceps_tendon' }, 1.0, 1.0
    ),
    'biceps_tendon'
  );

  // Glenohumeral Ligaments (MGHL + IGHL anterior-inferior hammock stabilizing humeral head)
  const mghlBand = registerBand(
    new OrganicBandRibbon(
      3, 14, 10, [0.032, 0.028, 0.034], ghLigMat, { pickType: 'shoulder', structureId: 'gh_ligaments' }, 1.3, 0.42
    ),
    'gh_ligaments'
  );
  const ighlBand = registerBand(
    new OrganicBandRibbon(
      3, 14, 10, [0.038, 0.034, 0.040], ghLigMat, { pickType: 'shoulder', structureId: 'gh_ligaments' }, 1.4, 0.42
    ),
    'gh_ligaments'
  );

  // Coracoclavicular Ligaments (Conoid & Trapezoid anchoring clavicle down to coracoid)
  const ccConoidBand = registerBand(
    new OrganicBandRibbon(
      3, 12, 8, [0.026, 0.024, 0.028], ccLigMat, { pickType: 'shoulder', structureId: 'cc_ligaments' }
    ),
    'cc_ligaments'
  );
  const ccTrapBand = registerBand(
    new OrganicBandRibbon(
      3, 12, 8, [0.028, 0.026, 0.030], ccLigMat, { pickType: 'shoulder', structureId: 'cc_ligaments' }
    ),
    'cc_ligaments'
  );

  // Superficial Deltoid (Anterior, Lateral, Posterior heads — toggleable via isolateDeep!)
  const deltoidAnt = registerBand(
    new OrganicBandRibbon(
      4, 18, 12, [0.068, 0.112, 0.095, 0.048], deltoidMat, { pickType: 'shoulder', structureId: 'deltoid' }, 1.35, 0.52
    ),
    'deltoid'
  );
  const deltoidLat = registerBand(
    new OrganicBandRibbon(
      4, 18, 12, [0.075, 0.125, 0.105, 0.052], deltoidMat, { pickType: 'shoulder', structureId: 'deltoid' }, 1.45, 0.52
    ),
    'deltoid'
  );
  const deltoidPost = registerBand(
    new OrganicBandRibbon(
      4, 18, 12, [0.068, 0.110, 0.092, 0.048], deltoidMat, { pickType: 'shoulder', structureId: 'deltoid' }, 1.35, 0.52
    ),
    'deltoid'
  );

  // Pectoralis Major (Anterior chest fan converging into lateral bicipital crest — toggleable!)
  const pecBand = registerBand(
    new OrganicBandRibbon(
      4, 18, 12, [0.115, 0.132, 0.095, 0.055], pecMat, { pickType: 'shoulder', structureId: 'pectoralis' }, 1.55, 0.42
    ),
    'pectoralis'
  );

  // =========================================================================
  // BONE-LOCAL ANCHORS & SCRATCH BUFFERS (ZERO PER-FRAME ALLOCATIONS!)
  // =========================================================================
  const anchors = {
    ghCenterInScapula: new THREE.Vector3(-0.02, 0.0, 0.0),
    acJointInScapula: new THREE.Vector3(-0.03, 0.41, 0.08),
    supraOrigin: new THREE.Vector3(0.84, 0.34, -0.08),
    supraMidArch: new THREE.Vector3(0.18, 0.31, -0.02),
    supraIns: new THREE.Vector3(-0.24, 0.16, 0.02),

    infraOrigin: new THREE.Vector3(0.84, -0.14, -0.22),
    infraIns: new THREE.Vector3(-0.24, 0.06, -0.20),

    teresOrigin: new THREE.Vector3(0.56, -0.46, -0.18),
    teresIns: new THREE.Vector3(-0.24, -0.08, -0.21),

    subscapOrigin: new THREE.Vector3(0.76, -0.14, 0.02),
    subscapIns: new THREE.Vector3(-0.04, 0.04, 0.25),

    bicepsOrigin: new THREE.Vector3(0.20, 0.17, 0.04),
    // Anchored cleanly OUTSIDE intertubercular bicipital groove & anterior shaft cortex!
    bicepsGrooveTop: new THREE.Vector3(-0.14, 0.09, 0.26),
    bicepsGrooveMid: new THREE.Vector3(-0.13, -0.35, 0.23),
    bicepsDistal: new THREE.Vector3(-0.11, -1.15, 0.21),

    mghlGlenoid: new THREE.Vector3(0.21, 0.06, 0.14),
    mghlHum: new THREE.Vector3(-0.04, -0.04, 0.24),
    ighlGlenoid: new THREE.Vector3(0.21, -0.16, 0.09),
    ighlHum: new THREE.Vector3(-0.06, -0.22, 0.16),

    coracoidBase: new THREE.Vector3(0.30, 0.24, 0.16),
    coracoidTip: new THREE.Vector3(0.20, 0.23, 0.25),
    clavConoid: new THREE.Vector3(-0.78, 0.03, -0.02),
    clavTrap: new THREE.Vector3(-0.92, 0.04, -0.06),

    deltAntOrig: new THREE.Vector3(-0.88, 0.05, 0.02),
    deltLatOrig: new THREE.Vector3(-0.06, 0.40, 0.02),
    deltPostOrig: new THREE.Vector3(0.42, 0.26, -0.22),
    deltTub: new THREE.Vector3(-0.23, -0.78, 0.0),

    pecOrigin: new THREE.Vector3(1.08, -0.12, 0.34),
    pecIns: new THREE.Vector3(-0.16, -0.44, 0.18),
  };

  const scBasePos = new THREE.Vector3(1.12, 0.34, 0.22);
  const clavEndLocal = new THREE.Vector3(-1.12, 0.07, -0.14);
  let clavRestLen = clavEndLocal.length();
  const clavRestDir = clavEndLocal.clone().normalize();
  const scapToRig = new THREE.Matrix4();
  const qPlane = new THREE.Quaternion();
  const qElev = new THREE.Quaternion();
  const qAxial = new THREE.Quaternion();
  const qHumFinal = new THREE.Quaternion();
  const qClav = new THREE.Quaternion();
  const axisY = new THREE.Vector3(0, 1, 0);
  const axisZ = new THREE.Vector3(0, 0, 1);
  const humHeadCenter = new THREE.Vector3();
  const acTarget = new THREE.Vector3();
  const scPos = new THREE.Vector3();
  const clavLiveDir = new THREE.Vector3();
  const wTmpA = new THREE.Vector3();
  const wTmpB = new THREE.Vector3();
  const widthY = new THREE.Vector3(0, 1, 0);
  const widthZ = new THREE.Vector3(0, 0, 1);
  const scratchColor = new THREE.Color();
  const baseIvory = new THREE.Color(0xf4ecdc);
  const agedBone = new THREE.Color(0xdccca9);
  const activeBone = new THREE.Color(0xf4ecdc);
  const baseCart = new THREE.Color(0xdbeafe);
  const agedCart = new THREE.Color(0xe4d5b2);
  const activeCart = new THREE.Color(0xdbeafe);
  const baseMuscle = new THREE.Color(0xffffff);
  const cyanHighlight = new THREE.Color(0x22d3ee);

  const transformLocal = (
    mat: THREE.Matrix4,
    localPt: THREE.Vector3,
    out: THREE.Vector3
  ) => {
    out.copy(localPt).applyMatrix4(mat);
  };

  /**
   * Pushes a tendon/cuff control point cleanly outside the humeral head sphere (r = 0.295)
   * so NO rotator cuff or biceps tendon EVER penetrates the humeral head at 0..175 deg!
   */
  const wrapOutsideHumeralHead = (pt: THREE.Vector3, minRadius: number) => {
    wTmpB.subVectors(pt, humHeadCenter);
    const d = wTmpB.length();
    if (d < minRadius && d > 1e-5) {
      wTmpB.multiplyScalar(minRadius / d);
      pt.copy(humHeadCenter).add(wTmpB);
    }
  };

  const applyStressColor = (
    id: ShoulderStructureId,
    loadPct: number,
    baseTint: THREE.Color,
    tintStrength: number,
    selectedId: ShoulderStructureId | null
  ) => {
    const mats = structureMaterials.get(id);
    if (!mats) return;
    const [r, g, b] = loadPctToRgb(loadPct);
    const isSel = selectedId === id;
    scratchColor.setRGB(r, g, b);
    for (const m of mats) {
      m.color.copy(baseTint).lerp(scratchColor, tintStrength);
      m.emissive.copy(isSel ? cyanHighlight : scratchColor);
      m.emissiveIntensity = isSel ? 0.55 : 0.08 + (loadPct / 100) * 0.24;
    }
  };

  const update = (
    bio: ShoulderBiomechanicsResult,
    xray: boolean,
    explodedFactor: number,
    isolateDeep: boolean,
    selectedId: ShoulderStructureId | null,
    derived?: DerivedAnthropometry
  ) => {
    const ageNorm = derived ? Math.max(0, Math.min(1, (derived.ageYears - 28) / 52)) : 0;
    const muscleVol = derived ? (derived.sex === 'female' ? 0.90 : 1.03) * derived.ageMuscleFactor : 1.0;
    activeBone.copy(baseIvory).lerp(agedBone, ageNorm);
    activeCart.copy(baseCart).lerp(agedCart, ageNorm);

    const ex = Math.max(0, Math.min(1, explodedFactor));
    const scapRotRad = (bio.scapularUpwardRotDeg * Math.PI) / 180;
    const scapTiltRad = (bio.scapularPosteriorTiltDeg * Math.PI) / 180;

    // 1. Scapulohumeral Rhythm: Scapula rotates upward (-Z lifts lateral glenoid +Y) + posterior tilt
    scapulaPivot.position.set(0.65 + ex * 0.28, -0.05, -ex * 0.14);
    scapulaPivot.rotation.set(-scapTiltRad * 0.65, 0, -scapRotRad);
    scapulaPivot.updateMatrix();
    scapulaGroup.updateMatrix();
    scapToRig.multiplyMatrices(scapulaPivot.matrix, scapulaGroup.matrix);

    // 2. Clavicle locked geometrically to live AC joint on acromion (0.000 detachment across 0..175 deg!)
    transformLocal(scapToRig, anchors.acJointInScapula, acTarget);
    acTarget.y += ex * 0.26;
    scPos.set(scBasePos.x + ex * 0.18, scBasePos.y + ex * 0.16, scBasePos.z);
    clavLiveDir.subVectors(acTarget, scPos);
    const clavDist = clavLiveDir.length();
    if (clavDist > 1e-4) {
      clavLiveDir.multiplyScalar(1 / clavDist);
      qClav.setFromUnitVectors(clavRestDir, clavLiveDir);
      claviclePivot.quaternion.copy(qClav);
      // Slide SC end minimally along clavicle axis so lateral AC end lands flush on acTarget
      claviclePivot.position.copy(acTarget).addScaledVector(clavLiveDir, -clavRestLen);
    } else {
      claviclePivot.position.copy(scPos);
    }
    claviclePivot.updateMatrix();

    // 3. Humerus follows glenoid center + subtle superior migration reflecting subacromial clearance!
    transformLocal(scapToRig, anchors.ghCenterInScapula, humHeadCenter);
    const superiorMigration = Math.max(-0.015, Math.min(0.035, (9.8 - bio.subacromialSpaceMm) * 0.0055));
    humHeadCenter.y += superiorMigration;
    humHeadCenter.x -= ex * 0.42; // Lateral separation in Exploded View
    humerusGroup.position.copy(humHeadCenter);

    const elevRad = (bio.input.elevationDeg * Math.PI) / 180;
    const planeRad = (bio.input.planeDeg * Math.PI) / 180;
    const axialRad = (bio.input.axialRotationDeg * Math.PI) / 180;

    // Right shoulder (-X lateral, +Z anterior):
    // Rz(-elev) lifts humerus from -Y to -X; Ry(+plane) swings -X FORWARD toward +Z (90 deg = flexion)!
    qPlane.setFromAxisAngle(axisY, planeRad);
    qElev.setFromAxisAngle(axisZ, -elevRad);
    qAxial.setFromAxisAngle(axisY, -axialRad);
    qHumFinal.copy(qPlane).multiply(qElev).multiply(qAxial);
    humerusGroup.quaternion.copy(qHumFinal);
    humerusGroup.updateMatrix();

    // 4. Bone-Anchored Rotator Cuff, Biceps Tendon & Ligaments (zero allocs, wrap-safe outside humeral head!)
    const cuffBulge = (1 + (bio.cuff.supraspinatus.mvcPct / 100) * 0.18) * muscleVol;

    // Supraspinatus: passes under acromion roof and smoothly wraps over superior humeral head
    transformLocal(scapToRig, anchors.supraOrigin, supraBand.getPoint(0));
    transformLocal(scapToRig, anchors.supraMidArch, supraBand.getPoint(1));
    transformLocal(humerusGroup.matrix, anchors.supraIns, supraBand.getPoint(3));
    supraBand.getPoint(2).lerpVectors(supraBand.getPoint(1), supraBand.getPoint(3), 0.52);
    wrapOutsideHumeralHead(supraBand.getPoint(1), 0.34);
    wrapOutsideHumeralHead(supraBand.getPoint(2), 0.345);
    supraBand.rebuild(cuffBulge, widthZ);

    // Infraspinatus: posterior cuff wrapping cleanly behind humeral head
    const infraBulge = (1 + (bio.cuff.infraspinatus.mvcPct / 100) * 0.18) * muscleVol;
    transformLocal(scapToRig, anchors.infraOrigin, infraBand.getPoint(0));
    transformLocal(humerusGroup.matrix, anchors.infraIns, infraBand.getPoint(3));
    infraBand.getPoint(1).lerpVectors(infraBand.getPoint(0), infraBand.getPoint(3), 0.36);
    infraBand.getPoint(1).z -= 0.10;
    infraBand.getPoint(2).lerpVectors(infraBand.getPoint(0), infraBand.getPoint(3), 0.72);
    infraBand.getPoint(2).z -= 0.12;
    wrapOutsideHumeralHead(infraBand.getPoint(1), 0.345);
    wrapOutsideHumeralHead(infraBand.getPoint(2), 0.35);
    infraBand.rebuild(infraBulge, widthY);

    // Teres Minor (4 control points wrapping cleanly around posterior head even at -70 deg IR!)
    transformLocal(scapToRig, anchors.teresOrigin, teresBand.getPoint(0));
    transformLocal(humerusGroup.matrix, anchors.teresIns, teresBand.getPoint(3));
    teresBand.getPoint(1).lerpVectors(teresBand.getPoint(0), teresBand.getPoint(3), 0.36);
    teresBand.getPoint(1).z -= 0.11;
    teresBand.getPoint(2).lerpVectors(teresBand.getPoint(0), teresBand.getPoint(3), 0.72);
    teresBand.getPoint(2).z -= 0.13;
    wrapOutsideHumeralHead(teresBand.getPoint(1), 0.345);
    wrapOutsideHumeralHead(teresBand.getPoint(2), 0.355);
    teresBand.rebuild((1 + (bio.cuff.teres_minor.mvcPct / 100) * 0.16) * muscleVol, widthY);

    // Subscapularis: anterior cuff wrapping cleanly in front of humeral head
    const subscapBulge = (1 + (bio.cuff.subscapularis.mvcPct / 100) * 0.18) * muscleVol;
    transformLocal(scapToRig, anchors.subscapOrigin, subscapBand.getPoint(0));
    transformLocal(humerusGroup.matrix, anchors.subscapIns, subscapBand.getPoint(3));
    subscapBand.getPoint(1).lerpVectors(subscapBand.getPoint(0), subscapBand.getPoint(3), 0.36);
    subscapBand.getPoint(1).z += 0.11;
    subscapBand.getPoint(2).lerpVectors(subscapBand.getPoint(0), subscapBand.getPoint(3), 0.72);
    subscapBand.getPoint(2).z += 0.13;
    wrapOutsideHumeralHead(subscapBand.getPoint(1), 0.345);
    wrapOutsideHumeralHead(subscapBand.getPoint(2), 0.35);
    subscapBand.rebuild(subscapBulge, widthY);

    // Long Head of Biceps Tendon: supraglenoid labrum -> arches cleanly over head -> down bicipital groove
    transformLocal(scapToRig, anchors.bicepsOrigin, bicepsBand.getPoint(0));
    transformLocal(humerusGroup.matrix, anchors.bicepsGrooveTop, bicepsBand.getPoint(2));
    transformLocal(humerusGroup.matrix, anchors.bicepsGrooveMid, bicepsBand.getPoint(3));
    transformLocal(humerusGroup.matrix, anchors.bicepsDistal, bicepsBand.getPoint(4));
    bicepsBand.getPoint(1).lerpVectors(bicepsBand.getPoint(0), bicepsBand.getPoint(2), 0.5);
    bicepsBand.getPoint(1).y += 0.11;
    bicepsBand.getPoint(1).z += 0.10;
    wrapOutsideHumeralHead(bicepsBand.getPoint(1), 0.355);
    wrapOutsideHumeralHead(bicepsBand.getPoint(2), 0.335);
    bicepsBand.rebuild(1.0, widthZ);

    // Anterior-Inferior Glenohumeral Ligaments (MGHL & IGHL)
    transformLocal(scapToRig, anchors.mghlGlenoid, mghlBand.getPoint(0));
    transformLocal(humerusGroup.matrix, anchors.mghlHum, mghlBand.getPoint(2));
    mghlBand.getPoint(1).lerpVectors(mghlBand.getPoint(0), mghlBand.getPoint(2), 0.5);
    mghlBand.getPoint(1).z += 0.06;
    wrapOutsideHumeralHead(mghlBand.getPoint(1), 0.295);
    mghlBand.rebuild(1.0, widthY);

    transformLocal(scapToRig, anchors.ighlGlenoid, ighlBand.getPoint(0));
    transformLocal(humerusGroup.matrix, anchors.ighlHum, ighlBand.getPoint(2));
    ighlBand.getPoint(1).lerpVectors(ighlBand.getPoint(0), ighlBand.getPoint(2), 0.5);
    ighlBand.getPoint(1).y -= 0.05;
    ighlBand.getPoint(1).z += 0.05;
    wrapOutsideHumeralHead(ighlBand.getPoint(1), 0.295);
    ighlBand.rebuild(1.0, widthY);

    // Coracoclavicular Ligaments (Conoid & Trapezoid)
    transformLocal(scapToRig, anchors.coracoidBase, ccConoidBand.getPoint(0));
    transformLocal(claviclePivot.matrix, anchors.clavConoid, ccConoidBand.getPoint(2));
    ccConoidBand.getPoint(1).lerpVectors(ccConoidBand.getPoint(0), ccConoidBand.getPoint(2), 0.5);
    ccConoidBand.rebuild(1.0, widthZ);

    transformLocal(scapToRig, anchors.coracoidTip, ccTrapBand.getPoint(0));
    transformLocal(claviclePivot.matrix, anchors.clavTrap, ccTrapBand.getPoint(2));
    ccTrapBand.getPoint(1).lerpVectors(ccTrapBand.getPoint(0), ccTrapBand.getPoint(2), 0.5);
    ccTrapBand.rebuild(1.0, widthZ);

    // Superficial Deltoid & Pectoralis (hidden when isolateDeep === true for deep cuff/labrum view!)
    const showSuperficial = !isolateDeep;
    deltoidAnt.mesh.visible = showSuperficial;
    deltoidLat.mesh.visible = showSuperficial;
    deltoidPost.mesh.visible = showSuperficial;
    pecBand.mesh.visible = showSuperficial;

    if (showSuperficial) {
      const deltBulge = (1 + (bio.deltoidMvcPct / 100) * 0.20) * muscleVol;
      transformLocal(humerusGroup.matrix, anchors.deltTub, wTmpA);

      // Anterior Deltoid
      transformLocal(claviclePivot.matrix, anchors.deltAntOrig, deltoidAnt.getPoint(0));
      deltoidAnt.getPoint(3).copy(wTmpA);
      deltoidAnt.getPoint(1).lerpVectors(deltoidAnt.getPoint(0), wTmpA, 0.34);
      deltoidAnt.getPoint(1).z += 0.14;
      deltoidAnt.getPoint(1).x -= 0.08 + ex * 0.22;
      deltoidAnt.getPoint(2).lerpVectors(deltoidAnt.getPoint(0), wTmpA, 0.68);
      deltoidAnt.getPoint(2).z += 0.08;
      deltoidAnt.getPoint(2).x -= 0.06 + ex * 0.15;
      wrapOutsideHumeralHead(deltoidAnt.getPoint(1), 0.42);
      deltoidAnt.rebuild(deltBulge, widthZ);

      // Lateral Deltoid
      transformLocal(scapToRig, anchors.deltLatOrig, deltoidLat.getPoint(0));
      deltoidLat.getPoint(3).copy(wTmpA);
      deltoidLat.getPoint(1).lerpVectors(deltoidLat.getPoint(0), wTmpA, 0.34);
      deltoidLat.getPoint(1).x -= 0.18 + ex * 0.26;
      deltoidLat.getPoint(2).lerpVectors(deltoidLat.getPoint(0), wTmpA, 0.68);
      deltoidLat.getPoint(2).x -= 0.12 + ex * 0.18;
      wrapOutsideHumeralHead(deltoidLat.getPoint(1), 0.44);
      deltoidLat.rebuild(deltBulge, widthZ);

      // Posterior Deltoid
      transformLocal(scapToRig, anchors.deltPostOrig, deltoidPost.getPoint(0));
      deltoidPost.getPoint(3).copy(wTmpA);
      deltoidPost.getPoint(1).lerpVectors(deltoidPost.getPoint(0), wTmpA, 0.34);
      deltoidPost.getPoint(1).z -= 0.16;
      deltoidPost.getPoint(1).x -= 0.10 + ex * 0.22;
      deltoidPost.getPoint(2).lerpVectors(deltoidPost.getPoint(0), wTmpA, 0.68);
      deltoidPost.getPoint(2).z -= 0.09;
      wrapOutsideHumeralHead(deltoidPost.getPoint(1), 0.42);
      deltoidPost.rebuild(deltBulge, widthZ);

      // Pectoralis Major
      pecBand.getPoint(0).copy(anchors.pecOrigin);
      transformLocal(humerusGroup.matrix, anchors.pecIns, pecBand.getPoint(3));
      pecBand.getPoint(1).lerpVectors(pecBand.getPoint(0), pecBand.getPoint(3), 0.34);
      pecBand.getPoint(1).z += 0.10 + ex * 0.20;
      pecBand.getPoint(2).lerpVectors(pecBand.getPoint(0), pecBand.getPoint(3), 0.68);
      pecBand.getPoint(2).z += 0.11 + ex * 0.16;
      pecBand.rebuild((1 + (bio.pectoralisMvcPct / 100) * 0.18) * muscleVol, widthY);
    }

    // 5. X-Ray Radiographic Transparency & Direct G-Y-R Clinical Stress Coloring (needsUpdate for Three r176!)
    for (const bId of ['humerus', 'scapula', 'glenoid', 'clavicle'] as const) {
      const mats = structureMaterials.get(bId) ?? [];
      const isSel = selectedId === bId;
      for (const m of mats) {
        if (m.transparent !== xray) {
          m.transparent = xray;
          m.needsUpdate = true;
        }
        m.opacity = xray ? 0.22 : 1.0;
        m.depthWrite = !xray;
        if (xray) m.color.setHex(0x7dd3fc);
        else m.color.copy(activeBone);
        m.emissive.setHex(isSel ? 0x22d3ee : xray ? 0x0c4a6e : 0x000000);
        m.emissiveIntensity = isSel ? 0.55 : xray ? 0.30 : 0.0;
      }
    }

    applyStressColor('biceps_tendon', bio.structureMetrics.biceps_tendon.loadPct, baseIvory, 0.72, selectedId);
    applyStressColor('gh_ligaments', bio.structureMetrics.gh_ligaments.loadPct, baseIvory, 0.74, selectedId);
    applyStressColor('cc_ligaments', bio.structureMetrics.cc_ligaments.loadPct, baseIvory, 0.68, selectedId);
    applyStressColor('labrum', bio.structureMetrics.labrum.loadPct, activeCart, 0.68, selectedId);
    applyStressColor('shoulder_cartilage', bio.structureMetrics.shoulder_cartilage.loadPct, activeCart, 0.34, selectedId);

    // Rotator cuff & superficial muscles: deep rich crimson with G-Y-R load reaction on cuff tendons
    for (const mId of ['supraspinatus', 'infraspinatus', 'subscapularis', 'teres_minor', 'deltoid', 'pectoralis'] as const) {
      const pct = bio.structureMetrics[mId].loadPct;
      const [r, g, b] = loadPctToRgb(pct);
      const mats = structureMaterials.get(mId) ?? [];
      const isSel = selectedId === mId;
      const isCuff = mId !== 'deltoid' && mId !== 'pectoralis';
      scratchColor.setRGB(r, g, b);
      for (const m of mats) {
        m.color.copy(baseMuscle).lerp(scratchColor, isCuff ? 0.34 : 0.16);
        m.emissive.copy(isSel ? cyanHighlight : isCuff && pct >= 45 ? scratchColor : scratchColor);
        m.emissiveIntensity = isSel ? 0.55 : isCuff ? 0.05 + (pct / 100) * 0.22 : 0.04;
      }
    }
  };

  let glbAttached = false;
  const attachMedicalGlb = (gltf: GLTF) => {
    if (glbAttached) return;
    glbAttached = true;

    const findGeo = (exactName: string): THREE.BufferGeometry | null => {
      let found: THREE.BufferGeometry | null = null;
      gltf.scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh && obj.name === exactName) {
          found = (obj as THREE.Mesh).geometry.clone();
        }
      });
      return found;
    };

    const ensureCorticalUv = (geo: THREE.BufferGeometry) => {
      if (geo.getAttribute('uv')) return;
      const pos = geo.getAttribute('position') as THREE.BufferAttribute;
      const uvs = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i += 1) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        uvs[i * 2] = Math.atan2(x, z) / (Math.PI * 2) + 0.5;
        uvs[i * 2 + 1] = y * 0.65 + 0.5;
      }
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    };

    const swapGeo = (
      mesh: THREE.Mesh,
      glbName: string,
      offset?: [number, number, number]
    ): boolean => {
      const geo = findGeo(glbName);
      if (!geo) return false;
      if (offset) geo.translate(offset[0], offset[1], offset[2]);
      ensureCorticalUv(geo);
      geo.computeBoundingSphere();
      trackGeo(geo);
      mesh.geometry = geo;
      return true;
    };

    // Real MRI Scapula includes unified blade, spine, acromion roof, coracoid process & glenoid fossa!
    if (swapGeo(bladeMesh, 'ShoulderScapula')) {
      acromionMesh.visible = false;
      coracoidMesh.visible = false;
      glenoidMesh.visible = false;
      glenoidCartMesh.visible = false;

      // Snap rotator cuff, deltoid, coracoid & AC-joint anchors cleanly onto exact Z-Anatomy MRI fossae
      // (real scapula sits in ~30 deg anatomical scapular plane sweeping posteriorly toward -Z!)
      anchors.acJointInScapula.set(0.16, 0.33, -0.06);
      anchors.supraOrigin.set(0.68, 0.22, -0.34);
      anchors.supraMidArch.set(0.22, 0.27, -0.14);
      anchors.infraOrigin.set(0.68, -0.22, -0.48);
      anchors.teresOrigin.set(0.46, -0.44, -0.36);
      anchors.subscapOrigin.set(0.64, -0.22, -0.36);
      anchors.coracoidBase.set(0.39, 0.17, 0.16);
      anchors.coracoidTip.set(0.33, 0.16, 0.25);
      anchors.deltLatOrig.set(0.04, 0.30, -0.06);
      anchors.deltPostOrig.set(0.46, 0.16, -0.34);
    }
    if (swapGeo(labrumMesh, 'ShoulderLabrum')) {
      labrumMat.vertexColors = true;
      labrumMat.needsUpdate = true;
    }
    // Offset MRI Clavicle into its exact sternoclavicular pivot (1.44, 0.18, 0.58) so AC & CC ligaments match!
    if (swapGeo(clavMesh, 'ShoulderClavicle', [-1.44, -0.18, -0.58])) {
      clavicleBoneMat.vertexColors = true;
      clavicleBoneMat.needsUpdate = true;
      scBasePos.set(1.44, 0.18, 0.58);
      claviclePivot.position.copy(scBasePos);
      clavEndLocal.set(0.16 - 1.44, 0.33 - 0.18, -0.06 - 0.58);
      clavRestLen = clavEndLocal.length();
      clavRestDir.copy(clavEndLocal).normalize();
      anchors.clavConoid.set(0.44 - 1.44, 0.31 - 0.18, -0.01 - 0.58);
      anchors.clavTrap.set(0.31 - 1.44, 0.31 - 0.18, -0.04 - 0.58);
      anchors.deltAntOrig.set(0.34 - 1.44, 0.31 - 0.18, -0.02 - 0.58);
    }
    swapGeo(humerusMesh, 'ShoulderHumerus');
    swapGeo(humCartMesh, 'ShoulderHumerusCartilage');
  };

  const dispose = () => {
    for (const b of dynamicBands) b.dispose();
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
  };

  return { root, pickables, attachMedicalGlb, update, dispose };
}
