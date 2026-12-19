import * as THREE from 'three/webgpu';

const state = document.getElementById('state');
const metrics = document.getElementById('metrics');
const params = new URLSearchParams(location.search);
const forceWebGL = params.get('backend') === 'webgl';

// Stable scene generation makes WebGL/WebGPU reloads comparable.
let seed = 0x51a0;
function random() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9db9c9);
scene.fog = new THREE.FogExp2(0x9db9c9, 0.0018);

const camera = new THREE.PerspectiveCamera(64, innerWidth / innerHeight, 0.1, 2600);
camera.position.set(0, 8, 24);

const renderer = new THREE.WebGPURenderer({
  antialias: true,
  powerPreference: 'high-performance',
  forceWebGL
});
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xe8f5ff, 0x5a5949, 1.35));
const sun = new THREE.DirectionalLight(0xfff1d7, 3.1);
sun.position.set(-70, 110, 45);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -100;
sun.shadow.camera.right = 100;
sun.shadow.camera.top = 100;
sun.shadow.camera.bottom = -100;
scene.add(sun);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(1600, 1600),
  new THREE.MeshStandardMaterial({ color: 0x6f8658, roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
ground.position.y = -1.1;
ground.receiveShadow = true;
scene.add(ground);

const roadMat = new THREE.MeshStandardMaterial({ color: 0x343a3d, roughness: 0.88 });
const shoulderMat = new THREE.MeshStandardMaterial({ color: 0xb5a887, roughness: 1 });
function ribbon(points, width, material, y = 0) {
  const vertices = [];
  const indices = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = dz / len;
    const nz = -dx / len;
    vertices.push(
      p.x + nx * width / 2, y, p.z + nz * width / 2,
      p.x - nx * width / 2, y, p.z - nz * width / 2
    );
    if (i < points.length - 1) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

const roadPoints = [];
for (let i = 0; i <= 260; i++) {
  const z = 500 - i * 4;
  roadPoints.push({ x: Math.sin(i * 0.026) * 28 + Math.sin(i * 0.009) * 42, z });
}
ribbon(roadPoints, 15, shoulderMat, -0.98);
ribbon(roadPoints, 11.5, roadMat, -0.94);

const dashMat = new THREE.MeshStandardMaterial({
  color: 0xf5e9bd, roughness: 0.8, emissive: 0x17140a
});
for (let i = 0; i < 260; i += 2) {
  const p = roadPoints[i];
  const q = roadPoints[i + 1];
  const dx = q.x - p.x;
  const dz = q.z - p.z;
  const dash = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.025, Math.hypot(dx, dz) * 0.56),
    dashMat
  );
  dash.position.set((p.x + q.x) / 2, -0.91, (p.z + q.z) / 2);
  dash.rotation.y = Math.atan2(dx, dz);
  scene.add(dash);
}

function hill(x, z, sx, sy, sz, color) {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(1, 28, 18),
    new THREE.MeshStandardMaterial({ color, roughness: 1 })
  );
  mesh.position.set(x, sy * 0.34, z);
  mesh.scale.set(sx, sy, sz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
}
for (let i = 0; i < 42; i++) {
  const z = 420 - i * 22;
  hill(-150 - Math.sin(i * 0.7) * 35, z, 95, 25 + (i % 5) * 8, 90,
    i % 3 ? 0x718866 : 0x879476);
  hill(150 + Math.cos(i * 0.6) * 42, z, 100, 28 + (i % 4) * 9, 100,
    i % 3 ? 0x617d5c : 0x899477);
}

const trunkMat = new THREE.MeshStandardMaterial({ color: 0x594333, roughness: 1 });
const leafMats = [0x28533a, 0x356746, 0x47784b].map(
  color => new THREE.MeshStandardMaterial({ color, roughness: 0.92 })
);
const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 3.2, 7);
const crownGeo = new THREE.ConeGeometry(1.65, 5.8, 8);
const treeCount = 520;
const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
const crownGroups = leafMats.map(() => []);
const dummy = new THREE.Object3D();

for (let i = 0; i < treeCount; i++) {
  const side = i % 2 ? 1 : -1;
  const along = Math.floor(i / 2);
  const p = roadPoints[Math.min(259, Math.floor(along * 260 / (treeCount / 2)))];
  const tree = {
    x: p.x + side * (17 + random() * 90),
    z: p.z + (random() - 0.5) * 17,
    h: 4 + random() * 5,
    s: 0.7 + random() * 0.8
  };

  dummy.position.set(tree.x, tree.h * 0.45 - 0.7, tree.z);
  dummy.scale.setScalar(tree.s);
  dummy.updateMatrix();
  trunks.setMatrixAt(i, dummy.matrix);

  const layer = i % leafMats.length;
  dummy.position.set(tree.x, tree.h * 0.45 + 2.6 * tree.s - 0.7, tree.z);
  dummy.scale.setScalar(tree.s);
  dummy.updateMatrix();
  crownGroups[layer].push(dummy.matrix.clone());
}

