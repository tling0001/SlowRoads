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
  // PBR metal surfaces need an environment to reflect. Without one, vehicle
  // paint, wheels and chrome become nearly black even when direct lights work.
  // Use Babylon's small prefiltered studio environment; keep it invisible as a
  // background so the game's own sky remains authoritative.
  try {
    scene.environmentTexture = B.CubeTexture.CreateFromPrefilteredData(
      'https://assets.babylonjs.com/environments/environmentSpecular.env', scene
    );
    scene.environmentIntensity = 0.9;
  let nightBlend = 0;
  } catch (error) {
    console.warn('[SlowRoads Babylon] Reflection environment unavailable:', error);
  }
  const camera = new B.FreeCamera('game-camera', B.Vector3.Zero(), scene);
  camera.rotationQuaternion = B.Quaternion.Identity();
  scene.activeCamera = camera;
  const ambient = new B.HemisphericLight('ambient', new B.Vector3(0, 1, 0), scene);
  ambient.intensity = 1.24;
  const sun = new B.DirectionalLight('sun', new B.Vector3(0, -1, 0), scene);
  sun.intensity = 1.08;
  sun.position.set(-40, 90, -35);
  const shadows = new B.ShadowGenerator(2048, sun);
  shadows.useBlurExponentialShadowMap = true;
  shadows.blurKernel = 16;
  shadows.bias = 0.0005;
  shadows.normalBias = 0.02;
  // Native Babylon post stack: soft bloom and FXAA are enabled on both backends.
  let postPipeline = null;
  let ssrPipeline = null;
  try {
    if (B.DefaultRenderingPipeline) {
      postPipeline = new B.DefaultRenderingPipeline('slowroads-post', true, scene, [camera]);
      postPipeline.fxaaEnabled = true;
      postPipeline.samples = 4;
      postPipeline.bloomEnabled = true;
      postPipeline.bloomThreshold = 0.92;
      postPipeline.bloomWeight = 0.16;
      postPipeline.bloomKernel = 64;
      postPipeline.bloomScale = 0.5;
      postPipeline.imageProcessingEnabled = true;
      postPipeline.imageProcessing.exposure = 1.12;
      postPipeline.imageProcessing.contrast = 1.1;
      postPipeline.imageProcessing.toneMappingEnabled = true;
    }
  } catch (error) {
    console.warn('[SlowRoads Babylon] Native post-processing unavailable:', error);
    postPipeline = null;
  }
  // Screen-space reflections bring wet asphalt and metallic vehicle paint closer
  // to the WebGL/WebGPU look. This is optional on devices without SSR support.
  try {
    if (B.SSRRenderingPipeline && (backend === 'webgpu' || engine.webGLVersion >= 2)) {
      ssrPipeline = new B.SSRRenderingPipeline('slowroads-ssr', scene, [camera], false);
      ssrPipeline.isEnabled = true;
      ssrPipeline.reflectivityThreshold = 0.045;
      ssrPipeline.maxDistance = 140;
      ssrPipeline.maxSteps = 64;
      ssrPipeline.step = 2;
      ssrPipeline.blurDispersionStrength = 0.025;
      ssrPipeline.blurQuality = 2;
      ssrPipeline.attenuateScreenBorders = true;
    }
  } catch (error) {
    console.warn('[SlowRoads Babylon] SSR unavailable; continuing without reflections:', error);
    ssrPipeline = null;
  }
  const geometryCache = new WeakMap();
  const materialCache = new WeakMap();
  const shadowCasters = new WeakSet();
  const shadowMeshes = [];
  let shadowsEnabled = true;
  const textureCache = new WeakMap();
  const objects = new Map();
  const dynamicLights = new WeakMap();
  const dynamicLightEntries = new Set();
  const lightPosition = new THREE.Vector3();
  const lightTarget = new THREE.Vector3();
  let frame = 0;
  const matrix = B.Matrix.Identity();

  // The game uses per-vehicle spotlights for headlights. Mirror Three point
  // and spot lights too; previously only hemisphere and directional lights
  // were bridged, so the car's lamps existed in the scene but emitted no light.
  function syncDynamicLight(o) {
    let entry = dynamicLights.get(o);
    if (!entry) {
      let light;
      if (o.isSpotLight) {
        light = new B.SpotLight('game-spot-light', B.Vector3.Zero(),
          new B.Vector3(0, -1, 0), Math.max(0.02, o.angle * 2), 8, scene);
      } else if (o.isPointLight) {
        light = new B.PointLight('game-point-light', B.Vector3.Zero(), scene);
      } else return;
      entry = {light, seen:frame};
      dynamicLights.set(o, entry);
      dynamicLightEntries.add(entry);
    }
    const light = entry.light;
    o.getWorldPosition(lightPosition);
    light.position.set(lightPosition.x, lightPosition.y, lightPosition.z);
    if (o.isSpotLight) {
      if (o.target) o.target.getWorldPosition(lightTarget);
      else lightTarget.copy(lightPosition).add(new THREE.Vector3(0, -1, 0));
      light.direction.set(
        lightTarget.x - lightPosition.x,
        lightTarget.y - lightPosition.y,
        lightTarget.z - lightPosition.z
      ).normalize();
      light.angle = Math.max(0.02, Math.min(Math.PI, o.angle * 2));
      light.exponent = Math.max(1, 1 + (1 - (o.penumbra || 0)) * 8);
    }
    light.diffuse = color(o.color);
    light.specular = color(o.color);
    // Local lights should carry a little farther in dark scenes, matching the
    // game's visible headlamp beams without changing their daytime behavior.
    light.intensity = o.intensity * (1 + nightBlend * 0.28);
    light.range = (o.distance > 0 ? o.distance : 1000) * (1 + nightBlend * 0.12);
    light.setEnabled(o.visible !== false && o.intensity > 0);
    entry.seen = frame;
  }
  scene.clearColor = new B.Color4(0.64, 0.81, 0.94, 1);
  scene.ambientColor = new B.Color3(0.34, 0.34, 0.34);
  const color = (c, fallback = 1) => c ? new B.Color3(c.r, c.g, c.b) : new B.Color3(fallback, fallback, fallback);
  function geometry(g) {
    let entry = geometryCache.get(g);
    const currentPosition = g.getAttribute('position');
    const signature = [currentPosition?.version, currentPosition?.count,
      g.getAttribute('normal')?.version, g.getAttribute('uv')?.version,
      g.getAttribute('color')?.version, g.index?.version].join(':');
    if (entry && currentPosition && entry.signature === signature) return entry;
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
    if (col && (col.itemSize === 3 || col.itemSize === 4)) {
      data.colors = [];
      for (let i = 0; i < col.count; i++) {
        data.colors.push(col.getX(i), col.getY(i), col.getZ(i), col.itemSize === 4 ? col.getW(i) : 1);
      }
    }
    data.indices = g.index ? Array.from(g.index.array) : Array.from({length:p.count}, (_, i) => i);
    const source = new B.Mesh('geometry', scene);
    data.applyToMesh(source, true);
    if (!n) { const normals = []; B.VertexData.ComputeNormals(data.positions, data.indices, normals); source.setVerticesData(B.VertexBuffer.NormalKind, normals); }
    source.setEnabled(false);
    entry = {source, signature, count:p.count};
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
      tex.gammaSpace = t.colorSpace === THREE.SRGBColorSpace;
      tex.anisotropicFilteringLevel = Math.max(1, t.anisotropy || 1);
      tex.wrapU = t.wrapS === THREE.RepeatWrapping ? B.Texture.WRAP_ADDRESSMODE :
        t.wrapS === THREE.MirroredRepeatWrapping ? B.Texture.MIRROR_ADDRESSMODE : B.Texture.CLAMP_ADDRESSMODE;
      tex.wrapV = t.wrapT === THREE.RepeatWrapping ? B.Texture.WRAP_ADDRESSMODE :
        t.wrapT === THREE.MirroredRepeatWrapping ? B.Texture.MIRROR_ADDRESSMODE : B.Texture.CLAMP_ADDRESSMODE;
      tex.uScale = t.repeat?.x ?? 1; tex.vScale = t.repeat?.y ?? 1;
      tex.uOffset = t.offset?.x ?? 0; tex.vOffset = t.offset?.y ?? 0;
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
    if (Array.isArray(m)) {
      let multi = materialCache.get(m);
      if (!multi) {
        multi = new B.MultiMaterial('game-multi-material', scene);
        multi.subMaterials = m.map(entry => material(entry));
        materialCache.set(m, multi);
      }
      return multi;
    }
    let out = materialCache.get(m);
    if (!out) {
      out = (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) && B.PBRMaterial
        ? new B.PBRMaterial('game-pbr-material', scene)
        : new B.StandardMaterial('game-material', scene);
      if (out instanceof B.StandardMaterial) out.specularColor = B.Color3.Black();
      materialCache.set(m, out);
    }
    const shaderUniforms = m.uniforms || {};
    const shaderFallback = m.isShaderMaterial || m.isRawShaderMaterial;
    const baseColor = m.color || shaderUniforms.horizon?.value || shaderUniforms.color?.value;
    if (baseColor) {
      out.diffuseColor = color(baseColor);
      if (out.albedoColor) out.albedoColor = color(baseColor);
    }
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
    // Vertex colors are controlled by the material in Babylon, not by the mesh.
    // This restores the colored caps/bodies of the procedural roadside posts.
    out.useVertexColors = !!m.vertexColors;
    out.diffuseTexture = texture(m.map);
    if (out.albedoTexture !== undefined) out.albedoTexture = texture(m.map);
    out.opacityTexture = texture(m.alphaMap);
    out.bumpTexture = texture(m.normalMap || m.bumpMap);
    if (out.bumpTexture && m.normalScale) {
      out.bumpTexture.level = Math.max(Math.abs(m.normalScale.x), Math.abs(m.normalScale.y));
    }
    out.emissiveTexture = texture(m.emissiveMap);
    out.metallicTexture = texture(m.metalnessMap);
    if ('microSurfaceTexture' in out) out.microSurfaceTexture = texture(m.roughnessMap);
    if (out.clearCoat && m.clearcoatMap) out.clearCoat.texture = texture(m.clearcoatMap);
    out.useAlphaFromDiffuseTexture = !!m.transparent && !!out.diffuseTexture;
    if ('useAlphaFromAlbedoTexture' in out) out.useAlphaFromAlbedoTexture = !!m.transparent && !!out.albedoTexture;
    out.alpha = m.opacity ?? 1;
    out.fogEnabled = m.fog !== false;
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
    if (m.clearcoat > 0 && out.clearCoat) {
      out.clearCoat.isEnabled = true;
      out.clearCoat.intensity = m.clearcoat;
      out.clearCoat.roughness = m.clearcoatRoughness ?? 0.1;
    }
    out.alphaCutOff = m.alphaTest || 0;
    out.wireframe = !!m.wireframe;
    out.backFaceCulling = m.side !== THREE.DoubleSide;
    out.twoSidedLighting = m.side === THREE.DoubleSide;
    out.transparencyMode = m.transparent ? B.Material.MATERIAL_ALPHABLEND : B.Material.MATERIAL_OPAQUE;
    return out;
  }
  function syncSprite(o) {
    let item = objects.get(o);
    if (!item || item.kind !== 'sprite') {
      item?.mesh.dispose();
      const mesh = B.MeshBuilder.CreatePlane('game-sprite', {size:1}, scene);
      const mat = new B.StandardMaterial('game-sprite-material', scene);
      mat.disableLighting = true;
      mat.backFaceCulling = false;
      mesh.material = mat;
      mesh.billboardMode = B.Mesh.BILLBOARDMODE_ALL;
      mesh.isPickable = false;
      item = {mesh, kind:'sprite', seen:frame};
      objects.set(o, item);
    }
    const mesh = item.mesh, mat = mesh.material;
    const m = o.material;
    const map = texture(m.map);
    mat.diffuseTexture = map;
    mat.opacityTexture = map && m.transparent ? map : null;
    mat.emissiveTexture = map;
    mat.diffuseColor = color(m.color);
    mat.emissiveColor = color(m.color);
    mat.alpha = (m.opacity ?? 1) * (map ? 1 : 1);
    mat.useAlphaFromDiffuseTexture = !!m.transparent;
    mat.transparencyMode = m.transparent ? B.Material.MATERIAL_ALPHABLEND : B.Material.MATERIAL_OPAQUE;
    mat.disableDepthWrite = m.depthWrite === false;
    mat.fogEnabled = m.fog !== false;
    mesh.position.set(o.matrixWorld.elements[12], o.matrixWorld.elements[13], o.matrixWorld.elements[14]);
    const scale = new B.Vector3(), rotation = new B.Quaternion(), position = new B.Vector3();
    B.Matrix.FromArray(o.matrixWorld.elements).decompose(scale, rotation, position);
    mesh.scaling.set(scale.x, scale.y, 1);
    mesh.isVisible = o.visible !== false && m.visible !== false;
    mesh.alphaIndex = o.renderOrder || 0;
    item.seen = frame;
  }
  function syncPoints(o) {
    const g = geometry(o.geometry);
    if (!g) return;
    let item = objects.get(o);
    if (!item || item.geometry !== g) {
      item?.mesh.dispose();
      const mesh = g.source.clone('game-points', null, true);
      mesh.setEnabled(true);
      mesh.material = new B.StandardMaterial('game-points-material', scene);
      mesh.material.disableLighting = true;
      mesh.material.pointsCloud = true;
      mesh.material.pointSize = Math.max(1, o.material.size || 1);
      mesh.material.diffuseColor = color(o.material.color);
      mesh.material.emissiveColor = color(o.material.color);
      mesh.material.alpha = o.material.opacity ?? 1;
      mesh.material.disableDepthWrite = o.material.depthWrite === false;
      mesh.material.fogEnabled = o.material.fog !== false;
      mesh.isPickable = false;
      item = {mesh, geometry:g, kind:'points', seen:frame};
      objects.set(o, item);
    }
    item.seen = frame;
    item.mesh.material.pointSize = Math.max(1, o.material.size || 1);
    item.mesh.material.alpha = o.material.opacity ?? 1;
    item.mesh.isVisible = o.visible !== false && o.material.visible !== false;
    item.mesh.alphaIndex = o.renderOrder || 0;
    B.Matrix.FromArrayToRef(o.matrixWorld.elements, 0, matrix);
    item.mesh.freezeWorldMatrix(matrix.clone());
  }
  function syncLines(o) {
    const p = o.geometry?.getAttribute('position');
    if (!p) return;
    const draw = o.geometry.drawRange || {start:0,count:Infinity};
    const start = Math.max(0, draw.start || 0);
    const end = Math.min(p.count, Number.isFinite(draw.count) ? start + draw.count : p.count);
    const points = [];
    for (let i = start; i < end; i++) points.push(new B.Vector3(p.getX(i), p.getY(i), p.getZ(i)));
    const paths = [];
    if (o.isLineSegments) {
      for (let i = 0; i + 1 < points.length; i += 2) paths.push([points[i], points[i + 1]]);
    } else if (points.length > 1) paths.push(points);
    let item = objects.get(o);
    if (!paths.length) {
      if (item) item.mesh.isVisible = false;
      return;
    }
    if (!item || item.kind !== 'lines' || item.count !== paths.length || item.pathLengths !== paths.map(x=>x.length).join(',')) {
      item?.mesh.dispose();
      const mesh = B.MeshBuilder.CreateLineSystem('game-lines', {lines:paths, updatable:true, useVertexAlpha:true}, scene);
      item = {mesh, kind:'lines', count:paths.length, pathLengths:paths.map(x=>x.length).join(','), seen:frame};
      objects.set(o, item);
    } else {
      B.MeshBuilder.CreateLineSystem('game-lines-update', {lines:paths, instance:item.mesh, useVertexAlpha:true}, scene);
    }
    item.seen = frame;
    item.mesh.color = color(o.material.color);
    item.mesh.alpha = o.material.opacity ?? 1;
    item.mesh.alphaIndex = o.renderOrder || 0;
    item.mesh.isVisible = o.visible !== false && o.material.visible !== false;
    B.Matrix.FromArrayToRef(o.matrixWorld.elements, 0, matrix);
    item.mesh.freezeWorldMatrix(matrix.clone());
  }
  function syncObject(o) {
    if (o.isSprite) { syncSprite(o); return; }
    if (o.isPoints) { syncPoints(o); return; }
    if (o.isLine || o.isLineSegments) { syncLines(o); return; }
    // Shader-only post-processing is implemented by Babylon's native pipeline;
    // custom mesh shaders are represented by the material and sky fallbacks below.
    if (!o.isMesh || !o.geometry || !o.material) return;
    const g = geometry(o.geometry);
    if (!g) return;
    let item = objects.get(o);
    if (!item || item.geometry !== g) {
      if (item) item.mesh.dispose();
      const mesh = g.source.clone('game-mesh', null, true);
      mesh.setEnabled(true);
      if (Array.isArray(o.material) && o.geometry.groups?.length) {
        mesh.subMeshes = [];
        for (const group of o.geometry.groups) {
          new B.SubMesh(group.materialIndex, 0, o.geometry.getAttribute('position').count,
            group.start, group.count, mesh);
        }
      }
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
    mesh.alphaIndex = o.renderOrder || 0;
    mesh.alwaysSelectAsActiveMesh = !o.frustumCulled;
    mesh.material.useVertexColors = !!o.material.vertexColors || !!o.geometry.getAttribute('color');
    mesh.visibility = o.visible ? 1 : 0;
    mesh.receiveShadows = true;
    mesh.isPickable = false;
    if (o.castShadow && !shadowCasters.has(mesh)) {
      shadows.addShadowCaster(mesh, true);
      shadowCasters.add(mesh);
      shadowMeshes.push(mesh);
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
        mesh.thinInstanceCount = count;
        // Thin-instance bounds must include the full roadside row, not only
        // the source post's origin-centred geometry bounds.
        mesh.thinInstanceRefreshBoundingInfo(true);
        mesh.alwaysSelectAsActiveMesh = true;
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
          // Babylon's PBR response is darker than the Three.js reference at
          // twilight/night. Add a soft blue ambient floor without flattening day.
          nightBlend = Math.max(0, Math.min(1, (0.52 - o.intensity) / 0.24));
          ambient.intensity = Math.max(o.intensity * 1.28, 0.54 + nightBlend * 0.16);
          ambient.groundColor = B.Color3.Lerp(ambient.groundColor,
            new B.Color3(0.105, 0.13, 0.2), nightBlend * 0.55);
          scene.environmentIntensity = 0.9 + nightBlend * 0.22;
        } else if (o.isDirectionalLight) {
          const p=o.position, t=o.target.position;
          sun.direction.set(t.x-p.x,t.y-p.y,t.z-p.z);
          sun.diffuse=color(o.color); sun.intensity=o.intensity * 1.08; shadowsEnabled = !!o.castShadow;
        } else if (o.isSpotLight || o.isPointLight) {
          syncDynamicLight(o);
        } else syncObject(o);
      });
      for (const entry of dynamicLightEntries) {
        if (entry.seen !== frame) entry.light.setEnabled(false);
      }
      if (postPipeline?.imageProcessing) {
        postPipeline.imageProcessing.exposure = 1.12 + nightBlend * 0.24;
        postPipeline.imageProcessing.contrast = 1.1 - nightBlend * 0.045;
      }
      if (postPipeline?.bloomEnabled) {
        postPipeline.bloomWeight = 0.16 + nightBlend * 0.07;
      }
      for (const [o,item] of objects) {
        if (item.seen !== frame) { item.mesh.dispose(); objects.delete(o); }
      }
      const shadowMap = shadows.getShadowMap();
      if (shadowMap) shadowMap.renderList = shadowsEnabled ? shadowMeshes.filter(mesh => !mesh.isDisposed()) : [];
      scene.render();
    },
    dispose() { scene.dispose(); engine.dispose(); }
  };
  return renderer;
}
