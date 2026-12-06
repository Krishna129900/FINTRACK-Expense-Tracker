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

export async function rotateImagePreview(fileOrDataUrl, rotationDegrees = 0) {
  const loaded = await loadImageSource(fileOrDataUrl);
  const canvas = renderRotatedCanvas(loaded, rotationDegrees);
  const blob = await new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b), "image/png", 0.95)
  );
  return {
    previewDataUrl: canvas.toDataURL("image/png"),
    pngBlob: blob,
    canvas,
  };
}

export async function runReceiptOcrAndQr({
  fileOrDataUrl,
  rotationDegrees = 0,
  qrOnly = false,
  onProgress,
}) {
  onProgress?.("Preparing image & scanning QR codes...");
  const { previewDataUrl, pngBlob, canvas } = await rotateImagePreview(
    fileOrDataUrl,
    rotationDegrees
  );

  const qrPayload = await decodeQrFromCanvas(canvas);
  if (qrOnly) {
    return {
      ocrText: "",
      qrPayload,
      previewDataUrl,
      pngBlob,
    };
  }
  const ocrCanvas = buildHighContrastOcrCanvas(canvas);

  onProgress?.("Analyzing Your Receipt...");
  let ocrText = "";
  try {
    const { createWorker } = await import("tesseract.js");
    const worker = await createWorker("eng", 1, {
      logger: (msg) => {
        if (msg?.status === "recognizing text" && typeof msg.progress === "number") {
          const pct = Math.round(msg.progress * 100);
          onProgress?.(`Analyzing Your Receipt... (${pct}%)`);
        }
      },
    });

    try {
      const result = await worker.recognize(ocrCanvas);
      ocrText = (result?.data?.text || "").trim();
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
    pngBlob,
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
