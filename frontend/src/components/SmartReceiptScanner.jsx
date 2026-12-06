import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileText,
  Flashlight,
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
            width: { ideal: 1600 },
            height: { ideal: 1200 },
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

  const handleModeSelect = (modeId) => {
    setErrorMsg("");
    setCameraUnavailable("");
    if (activeMode === modeId) {
      stopCameraStream();
      setActiveMode(null);
      return;
    }

    stopCameraStream();
    setCapturedRawSource(null);
    setPreviewUrl("");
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

  const analyzeImageSource = async (source, deg = rotationDeg, srcType = "gallery") => {
    setProcessing(true);
    setErrorMsg("");
    setProgressText("Analyzing Your Receipt...");
    try {
      const { ocrText, qrPayload, pngBlob, previewDataUrl } =
        await runReceiptOcrAndQr({
          fileOrDataUrl: source,
          rotationDegrees: deg,
          qrOnly: srcType === "qr",
          onProgress: (txt) => setProgressText(txt),
        });

      setPreviewUrl(previewDataUrl);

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
          "Could not analyze this image clearly. You can rotate, retake, or fill the fields manually below."
      );
    } finally {
      setProcessing(false);
    }
  };

  const handleCapturePhoto = async () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL("image/png");
    stopCameraStream();
    setCapturedRawSource(dataUrl);
    setPreviewUrl(dataUrl);
    setRotationDeg(0);
  };

  const handleRotatePreview = async () => {
    if (!capturedRawSource) return;
    const nextDeg = (rotationDeg + 90) % 360;
    setRotationDeg(nextDeg);
    try {
      const rotated = await rotateImagePreview(capturedRawSource, nextDeg);
      setPreviewUrl(rotated.previewDataUrl);
    } catch {
      // Non-blocking preview rotate fallback
    }
  };

  const handleRetake = () => {
    setCapturedRawSource(null);
    setPreviewUrl("");
    setRotationDeg(0);
    setErrorMsg("");
    void startCamera("camera", facingMode);
  };

  const handleFileChosen = async (file, forceQr = false) => {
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

    // Standard image file (including HEIC)
    setCapturedRawSource(file);
    setRotationDeg(0);
    try {
      const quick = await rotateImagePreview(file, 0);
      setPreviewUrl(quick.previewDataUrl);
    } catch {
      // OCR runner handles HEIC dynamic conversion if needed
    }
    await analyzeImageSource(file, 0, forceQr ? "qr" : "gallery");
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
              <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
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
                      analyzeImageSource(capturedRawSource, rotationDeg, "camera")
                    }
                    className="px-4 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white inline-flex items-center gap-1.5 disabled:opacity-60"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Extract Receipt Details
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
                    if (f) {
                      setCapturedRawSource(f);
                      void analyzeImageSource(f, 0, "camera");
                    }
                  }}
                />
              </div>
            ) : (
              <div className="space-y-3">
                <div className="relative rounded-xl overflow-hidden bg-black aspect-video flex items-center justify-center">
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    autoPlay
                    className="w-full h-full object-cover"
                  />
                  {!cameraActive && (
                    <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-300">
                      Starting camera...
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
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
                  e.target.value = "";
                  if (f) void handleFileChosen(f, false);
                }}
              />
            </div>

            {previewUrl && !processing && (
              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700/70 bg-slate-50 dark:bg-[#0B1220]/70">
                <div className="flex items-center gap-2.5">
                  <img
                    src={previewUrl}
                    alt="Uploaded receipt thumbnail"
                    className="w-12 h-12 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                  />
                  <span className="text-xs text-slate-600 dark:text-slate-300">
                    Need to fix orientation?
                  </span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    if (!capturedRawSource) return;
                    const nextDeg = (rotationDeg + 90) % 360;
                    setRotationDeg(nextDeg);
                    await analyzeImageSource(capturedRawSource, nextDeg, "gallery");
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  Rotate & Re-scan
                </button>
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
              <span className="text-[10px] uppercase text-slate-400">Merchant</span>
              <p className="font-semibold text-slate-900 dark:text-white truncate">
                {detectedReceipt.merchant || "Not detected"}
              </p>
            </div>
            <div className="p-2 rounded-lg bg-white/70 dark:bg-[#0B1220]/70 border border-slate-200/70 dark:border-slate-700/60">
              <span className="text-[10px] uppercase text-slate-400">
                {detectedReceipt.gst_amount ? "Final Payable (incl. GST)" : "Detected Amount"}
              </span>
              <p className="font-mono font-bold text-slate-900 dark:text-white">
                {detectedReceipt.amount != null
                  ? formatCurrency(detectedReceipt.amount, currency)
                  : "Enter manually below"}
              </p>
            </div>
            <div className="p-2 rounded-lg bg-white/70 dark:bg-[#0B1220]/70 border border-slate-200/70 dark:border-slate-700/60">
              <span className="text-[10px] uppercase text-slate-400">Invoice / Ref</span>
              <p className="font-mono text-slate-900 dark:text-white truncate">
                {detectedReceipt.invoice_number ||
                  detectedReceipt.transaction_reference ||
                  "Not listed"}
              </p>
            </div>
            {(detectedReceipt.subtotal != null ||
              detectedReceipt.gst_amount != null ||
              detectedReceipt.transaction_time) && (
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
                {detectedReceipt.transaction_time && (
                  <span>
                    Time: <strong>{detectedReceipt.transaction_time}</strong>
                  </span>
                )}
              </div>
            )}
          </div>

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
