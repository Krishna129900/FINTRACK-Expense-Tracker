const MAX_CV_EDGE = 2800;
const ANALYSIS_MAX_EDGE = 320;
const BLUR_LAPLACIAN_THRESHOLD = 26;

async function convertHeicIfNeeded(file) {
  const name = (file?.name || "").toLowerCase();
  const type = (file?.type || "").toLowerCase();
  const looksHeic =
    type.includes("heic") ||
    type.includes("heif") ||
    name.endsWith(".heic") ||
    name.endsWith(".heif");

  if (!looksHeic) return file;

  try {
    const bmp = await createImageBitmap(file);
    bmp.close();
    return file;
  } catch {
    const mod = await import("heic2any");
    const heic2any = mod.default || mod;
    const converted = await heic2any({
      blob: file,
      toType: "image/png",
      quality: 0.95,
    });
    return Array.isArray(converted) ? converted[0] : converted;
  }
}

export async function loadImageSource(input) {
  if (typeof input === "string") {
    return await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () =>
        resolve({ source: img, width: img.naturalWidth, height: img.naturalHeight });
      img.onerror = () => reject(new Error("Unable to decode image."));
      img.src = input;
    });
  }

  const blob = await convertHeicIfNeeded(input);
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(blob, { imageOrientation: "from-image" });
      return { source: bmp, width: bmp.width, height: bmp.height, closeable: true };
    } catch {
      try {
        const bmp = await createImageBitmap(blob);
        return { source: bmp, width: bmp.width, height: bmp.height, closeable: true };
      } catch {
        // Fallback to Image element
      }
    }
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    return await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () =>
        resolve({ source: img, width: img.naturalWidth, height: img.naturalHeight });
      img.onerror = () => reject(new Error("Unsupported or unreadable image format."));
      img.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function renderOrientedCanvas(loaded, rotationDegrees = 0, maxEdge = MAX_CV_EDGE) {
  const normAngle = ((rotationDegrees % 360) + 360) % 360;
  const swapDims = normAngle === 90 || normAngle === 270;
  let w = loaded.width;
  let h = loaded.height;
  const scale = Math.min(1, maxEdge / Math.max(w, h));
  w = Math.max(1, Math.round(w * scale));
  h = Math.max(1, Math.round(h * scale));

  const canvas = document.createElement("canvas");
  canvas.width = swapDims ? h : w;
  canvas.height = swapDims ? w : h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((normAngle * Math.PI) / 180);
  ctx.drawImage(loaded.source, -w / 2, -h / 2, w, h);
  ctx.restore();

  if (loaded.closeable && typeof loaded.source?.close === "function") {
    loaded.source.close();
  }
  return canvas;
}

