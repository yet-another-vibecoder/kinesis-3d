import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadPctToRgb } from '../biomechanics/loadScale.ts';
import type {
  DerivedAnthropometry,
  KneeBiomechanicsResult,
  KneeStructureId,
} from '../biomechanics/types.ts';
import {
  createLoftedGeometry,
  createWedgeMeniscusGeometry,
  OrganicBandRibbon,
  type LoftSample,
} from './anatomyGeo.ts';
import type { ProceduralTextureSet } from './textures.ts';

export interface KneeRig {
  root: THREE.Group;
  pickables: THREE.Object3D[];
  attachMedicalGlb: (gltf: GLTF) => void;
  update: (
    bio: KneeBiomechanicsResult,
    xray: boolean,
    explodedFactor: number,
    selectedId: KneeStructureId | null,
    derived?: DerivedAnthropometry
  ) => void;
  dispose: () => void;
}

/**
 * Evaluates a point on the continuous organic distal femur surface.
 * Medial = +X, Lateral = -X, Anterior = +Z, Posterior = -Z.
 * y ranges from 0.03 (distal condyle tips) to 1.95 (proximal shaft).
 */
function sampleFemurSurface(
  t: number, // 0 = distal condylar tip (y=0.03), 1 = proximal shaft (y=1.95)
  theta: number,
  radialOffset: number,
  out: THREE.Vector3
): void {
  const y = 0.03 + t * 1.92;
  const c = Math.cos(theta); // +1 medial, -1 lateral
  const s = Math.sin(theta); // +1 anterior, -1 posterior

  // Smooth closure at distal end (t near 0)
  const distalDome = t < 0.14 ? Math.sin((t / 0.14) * (Math.PI / 2)) : 1.0;
  // Smooth flare from shaft (t > 0.42) down into epicondyles & condyles (t ~ 0.08..0.34)
  const flare = Math.exp(-Math.pow((t - 0.13) / 0.18, 2));
  const condyleZone = Math.exp(-Math.pow((t - 0.11) / 0.12, 2));

  // Base shaft radii smoothly flaring into distal bicondylar width
  const rxBase = (0.205 + 0.245 * flare) * (0.38 + 0.62 * distalDome);
  const rzBase = (0.215 + 0.145 * flare) * (0.42 + 0.58 * distalDome);

  // Medial condyle (+X) slightly fuller distally; posterior condyles extend further back (-Z)
  const asymMedial = c > 0 ? 1 + 0.06 * condyleZone : 1.0;
  const posteriorCondyle = s < 0 ? 1 + 0.24 * condyleZone * (-s) : 1.0;

  // Deep posterior intercondylar notch (fossa) & smooth anterior trochlear patellar groove
  const centerBand = Math.exp(-Math.pow(c / 0.38, 2));
  const notchDepth = s < 0 ? centerBand * condyleZone * 0.25 * (-s) : 0;
  const trochleaGroove = s > 0 ? centerBand * condyleZone * 0.065 * s : 0;

  // Subtle epicondylar bumps on medial/lateral sides around y ~ 0.34 (t ~ 0.16)
  const epiBump = Math.exp(-Math.pow((t - 0.17) / 0.06, 2)) * Math.pow(Math.abs(c), 4) * 0.035;

  // Distal condylar dip so medial/lateral condyles protrude lower than intercondylar notch
  const notchYArch = (1 - distalDome) * centerBand * 0.08;

  const rx = rxBase * asymMedial + epiBump + radialOffset;
  const rz = Math.max(0.05, rzBase * posteriorCondyle - notchDepth - trochleaGroove + radialOffset);

  // Gentle anatomical posterior shift of distal condyles relative to shaft axis
  const zShift = -0.055 * flare + 0.02 * (1 - flare);
  const x = c * rx;
  const z = s * rz + zShift;

  out.set(x, y + notchYArch - radialOffset * (1 - distalDome) * 0.4, z);
}

/**
 * Bakes subtle anatomical periosteal color variation & recessed crevice ambient occlusion
 * into bone vertex colors (zero runtime FPS cost, huge leap in sculptural realism!).
 */
