export function createSlowRoadsTSL(THREE, TSL, bloom, ssr, smaa) {
  const clamp01 = (node) => TSL.clamp(node, 0, 1);
  const hash2 = (p) => TSL.fract(TSL.sin(TSL.dot(p, TSL.vec2(127.1, 311.7))).mul(43758.5453));
  function valueNoise(p) {
    const i = TSL.floor(p);
    const f = TSL.fract(p);
    const u = f.mul(f).mul(TSL.float(3).sub(f.mul(2)));
    const a = hash2(i);
    const b = hash2(i.add(TSL.vec2(1, 0)));
    const c = hash2(i.add(TSL.vec2(0, 1)));
    const d = hash2(i.add(TSL.vec2(1, 1)));
    return TSL.mix(TSL.mix(a, b, u.x), TSL.mix(c, d, u.x), u.y);
  }
  function fbm(p) {
    return valueNoise(p).mul(0.5)
      .add(valueNoise(p.mul(2.03).add(TSL.vec2(17.1, 9.2))).mul(0.25))
      .add(valueNoise(p.mul(4.11).add(TSL.vec2(5.7, 31.4))).mul(0.125))
      .add(valueNoise(p.mul(8.2).add(TSL.vec2(43.1, 7.8))).mul(0.0625));
  }

  const wet = TSL.uniform(0);
  const rain = TSL.uniform(0);
  const time = TSL.uniform(0);
  const world = TSL.positionWorld;
  const worldXZ = world.xz;
  const viewDistance = TSL.positionView.length();
  const baseColor = TSL.materialColor; // NodeMaterial applies vertexColors automatically.
  const night = TSL.uniform(0);
  const dayAmount = TSL.float(1).sub(TSL.smoothstep(0.12, 0.82, night));
  // Keep clear-weather daylight lively without flattening night and storm palettes.
  const dayBrightness = TSL.float(1.025).add(dayAmount.mul(0.20));
  const daySaturation = TSL.float(1.08).add(dayAmount.mul(0.48));
  const vividBase = (color) => {
    const luma = TSL.dot(color.rgb, TSL.vec3(0.2126, 0.7152, 0.0722));
    return TSL.mix(TSL.vec3(luma), color.rgb, daySaturation).mul(dayBrightness);
  };

  const terrain = new THREE.MeshStandardNodeMaterial({
    vertexColors: true, side: THREE.DoubleSide, roughness: 0.96, metalness: 0
  });
  const terrainMacro = fbm(worldXZ.mul(0.035));
  const terrainMid = fbm(worldXZ.mul(0.34).add(TSL.vec2(world.y.mul(0.08))));
  const terrainFine = valueNoise(worldXZ.mul(5.5)).mul(0.55).add(valueNoise(worldXZ.mul(11)).mul(0.45));
  const terrainBlades = valueNoise(TSL.vec2(world.x.mul(18), world.z.mul(3.5))).mul(0.5)
    .add(valueNoise(TSL.vec2(world.x.mul(3.5), world.z.mul(18))).mul(0.5));
  const terrainFade = TSL.float(1).sub(TSL.smoothstep(25, 130, viewDistance));
  const terrainLuma = TSL.dot(baseColor.rgb, TSL.vec3(0.2126, 0.7152, 0.0722));
  const terrainTextureVisibility = TSL.float(1).sub(TSL.smoothstep(0.32, 0.76, terrainLuma));
  const terrainShade = TSL.float(0.80).add(terrainMacro.mul(0.40))
    .mul(TSL.float(0.90).add(terrainMid.mul(0.20)))
    .mul(TSL.float(1).add(terrainFine.sub(0.5).mul(0.11).mul(terrainFade).mul(terrainTextureVisibility))
      .add(terrainBlades.sub(0.5).mul(0.075).mul(terrainFade).mul(terrainTextureVisibility)));
  terrain.colorNode = vividBase(baseColor).mul(terrainShade).mul(TSL.float(1).sub(clamp01(wet).mul(0.22)));

  const waterTime = TSL.uniform(0);
  // Keep the proven unlit WebGPU water path: MeshPhysicalNodeMaterial caused
  // the coastal surface to disappear on some WebGPU backends. The explicit
  // vertex-color input keeps the sea visible while a night tint and animated
  // wave highlights let it follow the simulated sky/time of day.
  const water = new THREE.MeshBasicNodeMaterial({
    vertexColors: true, side: THREE.DoubleSide, fog: true, toneMapped: false
  });
  const coastDir = TSL.attribute('aCoastDir', 'vec2');
  const coastCoordinate = TSL.dot(world.xz, coastDir);
  const crossCoordinate = TSL.dot(world.xz, TSL.vec2(-coastDir.y, coastDir.x));
  const swellPhase = coastCoordinate.mul(0.075).add(waterTime.mul(0.62));
  const ripplePhase = coastCoordinate.mul(0.19).add(waterTime.mul(1.18))
    .add(crossCoordinate.mul(0.045));
  const crossSwell = crossCoordinate.mul(0.085).add(waterTime.mul(0.31));
  const waterWaveA = TSL.sin(swellPhase);
  const waterWaveB = TSL.sin(ripplePhase);
  const waterWaveC = TSL.sin(crossSwell);
  const waterHeight = waterWaveA.mul(0.16).add(waterWaveB.mul(0.045)).add(waterWaveC.mul(0.025));
  water.positionNode = TSL.positionLocal.add(TSL.vec3(0, waterHeight, 0));
  const waterVertexColor = TSL.attribute('color', 'vec3');
  const waveLight = TSL.pow(TSL.max(waterWaveA.mul(0.5).add(waterWaveB.mul(0.35)).add(0.15), 0), 5);
  const waveCrest = TSL.pow(TSL.max(waterWaveA.mul(0.5).add(0.5), 0), 16).mul(0.18)
    .add(TSL.pow(TSL.max(waterWaveB.mul(0.5).add(0.5), 0), 20).mul(0.09));
  const dayTint = TSL.vec3(1.0, 1.0, 1.0);
  const nightTint = TSL.vec3(0.34, 0.52, 0.72);
  const skyTint = TSL.mix(dayTint, nightTint, TSL.smoothstep(0.12, 0.82, night));
  const blueWater = waterVertexColor
    .mul(skyTint)
    .mul(TSL.float(0.88).add(waterWaveA.mul(0.08)).add(waterWaveC.mul(0.035)))
    .add(TSL.vec3(0.004, 0.012, 0.028))
    .add(TSL.vec3(0.018, 0.065, 0.105).mul(waveLight.mul(0.22)));
  water.colorNode = TSL.mix(blueWater, TSL.vec3(0.24, 0.48, 0.55), waveCrest);


  const decor = new THREE.MeshStandardNodeMaterial({
    vertexColors: true, side: THREE.DoubleSide, roughness: 0.92, metalness: 0
  });
  const decorFade = TSL.float(1).sub(TSL.smoothstep(30, 120, viewDistance));
  const leafNoise = valueNoise(worldXZ.mul(13).add(world.y.mul(7))).mul(0.55)
    .add(valueNoise(worldXZ.mul(37).sub(world.y.mul(17))).mul(0.45));
  decor.colorNode = vividBase(baseColor).mul(TSL.float(1).add(leafNoise.sub(0.5).mul(0.55).mul(decorFade)).sub(0.04))
    .mul(TSL.float(1).sub(clamp01(wet).mul(0.12)));

  const road = new THREE.MeshStandardNodeMaterial({
    vertexColors: true, side: THREE.DoubleSide, roughness: 0.9, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
  });
  const lateral = TSL.abs(TSL.attribute('aLat', 'float'));
  const trackA = TSL.exp(TSL.pow(lateral.sub(1.05).div(0.3), 2).mul(-1));
  const trackB = TSL.exp(TSL.pow(lateral.sub(2.55).div(0.3), 2).mul(-1));
  const centerPolish = TSL.exp(TSL.pow(lateral.sub(1.8).div(0.22), 2).mul(-1));
  const polish = clamp01(trackA.add(trackB).mul(0.8).add(centerPolish.mul(0.4)));
  const largeNoise = fbm(worldXZ.mul(0.18));
  const midNoise = fbm(worldXZ.mul(1.1));
  const fineNoise = valueNoise(worldXZ.mul(8));
  const grainNoise = hash2(TSL.floor(worldXZ.mul(22)));
  const roadLuma = TSL.dot(baseColor.rgb, TSL.vec3(0.2126, 0.7152, 0.0722));
  const roadTextureVisibility = TSL.float(1).sub(TSL.smoothstep(0.22, 0.7, roadLuma));
  const crackNoise = TSL.float(1).sub(TSL.smoothstep(0, 0.018, TSL.abs(fbm(worldXZ.mul(0.55).add(3.7)).sub(0.5))));
  const stain = TSL.smoothstep(0.6, 0.82, fbm(worldXZ.mul(0.8).add(TSL.vec2(3, 7))))
    .mul(TSL.float(0.35).add(polish.mul(0.65)));
  const patchCell = TSL.floor(worldXZ.mul(TSL.vec2(0.45, 0.22))).add(4);
  const patch = TSL.step(0.72, valueNoise(patchCell));
  const patchTone = hash2(patchCell.add(2));
  let asphalt = TSL.float(0.8).add(largeNoise.mul(0.36))
    .mul(TSL.float(0.94).add(midNoise.mul(0.12)))
    .mul(TSL.float(1).sub(polish.mul(0.12)).sub(centerPolish.mul(0.07)))
    .mul(TSL.float(1).add(patch.mul(patchTone.sub(0.55)).mul(0.3)))
    .mul(TSL.float(1).sub(crackNoise.mul(0.3).mul(TSL.smoothstep(0.3, 0.65, largeNoise))))
    .mul(TSL.float(1).sub(stain.mul(0.14)))
    .mul(TSL.float(1).add(grainNoise.sub(0.5).mul(0.018).mul(roadTextureVisibility))
      .add(fineNoise.sub(0.5).mul(0.028).mul(roadTextureVisibility)));
  const basinNoise = fbm(worldXZ.mul(0.45).add(TSL.vec2(5.2, 1.3)));
  const basin = TSL.smoothstep(0.52, 0.64, basinNoise.add(polish.mul(0.07)));
  const wetness = clamp01(wet);
  const wetMask = wetness.mul(TSL.float(0.35).add(basin.mul(0.65)));
  road.colorNode = vividBase(baseColor).mul(asphalt).mul(TSL.float(1).sub(wetMask.mul(0.3)));
  // Keep asphalt readable under weak WebGPU environment/direct lighting while preserving its lit response.
  road.emissiveNode = baseColor.mul(asphalt).mul(TSL.mix(TSL.float(0.08), TSL.float(0.006), TSL.smoothstep(0.12, 0.82, night)));
  road.roughnessNode = TSL.mix(
    TSL.float(0.92).sub(polish.mul(0.25)),
    TSL.mix(TSL.float(0.42), TSL.float(0.04), basin),
    TSL.smoothstep(0, 0.55, wetness)
  );
  road.metalnessNode = wetness.mul(basin).mul(0.08);
  const bumpCenter = fbm(worldXZ.mul(7));
  const bumpX = fbm(worldXZ.add(TSL.vec2(0.018, 0)).mul(7)).sub(bumpCenter);
  const bumpZ = fbm(worldXZ.add(TSL.vec2(0, 0.018)).mul(7)).sub(bumpCenter);
  const rainRipples = TSL.sin(world.x.mul(2.6).add(time.mul(4.2)))
    .mul(TSL.sin(world.z.mul(2.1).sub(time.mul(3.4))))
    .mul(rain).mul(basin).mul(0.035);
  const roadPerturbation = TSL.vec3(bumpX.mul(0.075).mul(roadTextureVisibility).add(rainRipples.mul(0.4)), 0,
    bumpZ.mul(0.075).mul(roadTextureVisibility).sub(rainRipples.mul(0.4)));
  // Use the geometry's stable normal on the road. The custom view-space perturbation
  // could invert/flatten the normal on some WebGPU backends and make asphalt render black.

  const line = new THREE.MeshStandardNodeMaterial({
    vertexColors: true, side: THREE.DoubleSide, roughness: 0.75, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4
  });
  const lineFade = TSL.float(1).sub(TSL.smoothstep(1.5, 6, viewDistance));
  const lineShade = TSL.float(0.82).add(valueNoise(worldXZ.mul(2.2)).mul(0.22))
    .mul(TSL.float(0.96).add(hash2(TSL.floor(worldXZ.mul(50))).mul(0.08).mul(lineFade)))
    .mul(TSL.float(1).sub(TSL.step(0.7, valueNoise(worldXZ.mul(6).add(2))).mul(0.22)));
  line.colorNode = vividBase(baseColor).mul(lineShade);
  line.roughnessNode = TSL.mix(TSL.float(0.75), TSL.float(0.3), wetness);

  function roundVehicleMaterial(material) {
    const nodeMaterial = material.isMeshPhysicalMaterial
      ? new THREE.MeshPhysicalNodeMaterial()
      : new THREE.MeshStandardNodeMaterial();
    nodeMaterial.copy(material);
    const box = TSL.attribute('aBox', 'vec4');
    const half = box.xyz;
    const radius = TSL.min(TSL.vec3(box.w), half);
    const localPosition = TSL.positionLocal;
    const q = TSL.clamp(
      TSL.abs(localPosition).sub(half.sub(radius)).div(TSL.max(radius, TSL.vec3(0.0001))),
      0, 1
    );
    const rounded = q.mul(q).mul(TSL.vec3(3).sub(q.mul(2)));
    const localNormal = TSL.sign(localPosition).mul(rounded);
    const bevelNormal = TSL.normalize(localNormal.add(localPosition.div(TSL.max(half, TSL.vec3(0.0001))).mul(0.12)));
    const viewNormal = TSL.transformNormal(bevelNormal, TSL.highpModelNormalViewMatrix);
    nodeMaterial.normalNode = TSL.select(TSL.greaterThan(box.w, 0.0001), viewNormal, TSL.normalView);
    return nodeMaterial;
  }

  function update() {
    wet.value = clamp01Value(GFXState.uWet.value);
    rain.value = clamp01Value(GFXState.uRain.value);
    time.value = GFXState.uTime.value;
    waterTime.value = GFXState.uTime.value;
    night.value = GFXState.uNight.value;
  }
  let GFXState = null;
  function bindState(state) { GFXState = state; update(); }
  function clamp01Value(v) { return Math.max(0, Math.min(1, Number(v) || 0)); }

  const surfaces = { terrain, decor, road, line, water, wet, rain, time, update, bindState };
  return {
    createSurfaceMaterials() { return surfaces; },
    createPostPipeline(renderer, scene, camera, state) {
      return createPostPipeline(THREE, TSL, bloom, ssr, smaa, renderer, scene, camera, state);
    },
    roundVehicleMaterial
  };
}

