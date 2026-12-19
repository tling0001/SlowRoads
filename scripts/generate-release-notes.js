const fs = require('node:fs');
const path = require('node:path');

const packageJson = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')
);
const version = process.env.RELEASE_VERSION || packageJson.version;
const sourcePath = path.join(__dirname, '..', 'RELEASE_NOTES.md');
const outputDirectory = path.join(__dirname, '..', 'release-notes');
const outputPath = path.join(outputDirectory, `v${version}.md`);

if (!fs.existsSync(sourcePath)) {
  throw new Error('RELEASE_NOTES.md is missing. Add a section headed ## [' + version + '] before publishing.');
}

const source = fs.readFileSync(sourcePath, 'utf8');
const sections = source.split(/(?=^## \[)/m);
const selected = sections.filter((section) => {
  const match = section.match(/^## \[([^\]]+)\]/);
  return match && match[1] === version;
});

if (selected.length === 0) {
  throw new Error(`No release notes found for version ${version} in RELEASE_NOTES.md. Add a heading such as ## [${version}] - YYYY-MM-DD.`);
}

fs.mkdirSync(outputDirectory, { recursive: true });
fs.writeFileSync(outputPath, selected.join('\n\n').trim() + '\n', 'utf8');
console.log(`Prepared release notes from RELEASE_NOTES.md: ${outputPath}`);