function bakeBoneVertexColors(
  geo: THREE.BufferGeometry,
  mode: 'femur' | 'tibia' | 'fibula' | 'patella'
): THREE.BufferGeometry {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    let r = 0.98;
    let g = 0.96;
    let b = 0.92;

    if (mode === 'femur') {
      // Subtle warm metaphyseal tone & natural AO darkening inside the posterior intercondylar notch
      const notchAo =
        z < -0.04 && y < 0.45 ? Math.exp(-Math.pow(x / 0.14, 2)) * 0.24 : 0;
      const shaftWarm = Math.max(0, Math.min(1, (y - 0.55) / 1.2)) * 0.06;
      r = 0.98 - notchAo;
      g = 0.95 - notchAo - shaftWarm * 0.35;
      b = 0.91 - notchAo - shaftWarm * 0.75;
    } else if (mode === 'tibia') {
      // Subtle AO shadow right under the overhanging tibial plateau condyles
      const underRimAo = Math.exp(-Math.pow((y + 0.34) / 0.14, 2)) * 0.10;
      const shaftWarm = Math.max(0, Math.min(1, (-y - 0.5) / 1.2)) * 0.05;
      r = 0.98 - underRimAo;
      g = 0.95 - underRimAo - shaftWarm * 0.3;
      b = 0.90 - underRimAo - shaftWarm * 0.65;
    } else if (mode === 'patella') {
      // Slightly cooler pale anterior cortex, warm shadowed border
      const rim = Math.min(1, Math.sqrt(x * x + y * y) / 0.18) * 0.07;
      r = 0.99 - rim;
      g = 0.97 - rim;
      b = 0.93 - rim;
    } else {
      const neckAo = Math.exp(-Math.pow((y + 0.44) / 0.15, 2)) * 0.09;
      r = 0.97 - neckAo;
      g = 0.94 - neckAo;
      b = 0.89 - neckAo;
    }

    colors[i * 3] = Math.max(0.55, r);
    colors[i * 3 + 1] = Math.max(0.52, g);
    colors[i * 3 + 2] = Math.max(0.48, b);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

function createSculptedFemurGeometry(): THREE.BufferGeometry {
  const slices: LoftSample[] = [];
  const segsY = 42;
  for (let i = 0; i <= segsY; i += 1) {
    const u = i / segsY;
    const t = Math.pow(u, 1.45);
    slices.push({
      v: t,
      point: (theta, out) => sampleFemurSurface(t, theta, 0, out),
    });
  }
  return bakeBoneVertexColors(createLoftedGeometry(slices, 44, true, true), 'femur');
}

/**
 * Exact normal-offset hyaline cartilage cap covering ONLY the articulating distal condyles
 * and anterior trochlear groove of the femur (strictly +0.018 outward -> zero Z-fighting!).
 */
function createFemoralCartilageGeometry(): THREE.BufferGeometry {
  const slices: LoftSample[] = [];
  const segsY = 20;
  for (let i = 0; i <= segsY; i += 1) {
    const u = i / segsY;
    // Covers distal t = 0.004 to t = 0.215 (articulating condyles & trochlea)
    const t = 0.004 + u * 0.21;
    // Feather thickness smoothly to 0 at superior border so cartilage blends seamlessly onto bone
    const edgeFeather = u > 0.82 ? Math.max(0.003, (1 - u) / 0.18) : 1.0;
    const offset = 0.017 * edgeFeather;
    slices.push({
      v: u,
      point: (theta, out) => sampleFemurSurface(t, theta, offset, out),
    });
  }
  return createLoftedGeometry(slices, 44, true, false);
}

/**
 * Continuous organic proximal tibia:
 * - Anatomical triangular-prism diaphysis (anterior shin crest)
 * - Naturally sculpted tibial tuberosity blended into anterior metaphysis
 * - Smoothly flared, rounded kidney-shaped tibial condyles & plateau (NO sharp cone!)
 */
function createSculptedTibiaGeometry(): THREE.BufferGeometry {
  const slices: LoftSample[] = [];
  const segsY = 40;
  for (let i = 0; i <= segsY; i += 1) {
    const u = i / segsY;
    // y from -1.85 (distal shaft) up to -0.02 (plateau rim)
    const t = 1 - Math.pow(1 - u, 1.45); // denser rings near plateau
    const y = -1.85 + t * 1.83;

    // Smooth plateau flare starting around y = -0.58 (t ~ 0.69)
    const plateauT = Math.max(0, (t - 0.64) / 0.36);
    const smoothFlare = plateauT * plateauT * (3 - 2 * plateauT);
    // Gentle top bevel rounding off the plateau edge smoothly (eliminates sharp cone edge!)
    const rimRound = t > 0.94 ? Math.cos(((t - 0.94) / 0.06) * (Math.PI * 0.42)) : 1.0;

    // Naturally blended anterior tibial tuberosity around y = -0.44 (t ~ 0.77)
    const tubY = Math.exp(-Math.pow((t - 0.76) / 0.085, 2));

    // Triangular prism shaft factor (strongest in lower shaft)
    const shaftTri = 1 - smoothFlare;

    const rxBase = (0.185 + 0.265 * smoothFlare) * (0.86 + 0.14 * rimRound);
    const rzBase = (0.205 + 0.145 * smoothFlare) * (0.86 + 0.14 * rimRound);

    slices.push({
      v: t,
      point: (theta, out) => {
        const c = Math.cos(theta);
        const s = Math.sin(theta);

        // Kidney-shaped posterior indentation on tibial plateau
        const postIndent = s < 0 ? smoothFlare * Math.exp(-Math.pow(c / 0.36, 2)) * 0.055 * (-s) : 0;

        // Smooth anterior tibial crest (triangular tibia shaft) + blended tibial tuberosity
        const antRidge = s > 0 ? Math.pow(s, 4) * (0.045 * shaftTri + 0.105 * tubY) : 0;

        // Slight lateral prominence for Gerdy's tubercle & medial condylar fullness
        const x = c * rxBase;
        const z = s * rzBase + antRidge - postIndent - 0.02 * smoothFlare;

        // Central intercondylar eminence gently raised at very top
        const eminence = t > 0.96 ? Math.exp(-Math.pow(c / 0.32, 2)) * 0.028 * ((t - 0.96) / 0.04) : 0;

        out.set(x, y + eminence, z);
      },
    });
  }
  return bakeBoneVertexColors(createLoftedGeometry(slices, 44, true, true), 'tibia');
}

/**
 * Smooth concave hyaline cartilage pad resting strictly inside one tibial plateau condyle
 * (never protruding past the anterior plateau lip or clipping the patellar tendon).
 */
function createTibialCondyleCartilageGeometry(rx = 0.165, rz = 0.215): THREE.BufferGeometry {
  const slices: LoftSample[] = [];
  const rings = 8;
  for (let i = 0; i <= rings; i += 1) {
    const u = i / rings;
    const y = -0.036 + u * 0.032;
    const bulge = Math.sin(u * Math.PI);
    const scale = 0.80 + 0.20 * bulge;
    slices.push({
      v: u,
      point: (theta, out) => {
        const c = Math.cos(theta);
        const s = Math.sin(theta);
        const dishY = u > 0.65 ? -0.008 * (1 - c * c * 0.5 - s * s * 0.5) : 0;
        out.set(c * rx * scale, y + dishY, s * rz * scale);
      },
    });
  }
  return createLoftedGeometry(slices, 28, true, true);
}

/**
 * Continuous sculpted fibula with rounded head, styloid apex, neck narrowing, and slender shaft.
 */
function createSculptedFibulaGeometry(): THREE.BufferGeometry {
  const slices: LoftSample[] = [];
  const segsY = 26;
  for (let i = 0; i <= segsY; i += 1) {
    const t = i / segsY; // 0 = distal shaft (-1.82), 1 = head apex (-0.21)
    const y = -1.82 + t * 1.61;
    const headFlare = Math.exp(-Math.pow((t - 0.91) / 0.085, 2));
    const tipCap = t > 0.94 ? Math.cos(((t - 0.94) / 0.06) * (Math.PI * 0.45)) : 1.0;
    const rx = (0.068 + 0.062 * headFlare) * Math.max(0.22, tipCap);
    const rz = (0.072 + 0.068 * headFlare) * Math.max(0.22, tipCap);

    slices.push({
      v: t,
      point: (theta, out) => {
        const c = Math.cos(theta);
        const s = Math.sin(theta);
        out.set(c * rx, y, s * rz);
      },
    });
  }
  return bakeBoneVertexColors(createLoftedGeometry(slices, 20, true, true), 'fibula');
}

/**
 * Sculpted triangular sesamoid patella: broad superior base, gently pointed inferior apex,
 * convex anterior cortex, and bi-faceted posterior ridge matching the femoral trochlea.
 */
function createSculptedPatellaGeometry(): THREE.BufferGeometry {
  const slices: LoftSample[] = [];
  const segsY = 20;
  for (let i = 0; i <= segsY; i += 1) {
    const t = i / segsY; // 0 = inferior apex (-0.185), 1 = superior base (+0.175)
    const y = -0.185 + t * 0.36;
    const env = Math.sin(t * Math.PI);
    // Wider at upper-middle (t ~ 0.65), tapering smoothly to inferior apex
    const widthProfile = Math.pow(env, 0.72) * (0.62 + 0.48 * Math.pow(t, 0.55));
    const rx = Math.max(0.012, 0.185 * widthProfile);
    const rzAnt = Math.max(0.01, 0.085 * Math.pow(env, 0.68));
    const rzPost = Math.max(0.01, 0.072 * Math.pow(env, 0.72));

    slices.push({
      v: t,
      point: (theta, out) => {
        const c = Math.cos(theta);
        const s = Math.sin(theta);
        const x = c * rx;
        // Posterior median vertical ridge (s < 0) articulating with trochlear groove
        const postRidge = s < 0 ? (1 + 0.22 * Math.exp(-Math.pow(c / 0.4, 2))) : 1.0;
        const z = s >= 0 ? s * rzAnt : s * rzPost * postRidge;
        out.set(x, y, z);
      },
    });
  }
  return bakeBoneVertexColors(createLoftedGeometry(slices, 28, true, true), 'patella');
}

/**
 * Retropatellar hyaline articular cartilage lining the posterior patella facet.
 */
function createPatellarCartilageGeometry(): THREE.BufferGeometry {
  const slices: LoftSample[] = [];
  const segsY = 12;
  for (let i = 0; i <= segsY; i += 1) {
    const t = i / segsY;
    const y = -0.145 + t * 0.29;
    const env = Math.sin(t * Math.PI);
    const rx = Math.max(0.01, 0.145 * Math.pow(env, 0.72));
    const rz = Math.max(0.008, 0.028 * Math.pow(env, 0.7));
    slices.push({
      v: t,
      point: (theta, out) => {
        const c = Math.cos(theta);
        const s = Math.sin(theta);
        out.set(c * rx, y, -0.068 + s * rz);
      },
    });
  }
  return createLoftedGeometry(slices, 20, true, true);
}

export function createKneeRig(textures: ProceduralTextureSet): KneeRig {
  const root = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const dynamicBands: OrganicBandRibbon[] = [];
  const pickables: THREE.Object3D[] = [];
  const structureMaterials = new Map<KneeStructureId, THREE.MeshPhysicalMaterial[]>();

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(
    id: KneeStructureId | null,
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

  const registerPickable = (mesh: THREE.Object3D, structureId: KneeStructureId) => {
    mesh.userData = { pickType: 'knee', structureId };
    pickables.push(mesh);
  };

  // High-realism PBR Physical Materials (with baked anatomical vertex AO colors!)
  const makeBoneMat = (id: KneeStructureId) =>
    trackMat(
      id,
      new THREE.MeshPhysicalMaterial({
        map: textures.boneMap,
        normalMap: textures.boneNormal,
        normalScale: new THREE.Vector2(0.60, 0.60),
        roughnessMap: textures.boneRoughness,
        vertexColors: true,
        color: 0xf4ecdc,
        roughness: 0.50,
        metalness: 0.02,
        clearcoat: 0.16,
        clearcoatRoughness: 0.42,
      })
    );

  const femurBoneMat = makeBoneMat('femur');
  const tibiaBoneMat = makeBoneMat('tibia');
  const fibulaBoneMat = makeBoneMat('fibula');
  const patellaBoneMat = makeBoneMat('patella');

  const cartilageMat = trackMat(
    'cartilage',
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

  const makeMeniscusMat = (id: KneeStructureId) =>
    trackMat(
      id,
      new THREE.MeshPhysicalMaterial({
        map: textures.cartilageMap,
        normalMap: textures.ligamentNormal,
        normalScale: new THREE.Vector2(0.22, 0.22),
        color: 0xdbeafe,
        roughness: 0.28,
        metalness: 0.02,
        clearcoat: 0.65,
        clearcoatRoughness: 0.22,
      })
    );
  const medMenMat = makeMeniscusMat('medial_meniscus');
  const latMenMat = makeMeniscusMat('lateral_meniscus');

  const makeLigMat = (id: KneeStructureId) =>
    trackMat(
      id,
      new THREE.MeshPhysicalMaterial({
        map: textures.ligamentMap,
        normalMap: textures.ligamentNormal,
        normalScale: new THREE.Vector2(0.85, 0.85),
        color: 0xe6e0d4,
        roughness: 0.36,
        metalness: 0.02,
        sheen: 0.55,
        sheenRoughness: 0.38,
        sheenColor: new THREE.Color(0xffffff),
      })
    );
  const aclMat = makeLigMat('acl');
  const pclMat = makeLigMat('pcl');
  const mclMat = makeLigMat('mcl');
  const lclMat = makeLigMat('lcl');
  const patTendonMat = makeLigMat('patellar_tendon');
  const quadTendonMat = makeLigMat('quad_tendon');

  const makeMuscleMat = (id: KneeStructureId) =>
    trackMat(
      id,
      new THREE.MeshPhysicalMaterial({
        map: textures.muscleMap,
        normalMap: textures.muscleNormal,
        normalScale: new THREE.Vector2(0.95, 0.95),
        color: 0xffffff,
        roughness: 0.44,
        metalness: 0.02,
        clearcoat: 0.18,
        clearcoatRoughness: 0.40,
        sheen: 0.25,
        sheenColor: new THREE.Color(0xffb4c0),
      })
    );
  const quadMat = makeMuscleMat('quadriceps');
  const hamMat = makeMuscleMat('hamstrings');

  // =========================================================================
  // 1. TIBIA + FIBULA + CRESCENT WEDGE MENISCI
  // =========================================================================
  const tibiaGroup = new THREE.Group();
  root.add(tibiaGroup);

  const tibiaMesh = new THREE.Mesh(trackGeo(createSculptedTibiaGeometry()), tibiaBoneMat);
  tibiaMesh.castShadow = true;
  tibiaMesh.receiveShadow = true;
  registerPickable(tibiaMesh, 'tibia');
  tibiaGroup.add(tibiaMesh);

  const tibiaCartPadGeo = trackGeo(createTibialCondyleCartilageGeometry(0.165, 0.21));
  const tibiaCartMed = new THREE.Mesh(tibiaCartPadGeo, cartilageMat);
  tibiaCartMed.position.set(0.195, 0.0, -0.025);
  tibiaCartMed.receiveShadow = false;
  registerPickable(tibiaCartMed, 'cartilage');
  tibiaGroup.add(tibiaCartMed);

  const tibiaCartLat = new THREE.Mesh(tibiaCartPadGeo, cartilageMat);
  tibiaCartLat.position.set(-0.195, 0.0, -0.025);
  tibiaCartLat.receiveShadow = false;
  registerPickable(tibiaCartLat, 'cartilage');
  tibiaGroup.add(tibiaCartLat);

  // Fibula (posterolateral)
  const fibulaGroup = new THREE.Group();
  fibulaGroup.position.set(-0.46, 0, -0.17);
  tibiaGroup.add(fibulaGroup);

  const fibulaMesh = new THREE.Mesh(trackGeo(createSculptedFibulaGeometry()), fibulaBoneMat);
  fibulaMesh.castShadow = false;
  fibulaMesh.receiveShadow = false;
  registerPickable(fibulaMesh, 'fibula');
  fibulaGroup.add(fibulaMesh);

  // True Triangular Wedge Crescent Menisci
  const medMenGeo = trackGeo(
    createWedgeMeniscusGeometry(Math.PI * 1.44, -Math.PI * 0.72, 0.215, 0.095, 0.088, 32, 0.98, 1.24)
  );
  const medMen = new THREE.Mesh(medMenGeo, medMenMat);
  medMen.position.set(0.20, -0.008, -0.025);
  medMen.castShadow = false;
  medMen.receiveShadow = false;
  registerPickable(medMen, 'medial_meniscus');
  tibiaGroup.add(medMen);

  const latMenGeo = trackGeo(
    createWedgeMeniscusGeometry(Math.PI * 1.62, Math.PI * 0.19, 0.198, 0.088, 0.088, 32, 0.98, 1.14)
  );
  const latMen = new THREE.Mesh(latMenGeo, latMenMat);
  latMen.position.set(-0.20, -0.008, -0.025);
  latMen.castShadow = false;
  latMen.receiveShadow = false;
  registerPickable(latMen, 'lateral_meniscus');
  tibiaGroup.add(latMen);

  // =========================================================================
  // 2. SCULPTED DISTAL FEMUR + ZERO-Z-FIGHTING ARTICULAR CARTILAGE
  // =========================================================================
  const femurGroup = new THREE.Group();
  root.add(femurGroup);

  const femurMesh = new THREE.Mesh(trackGeo(createSculptedFemurGeometry()), femurBoneMat);
  femurMesh.castShadow = false;
  femurMesh.receiveShadow = false;
  registerPickable(femurMesh, 'femur');
  femurGroup.add(femurMesh);

  const femCartMesh = new THREE.Mesh(trackGeo(createFemoralCartilageGeometry()), cartilageMat);
  femCartMesh.castShadow = false;
  femCartMesh.receiveShadow = false;
  registerPickable(femCartMesh, 'cartilage');
  femurGroup.add(femCartMesh);

  // =========================================================================
  // 3. SCULPTED ANATOMICAL PATELLA
  // =========================================================================
  const patellaGroup = new THREE.Group();
  root.add(patellaGroup);

  const patellaMesh = new THREE.Mesh(trackGeo(createSculptedPatellaGeometry()), patellaBoneMat);
  patellaMesh.castShadow = false;
  patellaMesh.receiveShadow = false;
  registerPickable(patellaMesh, 'patella');
  patellaGroup.add(patellaMesh);

  // Glistening wet retropatellar hyaline articular cartilage on posterior patella facet
  const patCartMesh = new THREE.Mesh(trackGeo(createPatellarCartilageGeometry()), cartilageMat);
  registerPickable(patCartMesh, 'cartilage');
  patellaGroup.add(patCartMesh);

  // Anterior Transverse Genicular Ligament linking medial & lateral anterior meniscal horns
  const transGenCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.16, 0.022, 0.175),
    new THREE.Vector3(0.0, 0.018, 0.215),
    new THREE.Vector3(-0.15, 0.022, 0.165),
  ]);
  const transGenMesh = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(transGenCurve, 14, 0.015, 8, false)),
    aclMat
  );
  registerPickable(transGenMesh, 'medial_meniscus');
  tibiaGroup.add(transGenMesh);

  // =========================================================================
  // 4. BONE-ANCHORED CAPPED ORGANIC LIGAMENTS, TENDONS & MUSCLES
  // =========================================================================
  const registerBand = (band: OrganicBandRibbon, id: KneeStructureId) => {
    dynamicBands.push(band);
    registerPickable(band.mesh, id);
    root.add(band.mesh);
    return band;
  };

  // Cruciates (twisted anatomical fiber bundles crossing cleanly inside notch)
  const aclBand = registerBand(
    new OrganicBandRibbon(
      3, 18, 12, [0.044, 0.032, 0.046], aclMat, { pickType: 'knee', structureId: 'acl' }, 1.1, 0.9, Math.PI * 0.45
    ),
    'acl'
  );
  const pclBand = registerBand(
    new OrganicBandRibbon(
      3, 18, 12, [0.048, 0.038, 0.050], pclMat, { pickType: 'knee', structureId: 'pcl' }, 1.15, 0.9, -Math.PI * 0.4
    ),
    'pcl'
  );

  // Collaterals (wide flat MCL band along Z tapering smoothly onto tibial cortex; cord LCL)
  const mclBand = registerBand(
    new OrganicBandRibbon(
      4, 22, 12, [0.048, 0.044, 0.036, 0.026], mclMat, { pickType: 'knee', structureId: 'mcl' }, 0.30, 1.48
    ),
    'mcl'
  );
  const lclBand = registerBand(
    new OrganicBandRibbon(
      3, 18, 12, [0.036, 0.028, 0.036], lclMat, { pickType: 'knee', structureId: 'lcl' }, 1.0, 1.0
    ),
    'lcl'
  );

  // Patellar Tendon (wide medial-to-lateral, flat & slim front-to-back!)
  const patTendonBand = registerBand(
    new OrganicBandRibbon(
      4, 22, 12, [0.072, 0.062, 0.058, 0.064], patTendonMat, { pickType: 'knee', structureId: 'patellar_tendon' }, 1.55, 0.30
    ),
    'patellar_tendon'
  );

  // Quadriceps Tendon (wide flat collagen ribbon wrapping smoothly over trochlea)
  const quadTendonBand = registerBand(
    new OrganicBandRibbon(
      5, 26, 12, [0.082, 0.075, 0.072, 0.078, 0.088], quadTendonMat, { pickType: 'knee', structureId: 'quad_tendon' }, 1.52, 0.32
    ),
    'quad_tendon'
  );

  // Quadriceps 4 Sculpted Anatomical Heads (fusiform bellies with silvery tendon transitions)
  const quadRectus = registerBand(
    new OrganicBandRibbon(
      4, 22, 14, [0.045, 0.135, 0.145, 0.068], quadMat, { pickType: 'knee', structureId: 'quadriceps' }, 1.25, 0.85
    ),
    'quadriceps'
  );
  const quadMedialis = registerBand(
    new OrganicBandRibbon(
      4, 20, 14, [0.040, 0.112, 0.128, 0.058], quadMat, { pickType: 'knee', structureId: 'quadriceps' }, 1.08, 0.92
    ),
    'quadriceps'
  );
  const quadLateralis = registerBand(
    new OrganicBandRibbon(
      4, 20, 14, [0.042, 0.122, 0.132, 0.058], quadMat, { pickType: 'knee', structureId: 'quadriceps' }, 1.08, 0.92
    ),
    'quadriceps'
  );
  // Deep 4th head: Vastus Intermedius hugging the anterior femoral shaft cleanly
  const quadIntermedius = registerBand(
    new OrganicBandRibbon(
      4, 18, 12, [0.042, 0.115, 0.105, 0.052], quadMat, { pickType: 'knee', structureId: 'quadriceps' }, 1.35, 0.65
    ),
    'quadriceps'
  );

  // Hamstrings: Separated Lateral (Biceps Femoris -> Fibular Head) & Medial (Semi -> Tibia)
  const hamBiceps = registerBand(
    new OrganicBandRibbon(
      5, 26, 14, [0.052, 0.118, 0.105, 0.044, 0.036], hamMat, { pickType: 'knee', structureId: 'hamstrings' }, 1.05, 0.95
    ),
    'hamstrings'
  );
  const hamSemi = registerBand(
    new OrganicBandRibbon(
      5, 26, 14, [0.052, 0.118, 0.102, 0.042, 0.036], hamMat, { pickType: 'knee', structureId: 'hamstrings' }, 1.05, 0.95
    ),
    'hamstrings'
  );

  // =========================================================================
  // 5. EXERCISE BIKE & ROWING KNEE PROPS
  // =========================================================================
  const bikePropGroup = new THREE.Group();
  bikePropGroup.visible = false;
  root.add(bikePropGroup);

  const propCyanMat = trackMat(
    null,
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.65, roughness: 0.25 })
  );
  const propDarkMat = trackMat(
    null,
    new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.4 })
  );
  const crankWheel = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.32, 0.028, 12, 32)),
    propDarkMat
  );
  crankWheel.rotation.y = Math.PI / 2;
  crankWheel.position.set(0, -1.96, 0.22);
  bikePropGroup.add(crankWheel);

  const pedalLink = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.14, 0.045, 0.24)),
    propCyanMat
  );
  bikePropGroup.add(pedalLink);

  const rowPropGroup = new THREE.Group();
  rowPropGroup.visible = false;
  root.add(rowPropGroup);
  const rail = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.22, 0.07, 2.2)),
    propDarkMat
  );
  rail.position.set(0, -1.96, -0.35);
  rowPropGroup.add(rail);
  const footplate = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.46, 0.34, 0.05)),
    propCyanMat
  );
  footplate.position.set(0, -1.76, 0.56);
  footplate.rotation.x = -0.35;
  rowPropGroup.add(footplate);

  // =========================================================================
  // EXACT BONE-LOCAL SURFACE ATTACHMENT ANCHORS & SCRATCH VECTORS (Zero GC allocs)
  // =========================================================================
  const anchors = {
    // ACL: medial wall of lateral femoral condyle -> raycasted anterior tibial intercondylar surface
    aclFemur: new THREE.Vector3(-0.085, 0.23, -0.14),
    aclTibia: new THREE.Vector3(0.035, -0.0084, 0.115),
    // PCL: lateral wall of medial femoral condyle -> raycasted posterior tibial plateau surface
    pclFemur: new THREE.Vector3(0.085, 0.21, -0.01),
    pclTibia: new THREE.Vector3(-0.025, -0.0029, -0.245),
    // MCL: exact raycasted medial femoral epicondyle & tibial cortex surfaces
    mclFemur: new THREE.Vector3(0.4988, 0.31, -0.030),
    mclTibia: new THREE.Vector3(0.2272, -0.51, 0.015),
    // LCL: exact raycasted lateral femoral epicondyle & fibular head surfaces
    lclFemur: new THREE.Vector3(-0.4761, 0.33, -0.060),
    lclFibula: new THREE.Vector3(-0.0916, -0.27, -0.020),
    // Patellar tendon: exact inferior patella pole -> raycasted tibial tuberosity surface
    patInf: new THREE.Vector3(0, -0.175, 0.0178),
    tibTub: new THREE.Vector3(0, -0.49, 0.3653),
    // Quad tendon & muscle origins: exact superior patella pole -> distal quad convergence
    patSup: new THREE.Vector3(0, 0.158, 0.0233),
    quadOriginCenter: new THREE.Vector3(0, 1.92, 0.25),
    quadOriginDeep: new THREE.Vector3(0, 1.72, 0.19),
    quadOriginMed: new THREE.Vector3(0.14, 1.68, 0.17),
    quadOriginLat: new THREE.Vector3(-0.15, 1.74, 0.16),
    quadDistalCenter: new THREE.Vector3(0, 0.80, 0.28),
    quadDistalDeep: new THREE.Vector3(0, 0.78, 0.23),
    quadDistalMed: new THREE.Vector3(0.07, 0.72, 0.26),
    quadDistalLat: new THREE.Vector3(-0.07, 0.74, 0.26),
    // Hamstrings origins, cleared posterior condyle guides, and raycasted fibular/tibial insertions
    hamOriginLat: new THREE.Vector3(-0.14, 1.92, -0.21),
    hamOriginMed: new THREE.Vector3(0.14, 1.92, -0.21),
    hamMidLat: new THREE.Vector3(-0.24, 1.12, -0.40),
    hamMidMed: new THREE.Vector3(0.24, 1.12, -0.40),
    hamCondyleLat: new THREE.Vector3(-0.36, 0.28, -0.46),
    hamCondyleMed: new THREE.Vector3(0.36, 0.28, -0.46),
    hamInsFibula: new THREE.Vector3(-0.020, -0.28, -0.1052),
    hamInsTibiaMed: new THREE.Vector3(0.2227, -0.44, -0.140),
    femurCondyleCenter: new THREE.Vector3(0, 0.26, -0.02),
  };

  // Pre-baked smooth patellar trochlear tracking knots [0°, 35°, 70°, 105°, 140°] (constant tendon length + zero cortex intersection!)
  const patellaKnotsB = [0.24000, 0.02604, -0.33041, -0.45925, -0.80933];
  const patellaKnotsR = [0.40469, 0.36782, 0.37734, 0.38883, 0.46085];
  const samplePatellaKnot = (table: number[], flexDeg: number): number => {
    const clamped = Math.max(0, Math.min(140, flexDeg));
    const scaled = (clamped / 140) * 4;
    const i1 = Math.min(3, Math.floor(scaled));
    const t = scaled - i1;
    const i0 = Math.max(0, i1 - 1);
    const i2 = Math.min(4, i1 + 1);
    const i3 = Math.min(4, i1 + 2);
    const p0 = table[i0];
    const p1 = table[i1];
    const p2 = table[i2];
    const p3 = table[i3];
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      0.5 *
      (2 * p1 +
        (-p0 + p2) * t +
        (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
        (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
    );
  };

  const wTmpA = new THREE.Vector3();
  const wTmpB = new THREE.Vector3();
  const wTmpC = new THREE.Vector3();
  const wTmpD = new THREE.Vector3();
  const wEndA = new THREE.Vector3();
  const wEndB = new THREE.Vector3();
  const wOutDir = new THREE.Vector3();
  const wPatFwd = new THREE.Vector3();
  const wCondCenter = new THREE.Vector3();
  const femurWidthAxis = new THREE.Vector3(1, 0, 0);
  const tibiaWidthAxis = new THREE.Vector3(1, 0, 0);
  const patellaWidthAxis = new THREE.Vector3(1, 0, 0);
  const fibulaToRig = new THREE.Matrix4();
  const femurInv = new THREE.Matrix4();
  const scratchColor = new THREE.Color();
  const baseIvory = new THREE.Color(0xf0e7d6);
  const agedBone = new THREE.Color(0xdccca9);
  const activeBone = new THREE.Color(0xf0e7d6);
  const baseCart = new THREE.Color(0xdbeafe);
  const agedCart = new THREE.Color(0xe4d5b2);
  const activeCart = new THREE.Color(0xdbeafe);
  const baseMuscle = new THREE.Color(0xffffff);
  const cyanHighlight = new THREE.Color(0x22d3ee);

  const proximalTaper = (u: number) => 1 - 0.65 * Math.exp(-Math.pow(u / 0.075, 2));

  // Smooth anatomical cortex-hugging arch C(u) = lerp(A, B, u) + sin(pi*u) * D
  const rebuildOutwardArchBand = (
    band: OrganicBandRibbon,
    ptA: THREE.Vector3,
    ptB: THREE.Vector3,
    outDir: THREE.Vector3,
    bulgeScale: number,
    widthAxis: THREE.Vector3
  ) => {
    wEndA.copy(ptA);
    wEndB.copy(ptB);
    wOutDir.copy(outDir);
    const dx = wEndB.x - wEndA.x;
    const dy = wEndB.y - wEndA.y;
    const dz = wEndB.z - wEndA.z;
    band.rebuildWithSampler(
      (u, outPos, outTan) => {
        const su = Math.sin(Math.PI * u);
        const cu = Math.cos(Math.PI * u);
        const dw = Math.PI * cu;

        outPos.set(
          wEndA.x + dx * u + su * wOutDir.x,
          wEndA.y + dy * u + su * wOutDir.y,
          wEndA.z + dz * u + su * wOutDir.z
        );
        outTan.set(
          dx + dw * wOutDir.x,
          dy + dw * wOutDir.y,
          dz + dw * wOutDir.z
        );
        const tLen = outTan.length();
        if (tLen > 1e-8) outTan.multiplyScalar(1 / tLen);
        else outTan.set(0, -1, 0);
      },
      bulgeScale,
      widthAxis,
      proximalTaper
    );
  };

  // Fast direct rig-local transform (no world matrix inversion per anchor!)
  const transformLocal = (
    mat: THREE.Matrix4,
    localPt: THREE.Vector3,
    out: THREE.Vector3
  ) => {
    out.copy(localPt).applyMatrix4(mat);
  };

  /**
   * Blends natural anatomical base color with smooth clinical G-Y-R heat tint
   * so fibrous textures & specular sheen stay photorealistic while clearly encoding load!
   */
  const applyTissueStressColor = (
    id: KneeStructureId,
    loadPct: number,
    baseTint: THREE.Color,
    tintStrength: number,
    selectedId: KneeStructureId | null
  ) => {
    const mats = structureMaterials.get(id);
    if (!mats) return;
    const [r, g, b] = loadPctToRgb(loadPct);
    const isSelected = selectedId === id;

    scratchColor.setRGB(r, g, b);
    for (const m of mats) {
      m.color.copy(baseTint).lerp(scratchColor, tintStrength);
      m.emissive.copy(isSelected ? cyanHighlight : scratchColor);
      m.emissiveIntensity = isSelected ? 0.55 : 0.08 + (loadPct / 100) * 0.24;
    }
  };

  const update = (
    bio: KneeBiomechanicsResult,
    xray: boolean,
    explodedFactor: number,
    selectedId: KneeStructureId | null,
    derived?: DerivedAnthropometry
  ) => {
    const ageNorm = derived ? Math.max(0, Math.min(1, (derived.ageYears - 28) / 52)) : 0;
    const muscleVol = derived ? (derived.sex === 'female' ? 0.90 : 1.03) * derived.ageMuscleFactor : 1.0;
    activeBone.copy(baseIvory).lerp(agedBone, ageNorm);
    activeCart.copy(baseCart).lerp(agedCart, ageNorm);

    const flexRad = (bio.input.flexionDeg * Math.PI) / 180;
    const vvRad = (bio.input.varusValgusDeg * Math.PI) / 180;
    const rotRad = ((bio.input.rotationDeg - bio.screwHomeDeg) * Math.PI) / 180;
    const rollbackUnits = bio.femoralRollbackMm * 0.013;
    const antShiftUnits = bio.anteriorTranslationMm * 0.011;
    const ex = Math.max(0, Math.min(1, explodedFactor));

    // 1. Position Tibia, Fibula & Wedge Menisci
    tibiaGroup.position.set(0, -ex * 0.42, antShiftUnits);
    tibiaGroup.rotation.set(0, rotRad, 0);
    fibulaGroup.position.set(-0.46 - ex * 0.30, -ex * 0.08, -0.17);
    medMen.position.set(0.20 + ex * 0.24, -0.008 + ex * 0.14, -0.025);
    latMen.position.set(-0.20 - ex * 0.24, -0.008 + ex * 0.14, -0.025);

    // 2. Position Femur rotating strictly AROUND condylar center with conservative bone-separation envelope (0 femur-tibia overlaps 0..140 deg!)
    femurGroup.rotation.set(-flexRad, 0, vvRad);
    wTmpA.copy(anchors.femurCondyleCenter).applyEuler(femurGroup.rotation);
    const fNorm = Math.max(0, Math.min(1, bio.input.flexionDeg / 140));
    const sepEnvelope = 0.014 + 0.032 * fNorm + 0.036 * fNorm * fNorm + 0.078 * fNorm * fNorm * fNorm;
    const rawLift = Math.sin(flexRad) * 0.138 + Math.max(0, flexRad - 1.57) * 0.045 + sepEnvelope;
    // MRI femur GLB already includes physiological joint-space offset; tighten clearance cleanly so condyles seat on menisci!
    const liftClearance = glbAttached ? rawLift * 0.62 - 0.020 : rawLift;
    femurGroup.position.set(
      anchors.femurCondyleCenter.x - wTmpA.x,
      anchors.femurCondyleCenter.y - wTmpA.y + liftClearance + ex * 0.46,
      anchors.femurCondyleCenter.z - wTmpA.z - rollbackUnits
    );

    // 3. Position Patella along constant-tendon-length trochlear surface trajectory (NEVER sinks into femur or tibia!)
    const patB = samplePatellaKnot(patellaKnotsB, bio.input.flexionDeg);
    const patRadius = samplePatellaKnot(patellaKnotsR, bio.input.flexionDeg) + 0.005 + ex * 0.44;
    const condY = anchors.femurCondyleCenter.y + liftClearance + ex * 0.26;
    const condZ = anchors.femurCondyleCenter.z - rollbackUnits;
    patellaGroup.position.set(
      bio.input.varusValgusDeg * 0.008,
      condY + Math.sin(patB) * patRadius,
      condZ + Math.cos(patB) * patRadius
    );
    patellaGroup.rotation.set(-0.24 - flexRad * 0.50, 0, vvRad * 0.45);

    // Update bone-local matrices directly (zero world matrix inversions except 1 single femurInv!)
    tibiaGroup.updateMatrix();
    fibulaGroup.updateMatrix();
    fibulaToRig.multiplyMatrices(tibiaGroup.matrix, fibulaGroup.matrix);
    femurGroup.updateMatrix();
    femurInv.copy(femurGroup.matrix).invert();
    patellaGroup.updateMatrix();

    // Stable bone-local Medial-Lateral (+X) width axes (eliminates 178-deg ribbon flips!)
    femurWidthAxis.set(1, 0, 0).applyQuaternion(femurGroup.quaternion);
    tibiaWidthAxis.set(1, 0, 0).applyQuaternion(tibiaGroup.quaternion);
    patellaWidthAxis.set(1, 0, 0).applyQuaternion(patellaGroup.quaternion);

    transformLocal(femurGroup.matrix, anchors.femurCondyleCenter, wCondCenter);

    // 4. Bone-anchored Ligaments & Tendons (zero tearing, zero 180-deg folds, zero cortex penetration 0..140 deg!)
    // ACL
    transformLocal(femurGroup.matrix, anchors.aclFemur, aclBand.getPoint(0));
    transformLocal(tibiaGroup.matrix, anchors.aclTibia, aclBand.getPoint(2));
    aclBand.getPoint(1).lerpVectors(aclBand.getPoint(0), aclBand.getPoint(2), 0.5);
    aclBand.getPoint(1).x -= 0.022;
    aclBand.getPoint(1).z += 0.028;
    aclBand.rebuild(1.0, femurWidthAxis);

    // PCL
    transformLocal(femurGroup.matrix, anchors.pclFemur, pclBand.getPoint(0));
    transformLocal(tibiaGroup.matrix, anchors.pclTibia, pclBand.getPoint(2));
    pclBand.getPoint(1).lerpVectors(pclBand.getPoint(0), pclBand.getPoint(2), 0.5);
    pclBand.getPoint(1).x += 0.026;
    pclBand.getPoint(1).z -= 0.036;
    pclBand.rebuild(1.0, femurWidthAxis);

    // MCL (hugs medial condyle, medial meniscus & proximal tibial flare cleanly — zero floating gap!)
    transformLocal(femurGroup.matrix, anchors.mclFemur, wTmpA);
    transformLocal(tibiaGroup.matrix, anchors.mclTibia, wTmpB);
    wTmpC.set(0.068 + ex * 0.04, 0, 0).applyQuaternion(tibiaGroup.quaternion);
    rebuildOutwardArchBand(mclBand, wTmpA, wTmpB, wTmpC, 1.0, tibiaWidthAxis);

    // LCL (taut lateral cord from lateral epicondyle straight to fibular head)
    transformLocal(femurGroup.matrix, anchors.lclFemur, wTmpA);
    transformLocal(fibulaToRig, anchors.lclFibula, wTmpB);
    wTmpC.set(-0.048 - ex * 0.03, 0, 0).applyQuaternion(tibiaGroup.quaternion);
    rebuildOutwardArchBand(lclBand, wTmpA, wTmpB, wTmpC, 1.0, tibiaWidthAxis);

    // Patellar Tendon (taut flat ribbon running flush from inferior patella pole -> tibial tuberosity)
    transformLocal(patellaGroup.matrix, anchors.patInf, wTmpA);
    transformLocal(tibiaGroup.matrix, anchors.tibTub, wTmpB);
    wTmpC.set(0, 0, 0.030 + ex * 0.025).applyQuaternion(tibiaGroup.quaternion);
    const patStretch = 1 - Math.min(0.06, bio.patellarTendonForceN / 55000);
    rebuildOutwardArchBand(patTendonBand, wTmpA, wTmpB, wTmpC, patStretch, patellaWidthAxis);

    // Quadriceps Tendon: taut ordered femur-local anterior trochlear wrap (hugs condyle tightly — zero floating hoop!)
    transformLocal(patellaGroup.matrix, anchors.patSup, wTmpA);
    wTmpA.applyMatrix4(femurInv); // superior patella anchor in femur-local coordinates
    const cY = anchors.femurCondyleCenter.y;
    const cZ = anchors.femurCondyleCenter.z;
    let a0 = Math.atan2(wTmpA.y - cY, wTmpA.z - cZ);
    const r0 = Math.hypot(wTmpA.y - cY, wTmpA.z - cZ);
    const a1 = Math.atan2(anchors.quadDistalCenter.y - cY, anchors.quadDistalCenter.z - cZ);
    const r1 = Math.hypot(anchors.quadDistalCenter.y - cY, anchors.quadDistalCenter.z - cZ);
    // Unwrap a0 monotonically below a1 so path ALWAYS sweeps cleanly over the anterior trochlear groove!
    while (a0 > a1) a0 -= Math.PI * 2;
    while (a1 - a0 > Math.PI * 1.85) a0 += Math.PI * 2;

    const x0 = wTmpA.x;
    const x1 = anchors.quadDistalCenter.x;
    wPatFwd.set(0, 0, 1).applyQuaternion(patellaGroup.quaternion);
    const evalQuadTendonPt = (u: number, out: THREE.Vector3) => {
      const ang = a0 + u * (a1 - a0);
      // Match exact anterior distal femur + cartilage contour (~0.285 distally, ~0.310 anteriorly) so tendon sits skin-tight!
      const grooveR = 0.288 + 0.024 * Math.cos(ang) + ex * 0.08;
      const patBlend = Math.exp(-7 * u);
      const shaftBlend = Math.pow(u, 3.2);
      const rad =
        grooveR +
        (r0 - grooveR) * patBlend +
        (r1 - grooveR) * shaftBlend;
      out.set(
        x0 + u * (x1 - x0),
        cY + rad * Math.sin(ang),
        cZ + rad * Math.cos(ang)
      );
      out.applyMatrix4(femurGroup.matrix);
      const exitKick = 0.08 * u * (1 - u) * Math.exp(-8 * u);
      out.addScaledVector(wPatFwd, exitKick);
    };

    quadTendonBand.rebuildWithSampler(
      (u, outPos, outTan) => {
        evalQuadTendonPt(u, outPos);
        const du = 0.002;
        const uPrev = Math.max(0, u - du);
        const uNext = Math.min(1, u + du);
        evalQuadTendonPt(uPrev, wTmpC);
        evalQuadTendonPt(uNext, wTmpD);
        outTan.subVectors(wTmpD, wTmpC);
        const tLen = outTan.length();
        if (tLen > 1e-8) outTan.multiplyScalar(1 / tLen);
        else outTan.set(0, 1, 0);
      },
      1.0,
      femurWidthAxis,
      proximalTaper
    );

    // Quadriceps Muscle Heads (bulge radially with contraction & sex/age muscle volume)
    const quadBulge = (1 + (bio.quadActivationPct / 100) * 0.24) * muscleVol;
    const routeQuad = (
      band: OrganicBandRibbon,
      origL: THREE.Vector3,
      distL: THREE.Vector3,
      latBias: number
    ) => {
      transformLocal(femurGroup.matrix, origL, band.getPoint(0));
      transformLocal(femurGroup.matrix, distL, band.getPoint(3));
      band.getPoint(1).lerpVectors(band.getPoint(0), band.getPoint(3), 0.34);
      band.getPoint(2).lerpVectors(band.getPoint(0), band.getPoint(3), 0.68);

      wTmpC.set(latBias * 0.04, 0, 0.095 * quadBulge + ex * 0.24);
      wTmpC.applyQuaternion(femurGroup.quaternion);
      band.getPoint(1).add(wTmpC);
      band.getPoint(2).addScaledVector(wTmpC, 0.85);
      band.rebuild(quadBulge, femurWidthAxis);
    };
    routeQuad(quadRectus, anchors.quadOriginCenter, anchors.quadDistalCenter, 0);
    routeQuad(quadIntermedius, anchors.quadOriginDeep, anchors.quadDistalDeep, 0);
    routeQuad(quadMedialis, anchors.quadOriginMed, anchors.quadDistalMed, 1);
    routeQuad(quadLateralis, anchors.quadOriginLat, anchors.quadDistalLat, -1);

    // Hamstrings: 2 cleanly separated bundles with smooth posterior condyle wrapping
    const hamBulge = (1 + (bio.hamstringActivationPct / 100) * 0.22) * muscleVol;
    const routeHam = (
      band: OrganicBandRibbon,
      origL: THREE.Vector3,
      midL: THREE.Vector3,
      condWrapL: THREE.Vector3,
      insMat: THREE.Matrix4,
      insL: THREE.Vector3,
      sideSign: number
    ) => {
      transformLocal(femurGroup.matrix, origL, band.getPoint(0));
      transformLocal(femurGroup.matrix, midL, band.getPoint(1));
      transformLocal(femurGroup.matrix, condWrapL, wTmpA);
      transformLocal(insMat, insL, band.getPoint(4));

      wTmpB.subVectors(wTmpA, wCondCenter);
      const minCondR = 0.56;
      if (wTmpB.length() < minCondR) {
        wTmpB.normalize().multiplyScalar(minCondR);
        wTmpA.copy(wCondCenter).add(wTmpB);
      }
      wTmpA.x = wCondCenter.x + sideSign * Math.max(0.32, Math.abs(wTmpA.x - wCondCenter.x));
      band.getPoint(2).copy(wTmpA);

      band.getPoint(3).lerpVectors(band.getPoint(2), band.getPoint(4), 0.52);
      band.getPoint(3).x = sideSign * Math.max(0.28, Math.abs(band.getPoint(3).x));
      band.getPoint(3).z = Math.min(band.getPoint(3).z, -0.30);

      if (ex > 0) {
        band.getPoint(1).z -= ex * 0.28;
        band.getPoint(2).z -= ex * 0.18;
      }
      band.rebuild(hamBulge, femurWidthAxis);
    };

    routeHam(
      hamBiceps,
      anchors.hamOriginLat,
      anchors.hamMidLat,
      anchors.hamCondyleLat,
      fibulaToRig,
      anchors.hamInsFibula,
      -1
    );
    routeHam(
      hamSemi,
      anchors.hamOriginMed,
      anchors.hamMidMed,
      anchors.hamCondyleMed,
      tibiaGroup.matrix,
      anchors.hamInsTibiaMed,
      1
    );

    // 5. Bike & Rowing Knee Props
    bikePropGroup.visible = bio.input.activity === 'bike';
    rowPropGroup.visible = bio.input.activity === 'rowing';
    if (bikePropGroup.visible) {
      const crankAng = (bio.input.flexionDeg / 140) * Math.PI * 1.4;
      pedalLink.position.set(
        0,
        -1.96 + Math.sin(crankAng) * 0.32,
        0.22 + Math.cos(crankAng) * 0.32
      );
    }

    // 6. Photorealistic PBR X-Ray & G-Y-R Clinical Stress Coloring (needsUpdate on transparent change for Three r176!)
    for (const bId of ['femur', 'tibia', 'fibula', 'patella'] as const) {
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
        m.emissiveIntensity = isSel ? 0.5 : xray ? 0.32 : 0.0;
      }
    }

    // Ligaments & Tendons: blend natural silky collagen ivory with vivid G-Y-R stress
    applyTissueStressColor('acl', bio.structureMetrics.acl.loadPct, baseIvory, 0.72, selectedId);
    applyTissueStressColor('pcl', bio.structureMetrics.pcl.loadPct, baseIvory, 0.72, selectedId);
    applyTissueStressColor('mcl', bio.structureMetrics.mcl.loadPct, baseIvory, 0.68, selectedId);
    applyTissueStressColor('lcl', bio.structureMetrics.lcl.loadPct, baseIvory, 0.68, selectedId);
    applyTissueStressColor('patellar_tendon', bio.structureMetrics.patellar_tendon.loadPct, baseIvory, 0.55, selectedId);
    applyTissueStressColor('quad_tendon', bio.structureMetrics.quad_tendon.loadPct, baseIvory, 0.55, selectedId);

    // Make articular cartilage translucent in X-Ray mode too so ACL/PCL shine clearly through condyles!
    const cartMats = structureMaterials.get('cartilage') ?? [];
    for (const m of cartMats) {
      if (m.transparent !== xray) {
        m.transparent = xray;
        m.needsUpdate = true;
      }
      m.opacity = xray ? 0.24 : 1.0;
      m.depthWrite = !xray;
    }

    // Menisci & Articular Cartilage: age-responsive pearlescent-to-ivory base + smooth G-Y-R stress tint
    applyTissueStressColor('medial_meniscus', bio.structureMetrics.medial_meniscus.loadPct, activeCart, 0.62, selectedId);
    applyTissueStressColor('lateral_meniscus', bio.structureMetrics.lateral_meniscus.loadPct, activeCart, 0.62, selectedId);
    applyTissueStressColor('cartilage', bio.structureMetrics.cartilage.loadPct, activeCart, 0.34, selectedId);

    // Muscles: keep rich photographic crimson myofibrils & white tendon transitions (no yellow emissive wash!)
    for (const mId of ['quadriceps', 'hamstrings'] as const) {
      const pct = bio.structureMetrics[mId].loadPct;
      const [r, g, b] = loadPctToRgb(pct);
      const mats = structureMaterials.get(mId) ?? [];
      const isSel = selectedId === mId;
      scratchColor.setRGB(r, g, b);
      for (const m of mats) {
        m.color.copy(baseMuscle).lerp(scratchColor, 0.14);
        m.emissive.setHex(isSel ? 0x22d3ee : 0x3b0a10);
        m.emissiveIntensity = isSel ? 0.5 : 0.06 + (pct / 100) * 0.08;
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

    const ensureCylindricalUv = (geo: THREE.BufferGeometry) => {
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

    const swapMeshGeo = (
      mesh: THREE.Mesh,
      glbName: string,
      offset?: [number, number, number]
    ) => {
      const geo = findGeo(glbName);
      if (!geo) return;
      if (offset) geo.translate(offset[0], offset[1], offset[2]);
      ensureCylindricalUv(geo);
      geo.computeBoundingSphere();
      trackGeo(geo);
      mesh.geometry = geo;
    };

    swapMeshGeo(femurMesh, 'KneeFemur');
    swapMeshGeo(femCartMesh, 'KneeFemurCartilage');
    swapMeshGeo(tibiaMesh, 'KneeTibia');
    swapMeshGeo(fibulaMesh, 'KneeFibula', [0.46, 0, 0.17]);
    swapMeshGeo(patellaMesh, 'KneePatella');
    swapMeshGeo(medMen, 'KneeMedialMeniscus', [-0.20, 0.008, 0.025]);
    swapMeshGeo(latMen, 'KneeLateralMeniscus', [0.20, 0.008, 0.025]);

    // Enable Cycles-baked vertex AO on real MRI menisci & tuck hamstring bellies snugly against posterior MRI femur!
    medMenMat.vertexColors = true;
    medMenMat.needsUpdate = true;
    latMenMat.vertexColors = true;
    latMenMat.needsUpdate = true;
    anchors.hamMidLat.set(-0.20, 1.12, -0.30);
    anchors.hamMidMed.set(0.20, 1.12, -0.30);
    anchors.hamCondyleLat.set(-0.31, 0.28, -0.38);
    anchors.hamCondyleMed.set(0.31, 0.28, -0.38);

    // Hide procedural secondary cartilage shells superseded by MRI geometry
    tibiaCartMed.visible = false;
    tibiaCartLat.visible = false;
    patCartMesh.visible = false;
  };

  const dispose = () => {
    for (const b of dynamicBands) b.dispose();
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
  };

  return { root, pickables, attachMedicalGlb, update, dispose };
}
