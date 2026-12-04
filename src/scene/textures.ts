import * as THREE from 'three';

export interface ProceduralTextureSet {
  boneMap: THREE.CanvasTexture;
  boneNormal: THREE.CanvasTexture;
  boneRoughness: THREE.CanvasTexture;
  cartilageMap: THREE.CanvasTexture;
  ligamentMap: THREE.CanvasTexture;
  ligamentNormal: THREE.CanvasTexture;
  muscleMap: THREE.CanvasTexture;
  muscleNormal: THREE.CanvasTexture;
  fasciaMap: THREE.CanvasTexture;
  floorMap: THREE.CanvasTexture;
  soccerMap: THREE.CanvasTexture;
  basketballMap: THREE.CanvasTexture;
  volleyballMap: THREE.CanvasTexture;
  tennisBallMap: THREE.CanvasTexture;
  glowSpriteMap: THREE.CanvasTexture;
  shadowBlobMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to create 2D canvas context');
  }
  return [canvas, ctx];
}

// Fast integer hash (much faster than Math.sin per pixel at startup!)
function hash2i(ix: number, iy: number): number {
  let n = (ix * 374761393 + iy * 668265263) | 0;
  n = ((n ^ (n >> 13)) * 1274126177) | 0;
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

function valueNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2i(ix, iy);
  const b = hash2i(ix + 1, iy);
  const c = hash2i(ix, iy + 1);
  const d = hash2i(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, octaves = 3): number {
  let val = 0;
  let amp = 0.55;
  let freq = 1;
  for (let i = 0; i < octaves; i += 1) {
    val += amp * valueNoise(x * freq, y * freq);
    freq *= 2.03;
    amp *= 0.48;
  }
  return val;
}

function buildNormalFromHeight(
  height: Float32Array,
  size: number,
  strength: number
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const mask = size - 1;

  for (let y = 0; y < size; y += 1) {
    const ym = (y - 1) & mask;
    const yp = (y + 1) & mask;
    const row = y * size;
    const rowM = ym * size;
    const rowP = yp * size;
    for (let x = 0; x < size; x += 1) {
      const xm = (x - 1) & mask;
      const xp = (x + 1) & mask;

      const dx = (height[row + xp] - height[row + xm]) * strength;
      const dy = (height[rowP + x] - height[rowM + x]) * strength;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + 1);

      const idx = (row + x) * 4;
      data[idx] = ((-dx * invLen) * 0.5 + 0.5) * 255;
      data[idx + 1] = ((-dy * invLen) * 0.5 + 0.5) * 255;
      data[idx + 2] = (invLen * 0.5 + 0.5) * 255;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function toTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(): ProceduralTextureSet {
  // Power-of-two fast 256x256 PBR maps (integer hash = ~6x faster startup!)
  const size = 256;

  // 1. Cortical Bone: Warm organic ivory + periosteal osteon striations + trabecular pores
  const [boneC, boneCtx] = makeCanvas(size, size);
  const [boneRoughC, boneRoughCtx] = makeCanvas(size, size);
  const boneImg = boneCtx.createImageData(size, size);
  const boneRoughImg = boneRoughCtx.createImageData(size, size);
  const boneHeight = new Float32Array(size * size);

  for (let y = 0; y < size; y += 1) {
    const row = y * size;
    for (let x = 0; x < size; x += 1) {
      const macro = fbm(x * 0.026, y * 0.015, 3);
      const grain = fbm(x * 0.16, y * 0.032, 2);
      const pores = valueNoise(x * 0.42, y * 0.42);
      const poreDip = pores < 0.16 ? (0.16 - pores) * 2.4 : 0;

      const h = macro * 0.5 + grain * 0.4 - poreDip * 0.42;
      boneHeight[row + x] = h;

      const shade = 0.85 + macro * 0.15 + (grain - 0.5) * 0.08 - poreDip * 0.16;
      const idx = (row + x) * 4;
      boneImg.data[idx] = Math.min(255, Math.max(0, 240 * shade));
      boneImg.data[idx + 1] = Math.min(255, Math.max(0, 227 * shade));
      boneImg.data[idx + 2] = Math.min(255, Math.max(0, 203 * shade));
      boneImg.data[idx + 3] = 255;

      const rough = Math.min(255, Math.max(68, (0.40 + (1 - macro) * 0.25 + poreDip * 0.32) * 255));
      boneRoughImg.data[idx] = rough;
      boneRoughImg.data[idx + 1] = rough;
      boneRoughImg.data[idx + 2] = rough;
      boneRoughImg.data[idx + 3] = 255;
    }
  }
  boneCtx.putImageData(boneImg, 0, 0);
  boneRoughCtx.putImageData(boneRoughImg, 0, 0);

  const boneMap = toTexture(boneC, true, 2, 2);
  const boneNormal = buildNormalFromHeight(boneHeight, size, 2.4);
  boneNormal.repeat.set(2, 2);
  const boneRoughness = toTexture(boneRoughC, false, 2, 2);

  // 2. Wet Pearlescent Hyaline Cartilage
  const [cartC, cartCtx] = makeCanvas(256, 256);
  const cartGrad = cartCtx.createRadialGradient(128, 128, 10, 128, 128, 165);
  cartGrad.addColorStop(0, '#f5faff');
  cartGrad.addColorStop(0.55, '#dcedfc');
  cartGrad.addColorStop(1, '#bed9f2');
  cartCtx.fillStyle = cartGrad;
  cartCtx.fillRect(0, 0, 256, 256);
  const cartilageMap = toTexture(cartC, true, 1, 1);

  // 3. Silky Crimped Collagen Fibers (Ligaments & Tendons)
  const [ligC, ligCtx] = makeCanvas(size, size);
  const ligImg = ligCtx.createImageData(size, size);
  const ligHeight = new Float32Array(size * size);

  for (let y = 0; y < size; y += 1) {
    const row = y * size;
    const crimp = Math.sin(y * 0.30) * 0.14;
    for (let x = 0; x < size; x += 1) {
      const warp = valueNoise(x * 0.06, y * 0.03) * 2.1;
      const bundle = Math.sin(x * 0.44 + warp) * 0.5 + 0.5;
      const fine = Math.sin(x * 1.55 + Math.sin(y * 0.12) * 0.7) * 0.5 + 0.5;
      const h = bundle * 0.65 + fine * 0.35 + crimp;
      ligHeight[row + x] = h;

      const s = 0.83 + h * 0.17;
      const idx = (row + x) * 4;
      ligImg.data[idx] = Math.min(255, 245 * s);
      ligImg.data[idx + 1] = Math.min(255, 240 * s);
      ligImg.data[idx + 2] = Math.min(255, 229 * s);
      ligImg.data[idx + 3] = 255;
    }
  }
  ligCtx.putImageData(ligImg, 0, 0);
  const ligamentMap = toTexture(ligC, true, 1, 2);
  const ligamentNormal = buildNormalFromHeight(ligHeight, size, 3.2);
  ligamentNormal.repeat.set(1, 2);

  // 4. Photorealistic Striated Skeletal Muscle + Pale Silvery Aponeurosis Ends
  const [musC, musCtx] = makeCanvas(size, size);
  const musImg = musCtx.createImageData(size, size);
  const musHeight = new Float32Array(size * size);

  for (let y = 0; y < size; y += 1) {
    const row = y * size;
    const v = y / (size - 1);
    const edgeDist = Math.min(v, 1 - v);
    const tendonBlend = Math.max(0, Math.min(1, (0.16 - edgeDist) / 0.14));
    const smoothTendon = tendonBlend * tendonBlend * (3 - 2 * tendonBlend);

    for (let x = 0; x < size; x += 1) {
      const warp = fbm(x * 0.05, y * 0.028, 2) * 2.3;
      const fascicle = Math.sin(x * 0.38 + warp) * 0.5 + 0.5;
      const myofibril = Math.sin(x * 1.35 + warp * 1.3) * 0.5 + 0.5;
      const perimysium = fascicle < 0.13 ? (0.13 - fascicle) * 5.0 : 0;

      const h = fascicle * 0.68 + myofibril * 0.32 - perimysium * 0.28;
      musHeight[row + x] = h;

      // Rich deep anatomical crimson myofibrils with crisp pale connective septa
      let mr = 114 + fascicle * 44 + myofibril * 15 + perimysium * 58;
      let mg = 19 + fascicle * 13 + perimysium * 84;
      let mb = 25 + fascicle * 13 + perimysium * 84;

      const tr = 228 + myofibril * 18;
      const tg = 219 + myofibril * 16;
      const tb = 207 + myofibril * 15;

      mr = mr * (1 - smoothTendon) + tr * smoothTendon;
      mg = mg * (1 - smoothTendon) + tg * smoothTendon;
      mb = mb * (1 - smoothTendon) + tb * smoothTendon;

      const idx = (row + x) * 4;
      musImg.data[idx] = Math.min(255, Math.max(0, mr));
      musImg.data[idx + 1] = Math.min(255, Math.max(0, mg));
      musImg.data[idx + 2] = Math.min(255, Math.max(0, mb));
      musImg.data[idx + 3] = 255;
    }
  }
  musCtx.putImageData(musImg, 0, 0);
  const muscleMap = toTexture(musC, true, 2, 1);
  muscleMap.wrapT = THREE.ClampToEdgeWrapping;
  const muscleNormal = buildNormalFromHeight(musHeight, size, 3.6);
  muscleNormal.repeat.set(2, 1);
  muscleNormal.wrapT = THREE.ClampToEdgeWrapping;

  // 5. Silvery-Translucent Fascia / Aponeurosis Texture (IT band, Linea Alba, Thoracolumbar Fascia)
  const [fasC, fasCtx] = makeCanvas(128, 128);
  const fasGrad = fasCtx.createLinearGradient(0, 0, 128, 0);
  fasGrad.addColorStop(0, '#cfd8e3');
  fasGrad.addColorStop(0.5, '#f1f5f9');
  fasGrad.addColorStop(1, '#cfd8e3');
  fasCtx.fillStyle = fasGrad;
  fasCtx.fillRect(0, 0, 128, 128);
  fasCtx.strokeStyle = 'rgba(255,255,255,0.28)';
  for (let x = 2; x < 128; x += 4) {
    fasCtx.beginPath();
    fasCtx.moveTo(x, 0);
    fasCtx.lineTo(x, 128);
    fasCtx.stroke();
  }
  const fasciaMap = toTexture(fasC, true, 1, 2);

  // 6. Clinical Force-Plate Studio Floor (1024x1024)
  const [flC, flCtx] = makeCanvas(1024, 1024);
  const cx = 512;
  const cy = 512;
  const flGrad = flCtx.createRadialGradient(cx, cy, 18, cx, cy, 500);
  flGrad.addColorStop(0, '#1a2840');
  flGrad.addColorStop(0.35, '#111b2d');
  flGrad.addColorStop(0.70, '#0b1220');
  flGrad.addColorStop(1, '#070b13');
  flCtx.fillStyle = flGrad;
  flCtx.fillRect(0, 0, 1024, 1024);

  for (const [r, alpha, lw] of [
    [100, 0.24, 1.5],
    [200, 0.16, 1.5],
    [310, 0.22, 1.8],
    [420, 0.36, 2.5],
    [448, 0.14, 1.0],
  ]) {
    flCtx.strokeStyle = `rgba(56, 189, 248, ${alpha})`;
    flCtx.lineWidth = lw;
    flCtx.beginPath();
    flCtx.arc(cx, cy, r, 0, Math.PI * 2);
    flCtx.stroke();
  }
  for (let deg = 0; deg < 360; deg += 5) {
    const rad = (deg * Math.PI) / 180;
    const major = deg % 30 === 0;
    const r0 = major ? 398 : 410;
    flCtx.strokeStyle = major ? 'rgba(56, 189, 248, 0.42)' : 'rgba(148, 163, 184, 0.18)';
    flCtx.lineWidth = major ? 2 : 1;
    flCtx.beginPath();
    flCtx.moveTo(cx + Math.cos(rad) * r0, cy + Math.sin(rad) * r0);
    flCtx.lineTo(cx + Math.cos(rad) * 420, cy + Math.sin(rad) * 420);
    flCtx.stroke();
  }
  flCtx.strokeStyle = 'rgba(148, 163, 184, 0.09)';
  flCtx.lineWidth = 1.5;
  flCtx.beginPath();
  flCtx.moveTo(cx - 420, cy);
  flCtx.lineTo(cx + 420, cy);
  flCtx.moveTo(cx, cy - 420);
  flCtx.lineTo(cx, cy + 420);
  flCtx.stroke();
  const floorMap = toTexture(flC, true, 1, 1);

  // 7. Sport Ball Maps
  const [socC, socCtx] = makeCanvas(512, 256);
  socCtx.fillStyle = '#f8fafc';
  socCtx.fillRect(0, 0, 512, 256);
  socCtx.strokeStyle = '#334155';
  socCtx.lineWidth = 3;
  for (let gx = 0; gx < 6; gx += 1) {
    for (let gy = 0; gy < 3; gy += 1) {
      const px = gx * 88 + (gy % 2) * 44;
      const py = gy * 86 + 42;
      socCtx.fillStyle = (gx + gy) % 2 === 0 ? '#0f172a' : '#f1f5f9';
      socCtx.beginPath();
      for (let k = 0; k < 5; k += 1) {
        const ang = (k / 5) * Math.PI * 2 - Math.PI / 2;
        const rx = px + Math.cos(ang) * 28;
        const ry = py + Math.sin(ang) * 28;
        if (k === 0) socCtx.moveTo(rx, ry);
        else socCtx.lineTo(rx, ry);
      }
      socCtx.closePath();
      socCtx.fill();
      socCtx.stroke();
    }
  }
  const soccerMap = toTexture(socC, true, 1, 1);

  const [basC, basCtx] = makeCanvas(512, 256);
  basCtx.fillStyle = '#c85616';
  basCtx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 2400; i += 1) {
    const px = hash2i(i, 3) * 512;
    const py = hash2i(7, i) * 256;
    basCtx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.12)' : 'rgba(255,190,120,0.12)';
    basCtx.fillRect(px, py, 2, 2);
  }
  basCtx.strokeStyle = '#181412';
  basCtx.lineWidth = 6;
  basCtx.beginPath();
  basCtx.moveTo(0, 128);
  basCtx.lineTo(512, 128);
  basCtx.moveTo(256, 0);
  basCtx.lineTo(256, 256);
  basCtx.stroke();
  basCtx.beginPath();
  basCtx.arc(128, 128, 92, -Math.PI / 2, Math.PI / 2);
  basCtx.stroke();
  basCtx.beginPath();
  basCtx.arc(384, 128, 92, Math.PI / 2, (Math.PI * 3) / 2);
  basCtx.stroke();
  const basketballMap = toTexture(basC, true, 1, 1);

  const [volC, volCtx] = makeCanvas(512, 256);
  volCtx.fillStyle = '#facc15';
  volCtx.fillRect(0, 0, 512, 256);
  volCtx.fillStyle = '#1d4ed8';
  volCtx.fillRect(0, 0, 512, 86);
  volCtx.fillStyle = '#f8fafc';
  volCtx.fillRect(0, 170, 512, 86);
  volCtx.strokeStyle = '#0f172a';
  volCtx.lineWidth = 3;
  for (let x = 0; x <= 512; x += 128) {
    volCtx.beginPath();
    volCtx.moveTo(x, 0);
    volCtx.bezierCurveTo(x + 48, 86, x - 24, 170, x + 36, 256);
    volCtx.stroke();
  }
  const volleyballMap = toTexture(volC, true, 1, 1);

  const [tenC, tenCtx] = makeCanvas(256, 128);
  tenCtx.fillStyle = '#bef264';
  tenCtx.fillRect(0, 0, 256, 128);
  tenCtx.strokeStyle = '#ffffff';
  tenCtx.lineWidth = 6;
  tenCtx.beginPath();
  tenCtx.arc(64, 64, 48, -1.1, 1.1);
  tenCtx.stroke();
  tenCtx.beginPath();
  tenCtx.arc(192, 64, 48, Math.PI - 1.1, Math.PI + 1.1);
  tenCtx.stroke();
  const tennisBallMap = toTexture(tenC, true, 1, 1);

  // 8. Soft Radial Joint Halo & Ground Contact Shadow Blob
  const [glC, glCtx] = makeCanvas(128, 128);
  const glGrad = glCtx.createRadialGradient(64, 64, 2, 64, 64, 62);
  glGrad.addColorStop(0, 'rgba(255,255,255,0.95)');
  glGrad.addColorStop(0.28, 'rgba(255,255,255,0.40)');
  glGrad.addColorStop(0.65, 'rgba(255,255,255,0.08)');
  glGrad.addColorStop(1, 'rgba(255,255,255,0.0)');
  glCtx.fillStyle = glGrad;
  glCtx.fillRect(0, 0, 128, 128);
  const glowSpriteMap = toTexture(glC, true, 1, 1);

  const [shC, shCtx] = makeCanvas(128, 128);
  const shGrad = shCtx.createRadialGradient(64, 64, 4, 64, 64, 60);
  shGrad.addColorStop(0, 'rgba(0,0,0,0.68)');
  shGrad.addColorStop(0.5, 'rgba(0,0,0,0.32)');
  shGrad.addColorStop(1, 'rgba(0,0,0,0.0)');
  shCtx.fillStyle = shGrad;
  shCtx.fillRect(0, 0, 128, 128);
  const shadowBlobMap = toTexture(shC, true, 1, 1);

  const allTextures = [
    boneMap,
    boneNormal,
    boneRoughness,
    cartilageMap,
    ligamentMap,
    ligamentNormal,
    muscleMap,
    muscleNormal,
    fasciaMap,
    floorMap,
    soccerMap,
    basketballMap,
    volleyballMap,
    tennisBallMap,
    glowSpriteMap,
    shadowBlobMap,
  ];

  return {
    boneMap,
    boneNormal,
    boneRoughness,
    cartilageMap,
    ligamentMap,
    ligamentNormal,
    muscleMap,
    muscleNormal,
    fasciaMap,
    floorMap,
    soccerMap,
    basketballMap,
    volleyballMap,
    tennisBallMap,
    glowSpriteMap,
    shadowBlobMap,
    dispose: () => {
      for (const tex of allTextures) {
        tex.dispose();
      }
    },
  };
}
