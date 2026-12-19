const fs = require('node:fs');
const path = require('node:path');

const distDirectory = path.join(__dirname, 'dist');
fs.mkdirSync(distDirectory, { recursive: true });

for (const file of ['index.html', 'style.css', 'app.js']) {
  fs.copyFileSync(path.join(__dirname, file), path.join(distDirectory, file));
}

console.log('Website restored successfully. HTML, CSS, and JavaScript assets copied.');
