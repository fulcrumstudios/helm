#!/usr/bin/env node
/**
 * Builds the PoolDeck Manifest V3 Chrome Extension into `extension/dist/`
 * using Vite's bundled `esbuild` (zero extra dependencies) and generates
 * crisp PNG icons + an optional release zip (`extension/pooldeck-extension-v2.zip`).
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const EXT_DIR = path.join(ROOT, 'extension');
const DIST_DIR = path.join(EXT_DIR, 'dist');
const ICONS_DIR = path.join(DIST_DIR, 'icons');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

/**
 * Generates a crisp rounded-square PoolDeck gradient badge PNG of `size x size`
 * with zero native image dependencies.
 */
function generatePoolDeckIconPng(size) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  const radius = size * 0.24;
  const cx = size / 2;
  const cy = size / 2;
  const innerRingR = size * 0.31;
  const outerRingR = size * 0.38;

  for (let y = 0; y < size; y++) {
    const rowOffset = y * (size * 4 + 1);
    raw[rowOffset] = 0; // filter: None
    for (let x = 0; x < size; x++) {
      const px = rowOffset + 1 + x * 4;
      // Rounded square mask
      const dx = Math.max(0, Math.abs(x + 0.5 - cx) - (cx - radius));
      const dy = Math.max(0, Math.abs(y + 0.5 - cy) - (cy - radius));
      const cornerDist = Math.hypot(dx, dy);
      if (cornerDist > radius) {
        raw[px] = 0;
        raw[px + 1] = 0;
        raw[px + 2] = 0;
        raw[px + 3] = 0;
        continue;
      }

      // Smooth blue -> emerald diagonal gradient background
      const t = (x + y) / (2 * size);
      let r = Math.round(37 * (1 - t) + 16 * t);
      let g = Math.round(99 * (1 - t) + 185 * t);
      let b = Math.round(235 * (1 - t) + 129 * t);

      // White gauge arc ring inside the icon
      const distCenter = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (distCenter >= innerRingR && distCenter <= outerRingR) {
        const angle = Math.atan2(y + 0.5 - cy, x + 0.5 - cx);
        if (angle < Math.PI * 0.65) {
          r = 248;
          g = 250;
          b = 252;
        } else {
          r = 15;
          g = 23;
          b = 42;
        }
      }

      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
      raw[px + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 9 });
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function tryCreateZip(distDir, zipPath) {
  return new Promise((resolve) => {
    if (process.platform === 'win32') {
      execFile(
        'powershell.exe',
        [
          '-NoProfile',
          '-Command',
          `if (Test-Path '${zipPath}') { Remove-Item -Force '${zipPath}' }; Compress-Archive -Path '${distDir}\\*' -DestinationPath '${zipPath}'`,
        ],
        { windowsHide: true, timeout: 15_000 },
        (err) => resolve(!err)
      );
      return;
    }
    execFile('zip', ['-r', '-q', zipPath, '.'], { cwd: distDir, timeout: 15_000 }, (err) =>
      resolve(!err)
    );
  });
}

async function main() {
  await fs.rm(DIST_DIR, { recursive: true, force: true });
  await fs.mkdir(ICONS_DIR, { recursive: true });

  // Content scripts must be classic IIFE bundles in Manifest V3
  await build({
    entryPoints: [
      path.join(EXT_DIR, 'src/content-observer.ts'),
      path.join(EXT_DIR, 'src/pooldeck-bridge.ts'),
    ],
    outdir: DIST_DIR,
    bundle: true,
    format: 'iife',
    target: 'chrome120',
    minify: true,
    sourcemap: false,
  });

  // Service worker ("type": "module") and popup (<script type="module">)
  await build({
    entryPoints: [
      path.join(EXT_DIR, 'src/background.ts'),
      path.join(EXT_DIR, 'src/popup.ts'),
    ],
    outdir: DIST_DIR,
    bundle: true,
    format: 'esm',
    target: 'chrome120',
    minify: true,
    sourcemap: false,
  });

  await fs.copyFile(path.join(EXT_DIR, 'manifest.json'), path.join(DIST_DIR, 'manifest.json'));
  await fs.copyFile(path.join(EXT_DIR, 'popup.html'), path.join(DIST_DIR, 'popup.html'));

  for (const sz of [16, 48, 128]) {
    await fs.writeFile(path.join(ICONS_DIR, `icon-${sz}.png`), generatePoolDeckIconPng(sz));
  }

  const zipPath = path.join(EXT_DIR, 'pooldeck-extension-v2.zip');
  const zipped = await tryCreateZip(DIST_DIR, zipPath);

  console.log(`Built PoolDeck Live Companion Chrome Extension v2.2 (MV3) -> ${DIST_DIR}`);
  if (zipped) {
    console.log(`Packaged release zip -> ${zipPath}`);
  }
}

await main();
