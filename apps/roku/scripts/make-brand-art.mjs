/**
 * Generate crisp, centred TVM manifest icons, splash screens (up to 3840x2160),
 * and 4K (3840x2160) LogoReveal shooting-star startup animation layers matching
 * Windows native/src/ui/logo_reveal.cpp and native/src/ui/logo_geometry.h.
 * Pure Node (built-in zlib only) using PNG Up/Sub filtering for compact size.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

const src = decodePng(readFileSync(sourceIconPath));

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

// ============================================================================
// Exact Geometry from native/src/ui/logo_geometry.h & logo_reveal.cpp at 4K
// ============================================================================

const kLetterT = [
  183.5, 426.5, 181.5, 429.5, 181.5, 474.0, 183.0, 476.2, 185.5, 477.2, 241.2, 477.2,
  242.2, 478.5, 242.2, 623.5, 243.8, 625.2, 246.0, 626.0, 296.0, 626.0, 299.0, 625.2,
  301.0, 622.5, 301.0, 478.0, 301.8, 477.2, 353.5, 477.2, 355.0, 476.8, 357.2, 473.8,
  357.5, 429.8, 356.8, 428.0, 355.2, 426.5, 353.2, 425.8, 185.5, 425.8,
];

const kLetterV = [
  365.2, 428.0, 364.2, 431.2, 368.0, 440.0, 458.0, 624.8, 459.2, 625.8, 497.0, 625.5,
  585.2, 447.2, 592.5, 431.8, 592.8, 429.5, 592.0, 427.8, 590.2, 426.2, 535.0, 426.5,
  525.0, 444.5, 477.5, 539.0, 476.5, 539.5, 425.2, 427.5, 423.0, 426.0, 367.8, 426.2,
];

const kLetterM = [
  601.2, 428.8, 600.5, 431.0, 600.5, 622.8, 601.5, 624.5, 603.8, 625.8, 652.2, 625.8,
  654.2, 625.2, 656.0, 623.0, 656.0, 531.2, 656.8, 525.5, 664.0, 532.5, 713.5, 585.5,
  714.2, 585.5, 768.2, 524.2, 769.2, 525.8, 769.2, 622.2, 769.8, 623.8, 772.0, 625.5,
  823.8, 625.8, 825.8, 625.2, 827.8, 623.5, 828.0, 430.2, 826.2, 427.5, 816.2, 426.8,
  772.0, 426.8, 770.5, 427.5, 711.2, 499.8, 709.8, 499.0, 665.2, 444.8, 649.8, 427.0,
  604.8, 426.8, 602.8, 427.2,
];

const kTrailLower = [
  69.8, 681.0, 71.5, 689.0, 76.0, 698.8, 82.5, 707.2, 88.5, 712.8, 98.2, 719.5,
  108.8, 725.0, 120.2, 729.8, 136.8, 734.8, 155.5, 739.0, 172.2, 741.5, 190.0, 743.5,
  208.0, 744.5, 251.2, 744.8, 275.5, 743.8, 303.5, 741.5, 354.2, 735.8, 393.8, 729.8,
  408.0, 726.8, 415.5, 725.8, 439.2, 721.0, 472.2, 713.5, 532.2, 697.8, 575.2, 684.8,
  653.8, 657.5, 705.0, 637.2, 741.2, 621.2, 743.5, 619.8, 751.2, 616.5, 753.0, 615.0,
  737.0, 621.8, 733.5, 622.5, 725.2, 626.0, 689.5, 638.5, 687.2, 639.8, 679.5, 642.0,
  675.8, 643.8, 667.5, 646.0, 645.2, 653.8, 623.0, 660.2, 600.2, 667.8, 576.5, 674.2,
  571.8, 676.0, 533.0, 686.0, 499.5, 693.8, 453.0, 703.0, 421.2, 708.2, 383.2, 713.2,
  354.5, 716.0, 326.0, 717.5, 287.8, 717.8, 267.2, 717.0, 235.5, 714.0, 216.5, 711.0,
  198.5, 707.0, 197.2, 706.2, 184.5, 703.0, 180.0, 701.0, 174.8, 699.5, 162.5, 694.0,
  155.0, 690.0, 147.8, 685.2, 137.2, 676.0, 129.8, 666.0, 127.0, 659.8, 124.8, 652.5,
  124.0, 648.0, 124.0, 639.2, 125.8, 629.5, 128.8, 620.8, 131.8, 614.2, 137.8, 603.2,
  149.5, 586.5, 164.8, 568.8, 182.8, 550.5, 200.5, 534.2, 227.0, 512.8, 228.2, 511.0,
  205.5, 524.5, 185.5, 537.5, 157.0, 558.2, 133.8, 577.5, 119.8, 590.5, 110.0, 600.5,
  97.5, 614.8, 89.8, 625.0, 85.0, 632.0, 77.2, 645.8, 72.8, 656.5, 70.5, 664.5,
  69.5, 674.8,
];

const kTrailRight = [
  901.5, 364.5, 911.5, 375.8, 923.5, 393.0, 927.8, 400.8, 933.2, 414.5, 935.5, 422.8,
  937.2, 435.5, 936.8, 447.2, 935.5, 455.5, 933.5, 463.5, 927.5, 480.0, 919.5, 495.8,
  913.2, 505.5, 904.0, 518.0, 888.0, 536.0, 873.2, 550.0, 859.5, 561.5, 842.0, 575.0,
  841.8, 588.8, 842.2, 591.2, 866.8, 577.8, 886.5, 565.2, 907.0, 550.5, 926.2, 534.0,
  937.2, 523.0, 947.0, 511.5, 951.5, 505.2, 957.5, 495.8, 963.8, 483.0, 967.8, 471.8,
  969.8, 462.8, 970.8, 453.0, 970.8, 444.8, 969.8, 435.5, 967.8, 427.0, 965.2, 420.0,
  959.5, 408.2, 949.2, 394.5, 943.2, 388.5, 935.0, 381.8, 920.0, 372.2, 911.5, 368.0,
];

const kTrailUpper = [
  864.0, 317.5, 863.0, 317.5, 859.0, 321.5, 852.2, 325.8, 843.0, 329.8, 836.8, 331.2,
  820.5, 334.0, 795.5, 336.2, 787.2, 337.8, 766.2, 340.2, 735.2, 345.8, 731.5, 346.0,
  728.5, 347.0, 711.5, 350.0, 704.0, 352.0, 688.2, 355.0, 635.2, 368.2, 590.0, 382.0,
  554.8, 394.2, 508.8, 412.0, 502.2, 415.2, 497.5, 416.8, 487.2, 421.5, 484.5, 422.2,
  481.5, 424.0, 475.8, 426.0, 470.5, 429.0, 472.2, 428.8, 488.5, 422.0, 497.2, 419.2,
  503.5, 416.5, 513.8, 413.2, 526.0, 408.5, 558.0, 397.8, 597.0, 385.8, 648.8, 372.2,
  655.0, 371.2, 678.5, 365.8, 681.5, 365.5, 686.8, 364.0, 717.2, 358.2, 735.2, 355.8,
  743.8, 354.0, 778.8, 349.8, 807.0, 347.8, 829.5, 347.8, 841.8, 349.2, 850.0, 351.8,
  855.2, 354.2, 860.8, 358.2, 863.5, 361.2, 864.2, 361.2, 859.8, 356.0, 855.0, 351.8,
  848.8, 347.2, 841.8, 344.0, 841.8, 335.0, 848.8, 331.5, 855.0, 327.0, 859.8, 322.5,
];

const kCentreLower = [
  228.2, 511.0, 196.3, 533.9, 165.8, 558.7, 137.6, 586.1, 113.7, 617.1, 100.3, 653.6,
  111.9, 690.0, 143.6, 712.3, 181.1, 723.8, 219.9, 729.4, 259.2, 731.2, 298.4, 730.6,
  337.6, 727.8, 376.6, 723.3, 415.5, 717.7, 454.1, 710.4, 492.5, 702.0, 530.6, 692.4,
  568.4, 681.8, 605.9, 670.1, 643.2, 657.8, 680.3, 644.7, 716.9, 630.5, 753.0, 615.0,
];

const kCentreRight = [
  842.2, 591.2, 849.1, 580.6, 859.0, 572.9, 869.4, 565.7, 879.6, 558.2, 889.5, 550.3,
  899.0, 542.1, 908.2, 533.4, 917.0, 524.3, 925.2, 514.7, 932.8, 504.6, 939.5, 493.9,
  945.0, 482.6, 949.4, 470.7, 952.3, 458.4, 953.5, 445.9, 952.7, 433.3, 949.6, 421.0,
  944.9, 409.3, 938.5, 398.4, 930.7, 388.5, 921.6, 379.7, 912.0, 371.5, 901.5, 364.5,
];

const kCentreUpper = [
  841.8, 344.0, 859.7, 342.0, 848.8, 338.0, 830.2, 339.7, 811.7, 341.2, 793.1, 342.6,
  774.6, 344.8, 756.1, 347.2, 737.8, 350.3, 719.4, 353.3, 701.1, 356.8, 682.9, 360.7,
  664.8, 364.9, 646.6, 369.1, 628.6, 373.8, 610.7, 378.9, 592.8, 384.1, 575.1, 389.9,
  557.4, 395.6, 539.9, 401.9, 522.4, 408.3, 505.0, 414.9, 487.7, 421.8, 470.5, 429.0,
];

const kStarX = 880.0;
const kStarY = 339.5;
const kStarUp = 80.0;
const kStarDown = 78.0;
const kStarSide = 64.0;
const kStarPinch = 0.62;

const kWashStops = [0.0, 0.25, 0.5, 0.75, 1.0];
const kWashColors = [0x5714fd, 0x3443fd, 0x177ffd, 0x08b1fc, 0x00dffd];

const W4K = 3840;
const H4K = 2160;
const kContentCx = 520.0;
const kContentCy = 504.0;
const kContentW = 900.0;
const kContentH = 483.0;
const UNIT = Math.min((W4K * 0.86) / kContentW, (H4K * 0.62) / kContentH);

function viewPt(p) {
  return {
    x: (p.x - kContentCx) * UNIT + W4K / 2.0,
    y: (p.y - kContentCy) * UNIT + H4K / 2.0,
  };
}

function pairs(arr) {
  const out = [];
  for (let i = 0; i + 1 < arr.length; i += 2) out.push({ x: arr[i], y: arr[i + 1] });
  return out;
}

function toView(pts) {
  return pts.map(viewPt);
}

function appendCurve(points, out) {
  if (!points.length) return;
  out.push(points[0]);
  let from = points[0];
  const kSteps = 10;
  for (let i = 1; i + 1 < points.length; i++) {
    const control = points[i];
    const to = { x: (points[i].x + points[i + 1].x) / 2.0, y: (points[i].y + points[i + 1].y) / 2.0 };
    for (let s = 1; s <= kSteps; s++) {
      const t = s / kSteps;
      const u = 1.0 - t;
      out.push({
        x: u * u * from.x + 2.0 * u * t * control.x + t * t * to.x,
        y: u * u * from.y + 2.0 * u * t * control.y + t * t * to.y,
      });
    }
    from = to;
  }
  out.push(points[points.length - 1]);
}

function appendQuad(from, control, to, out) {
  const kSteps = 16;
  for (let s = 1; s <= kSteps; s++) {
    const t = s / kSteps;
    const u = 1.0 - t;
    out.push({
      x: u * u * from.x + 2.0 * u * t * control.x + t * t * to.x,
      y: u * u * from.y + 2.0 * u * t * control.y + t * t * to.y,
    });
  }
}

function measured(points) {
  const at = [];
  let total = 0;
  for (let i = 0; i < points.length; i++) {
    if (i > 0) total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    at.push(total);
  }
  return { points, at, length: total };
}

function pointAt(line, distance) {
  if (!line.points.length) return { x: 0, y: 0 };
  if (distance <= 0) return line.points[0];
  if (distance >= line.length) return line.points[line.points.length - 1];
  let i = 1;
  while (i < line.at.length && line.at[i] < distance) i++;
  const span = line.at[i] - line.at[i - 1];
  const t = span > 0 ? (distance - line.at[i - 1]) / span : 0;
  return {
    x: line.points[i - 1].x + (line.points[i].x - line.points[i - 1].x) * t,
    y: line.points[i - 1].y + (line.points[i].y - line.points[i - 1].y) * t,
  };
}

function pointInPoly(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = 0;
  if (len2 > 0) t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function closestArcFraction(px, py, line) {
  let bestD = Infinity;
  let bestS = 0;
  for (let i = 1; i < line.points.length; i++) {
    const a = line.points[i - 1], b = line.points[i];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    let t = 0;
    if (len2 > 0) t = Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / len2));
    const d = Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
    if (d < bestD) {
      bestD = d;
      bestS = line.at[i - 1] + t * (line.at[i] - line.at[i - 1]);
    }
  }
  return line.length > 0 ? bestS / line.length : 0;
}

function polyBounds(poly, pad = 4) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of poly) {
    if (p.x < x0) x0 = p.x;
    if (p.x > x1) x1 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.y > y1) y1 = p.y;
  }
  const left = Math.max(0, Math.floor(x0 - pad));
  const top = Math.max(0, Math.floor(y0 - pad));
  const right = Math.min(W4K, Math.ceil(x1 + pad));
  const bottom = Math.min(H4K, Math.ceil(y1 + pad));
  return { left, top, width: right - left, height: bottom - top };
}

function renderPolygonFill4k(poly, weightFn = null) {
  const b = polyBounds(poly, 4);
  const rgba = Buffer.alloc(b.width * b.height * 4);
  const SS = 3;
  for (let y = 0; y < b.height; y++) {
    for (let x = 0; x < b.width; x++) {
      let insideCount = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const px = b.left + x + (sx + 0.5) / SS;
          const py = b.top + y + (sy + 0.5) / SS;
          if (pointInPoly(px, py, poly)) insideCount++;
        }
      }
      if (insideCount > 0) {
        let a = insideCount / (SS * SS);
        if (weightFn) a *= weightFn(b.left + x + 0.5, b.top + y + 0.5);
        if (a > 0.003) {
          const idx = (y * b.width + x) * 4;
          rgba[idx] = 255;
          rgba[idx + 1] = 255;
          rgba[idx + 2] = 255;
          rgba[idx + 3] = Math.round(Math.min(1, a) * 255);
        }
      }
    }
  }
  return { ...b, png: encodePng(b.width, b.height, rgba, false) };
}

function renderPolygonOutline4k(poly, strokeWidth) {
  const b = polyBounds(poly, Math.ceil(strokeWidth + 4));
  const rgba = Buffer.alloc(b.width * b.height * 4);
  const half = strokeWidth / 2.0;
  for (let y = 0; y < b.height; y++) {
    const py = b.top + y + 0.5;
    for (let x = 0; x < b.width; x++) {
      const px = b.left + x + 0.5;
      let minD = Infinity;
      for (let i = 0; i < poly.length; i++) {
        const p0 = poly[i];
        const p1 = poly[(i + 1) % poly.length];
        const d = distToSegment(px, py, p0.x, p0.y, p1.x, p1.y);
        if (d < minD) minD = d;
      }
      if (minD < half + 1.2) {
        const a = Math.max(0, Math.min(1, half + 0.6 - minD));
        if (a > 0.004) {
          const idx = (y * b.width + x) * 4;
          rgba[idx] = 255;
          rgba[idx + 1] = 255;
          rgba[idx + 2] = 255;
          rgba[idx + 3] = Math.round(a * 255);
        }
      }
    }
  }
  return { ...b, png: encodePng(b.width, b.height, rgba, false) };
}

// 1. 4K Brand Wash Background (logo::kWashStops / kWashColors from logo_geometry.h)
function renderBootBg4k() {
  const W = W4K, H = H4K;
  const rgba = Buffer.alloc(W * H * 4);
  const stops = kWashStops.map((s, i) => {
    const c = kWashColors[i];
    return { s, r: (c >> 16) & 255, g: (c >> 8) & 255, b: c & 255 };
  });
  const row = Buffer.alloc(W * 4);
  for (let x = 0; x < W; x++) {
    const u = x / (W - 1);
    let k = 0;
    while (k + 1 < stops.length - 1 && stops[k + 1].s < u) k++;
    const a = stops[k], b = stops[k + 1];
    const t = Math.max(0, Math.min(1, (u - a.s) / (b.s - a.s)));
    row[x * 4] = Math.round(a.r + (b.r - a.r) * t);
    row[x * 4 + 1] = Math.round(a.g + (b.g - a.g) * t);
    row[x * 4 + 2] = Math.round(a.b + (b.b - a.b) * t);
    row[x * 4 + 3] = 255;
  }
  for (let y = 0; y < H; y++) {
    row.copy(rgba, y * W * 4);
  }
  return encodePng(W, H, rgba, true);
}

// Build view-space curves matching LogoReveal::ShapesFor(3840, 2160)
const centreLowerPts = pairs(kCentreLower);
const centreRightPts = pairs(kCentreRight);
const lowerCurveRaw = [];
appendCurve(centreLowerPts, lowerCurveRaw);
const bridgeRaw = [centreLowerPts[centreLowerPts.length - 1]];
appendQuad(centreLowerPts[centreLowerPts.length - 1], { x: 805.0, y: 612.0 }, centreRightPts[0], bridgeRaw);
const rightCurveRaw = [];
appendCurve(centreRightPts, rightCurveRaw);
appendQuad(
  rightCurveRaw[rightCurveRaw.length - 1],
  { x: centreRightPts[centreRightPts.length - 1].x + 2.0, y: kStarY + 8.0 },
  { x: kStarX, y: kStarY },
  rightCurveRaw
);

const lowerLine = measured(toView(lowerCurveRaw));
const bridgeLine = measured(toView(bridgeRaw));
const rightLine = measured(toView(rightCurveRaw));
const travelPts = [
  ...lowerLine.points,
  ...bridgeLine.points.slice(1),
  ...rightLine.points.slice(1),
];
const travelLine = measured(travelPts);

const upperRaw = [];
appendCurve(pairs(kCentreUpper), upperRaw);
const upperLine = measured(toView(upperRaw));

// Partition-of-unity band weight so N bands sum to 1.0 everywhere on [0, 1]
function bandWeight(u, index, count, feather = 0.08) {
  const step = 1.0 / count;
  const start = index * step;
  const end = (index + 1) * step;
  const ramp = (x) => {
    const t = Math.max(0, Math.min(1, (x + feather) / (2 * feather)));
    return t * t * (3 - 2 * t);
  };
  const leftW = index === 0 ? 1.0 : ramp(u - start);
  const rightW = index === count - 1 ? 1.0 : 1.0 - ramp(u - end);
  return Math.max(0, Math.min(1, leftW * rightW));
}

// 4-point cubic-pinched star from LogoReveal::ShapesFor
function buildStarPolygon() {
  const cx = kStarX, cy = kStarY;
  const tips = [
    { x: cx, y: cy - kStarUp },
    { x: cx + kStarSide, y: cy },
    { x: cx, y: cy + kStarDown },
    { x: cx - kStarSide, y: cy },
  ];
  const star = [];
  for (let i = 0; i < 4; i++) {
    const a = tips[i];
    const b = tips[(i + 1) % 4];
    const c1 = { x: a.x + (cx - a.x) * kStarPinch, y: a.y + (cy - a.y) * kStarPinch };
    const c2 = { x: b.x + (cx - b.x) * kStarPinch, y: b.y + (cy - b.y) * kStarPinch };
    if (i === 0) star.push(a);
    const kSteps = 16;
    for (let k = 1; k <= kSteps; k++) {
      const t = k / kSteps;
      const u = 1.0 - t;
      star.push({
        x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x,
        y: u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y,
      });
    }
  }
  star.pop();
  return toView(star);
}

// Shooting star comet head + soft glow halo (PaintComet in logo_reveal.cpp)
function renderComet4k() {
  const S = 320;
  const rgba = Buffer.alloc(S * S * 4);
  const cx = S / 2, cy = S / 2;
  const halo = 46.0 * UNIT; // ~127.5 px at 4K
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (d >= halo) continue;
      const u = d / halo;
      let r = 190, g = 245, b = 255, a = 0;
      if (u <= 0.22) {
        const t = u / 0.22;
        r = Math.round(255 * (1 - t) + 190 * t);
        g = Math.round(255 * (1 - t) + 245 * t);
        b = 255;
        a = 1.0 * (1 - t) + (170 / 255) * t;
      } else {
        const t = (u - 0.22) / 0.78;
        a = (170 / 255) * Math.pow(1 - t, 1.8);
      }
      if (a > 0.003) {
        const idx = (y * S + x) * 4;
        rgba[idx] = r;
        rgba[idx + 1] = g;
        rgba[idx + 2] = b;
        rgba[idx + 3] = Math.round(a * 255);
      }
    }
  }
  return encodePng(S, S, rgba, false);
}

// Star arrival flare + cross rays (PaintStar in logo_reveal.cpp)
function renderStarFlare4k() {
  const W = 1480, H = 1120;
  const rgba = Buffer.alloc(W * H * 4);
  const cx = W / 2, cy = H / 2;
  const rad = 180.0 * UNIT; // ~499 px
  const rayX = 260.0 * UNIT; // ~721 px
  const rayY = rayX * 0.75; // ~541 px
  const halfStroke = 1.4 * UNIT;
  for (let y = 0; y < H; y++) {
    const dy = Math.abs(y + 0.5 - cy);
    for (let x = 0; x < W; x++) {
      const dx = Math.abs(x + 0.5 - cx);
      const d = Math.hypot(dx, dy);
      let a = 0;
      let r = 180, g = 242, b = 255;
      if (d < rad) {
        const u = d / rad;
        if (u < 0.25) {
          const t = u / 0.25;
          a = (210 / 255) * (1 - t) + (90 / 255) * t;
          r = Math.round(255 * (1 - t) + 160 * t);
          g = Math.round(255 * (1 - t) + 240 * t);
        } else {
          const t = (u - 0.25) / 0.75;
          a = (90 / 255) * Math.pow(1 - t, 1.8);
        }
      }
      // Horizontal & vertical cross-rays
      if (dx < rayX && dy < halfStroke + 2.0) {
        const rayA = (170 / 255) * (1 - dx / rayX) * Math.max(0, Math.min(1, halfStroke + 1.0 - dy));
        if (rayA > a) {
          a = rayA;
          r = 255; g = 255; b = 255;
        }
      }
      if (dy < rayY && dx < halfStroke + 2.0) {
        const rayA = (170 / 255) * (1 - dy / rayY) * Math.max(0, Math.min(1, halfStroke + 1.0 - dx));
        if (rayA > a) {
          a = rayA;
          r = 255; g = 255; b = 255;
        }
      }
      if (a > 0.003) {
        const idx = (y * W + x) * 4;
        rgba[idx] = r;
        rgba[idx + 1] = g;
        rgba[idx + 2] = b;
        rgba[idx + 3] = Math.round(Math.min(1, a) * 255);
      }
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

// Remove obsolete non-LogoReveal boot assets if present
for (const old of ["images/intro/boot-ring-4k.png", "images/intro/boot-logo-4k.png"]) {
  try { rmSync(join(rokuRoot, old), { force: true }); } catch {}
}

const letters = [
  ["t", toView(pairs(kLetterT))],
  ["v", toView(pairs(kLetterV))],
  ["m", toView(pairs(kLetterM))],
];
for (const [id, poly] of letters) {
  const fill = renderPolygonFill4k(poly);
  writeOut(`images/intro/boot-letter-${id}-4k.png`, fill.png);
  console.log(`  letter-${id}: pos=[${fill.left}, ${fill.top}] size=${fill.width}x${fill.height}`);
  const out = renderPolygonOutline4k(poly, 3.2 * UNIT);
  writeOut(`images/intro/boot-outline-${id}-4k.png`, out.png);
  console.log(`  outline-${id}: pos=[${out.left}, ${out.top}] size=${out.width}x${out.height}`);
}

const trailLowerPoly = toView(pairs(kTrailLower));
for (let k = 0; k < 4; k++) {
  const seg = renderPolygonFill4k(trailLowerPoly, (px, py) =>
    bandWeight(closestArcFraction(px, py, lowerLine), k, 4, 0.07)
  );
  writeOut(`images/intro/boot-trail-lower-${k + 1}-4k.png`, seg.png);
  if (k === 0) console.log(`  trail-lower: pos=[${seg.left}, ${seg.top}] size=${seg.width}x${seg.height}`);
}

const trailRightPoly = toView(pairs(kTrailRight));
for (let k = 0; k < 2; k++) {
  const seg = renderPolygonFill4k(trailRightPoly, (px, py) =>
    bandWeight(closestArcFraction(px, py, rightLine), k, 2, 0.10)
  );
  writeOut(`images/intro/boot-trail-right-${k + 1}-4k.png`, seg.png);
  if (k === 0) console.log(`  trail-right: pos=[${seg.left}, ${seg.top}] size=${seg.width}x${seg.height}`);
}

const trailUpperPoly = toView(pairs(kTrailUpper));
for (let k = 0; k < 2; k++) {
  const seg = renderPolygonFill4k(trailUpperPoly, (px, py) =>
    bandWeight(closestArcFraction(px, py, upperLine), k, 2, 0.10)
  );
  writeOut(`images/intro/boot-trail-upper-${k + 1}-4k.png`, seg.png);
  if (k === 0) console.log(`  trail-upper: pos=[${seg.left}, ${seg.top}] size=${seg.width}x${seg.height}`);
}

const starPoly = buildStarPolygon();
const starFill = renderPolygonFill4k(starPoly);
writeOut("images/intro/boot-star-4k.png", starFill.png);
const starCentre = viewPt({ x: kStarX, y: kStarY });
console.log(`  star: pos=[${starFill.left}, ${starFill.top}] size=${starFill.width}x${starFill.height} centre=[${Math.round(starCentre.x)}, ${Math.round(starCentre.y)}]`);

writeOut("images/intro/boot-comet-4k.png", renderComet4k());
writeOut("images/intro/boot-flare-4k.png", renderStarFlare4k());

// Print 24 comet keyframes along shapes.travel with EaseInOut timing
function easeInOut(x) {
  return x < 0.5 ? 4.0 * x * x * x : 1.0 - Math.pow(-2.0 * x + 2.0, 3.0) / 2.0;
}
const keys = [];
const vals = [];
for (let k = 0; k < 24; k++) {
  const u = k / 23;
  const dist = easeInOut(u) * travelLine.length;
  const pt = pointAt(travelLine, dist);
  keys.push(u.toFixed(3));
  vals.push(`[${(pt.x - 160).toFixed(1)}, ${(pt.y - 160).toFixed(1)}]`);
}
console.log(`  comet key="[${keys.join(", ")}]"`);
console.log(`  comet keyValue="[${vals.join(", ")}]"`);
