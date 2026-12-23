// Build a Debian package from dist/Glasswing-linux-x64.
// Run on Linux after `npm run package:linux`:
//   npm install --no-save --package-lock=false electron-installer-debian@4.0.0
//   node scripts/build-deb.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

let installer;
try {
  installer = (await import('electron-installer-debian')).default;
} catch (err) {
  console.error('electron-installer-debian is required on Linux: npm install --no-save --package-lock=false electron-installer-debian@4.0.0');
  throw err;
}

const options = {
  src: path.join(root, 'dist', 'Glasswing-linux-x64'),
  dest: path.join(root, 'dist'),
  arch: 'amd64',
  name: 'com.glasswing.app',
  bin: 'Glasswing',
  productName: 'Glasswing',
  genericName: 'AI copilot overlay',
  description: pkg.description,
  productDescription: 'Glasswing is a private, subscription-free real-time AI copilot overlay. It listens to your microphone and system audio, reads your screen, and answers using your own external cloud API key.',
  version: pkg.version,
  section: 'utils',
  priority: 'optional',
  maintainer: 'Ridgepost Labs <RPL@ridgepost-labs.net>',
  homepage: pkg.homepage,
  icon: path.join(root, 'assets', 'icon.png'),
  categories: ['Utility', 'Office'],
  suggests: ['tesseract-ocr', 'gnome-keyring', 'lsb-release'],
  scripts: {
    postinst: path.join(root, 'packaging', 'linux', 'postinst.sh'),
    postrm: path.join(root, 'packaging', 'linux', 'postrm.sh')
  },
  rename: (dest) => path.join(dest, `Glasswing-v${pkg.version}-linux-amd64.deb`)
};

console.log('Building Debian package from', options.src);
await installer(options);
console.log('Created', path.join(options.dest, `Glasswing-v${pkg.version}-linux-amd64.deb`));
