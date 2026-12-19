const STORAGE_KEY = 'slowroads.renderer';
const canvasAtLoad = document.getElementById('c');
const status = document.getElementById('rendererStatus');
const requestedMode = (() => {
  try { return localStorage.getItem(STORAGE_KEY) === 'webgl' ? 'webgl' : 'webgpu'; }
  catch (_) { return 'webgpu'; }
})();

async function loadWebGPUStack() {
  const [threeModule, tslModule, bloomModule, ssrModule, smaaModule, helperModule] = await Promise.all([
    import('three/webgpu'),
    import('three/tsl'),
    import('three/addons/tsl/display/BloomNode.js'),
    import('three/addons/tsl/display/SSRNode.js'),
    import('three/addons/tsl/display/SMAANode.js'),
    import('./webgpu-tsl.js')
  ]);
  return {
    THREEGPU: threeModule,
    TSL: tslModule,
    bloom: bloomModule.bloom,
    ssr: ssrModule.ssr,
    smaa: smaaModule.smaa,
    createSlowRoadsTSL: helperModule.createSlowRoadsTSL
  };
}

function freshCanvas(previous) {
  const replacement = previous.cloneNode(false);
  previous.replaceWith(replacement);
  return replacement;
}

function configureRenderer(renderer, three, pixelRatio = 2, modernLook = false) {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatio));
  renderer.setSize(innerWidth, innerHeight);
  if (modernLook && three.SRGBColorSpace !== undefined) renderer.outputColorSpace = three.SRGBColorSpace;
  if (modernLook) {
    renderer.toneMapping = three.NoToneMapping;
    renderer.toneMappingExposure = 1.0;
  }
  if (renderer.shadowMap) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = three.PCFSoftShadowMap;
  }
}

function loadLegacyThree() {
  return new Promise((resolve, reject) => {
    if (window.THREE?.REVISION === '128') return resolve(window.THREE);
    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
    script.onload = () => resolve(window.THREE);
    script.onerror = () => reject(new Error('Could not load the classic WebGL compatibility runtime'));
    document.head.appendChild(script);
  });
}

function setRendererChoice(active, message) {
  document.querySelectorAll('[data-renderer]').forEach(button => {
    button.classList.toggle('on', button.dataset.renderer === active);
    button.setAttribute('aria-pressed', String(button.dataset.renderer === active));
  });
  if (status) status.textContent = message;
}

async function start() {
  let canvas = canvasAtLoad;
  let renderer = null;
  let appThree = THREE;
  let gpuStack = null;
  let activeMode = 'webgl';
  let message = 'Classic WebGL compatibility renderer · Three.js r128';

  if (requestedMode === 'webgpu' && 'gpu' in navigator) {
    try {
      gpuStack = await loadWebGPUStack();
      renderer = new gpuStack.THREEGPU.WebGPURenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
      configureRenderer(renderer, gpuStack.THREEGPU, 1.75, true);
      await renderer.init();
      if (!renderer.backend?.isWebGPUBackend) throw new Error('Native WebGPU backend was not selected');
      activeMode = 'webgpu';
      message = 'Native WebGPU active · Three.js r' + gpuStack.THREEGPU.REVISION + ' · TSL surfaces, vehicle bevels, SSR, SMAA and bloom';
    } catch (error) {
      try { renderer?.dispose?.(); } catch (_) {}
      canvas = freshCanvas(canvas);
      renderer = null;
      gpuStack = null;
      message = 'WebGPU unavailable (' + String(error?.message || error) + ') · using classic WebGL';
    }
  } else if (requestedMode === 'webgpu') {
    message = 'This browser does not expose WebGPU · using classic WebGL';
  }

  if (!renderer) {
    appThree = await loadLegacyThree();
    renderer = new appThree.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    configureRenderer(renderer, appThree, 2, false);
  }

  window.THREE = activeMode === 'webgpu' ? gpuStack.THREEGPU : appThree;
  window.__SLOWROADS_THREE_GPU = gpuStack?.THREEGPU || null;
  window.__SLOWROADS_TSL = gpuStack?.TSL || null;
  window.__SLOWROADS_BLOOM = gpuStack?.bloom || null;
  window.__SLOWROADS_SSR = gpuStack?.ssr || null;
  window.__SLOWROADS_SMAA = gpuStack?.smaa || null;
  window.__SLOWROADS_TSL_HELPERS = activeMode === 'webgpu'
    ? gpuStack.createSlowRoadsTSL(gpuStack.THREEGPU, gpuStack.TSL, gpuStack.bloom, gpuStack.ssr, gpuStack.smaa)
    : null;
  window.__SLOWROADS_RENDERER = renderer;
  window.__SLOWROADS_WEBGPU_ACTIVE = activeMode === 'webgpu';
  window.__SLOWROADS_RENDERER_MODE = activeMode;
  setRendererChoice(requestedMode, message);

  document.querySelectorAll('[data-renderer]').forEach(button => {
    button.addEventListener('click', () => {
      const next = button.dataset.renderer;
      try { localStorage.setItem(STORAGE_KEY, next); } catch (_) {}
      if (status) status.textContent = 'Switching to ' + (next === 'webgpu' ? 'WebGPU' : 'WebGL') + '…';
      location.reload();
    });
  });

  // app.js is intentionally loaded only after the selected renderer is ready.
  await import('./app.js');
}

start().catch(error => {
  console.error('[SlowRoads renderer bootstrap]', error);
  if (status) status.textContent = 'Renderer startup failed: ' + String(error?.message || error);
});
