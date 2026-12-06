const MAX_CANVAS_EDGE = 2000;

async function convertHeicIfNeeded(file) {
  const name = (file?.name || "").toLowerCase();
  const type = (file?.type || "").toLowerCase();
  const looksHeic =
    type.includes("heic") ||
    type.includes("heif") ||
    name.endsWith(".heic") ||
    name.endsWith(".heif");

  if (!looksHeic) return file;

  // Test native browser decode first (Safari/iOS often supports HEIC natively)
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
      quality: 0.92,
    });
    return Array.isArray(converted) ? converted[0] : converted;
  }
}

async function loadImageSource(input) {
  if (typeof input === "string") {
    return await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve({ source: img, width: img.naturalWidth, height: img.naturalHeight });
      img.onerror = () => reject(new Error("Unable to decode image."));
      img.src = input;
    });
  }

  const blob = await convertHeicIfNeeded(input);
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(blob);
      return { source: bmp, width: bmp.width, height: bmp.height, closeable: true };
    } catch {
      // Fallback to object URL below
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

function renderRotatedCanvas(loaded, rotationDegrees = 0) {
  const normAngle = ((rotationDegrees % 360) + 360) % 360;
  const swapDims = normAngle === 90 || normAngle === 270;
  let w = loaded.width;
  let h = loaded.height;
  const scale = Math.min(1, MAX_CANVAS_EDGE / Math.max(w, h));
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

function buildHighContrastOcrCanvas(sourceCanvas) {
  const canvas = document.createElement("canvas");
  canvas.width = sourceCanvas.width;
  canvas.height = sourceCanvas.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(sourceCanvas, 0, 0);

  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const stretched = Math.min(255, Math.max(0, (gray - 128) * 1.25 + 128));
    data[i] = stretched;
    data[i + 1] = stretched;
    data[i + 2] = stretched;
  }
  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

export async function decodeQrFromCanvas(canvas) {
  if (!canvas || canvas.width === 0 || canvas.height === 0) return null;

  // Prefer hardware BarcodeDetector when browser supports qr_code
  if (typeof window !== "undefined" && "BarcodeDetector" in window) {
    try {
      const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
      const codes = await detector.detect(canvas);
      const hit = codes.find((c) => c?.rawValue);
      if (hit?.rawValue) return hit.rawValue.trim();
    } catch {
      // Fallback to jsQR cleanly
    }
  }

  try {
    const mod = await import("jsqr");
    const jsQR =
      typeof mod === "function"
        ? mod
        : typeof mod?.default === "function"
          ? mod.default
          : typeof mod?.default?.default === "function"
            ? mod.default.default
            : null;
    if (!jsQR) return null;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const code = jsQR(imgData.data, imgData.width, imgData.height, {
      inversionAttempts: "attemptBoth",
    });
    return code?.data ? code.data.trim() : null;
  } catch {
    return null;
  }
}

export async function rotateImagePreview(
  fileOrDataUrl,
  rotationDegrees = 0,
  { customCropRect = null, autoCrop = false } = {}
) {
  const {
    loadImageSource,
    renderOrientedCanvas,
    analyzeCanvasQuality,
    detectReceiptBoundaries,
    cropAndDewarpCanvas,
  } = await import("./receiptCv.js");

  const loaded = await loadImageSource(fileOrDataUrl);
  const orientedCanvas = renderOrientedCanvas(loaded, rotationDegrees);
  const detected = detectReceiptBoundaries(orientedCanvas);
  const effectiveCrop = customCropRect || (autoCrop ? detected.cropRect : { left: 0, top: 0, right: 1, bottom: 1 });
  const { canvas: activeCanvas, perspectiveCorrected, cropped } = cropAndDewarpCanvas(
    orientedCanvas,
    effectiveCrop,
    autoCrop && !customCropRect && detected.boundaryDetected ? detected.quad : null
  );
  const quality = analyzeCanvasQuality(activeCanvas);

  const blob = await new Promise((resolve) =>
    activeCanvas.toBlob((b) => resolve(b), "image/png", 0.96)
  );
  return {
    previewDataUrl: activeCanvas.toDataURL("image/png"),
    orientedPreviewDataUrl: orientedCanvas.toDataURL("image/png"),
    pngBlob: blob,
    canvas: activeCanvas,
    quality: {
      ...quality,
      partiallyVisible: detected.partiallyVisible,
      boundaryDetected: detected.boundaryDetected,
      autoCropped: cropped,
      perspectiveCorrected,
      cropRect: customCropRect || detected.cropRect,
      width: activeCanvas.width,
      height: activeCanvas.height,
    },
  };
}

function scoreOcrCandidate(text) {
  const trimmed = (text || "").trim();
  if (!trimmed) return 0;
  const digitMatches = trimmed.match(/\d/g)?.length || 0;
  const lineCount = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 1).length;
  return trimmed.length + digitMatches * 3 + lineCount * 6;
}

export async function runReceiptOcrAndQr({
  fileOrDataUrl,
  rotationDegrees = 0,
  customCropRect = null,
  autoCrop = true,
  language = "eng",
  qrOnly = false,
  onProgress,
}) {
  onProgress?.("Detecting receipt edges, lighting & QR codes...");
  const { preprocessReceiptImage, enhanceCanvasForOcr } = await import("./receiptCv.js");
  const {
    orientedCanvas,
    croppedCanvas,
    ocrCanvas,
    previewDataUrl,
    orientedPreviewDataUrl,
    pngBlob,
    quality,
  } = await preprocessReceiptImage(fileOrDataUrl, {
    rotationDegrees,
    customCropRect,
    autoCrop,
  });

  let qrPayload = await decodeQrFromCanvas(croppedCanvas);
  if (!qrPayload && quality.autoCropped) {
    qrPayload = await decodeQrFromCanvas(orientedCanvas);
  }
  if (qrOnly) {
    return {
      ocrText: "",
      qrPayload,
      previewDataUrl,
      orientedPreviewDataUrl,
      pngBlob,
      quality,
    };
  }

  onProgress?.("Analyzing Your Receipt...");
  let ocrText = "";
  try {
    const { createWorker } = await import("tesseract.js");
    const requestedLang = language === "eng+hin" ? "eng+hin" : "eng";
    let worker;
    try {
      worker = await createWorker(requestedLang, 1, {
        logger: (msg) => {
          if (msg?.status === "recognizing text" && typeof msg.progress === "number") {
            const pct = Math.round(msg.progress * 100);
            onProgress?.(`Analyzing Your Receipt... (${pct}%)`);
          }
        },
      });
    } catch (langErr) {
      if (requestedLang !== "eng") {
        worker = await createWorker("eng", 1, {
          logger: (msg) => {
            if (msg?.status === "recognizing text" && typeof msg.progress === "number") {
              const pct = Math.round(msg.progress * 100);
              onProgress?.(`Analyzing Your Receipt... (${pct}%)`);
            }
          },
        });
      } else {
        throw langErr;
      }
    }

    try {
      await worker.setParameters({
        tessedit_pageseg_mode: "6",
        preserve_interword_spaces: "1",
        user_defined_dpi: "300",
      });
      const pass1 = await worker.recognize(ocrCanvas);
      let bestText = (pass1?.data?.text || "").trim();
      let bestScore = scoreOcrCandidate(bestText);

      // Multi-pass fallback for tabular receipts, dark-mode bills, or fragmented prints
      const needsRetry = bestText.length < 30 || !/\d/.test(bestText);
      if (needsRetry) {
        onProgress?.("Re-checking receipt layout for small text...");
        await worker.setParameters({
          tessedit_pageseg_mode: "4",
          preserve_interword_spaces: "1",
          user_defined_dpi: "300",
        });
        const pass2 = await worker.recognize(ocrCanvas);
        const text2 = (pass2?.data?.text || "").trim();
        if (scoreOcrCandidate(text2) > bestScore) {
          bestText = text2;
          bestScore = scoreOcrCandidate(text2);
        }

        if (bestText.length < 25 && quality.autoCropped) {
          const fullOcrCanvas = enhanceCanvasForOcr(orientedCanvas);
          await worker.setParameters({
            tessedit_pageseg_mode: "6",
            preserve_interword_spaces: "1",
            user_defined_dpi: "300",
          });
          const pass3 = await worker.recognize(fullOcrCanvas);
          const text3 = (pass3?.data?.text || "").trim();
          if (scoreOcrCandidate(text3) > bestScore) {
            bestText = text3;
          }
        }
      }

      ocrText = bestText;
    } finally {
      await worker.terminate();
    }
  } catch (err) {
    if (!qrPayload) {
      throw err;
    }
  }

  return {
    ocrText,
    qrPayload,
    previewDataUrl,
    orientedPreviewDataUrl,
    pngBlob,
    quality,
  };
}

export async function extractQrFromVideoFrame(videoEl) {
  if (!videoEl || videoEl.readyState < 2) return null;
  const vw = videoEl.videoWidth || 0;
  const vh = videoEl.videoHeight || 0;
  if (!vw || !vh) return null;

  const scale = Math.min(1, 720 / Math.max(vw, vh));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(vw * scale));
  canvas.height = Math.max(1, Math.round(vh * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);

  return decodeQrFromCanvas(canvas);
}