export function analyzeCanvasQuality(canvas, regionRect = null) {
  const w = canvas.width;
  const h = canvas.height;
  if (!w || !h) {
    return { blurScore: 0, meanLuma: 0, isBlurry: true, isLowLight: true };
  }

  // Analyze center ROI at up to 640px for fast, consistent Laplacian variance
  const rx = regionRect ? Math.max(0, Math.floor(regionRect.left * w)) : Math.floor(w * 0.08);
  const ry = regionRect ? Math.max(0, Math.floor(regionRect.top * h)) : Math.floor(h * 0.08);
  const rw = regionRect
    ? Math.max(16, Math.floor((regionRect.right - regionRect.left) * w))
    : Math.max(16, Math.floor(w * 0.84));
  const rh = regionRect
    ? Math.max(16, Math.floor((regionRect.bottom - regionRect.top) * h))
    : Math.max(16, Math.floor(h * 0.84));

  const sampleScale = Math.min(1, 560 / Math.max(rw, rh));
  const sw = Math.max(16, Math.round(rw * sampleScale));
  const sh = Math.max(16, Math.round(rh * sampleScale));

  const probe = document.createElement("canvas");
  probe.width = sw;
  probe.height = sh;
  const pCtx = probe.getContext("2d", { willReadFrequently: true });
  pCtx.drawImage(canvas, rx, ry, rw, rh, 0, 0, sw, sh);

  const data = pCtx.getImageData(0, 0, sw, sh).data;
  const gray = new Float32Array(sw * sh);
  let lumaSum = 0;

  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const g = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    gray[p] = g;
    lumaSum += g;
  }

  let lapSum = 0;
  let lapSqSum = 0;
  let count = 0;
  for (let y = 1; y < sh - 1; y++) {
    const rowOff = y * sw;
    for (let x = 1; x < sw - 1; x++) {
      const idx = rowOff + x;
      const lap =
        gray[idx - sw] +
        gray[idx + sw] +
        gray[idx - 1] +
        gray[idx + 1] -
        4 * gray[idx];
      lapSum += lap;
      lapSqSum += lap * lap;
      count++;
    }
  }

  const meanLap = count > 0 ? lapSum / count : 0;
  const blurScore = count > 0 ? lapSqSum / count - meanLap * meanLap : 0;
  const meanLuma = lumaSum / (sw * sh);

  return {
    blurScore: Math.round(blurScore * 100) / 100,
    meanLuma: Math.round(meanLuma * 10) / 10,
    isBlurry: blurScore < BLUR_LAPLACIAN_THRESHOLD,
    isLowLight: meanLuma < 75,
  };
}

function otsuThreshold(values) {
  const hist = new Int32Array(256);
  for (let i = 0; i < values.length; i++) {
    const bin = Math.max(0, Math.min(255, Math.round(values[i])));
    hist[bin]++;
  }
  const total = values.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];

  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let bestT = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > maxVar) {
      maxVar = between;
      bestT = t;
    }
  }
  return bestT;
}

