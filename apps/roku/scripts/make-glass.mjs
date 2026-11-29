// Deterministic 3840-canvas materials, 2x 1080p with 4x4 supersampling.
// SDF edges, premultiplied integration and one upper-left light source.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'images', 'glass');
const SUPERSAMPLE = 4;
const clamp = v => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const white = a => [255, 255, 255, a];
const black = a => [0, 0, 0, a];
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length);
  head.write(type, 4, 'ascii');
  let crc = 0xffffffff;
  for (const b of Buffer.concat([head.subarray(4), data])) crc = crcTable[(crc ^ b) & 255] ^ (crc >>> 8);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([head, data, tail]);
}
export function encodePng(width, height, rgba) {
  const rows = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const pixels = Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4);
    pixels.copy(rows, y * (width * 4 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
function canvas(width, height) { return { width, height, data: Buffer.alloc(width * height * 4) }; }
function over(layers) {
  let r = 0, g = 0, b = 0, a = 0;
  for (const [lr, lg, lb, alpha] of layers) {
    const la = clamp(alpha);
    r = lr * la + r * (1 - la);
    g = lg * la + g * (1 - la);
    b = lb * la + b * (1 - la);
    a = la + a * (1 - la);
  }
  return [r, g, b, a];
}
function raster(w, h, sample) {
  const img = canvas(w, h);
  const count = SUPERSAMPLE ** 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sum = [0, 0, 0, 0];
      for (let sy = 0; sy < SUPERSAMPLE; sy++) {
        for (let sx = 0; sx < SUPERSAMPLE; sx++) {
          const p = sample(x + (sx + 0.5) / SUPERSAMPLE, y + (sy + 0.5) / SUPERSAMPLE);
          for (let c = 0; c < 4; c++) sum[c] += p[c];
        }
      }
      const i = (y * w + x) * 4;
      if (sum[3] > 0) {
        for (let c = 0; c < 3; c++) img.data[i + c] = Math.round(sum[c] / sum[3]);
      }
      img.data[i + 3] = Math.round(sum[3] / count * 255);
    }
  }
  return img;
}
function roundedRect(x, y, w, h, radius) {
  const qx = Math.abs(x - w / 2) - (w / 2 - radius);
  const qy = Math.abs(y - h / 2) - (h / 2 - radius);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
}
// Android/Roku black stretch/content guides with transparent corner pixels.
function nine(art, insetX, insetY) {
  const img = canvas(art.width + 2, art.height + 2);
  for (let y = 0; y < art.height; y++) {
    art.data.copy(img.data, ((y + 1) * img.width + 1) * 4, y * art.width * 4, (y + 1) * art.width * 4);
  }
  const mark = (x, y) => img.data.set([0, 0, 0, 255], (y * img.width + x) * 4);
  for (let x = insetX; x < art.width - insetX; x++) {
    mark(x + 1, 0);
    mark(x + 1, img.height - 1);
  }
  for (let y = insetY; y < art.height - insetY; y++) {
    mark(0, y + 1);
    mark(img.width - 1, y + 1);
  }
  return img;
}
const files = {};
for (const [shape, w, h, radius] of [
  ['panel', 256, 256, 40],
  ['pill', 192, 72, 36],
  ['tab', 160, 72, 24],
  ['chip', 120, 60, 30],
  ['card', 128, 128, 24],
]) {
  const shapeImage = (sample, margin = 0) => {
    const art = raster(w + margin * 2, h + margin * 2, (px, py) => {
      const x = px - margin;
      const y = py - margin;
      return over(sample(x, y, roundedRect(x, y, w, h, radius)));
    });
    const insetX = Math.min(radius + margin + 2, Math.floor(w / 2 + margin) - 4);
    const insetY = Math.min(radius + margin + 1, Math.floor(h / 2 + margin) - 2);
    return nine(art, insetX, insetY);
  };
  files[`${shape}-fill.9.png`] = shapeImage((x, y, d) => [white(d <= 0 ? 1 : 0)]);
  files[`${shape}-body.9.png`] = shapeImage((x, y, d) => [white(d <= 0 ? 0.05 * (1 - clamp(y / h)) + 0.01 * clamp(y / h) : 0)]);
  files[`${shape}-gloss.9.png`] = shapeImage((x, y, d) => {
    const u = (x - w * 0.43) / (w * 0.79);
    const edgeY = h * (-0.5 + 0.95 * Math.sqrt(Math.max(0, 1 - u * u)));
    const gloss = (0.14 - 0.12 * clamp(y / (h * 0.45))) * (1 - smooth(edgeY - 3, edgeY + 1, y));
    return [white(d <= 0 ? gloss : 0)];
  });
  function rim(x, y, d, focus) {
    if (d > 0) return [];
    const depth = -d;
    const light = clamp(1 - (x / w * 0.42 + y / h * 0.58));
    const counter = 0.15 * smooth(0.65, 1, (x / w + y / h) / 2);
    const highlight = 0.22 + 0.42 * light + counter;
    const stroke = Math.min(1, highlight * (focus ? 1.15 : 1)) * (1 - smooth(1.6, 2.8, depth));
    return [white(stroke)];
  }
  files[`${shape}.9.png`] = shapeImage((x, y, d) => rim(x, y, d, false));
  files[`${shape}-focus.9.png`] = shapeImage((x, y, d) => rim(x, y, d, true));
  if (shape === 'pill') {
    files['pill-thumb.9.png'] = shapeImage((x, y, d) => rim(x, y, d, true));
    files['pill-accent.9.png'] = shapeImage((x, y, d) => rim(x, y, d, true));
  }
  files[`${shape}-shadow.9.png`] = shapeImage((x, y) => {
    const d = roundedRect(x, y - 10, w, h, radius);
    return [black(0.28 * Math.exp(-(Math.max(0, d) ** 2) / (2 * 16 ** 2)))];
  }, 72);
  // Crisp Windows-style focus ring (0.18rem width, 0.14rem offset in tokens::kFocusRing colour).
  files[`${shape}-focus-glow.9.png`] = shapeImage((x, y, d) => [white(d > 3.2 && d < 9.6 ? smooth(3.2, 4.4, d) * (1 - smooth(8.4, 9.6, d)) * 0.96 : 0)], 48);
}
// Crisp focus ring for posters and inputs (inset kept small so even compact tiles fit).
files['focus-ring.9.png'] = nine(raster(96, 96, (x, y) => {
  const d = roundedRect(x - 16, y - 16, 64, 64, 24);
  const ring = d > 2.2 && d < 7.8 ? smooth(2.2, 3.4, d) * (1 - smooth(6.6, 7.8, d)) : 0;
  return over([white(ring * 0.96)]);
}), 42, 42);
files['focus-glow.9.png'] = files['card-focus-glow.9.png'];
files['progress.9.png'] = nine(raster(32, 8, (x, y) => over([white(roundedRect(x, y, 32, 8, 4) <= 0 ? 1 : 0)])), 5, 3);
for (const warm of [false, true]) {
  const size = 512;
  files[warm ? 'orb-account.png' : 'orb.png'] = raster(size, size, (x, y) => {
    const nx = (x - 256) / 256, ny = (y - 256) / 256;
    const r = Math.hypot(nx, ny);
    if (r >= 1) return [0, 0, 0, 0];
    const depth = (1 - r) * 256;
    const body = 0.06 + 0.2 * Math.exp(-((nx + 0.12) ** 2 / 0.72 + (ny + 0.54) ** 2 / 0.5));
    const hotspotRadius = Math.hypot((nx + 0.4) / 0.59, (ny + 0.65) / 0.28);
    const hotspot = 0.85 * Math.max(0, 1 - hotspotRadius) ** 1.6;
    const crescent = 0.35 * Math.exp(-(((depth - 9) / 7) ** 2)) * clamp((nx + ny + 0.3) / 1.5);
    const rim = (0.15 + 0.65 * clamp(0.5 - nx * 0.35 - ny * 0.45)) * (1 - smooth(1.5, 4, depth));
    const reflection = 0.07 * Math.exp(-(((ny - 0.57 - nx * 0.06) / 0.055) ** 2)) * (1 - r);
    const tint = warm ? [245, 231, 213, body] : [214, 231, 245, body];
    return over([tint, white(0.14 * r ** 7), black(0.18 * Math.exp(-(((depth - 5) / 2) ** 2))), white(reflection), white(hotspot), [255, 241, 224, crescent], white(rim)]);
  });
}
files['orb-halo.png'] = raster(640, 640, (x, y) => {
  const d = Math.hypot(x - 320, y - 320) - 256;
  return over([[255, 237, 215, d > 0 ? 0.3 * Math.exp(-d * d / (2 * 16 ** 2)) : 0], white(Math.abs(d) < 1.5 ? 0.95 : 0)]);
});
files['ellipse.png'] = raster(1024, 512, (x, y) => {
  const nx = (x - 512) / 512, ny = (y - 256) / 256;
  const r = Math.hypot(nx, ny), depth = (1 - r) * 256;
  if (r > 1) return [0, 0, 0, 0];
  const rim = (0.15 + 0.4 * clamp(0.5 - ny * 0.5 - nx * 0.15)) * (1 - smooth(0.4, 1.8, depth));
  return over([white(0.05), white(0.035 * (1 - r) * (1 - ny) / 2), white(rim)]);
});
files['spoke.png'] = raster(512, 24, (x, y) => {
  const d = Math.abs(y - 12), ends = smooth(0, 28, x) * smooth(0, 28, 512 - x);
  return over([white(0.15 * Math.exp(-d * d / 22) * ends), white(0.75 * (1 - smooth(2.5, 3.5, d)) * ends)]);
});
files['highlight.png'] = files['pill-gloss.9.png'];
files['dot.png'] = raster(32, 32, (x, y) => over([white(Math.hypot(x - 16, y - 16) <= 16 ? 1 : 0)]));
for (const [name, w, h, radius] of [
  ['mask-wide.png', 800, 450, 27],
  ['mask-portrait.png', 560, 840, 40],
  ['mask-avatar.png', 144, 144, 72],
]) {
  files[name] = raster(w, h, (x, y) => over([white(roundedRect(x, y, w, h, radius) <= 0 ? 1 : 0)]));
}
// TVM orbit: glass ring, a tapered comet arc, and three trailing particles.
files['orbit-ring.png'] = raster(320, 320, (x, y) => {
  const d = Math.hypot(x - 160, y - 160) - 146;
  const light = clamp(1 - (x + y) / 640);
  return over([white(Math.abs(d) < 5 ? .12 : 0), black(d > -5 && d < -3 ? .22 : 0), white(Math.abs(d) < 1.3 ? .18 + .5 * light : 0)]);
});
files['orbit-comet.png'] = raster(320, 320, (x, y) => {
  const dx = x - 160, dy = y - 160;
  const radius = Math.hypot(dx, dy), a = (Math.atan2(dy, dx) + Math.PI * 2) % (Math.PI * 2);
  let alpha = 0;
  if (a < 1.25) alpha = Math.exp(-(((radius - 146) / 3.5) ** 2)) * (1 - a / 1.25);
  for (let i = 0; i < 3; i++) {
    const t = 1.4 + i * .18;
    const d = Math.hypot(dx - Math.cos(t) * 146, dy - Math.sin(t) * 146);
    alpha = Math.max(alpha, (1 - i * .22) * Math.exp(-d * d / 8));
  }
  return over([white(alpha)]);
});
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(outDir, { recursive: true });
  for (const [name, img] of Object.entries(files)) {
    const png = encodePng(img.width, img.height, img.data);
    writeFileSync(join(outDir, name), png);
    console.log(`${name} ${img.width}x${img.height} ${png.length} bytes`);
  }
}
