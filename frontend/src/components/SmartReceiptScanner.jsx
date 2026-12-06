import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Crop,
  FileText,
  Flashlight,
  Focus,
  Languages,
  Link2,
  Loader2,
  QrCode,
  RefreshCw,
  RotateCw,
  ShieldAlert,
  Sparkles,
  SwitchCamera,
  Upload,
  X,
} from "lucide-react";
import { receiptScannerApi } from "../services/api";
import { formatCurrency, formatDate } from "../utils/formatters";
import {
  extractQrFromVideoFrame,
  rotateImagePreview,
  runReceiptOcrAndQr,
} from "../utils/receiptOcr";

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXTS = [".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif", ".pdf"];

const ACTION_CARDS = [
  {
    id: "camera",
    label: "Camera Scan",
    subtitle: "Capture bill or receipt",
    icon: Camera,
    accent: "from-blue-500/20 to-cyan-500/10 text-blue-500 border-blue-500/30",
  },
  {
    id: "upload",
    label: "Upload Receipt",
    subtitle: "JPG, PNG, WEBP, HEIC, PDF",
    icon: Upload,
    accent: "from-emerald-500/20 to-teal-500/10 text-emerald-500 border-emerald-500/30",
  },
  {
    id: "link",
    label: "Paste Link",
    subtitle: "HTTPS invoice or image",
    icon: Link2,
    accent: "from-violet-500/20 to-indigo-500/10 text-violet-500 border-violet-500/30",
  },
  {
    id: "qr",
    label: "Scan QR",
    subtitle: "UPI, invoice, receipt QR",
    icon: QrCode,
    accent: "from-amber-500/20 to-orange-500/10 text-amber-500 border-amber-500/30",
  },
];

