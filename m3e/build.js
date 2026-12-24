// Generates ../index.html (the default, Material 3 Expressive interface) from
// ../classic.html, so both pages share one set of markup and game code.
// Edit classic.html, never index.html, then run this.
const fs = require('node:fs');
const path = require('node:path');

let html = fs.readFileSync(path.join(__dirname, '..', 'classic.html'), 'utf8');
function swap(from, to) {
  if (!html.includes(from)) throw new Error(`m3e/build.js: "${from}" not found in classic.html`);
  html = html.split(from).join(to);
}

swap('<link rel="stylesheet" href="style.css">', '<link rel="stylesheet" href="style.css">\n<link rel="stylesheet" href="m3e/ui.css">');
swap('<script type="module" src="renderer-bootstrap.js"></script>', '<script type="module" src="m3e/ui.js"></script>\n<script type="module" src="renderer-bootstrap.js"></script>');

fs.writeFileSync(path.join(__dirname, '..', 'index.html'), '<!-- Generated from classic.html by m3e/build.js. Do not edit. -->\n' + html);