export function createPostPipeline(THREE, TSL, bloom, ssr, smaa, renderer, scene, camera, state) {
  const pipeline = new THREE.RenderPipeline(renderer);
  const bloomStrength = TSL.uniform(state.bloomK || 0.4);
  const grainTime = TSL.uniform(state.uTime?.value || 0);
  const scenePass = TSL.pass(scene, camera);
  let output = scenePass;
  let ssrPass = null;
  try {
    scenePass.setMRT(TSL.mrt({
      output: TSL.output,
      normal: TSL.packNormalToRGB(TSL.normalView),
      metalrough: TSL.vec2(TSL.metalness, TSL.roughness)
    }));
    const sceneColor = scenePass.getTextureNode('output');
    const sceneNormalTexture = scenePass.getTextureNode('normal');
    const sceneMetalRough = scenePass.getTextureNode('metalrough');
    const sceneNormal = TSL.sample((uv) => TSL.unpackRGBToNormal(sceneNormalTexture.sample(uv)));
    const normalTexture = scenePass.getTexture('normal');
    const metalRoughTexture = scenePass.getTexture('metalrough');
    normalTexture.type = THREE.UnsignedByteType;
    metalRoughTexture.type = THREE.UnsignedByteType;
    ssrPass = ssr(
      sceneColor,
      scenePass.getLinearDepthNode(),
      sceneNormal,
      { metalnessNode: sceneMetalRough.r, roughnessNode: sceneMetalRough.g, reflectNonMetals: true }
    );
    ssrPass.quality.value = 0.5;
    ssrPass.maxDistance.value = 0.8;
    ssrPass.intensity.value = 0.85;
    ssrPass.thickness.value = 0.025;
    output = sceneColor.add(ssrPass.rgb);
  } catch (error) {
    console.warn('[SlowRoads TSL] SSR setup unavailable; continuing without screen-space reflections:', error);
    output = scenePass;
  }
  output = smaa(output);
  const bloomPass = bloom(output, 1.0, 0.5, state.thr || 1.2);
  output = output.add(bloomPass.mul(bloomStrength));
  // Port the original filmic shoulder rather than applying a second tone mapper.
  const highlight = TSL.max(output.rgb.sub(0.9), TSL.vec3(0));
  const outputGray = TSL.dot(output.rgb, TSL.vec3(0.2126, 0.7152, 0.0722));
  const vividOutput = TSL.mix(TSL.vec3(outputGray), output.rgb, 1.28);
  const vividHighlight = TSL.max(vividOutput.sub(0.9), TSL.vec3(0));
  const shoulder = TSL.min(vividOutput, TSL.vec3(0.9))
    .add(TSL.vec3(0.1).mul(TSL.float(1).sub(TSL.exp(vividHighlight.mul(-10)))));
  // Restore a little chroma after the highlight shoulder: compressing bright RGB
  // channels independently tends to make sunny greens, blues and paint look faded.
  const shoulderLuma = TSL.dot(shoulder, TSL.vec3(0.2126, 0.7152, 0.0722));
  const vividShoulder = TSL.mix(TSL.vec3(shoulderLuma), shoulder, 1.22);
  const screen = TSL.screenUV;
  const vignette = TSL.float(1).sub(TSL.pow(screen.sub(0.5).length().mul(1.35), 2.2).mul(0.18));
  const outputLuma = TSL.dot(output.rgb, TSL.vec3(0.2126, 0.7152, 0.0722));
  const grainVisibility = TSL.float(1).sub(TSL.smoothstep(0.28, 0.78, outputLuma));
  const grain = TSL.fract(
    TSL.sin(TSL.dot(
      screen.mul(TSL.screenSize).add(grainTime.mul(37)),
      TSL.vec2(12.9898, 78.233)
    )).mul(43758.5453)
  ).sub(0.5).mul(0.0025).mul(grainVisibility);
  pipeline.outputNode = TSL.vec4(vividShoulder.mul(vignette).add(TSL.vec3(grain)), output.a);
  return {
    pipeline,
    ssrEnabled: !!ssrPass,
    setQuality(name) {
      const quality = {
        low: { ssr: 0.18, distance: 0.28, bloom: 0.35 },
        medium: { ssr: 0.32, distance: 0.48, bloom: 0.45 },
        high: { ssr: 0.5, distance: 0.72, bloom: 0.55 },
        ultra: { ssr: 0.72, distance: 0.9, bloom: 0.65 }
      }[name] || { ssr: 0.5, distance: 0.72, bloom: 0.55 };
      if (ssrPass) { ssrPass.quality.value = quality.ssr; ssrPass.maxDistance.value = quality.distance; }
      bloomPass.setResolutionScale(quality.bloom);
    },
    render() {
      bloomStrength.value = state.bloomK;
      bloomPass.threshold.value = state.thr;
      grainTime.value = state.uTime?.value || 0;
      pipeline.render();
    }
  };
}
