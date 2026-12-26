// Builds src-tauri/windows/installer.nsi: Tauri's own NSIS installer template for the
// installed CLI version, with one change. When an older or newer Slow Roads is already
// installed, the "do not uninstall" option is preselected instead of "uninstall first".
const fs = require('node:fs');
const path = require('node:path');

const ANCHOR = '${If} $ReinstallPageCheck <> 2';

function patch(source) {
  const parts = source.split(ANCHOR);
  if (parts.length !== 2) {
    throw new Error(`Expected one "${ANCHOR}" line in the Tauri installer template, found ${parts.length - 1}.`);
  }
  // $R0 is the version comparison: 0 means the same version, where the first radio
  // button ("add or reinstall") already keeps the install and the second one uninstalls.
  const preselect = [
    '${If} $ReinstallPageCheck == ""',
    '  ${AndIf} $R0 <> 0',
    '    StrCpy $ReinstallPageCheck 2',
    '  ${EndIf}',
    '  '
  ].join('\n');
  return parts[0] + preselect + ANCHOR + parts[1];
}

async function main() {
  if (process.platform !== 'win32') return;
  const { version } = require('@tauri-apps/cli/package.json');
  const url = `https://raw.githubusercontent.com/tauri-apps/tauri/tauri-cli-v${version}/crates/tauri-bundler/src/bundle/windows/nsis/installer.nsi`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not download the installer template (${response.status}): ${url}`);
  const target = path.join(__dirname, '..', 'src-tauri', 'windows', 'installer.nsi');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, patch(await response.text()));
  console.log('Installer template ready: ' + target);
}

module.exports = { patch };
if (require.main === module) {
  main().catch(error => { console.error(error.message); process.exit(1); });
}
