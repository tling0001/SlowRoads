// Experimental Babylon.js backend. Mirrors the live game scene, not the renderer lab.
// Three.js remains the simulation/scene authoring API; Babylon owns the canvas.
export async function createBabylonRenderer(canvas, THREE, options = {}) {
  if (!window.BABYLON) {
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/babylonjs@latest/babylon.js';
      script.onload = resolve;
      script.onerror = () => reject(new Error('Could not load Babylon.js'));
      document.head.appendChild(script);
    });
  }
  const B = window.BABYLON;
  // Keep Babylon on its working WebGL path by default. WebGPU is experimental
  // and requires a fresh canvas if initialization fails.
  let engine;
  let backend = 'webgl';
  const useWebGPU = !options.forceWebGL && new URLSearchParams(location.search).get('babylonBackend') === 'webgpu';
  if (useWebGPU && B.WebGPUEngine && await B.WebGPUEngine.IsSupportedAsync) {
    try {
      engine = new B.WebGPUEngine(canvas, { antialias: true, stencil: true });
      await engine.initAsync();
      backend = 'webgpu';
    } catch (error) {
      try { engine?.dispose(); } catch (_) {}
      // The bootstrap replaces the canvas before initializing WebGL.
      throw new Error('Babylon WebGPU initialization failed: ' + String(error));
    }
  }
  if (!engine) engine = new B.Engine(canvas, true, { preserveDrawingBuffer: false, stencil: true });
  const scene = new B.Scene(engine);
  scene.useRightHandedSystem = true;
  const camera = new B.FreeCamera('game-camera', B.Vector3.Zero(), scene);
  camera.rotationQuaternion = B.Quaternion.Identity();
  scene.activeCamera = camera;
  const ambient = new B.HemisphericLight('ambient', new B.Vector3(0, 1, 0), scene);
  ambient.intensity = 1.12;
  const sun = new B.DirectionalLight('sun', new B.Vector3(0, -1, 0), scene);
  sun.intensity = 1.08;
  sun.position.set(-40, 90, -35);
  const shadows = new B.ShadowGenerator(2048, sun);
  shadows.useBlurExponentialShadowMap = true;
  shadows.blurKernel = 16;
  shadows.bias = 0.0005;
  shadows.normalBias = 0.02;
  const geometryCache = new WeakMap();
  const materialCache = new WeakMap();
  const shadowCasters = new WeakSet();
  const textureCache = new WeakMap();
  const objects = new Map();
  let frame = 0;
  const matrix = B.Matrix.Identity();
  scene.clearColor = new B.Color4(0.64, 0.81, 0.94, 1);
  scene.ambientColor = new B.Color3(0.34, 0.34, 0.34);
  const color = (c, fallback = 1) => c ? new B.Color3(c.r, c.g, c.b) : new B.Color3(fallback, fallback, fallback);
  function geometry(g) {
    let entry = geometryCache.get(g);
    const currentPosition = g.getAttribute('position');
    if (entry && currentPosition && entry.version === currentPosition.version && entry.count === currentPosition.count) return entry;
    if (entry) { entry.source.dispose(); geometryCache.delete(g); }
    const p = g.getAttribute('position');
    if (!p) return null;
    const data = new B.VertexData();
    data.positions = Array.from(p.array);
    const n = g.getAttribute('normal');
    if (n) data.normals = Array.from(n.array);
    const uv = g.getAttribute('uv');
    if (uv) data.uvs = Array.from(uv.array);
    const col = g.getAttribute('color');
    if (col && col.itemSize === 3) {
      data.colors = [];
      for (let i = 0; i < col.count; i++) data.colors.push(col.getX(i), col.getY(i), col.getZ(i), 1);
    }
    data.indices = g.index ? Array.from(g.index.array) : Array.from({length:p.count}, (_, i) => i);
    const source = new B.Mesh('geometry', scene);
    data.applyToMesh(source, true);
    if (!n) { const normals = []; B.VertexData.ComputeNormals(data.positions, data.indices, normals); source.setVerticesData(B.VertexBuffer.NormalKind, normals); }
    source.setEnabled(false);
    entry = {source, version:p.version, count:p.count};
    geometryCache.set(g, entry);
    return entry;
  }
  // Translate ordinary image-backed Three textures. Shader materials and custom
  // render targets need dedicated Babylon implementations.
  function texture(t) {
    if (!t || !t.image || t.isRenderTargetTexture) return null;
    const image = t.image;
    const width = image.width || image.videoWidth;
    const height = image.height || image.videoHeight;
    if (!width || !height) return null;
    let entry = textureCache.get(t);
    if (!entry || entry.width !== width || entry.height !== height) {
      entry?.texture.dispose();
      const tex = new B.DynamicTexture('game-texture', {width, height}, scene, true);
      entry = {texture:tex, width, height, version:-1};
      textureCache.set(t, entry);
    }
    if (entry.version !== t.version) {
      const ctx = entry.texture.getContext();
      try {
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(image, 0, 0, width, height);
        entry.texture.update(t.flipY !== false);
        entry.version = t.version;
      } catch (error) {
        console.warn('Unable to copy Babylon texture', error);
        return null;
      }
    }
    return entry.texture;
  }
  function material(m) {
    if (!m) return null;
    let out = materialCache.get(m);
    if (!out) {
      out = new B.StandardMaterial('game-material', scene);
      out.specularColor = B.Color3.Black();
      materialCache.set(m, out);
    }
    const shaderUniforms = m.uniforms || {};
    const shaderFallback = m.isShaderMaterial || m.isRawShaderMaterial;
    const baseColor = m.color || shaderUniforms.horizon?.value || shaderUniforms.color?.value;
    if (baseColor) out.diffuseColor = color(baseColor);
    // Approximate custom Three shader materials until each effect has a native Babylon implementation.
    // Preserve their visible geometry instead of silently dropping the entire object.
    if (shaderFallback) {
      out.disableLighting = true;
      out.emissiveColor = shaderUniforms.top?.value && shaderUniforms.horizon?.value
        ? B.Color3.White()
        : color(shaderUniforms.horizon?.value || shaderUniforms.color?.value || m.color, 0.72);
      out.diffuseColor = B.Color3.White();
    } else if (m.isMeshBasicMaterial) {
      out.emissiveColor = color(m.color);
      out.disableLighting = true;
    } else {
      out.disableLighting = false;
      if (m.emissive) out.emissiveColor = color(m.emissive).scale(m.emissiveIntensity ?? 1);
    }
    out.diffuseTexture = texture(m.map);
    out.opacityTexture = texture(m.alphaMap);
    out.bumpTexture = texture(m.normalMap || m.bumpMap);
    out.emissiveTexture = texture(m.emissiveMap);
    out.metallicTexture = texture(m.metalnessMap);
    out.useAlphaFromDiffuseTexture = !!m.transparent && !!out.diffuseTexture;
    out.alpha = m.opacity ?? 1;
    out.backFaceCulling = m.side !== THREE.DoubleSide;
    out.sideOrientation = m.side === THREE.BackSide ? B.Material.ClockWiseSideOrientation : B.Material.CounterClockWiseSideOrientation;
    // Preserve shader fallbacks and unlit/basic materials; do not overwrite the
    // decisions made above for custom sky and shader-backed surfaces.
    if (!shaderFallback) out.disableLighting = !!m.isMeshBasicMaterial;
    const roughness = Math.max(0.04, Math.min(1, m.roughness ?? 0.72));
    const metalness = Math.max(0, Math.min(1, m.metalness ?? 0));
    out.specularColor = new B.Color3(0.12 + metalness * 0.58, 0.12 + metalness * 0.58, 0.12 + metalness * 0.58);
    out.specularPower = 2 + Math.pow(1 - roughness, 2) * 126;
    out.roughness = roughness;
    out.metallic = metalness;
    out.alphaCutOff = m.alphaTest || 0;
    out.transparencyMode = m.transparent ? B.Material.MATERIAL_ALPHABLEND : B.Material.MATERIAL_OPAQUE;
    return out;
  }
  function syncObject(o) {
    // Shader-only sky and post-processing are not translated yet.
    if (!o.isMesh || !o.geometry || !o.material || Array.isArray(o.material)) return;
    const g = geometry(o.geometry);
    if (!g) return;
    let item = objects.get(o);
    if (!item || item.geometry !== g) {
      if (item) item.mesh.dispose();
      const mesh = g.source.clone('game-mesh', null, true);
      mesh.setEnabled(true);
      item = {mesh, geometry:g, seen:frame};
      objects.set(o, item);
    }
    item.seen = frame;
    const mesh = item.mesh;
    mesh.material = material(o.material);
    const shaderUniforms = o.material.uniforms || {};
    if (shaderUniforms.top?.value && shaderUniforms.horizon?.value && o.geometry.getAttribute('position')) {
      // Native Babylon approximation of the game's animated sky shader:
      // bake its horizon-to-zenith gradient and sun glow into per-vertex colors.
      const positions = o.geometry.getAttribute('position');
      const top = shaderUniforms.top.value, horizon = shaderUniforms.horizon.value;
      const sunDir = shaderUniforms.sunDir?.value;
      const sunCol = shaderUniforms.sunCol?.value;
      const sunVis = shaderUniforms.sunVis?.value ?? 0;
      const colors = new Float32Array(positions.count * 4);
      for (let i = 0; i < positions.count; i++) {
        const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
        const len = Math.hypot(x, y, z) || 1;
        const h = Math.max(0, y / len);
        const blend = Math.pow(h, 0.5);
        let r = horizon.r + (top.r - horizon.r) * blend;
        let g = horizon.g + (top.g - horizon.g) * blend;
        let b = horizon.b + (top.b - horizon.b) * blend;
        if (sunDir && sunCol) {
          const dot = Math.max(0, (x * sunDir.x + y * sunDir.y + z * sunDir.z) / len);
          const glow = Math.pow(dot, 8) * 0.16 + Math.pow(dot, 64) * 0.35 +
            (dot > 0.9994 ? 1.6 : 0);
          r += sunCol.r * sunVis * glow;
          g += sunCol.g * sunVis * glow;
          b += sunCol.b * sunVis * glow;
        }
        colors.set([r, g, b, 1], i * 4);
      }
      if (mesh.isVerticesDataPresent(B.VertexBuffer.ColorKind)) mesh.updateVerticesData(B.VertexBuffer.ColorKind, colors, false, false);
      else mesh.setVerticesData(B.VertexBuffer.ColorKind, colors, true, 4);
      mesh.useVertexColors = true;
      mesh.material.useVertexColors = true;
      mesh.material.disableLighting = true;
    } else {
      mesh.useVertexColors = !!o.material.vertexColors || !!o.geometry.getAttribute('color');
    }
    mesh.isVisible = o.material.visible !== false && o.visible !== false;
    mesh.visibility = o.visible ? 1 : 0;
    mesh.receiveShadows = true;
    mesh.isPickable = false;
    if (o.castShadow && !shadowCasters.has(mesh)) {
      shadows.addShadowCaster(mesh, true);
      shadowCasters.add(mesh);
    }
    // Keep geometry vertex colors (including the generated sky gradient) enabled.
    // Babylon and Three both use column-major arrays in right-handed mode.
    B.Matrix.FromArrayToRef(o.matrixWorld.elements, 0, matrix);
    mesh.freezeWorldMatrix(matrix.clone());
    if (o.isInstancedMesh) {
      // Reuse a single mesh and GPU thin instances for repeated scenery.
      const count = o.count;
      if (count > 0) {
        const buf = new Float32Array(count * 16);
        for (let i = 0; i < count; i++) {
          const local = B.Matrix.Identity();
          B.Matrix.FromArrayToRef(o.instanceMatrix.array, i * 16, local);
          local.multiplyToRef(matrix, local);
          local.copyToArray(buf, i * 16);
        }
        mesh.unfreezeWorldMatrix();
        mesh.freezeWorldMatrix(B.Matrix.Identity());
        mesh.thinInstanceSetBuffer('matrix', buf, 16, true);
      } else mesh.isVisible = false;
    }
  }
  const renderer = {
    domElement: canvas,
    backend,
    shadowMap: {enabled:false, autoUpdate:false},
    capabilities: {isWebGL2:backend === 'webgl' && engine.webGLVersion === 2, getMaxAnisotropy:()=>engine.getCaps().maxAnisotropy || 1},
    setPixelRatio(r) { engine.setHardwareScalingLevel(1 / Math.max(0.5, r)); },
    setSize(w,h) { canvas.style.width=w+'px'; canvas.style.height=h+'px'; engine.resize(); },
    render(world, view) {
      frame++;
      world.updateMatrixWorld(true);
      view.updateMatrixWorld(true);
      camera.position.set(view.position.x, view.position.y, view.position.z);
      camera.upVector.set(0, 1, 0);
      camera.rotationQuaternion.copyFromFloats(view.quaternion.x, view.quaternion.y, view.quaternion.z, view.quaternion.w);
      camera.fov = view.fov * Math.PI / 180;
      camera.minZ = view.near;
      camera.maxZ = view.far;
      if (world.background?.isColor) {
        const c = world.background;
        scene.clearColor = new B.Color4(c.r,c.g,c.b,1);
      }
      if (world.fog) {
        scene.fogMode = world.fog.isFogExp2 ? B.Scene.FOGMODE_EXP2 : B.Scene.FOGMODE_LINEAR;
        scene.fogDensity = world.fog.density || 0;
        scene.fogStart = world.fog.near ?? 0;
        scene.fogEnd = world.fog.far ?? view.far;
        scene.fogColor = color(world.fog.color);
      } else scene.fogMode = B.Scene.FOGMODE_NONE;
      world.traverseVisible(o => {
        if (o.isHemisphereLight) {
          ambient.diffuse = color(o.color); ambient.groundColor = color(o.groundColor);
          ambient.intensity = o.intensity * 1.14;
        } else if (o.isDirectionalLight) {
          const p=o.position, t=o.target.position;
          sun.direction.set(t.x-p.x,t.y-p.y,t.z-p.z);
          sun.diffuse=color(o.color); sun.intensity=o.intensity;
        } else syncObject(o);
      });
      for (const [o,item] of objects) {
        if (item.seen !== frame) { item.mesh.dispose(); objects.delete(o); }
      }
      scene.render();
    },
    dispose() { scene.dispose(); engine.dispose(); }
  };
  return renderer;
}
