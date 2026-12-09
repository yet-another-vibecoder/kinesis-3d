import * as THREE from 'three';

/**
 * Generates a bespoke photographic Multi-Softbox Studio HDRI CubeMap via PMREMGenerator.
 * Delivers authentic studio catchlights in eyes, silky skin wrap, glistening articular cartilage,
 * and clean metallic edge highlights on athletic equipment (far richer than generic RoomEnvironment!).
 */
export function createStudioHdriEnvironment(
  renderer: THREE.WebGLRenderer
): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0b1220);

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const addSoftbox = (
    w: number,
    h: number,
    pos: [number, number, number],
    lookTarget: [number, number, number],
    colorHex: number,
    intensity: number
  ) => {
    const geo = new THREE.PlaneGeometry(w, h);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    geos.push(geo);
    mats.push(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(lookTarget[0], lookTarget[1], lookTarget[2]);
    envScene.add(mesh);
  };

  // 1. Overhead silk beauty-dish softbox (smooth warm-neutral crown & shoulder sheen)
  addSoftbox(7.0, 5.0, [0.4, 7.5, 1.2], [0, 0, 0], 0xfff8ee, 2.2);

  // 2. Front-right photographic Key Softbox (warm daylight 4800K -> crisp eye catchlight & skin glow!)
  addSoftbox(4.8, 5.2, [5.8, 3.6, 5.6], [0, 0.5, 0], 0xfff1dc, 3.4);

  // 3. Front-left cool Fill Panel (gentle cool slate fill sculpting shadows without washing out Cycles AO!)
  addSoftbox(6.0, 5.0, [-6.5, 2.4, 4.4], [0, 0.5, 0], 0xcfe4ff, 1.15);

  // 4. Rear-left Cyan/Ice Studio Rim Strip (cinematic athletic edge highlight!)
  addSoftbox(2.6, 7.5, [-5.6, 3.2, -5.8], [0, 0.6, 0], 0x7dd3fc, 2.85);

  // 5. Rear-right Subtle Warm-White Kicker Strip (separates back/hair from dark cyclorama!)
  addSoftbox(2.4, 6.5, [5.2, 2.8, -5.8], [0, 0.8, 0], 0xe2e8f0, 1.85);

  // 6. Subtle floor bounce disk (keeps underside of chin, knees, and tibial plateau naturally lit!)
  const floorGeo = new THREE.CircleGeometry(9, 24);
  const floorMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0x1e293b).multiplyScalar(0.85),
    side: THREE.DoubleSide,
  });
  geos.push(floorGeo);
  mats.push(floorMat);
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -4.2;
  envScene.add(floor);

  const rt = pmrem.fromScene(envScene, 0.035);

  for (const g of geos) g.dispose();
  for (const m of mats) m.dispose();
  pmrem.dispose();
  return rt;
}