export function detectReceiptBoundaries(canvas) {
  const srcW = canvas.width;
  const srcH = canvas.height;
  if (!srcW || !srcH) {
    return {
      boundaryDetected: false,
      partiallyVisible: false,
      quad: null,
      cropRect: { left: 0, top: 0, right: 1, bottom: 1 },
    };
  }

  const scale = Math.min(1, ANALYSIS_MAX_EDGE / Math.max(srcW, srcH));
  const w = Math.max(24, Math.round(srcW * scale));
  const h = Math.max(24, Math.round(srcH * scale));

  const work = document.createElement("canvas");
  work.width = w;
  work.height = h;
  const ctx = work.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0, w, h);

  const rgba = ctx.getImageData(0, 0, w, h).data;
  const score = new Float32Array(w * h);
  let borderSum = 0;
  let borderCount = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      const i = p * 4;
      const r = rgba[i];
      const g = rgba[i + 1];
      const b = rgba[i + 2];
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const chroma = maxC - minC;
      // Bright low-chroma score emphasizes neutral white/cream paper over colorful desks/hands
      const luma = 0.299 * r + 0.587 * g + 0.114 * b - 0.35 * chroma;
      const clamped = Math.max(0, Math.min(255, luma));
      score[p] = clamped;

      if (x < 3 || x >= w - 3 || y < 3 || y >= h - 3) {
        borderSum += clamped;
        borderCount++;
      }
    }
  }

  const borderMean = borderCount > 0 ? borderSum / borderCount : 200;
  // Already an unbordered bright/digital white receipt image -> preserve full area without cropping
  if (borderMean > 205) {
    return {
      boundaryDetected: false,
      partiallyVisible: false,
      quad: null,
      cropRect: { left: 0, top: 0, right: 1, bottom: 1 },
    };
  }

  const thresh = Math.max(otsuThreshold(score), Math.min(210, borderMean + 18));
  const rawMask = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) {
    rawMask[p] = score[p] >= thresh ? 1 : 0;
  }

  // 3x3 morphological closing to bridge printed dark text lines inside bright receipt paper
  const dilated = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      let any = 0;
      for (let dy = -1; dy <= 1 && !any; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (rawMask[(y + dy) * w + (x + dx)]) {
            any = 1;
            break;
          }
        }
      }
      dilated[p] = any;
    }
  }

  // Connected component BFS ignoring isolated bright glares at outer corners
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let bestComp = null;

  for (let start = 0; start < w * h; start++) {
    if (!dilated[start] || visited[start]) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    visited[start] = 1;

    let minX = w,
      maxX = 0,
      minY = h,
      maxY = 0;
    let count = 0;
    let tl = null,
      tr = null,
      br = null,
      bl = null;
    let minSum = Infinity,
      maxSum = -Infinity,
      maxDiff = -Infinity,
      minDiff = Infinity;

    while (head < tail) {
      const curr = queue[head++];
      const cy = Math.floor(curr / w);
      const cx = curr - cy * w;
      count++;

      if (cx < minX) minX = cx;
      if (cx > maxX) maxX = cx;
      if (cy < minY) minY = cy;
      if (cy > maxY) maxY = cy;

      const s = cx + cy;
      const d = cx - cy;
      if (s < minSum) {
        minSum = s;
        tl = { x: cx, y: cy };
      }
      if (s > maxSum) {
        maxSum = s;
        br = { x: cx, y: cy };
      }
      if (d > maxDiff) {
        maxDiff = d;
        tr = { x: cx, y: cy };
      }
      if (d < minDiff) {
        minDiff = d;
        bl = { x: cx, y: cy };
      }

      const nbrs = [curr - 1, curr + 1, curr - w, curr + w];
      for (let k = 0; k < 4; k++) {
        const nb = nbrs[k];
        if (nb >= 0 && nb < w * h && !visited[nb] && dilated[nb]) {
          const ny = Math.floor(nb / w);
          const nx = nb - ny * w;
          if (Math.abs(nx - cx) <= 1 && Math.abs(ny - cy) <= 1) {
            visited[nb] = 1;
            queue[tail++] = nb;
          }
        }
      }
    }

    if (!bestComp || count > bestComp.count) {
      bestComp = { count, minX, maxX, minY, maxY, tl, tr, br, bl };
    }
  }

  const areaFrac = bestComp ? bestComp.count / (w * h) : 0;
  if (!bestComp || areaFrac < 0.08) {
    return {
      boundaryDetected: false,
      partiallyVisible: areaFrac > 0.01 && areaFrac < 0.08,
      quad: null,
      cropRect: { left: 0, top: 0, right: 1, bottom: 1 },
    };
  }

  const boxW = (bestComp.maxX - bestComp.minX + 1) / w;
  const boxH = (bestComp.maxY - bestComp.minY + 1) / h;
  if (boxW < 0.16 || boxH < 0.16 || areaFrac > 0.94) {
    return {
      boundaryDetected: false,
      partiallyVisible: areaFrac < 0.12,
      quad: null,
      cropRect: { left: 0, top: 0, right: 1, bottom: 1 },
    };
  }

  const edgeTouches =
    (bestComp.minX <= 1 ? 1 : 0) +
    (bestComp.maxX >= w - 2 ? 1 : 0) +
    (bestComp.minY <= 1 ? 1 : 0) +
    (bestComp.maxY >= h - 2 ? 1 : 0);

  // Add slight outer safety padding so edge characters aren't clipped
  const padX = Math.max(2, Math.round(w * 0.015));
  const padY = Math.max(2, Math.round(h * 0.015));

  const cropRect = {
    left: Math.max(0, (bestComp.minX - padX) / w),
    top: Math.max(0, (bestComp.minY - padY) / h),
    right: Math.min(1, (bestComp.maxX + 1 + padX) / w),
    bottom: Math.min(1, (bestComp.maxY + 1 + padY) / h),
  };

  const toNorm = (pt, dx, dy) => ({
    x: Math.max(0, Math.min(1, (pt.x + dx) / w)),
    y: Math.max(0, Math.min(1, (pt.y + dy) / h)),
  });

  const quad = [
    toNorm(bestComp.tl, -padX, -padY),
    toNorm(bestComp.tr, padX, -padY),
    toNorm(bestComp.br, padX, padY),
    toNorm(bestComp.bl, -padX, padY),
  ];

  return {
    boundaryDetected: true,
    partiallyVisible: edgeTouches >= 3 && areaFrac < 0.72,
    quad,
    cropRect,
  };
}

