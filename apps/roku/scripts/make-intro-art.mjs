// Draws geometric procedural shapes for franchise intros (no raster logos or film imagery).
// Shapes only, no logos or film imagery. Rebuild with: node apps/roku/scripts/make-intro-art.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'images', 'intro');
const TAU = Math.PI * 2;
const clamp = (v) => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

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

function encodePngRgba(width, height, getPixel) {
  const rawRowLen = width * 4;
  const rows = Buffer.alloc((rawRowLen + 1) * height);
  const raw = Buffer.alloc(rawRowLen);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = getPixel(x, y);
      const o = x * 4;
      raw[o] = Math.round(clamp(r) * 255);
      raw[o + 1] = Math.round(clamp(g) * 255);
      raw[o + 2] = Math.round(clamp(b) * 255);
      raw[o + 3] = Math.round(clamp(a) * 255);
    }
    const rowOut = y * (rawRowLen + 1);
    rows[rowOut] = 1; // Sub filter for compact zlib compression
    for (let i = 0; i < rawRowLen; i++) {
      const left = i >= 4 ? raw[i - 4] : 0;
      rows[rowOut + 1 + i] = (raw[i] - left) & 0xff;
    }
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

function encodePng(width, height, alpha) {
  return encodePngRgba(width, height, (x, y) => [1, 1, 1, alpha(x, y)]);
}

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function cubicPts(p0, p1, p2, p3, steps) {
  const out = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return out;
}

