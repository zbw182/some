/**
 * Somé (染め) Color Science Engine
 * - Perceptually uniform sRGB <-> Linear RGB <-> OKLAB <-> OKLCH conversions
 * - K-Means++ palette extraction in OKLAB
 * - SIGGRAPH Chang et al. Optimal Source-to-Target Cluster Assignment + 3D RBF Warp
 * - 3x3 Monge-Kantorovich (Gaussian Optimal Transport) Covariance Transfer
 * - AI-Keyframe-to-Video Learned Color Transform (fits 3D OKLAB RBF from orig -> AI frame)
 * - Filmic S-Curve / 3-Zone Lift-Gamma-Gain CPU reference evaluator & .cube 3D LUT export
 */

export function clamp(v, min = 0, max = 1) {
  return v < min ? min : v > max ? max : v;
}

export function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function linearToSrgb(c) {
  if (c <= 0) return 0;
  if (c >= 1) return 1;
  return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

export function hexToRgb(hex) {
  let clean = String(hex).trim().replace(/^#/, '');
  if (clean.length === 3) {
    clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
  }
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [0, 0, 0];
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ];
}

export function rgbToHex(r, g, b) {
  const toByte = (v) =>
    Math.round(clamp(v, 0, 1) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`.toUpperCase();
}

export function linearRgbToOklab(r, g, b) {
  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

  const l_ = Math.cbrt(Math.max(0, l));
  const m_ = Math.cbrt(Math.max(0, m));
  const s_ = Math.cbrt(Math.max(0, s));

  return [
    0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_,
    1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_,
    0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_,
  ];
}

export function oklabToLinearRgb(L, a, b) {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  return [
    +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

export function srgbToOklab(r, g, b) {
  return linearRgbToOklab(srgbToLinear(r), srgbToLinear(g), srgbToLinear(b));
}

export function oklabToSrgb(L, a, b) {
  let [lr, lg, lb] = oklabToLinearRgb(L, a, b);
  if (lr < 0 || lr > 1 || lg < 0 || lg > 1 || lb < 0 || lb > 1) {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 12; i++) {
      const mid = 0.5 * (lo + hi);
      const [tr, tg, tb] = oklabToLinearRgb(L, a * mid, b * mid);
      if (tr >= 0 && tr <= 1 && tg >= 0 && tg <= 1 && tb >= 0 && tb <= 1) lo = mid;
      else hi = mid;
    }
    [lr, lg, lb] = oklabToLinearRgb(L, a * lo, b * lo);
  }
  return [linearToSrgb(lr), linearToSrgb(lg), linearToSrgb(lb)];
}

export function hexToOklab(hex) {
  const [r, g, b] = hexToRgb(hex);
  return srgbToOklab(r, g, b);
}

export function oklabToHex(L, a, b) {
  const [sr, sg, sb] = oklabToSrgb(L, a, b);
  return rgbToHex(sr, sg, sb);
}

export function oklabToOklch(L, a, b) {
  const C = Math.hypot(a, b);
  let H = (Math.atan2(b, a) * 180) / Math.PI;
  if (H < 0) H += 360;
  return [L, C, H];
}

export function oklchToOklab(L, C, H) {
  const rad = (H * Math.PI) / 180;
  return [L, C * Math.cos(rad), C * Math.sin(rad)];
}

export function hexToOklch(hex) {
  const [L, a, b] = hexToOklab(hex);
  return oklabToOklch(L, a, b);
}

export function oklchToHex(L, C, H) {
  const [oL, oa, ob] = oklchToOklab(clamp(L, 0.02, 0.99), Math.max(0, C), ((H % 360) + 360) % 360);
  return oklabToHex(oL, oa, ob);
}

export function sortPaletteByLuminance(hexList) {
  return [...hexList].sort((h1, h2) => hexToOklab(h1)[0] - hexToOklab(h2)[0]);
}

/**
 * Extract dominant color palette from ImageData using K-Means++ in OKLAB space.
 * Returns array of { hex, lab: [L, a, b], weight: 0..1 }, sorted by luminance.
 */
export function extractPaletteFromImageData(imageData, k = 6) {
  const { data, width, height } = imageData;
  const totalPixels = width * height;
  const maxSamples = 6000;
  const step = Math.max(1, Math.floor(totalPixels / maxSamples));

  const samples = [];
  for (let i = 0; i < totalPixels; i += step) {
    const idx = i * 4;
    if (data[idx + 3] < 128) continue;
    const lab = srgbToOklab(data[idx] / 255, data[idx + 1] / 255, data[idx + 2] / 255);
    samples.push(lab);
  }

  if (samples.length === 0) {
    return [
      { hex: '#12151C', lab: hexToOklab('#12151C'), weight: 0.2 },
      { hex: '#2B3A4E', lab: hexToOklab('#2B3A4E'), weight: 0.2 },
      { hex: '#5D738A', lab: hexToOklab('#5D738A'), weight: 0.2 },
      { hex: '#C68B59', lab: hexToOklab('#C68B59'), weight: 0.2 },
      { hex: '#F3DFC1', lab: hexToOklab('#F3DFC1'), weight: 0.2 },
    ];
  }

  const count = Math.min(k, samples.length);

  // Deterministic K-Means++ initialization
  const centroids = [];
  let seedIdx = 0;
  let bestScore = -1;
  for (let i = 0; i < samples.length; i++) {
    const [L, a, b] = samples[i];
    const score = Math.hypot(a, b) * 1.5 + (1 - Math.abs(L - 0.5));
    if (score > bestScore) {
      bestScore = score;
      seedIdx = i;
    }
  }
  centroids.push([...samples[seedIdx]]);

  const distSq = (p, q) => {
    const dL = p[0] - q[0];
    const da = (p[1] - q[1]) * 1.4;
    const db = (p[2] - q[2]) * 1.4;
    return dL * dL + da * da + db * db;
  };

  while (centroids.length < count) {
    let bestIdx = 0;
    let maxMinDist = -1;
    for (let i = 0; i < samples.length; i++) {
      let minD = Infinity;
      for (let c = 0; c < centroids.length; c++) {
        const d = distSq(samples[i], centroids[c]);
        if (d < minD) minD = d;
      }
      if (minD > maxMinDist) {
        maxMinDist = minD;
        bestIdx = i;
      }
    }
    centroids.push([...samples[bestIdx]]);
  }

  const assignments = new Int32Array(samples.length);
  const counts = new Int32Array(count);
  for (let iter = 0; iter < 16; iter++) {
    const sums = Array.from({ length: count }, () => [0, 0, 0]);
    counts.fill(0);

    let changed = false;
    for (let i = 0; i < samples.length; i++) {
      const p = samples[i];
      let bestC = 0;
      let bestD = Infinity;
      for (let c = 0; c < count; c++) {
        const d = distSq(p, centroids[c]);
        if (d < bestD) {
          bestD = d;
          bestC = c;
        }
      }
      if (assignments[i] !== bestC) {
        assignments[i] = bestC;
        changed = true;
      }
      sums[bestC][0] += p[0];
      sums[bestC][1] += p[1];
      sums[bestC][2] += p[2];
      counts[bestC]++;
    }

    for (let c = 0; c < count; c++) {
      if (counts[c] > 0) {
        centroids[c][0] = sums[c][0] / counts[c];
        centroids[c][1] = sums[c][1] / counts[c];
        centroids[c][2] = sums[c][2] / counts[c];
      }
    }
    if (!changed && iter > 3) break;
  }

  const total = samples.length;
  return centroids
    .map((lab, idx) => ({
      hex: oklabToHex(lab[0], lab[1], lab[2]),
      lab,
      weight: counts[idx] / total,
    }))
    .filter((entry) => entry.weight > 0)
    .sort((a, b) => a.lab[0] - b.lab[0]);
}

/**
 * SIGGRAPH Chang et al. Optimal Source-to-Target Cluster Matching in OKLAB.
 * Maps each extracted source cluster S_i to a distinct target palette swatch T_j
 * so different colored objects in the original photo map to DIFFERENT palette colors
 * instead of collapsing into a muddy gradient map!
 *
 * Returns { srcCenters: [[L,a,b]...], dstCenters: [[L,a,b]...], sigma: number }
 */
export function buildClusterColorMap(sourceClusters, targetHexList) {
  const targetLabs = sortPaletteByLuminance(targetHexList).slice(0, 8).map(hexToOklab);
  const srcLabs = [...sourceClusters]
    .sort((a, b) => a.lab[0] - b.lab[0])
    .slice(0, targetLabs.length)
    .map((c) => c.lab);

  const n = Math.min(srcLabs.length, targetLabs.length);
  if (n < 2) {
    return {
      srcCenters: [[0.2, 0, 0], [0.8, 0, 0]],
      dstCenters: targetLabs.length >= 2 ? [targetLabs[0], targetLabs[targetLabs.length - 1]] : [[0.2, 0, 0], [0.8, 0, 0]],
      sigma: 0.25,
    };
  }

  // Build cost matrix C[i][j] = luminance mismatch (strong) + chromatic rank similarity + gentle hue closeness
  const cost = Array.from({ length: n }, (_, i) => {
    const s = srcLabs[i];
    const sC = Math.hypot(s[1], s[2]);
    return Array.from({ length: n }, (_, j) => {
      const t = targetLabs[j];
      const tC = Math.hypot(t[1], t[2]);
      const dL = s[0] - t[0];
      const dC = sC - tC;
      const da = s[1] - t[1];
      const db = s[2] - t[2];
      // Prioritize preserving tonal hierarchy (shadows->shadows, highlights->highlights)
      // and mapping vivid objects to vivid palette colors!
      return dL * dL * 2.8 + dC * dC * 1.4 + (da * da + db * db) * 0.45;
    });
  });

  // Exact optimal assignment via branch-and-bound (instant for n <= 8)
  const used = new Array(n).fill(false);
  const curPerm = new Array(n).fill(0);
  let bestPerm = Array.from({ length: n }, (_, i) => i);
  let bestCost = Infinity;

  function search(row, acc) {
    if (acc >= bestCost) return;
    if (row === n) {
      bestCost = acc;
      bestPerm = [...curPerm];
      return;
    }
    for (let col = 0; col < n; col++) {
      if (used[col]) continue;
      used[col] = true;
      curPerm[row] = col;
      search(row + 1, acc + cost[row][col]);
      used[col] = false;
    }
  }
  search(0, 0);

  const srcCenters = [];
  const dstCenters = [];
  for (let i = 0; i < n; i++) {
    srcCenters.push(srcLabs[i]);
    dstCenters.push(targetLabs[bestPerm[i]]);
  }

  // Compute mean pairwise distance between source centers for smooth RBF bandwidth sigma
  let pairSum = 0;
  let pairCount = 0;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const dL = srcCenters[i][0] - srcCenters[j][0];
      const da = srcCenters[i][1] - srcCenters[j][1];
      const db = srcCenters[i][2] - srcCenters[j][2];
      pairSum += Math.sqrt(dL * dL + da * da + db * db);
      pairCount++;
    }
  }
  const sigma = clamp(pairCount > 0 ? (pairSum / pairCount) * 0.58 : 0.22, 0.14, 0.36);

  return { srcCenters, dstCenters, sigma };
}

/**
 * Learn a real-time 3D OKLAB cluster color transfer directly from a paired
 * (Original ImageData -> AI-Recolored ImageData) keyframe!
 * Enables applying a single AI neural recolor frame to an entire 60fps video cleanly.
 */
export function fitColorMapFromPair(origImgData, aiImgData, k = 8) {
  const { data: d1, width, height } = origImgData;
  const { data: d2 } = aiImgData;
  const total = width * height;
  const step = Math.max(1, Math.floor(total / 5000));

  const srcSamples = [];
  const dstSamples = [];
  for (let i = 0; i < total; i += step) {
    const idx = i * 4;
    if (d1[idx + 3] < 128) continue;
    srcSamples.push(srgbToOklab(d1[idx] / 255, d1[idx + 1] / 255, d1[idx + 2] / 255));
    dstSamples.push(srgbToOklab(d2[idx] / 255, d2[idx + 1] / 255, d2[idx + 2] / 255));
  }

  if (srcSamples.length < k) {
    return null;
  }

  // K-Means++ on source samples, then average corresponding AI target colors per cluster!
  const centroids = [[...srcSamples[0]]];
  const distSq = (p, q) => {
    const dL = p[0] - q[0];
    const da = p[1] - q[1];
    const db = p[2] - q[2];
    return dL * dL + (da * da + db * db) * 1.5;
  };
  while (centroids.length < k) {
    let bestIdx = 0;
    let bestD = -1;
    for (let i = 0; i < srcSamples.length; i++) {
      let minD = Infinity;
      for (let c = 0; c < centroids.length; c++) {
        const d = distSq(srcSamples[i], centroids[c]);
        if (d < minD) minD = d;
      }
      if (minD > bestD) {
        bestD = minD;
        bestIdx = i;
      }
    }
    centroids.push([...srcSamples[bestIdx]]);
  }

  const assign = new Int32Array(srcSamples.length);
  for (let iter = 0; iter < 12; iter++) {
    const sums = Array.from({ length: k }, () => [0, 0, 0]);
    const counts = new Int32Array(k);
    for (let i = 0; i < srcSamples.length; i++) {
      let bestC = 0;
      let minD = Infinity;
      for (let c = 0; c < k; c++) {
        const d = distSq(srcSamples[i], centroids[c]);
        if (d < minD) {
          minD = d;
          bestC = c;
        }
      }
      assign[i] = bestC;
      sums[bestC][0] += srcSamples[i][0];
      sums[bestC][1] += srcSamples[i][1];
      sums[bestC][2] += srcSamples[i][2];
      counts[bestC]++;
    }
    for (let c = 0; c < k; c++) {
      if (counts[c] > 0) {
        centroids[c] = [sums[c][0] / counts[c], sums[c][1] / counts[c], sums[c][2] / counts[c]];
      }
    }
  }

  // Average paired AI destination LAB per source cluster
  const dstSums = Array.from({ length: k }, () => [0, 0, 0]);
  const counts = new Int32Array(k);
  for (let i = 0; i < srcSamples.length; i++) {
    const c = assign[i];
    dstSums[c][0] += dstSamples[i][0];
    dstSums[c][1] += dstSamples[i][1];
    dstSums[c][2] += dstSamples[i][2];
    counts[c]++;
  }

  const srcCenters = [];
  const dstCenters = [];
  for (let c = 0; c < k; c++) {
    if (counts[c] > 0) {
      srcCenters.push(centroids[c]);
      dstCenters.push([dstSums[c][0] / counts[c], dstSums[c][1] / counts[c], dstSums[c][2] / counts[c]]);
    }
  }

  let pairSum = 0;
  let pairCount = 0;
  for (let i = 0; i < srcCenters.length; i++) {
    for (let j = i + 1; j < srcCenters.length; j++) {
      const dL = srcCenters[i][0] - srcCenters[j][0];
      const da = srcCenters[i][1] - srcCenters[j][1];
      const db = srcCenters[i][2] - srcCenters[j][2];
      pairSum += Math.sqrt(dL * dL + da * da + db * db);
      pairCount++;
    }
  }
  const sigma = clamp(pairCount > 0 ? (pairSum / pairCount) * 0.55 : 0.2, 0.12, 0.34);

  return { srcCenters, dstCenters, sigma };
}

/**
 * Compute OKLAB mean vector [3] and 3x3 covariance matrix [9] (row-major) for an ImageData.
 */
export function computeOklabStats(imageData) {
  const { data, width, height } = imageData;
  const totalPixels = width * height;
  const step = Math.max(1, Math.floor(totalPixels / 12000));

  let n = 0;
  let m0 = 0, m1 = 0, m2 = 0;
  const labs = [];

  for (let i = 0; i < totalPixels; i += step) {
    const idx = i * 4;
    if (data[idx + 3] < 128) continue;
    const lab = srgbToOklab(data[idx] / 255, data[idx + 1] / 255, data[idx + 2] / 255);
    labs.push(lab);
    m0 += lab[0];
    m1 += lab[1];
    m2 += lab[2];
    n++;
  }

  if (n < 4) {
    return {
      mean: [0.5, 0, 0],
      cov: [0.04, 0, 0, 0, 0.004, 0, 0, 0, 0.004],
    };
  }

  m0 /= n;
  m1 /= n;
  m2 /= n;

  let c00 = 0, c01 = 0, c02 = 0;
  let c11 = 0, c12 = 0, c22 = 0;

  for (let i = 0; i < n; i++) {
    const d0 = labs[i][0] - m0;
    const d1 = labs[i][1] - m1;
    const d2 = labs[i][2] - m2;
    c00 += d0 * d0;
    c01 += d0 * d1;
    c02 += d0 * d2;
    c11 += d1 * d1;
    c12 += d1 * d2;
    c22 += d2 * d2;
  }

  const invN = 1 / n;
  const eps = 2e-4;
  return {
    mean: [m0, m1, m2],
    cov: [
      c00 * invN + eps, c01 * invN, c02 * invN,
      c01 * invN, c11 * invN + eps, c12 * invN,
      c02 * invN, c12 * invN, c22 * invN + eps,
    ],
  };
}

function eigenSymmetric3x3(A) {
  const m = [
    [A[0], A[1], A[2]],
    [A[3], A[4], A[5]],
    [A[6], A[7], A[8]],
  ];
  const V = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];

  for (let iter = 0; iter < 24; iter++) {
    let p = 0, q = 1;
    let maxVal = Math.abs(m[0][1]);
    if (Math.abs(m[0][2]) > maxVal) {
      maxVal = Math.abs(m[0][2]);
      p = 0; q = 2;
    }
    if (Math.abs(m[1][2]) > maxVal) {
      maxVal = Math.abs(m[1][2]);
      p = 1; q = 2;
    }
    if (maxVal < 1e-10) break;

    const app = m[p][p];
    const aqq = m[q][q];
    const apq = m[p][q];
    const tau = (aqq - app) / (2 * apq);
    const t = tau >= 0 ? 1 / (tau + Math.sqrt(1 + tau * tau)) : -1 / (-tau + Math.sqrt(1 + tau * tau));
    const c = 1 / Math.sqrt(1 + t * t);
    const s = t * c;

    m[p][p] = app - t * apq;
    m[q][q] = aqq + t * apq;
    m[p][q] = 0;
    m[q][p] = 0;

    for (let r = 0; r < 3; r++) {
      if (r !== p && r !== q) {
        const mrp = m[r][p];
        const mrq = m[r][q];
        m[r][p] = m[p][r] = c * mrp - s * mrq;
        m[r][q] = m[q][r] = s * mrp + c * mrq;
      }
      const vrp = V[r][p];
      const vrq = V[r][q];
      V[r][p] = c * vrp - s * vrq;
      V[r][q] = s * vrp + c * vrq;
    }
  }

  return {
    values: [Math.max(1e-6, m[0][0]), Math.max(1e-6, m[1][1]), Math.max(1e-6, m[2][2])],
    vectors: V,
  };
}

function matMul3(A, B) {
  const out = new Array(9).fill(0);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r * 3 + c] =
        A[r * 3 + 0] * B[0 * 3 + c] +
        A[r * 3 + 1] * B[1 * 3 + c] +
        A[r * 3 + 2] * B[2 * 3 + c];
    }
  }
  return out;
}

function matPowSym3(A, power) {
  const { values, vectors: V } = eigenSymmetric3x3(A);
  const d = values.map((v) => Math.pow(Math.max(1e-6, v), power));
  const out = new Array(9).fill(0);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r * 3 + c] =
        V[r][0] * d[0] * V[c][0] +
        V[r][1] * d[1] * V[c][1] +
        V[r][2] * d[2] * V[c][2];
    }
  }
  return out;
}

export function computeOptimalTransport3D(srcStats, refStats) {
  const CsHalf = matPowSym3(srcStats.cov, 0.5);
  const CsInvHalf = matPowSym3(srcStats.cov, -0.5);

  const inner = matMul3(matMul3(CsHalf, refStats.cov), CsHalf);
  const innerSym = [
    inner[0], 0.5 * (inner[1] + inner[3]), 0.5 * (inner[2] + inner[6]),
    0.5 * (inner[1] + inner[3]), inner[4], 0.5 * (inner[5] + inner[7]),
    0.5 * (inner[2] + inner[6]), 0.5 * (inner[5] + inner[7]), inner[8],
  ];
  const innerHalf = matPowSym3(innerSym, 0.5);
  const T = matMul3(matMul3(CsInvHalf, innerHalf), CsInvHalf);

  for (let i = 0; i < 9; i++) {
    T[i] = clamp(T[i], -2.2, 2.2);
  }

  const colMajor = new Float32Array([
    T[0], T[3], T[6],
    T[1], T[4], T[7],
    T[2], T[5], T[8],
  ]);

  return {
    matrixRowMajor: T,
    matrixColMajor: colMajor,
    srcMean: new Float32Array(srcStats.mean),
    refMean: new Float32Array(refStats.mean),
  };
}

export function generateHarmonyPalette(baseHex, mode = 'cinematic') {
  const [L, C, H] = hexToOklch(baseHex);
  const baseC = Math.max(0.06, Math.min(0.2, C));

  const specs = {
    cinematic: [
      [0.17, baseC * 0.65, H + 195],
      [0.36, baseC * 0.85, H + 175],
      [0.54, baseC * 0.55, H + 15],
      [0.72, baseC * 1.05, H],
      [0.90, baseC * 0.45, H - 12],
    ],
    analogous: [
      [0.16, baseC * 0.7, H - 35],
      [0.36, baseC * 0.9, H - 18],
      [0.56, baseC * 1.0, H],
      [0.74, baseC * 0.85, H + 20],
      [0.91, baseC * 0.4, H + 36],
    ],
    complementary: [
      [0.15, baseC * 0.75, H + 180],
      [0.35, baseC * 0.95, H + 180],
      [0.55, baseC * 0.35, H + 90],
      [0.72, baseC * 1.05, H],
      [0.90, baseC * 0.45, H],
    ],
    triadic: [
      [0.16, baseC * 0.8, H + 120],
      [0.38, baseC * 0.95, H + 240],
      [0.58, baseC * 0.95, H],
      [0.76, baseC * 0.75, H + 120],
      [0.91, baseC * 0.35, H + 240],
    ],
    monochrome: [
      [0.14, baseC * 0.65, H],
      [0.33, baseC * 0.9, H],
      [0.54, baseC * 1.0, H],
      [0.75, baseC * 0.7, H],
      [0.92, baseC * 0.28, H],
    ],
  };

  const stops = specs[mode] || specs.cinematic;
  return stops.map(([sL, sC, sH]) => oklchToHex(sL, sC, sH));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Filmic S-Curve (deep crisp toe + silky highlight shoulder rolloff)
 */
function filmicCurve(L, strength) {
  const s = L * L * (3 - 2 * L);
  // Subtle black anchor so blacks never go muddy gray
  const anchored = clamp((L - 0.015 * strength) / (1.0 - 0.015 * strength), 0, 1);
  return mix(anchored, s, 0.28 * strength);
}

/**
 * CPU evaluator matching WebGL2 shader v2 identically for exact .cube 3D LUT export.
 */
export function gradePixelCPU(r, g, b, config) {
  const lab = srgbToOklab(r, g, b);
  const origL = lab[0];
  const origA = lab[1];
  const origB = lab[2];

  const paletteLabs = config.paletteLabs;
  const count = paletteLabs.length;

  let outL = origL;
  let outA = origA;
  let outB = origB;

  if (config.mode === 'reference' && config.transport) {
    const T = config.transport.matrixRowMajor;
    const sm = config.transport.srcMean;
    const rm = config.transport.refMean;
    const d0 = origL - sm[0];
    const d1 = origA - sm[1];
    const d2 = origB - sm[2];
    const tL = T[0] * d0 + T[1] * d1 + T[2] * d2 + rm[0];
    const tA = T[3] * d0 + T[4] * d1 + T[5] * d2 + rm[1];
    const tB = T[6] * d0 + T[7] * d1 + T[8] * d2 + rm[2];

    const lumAnchor = smoothstep(0.02, 0.14, origL) * (1 - smoothstep(0.88, 0.99, origL));
    outL = mix(tL, origL, config.preserveLuminance * 0.88);
    outA = mix(origA, tA, 0.35 + 0.65 * lumAnchor);
    outB = mix(origB, tB, 0.35 + 0.65 * lumAnchor);
  } else if (config.mode === 'recolor' && config.clusterMap && config.clusterMap.srcCenters.length >= 2) {
    // SIGGRAPH Chang et al. 3D OKLAB Cluster-to-Palette RBF Displacement Field
    const { srcCenters, dstCenters, sigma } = config.clusterMap;
    const inv2Sig2 = 1 / (2 * sigma * sigma);

    let wSum = 0;
    let dLAcc = 0, dAAcc = 0, dBAcc = 0;

    // Neutral black/white anchor poles keep pure shadows & specular highlights clean
    const blackDist2 = origL * origL * 2.2 + origA * origA + origB * origB;
    const whiteDist2 = (1 - origL) * (1 - origL) * 2.2 + origA * origA + origB * origB;
    const wBlack = Math.exp(-blackDist2 * inv2Sig2 * 1.8) * 0.65;
    const wWhite = Math.exp(-whiteDist2 * inv2Sig2 * 1.8) * 0.65;
    wSum += wBlack + wWhite;

    for (let i = 0; i < srcCenters.length; i++) {
      const s = srcCenters[i];
      const t = dstCenters[i];
      const dl = origL - s[0];
      const da = origA - s[1];
      const db = origB - s[2];
      const d2 = dl * dl + (da * da + db * db) * 1.6;
      const w = Math.exp(-d2 * inv2Sig2);
      wSum += w;
      dLAcc += (t[0] - s[0]) * w;
      dAAcc += (t[1] - s[1]) * w;
      dBAcc += (t[2] - s[2]) * w;
    }

    const invW = 1 / (wSum + 1e-6);
    const shiftL = dLAcc * invW;
    const shiftA = dAAcc * invW;
    const shiftB = dBAcc * invW;

    outL = clamp(origL + shiftL * (1 - config.preserveLuminance * 0.85), 0, 1);
    outA = origA + shiftA;
    outB = origB + shiftB;
  } else {
    // Film Grade (DaVinci 3-Zone Lift / Gamma / Gain + Chromatic Hue Steering + Filmic S-Curve)
    const pShadow = paletteLabs[0];
    const pLowMid = paletteLabs[Math.min(1, count - 1)];
    const pMid = paletteLabs[Math.floor((count - 1) * 0.5)];
    const pHighMid = paletteLabs[Math.max(0, count - 2)];
    const pHigh = paletteLabs[count - 1];

    // Smooth tonal zone masks (Shadows / Midtones / Highlights)
    const wShadow = Math.pow(1 - smoothstep(0.05, 0.55, origL), 1.35);
    const wHigh = Math.pow(smoothstep(0.42, 0.94, origL), 1.35);
    const wMid = clamp(1 - wShadow - wHigh, 0, 1);

    // Subtle lift/gamma/gain color cast (preserves original scene chromatic diversity!)
    const shadowTintA = mix(pShadow[1], pLowMid[1], 0.55);
    const shadowTintB = mix(pShadow[2], pLowMid[2], 0.55);
    const midTintA = pMid[1];
    const midTintB = pMid[2];
    const highTintA = mix(pHighMid[1], pHigh[1], 0.45);
    const highTintB = mix(pHighMid[2], pHigh[2], 0.45);

    const zoneA = shadowTintA * wShadow + midTintA * wMid + highTintA * wHigh;
    const zoneB = shadowTintB * wShadow + midTintB * wMid + highTintB * wHigh;

    // Gentle hue harmonization: steer saturated objects toward nearest palette hue WITHOUT flattening grays!
    const srcC = Math.hypot(origA, origB);
    let nearW = 0, nearA = 0, nearB = 0;
    for (let i = 0; i < count; i++) {
      const p = paletteLabs[i];
      const pC = Math.hypot(p[1], p[2]);
      if (pC < 0.015) continue;
      const dotH = srcC > 1e-4 ? (origA * p[1] + origB * p[2]) / (srcC * pC) : 0;
      const dL = origL - p[0];
      const w = Math.exp(-dL * dL * 4.5 + dotH * 2.4) * (0.3 + pC * 4.0);
      nearW += w;
      nearA += p[1] * w;
      nearB += p[2] * w;
    }
    if (nearW > 1e-5) {
      nearA /= nearW;
      nearB /= nearW;
    } else {
      nearA = zoneA;
      nearB = zoneB;
    }

    // Preserve neutral shadows & specular whites, keep rich original separation
    const cleanEnds = smoothstep(0.02, 0.12, origL) * (1 - 0.8 * smoothstep(0.88, 0.99, origL));
    const satMask = smoothstep(0.015, 0.12, srcC);

    // Additive film tint + chromatic hue steering (never crushes original colors to 0.25!)
    const steeredA = mix(origA, nearA * clamp(srcC / (Math.hypot(nearA, nearB) + 0.04), 0.55, 1.35), 0.48 * satMask);
    const steeredB = mix(origB, nearB * clamp(srcC / (Math.hypot(nearA, nearB) + 0.04), 0.55, 1.35), 0.48 * satMask);

    outA = steeredA + zoneA * 0.42 * cleanEnds;
    outB = steeredB + zoneB * 0.42 * cleanEnds;
    outL = mix(filmicCurve(origL, 0.85), origL, config.preserveLuminance * 0.55);
  }

  // Skin-tone protection in OKLCH
  if (config.skinProtect > 0.001) {
    const [, sC, sH] = oklabToOklch(origL, origA, origB);
    const hueDist = Math.min(Math.abs(sH - 46), 360 - Math.abs(sH - 46));
    const skinMask =
      (1 - smoothstep(14, 34, hueDist)) *
      smoothstep(0.02, 0.055, sC) *
      (1 - smoothstep(0.14, 0.22, sC)) *
      smoothstep(0.22, 0.36, origL) *
      (1 - smoothstep(0.82, 0.94, origL));
    const keep = skinMask * config.skinProtect * 0.82;
    outA = mix(outA, origA, keep);
    outB = mix(outB, origB, keep);
  }

  let finalL = mix(origL, outL, config.intensity);
  let finalA = mix(origA, outA, config.intensity);
  let finalB = mix(origB, outB, config.intensity);

  const contrastFactor = 1 + config.contrast * 0.65;
  finalL = clamp((finalL - 0.5) * contrastFactor + 0.5, 0, 1);

  const satFactor = 1 + config.saturation;
  finalA *= satFactor;
  finalB *= satFactor;

  const [sr, sg, sb] = oklabToSrgb(finalL, finalA, finalB);
  return [clamp(sr, 0, 1), clamp(sg, 0, 1), clamp(sb, 0, 1)];
}

export function generateCubeLUT(config, title = 'Some Look', size = 33) {
  const lines = [
    `TITLE "${title.replace(/"/g, '')}"`,
    `# Generated by Some (染め) Studio — OKLAB Film & SIGGRAPH Engine`,
    `LUT_3D_SIZE ${size}`,
    `DOMAIN_MIN 0.0 0.0 0.0`,
    `DOMAIN_MAX 1.0 1.0 1.0`,
    '',
  ];

  const denom = size - 1;
  for (let bIdx = 0; bIdx < size; bIdx++) {
    const b = bIdx / denom;
    for (let gIdx = 0; gIdx < size; gIdx++) {
      const g = gIdx / denom;
      for (let rIdx = 0; rIdx < size; rIdx++) {
        const r = rIdx / denom;
        const [or, og, ob] = gradePixelCPU(r, g, b, config);
        lines.push(`${or.toFixed(6)} ${og.toFixed(6)} ${ob.toFixed(6)}`);
      }
    }
  }
  return lines.join('\n');
}
