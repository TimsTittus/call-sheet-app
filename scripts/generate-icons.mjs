/**
 * Generates the PWA icons from scratch — no image dependencies.
 *
 *   node scripts/generate-icons.mjs
 *
 * Draws a clapperboard glyph (angled striped clap bar over a slate body) in the
 * app's own palette, supersamples 4x for clean edges, and writes real PNGs with
 * a minimal encoder (zlib + CRC32, both from Node core).
 *
 * Outputs:
 *   public/icon-192.png      manifest icon  (any + maskable)
 *   public/icon-512.png      manifest icon  (any + maskable)
 *   app/apple-icon.png       apple-touch-icon, via Next's file convention
 */

import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// --- palette (mirrors app/globals.css) -------------------------------------
const INK = [28, 25, 23, 255]; // #1c1917 near-black
const PAPER = [245, 245, 244, 255]; // #f5f5f4 warm off-white

// --- PNG encoding ----------------------------------------------------------

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

/** RGBA pixel buffer (size*size*4) -> PNG bytes. */
function encodePng(rgba, size) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); // width
  ihdr.writeUInt32BE(size, 4); // height
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type: truecolour + alpha
  ihdr[10] = 0; // deflate
  ihdr[11] = 0; // adaptive filtering
  ihdr[12] = 0; // no interlace

  // Each scanline is prefixed with its filter type (0 = None).
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// --- geometry helpers (all in 0..1 space) ----------------------------------

/** Signed distance to a rounded rect; <= 0 means inside. */
function roundedRectSdf(px, py, x0, y0, x1, y1, r) {
  const hw = (x1 - x0) / 2;
  const hh = (y1 - y0) / 2;
  const cx = x0 + hw;
  const cy = y0 + hh;
  const rr = Math.min(r, hw, hh);
  const dx = Math.abs(px - cx) - (hw - rr);
  const dy = Math.abs(py - cy) - (hh - rr);
  const ox = Math.max(dx, 0);
  const oy = Math.max(dy, 0);
  return Math.min(Math.max(dx, dy), 0) + Math.hypot(ox, oy) - rr;
}

/**
 * Colour of the clapperboard at a point, or null for "background".
 *
 * `inset` leaves a safe margin so the glyph survives maskable cropping.
 */
function glyphAt(px, py, inset) {
  const span = 1 - inset * 2;
  // Normalise into the content box.
  const x = (px - inset) / span;
  const y = (py - inset) / span;
  if (x < -0.2 || x > 1.2 || y < -0.2 || y > 1.2) return null;

  const corner = 0.06;

  // Slate body.
  if (roundedRectSdf(x, y, 0.0, 0.36, 1.0, 1.0, corner) <= 0) return PAPER;

  // Clap bar: a rounded rect rotated about its own centre.
  const barY0 = 0.03;
  const barY1 = 0.29;
  const bcx = 0.5;
  const bcy = (barY0 + barY1) / 2;
  const angle = -0.14; // radians, hinge open
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  const rx = (x - bcx) * cos - (y - bcy) * sin + bcx;
  const ry = (x - bcx) * sin + (y - bcy) * cos + bcy;

  if (roundedRectSdf(rx, ry, 0.0, barY0, 1.0, barY1, 0.045) <= 0) {
    // Diagonal stripes inside the bar: alternating ink and paper.
    const period = 0.26;
    const t = (rx + (ry - barY0) * 0.55) / period;
    const phase = t - Math.floor(t);
    return phase < 0.5 ? PAPER : INK;
  }

  return null;
}

// --- rendering -------------------------------------------------------------

const SS = 4; // supersampling factor per axis

function render(size, inset) {
  const out = Buffer.alloc(size * size * 4);
  const samples = SS * SS;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const px = (x + (sx + 0.5) / SS) / size;
          const py = (y + (sy + 0.5) / SS) / size;
          const c = glyphAt(px, py, inset) ?? INK; // INK = the icon background
          r += c[0];
          g += c[1];
          b += c[2];
        }
      }
      const i = (y * size + x) * 4;
      out[i] = Math.round(r / samples);
      out[i + 1] = Math.round(g / samples);
      out[i + 2] = Math.round(b / samples);
      out[i + 3] = 255; // fully opaque: a maskable icon must fill its box
    }
  }
  return out;
}

function write(relPath, size, inset) {
  const abs = join(ROOT, relPath);
  mkdirSync(dirname(abs), { recursive: true });
  const png = encodePng(render(size, inset), size);
  writeFileSync(abs, png);
  console.log(`wrote ${relPath} (${size}x${size}, ${(png.length / 1024).toFixed(1)} KiB)`);
}

// Maskable icons get a generous inset; Android may crop to a circle.
write('public/icon-192.png', 192, 0.19);
write('public/icon-512.png', 512, 0.19);
// iOS applies its own rounded-rect mask with far less cropping.
write('app/apple-icon.png', 180, 0.13);
