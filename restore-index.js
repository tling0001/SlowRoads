const fs = require('node:fs');
const path = require('node:path');

const distDirectory = path.join(__dirname, 'dist');
fs.mkdirSync(distDirectory, { recursive: true });

// Keep the Vercel static output and the Tauri frontend in sync. The renderer
// experiment is an additional standalone page and must be copied explicitly;
// otherwise Vercel's dist output omits it and serves a 404 for /webgpu-lab.html.
for (const file of [
  'assets/slowroads-icon.svg',
  'index.html',
  'classic.html',
  'style.css',
  'app.js',
  'renderer-bootstrap.js',
  'edenlive-connector.js',
  'classic-frozen/style.css',
  'classic-frozen/app.js',
  'classic-frozen/renderer-bootstrap.js',
  'classic-frozen/edenlive-connector.js',
  'classic-frozen/babylon-renderer.js',
  'classic-frozen/webgpu-tsl.js',
  'babylon-renderer.js',
  'webgpu-tsl.js',
  'webgpu-lab.html',
  'babylon-lab.html',
  'babylon-lab.js',
  'webgpu-lab.js',
  'm3e/index.html',
  'm3e/ui.js',
  'm3e/ui.css',
  'm3e/vendor/icons.js',
  'm3e/vendor/all.min.js',
  'm3e/vendor/LICENSE',
  'm3e/vendor/LICENSE-APACHE',
  'm3e/vendor/NOTICE'
]) {
  const source = path.join(__dirname, file);
  if (!fs.existsSync(source)) {
    throw new Error(`Required website asset is missing: ${file}`);
  }
  fs.mkdirSync(path.dirname(path.join(distDirectory, file)), { recursive: true });
  fs.copyFileSync(source, path.join(distDirectory, file));
}

console.log('Website restored successfully. Main game and WebGPU lab assets copied.');
