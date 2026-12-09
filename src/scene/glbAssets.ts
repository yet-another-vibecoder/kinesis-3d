import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface KinesisGlbBundle {
  athlete: GLTF | null;
  athleteFemale: GLTF | null;
  skeleton: GLTF | null;
  muscles: GLTF | null;
  knee: GLTF | null;
  shoulder: GLTF | null;
}

function resolveModelUrl(filename: string): string {
  const base =
    (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './';
  const normalized = base.endsWith('/') ? base : `${base}/`;
  return `${normalized}models/${filename}`;
}

let cachedPromise: Promise<KinesisGlbBundle> | null = null;

function loadOne(loader: GLTFLoader, filename: string): Promise<GLTF | null> {
  return new Promise((resolve) => {
    const url = resolveModelUrl(filename);
    loader.load(
      url,
      (gltf) => resolve(gltf),
      undefined,
      (err) => {
        console.warn(`[Kinesis3D] Optional GLB asset fallback for ${url}:`, err);
        resolve(null);
      }
    );
  });
}

/**
 * Loads all Blender-built photorealistic human & medical MRI GLB assets asynchronously.
 * Safe in headless Node tests (returns nulls cleanly) and works under both `/` and `/kinesis-3d/` subpaths.
 */
export function loadKinesisGlbAssets(
  onPartial?: (key: keyof KinesisGlbBundle, gltf: GLTF) => void
): Promise<KinesisGlbBundle> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return Promise.resolve({
      athlete: null,
      athleteFemale: null,
      skeleton: null,
      muscles: null,
      knee: null,
      shoulder: null,
    });
  }
  if (cachedPromise) {
    return cachedPromise.then((bundle) => {
      if (onPartial) {
        if (bundle.athlete) onPartial('athlete', bundle.athlete);
        if (bundle.athleteFemale) onPartial('athleteFemale', bundle.athleteFemale);
        if (bundle.skeleton) onPartial('skeleton', bundle.skeleton);
        if (bundle.muscles) onPartial('muscles', bundle.muscles);
        if (bundle.knee) onPartial('knee', bundle.knee);
        if (bundle.shoulder) onPartial('shoulder', bundle.shoulder);
      }
      return bundle;
    });
  }

  const loader = new GLTFLoader();
  const bundle: KinesisGlbBundle = {
    athlete: null,
    athleteFemale: null,
    skeleton: null,
    muscles: null,
    knee: null,
    shoulder: null,
  };

  const pAthlete = loadOne(loader, 'athlete_human.glb').then((g) => {
    bundle.athlete = g;
    if (g && onPartial) onPartial('athlete', g);
    return g;
  });
  const pAthleteFemale = loadOne(loader, 'athlete_female.glb').then((g) => {
    bundle.athleteFemale = g;
    if (g && onPartial) onPartial('athleteFemale', g);
    return g;
  });
  const pSkeleton = loadOne(loader, 'athlete_skeleton.glb').then((g) => {
    bundle.skeleton = g;
    if (g && onPartial) onPartial('skeleton', g);
    return g;
  });
  const pMuscles = loadOne(loader, 'athlete_muscles.glb').then((g) => {
    bundle.muscles = g;
    if (g && onPartial) onPartial('muscles', g);
    return g;
  });
  const pKnee = loadOne(loader, 'knee_anatomy.glb').then((g) => {
    bundle.knee = g;
    if (g && onPartial) onPartial('knee', g);
    return g;
  });
  const pShoulder = loadOne(loader, 'shoulder_anatomy.glb').then((g) => {
    bundle.shoulder = g;
    if (g && onPartial) onPartial('shoulder', g);
    return g;
  });

  cachedPromise = Promise.all([pAthlete, pAthleteFemale, pSkeleton, pMuscles, pKnee, pShoulder]).then(
    () => bundle
  );
  return cachedPromise;
}