function rasterizeCanvas(sizeW, sizeH, shapes, superSample = 2) {
  const W = sizeW * superSample;
  const H = sizeH * superSample;
  const rBuf = new Float32Array(W * H);
  const gBuf = new Float32Array(W * H);
  const bBuf = new Float32Array(W * H);
  const aBuf = new Float32Array(W * H);
  const cx = W * 0.5;
  const cy = H * 0.5;
  const sc = Math.min(W, H) * 0.45;

  const paintPoly = (pts, colorFn) => {
    const pxPts = pts.map(([x, y]) => [cx + x * sc, cy + y * sc]);
    let minY = H, maxY = 0;
    for (const [, y] of pxPts) {
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const y0 = Math.max(0, Math.floor(minY));
    const y1 = Math.min(H - 1, Math.ceil(maxY));
    for (let y = y0; y <= y1; y++) {
      const py = y + 0.5;
      const xs = [];
      for (let i = 0; i < pxPts.length; i++) {
        const a = pxPts[i];
        const b = pxPts[(i + 1) % pxPts.length];
        if ((a[1] <= py && b[1] > py) || (b[1] <= py && a[1] > py)) {
          xs.push(a[0] + ((py - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
        }
      }
      xs.sort((u, v) => u - v);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const x0 = Math.max(0, Math.ceil(xs[k] - 0.5));
        const x1 = Math.min(W - 1, Math.floor(xs[k + 1] - 0.5));
        for (let x = x0; x <= x1; x++) {
          const ux = (x + 0.5 - cx) / sc;
          const uy = (py - cy) / sc;
          const [cr, cg, cb, ca] = colorFn(ux, uy);
          const idx = y * W + x;
          const inv = 1 - ca;
          rBuf[idx] = cr * ca + rBuf[idx] * inv;
          gBuf[idx] = cg * ca + gBuf[idx] * inv;
          bBuf[idx] = cb * ca + bBuf[idx] * inv;
          aBuf[idx] = ca + aBuf[idx] * inv;
        }
      }
    }
  };

  const paintStroke = (pts, closed, halfW, colorFn) => {
    const segs = [];
    const n = closed ? pts.length : pts.length - 1;
    for (let i = 0; i < n; i++) segs.push([pts[i], pts[(i + 1) % pts.length]]);
    for (let y = 0; y < H; y++) {
      const uy = (y + 0.5 - cy) / sc;
      for (let x = 0; x < W; x++) {
        const ux = (x + 0.5 - cx) / sc;
        let minD2 = halfW * halfW * 4;
        for (const [a, b] of segs) {
          const vx = b[0] - a[0], vy = b[1] - a[1];
          const wx = ux - a[0], wy = uy - a[1];
          const len2 = vx * vx + vy * vy || 1e-6;
          const t = clamp((wx * vx + wy * vy) / len2);
          const dx = ux - (a[0] + vx * t);
          const dy = uy - (a[1] + vy * t);
          const d2 = dx * dx + dy * dy;
          if (d2 < minD2) minD2 = d2;
        }
        const d = Math.sqrt(minD2);
        const aa = 1 - smooth(halfW * 0.72, halfW * 1.15, d);
        if (aa <= 0.004) continue;
        const [cr, cg, cb, ca] = colorFn(ux, uy);
        const alpha = ca * aa;
        const idx = y * W + x;
        const inv = 1 - alpha;
        rBuf[idx] = cr * alpha + rBuf[idx] * inv;
        gBuf[idx] = cg * alpha + gBuf[idx] * inv;
        bBuf[idx] = cb * alpha + bBuf[idx] * inv;
        aBuf[idx] = alpha + aBuf[idx] * inv;
      }
    }
  };

  for (const s of shapes) {
    if (s.kind === 'poly') paintPoly(s.pts, s.color);
    else if (s.kind === 'stroke') paintStroke(s.pts, s.closed, s.halfW, s.color);
  }

  return encodePngRgba(sizeW, sizeH, (x, y) => {
    let r = 0, g = 0, b = 0, a = 0;
    const inv = 1 / (superSample * superSample);
    for (let sy = 0; sy < superSample; sy++) {
      for (let sx = 0; sx < superSample; sx++) {
        const idx = (y * superSample + sy) * W + (x * superSample + sx);
        r += rBuf[idx];
        g += gBuf[idx];
        b += bBuf[idx];
        a += aBuf[idx];
      }
    }
    a *= inv;
    if (a <= 0.002) return [0, 0, 0, 0];
    return [(r * inv) / a, (g * inv) / a, (b * inv) / a, a];
  });
}

// 1. Ring (compact 220x220): core circle + halo + inner fletch ring
const ringSize = 220;
const ringHalf = ringSize / 2;
const ring = encodePng(ringSize, ringSize, (x, y) => {
  const dx = x + 0.5 - ringHalf;
  const dy = y + 0.5 - ringHalf;
  const d = Math.hypot(dx, dy) / ringHalf;
  const outer = Math.max(1 - smooth(0.008, 0.02, Math.abs(d - 0.88)), 0.42 * (1 - smooth(0, 0.075, Math.abs(d - 0.88))));
  const inner = 0.55 * (1 - smooth(0.005, 0.014, Math.abs(d - 0.80)));
  const ang = Math.atan2(dy, dx);
  const tickPhase = Math.abs(Math.sin(ang * 24));
  const tickMask = (1 - smooth(0.88, 0.99, tickPhase)) * (1 - smooth(0.92, 0.96, d)) * smooth(0.89, 0.92, d);
  return Math.max(outer, inner, tickMask * 0.7) * (1 - smooth(0.96, 1, d));
});

// 2. Beam & Ember (compact alpha shapes)
const beam = encodePng(384, 24, (x, y) => {
  const dy = Math.abs(y + 0.5 - 12) / 12;
  const dx = Math.abs(x + 0.5 - 192) / 192;
  return Math.max(1 - smooth(0.03, 0.14, dy), 0.5 * (1 - smooth(0, 1, dy))) * (1 - smooth(0.32, 1, dx));
});
const ember = encodePng(40, 40, (x, y) => {
  const d = Math.hypot(x + 0.5 - 20, y + 0.5 - 20) / 20;
  return Math.max(1 - smooth(0.12, 0.34, d), 0.55 * (1 - smooth(0, 1, d)));
});

// 3. Radial spokes for burst (180x180 white alpha)
const spokes = encodePng(180, 180, (x, y) => {
  const dx = x + 0.5 - 90;
  const dy = y + 0.5 - 90;
  const d = Math.hypot(dx, dy) / 90;
  if (d > 0.98) return 0;
  const a = Math.atan2(dy, dx);
  const wave = Math.pow(Math.max(0, Math.cos(a * 9)), 14);
  return wave * (1 - smooth(0.15, 0.98, d)) * smooth(0.04, 0.18, d);
});

// 4. Parametric spread-wing bird pin geometry (gold/amber shaded)
const mirror = (pts) => pts.map(([x, y]) => [-x, y]);
function feather(root, angle, length, width, bow = 0.1) {
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const at = (along, side) => {
    const curve = bow * length * along * along;
    return [root[0] + ca * along * length - sa * (side + curve), root[1] + sa * along * length + ca * (side + curve)];
  };
  const out = [at(0, 0)];
  const prof = (k) => width * Math.pow(Math.sin(Math.PI * Math.min(1, k * 0.9 + 0.08)), 0.8);
  for (let i = 1; i <= 7; i++) out.push(at(i / 8, -prof(i / 8) / 2));
  out.push(at(1, 0));
  for (let i = 7; i >= 1; i--) out.push(at(i / 8, prof(i / 8) / 2));
  return out;
}
const deg = Math.PI / 180;
const pivot = [0.08, -0.14];
const fan = [[-52, 0.96, 0.115], [-36, 1.08, 0.12], [-20, 1.08, 0.12], [-5, 1.0, 0.115], [10, 0.88, 0.11], [25, 0.74, 0.105], [41, 0.58, 0.1], [58, 0.42, 0.095]];
const wingR = fan.map(([a, l, wd]) => feather(pivot, a * deg, l, wd, 0.16));
const wingL = wingR.map(mirror);
const cover = [[0, -0.2], ...cubicPts([0, -0.2], [0.18, -0.46], [0.48, -0.52], [0.66, -0.34], 8), ...cubicPts([0.66, -0.34], [0.58, -0.2], [0.4, -0.08], [0.2, 0], 6), [0, 0.04]];
const bodyR = [[0.06, -0.27], [0.1, -0.12], [0.105, 0.06], [0.08, 0.26], [0.04, 0.38]];
const body = [...bodyR, [0, 0.42], ...mirror(bodyR).reverse()];
const tail = [[90, 0.58, 0.1], [72, 0.52, 0.095], [108, 0.52, 0.095], [56, 0.38, 0.085], [124, 0.38, 0.085]].map(([a, l, wd]) => feather([0, 0.32], a * deg, l, wd, 0));
const head = Array.from({ length: 16 }, (_, i) => [Math.cos((i / 16) * TAU) * 0.085, -0.34 + Math.sin((i / 16) * TAU) * 0.085]);
const beak = [[-0.03, -0.405], [0, -0.6], [0.03, -0.405]];
const crest = [[-0.01, -0.41], [-0.1, -0.52], [-0.03, -0.43]];
const goldFill = (_ux, uy) => {
  const k = clamp((uy + 0.65) / 1.55);
  return [lerp(1.0, 0.72, k), lerp(0.95, 0.34, k), lerp(0.80, 0.06, k), 1.0];
};
const birdShapes = [...tail, ...wingR, ...wingL, mirror(cover), cover, body, head, beak, crest].map((pts) => ({ kind: 'poly', pts, color: goldFill }));
for (const side of [1, -1]) {
  for (const [x0, y0, x1, y1] of [[0.12, -0.12, 0.86, -0.2], [0.14, -0.06, 0.8, 0], [0.16, 0.02, 0.62, 0.13], [0.18, 0.1, 0.44, 0.22]]) {
    birdShapes.push({ kind: 'stroke', pts: [[x0 * side, y0], [x1 * side, y1]], closed: false, halfW: 0.011, color: () => [0.22, 0.08, 0.01, 0.85] });
  }
}
const bird = rasterizeCanvas(200, 200, birdShapes, 2);

// 5. Doom faceplate halves (112x196 each): symmetrical steel armor plates
const faceHalf = [
  [0, -0.66],
  ...cubicPts([0, -0.66], [0.2, -0.67], [0.4, -0.54], [0.45, -0.3], 8),
  ...cubicPts([0.45, -0.3], [0.48, -0.12], [0.44, 0.12], [0.38, 0.27], 8),
  ...cubicPts([0.38, 0.27], [0.33, 0.43], [0.16, 0.56], [0, 0.61], 8),
];
const hoodHalf = [
  [0, -0.96],
  ...cubicPts([0, -0.96], [0.48, -0.94], [0.8, -0.58], [0.82, -0.10], 10),
  ...cubicPts([0.82, -0.10], [0.84, 0.28], [0.94, 0.58], [1.0, 0.95], 8),
  [0, 0.95],
];
const eyeSocket = [[0.06, -0.12], [0.33, -0.25], [0.37, -0.17], [0.09, -0.04]];
const browPlate = [[0.03, -0.32], [0.41, -0.41], [0.43, -0.35], [0.05, -0.26]];
const noseHalf = [[0, -0.06], [0.05, 0.03], [0.075, 0.19], [0, 0.23]];
const renderMaskHalf = (leftSide) => encodePngRgba(112, 196, (x, y) => {
  const sx = leftSide ? (111 - x) : x;
  const ux = ((sx + 0.5) / 112) * 1.05;
  const uy = ((y + 0.5) / 196) * 2.0 - 1.0;
  const pip = (poly, px, py) => {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
      if (((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  };
  const inFace = pip(faceHalf, ux, uy);
  const inHood = pip(hoodHalf, ux, uy);
  if (!inFace && !inHood) return [0, 0, 0, 0];
  if (pip(eyeSocket, ux, uy)) return [0.01, 0.02, 0.015, 0.98];
  if (inFace) {
    if (pip(noseHalf, ux, uy)) return [0.01, 0.02, 0.015, 1];
    for (const [vy, vx1] of [[0.34, 0.2], [0.405, 0.17], [0.47, 0.13]]) {
      if (ux >= 0.05 && ux <= vx1 && Math.abs(uy - vy) < 0.014) return [0.02, 0.03, 0.025, 1];
    }
    let lit = clamp((leftSide ? 0.78 : 1.0) - (ux * 1.15 + (uy + 0.66) * 0.45));
    if (pip(browPlate, ux, uy)) lit *= 0.25;
    for (const [rx, ry] of [[0.36, -0.44], [0.435, -0.2], [0.37, 0.18], [0.27, 0.4], [0.12, 0.54], [0.14, -0.57], [0.3, -0.52]]) {
      const d = Math.hypot(ux - rx, uy - ry);
      if (d < 0.026) lit = Math.max(lit, 0.95 - (d / 0.026) * 0.7);
    }
    return [lerp(0.08, 0.66, lit), lerp(0.11, 0.75, lit), lerp(0.095, 0.70, lit), 1.0];
  }
  const hoodRimDist = Math.abs(ux - 0.82 * smooth(-0.98, 0.2, uy));
  const rim = uy < 0.35 && hoodRimDist < 0.035 ? (1 - smooth(0, 0.035, hoodRimDist)) * 0.65 : 0;
  const darkFade = clamp(1 - smooth(0.5, 0.94, uy));
  return [0.02 + rim * 0.12, 0.05 + rim * 0.85, 0.035 + rim * 0.32, darkFade * 0.95];
});
const maskHalf = renderMaskHalf(false);
const maskLeft = renderMaskHalf(true);

// 6. Glowing Doom eye slits (192x72 white/green-tinted alpha)
const eyes = encodePng(192, 72, (x, y) => {
  const nx = Math.abs((x + 0.5) / 192 - 0.5) * 2;
  const ny = ((y + 0.5) / 72) * 2 - 1;
  // Slanted glowing eye slit centered around nx in [0.16..0.72]
  const slopeY = -0.35 * (nx - 0.44);
  const dy = Math.abs(ny - slopeY);
  const inHoriz = smooth(0.14, 0.20, nx) * (1 - smooth(0.70, 0.78, nx));
  const core = (1 - smooth(0.08, 0.22, dy)) * inHoriz;
  const halo = (1 - smooth(0.12, 0.82, dy)) * smooth(0.08, 0.20, nx) * (1 - smooth(0.68, 0.88, nx)) * 0.55;
  return Math.max(core, halo);
});

// 7. Concentric mystic rune ring (320x320)
const randRune = makeRng(91);
const runeSegments = [];
const glyphCount = 28;
for (let i = 0; i < glyphCount; i++) {
  const ang = (i / glyphCount) * TAU;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const R = 0.82;
  const gs = 0.095;
  let gx = Math.floor(randRune() * 3), gy = Math.floor(randRune() * 5);
  const pts = [];
  for (let s = 0; s < 4; s++) {
    const lx = (gx / 2 - 0.5) * gs * 0.7;
    const ly = (0.5 - gy / 4) * gs * 1.4;
    pts.push([ca * (R + ly) - sa * lx, sa * (R + ly) + ca * lx]);
    gx = Math.floor(randRune() * 3);
    gy = Math.floor(randRune() * 5);
  }
  runeSegments.push({ kind: 'stroke', pts, closed: false, halfW: 0.0085, color: () => [0.68, 1.0, 0.78, 0.92] });
}
const runes = rasterizeCanvas(220, 220, runeSegments, 1);

// 8. Jagged electric arc bolt (240x80)
const randArc = makeRng(313);
let boltPts = [[-0.95, 0], [0.95, 0]];
for (let d = 0; d < 5; d++) {
  const next = [boltPts[0]];
  for (let i = 1; i < boltPts.length; i++) {
    const a = boltPts[i - 1], b = boltPts[i];
    const amp = 0.35 * Math.pow(0.6, d);
    next.push([(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5 + (randArc() - 0.5) * amp]);
    next.push(b);
  }
  boltPts = next;
}
const arc = rasterizeCanvas(240, 80, [{ kind: 'stroke', pts: boltPts, closed: false, halfW: 0.032, color: () => [0.75, 1.0, 0.84, 1.0] }], 1);

mkdirSync(outDir, { recursive: true });
const assets = { 'ring.png': ring, 'beam.png': beam, 'ember.png': ember, 'spokes.png': spokes, 'bird.png': bird, 'mask-half.png': maskHalf, 'mask-left.png': maskLeft, 'eyes.png': eyes, 'runes.png': runes, 'arc.png': arc };
let total = 0;
for (const [name, buf] of Object.entries(assets)) {
  writeFileSync(join(outDir, name), buf);
  total += buf.length;
  console.log(name.padEnd(14), buf.length, 'bytes');
}
console.log('Total intro art bytes:', total);