function solveLinearSystem8(A, b) {
  const n = 8;
  const M = A.map((row, idx) => [...row, b[idx]]);
  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivotRow][col])) {
        pivotRow = r;
      }
    }
    const tmp = M[col];
    M[col] = M[pivotRow];
    M[pivotRow] = tmp;

    const div = M[col][col];
    if (Math.abs(div) < 1e-10) return null;
    for (let c = col; c <= n; c++) M[col][c] /= div;

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }
  return M.map((row) => row[n]);
}

function computeHomography(srcPts, dstPts) {
  const A = [];
  const b = [];
  for (let i = 0; i < 4; i++) {
    const [sx, sy] = srcPts[i];
    const [dx, dy] = dstPts[i];
    A.push([sx, sy, 1, 0, 0, 0, -dx * sx, -dx * sy]);
    b.push(dx);
    A.push([0, 0, 0, sx, sy, 1, -dy * sx, -dy * sy]);
    b.push(dy);
  }
  const sol = solveLinearSystem8(A, b);
  if (!sol) return null;
  return [...sol, 1];
}

export function cropAndDewarpCanvas(sourceCanvas, cropRect = null, quadNormalized = null) {
  const srcW = sourceCanvas.width;
  const srcH = sourceCanvas.height;

  // Use 4-point homography perspective warp when detected paper quad is meaningfully skewed
  if (quadNormalized && quadNormalized.length === 4) {
    const pts = quadNormalized.map((p) => [p.x * srcW, p.y * srcH]);
    const dist = (p1, p2) => Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const topW = dist(pts[0], pts[1]);
    const botW = dist(pts[3], pts[2]);
    const leftH = dist(pts[0], pts[3]);
    const rightH = dist(pts[1], pts[2]);

    let outW = Math.round(Math.max(topW, botW));
    let outH = Math.round(Math.max(leftH, rightH));
    if (outW >= 80 && outH >= 80) {
      const scale = Math.min(1, MAX_CV_EDGE / Math.max(outW, outH));
      outW = Math.max(80, Math.round(outW * scale));
      outH = Math.max(80, Math.round(outH * scale));

      const dstCornerPts = [
        [0, 0],
        [outW - 1, 0],
        [outW - 1, outH - 1],
        [0, outH - 1],
      ];
      // Inverse mapping: destination (x,y) -> source (u,v)
      const H = computeHomography(dstCornerPts, pts);
      if (H) {
        const srcCtx = sourceCanvas.getContext("2d", { willReadFrequently: true });
        const srcData = srcCtx.getImageData(0, 0, srcW, srcH).data;
        const outCanvas = document.createElement("canvas");
        outCanvas.width = outW;
        outCanvas.height = outH;
        const outCtx = outCanvas.getContext("2d", { willReadFrequently: true });
        const outImg = outCtx.createImageData(outW, outH);
        const dst = outImg.data;

        for (let y = 0; y < outH; y++) {
          for (let x = 0; x < outW; x++) {
            const denom = H[6] * x + H[7] * y + 1;
            const u = (H[0] * x + H[1] * y + H[2]) / denom;
            const v = (H[3] * x + H[4] * y + H[5]) / denom;
            const ui = Math.max(0, Math.min(srcW - 2, Math.floor(u)));
            const vi = Math.max(0, Math.min(srcH - 2, Math.floor(v)));
            const fx = Math.max(0, Math.min(1, u - ui));
            const fy = Math.max(0, Math.min(1, v - vi));

            const i00 = (vi * srcW + ui) * 4;
            const i10 = i00 + 4;
            const i01 = i00 + srcW * 4;
            const i11 = i01 + 4;
            const oIdx = (y * outW + x) * 4;

            for (let c = 0; c < 3; c++) {
              const top = srcData[i00 + c] * (1 - fx) + srcData[i10 + c] * fx;
              const bot = srcData[i01 + c] * (1 - fx) + srcData[i11 + c] * fx;
              dst[oIdx + c] = Math.round(top * (1 - fy) + bot * fy);
            }
            dst[oIdx + 3] = 255;
          }
        }
        outCtx.putImageData(outImg, 0, 0);
        return { canvas: outCanvas, perspectiveCorrected: true, cropped: true };
      }
    }
  }

  // Fallback / explicit rectangular user crop
  if (
    cropRect &&
    (cropRect.left > 0.005 ||
      cropRect.top > 0.005 ||
      cropRect.right < 0.995 ||
      cropRect.bottom < 0.995)
  ) {
    const sx = Math.max(0, Math.floor(cropRect.left * srcW));
    const sy = Math.max(0, Math.floor(cropRect.top * srcH));
    const sw = Math.max(32, Math.min(srcW - sx, Math.round((cropRect.right - cropRect.left) * srcW)));
    const sh = Math.max(32, Math.min(srcH - sy, Math.round((cropRect.bottom - cropRect.top) * srcH)));

    const out = document.createElement("canvas");
    out.width = sw;
    out.height = sh;
    const ctx = out.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
    return { canvas: out, perspectiveCorrected: false, cropped: true };
  }

  return { canvas: sourceCanvas, perspectiveCorrected: false, cropped: false };
}

