/**
 * Generate crisp, centred TVM manifest icons, splash screens (up to 3840x2160),
 * and 4K (3840x2160) startup animation layers from native/assets/tvm-icon.png.
 * Pure Node (built-in zlib only) using PNG Up/Sub filtering for compact size.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync, inflateSync } from "node:zlib";

const rokuRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = join(rokuRoot, "..", "..");
const sourceIconPath = join(repoRoot, "native", "assets", "tvm-icon.png");

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc ^= buf[i];
    for (let b = 0; b < 8; b += 1) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const header = Buffer.alloc(8);
  header.writeUInt32BE(data.length, 0);
  header.write(type, 4, 4, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([header.subarray(4, 8), data])), 0);
  return Buffer.concat([header, data, crc]);
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePng(buf) {
  let off = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idats = [];
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString("ascii", off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === "IDAT") {
      idats.push(data);
    } else if (type === "IEND") {
      break;
    }
    off += 12 + len;
  }
  if (bitDepth !== 8 || (colorType !== 6 && colorType !== 2)) {
    throw new Error(`Unsupported source PNG format: bitDepth=${bitDepth} colorType=${colorType}`);
  }
  const bpp = colorType === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idats));
  const stride = width * bpp;
  const recon = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const srcRow = y * (stride + 1) + 1;
    const dstRow = y * stride;
    for (let x = 0; x < stride; x += 1) {
      const val = raw[srcRow + x];
      const a = x >= bpp ? recon[dstRow + x - bpp] : 0;
      const b = y > 0 ? recon[dstRow - stride + x] : 0;
      const c = x >= bpp && y > 0 ? recon[dstRow - stride + x - bpp] : 0;
      let out = val;
      if (filter === 1) out = (val + a) & 0xff;
      else if (filter === 2) out = (val + b) & 0xff;
      else if (filter === 3) out = (val + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) out = (val + paeth(a, b, c)) & 0xff;
      recon[dstRow + x] = out;
    }
  }
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0, j = 0; i < width * height; i += 1, j += bpp) {
    rgba[i * 4] = recon[j];
    rgba[i * 4 + 1] = recon[j + 1];
    rgba[i * 4 + 2] = recon[j + 2];
    rgba[i * 4 + 3] = bpp === 4 ? recon[j + 3] : 255;
  }
  return { width, height, data: rgba };
}

function encodePng(width, height, rgba, opaque = false) {
  const bpp = opaque ? 3 : 4;
  const stride = width * bpp;
  const raw = Buffer.alloc((stride + 1) * height);
  // Use PNG Sub (1) on row 0 and Up (2) on subsequent rows: great compression for smooth gradients.
  for (let y = 0; y < height; y += 1) {
    const outRow = y * (stride + 1);
    const filter = y === 0 ? 1 : 2;
    raw[outRow] = filter;
    for (let x = 0; x < width; x += 1) {
      const si = (y * width + x) * 4;
      const pi = y > 0 ? ((y - 1) * width + x) * 4 : -1;
      const li = x > 0 ? (y * width + (x - 1)) * 4 : -1;
      for (let c = 0; c < bpp; c += 1) {
        const v = rgba[si + c];
        const ref = filter === 1 ? (li >= 0 ? rgba[li + c] : 0) : (pi >= 0 ? rgba[pi + c] : 0);
        raw[outRow + 1 + x * bpp + c] = (v - ref) & 0xff;
      }
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = opaque ? 2 : 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", deflateSync(raw, { level: 9 })),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

// Load source 1024x1024 icon and extract the white logo alpha mask cleanly against its gradient.
const src = decodePng(readFileSync(sourceIconPath));

// Sample top and bottom rows of the source icon to get the exact TVM violet-to-cyan horizontal gradient.
const gradTop = new Float32Array(src.width * 3);
const gradBot = new Float32Array(src.width * 3);
for (let x = 0; x < src.width; x += 1) {
  const ti = (2 * src.width + x) * 4;
  const bi = ((src.height - 3) * src.width + x) * 4;
  gradTop[x * 3] = src.data[ti];
  gradTop[x * 3 + 1] = src.data[ti + 1];
  gradTop[x * 3 + 2] = src.data[ti + 2];
  gradBot[x * 3] = src.data[bi];
  gradBot[x * 3 + 1] = src.data[bi + 1];
  gradBot[x * 3 + 2] = src.data[bi + 2];
}

function sampleGradient(u, v) {
  const fx = Math.max(0, Math.min(1, u)) * (src.width - 1);
  const x0 = Math.floor(fx);
  const x1 = Math.min(src.width - 1, x0 + 1);
  const tx = fx - x0;
  const ty = Math.max(0, Math.min(1, v));
  const r0 = gradTop[x0 * 3] * (1 - tx) + gradTop[x1 * 3] * tx;
  const g0 = gradTop[x0 * 3 + 1] * (1 - tx) + gradTop[x1 * 3 + 1] * tx;
  const b0 = gradTop[x0 * 3 + 2] * (1 - tx) + gradTop[x1 * 3 + 2] * tx;
  const r1 = gradBot[x0 * 3] * (1 - tx) + gradBot[x1 * 3] * tx;
  const g1 = gradBot[x0 * 3 + 1] * (1 - tx) + gradBot[x1 * 3 + 1] * tx;
  const b1 = gradBot[x0 * 3 + 2] * (1 - tx) + gradBot[x1 * 3 + 2] * tx;
  return [
    r0 * (1 - ty) + r1 * ty,
    g0 * (1 - ty) + g1 * ty,
    b0 * (1 - ty) + b1 * ty,
  ];
}

// Compute alpha mask of the white TVM logo + swoosh + star, and find its exact tight bounding box.
const logoAlpha = new Float32Array(src.width * src.height);
let minX = src.width, minY = src.height, maxX = 0, maxY = 0;
for (let y = 0; y < src.height; y += 1) {
  const v = y / (src.height - 1);
  for (let x = 0; x < src.width; x += 1) {
    const u = x / (src.width - 1);
    const [br, bg, bb] = sampleGradient(u, v);
    const i = (y * src.width + x) * 4;
    const dr = 255 - br;
    const dg = 255 - bg;
    const db = 255 - bb;
    // Project pixel delta onto (white - bg) vector for accurate anti-aliased alpha recovery.
    const denom = dr * dr + dg * dg + db * db;
    let a = 0;
    if (denom > 1) {
      const num = (src.data[i] - br) * dr + (src.data[i + 1] - bg) * dg + (src.data[i + 2] - bb) * db;
      a = Math.max(0, Math.min(1, num / denom));
    }
    if (a < 0.03) a = 0;
    else if (a > 0.97) a = 1;
    logoAlpha[y * src.width + x] = a;
    if (a > 0.1) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
}

const cropW = maxX - minX + 1;
const cropH = maxY - minY + 1;

function sampleLogoAlpha(nx, ny) {
  // nx, ny in [0, 1] inside the tight logo bounding box
  if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return 0;
  const sx = minX + nx * (cropW - 1);
  const sy = minY + ny * (cropH - 1);
  const x0 = Math.floor(sx);
  const y0 = Math.floor(sy);
  const x1 = Math.min(src.width - 1, x0 + 1);
  const y1 = Math.min(src.height - 1, y0 + 1);
  const fx = sx - x0;
  const fy = sy - y0;
  const a00 = logoAlpha[y0 * src.width + x0];
  const a10 = logoAlpha[y0 * src.width + x1];
  const a01 = logoAlpha[y1 * src.width + x0];
  const a11 = logoAlpha[y1 * src.width + x1];
  return (a00 * (1 - fx) + a10 * fx) * (1 - fy) + (a01 * (1 - fx) + a11 * fx) * fy;
}

function renderBrandRect(width, height, logoWidthFrac) {
  const rgba = Buffer.alloc(width * height * 4);
  const targetW = width * logoWidthFrac;
  const targetH = targetW * (cropH / cropW);
  const x0 = (width - targetW) / 2;
  const y0 = (height - targetH) / 2;

  for (let y = 0; y < height; y += 1) {
    const v = y / Math.max(1, height - 1);
    for (let x = 0; x < width; x += 1) {
      const u = x / Math.max(1, width - 1);
      const [br, bg, bb] = sampleGradient(u, v);
      const nx = (x - x0) / targetW;
      const ny = (y - y0) / targetH;
      const a = sampleLogoAlpha(nx, ny);
      const idx = (y * width + x) * 4;
      rgba[idx] = Math.round(br * (1 - a) + 255 * a);
      rgba[idx + 1] = Math.round(bg * (1 - a) + 255 * a);
      rgba[idx + 2] = Math.round(bb * (1 - a) + 255 * a);
      rgba[idx + 3] = 255;
    }
  }
  return encodePng(width, height, rgba, true);
}

// 4K (3840x2160) startup animation layers — rendered natively at 3840x2160.
function renderBootBg4k() {
  const W = 3840, H = 2160;
  const rgba = Buffer.alloc(W * H * 4);
  const cx = W * 0.5, cy = H * 0.48;
  const rx = W * 0.46, ry = H * 0.52;
  for (let y = 0; y < H; y += 1) {
    const dy = (y - cy) / ry;
    const dy2 = dy * dy;
    for (let x = 0; x < W; x += 1) {
      const dx = (x - cx) / rx;
      const d = Math.sqrt(dx * dx + dy2);
      const glow = Math.max(0, 1 - d);
      const g2 = glow * glow;
      // Deep TVM dark indigo (#070A18) blooming into violet-blue (#1B2E78) at centre
      const r = Math.min(255, Math.round(7 + g2 * 36 + (x < cx ? g2 * 18 : 0)));
      const g = Math.min(255, Math.round(10 + g2 * 44 + (x >= cx ? g2 * 22 : 0)));
      const b = Math.min(255, Math.round(24 + g2 * 116));
      const idx = (y * W + x) * 4;
      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = 255;
    }
  }
  return encodePng(W, H, rgba, true);
}

function renderBootRing4k() {
  const W = 3840, H = 2160;
  const rgba = Buffer.alloc(W * H * 4);
  const cx = W * 0.5, cy = H * 0.46;
  const radius = 560;
  const thickness = 10;
  const haloWidth = 110;
  for (let y = 0; y < H; y += 1) {
    const dy = y - cy;
    const dy2 = dy * dy;
    if (Math.abs(dy) > radius + haloWidth + 10) continue;
    for (let x = 0; x < W; x += 1) {
      const dx = x - cx;
      if (Math.abs(dx) > radius + haloWidth + 10) continue;
      const dist = Math.sqrt(dx * dx + dy2);
      const delta = Math.abs(dist - radius);
      if (delta > haloWidth) continue;
      const core = Math.max(0, 1 - delta / thickness);
      const halo = Math.max(0, 1 - delta / haloWidth);
      const alpha = Math.min(1, core * 0.92 + halo * halo * 0.34);
      if (alpha <= 0.004) continue;
      const idx = (y * W + x) * 4;
      rgba[idx] = Math.round(110 + core * 145);
      rgba[idx + 1] = Math.round(190 + core * 65);
      rgba[idx + 2] = 255;
      rgba[idx + 3] = Math.round(alpha * 255);
    }
  }
  return encodePng(W, H, rgba, false);
}

function renderBootLogo4k() {
  const W = 3840, H = 2160;
  const rgba = Buffer.alloc(W * H * 4);
  const targetW = 1440;
  const targetH = targetW * (cropH / cropW);
  const x0 = (W - targetW) / 2;
  const y0 = (H - targetH) / 2 - 110;
  const cx = W * 0.5, cy = y0 + targetH * 0.5;
  const rx = targetW * 0.65, ry = targetH * 0.85;

  const minPy = Math.max(0, Math.floor(cy - ry));
  const maxPy = Math.min(H - 1, Math.ceil(cy + ry));
  const minPx = Math.max(0, Math.floor(cx - rx));
  const maxPx = Math.min(W - 1, Math.ceil(cx + rx));

  for (let y = minPy; y <= maxPy; y += 1) {
    const dy = (y - cy) / ry;
    const ny = (y - y0) / targetH;
    for (let x = minPx; x <= maxPx; x += 1) {
      const dx = (x - cx) / rx;
      const d = Math.sqrt(dx * dx + dy * dy);
      const halo = Math.max(0, 1 - d);
      const haloA = halo * halo * halo * 0.42;
      const nx = (x - x0) / targetW;
      const a = sampleLogoAlpha(nx, ny);
      const outA = a + haloA * (1 - a);
      if (outA <= 0.004) continue;
      const idx = (y * W + x) * 4;
      const r = (255 * a + 74 * haloA * (1 - a)) / outA;
      const g = (255 * a + 160 * haloA * (1 - a)) / outA;
      const b = (255 * a + 255 * haloA * (1 - a)) / outA;
      rgba[idx] = Math.round(r);
      rgba[idx + 1] = Math.round(g);
      rgba[idx + 2] = Math.round(b);
      rgba[idx + 3] = Math.round(outA * 255);
    }
  }
  return encodePng(W, H, rgba, false);
}

function writeOut(rel, buf) {
  const full = join(rokuRoot, rel);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, buf);
  console.log(`Wrote ${rel} (${(buf.length / 1024).toFixed(1)} KB)`);
}

writeOut("images/icon_focus_fhd.png", renderBrandRect(540, 405, 0.78));
writeOut("images/icon_focus_hd.png", renderBrandRect(290, 218, 0.78));
writeOut("images/icon_focus_sd.png", renderBrandRect(246, 140, 0.70));
writeOut("images/splash_uhd.png", renderBrandRect(3840, 2160, 0.44));
writeOut("images/splash_fhd.png", renderBrandRect(1920, 1080, 0.44));
writeOut("images/splash_hd.png", renderBrandRect(1280, 720, 0.44));
writeOut("images/splash_sd.png", renderBrandRect(720, 480, 0.50));
writeOut("images/intro/boot-bg-4k.png", renderBootBg4k());
writeOut("images/intro/boot-ring-4k.png", renderBootRing4k());
writeOut("images/intro/boot-logo-4k.png", renderBootLogo4k());
