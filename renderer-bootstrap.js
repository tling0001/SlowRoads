const STORAGE_KEY = 'slowroads.renderer';
const canvasAtLoad = document.getElementById('c');
const status = document.getElementById('rendererStatus');
const requestedMode = (() => {
  try { const mode = localStorage.getItem(STORAGE_KEY); return mode === 'webgl' || mode === 'babylon' ? mode : 'webgpu'; }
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

async function loadWebGLThree() {
  return import('https://cdn.jsdelivr.net/npm/three@latest/build/three.module.js');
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
  let appThree = null;
  let gpuStack = null;
  let activeMode = 'webgl';
  let message = 'WebGL compatibility renderer · latest Three.js';

  if (requestedMode === 'babylon') {
    try {
      appThree = await loadWebGLThree();
      const { createBabylonRenderer } = await import('./babylon-renderer.js');
      renderer = await createBabylonRenderer(canvas, appThree);
      activeMode = 'babylon';
      message = 'Babylon.js · ' + renderer.backend + ' · live scene bridge';
    } catch (error) {
      console.warn('Babylon startup failed', error);
      canvas = freshCanvas(canvas);
      renderer = null;
      // Retry Babylon on a fresh WebGL canvas before falling back to Three.
      try {
        const { createBabylonRenderer } = await import('./babylon-renderer.js');
        renderer = await createBabylonRenderer(canvas, appThree, { forceWebGL: true });
        activeMode = 'babylon';
        message = 'Babylon.js · WebGL fallback';
      } catch (retryError) {
        console.warn('Babylon WebGL retry failed', retryError);
        canvas = freshCanvas(canvas);
        renderer = null;
        message = 'Babylon.js unavailable · using Three.js WebGL';
      }
    }
  }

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
      message = 'WebGPU unavailable (' + String(error?.message || error) + ') · using WebGL';
    }
  } else if (requestedMode === 'webgpu') {
    message = 'This browser does not expose WebGPU · using WebGL';
  }

  if (!renderer) {
    appThree = await loadWebGLThree();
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
  setRendererChoice(activeMode, message);

  document.querySelectorAll('[data-renderer]').forEach(button => {
    button.addEventListener('click', () => {
      const next = button.dataset.renderer;
      try { localStorage.setItem(STORAGE_KEY, next); } catch (_) {}
      if (status) status.textContent = 'Switching to ' + (next === 'webgpu' ? 'WebGPU' : next === 'babylon' ? 'Babylon.js' : 'WebGL') + '…';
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