/**
 * Advanced document image enhancement for OCR:
 * 1) Luminance grayscale + mild denoise
 * 2) Integral-image local illumination normalization (shadow & hotspot removal)
 * 3) Percentile contrast stretching (preserving crisp grey-to-black glyphs)
 * 4) Unsharp mask edge sharpening
 */
export function enhanceCanvasForOcr(sourceCanvas) {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const srcCtx = sourceCanvas.getContext("2d", { willReadFrequently: true });
  const rgba = srcCtx.getImageData(0, 0, w, h).data;
  const n = w * h;

  const gray = new Float32Array(n);
  for (let i = 0, p = 0; i < rgba.length; i += 4, p++) {
    gray[p] = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
  }

  // Edge-preserving light 3x3 smoothing to tame high-ISO paper speckle noise
  const denoised = new Float32Array(gray);
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const idx = row + x;
      denoised[idx] =
        (gray[idx] * 4 +
          gray[idx - 1] +
          gray[idx + 1] +
          gray[idx - w] +
          gray[idx + w]) /
        8;
    }
  }

  // O(W*H) Integral Image for fast uneven shadow/illumination surface removal
  const iw = w + 1;
  const integral = new Float64Array(iw * (h + 1));
  for (let y = 1; y <= h; y++) {
    let rowSum = 0;
    const srcRow = (y - 1) * w;
    const intRow = y * iw;
    const prevRow = (y - 1) * iw;
    for (let x = 1; x <= w; x++) {
      rowSum += denoised[srcRow + x - 1];
      integral[intRow + x] = integral[prevRow + x] + rowSum;
    }
  }

  const radius = Math.max(18, Math.min(64, Math.round(Math.max(w, h) / 24)));
  const normalized = new Float32Array(n);
  const hist = new Int32Array(256);

  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(h - 1, y + radius);
    const r0 = y0 * iw;
    const r1 = (y1 + 1) * iw;

    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(w - 1, x + radius);
      const area = (y1 - y0 + 1) * (x1 - x0 + 1);
      const sum =
        integral[r1 + (x1 + 1)] -
        integral[r0 + (x1 + 1)] -
        integral[r1 + x0] +
        integral[r0 + x0];
      const localMean = sum / area;
      // Scale slightly above local mean so paper background maps cleanly to pure white
      const paperRef = Math.max(48, localMean * 1.06);
      const val = Math.max(0, Math.min(255, (denoised[y * w + x] / paperRef) * 248));
      normalized[y * w + x] = val;
      hist[Math.round(val)]++;
    }
  }

  // Adaptive percentile contrast normalization [1st percentile .. 70th percentile]
  const lowTarget = Math.max(1, Math.floor(n * 0.01));
  const highTarget = Math.max(2, Math.floor(n * 0.72));
  let cum = 0;
  let blackPt = 20;
  let whitePt = 235;
  for (let b = 0; b < 256; b++) {
    cum += hist[b];
    if (cum >= lowTarget) {
      blackPt = b;
      break;
    }
  }
  cum = 0;
  for (let b = 0; b < 256; b++) {
    cum += hist[b];
    if (cum >= highTarget) {
      whitePt = Math.max(blackPt + 35, b);
      break;
    }
  }

  const contrasted = new Float32Array(n);
  const span = Math.max(35, whitePt - blackPt);
  for (let p = 0; p < n; p++) {
    const stretched = ((normalized[p] - blackPt) / span) * 255;
    contrasted[p] = Math.max(0, Math.min(255, stretched));
  }

  // Mild Unsharp Mask sharpening to crisp small numbers and currency signs
  const outCanvas = document.createElement("canvas");
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext("2d", { willReadFrequently: true });
  const outImg = outCtx.createImageData(w, h);
  const outData = outImg.data;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      let sharp = contrasted[p];
      if (x > 0 && x < w - 1 && y > 0 && y < h - 1) {
        const blur4 =
          (contrasted[p - 1] +
            contrasted[p + 1] +
            contrasted[p - w] +
            contrasted[p + w]) *
          0.25;
        sharp = contrasted[p] + 0.45 * (contrasted[p] - blur4);
      }
      const v = Math.max(0, Math.min(255, Math.round(sharp)));
      const o = p * 4;
      outData[o] = v;
      outData[o + 1] = v;
      outData[o + 2] = v;
      outData[o + 3] = 255;
    }
  }
  outCtx.putImageData(outImg, 0, 0);
  return outCanvas;
}

