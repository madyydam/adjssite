import fs from 'node:fs';
import path from 'node:path';

const DIST_DIR = path.resolve(process.cwd(), 'dist');

function assert(cond, msg) {
  if (!cond) {
    console.error(`PWA VERIFY FAIL: ${msg}`);
    process.exit(1);
  }
}

function readPngDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  assert(buf.subarray(0, 8).equals(sig), `${filePath} is not a valid PNG`);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

assert(fs.existsSync(DIST_DIR), 'dist/ directory missing. Run npm run build first.');

const indexHtmlPath = path.join(DIST_DIR, 'index.html');
assert(fs.existsSync(indexHtmlPath), 'dist/index.html missing');
const html = fs.readFileSync(indexHtmlPath, 'utf8');

const requiredHtmlSnippets = [
  'rel="manifest"',
  'manifest.webmanifest',
  'apple-mobile-web-app-capable',
  'viewport-fit=cover',
  'apple-touch-icon',
  'apple-touch-icon-180.png',
  'apple-touch-icon-167.png',
  'apple-touch-icon-152.png',
  'apple-touch-icon-120.png',
];

for (const snippet of requiredHtmlSnippets) {
  assert(html.includes(snippet), `dist/index.html missing required PWA tag/snippet: ${snippet}`);
}

const manifestPath = path.join(DIST_DIR, 'manifest.webmanifest');
assert(fs.existsSync(manifestPath), 'dist/manifest.webmanifest missing');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
assert(manifest.display === 'standalone', 'manifest.display must be standalone');
assert(Array.isArray(manifest.icons) && manifest.icons.length >= 2, 'manifest.icons must have at least 2 icons');

for (const icon of manifest.icons) {
  const iconRel = icon.src.replace(/^\//, '');
  const iconAbs = path.join(DIST_DIR, iconRel);
  assert(fs.existsSync(iconAbs), `Manifest icon missing in dist: ${iconRel}`);
  const dims = readPngDimensions(iconAbs);
  const expected = Number(icon.sizes.split('x')[0]);
  assert(
    dims.width === expected && dims.height === expected,
    `Icon ${iconRel} dimension mismatch: got ${dims.width}x${dims.height}, expected ${expected}x${expected}`
  );
}

const appleIcons = [
  ['icons/apple-touch-icon-180.png', 180],
  ['icons/apple-touch-icon-167.png', 167],
  ['icons/apple-touch-icon-152.png', 152],
  ['icons/apple-touch-icon-120.png', 120],
];
for (const [rel, expected] of appleIcons) {
  const abs = path.join(DIST_DIR, rel);
  assert(fs.existsSync(abs), `Apple touch icon missing in dist: ${rel}`);
  const dims = readPngDimensions(abs);
  assert(dims.width === expected && dims.height === expected, `Apple icon ${rel} size mismatch`);
}

const logoSvgPath = path.join(DIST_DIR, 'icons', 'logo.svg');
assert(fs.existsSync(logoSvgPath), 'dist/icons/logo.svg missing');

const swPath = path.join(DIST_DIR, 'sw.js');
assert(fs.existsSync(swPath), 'dist/sw.js missing');
const swCode = fs.readFileSync(swPath, 'utf8');
assert(swCode.includes('install') && swCode.includes('fetch'), 'dist/sw.js missing lifecycle listeners');

console.log('PWA VERIFY PASS: manifest, service worker, HTML meta tags, and all PNG icons validated.');