trunks.instanceMatrix.needsUpdate = true;
trunks.castShadow = true;
trunks.receiveShadow = true;
scene.add(trunks);

// Each InstancedMesh has exactly the number of populated instances; no
// uninitialized identity matrices create stray trees at world origin.
crownGroups.forEach((matrices, layer) => {
  const mesh = new THREE.InstancedMesh(crownGeo, leafMats[layer], matrices.length);
  matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
});

const water = new THREE.Mesh(
  new THREE.PlaneGeometry(1500, 600),
  new THREE.MeshStandardMaterial({ color: 0x377e9c, metalness: 0.12, roughness: 0.24 })
);
water.rotation.x = -Math.PI / 2;
water.position.set(310, -0.85, 40);
scene.add(water);

const car = new THREE.Group();
const body = new THREE.Mesh(
  new THREE.BoxGeometry(2.1, 0.72, 4.5),
  new THREE.MeshPhysicalMaterial({
    color: 0xb92727, metalness: 0.72, roughness: 0.22,
    clearcoat: 1, clearcoatRoughness: 0.12
  })
);
body.position.y = 0.9;
body.castShadow = true;
car.add(body);
const cabin = new THREE.Mesh(
  new THREE.BoxGeometry(1.65, 0.72, 2.1),
  new THREE.MeshPhysicalMaterial({
    color: 0x172a36, metalness: 0.25, roughness: 0.12,
    transparent: true, opacity: 0.92
  })
);
cabin.position.set(0, 1.58, -0.25);
cabin.castShadow = true;
car.add(cabin);
const wheelGeo = new THREE.CylinderGeometry(0.43, 0.43, 0.24, 20);
const wheelMat = new THREE.MeshStandardMaterial({ color: 0x151719, roughness: 0.82 });
for (const x of [-1.05, 1.05]) {
  for (const z of [-1.45, 1.45]) {
    const wheel = new THREE.Mesh(wheelGeo, wheelMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(x, 0.42, z);
    wheel.castShadow = true;
    car.add(wheel);
  }
}
car.position.set(0, -0.7, 0);
scene.add(car);

const clock = new THREE.Clock();
let elapsed = 0;
let frameCount = 0;
let lastMetricsAt = performance.now();
let lastFrameAt = 0;
const frameTimes = [];
const follow = new THREE.Vector3();

function animate() {
  const now = performance.now();
  if (lastFrameAt) {
    frameTimes.push(now - lastFrameAt);
    if (frameTimes.length > 120) frameTimes.shift();
  }
  lastFrameAt = now;
  frameCount++;

  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;
  const idx = Math.floor((elapsed * 7) % 250);
  const p = roadPoints[idx];
  const q = roadPoints[Math.min(259, idx + 1)];
  car.position.x = p.x;
  car.position.z = p.z;
  car.rotation.y = Math.atan2(q.x - p.x, q.z - p.z);

  const target = new THREE.Vector3(p.x, 7, p.z + 18);
  follow.lerp(target, 1 - Math.exp(-dt * 2.4));
  camera.position.copy(follow);
  camera.lookAt(p.x, 1, p.z - 14);

  renderer.render(scene, camera);

  // Report a rolling frame-time/FPS window and scene complexity. Ignore the
  // first two seconds so shader compilation and initial uploads don't skew it.
  if (now - lastMetricsAt >= 500) {
    const elapsedMs = now - lastMetricsAt;
    if (elapsed > 2 && frameTimes.length) {
      const avgFrameMs = frameTimes.reduce((sum, value) => sum + value, 0) / frameTimes.length;
      const fps = 1000 / avgFrameMs;
      const info = renderer.info;
      const backend = renderer.backend?.isWebGPUBackend ? 'WebGPU' : 'WebGL 2';
      metrics.textContent =
        `${backend} · ${fps.toFixed(1)} FPS · ${avgFrameMs.toFixed(1)} ms/frame · ` +
        `${info.render.calls} draw calls · ${info.render.triangles.toLocaleString()} triangles · ` +
        `${info.memory.geometries} geometries`;
    }
    frameCount = 0;
    lastMetricsAt = now;
  }
}

window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
  renderer.setSize(innerWidth, innerHeight);
});

try {
  await renderer.init();
  const webgpu = !!renderer.backend?.isWebGPUBackend;
  state.textContent =
    (webgpu ? 'Native WebGPU backend' : 'WebGL 2 fallback backend') +
    ' · Three.js r' + THREE.REVISION +
    ' · ' + (forceWebGL ? 'forced WebGL comparison' : 'automatic backend selection');
  renderer.setAnimationLoop(animate);
} catch (error) {
  console.error('[SlowRoads WebGPU lab]', error);
  state.innerHTML = '<span id="error">Renderer initialization failed: ' +
    String(error?.message || error) + '</span>';
}
