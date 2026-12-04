import * as THREE from 'three';

export interface LoftSample {
  point: (theta: number, out: THREE.Vector3) => void;
  v: number;
}

/**
 * Builds a single continuous watertight BufferGeometry from parametric cross-section rings,
 * with smooth vertex normals and closed pole caps.
 */
export function createLoftedGeometry(
  slices: LoftSample[],
  radialSegs: number,
  capBottom = true,
  capTop = true
): THREE.BufferGeometry {
  const ringCount = slices.length;
  const cols = radialSegs + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const tmp = new THREE.Vector3();

  for (let i = 0; i < ringCount; i += 1) {
    const sl = slices[i];
    for (let j = 0; j <= radialSegs; j += 1) {
      const u = j / radialSegs;
      const theta = u * Math.PI * 2;
      sl.point(theta, tmp);
      positions.push(tmp.x, tmp.y, tmp.z);
      uvs.push(u, sl.v);
    }
  }

  for (let i = 0; i < ringCount - 1; i += 1) {
    for (let j = 0; j < radialSegs; j += 1) {
      const a = i * cols + j;
      const b = (i + 1) * cols + j;
      const c = (i + 1) * cols + (j + 1);
      const d = i * cols + (j + 1);
      // Consistent outward winding matching capBottom (-Y) and capTop (+Y)
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  if (capBottom && ringCount > 0) {
    let cx = 0, cy = 0, cz = 0;
    for (let j = 0; j < radialSegs; j += 1) {
      cx += positions[j * 3];
      cy += positions[j * 3 + 1];
      cz += positions[j * 3 + 2];
    }
    const centerIdx = positions.length / 3;
    positions.push(cx / radialSegs, cy / radialSegs, cz / radialSegs);
    uvs.push(0.5, 0);
    for (let j = 0; j < radialSegs; j += 1) {
      indices.push(centerIdx, j, j + 1);
    }
  }

  if (capTop && ringCount > 0) {
    const topStart = (ringCount - 1) * cols;
    let cx = 0, cy = 0, cz = 0;
    for (let j = 0; j < radialSegs; j += 1) {
      cx += positions[(topStart + j) * 3];
      cy += positions[(topStart + j) * 3 + 1];
      cz += positions[(topStart + j) * 3 + 2];
    }
    const centerIdx = positions.length / 3;
    positions.push(cx / radialSegs, cy / radialSegs, cz / radialSegs);
    uvs.push(0.5, 1);
    for (let j = 0; j < radialSegs; j += 1) {
      indices.push(centerIdx, topStart + j + 1, topStart + j);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);

  // Guarantee outward-facing normals via centroid-relative signed volume check
  const centroid = new THREE.Vector3();
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i += 1) {
    centroid.x += posAttr.getX(i);
    centroid.y += posAttr.getY(i);
    centroid.z += posAttr.getZ(i);
  }
  if (posAttr.count > 0) centroid.divideScalar(posAttr.count);

  let signedVol6 = 0;
  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const pC = new THREE.Vector3();
  const cross = new THREE.Vector3();
  for (let i = 0; i < indices.length; i += 3) {
    pA.fromBufferAttribute(posAttr, indices[i]).sub(centroid);
    pB.fromBufferAttribute(posAttr, indices[i + 1]).sub(centroid);
    pC.fromBufferAttribute(posAttr, indices[i + 2]).sub(centroid);
    cross.crossVectors(pB, pC);
    signedVol6 += pA.dot(cross);
  }
  if (signedVol6 < 0) {
    for (let i = 0; i < indices.length; i += 3) {
      const swap = indices[i + 1];
      indices[i + 1] = indices[i + 2];
      indices[i + 2] = swap;
    }
    geo.setIndex(indices);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Organically contoured anatomical long bone oriented downward from y=0 to y=-length,
 * with smooth epiphyseal flares, slight physiological shaft bow, and rounded ends.
 */
export function createSculptedLongBone(
  length: number,
  topRx: number,
  topRz: number,
  midRx: number,
  midRz: number,
  botRx: number,
  botRz: number,
  bowZ = 0.008,
  radialSegs = 16,
  lengthSegs = 16
): THREE.BufferGeometry {
  const slices: LoftSample[] = [];
  for (let i = 0; i <= lengthSegs; i += 1) {
    const t = i / lengthSegs; // 0 = proximal (top), 1 = distal (bottom)
    const y = -t * length;

    // Smooth dome taper at very tips (first & last 6%)
    let capScale = 1.0;
    if (t < 0.07) {
      capScale = Math.sin((t / 0.07) * (Math.PI / 2));
    } else if (t > 0.93) {
      capScale = Math.sin(((1 - t) / 0.07) * (Math.PI / 2));
    }
    capScale = Math.max(0.18, capScale);

    // Smooth anatomical epiphyseal flares at proximal (t~0.1) and distal (t~0.9)
    const topFlare = Math.exp(-Math.pow((t - 0.09) / 0.14, 2));
    const botFlare = Math.exp(-Math.pow((t - 0.91) / 0.14, 2));

    const rx = (midRx + (topRx - midRx) * topFlare + (botRx - midRx) * botFlare) * capScale;
    const rz = (midRz + (topRz - midRz) * topFlare + (botRz - midRz) * botFlare) * capScale;
    const zOffset = Math.sin(t * Math.PI) * bowZ;
    // Slight bicondylar bilobed sculpting at distal epiphysis
    const condyleLobe = botFlare * 0.22;

    slices.push({
      v: t,
      point: (theta, out) => {
        const c = Math.cos(theta);
        const s = Math.sin(theta);
        const pinch = 1 - condyleLobe * s * s * 0.75;
        out.set(c * rx, y, s * rz * pinch + zOffset);
      },
    });
  }
  return createLoftedGeometry(slices, radialSegs, true, true);
}

/**
 * Curved fusiform muscle belly smoothly tapering to tendinous attachments at both ends
 * so our aponeurosis muscle texture transitions organically from ivory tendon -> crimson fibers -> ivory tendon.
 */
export function createFusiformMuscleGeometry(
  controlPts: [number, number, number][],
  maxRx: number,
  maxRz: number,
  tubularSegs = 16,
  radialSegs = 12,
  peakPos = 0.45
): THREE.BufferGeometry {
  const vecs = controlPts.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  const curve = new THREE.CatmullRomCurve3(vecs);
  const slices: LoftSample[] = [];

  const tangent = new THREE.Vector3();
  const ref = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  const prevNormal = new THREE.Vector3();

  curve.getTangent(0, tangent).normalize();
  ref.set(0, 0, 1);
  if (Math.abs(tangent.dot(ref)) > 0.88) ref.set(1, 0, 0);
  prevNormal.crossVectors(tangent, ref).normalize();

  for (let i = 0; i <= tubularSegs; i += 1) {
    const t = i / tubularSegs;
    const p = curve.getPoint(t);
    curve.getTangent(t, tangent).normalize();

    const dot = prevNormal.dot(tangent);
    normal.copy(prevNormal).addScaledVector(tangent, -dot);
    if (normal.lengthSq() < 1e-6) normal.crossVectors(tangent, ref);
    normal.normalize();
    prevNormal.copy(normal);
    binormal.crossVectors(tangent, normal).normalize();

    // Asymmetric fusiform muscle taper (broad upper-middle belly, smooth tendon ends)
    const warped = t < peakPos
      ? (t / peakPos) * 0.5
      : 0.5 + ((t - peakPos) / (1 - peakPos)) * 0.5;
    const profile = Math.pow(Math.sin(warped * Math.PI), 0.72);
    const rx = Math.max(0.0025, maxRx * (0.14 + 0.86 * profile));
    const rz = Math.max(0.0025, maxRz * (0.14 + 0.86 * profile));

    const px = p.x, py = p.y, pz = p.z;
    const nx = normal.x, ny = normal.y, nz = normal.z;
    const bx = binormal.x, by = binormal.y, bz = binormal.z;

    slices.push({
      v: t,
      point: (theta, out) => {
        const c = Math.cos(theta) * rx;
        const s = Math.sin(theta) * rz;
        out.set(px + nx * c + bx * s, py + ny * c + by * s, pz + nz * c + bz * s);
      },
    });
  }

  return createLoftedGeometry(slices, radialSegs, true, true);
}

/**
 * True anatomical crescent wedge meniscus:
 * - Thick convex peripheral rim (outerH)
 * - Smooth concave superior articular dish cradling the femoral condyle
 * - Flat inferior face seated flush on the tibial plateau
 * - Razor-thin inner margin (innerH) tapering to anterior & posterior horn roots
 */
export function createWedgeMeniscusGeometry(
  arcRad: number,
  startAngle: number,
  outerR: number,
  innerR: number,
  outerH: number,
  arcSegs = 32,
  xScale = 1.0,
  zScale = 1.15
): THREE.BufferGeometry {
  // Cross-section profile points around the wedge (counter-clockwise in (r, y) plane)
  const profPts: Array<[number, number]> = [
    [0.0, 0.0],       // inner thin bottom edge
    [0.45, 0.0],      // bottom mid
    [0.92, 0.015],    // outer lower bevel
    [1.0, 0.45],      // outer peripheral wall mid
    [0.95, 0.96],     // outer superior crest
    [0.72, 0.68],     // concave superior dish (outer)
    [0.42, 0.34],     // concave superior dish (mid)
    [0.14, 0.14],     // concave superior dish (inner)
    [0.0, 0.05],      // inner thin superior margin
  ];
  const profCount = profPts.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= arcSegs; i += 1) {
    const u = i / arcSegs;
    const ang = startAngle + u * arcRad;
    // Horns taper gently into anterior & posterior root insertions
    const hornFactor = Math.pow(Math.sin(u * Math.PI), 0.36);
    const localOuterR = innerR + (outerR - innerR) * (0.35 + 0.65 * hornFactor);
    const localH = outerH * (0.28 + 0.72 * hornFactor);
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);

    for (let j = 0; j < profCount; j += 1) {
      const [rf, yf] = profPts[j];
      const r = innerR + (localOuterR - innerR) * rf;
      const x = cosA * r * xScale;
      const z = sinA * r * zScale;
      const y = yf * localH;
      positions.push(x, y, z);
      uvs.push(u, j / (profCount - 1));
    }
  }

  for (let i = 0; i < arcSegs; i += 1) {
    for (let j = 0; j < profCount; j += 1) {
      const jNext = (j + 1) % profCount;
      const a = i * profCount + j;
      const b = (i + 1) * profCount + j;
      const c = (i + 1) * profCount + jNext;
      const d = i * profCount + jNext;
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  // Cap both horn ends cleanly
  for (const endRing of [0, arcSegs]) {
    const base = endRing * profCount;
    let cx = 0, cy = 0, cz = 0;
    for (let j = 0; j < profCount; j += 1) {
      cx += positions[(base + j) * 3];
      cy += positions[(base + j) * 3 + 1];
      cz += positions[(base + j) * 3 + 2];
    }
    const cIdx = positions.length / 3;
    positions.push(cx / profCount, cy / profCount, cz / profCount);
    uvs.push(endRing === 0 ? 0 : 1, 0.5);
    for (let j = 0; j < profCount; j += 1) {
      const jNext = (j + 1) % profCount;
      if (endRing === 0) {
        indices.push(cIdx, base + jNext, base + j);
      } else {
        indices.push(cIdx, base + j, base + jNext);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);

  // Guarantee outward-facing normals via centroid-relative signed volume check
  const centroid = new THREE.Vector3();
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i += 1) {
    centroid.x += posAttr.getX(i);
    centroid.y += posAttr.getY(i);
    centroid.z += posAttr.getZ(i);
  }
  if (posAttr.count > 0) centroid.divideScalar(posAttr.count);

  let signedVol6 = 0;
  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const pC = new THREE.Vector3();
  const cross = new THREE.Vector3();
  for (let i = 0; i < indices.length; i += 3) {
    pA.fromBufferAttribute(posAttr, indices[i]).sub(centroid);
    pB.fromBufferAttribute(posAttr, indices[i + 1]).sub(centroid);
    pC.fromBufferAttribute(posAttr, indices[i + 2]).sub(centroid);
    cross.crossVectors(pB, pC);
    signedVol6 += pA.dot(cross);
  }
  if (signedVol6 < 0) {
    for (let i = 0; i < indices.length; i += 3) {
      const swap = indices[i + 1];
      indices[i + 1] = indices[i + 2];
      indices[i + 2] = swap;
    }
    geo.setIndex(indices);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Zero-allocation dynamic organic anatomical band/cord/muscle ribbon:
 * - Direct analytic Catmull-Rom position & derivative (ZERO Vector3 allocations per frame!)
 * - Stable bone-local widthAxis projection (eliminates 178-deg sudden twists at deep flexion!)
 * - Precomputed ring sin/cos + radius/taper tables + DynamicDrawUsage + fixed bounding sphere
 * - Closed rounded tapered ends (NO chopped-off hollow cylinder edges!)
 */
export class OrganicBandRibbon {
  public readonly mesh: THREE.Mesh;
  private readonly geometry: THREE.BufferGeometry;
  private readonly tubularSegs: number;
  private readonly radialSegs: number;
  private readonly ctrlPoints: THREE.Vector3[];
  private readonly ringCos: Float32Array;
  private readonly ringSin: Float32Array;
  private readonly ringNormCos: Float32Array;
  private readonly ringNormSin: Float32Array;
  private readonly baseRadii: Float32Array;
  private readonly midWeights: Float32Array;
  private readonly twists: Float32Array;
  private readonly startCapVertIdx: number;
  private readonly endCapVertIdx: number;

  // Scratch vectors (zero GC churn)
  private readonly pCur = new THREE.Vector3();
  private readonly tangent = new THREE.Vector3();
  private readonly prevTangent = new THREE.Vector3();
  private readonly prevNormal = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();
  private readonly binormal = new THREE.Vector3();
  private readonly refAxis = new THREE.Vector3();
  private readonly rotQ = new THREE.Quaternion();
  private readonly p0 = new THREE.Vector3();
  private readonly p1 = new THREE.Vector3();
  private readonly p2 = new THREE.Vector3();
  private readonly p3 = new THREE.Vector3();

  constructor(
    numCtrl: number,
    tubularSegs: number,
    radialSegs: number,
    radiusProfile: number[],
    material: THREE.Material,
    userData: Record<string, unknown>,
    ellipseX = 1.0,
    ellipseZ = 1.0,
    twistTotalRad = 0
  ) {
    this.tubularSegs = tubularSegs;
    this.radialSegs = radialSegs;
    this.ctrlPoints = Array.from({ length: numCtrl }, () => new THREE.Vector3());

    // Precompute ring profile & true elliptical normals once
    this.ringCos = new Float32Array(radialSegs + 1);
    this.ringSin = new Float32Array(radialSegs + 1);
    this.ringNormCos = new Float32Array(radialSegs + 1);
    this.ringNormSin = new Float32Array(radialSegs + 1);
    const invEx = 1 / Math.max(0.08, ellipseX);
    const invEz = 1 / Math.max(0.08, ellipseZ);
    for (let j = 0; j <= radialSegs; j += 1) {
      const theta = (j / radialSegs) * Math.PI * 2;
      const fiberGroove = 1 + 0.06 * Math.cos(theta * 2);
      const cs = Math.cos(theta);
      const sn = Math.sin(theta);
      this.ringCos[j] = cs * ellipseX * fiberGroove;
      this.ringSin[j] = sn * ellipseZ * fiberGroove;
      const nx = cs * invEx;
      const nz = sn * invEz;
      const nLen = Math.hypot(nx, nz) || 1;
      this.ringNormCos[j] = nx / nLen;
      this.ringNormSin[j] = nz / nLen;
    }

    this.baseRadii = new Float32Array(tubularSegs + 1);
    this.midWeights = new Float32Array(tubularSegs + 1);
    this.twists = new Float32Array(tubularSegs + 1);
    const profMax = Math.max(0, radiusProfile.length - 1);
    for (let i = 0; i <= tubularSegs; i += 1) {
      const u = i / tubularSegs;
      let endTaper = 1.0;
      if (i === 0 || i === tubularSegs) {
        endTaper = 0.04;
      } else if (u < 0.07) {
        endTaper = Math.sin((u / 0.07) * (Math.PI / 2));
      } else if (u > 0.93) {
        endTaper = Math.sin(((1 - u) / 0.07) * (Math.PI / 2));
      }
      let r = radiusProfile[0] ?? 0.04;
      if (profMax > 0) {
        const f = u * profMax;
        const idx = Math.min(profMax - 1, Math.floor(f));
        const frac = f - idx;
        r = radiusProfile[idx] * (1 - frac) + radiusProfile[idx + 1] * frac;
      }
      this.baseRadii[i] = r * endTaper;
      this.midWeights[i] = Math.sin(u * Math.PI);
      this.twists[i] = u * twistTotalRad;
    }

    const ringVertCount = (tubularSegs + 1) * (radialSegs + 1);
    this.startCapVertIdx = ringVertCount;
    this.endCapVertIdx = ringVertCount + 1;
    const vertCount = ringVertCount + 2;
    const positions = new Float32Array(vertCount * 3);
    const normals = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices: number[] = [];

    for (let i = 0; i <= tubularSegs; i += 1) {
      for (let j = 0; j <= radialSegs; j += 1) {
        const idx = i * (radialSegs + 1) + j;
        uvs[idx * 2] = j / radialSegs;
        uvs[idx * 2 + 1] = i / tubularSegs;
      }
    }
    uvs[this.startCapVertIdx * 2] = 0.5;
    uvs[this.startCapVertIdx * 2 + 1] = 0;
    uvs[this.endCapVertIdx * 2] = 0.5;
    uvs[this.endCapVertIdx * 2 + 1] = 1;

    for (let i = 0; i < tubularSegs; i += 1) {
      for (let j = 0; j < radialSegs; j += 1) {
        const a = i * (radialSegs + 1) + j;
        const b = (i + 1) * (radialSegs + 1) + j;
        const c = (i + 1) * (radialSegs + 1) + (j + 1);
        const d = i * (radialSegs + 1) + (j + 1);
        // Outward CCW winding matching (binormal x tangent = +normal)
        indices.push(a, d, b);
        indices.push(b, d, c);
      }
    }
    // Closed end-cap triangle fans (no hollow exposed open ends!)
    const lastRingStart = tubularSegs * (radialSegs + 1);
    for (let j = 0; j < radialSegs; j += 1) {
      indices.push(this.startCapVertIdx, j, j + 1);
      indices.push(this.endCapVertIdx, lastRingStart + j + 1, lastRingStart + j);
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setIndex(indices);
    const posAttr = new THREE.BufferAttribute(positions, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const normAttr = new THREE.BufferAttribute(normals, 3);
    normAttr.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position', posAttr);
    this.geometry.setAttribute('normal', normAttr);
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    // Generous static bounding sphere avoids 12x computeBoundingSphere() scans every frame!
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.3, 0), 3.6);

    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.frustumCulled = false;
    this.mesh.userData = userData;
  }

  public getPoint(index: number): THREE.Vector3 {
    return this.ctrlPoints[index];
  }

  /**
   * Direct zero-allocation Catmull-Rom position & analytic tangent evaluation.
   */
  private evalCurveAndTangent(u: number, outPos: THREE.Vector3, outTan: THREE.Vector3): void {
    const pts = this.ctrlPoints;
    const segCount = pts.length - 1;
    const scaled = u * segCount;
    const seg = Math.min(segCount - 1, Math.floor(scaled));
    const t = scaled - seg;
    const t2 = t * t;
    const t3 = t2 * t;

    const p1 = pts[seg];
    const p2 = pts[seg + 1];
    // Extrapolated phantom endpoints for smooth C1 tangents at u=0 and u=1
    if (seg === 0) {
      this.p0.copy(p1).multiplyScalar(2).sub(p2);
    } else {
      this.p0.copy(pts[seg - 1]);
    }
    if (seg + 2 >= pts.length) {
      this.p3.copy(p2).multiplyScalar(2).sub(p1);
    } else {
      this.p3.copy(pts[seg + 2]);
    }
    this.p1.copy(p1);
    this.p2.copy(p2);

    // Catmull-Rom basis weights
    const w0 = 0.5 * (-t3 + 2 * t2 - t);
    const w1 = 0.5 * (3 * t3 - 5 * t2 + 2);
    const w2 = 0.5 * (-3 * t3 + 4 * t2 + t);
    const w3 = 0.5 * (t3 - t2);

    outPos.set(
      this.p0.x * w0 + this.p1.x * w1 + this.p2.x * w2 + this.p3.x * w3,
      this.p0.y * w0 + this.p1.y * w1 + this.p2.y * w2 + this.p3.y * w3,
      this.p0.z * w0 + this.p1.z * w1 + this.p2.z * w2 + this.p3.z * w3
    );

    // Analytic derivative d/dt
    const dw0 = 0.5 * (-3 * t2 + 4 * t - 1);
    const dw1 = 0.5 * (9 * t2 - 10 * t);
    const dw2 = 0.5 * (-9 * t2 + 8 * t + 1);
    const dw3 = 0.5 * (3 * t2 - 2 * t);

    outTan.set(
      this.p0.x * dw0 + this.p1.x * dw1 + this.p2.x * dw2 + this.p3.x * dw3,
      this.p0.y * dw0 + this.p1.y * dw1 + this.p2.y * dw2 + this.p3.y * dw3,
      this.p0.z * dw0 + this.p1.z * dw1 + this.p2.z * dw2 + this.p3.z * dw3
    );
    const lenSq = outTan.lengthSq();
    if (lenSq > 1e-10) {
      outTan.multiplyScalar(1 / Math.sqrt(lenSq));
    } else {
      outTan.subVectors(p2, p1).normalize();
    }
  }

  public rebuild(bulgeScale = 1.0, preferredWidthAxis?: THREE.Vector3): void {
    this.rebuildWithSampler(
      (u, outPos, outTan) => this.evalCurveAndTangent(u, outPos, outTan),
      bulgeScale,
      preferredWidthAxis
    );
  }

  public rebuildWithSampler(
    sampler: (u: number, outPos: THREE.Vector3, outTan: THREE.Vector3) => void,
    bulgeScale = 1.0,
    preferredWidthAxis?: THREE.Vector3,
    radiusMod?: (u: number) => number
  ): void {
    const posAttr = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    const normAttr = this.geometry.getAttribute('normal') as THREE.BufferAttribute;
    const posArr = posAttr.array as Float32Array;
    const normArr = normAttr.array as Float32Array;
    const radSegs = this.radialSegs;
    const cols = radSegs + 1;

    sampler(0, this.pCur, this.tangent);
    this.prevTangent.copy(this.tangent);

    // Project a stable width axis directly onto the tangent plane (NO 178-deg jumps!)
    if (preferredWidthAxis) {
      this.refAxis.copy(preferredWidthAxis);
    } else {
      this.refAxis.set(1, 0, 0);
    }
    const projDot = this.refAxis.dot(this.tangent);
    this.prevNormal.copy(this.refAxis).addScaledVector(this.tangent, -projDot);
    if (this.prevNormal.lengthSq() < 1e-4) {
      this.refAxis.set(0, 0, 1);
      const projZ = this.refAxis.dot(this.tangent);
      this.prevNormal.copy(this.refAxis).addScaledVector(this.tangent, -projZ);
      if (this.prevNormal.lengthSq() < 1e-4) {
        this.refAxis.set(0, 1, 0);
        this.prevNormal.crossVectors(this.tangent, this.refAxis);
      }
    }
    this.prevNormal.normalize();

    const bulgeDelta = bulgeScale - 1;

    for (let i = 0; i <= this.tubularSegs; i += 1) {
      const u = i / this.tubularSegs;
      if (i > 0) {
        sampler(u, this.pCur, this.tangent);
        // True quaternion Rotation-Minimizing Frame (Bishop transport) — zero collapse or flips!
        const tDot = this.prevTangent.dot(this.tangent);
        if (tDot < 0.999999 && tDot > -0.999) {
          this.rotQ.setFromUnitVectors(this.prevTangent, this.tangent);
          this.normal.copy(this.prevNormal).applyQuaternion(this.rotQ);
        } else {
          this.normal.copy(this.prevNormal);
        }
        const dot = this.normal.dot(this.tangent);
        this.normal.addScaledVector(this.tangent, -dot).normalize();
        this.prevNormal.copy(this.normal);
        this.prevTangent.copy(this.tangent);
      } else {
        this.normal.copy(this.prevNormal);
      }

      this.binormal.crossVectors(this.tangent, this.normal).normalize();

      const mod = radiusMod ? radiusMod(u) : 1.0;
      const r = this.baseRadii[i] * (1 + bulgeDelta * this.midWeights[i]) * mod;
      const tw = this.twists[i];
      const cosTw = tw !== 0 ? Math.cos(tw) : 1;
      const sinTw = tw !== 0 ? Math.sin(tw) : 0;

      const px = this.pCur.x, py = this.pCur.y, pz = this.pCur.z;
      const nx = this.normal.x, ny = this.normal.y, nz = this.normal.z;
      const bx = this.binormal.x, by = this.binormal.y, bz = this.binormal.z;
      const rowBase = i * cols;

      if (i === 0) {
        const ci = this.startCapVertIdx * 3;
        posArr[ci] = px;
        posArr[ci + 1] = py;
        posArr[ci + 2] = pz;
        normArr[ci] = -this.tangent.x;
        normArr[ci + 1] = -this.tangent.y;
        normArr[ci + 2] = -this.tangent.z;
      } else if (i === this.tubularSegs) {
        const ci = this.endCapVertIdx * 3;
        posArr[ci] = px;
        posArr[ci + 1] = py;
        posArr[ci + 2] = pz;
        normArr[ci] = this.tangent.x;
        normArr[ci + 1] = this.tangent.y;
        normArr[ci + 2] = this.tangent.z;
      }

      for (let j = 0; j <= radSegs; j += 1) {
        const c0 = this.ringCos[j];
        const s0 = this.ringSin[j];
        const c = tw !== 0 ? c0 * cosTw - s0 * sinTw : c0;
        const s = tw !== 0 ? c0 * sinTw + s0 * cosTw : s0;

        const ox = nx * c + bx * s;
        const oy = ny * c + by * s;
        const oz = nz * c + bz * s;

        const idx3 = (rowBase + j) * 3;
        posArr[idx3] = px + ox * r;
        posArr[idx3 + 1] = py + oy * r;
        posArr[idx3 + 2] = pz + oz * r;

        const nc0 = this.ringNormCos[j];
        const ns0 = this.ringNormSin[j];
        const nc = tw !== 0 ? nc0 * cosTw - ns0 * sinTw : nc0;
        const ns = tw !== 0 ? nc0 * sinTw + ns0 * cosTw : ns0;
        const fnx = nx * nc + bx * ns;
        const fny = ny * nc + by * ns;
        const fnz = nz * nc + bz * ns;
        const fLen = Math.sqrt(fnx * fnx + fny * fny + fnz * fnz) || 1;
        normArr[idx3] = fnx / fLen;
        normArr[idx3 + 1] = fny / fLen;
        normArr[idx3 + 2] = fnz / fLen;
      }
    }

    posAttr.needsUpdate = true;
    normAttr.needsUpdate = true;
  }

  public dispose(): void {
    this.geometry.dispose();
  }
}