export default function SmartReceiptScanner({
  currency = "INR",
  detectedReceipt,
  onReceiptDetected,
  onChooseAmbiguousType,
  allowDuplicate,
  onToggleAllowDuplicate,
  duplicateOverrideList,
  onClearReceipt,
}) {
  const shouldReduceMotion = useReducedMotion();

  const [activeMode, setActiveMode] = useState(null); // null | "camera" | "upload" | "link" | "qr"
  const [ocrLanguage, setOcrLanguage] = useState("eng"); // "eng" | "eng+hin"
  const [autoCropEnabled, setAutoCropEnabled] = useState(true);
  const [customCropRect, setCustomCropRect] = useState(null);
  const [cropDraft, setCropDraft] = useState({
    left: 0.04,
    top: 0.04,
    right: 0.96,
    bottom: 0.96,
  });
  const [orientedPreviewUrl, setOrientedPreviewUrl] = useState("");
  const [showCropEditor, setShowCropEditor] = useState(false);
  const [captureQuality, setCaptureQuality] = useState(null);
  const [lastSourceType, setLastSourceType] = useState("gallery");
  const [focusSupported, setFocusSupported] = useState(false);
  const [focusFeedback, setFocusFeedback] = useState("");
  const [processing, setProcessing] = useState(false);
  const [progressText, setProgressText] = useState("Analyzing Your Receipt...");
  const [errorMsg, setErrorMsg] = useState("");
  const [dragOver, setDragOver] = useState(false);

  // Camera & QR live stream refs
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const qrTimerRef = useRef(null);
  const qrBusyRef = useRef(false);
  const galleryInputRef = useRef(null);
  const qrImageInputRef = useRef(null);
  const mobileCameraFallbackRef = useRef(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraUnavailable, setCameraUnavailable] = useState("");
  const [facingMode, setFacingMode] = useState("environment");
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  // Captured / preview image state
  const [capturedRawSource, setCapturedRawSource] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [rotationDeg, setRotationDeg] = useState(0);

  // Link state
  const [receiptUrl, setReceiptUrl] = useState("");

  const stopCameraStream = useCallback(() => {
    if (qrTimerRef.current) {
      window.clearInterval(qrTimerRef.current);
      qrTimerRef.current = null;
    }
    qrBusyRef.current = false;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop failures
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setTorchSupported(false);
    setTorchOn(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCameraStream();
    };
  }, [stopCameraStream]);

  useEffect(() => {
    if (
      cameraActive &&
      streamRef.current &&
      videoRef.current &&
      videoRef.current.srcObject !== streamRef.current
    ) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play().catch(() => {});
    }
  }, [cameraActive, activeMode, previewUrl]);

  const startCamera = useCallback(
    async (mode, preferredFacing = facingMode) => {
      stopCameraStream();
      setCameraUnavailable("");
      setErrorMsg("");

      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        setCameraUnavailable(
          "Camera access is unavailable in this browser or context (requires HTTPS). Use gallery upload below instead."
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: preferredFacing },
            width: { ideal: 3840, min: 1280 },
            height: { ideal: 2160, min: 720 },
          },
          audio: false,
        });

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraActive(true);

        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack && typeof videoTrack.getCapabilities === "function") {
          const caps = videoTrack.getCapabilities();
          setTorchSupported(Boolean(caps?.torch));
          const focusModes = Array.isArray(caps?.focusMode) ? caps.focusMode : [];
          setFocusSupported(focusModes.length > 0);
          if (focusModes.includes("continuous")) {
            await videoTrack
              .applyConstraints({ advanced: [{ focusMode: "continuous" }] })
              .catch(() => {});
          }
        }

        if (mode === "qr") {
          qrTimerRef.current = window.setInterval(async () => {
            if (qrBusyRef.current || !videoRef.current) return;
            qrBusyRef.current = true;
            try {
              const payload = await extractQrFromVideoFrame(videoRef.current);
              if (payload) {
                stopCameraStream();
                await handleQrPayloadSubmit(payload);
              }
            } finally {
              qrBusyRef.current = false;
            }
          }, 260);
        }
      } catch (err) {
        const reason =
          err?.name === "NotAllowedError"
            ? "Camera permission was denied. Allow camera access or choose a receipt from your gallery."
            : "Could not access a camera on this device. Upload a receipt photo instead.";
        setCameraUnavailable(reason);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [facingMode, stopCameraStream]
  );

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()?.[0];
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next }] });
      setTorchOn(next);
    } catch {
      setErrorMsg("Flash/torch control is unavailable on this camera.");
    }
  };

  const handleTapToFocus = async () => {
    const track = streamRef.current?.getVideoTracks()?.[0];
    if (!track || !focusSupported) return;
    setFocusFeedback("Focusing camera...");
    try {
      const caps = typeof track.getCapabilities === "function" ? track.getCapabilities() : {};
      const modes = Array.isArray(caps?.focusMode) ? caps.focusMode : [];
      if (modes.includes("single-shot")) {
        await track.applyConstraints({ advanced: [{ focusMode: "single-shot" }] });
      }
      if (modes.includes("continuous")) {
        await track.applyConstraints({ advanced: [{ focusMode: "continuous" }] });
      }
      setFocusFeedback("Autofocus locked");
    } catch {
      setFocusFeedback("");
    }
    window.setTimeout(() => setFocusFeedback(""), 1400);
  };

  const handleModeSelect = (modeId) => {
    setErrorMsg("");
    setCameraUnavailable("");
    setFocusFeedback("");
    if (activeMode === modeId) {
      stopCameraStream();
      setActiveMode(null);
      return;
    }

    stopCameraStream();
    setCapturedRawSource(null);
    setPreviewUrl("");
    setOrientedPreviewUrl("");
    setCustomCropRect(null);
    setShowCropEditor(false);
    setCaptureQuality(null);
    setRotationDeg(0);
    setActiveMode(modeId);

    if (modeId === "camera" || modeId === "qr") {
      void startCamera(modeId, facingMode);
    }
  };

  const handleQrPayloadSubmit = async (qrPayload, autoFetch = false) => {
    setProcessing(true);
    setProgressText("Analyzing Your Receipt...");
    setErrorMsg("");
    try {
      const res = await receiptScannerApi.scanQr({
        qr_payload: qrPayload,
        auto_fetch_url: autoFetch,
      });

      if (res.needs_client_ocr && res.sanitized_image_data_url) {
        await processServerReturnedImage({
          imageUrl: res.sanitized_image_data_url,
          sourceType: "qr",
          sourceUrl: res.source_url,
        });
        return;
      }

      if (res.receipt) {
        onReceiptDetected(res.receipt);
      }
    } catch (err) {
      setErrorMsg(err.message || "Could not decode QR code.");
    } finally {
      setProcessing(false);
    }
  };

  const processServerReturnedImage = async ({
    imageUrl,
    sourceType,
    sourceUrl,
  }) => {
    setProgressText("Analyzing Your Receipt...");
    const ocrResult = await runReceiptOcrAndQr({
      fileOrDataUrl: imageUrl,
      rotationDegrees: 0,
      onProgress: (txt) => setProgressText(txt),
    });

    const scanRes =
      sourceType === "link" && sourceUrl
        ? await receiptScannerApi.processLink({
            url: sourceUrl,
            ocr_text: ocrResult.ocrText,
            qr_payload: ocrResult.qrPayload || "",
          })
        : await receiptScannerApi.scan({
            ocr_text: ocrResult.ocrText,
            qr_payload: ocrResult.qrPayload || "",
            source_type: sourceType,
          });

    if (scanRes.receipt) {
      onReceiptDetected(scanRes.receipt);
    }
  };

  const analyzeImageSource = async (
    source,
    deg = rotationDeg,
    srcType = "gallery",
    opts = {}
  ) => {
    const effectiveLang = opts.language ?? ocrLanguage;
    const effectiveAutoCrop = opts.autoCrop ?? autoCropEnabled;
    const effectiveCrop =
      opts.customCropRect !== undefined ? opts.customCropRect : customCropRect;

    setProcessing(true);
    setErrorMsg("");
    setLastSourceType(srcType);
    setProgressText("Analyzing Your Receipt...");
    try {
      const {
        ocrText,
        qrPayload,
        pngBlob,
        previewDataUrl,
        orientedPreviewDataUrl,
        quality,
      } = await runReceiptOcrAndQr({
        fileOrDataUrl: source,
        rotationDegrees: deg,
        customCropRect: effectiveCrop,
        autoCrop: effectiveAutoCrop,
        language: effectiveLang,
        qrOnly: srcType === "qr",
        onProgress: (txt) => setProgressText(txt),
      });

      setPreviewUrl(previewDataUrl);
      setOrientedPreviewUrl(orientedPreviewDataUrl || previewDataUrl);
      if (quality) {
        setCaptureQuality(quality);
        if (quality.cropRect && !effectiveCrop) {
          setCropDraft(quality.cropRect);
        }
      }

      if (srcType === "qr") {
        if (!qrPayload) {
          setErrorMsg(
            "No QR code was detected in that image. Try a clearer crop or Upload Receipt instead."
          );
          return;
        }
        await handleQrPayloadSubmit(qrPayload);
        return;
      }

      if (qrPayload && (!ocrText || ocrText.length < 15)) {
        await handleQrPayloadSubmit(qrPayload);
        return;
      }

      const formData = new FormData();
      if (pngBlob) {
        formData.append("file", pngBlob, "receipt.png");
      }
      formData.append("source_type", srcType);
      formData.append("ocr_text", ocrText || "");
      if (qrPayload) {
        formData.append("qr_payload", qrPayload);
      }
      if (quality) {
        formData.append("is_blurry", quality.isBlurry ? "true" : "false");
        formData.append(
          "partially_visible",
          quality.partiallyVisible ? "true" : "false"
        );
        if (typeof quality.blurScore === "number") {
          formData.append("blur_score", String(quality.blurScore));
        }
      }

      const res =
        srcType === "gallery"
          ? await receiptScannerApi.upload(formData)
          : await receiptScannerApi.scan(formData);

      if (res.receipt) {
        onReceiptDetected(res.receipt);
      }
    } catch (err) {
      setErrorMsg(
        err.message ||
          "Could not analyze this image clearly. You can rotate, retake, adjust crop, or fill fields manually below."
      );
    } finally {
      setProcessing(false);
    }
  };

  const handleCapturePhoto = async () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2) return;

    let rawSource = null;
    const videoTrack = streamRef.current?.getVideoTracks()?.[0];

    // Prefer full-sensor hardware still photo capture when ImageCapture API is supported
    if (videoTrack && typeof window.ImageCapture === "function") {
      try {
        const imageCapture = new window.ImageCapture(videoTrack);
        if (typeof imageCapture.takePhoto === "function") {
          rawSource = await imageCapture.takePhoto();
        }
      } catch {
        rawSource = null;
      }
    }

    if (!rawSource) {
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth || 1920;
      canvas.height = video.videoHeight || 1080;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      rawSource = canvas.toDataURL("image/png");
    }

    stopCameraStream();
    setCapturedRawSource(rawSource);
    setRotationDeg(0);
    setCustomCropRect(null);
    setShowCropEditor(false);
    setLastSourceType("camera");

    try {
      const prepared = await rotateImagePreview(rawSource, 0, {
        autoCrop: autoCropEnabled,
      });
      setPreviewUrl(prepared.previewDataUrl);
      setOrientedPreviewUrl(prepared.orientedPreviewDataUrl || prepared.previewDataUrl);
      setCaptureQuality(prepared.quality || null);
      if (prepared.quality?.cropRect) {
        setCropDraft(prepared.quality.cropRect);
      }
    } catch {
      if (typeof rawSource === "string") {
        setPreviewUrl(rawSource);
        setOrientedPreviewUrl(rawSource);
      }
    }
  };

  const handleRotatePreview = async () => {
    if (!capturedRawSource) return;
    const nextDeg = (rotationDeg + 90) % 360;
    setRotationDeg(nextDeg);
    setCustomCropRect(null);
    try {
      const rotated = await rotateImagePreview(capturedRawSource, nextDeg, {
        autoCrop: autoCropEnabled,
      });
      setPreviewUrl(rotated.previewDataUrl);
      setOrientedPreviewUrl(rotated.orientedPreviewDataUrl || rotated.previewDataUrl);
      setCaptureQuality(rotated.quality || null);
      if (rotated.quality?.cropRect) {
        setCropDraft(rotated.quality.cropRect);
      }
    } catch {
      // Non-blocking preview rotate fallback
    }
  };

  const handleRetake = () => {
    setCapturedRawSource(null);
    setPreviewUrl("");
    setOrientedPreviewUrl("");
    setCustomCropRect(null);
    setShowCropEditor(false);
    setCaptureQuality(null);
    setRotationDeg(0);
    setErrorMsg("");
    void startCamera("camera", facingMode);
  };

  const handleFileChosen = async (file, forceQr = false, sourceOverride = null) => {
    if (!file) return;
    setErrorMsg("");

    const lowerName = (file.name || "").toLowerCase();
    const dotIdx = lowerName.lastIndexOf(".");
    const ext = dotIdx >= 0 ? lowerName.slice(dotIdx) : "";
    if (ext && !ALLOWED_EXTS.includes(ext)) {
      setErrorMsg(
        `Unsupported file '${ext}'. Allowed formats: JPG, JPEG, PNG, WEBP, HEIC, or PDF.`
      );
      return;
    }
    if (file.size > MAX_BYTES) {
      setErrorMsg("Receipt file exceeds the 10 MB size limit.");
      return;
    }

    if (ext === ".pdf" || file.type === "application/pdf") {
      setProcessing(true);
      setProgressText("Analyzing Your Receipt...");
      try {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("source_type", "gallery");
        const res = await receiptScannerApi.upload(fd);

        if (res.needs_client_ocr && res.sanitized_image_data_url) {
          await processServerReturnedImage({
            imageUrl: res.sanitized_image_data_url,
            sourceType: "gallery",
          });
        } else if (res.receipt) {
          onReceiptDetected(res.receipt);
        }
      } catch (err) {
        setErrorMsg(err.message || "Could not parse this PDF receipt.");
      } finally {
        setProcessing(false);
      }
      return;
    }

    // Standard image file (including HEIC or Native Android CameraX JPEG)
    const effectiveSource = forceQr ? "qr" : sourceOverride || "gallery";
    setCapturedRawSource(file);
    setRotationDeg(0);
    setCustomCropRect(null);
    setShowCropEditor(false);
    setLastSourceType(effectiveSource);
    await analyzeImageSource(file, 0, effectiveSource, {
      customCropRect: null,
      autoCrop: autoCropEnabled,
    });
  };

  const handleProcessLink = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    const trimmed = receiptUrl.trim();
    if (!trimmed) {
      setErrorMsg("Paste a valid HTTPS receipt or invoice link first.");
      return;
    }
    if (!trimmed.toLowerCase().startsWith("https://")) {
      setErrorMsg("Only secure HTTPS links are accepted.");
      return;
    }

    setProcessing(true);
    setProgressText("Analyzing Your Receipt...");
    try {
      const res = await receiptScannerApi.processLink({ url: trimmed });
      if (res.needs_client_ocr && res.sanitized_image_data_url) {
        await processServerReturnedImage({
          imageUrl: res.sanitized_image_data_url,
          sourceType: "link",
          sourceUrl: res.source_url || trimmed,
        });
      } else if (res.receipt) {
        onReceiptDetected(res.receipt);
      }
    } catch (err) {
      setErrorMsg(err.message || "Could not process this receipt URL.");
    } finally {
      setProcessing(false);
    }
  };

  const allDuplicates =
    duplicateOverrideList && duplicateOverrideList.length > 0
      ? duplicateOverrideList
      : detectedReceipt?.potential_duplicates || [];

  const handleApplyCropDraft = async (shouldScanNow = true) => {
    const safeCrop = {
      left: Math.max(0, Math.min(0.85, Number(cropDraft.left) || 0)),
      top: Math.max(0, Math.min(0.85, Number(cropDraft.top) || 0)),
      right: Math.min(1, Math.max((Number(cropDraft.left) || 0) + 0.12, Number(cropDraft.right) || 1)),
      bottom: Math.min(1, Math.max((Number(cropDraft.top) || 0) + 0.12, Number(cropDraft.bottom) || 1)),
    };
    setCustomCropRect(safeCrop);
    setShowCropEditor(false);
    if (!capturedRawSource) return;

    if (shouldScanNow) {
      await analyzeImageSource(capturedRawSource, rotationDeg, lastSourceType, {
        customCropRect: safeCrop,
        autoCrop: false,
      });
    } else {
      try {
        const preview = await rotateImagePreview(capturedRawSource, rotationDeg, {
          customCropRect: safeCrop,
          autoCrop: false,
        });
        setPreviewUrl(preview.previewDataUrl);
        setCaptureQuality(preview.quality || null);
      } catch {
        // Ignore preview error
      }
    }
  };

  const renderQualityAndCropPanel = (sourceMode) => {
    const showQualityBanner =
      captureQuality &&
      (captureQuality.isBlurry ||
        captureQuality.partiallyVisible ||
        captureQuality.isLowLight ||
        captureQuality.autoCropped ||
        captureQuality.perspectiveCorrected);

    const cropSourceUrl = orientedPreviewUrl || previewUrl;

    return (
      <div className="space-y-2.5">
        {showQualityBanner && (
          <div
            className={`p-2.5 rounded-xl border text-[11px] flex flex-wrap items-center justify-between gap-2 ${
              captureQuality.isBlurry || captureQuality.partiallyVisible
                ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                : "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300"
            }`}
          >
            <div className="flex items-start gap-2 min-w-0">
              {captureQuality.isBlurry || captureQuality.partiallyVisible ? (
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              )}
              <span>
                {captureQuality.isBlurry
                  ? "Photo looks blurry — retake steadily or zoom closer to receipt text for highest accuracy."
                  : captureQuality.partiallyVisible
                    ? "Receipt edge reaches photo border — verify full amount & merchant or adjust crop."
                    : captureQuality.isLowLight
                      ? "Dim lighting detected — auto-normalized shadows & boosted contrast for OCR."
                      : captureQuality.perspectiveCorrected
                        ? "Receipt edges aligned, perspective straightened & contrast boosted."
                        : "Receipt borders detected, background cropped & contrast boosted."}
              </span>
            </div>
            {sourceMode === "camera" && captureQuality.isBlurry && (
              <button
                type="button"
                onClick={handleRetake}
                className="px-2 py-1 rounded-lg bg-amber-500 text-slate-950 font-semibold shrink-0"
              >
                Retake Sharp Photo
              </button>
            )}
          </div>
        )}

        {/* Language & Crop Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5">
            <Languages className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-slate-500 dark:text-slate-400">OCR Script:</span>
            <button
              type="button"
              onClick={() => setOcrLanguage("eng")}
              className={`px-2 py-0.5 rounded-md border font-medium ${
                ocrLanguage === "eng"
                  ? "border-blue-500 bg-blue-500/15 text-blue-600 dark:text-blue-400"
                  : "border-slate-300 dark:border-slate-700 text-slate-500"
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setOcrLanguage("eng+hin")}
              className={`px-2 py-0.5 rounded-md border font-medium ${
                ocrLanguage === "eng+hin"
                  ? "border-blue-500 bg-blue-500/15 text-blue-600 dark:text-blue-400"
                  : "border-slate-300 dark:border-slate-700 text-slate-500"
              }`}
            >
              English + Hindi
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowCropEditor((prev) => !prev)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800 font-medium"
          >
            <Crop className="w-3 h-3" />
            {showCropEditor ? "Hide Crop Box" : "Adjust Crop"}
          </button>
        </div>

        {/* Interactive Receipt Boundary / Crop Adjustment Editor */}
        {showCropEditor && cropSourceUrl && (
          <div className="p-3 rounded-xl border border-blue-500/30 bg-white/80 dark:bg-[#070B14]/90 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                Trim background around receipt
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const reset = { left: 0, top: 0, right: 1, bottom: 1 };
                    setCropDraft(reset);
                    setAutoCropEnabled(false);
                    setCustomCropRect(reset);
                  }}
                  className="text-[11px] font-medium text-blue-500 hover:text-blue-400"
                >
                  Use Full Image
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setAutoCropEnabled(true);
                    setCustomCropRect(null);
                    setShowCropEditor(false);
                    if (capturedRawSource) {
                      await analyzeImageSource(
                        capturedRawSource,
                        rotationDeg,
                        lastSourceType,
                        { customCropRect: null, autoCrop: true }
                      );
                    }
                  }}
                  className="text-[11px] font-medium text-emerald-500 hover:text-emerald-400"
                >
                  Auto-Detect Edges
                </button>
              </div>
            </div>

            <div className="relative rounded-lg overflow-hidden bg-slate-950 flex items-center justify-center max-h-52 mx-auto w-fit">
              <img
                src={cropSourceUrl}
                alt="Adjust receipt crop boundaries"
                className="max-h-52 object-contain block select-none"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute border-2 border-emerald-400 shadow-[0_0_0_9999px_rgba(2,6,23,0.55)]"
                style={{
                  left: `${Math.round(cropDraft.left * 100)}%`,
                  top: `${Math.round(cropDraft.top * 100)}%`,
                  width: `${Math.max(8, Math.round((cropDraft.right - cropDraft.left) * 100))}%`,
                  height: `${Math.max(8, Math.round((cropDraft.bottom - cropDraft.top) * 100))}%`,
                }}
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px] text-slate-500 dark:text-slate-400">
              <label className="space-y-0.5">
                <span>Left ({Math.round(cropDraft.left * 100)}%)</span>
                <input
                  type="range"
                  min={0}
                  max={0.75}
                  step={0.02}
                  value={cropDraft.left}
                  onChange={(e) =>
                    setCropDraft((prev) => ({
                      ...prev,
                      left: Math.min(Number(e.target.value), prev.right - 0.14),
                    }))
                  }
                  className="w-full accent-blue-500"
                />
              </label>
              <label className="space-y-0.5">
                <span>Top ({Math.round(cropDraft.top * 100)}%)</span>
                <input
                  type="range"
                  min={0}
                  max={0.75}
                  step={0.02}
                  value={cropDraft.top}
                  onChange={(e) =>
                    setCropDraft((prev) => ({
                      ...prev,
                      top: Math.min(Number(e.target.value), prev.bottom - 0.14),
                    }))
                  }
                  className="w-full accent-blue-500"
                />
              </label>
              <label className="space-y-0.5">
                <span>Right ({Math.round(cropDraft.right * 100)}%)</span>
                <input
                  type="range"
                  min={0.25}
                  max={1}
                  step={0.02}
                  value={cropDraft.right}
                  onChange={(e) =>
                    setCropDraft((prev) => ({
                      ...prev,
                      right: Math.max(Number(e.target.value), prev.left + 0.14),
                    }))
                  }
                  className="w-full accent-blue-500"
                />
              </label>
              <label className="space-y-0.5">
                <span>Bottom ({Math.round(cropDraft.bottom * 100)}%)</span>
                <input
                  type="range"
                  min={0.25}
                  max={1}
                  step={0.02}
                  value={cropDraft.bottom}
                  onChange={(e) =>
                    setCropDraft((prev) => ({
                      ...prev,
                      bottom: Math.max(Number(e.target.value), prev.top + 0.14),
                    }))
                  }
                  className="w-full accent-blue-500"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCropEditor(false)}
                className="px-2.5 py-1 rounded-lg text-[11px] border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={processing}
                onClick={() => handleApplyCropDraft(true)}
                className="px-3 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-500 text-white"
              >
                Apply Crop & Scan
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  const confidenceBadgeClass =
    detectedReceipt?.confidence === "high"
      ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
      : detectedReceipt?.confidence === "medium"
        ? "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30"
        : "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30";

  return (
    <div className="space-y-4">
      {/* Smart Add Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-600 to-cyan-500 flex items-center justify-center text-white shadow-sm">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              Smart Add Transaction
              <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 whitespace-nowrap shrink-0">
                OCR + QR + AI
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Scan receipts, upload invoices, paste HTTPS links, or decode QR codes to auto-fill below.
            </p>
          </div>
        </div>
        {(activeMode || detectedReceipt) && (
          <button
            type="button"
            onClick={() => {
              stopCameraStream();
              setActiveMode(null);
              setCapturedRawSource(null);
              setPreviewUrl("");
              setOrientedPreviewUrl("");
              setCustomCropRect(null);
              setShowCropEditor(false);
              setCaptureQuality(null);
              setErrorMsg("");
              onClearReceipt?.();
            }}
            className="text-xs font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 inline-flex items-center gap-1"
          >
            <X className="w-3.5 h-3.5" />
            Reset Scanner
          </button>
        )}
      </div>

      {/* 4 Action Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {ACTION_CARDS.map((card) => {
          const Icon = card.icon;
          const isSelected = activeMode === card.id;
          return (
            <motion.button
              key={card.id}
              type="button"
              whileHover={shouldReduceMotion ? undefined : { y: -2 }}
              whileTap={shouldReduceMotion ? undefined : { scale: 0.98 }}
              onClick={() => handleModeSelect(card.id)}
              className={`text-left p-3 rounded-xl border transition-all ${
                isSelected
                  ? "border-blue-500 bg-blue-500/10 dark:bg-blue-500/15 ring-2 ring-blue-500/25"
                  : "border-slate-200/80 dark:border-slate-700/70 bg-slate-50/70 dark:bg-[#0B1220]/70 hover:border-blue-400/50 hover:bg-slate-100/80 dark:hover:bg-slate-800/60"
              }`}
            >
              <div
                className={`w-8 h-8 rounded-lg bg-gradient-to-br border flex items-center justify-center mb-2 ${card.accent}`}
              >
                <Icon className="w-4 h-4" />
              </div>
              <p className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
                {card.label}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-tight">
                {card.subtitle}
              </p>
            </motion.button>
          );
        })}
      </div>

      {/* Error Message */}
      {errorMsg && (
        <div className="p-3 rounded-xl border border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400 text-xs flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Active Mode Workspace */}
      <AnimatePresence mode="wait">
        {activeMode === "camera" && (
          <motion.div
            key="camera-pane"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-slate-50/80 dark:bg-[#0B1220]/90 space-y-3"
          >
            {previewUrl ? (
              <div className="space-y-3">
                <div className="relative rounded-xl overflow-hidden bg-slate-900 flex items-center justify-center max-h-72">
                  <img
                    src={previewUrl}
                    alt="Captured receipt preview"
                    className="max-h-72 object-contain"
                  />
                </div>
                {renderQualityAndCropPanel("camera")}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleRotatePreview}
                      disabled={processing}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      Rotate 90°
                    </button>
                    <button
                      type="button"
                      onClick={handleRetake}
                      disabled={processing}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Retake
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() =>
                      analyzeImageSource(capturedRawSource, rotationDeg, "camera", {
                        customCropRect,
                        autoCrop: customCropRect ? false : autoCropEnabled,
                      })
                    }
                    className="px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white inline-flex items-center gap-1.5 disabled:opacity-60 shadow-sm"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Confirm & Scan
                  </button>
                </div>
              </div>
            ) : cameraUnavailable ? (
              <div className="text-center py-4 space-y-3">
                <p className="text-xs text-amber-600 dark:text-amber-400">
                  {cameraUnavailable}
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => mobileCameraFallbackRef.current?.click()}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-blue-600 text-white hover:bg-blue-500"
                  >
                    Take / Choose Photo
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModeSelect("upload")}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                  >
                    Switch to Gallery Upload
                  </button>
                </div>
                <input
                  ref={mobileCameraFallbackRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) {
                      void handleFileChosen(f, false, "camera");
                    }
                  }}
                />
              </div>
            ) : (
              <div className="space-y-3">
                <div
                  onClick={handleTapToFocus}
                  className="relative rounded-xl overflow-hidden bg-black aspect-[4/3] sm:aspect-video flex items-center justify-center cursor-crosshair"
                >
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    autoPlay
                    className="w-full h-full object-cover"
                  />
                  {/* Rectangular Receipt Frame Guide + Capture Tips */}
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-between p-3">
                    <div className="px-2.5 py-1 rounded-full bg-slate-950/75 border border-white/15 text-[10px] font-medium text-white text-center backdrop-blur-sm">
                      Place the complete receipt inside the frame.
                    </div>
                    <div className="relative w-[78%] max-w-[270px] h-[68%] rounded-xl border-2 border-cyan-400/85 shadow-[0_0_0_9999px_rgba(2,6,23,0.42)]">
                      <span className="absolute -top-0.5 -left-0.5 w-4 h-4 border-t-4 border-l-4 border-cyan-300 rounded-tl-md" />
                      <span className="absolute -top-0.5 -right-0.5 w-4 h-4 border-t-4 border-r-4 border-cyan-300 rounded-tr-md" />
                      <span className="absolute -bottom-0.5 -left-0.5 w-4 h-4 border-b-4 border-l-4 border-cyan-300 rounded-bl-md" />
                      <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 border-b-4 border-r-4 border-cyan-300 rounded-br-md" />
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-1.5 text-[10px] text-slate-100">
                      <span className="px-2 py-0.5 rounded-full bg-slate-950/75 border border-white/10">
                        Keep your camera steady.
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-950/75 border border-white/10">
                        Make sure the receipt is clearly visible.
                      </span>
                    </div>
                  </div>
                  {focusFeedback && (
                    <div className="pointer-events-none absolute top-11 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-full bg-emerald-500/90 text-white text-[10px] font-semibold">
                      {focusFeedback}
                    </div>
                  )}
                  {!cameraActive && (
                    <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-300 bg-slate-950/70">
                      Starting high-resolution camera...
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const next =
                          facingMode === "environment" ? "user" : "environment";
                        setFacingMode(next);
                        void startCamera("camera", next);
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
                    >
                      <SwitchCamera className="w-3.5 h-3.5" />
                      Flip
                    </button>
                    {focusSupported && (
                      <button
                        type="button"
                        onClick={handleTapToFocus}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
                      >
                        <Focus className="w-3.5 h-3.5" />
                        Focus
                      </button>
                    )}
                    {torchSupported && (
                      <button
                        type="button"
                        onClick={toggleTorch}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border inline-flex items-center gap-1.5 ${
                          torchOn
                            ? "border-amber-500 bg-amber-500/20 text-amber-500"
                            : "border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                        }`}
                      >
                        <Flashlight className="w-3.5 h-3.5" />
                        Flash
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleModeSelect("camera")}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      disabled={!cameraActive}
                      onClick={handleCapturePhoto}
                      className="px-4 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      Capture Receipt
                    </button>
                  </div>
                </div>
              </div>
            )}
          </motion.div>
        )}

        {activeMode === "upload" && (
          <motion.div
            key="upload-pane"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="space-y-3"
          >
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const dropped = e.dataTransfer?.files?.[0];
                if (dropped) void handleFileChosen(dropped, false);
              }}
              onClick={() => galleryInputRef.current?.click()}
              className={`cursor-pointer p-6 rounded-2xl border-2 border-dashed text-center transition-all ${
                dragOver
                  ? "border-blue-500 bg-blue-500/10"
                  : "border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0B1220]/70 hover:border-blue-400"
              }`}
            >
              <Upload className="w-7 h-7 text-blue-500 mx-auto mb-2" />
              <p className="text-xs font-semibold text-slate-800 dark:text-white">
                Drag & drop your receipt here, or tap to choose from gallery
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Supports JPG, JPEG, PNG, WEBP, HEIC & PDF up to 10 MB
              </p>
              <input
                ref={galleryInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp,.heic,.heif,.pdf"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  const sourceOverride = e.target.dataset.ftCaptureSource || null;
                  if (sourceOverride) {
                    delete e.target.dataset.ftCaptureSource;
                  }
                  e.target.value = "";
                  if (f) void handleFileChosen(f, false, sourceOverride);
                }}
              />
            </div>

            {previewUrl && !processing && (
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700/70 bg-slate-50 dark:bg-[#0B1220]/70 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <img
                      src={previewUrl}
                      alt="Uploaded receipt thumbnail"
                      className="w-12 h-12 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                    />
                    <div>
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-200 block">
                        Processed Receipt Preview
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Need to fix rotation, crop or language?
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        if (!capturedRawSource) return;
                        const nextDeg = (rotationDeg + 90) % 360;
                        setRotationDeg(nextDeg);
                        setCustomCropRect(null);
                        await analyzeImageSource(
                          capturedRawSource,
                          nextDeg,
                          lastSourceType,
                          { customCropRect: null, autoCrop: autoCropEnabled }
                        );
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      Rotate & Re-scan
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!capturedRawSource) return;
                        void analyzeImageSource(
                          capturedRawSource,
                          rotationDeg,
                          lastSourceType,
                          { customCropRect, autoCrop: customCropRect ? false : autoCropEnabled }
                        );
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white"
                    >
                      Re-scan Now
                    </button>
                  </div>
                </div>
                {renderQualityAndCropPanel("upload")}
              </div>
            )}
          </motion.div>
        )}

        {activeMode === "link" && (
          <motion.form
            key="link-pane"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            onSubmit={handleProcessLink}
            className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-slate-50/80 dark:bg-[#0B1220]/90 space-y-2.5"
          >
            <label
              htmlFor="receipt-link-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Receipt or Invoice URL (HTTPS only)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="receipt-link-input"
                type="url"
                value={receiptUrl}
                onChange={(e) => setReceiptUrl(e.target.value)}
                placeholder="Paste your receipt or invoice link here..."
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-slate-900 dark:text-white text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              />
              <button
                type="submit"
                disabled={processing}
                className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white shrink-0 disabled:opacity-60"
              >
                Extract Receipt
              </button>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Accepts public HTTPS receipt images, PDF invoices, and web invoice pages. Private/internal links are blocked.
            </p>
          </motion.form>
        )}

        {activeMode === "qr" && (
          <motion.div
            key="qr-pane"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-slate-50/80 dark:bg-[#0B1220]/90 space-y-3"
          >
            {cameraUnavailable ? (
              <div className="text-center py-3 space-y-2.5">
                <p className="text-xs text-amber-600 dark:text-amber-400">
                  {cameraUnavailable}
                </p>
                <button
                  type="button"
                  onClick={() => qrImageInputRef.current?.click()}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950"
                >
                  Upload QR Screenshot
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="relative rounded-xl overflow-hidden bg-black aspect-video flex items-center justify-center">
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    autoPlay
                    className="w-full h-full object-cover"
                  />
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="w-40 h-40 rounded-2xl border-2 border-amber-400/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Align UPI / Invoice QR inside the frame
                  </span>
                  <div className="flex items-center gap-2">
                    {torchSupported && (
                      <button
                        type="button"
                        onClick={toggleTorch}
                        className="px-2.5 py-1.5 rounded-lg text-xs border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
                      >
                        <Flashlight className="w-3.5 h-3.5" />
                        Flash
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => qrImageInputRef.current?.click()}
                      className="px-2.5 py-1.5 rounded-lg text-xs border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                    >
                      Scan QR Image
                    </button>
                    <button
                      type="button"
                      onClick={() => handleModeSelect("qr")}
                      className="px-2.5 py-1.5 rounded-lg text-xs border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                    >
                      Close
                    </button>
                  </div>
                </div>
              </div>
            )}
            <input
              ref={qrImageInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void handleFileChosen(f, true);
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Processing Loading State */}
      {processing && (
        <div className="p-4 rounded-2xl border border-blue-500/30 bg-blue-500/10 flex items-center gap-3">
          <Loader2 className="w-5 h-5 text-blue-500 animate-spin shrink-0" />
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              Analyzing Your Receipt...
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {progressText}
            </p>
          </div>
        </div>
      )}

      {/* Detected Preview Card */}
      {detectedReceipt && !processing && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="p-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 dark:bg-emerald-500/10 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                Transaction Details Detected!
              </span>
            </div>
            <span
              className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full border ${confidenceBadgeClass}`}
            >
              {detectedReceipt.confidence} Confidence
            </span>
          </div>

          {/* Payment QR warning (never auto-assumed paid) */}
          {detectedReceipt.warnings?.length > 0 && (
            <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs space-y-1">
              {detectedReceipt.warnings.map((w, idx) => (
                <div key={idx} className="flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {/* QR URL fetch option */}
          {detectedReceipt.qr_kind === "url" &&
            detectedReceipt.is_https_url &&
            detectedReceipt.detected_url && (
              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-white/70 dark:bg-[#0B1220]/70 border border-slate-200 dark:border-slate-700 text-xs">
                <span className="truncate text-slate-600 dark:text-slate-300">
                  QR link: {detectedReceipt.detected_url}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    handleQrPayloadSubmit(detectedReceipt.detected_url, true)
                  }
                  className="px-3 py-1 rounded-lg font-semibold bg-blue-600 text-white hover:bg-blue-500 shrink-0"
                >
                  Fetch Receipt Page
                </button>
              </div>
            )}

          {/* Ambiguous Income/Expense prompt */}
          {detectedReceipt.type_ambiguous && (
            <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 space-y-2">
              <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                {detectedReceipt.ambiguity_reason ||
                  "Is this transaction an Expense or Income?"}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onChooseAmbiguousType?.("expense")}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30 hover:bg-rose-500/25"
                >
                  Mark as Expense
                </button>
                <button
                  type="button"
                  onClick={() => onChooseAmbiguousType?.("income")}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/25"
                >
                  Mark as Income
                </button>
              </div>
            </div>
          )}

          {/* Metadata Summary Pills */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
            <div className="p-2 rounded-lg bg-white/70 dark:bg-[#0B1220]/70 border border-slate-200/70 dark:border-slate-700/60">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] uppercase text-slate-400">Merchant</span>
                {detectedReceipt.field_confidence?.merchant && (
                  <span className="text-[9px] uppercase font-semibold text-emerald-500">
                    {detectedReceipt.field_confidence.merchant}
                  </span>
                )}
              </div>
              <p className="font-semibold text-slate-900 dark:text-white truncate">
                {detectedReceipt.merchant || "Not detected"}
              </p>
            </div>
            <div className="p-2 rounded-lg bg-white/70 dark:bg-[#0B1220]/70 border border-slate-200/70 dark:border-slate-700/60">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] uppercase text-slate-400">
                  {detectedReceipt.gst_amount ? "Final Payable (incl. GST)" : "Detected Amount"}
                </span>
                {detectedReceipt.field_confidence?.amount && (
                  <span
                    className={`text-[9px] uppercase font-semibold ${
                      detectedReceipt.field_confidence.amount === "high"
                        ? "text-emerald-500"
                        : "text-amber-500"
                    }`}
                  >
                    {detectedReceipt.field_confidence.amount}
                  </span>
                )}
              </div>
              <p className="font-mono font-bold text-slate-900 dark:text-white">
                {detectedReceipt.amount != null && Number(detectedReceipt.amount) > 0
                  ? `${currency === "INR" ? "₹" : ""}${Number(detectedReceipt.amount).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                  : "Enter manually below"}
              </p>
            </div>
            <div className="p-2 rounded-lg bg-white/70 dark:bg-[#0B1220]/70 border border-slate-200/70 dark:border-slate-700/60">
              <span className="text-[10px] uppercase text-slate-400">
                {detectedReceipt.category ? `Category • ${detectedReceipt.transaction_type || "expense"}` : "Invoice / Ref"}
              </span>
              <p className="font-mono text-slate-900 dark:text-white truncate">
                {detectedReceipt.category ||
                  detectedReceipt.invoice_number ||
                  detectedReceipt.transaction_reference ||
                  "Not listed"}
              </p>
            </div>
            {(detectedReceipt.subtotal != null ||
              detectedReceipt.gst_amount != null ||
              detectedReceipt.discount_amount != null ||
              detectedReceipt.transaction_time ||
              detectedReceipt.invoice_number) && (
              <div className="col-span-2 sm:col-span-3 flex flex-wrap gap-3 text-[11px] text-slate-600 dark:text-slate-300 pt-0.5">
                {detectedReceipt.subtotal != null && (
                  <span>
                    Subtotal:{" "}
                    <strong>{formatCurrency(detectedReceipt.subtotal, currency)}</strong>
                  </span>
                )}
                {detectedReceipt.gst_amount != null && (
                  <span>
                    GST/Tax:{" "}
                    <strong>{formatCurrency(detectedReceipt.gst_amount, currency)}</strong>
                  </span>
                )}
                {detectedReceipt.discount_amount != null && detectedReceipt.discount_amount > 0 && (
                  <span>
                    Discount:{" "}
                    <strong>-{formatCurrency(detectedReceipt.discount_amount, currency)}</strong>
                  </span>
                )}
                {detectedReceipt.transaction_time && (
                  <span>
                    Time: <strong>{detectedReceipt.transaction_time}</strong>
                  </span>
                )}
                {detectedReceipt.invoice_number && (
                  <span>
                    Ref: <strong>{detectedReceipt.invoice_number}</strong>
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Scan & CV Quality Diagnostics */}
          {detectedReceipt.diagnostics?.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {detectedReceipt.diagnostics.slice(0, 4).map((diag, idx) => (
                <span
                  key={idx}
                  className="text-[10px] px-2 py-0.5 rounded-full bg-white/75 dark:bg-[#0B1220]/80 border border-slate-200/70 dark:border-slate-700/60 text-slate-600 dark:text-slate-300"
                >
                  {diag}
                </span>
              ))}
            </div>
          )}

          {/* Missing or Review Guidance */}
          {(detectedReceipt.missing_fields?.length > 0 ||
            detectedReceipt.review_fields?.length > 0) && (
            <div className="text-[11px] text-slate-600 dark:text-slate-300 flex items-start gap-1.5">
              <FileText className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
              <span>
                {detectedReceipt.missing_fields?.length > 0
                  ? `Missing: ${detectedReceipt.missing_fields.join(", ")}. Complete the highlighted fields below.`
                  : `Please verify: ${detectedReceipt.review_fields.join(", ")}.`}
              </span>
            </div>
          )}

          {/* Duplicate Detection Alert */}
          {allDuplicates.length > 0 && (
            <div className="p-3.5 rounded-xl border border-rose-500/40 bg-rose-500/10 space-y-2">
              <div className="flex items-start gap-2 text-rose-600 dark:text-rose-400">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <p className="text-xs font-bold">
                  This transaction may already exist in your FINTRACK account.
                </p>
              </div>
              <div className="space-y-1.5">
                {allDuplicates.map((dup) => (
                  <div
                    key={dup.id}
                    className="p-2 rounded-lg bg-white/80 dark:bg-[#0B1220]/80 border border-rose-500/20 text-xs flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-white truncate">
                        {dup.description}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {dup.category} • {formatDate(dup.transaction_date)} •{" "}
                        {dup.match_reasons?.join(", ")}
                      </p>
                    </div>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      {formatCurrency(dup.amount, currency)}
                    </span>
                  </div>
                ))}
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={allowDuplicate}
                  onChange={(e) => onToggleAllowDuplicate?.(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                I reviewed the match above and still want to record this transaction
              </label>
            </div>
          )}
        </motion.div>
      )}
    </div>
  );
}
