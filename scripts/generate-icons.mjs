import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ICONS_DIR = path.resolve(process.cwd(), 'public', 'icons');
fs.mkdirSync(ICONS_DIR, { recursive: true });

// CRC32 table for valid PNG chunks
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function blendPixel(buf, idx, r, g, b, a = 255) {
  if (a <= 0) return;
  const alpha = a / 255;
  const inv = 1 - alpha;
  buf[idx] = Math.round(r * alpha + buf[idx] * inv);
  buf[idx + 1] = Math.round(g * alpha + buf[idx + 1] * inv);
  buf[idx + 2] = Math.round(b * alpha + buf[idx + 2] * inv);
  buf[idx + 3] = 255;
}

/**
 * Renders ADJS Ledger logo in 3 Shades of Pastel Green + Clean White:
 * - Dark Pastel Pine-Sage Background (#1d3c2b -> #2d5c42)
 * - Medium Pastel Sage Accent (#67ae80 / #4d8b63)
 * - Light Pastel Mint Highlights (#bfe8cb) & Crisp White (#f5fbf6)
 */
function renderIcon(size, maskable = false) {
  const rgba = Buffer.alloc(size * size * 4);
  const paddingScale = maskable ? 0.72 : 0.88;
  const radius = maskable ? 0 : size * 0.22;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;

      let inBg = true;
      if (radius > 0) {
        const cx = x < radius ? radius : x > size - 1 - radius ? size - 1 - radius : x;
        const cy = y < radius ? radius : y > size - 1 - radius ? size - 1 - radius : y;
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy > radius * radius) {
          inBg = false;
        }
      }

      if (!inBg) {
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
        rgba[idx + 3] = 0;
        continue;
      }

      // Dark Pastel Green gradient (#1d3c2b -> #2f5e44)
      const t = (x + y) / (2 * size);
      rgba[idx] = Math.round(29 + t * 18);
      rgba[idx + 1] = Math.round(60 + t * 34);
      rgba[idx + 2] = Math.round(43 + t * 25);
      rgba[idx + 3] = 255;

      const nx = (x / size - 0.5) / paddingScale;
      const ny = (y / size - 0.5) / paddingScale;

      // Subtle inner pastel border ring on non-maskable
      if (!maskable && Math.abs(nx) > 0.45 && Math.abs(nx) < 0.48 && Math.abs(ny) < 0.48) {
        blendPixel(rgba, idx, 165, 214, 180, 45);
      }

      // Medium pastel green ledger base bar (#67ae80)
      if (nx >= -0.34 && nx <= 0.34 && ny >= 0.24 && ny <= 0.34) {
        blendPixel(rgba, idx, 103, 174, 128);
      }

      // Left tower (Clean White #f5fbf6)
      if (nx >= -0.30 && nx <= -0.10 && ny >= -0.12 && ny <= 0.21) {
        blendPixel(rgba, idx, 245, 251, 246);
      }

      // Center tall tower (Light Pastel Mint #b7e4c5)
      if (nx >= -0.07 && nx <= 0.14 && ny >= -0.28 && ny <= 0.21) {
        blendPixel(rgba, idx, 183, 228, 197);
      }

      // Right tower (Soft Mint-White #dcf2e3)
      if (nx >= 0.17 && nx <= 0.31 && ny >= -0.04 && ny <= 0.21) {
        blendPixel(rgba, idx, 220, 242, 227);
      }

      // Window cutouts (Dark Pastel Pine #1d3c2b)
      const inLeftWin =
        nx >= -0.25 && nx <= -0.15 && ((ny >= -0.06 && ny <= 0.02) || (ny >= 0.06 && ny <= 0.14));
      const inCenterWin =
        nx >= -0.02 &&
        nx <= 0.09 &&
        ((ny >= -0.21 && ny <= -0.13) || (ny >= -0.08 && ny <= 0.00) || (ny >= 0.05 && ny <= 0.13));
      const inRightWin = nx >= 0.21 && nx <= 0.27 && ny >= 0.03 && ny <= 0.13;

      if (inLeftWin || inCenterWin || inRightWin) {
        blendPixel(rgba, idx, 29, 60, 43);
      }

      // Crane boom top detail (Soft Pastel Sage-Mint #8bd1a3)
      if (nx >= -0.24 && nx <= 0.22 && ny >= -0.35 && ny <= -0.31) {
        blendPixel(rgba, idx, 139, 209, 163);
      }
      if (nx >= 0.02 && nx <= 0.05 && ny >= -0.35 && ny <= -0.28) {
        blendPixel(rgba, idx, 139, 209, 163);
      }
    }
  }

  return encodePng(size, size, rgba);
}

const targets = [
  { file: 'icon-192.png', size: 192, maskable: false },
  { file: 'icon-192-maskable.png', size: 192, maskable: true },
  { file: 'icon-512.png', size: 512, maskable: false },
  { file: 'icon-512-maskable.png', size: 512, maskable: true },
  { file: 'apple-touch-icon-180.png', size: 180, maskable: true },
  { file: 'apple-touch-icon-167.png', size: 167, maskable: true },
  { file: 'apple-touch-icon-152.png', size: 152, maskable: true },
  { file: 'apple-touch-icon-120.png', size: 120, maskable: true },
  { file: 'favicon-64.png', size: 64, maskable: false },
];

for (const t of targets) {
  const png = renderIcon(t.size, t.maskable);
  fs.writeFileSync(path.join(ICONS_DIR, t.file), png);
  console.log(`Generated ${t.file} (${t.size}x${t.size}, ${png.length} bytes)`);
}

// Generate crisp SVG logo asset for web header, favicon & brand cards
const svgLogo = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" role="img" aria-label="ADJS Ledger Logo">
  <defs>
    <linearGradient id="adjsBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1d3c2b" />
      <stop offset="100%" stop-color="#2f5e44" />
    </linearGradient>
  </defs>
  <rect width="128" height="128" rx="28" fill="url(#adjsBg)" />
  <rect x="34" y="21" width="58" height="5" rx="2.5" fill="#8bd1a3" />
  <rect x="65" y="21" width="4" height="12" fill="#8bd1a3" />
  <rect x="27" y="50" width="22" height="38" rx="2" fill="#f5fbf6" />
  <rect x="32" y="56" width="12" height="8" rx="1" fill="#1d3c2b" />
  <rect x="32" y="70" width="12" height="8" rx="1" fill="#1d3c2b" />
  <rect x="54" y="30" width="25" height="58" rx="2" fill="#b7e4c5" />
  <rect x="60" y="38" width="13" height="9" rx="1" fill="#1d3c2b" />
  <rect x="60" y="53" width="13" height="9" rx="1" fill="#1d3c2b" />
  <rect x="60" y="68" width="13" height="9" rx="1" fill="#1d3c2b" />
  <rect x="84" y="59" width="17" height="29" rx="2" fill="#dcf2e3" />
  <rect x="89" y="66" width="7" height="10" rx="1" fill="#1d3c2b" />
  <rect x="23" y="92" width="82" height="12" rx="4" fill="#67ae80" />
</svg>
`;
fs.writeFileSync(path.join(ICONS_DIR, 'logo.svg'), svgLogo, 'utf8');
console.log('Generated logo.svg');
