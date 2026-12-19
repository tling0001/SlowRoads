import * as THREE from 'three';
import { WebGPURenderer } from 'three/webgpu';

const STORAGE_KEY = 'slowroads.renderer';
const canvasAtLoad = document.getElementById('c');
const status = document.getElementById('rendererStatus');
const requestedMode = (() => {
  try { return localStorage.getItem(STORAGE_KEY) === 'webgl' ? 'webgl' : 'webgpu'; }
  catch (_) { return 'webgpu'; }
})();

function freshCanvas(previous) {
  const replacement = previous.cloneNode(false);
  previous.replaceWith(replacement);
  return replacement;
}

function configureRenderer(renderer, pixelRatio = 2, modernLook = false) {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatio));
  renderer.setSize(innerWidth, innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  if (modernLook) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
  }
  if (renderer.shadowMap) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }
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
  let activeMode = 'webgl';
  let message = 'Classic WebGL renderer';

  if (requestedMode === 'webgpu' && 'gpu' in navigator) {
    try {
      renderer = new WebGPURenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
      configureRenderer(renderer, 1.75, true);
      await renderer.init();
      if (!renderer.backend?.isWebGPUBackend) throw new Error('Native WebGPU backend was not selected');
      activeMode = 'webgpu';
      message = 'Native WebGPU active · Three.js r' + THREE.REVISION + ' · TSL effects port in progress';
    } catch (error) {
      try { renderer?.dispose?.(); } catch (_) {}
      canvas = freshCanvas(canvas);
      renderer = null;
      message = 'WebGPU unavailable (' + String(error?.message || error) + ') · using WebGL';
    }
  } else if (requestedMode === 'webgpu') {
    message = 'This browser does not expose WebGPU · using WebGL';
  }

  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    configureRenderer(renderer, 2);
  }

  window.THREE = THREE;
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

  // app.js is intentionally loaded only after the async WebGPU device/backend is ready.
  await import('./app.js');
}

start().catch(error => {
  console.error('[SlowRoads renderer bootstrap]', error);
  if (status) status.textContent = 'Renderer startup failed: ' + String(error?.message || error);
});
