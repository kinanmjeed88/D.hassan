#!/usr/bin/env node
/**
 * Generates every launcher/installer icon from a single SVG source.
 *
 * Outputs
 *   build/icon.ico                     → Windows installer & executable
 *   resources/icon.png                 → 1024² master for Electron builder
 *   android resources (via `npx capacitor-assets generate`, run in CI)
 *   public/favicon.svg / .png          → web shell
 *
 * Usage: node scripts/generate-icons.mjs
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const GRADIENT_START = '#0d9488';
const GRADIENT_END = '#134e4a';

/** Master artwork: rounded square, heart outline and an ECG trace. */
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${GRADIENT_START}"/>
      <stop offset="1" stop-color="${GRADIENT_END}"/>
    </linearGradient>
    <linearGradient id="shine" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.28"/>
      <stop offset="0.55" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="1024" height="1024" rx="228" fill="url(#bg)"/>
  <rect width="1024" height="1024" rx="228" fill="url(#shine)"/>
  <path d="M512 236c-46 121-110 182-190 258-84 79-142 148-142 241 0 111 92 187 210 187 94 0 166-48 194-124 28 76 100 124 194 124 118 0 210-76 210-187 0-93-58-162-142-241-80-76-144-137-190-258-8-21-22-31-48-31s-48 10-56 31z"
        fill="#ffffff" fill-opacity="0.14"/>
  <path d="M196 566h122l54-134 80 286 74-206 52 96h144"
        fill="none" stroke="#ffffff" stroke-width="62" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

/** ICO container embedding PNG frames (supported by Windows Vista and later). */
function buildIco(pngs) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(pngs.length, 4);

  const entries = Buffer.alloc(16 * pngs.length);
  let offset = 6 + entries.length;
  pngs.forEach(({ size, data }, index) => {
    const entry = index * 16;
    entries.writeUInt8(size >= 256 ? 0 : size, entry + 0);
    entries.writeUInt8(size >= 256 ? 0 : size, entry + 1);
    entries.writeUInt8(0, entry + 2); // palette
    entries.writeUInt8(0, entry + 3); // reserved
    entries.writeUInt16LE(1, entry + 4); // color planes
    entries.writeUInt16LE(32, entry + 6); // bits per pixel
    entries.writeUInt32LE(data.length, entry + 8);
    entries.writeUInt32LE(offset, entry + 12);
    offset += data.length;
  });

  return Buffer.concat([header, entries, ...pngs.map((png) => png.data)]);
}

function renderPng(size) {
  const resvg = new Resvg(SVG, {
    fitTo: { mode: 'width', value: size },
    background: 'rgba(0,0,0,0)',
  });
  return resvg.render().asPng();
}

async function main() {
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  const frames = sizes.map((size) => ({ size, data: renderPng(size) }));

  await mkdir(join(root, 'build'), { recursive: true });
  await mkdir(join(root, 'resources'), { recursive: true });
  await mkdir(join(root, 'public'), { recursive: true });

  await writeFile(join(root, 'build', 'icon.ico'), buildIco(frames));
  await writeFile(join(root, 'resources', 'icon.png'), renderPng(1024));
  await writeFile(join(root, 'public', 'favicon.png'), renderPng(64));
  await writeFile(join(root, 'public', 'favicon.svg'), SVG);

  console.log(`icons written: build/icon.ico (${sizes.join(', ')}) · resources/icon.png 1024²`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