export async function preprocessReceiptImage(
  fileOrDataUrl,
  {
    rotationDegrees = 0,
    customCropRect = null,
    autoCrop = true,
  } = {}
) {
  const loaded = await loadImageSource(fileOrDataUrl);
  const orientedCanvas = renderOrientedCanvas(loaded, rotationDegrees, MAX_CV_EDGE);

  let detected = {
    boundaryDetected: false,
    partiallyVisible: false,
    quad: null,
    cropRect: { left: 0, top: 0, right: 1, bottom: 1 },
  };
  if (autoCrop && !customCropRect) {
    detected = detectReceiptBoundaries(orientedCanvas);
  }

  const effectiveCrop = customCropRect || detected.cropRect;
  const useQuad = !customCropRect && detected.boundaryDetected ? detected.quad : null;
  const { canvas: croppedCanvas, perspectiveCorrected, cropped } = cropAndDewarpCanvas(
    orientedCanvas,
    effectiveCrop,
    useQuad
  );

  const quality = analyzeCanvasQuality(croppedCanvas);
  const ocrCanvas = enhanceCanvasForOcr(croppedCanvas);

  const pngBlob = await new Promise((resolve) =>
    croppedCanvas.toBlob((b) => resolve(b), "image/png", 0.96)
  );

  return {
    orientedCanvas,
    croppedCanvas,
    ocrCanvas,
    previewDataUrl: croppedCanvas.toDataURL("image/png"),
    orientedPreviewDataUrl: orientedCanvas.toDataURL("image/png"),
    pngBlob,
    quality: {
      ...quality,
      partiallyVisible: detected.partiallyVisible,
      boundaryDetected: detected.boundaryDetected,
      autoCropped: cropped,
      perspectiveCorrected,
      cropRect: effectiveCrop,
      width: croppedCanvas.width,
      height: croppedCanvas.height,
    },
  };
}
