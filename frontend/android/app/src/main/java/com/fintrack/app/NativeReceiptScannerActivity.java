package com.fintrack.app;

import android.Manifest;
import android.animation.ObjectAnimator;
import android.animation.ValueAnimator;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Matrix;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.animation.LinearInterpolator;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.camera.core.Camera;
import androidx.camera.core.CameraSelector;
import androidx.camera.core.FocusMeteringAction;
import androidx.camera.core.ImageAnalysis;
import androidx.camera.core.ImageCapture;
import androidx.camera.core.ImageCaptureException;
import androidx.camera.core.ImageProxy;
import androidx.camera.core.MeteringPoint;
import androidx.camera.core.Preview;
import androidx.camera.lifecycle.ProcessCameraProvider;
import androidx.camera.view.PreviewView;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.exifinterface.media.ExifInterface;
import com.google.common.util.concurrent.ListenableFuture;
import com.google.mlkit.vision.barcode.BarcodeScanner;
import com.google.mlkit.vision.barcode.BarcodeScannerOptions;
import com.google.mlkit.vision.barcode.BarcodeScanning;
import com.google.mlkit.vision.barcode.common.Barcode;
import com.google.mlkit.vision.common.InputImage;
import java.io.File;
import java.io.FileOutputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Native CameraX receipt capture & MLKit QR scanner activity.
 * Runs exclusively for the Android APK and closes camera resources cleanly on exit.
 */
public class NativeReceiptScannerActivity extends AppCompatActivity {

    public static final String EXTRA_MODE = "scanner_mode"; // "camera" | "qr"
    public static final String EXTRA_DARK_MODE = "dark_mode";
    public static final String EXTRA_RESULT_TYPE = "result_type"; // "image" | "qr"
    public static final String EXTRA_FILE_PATH = "file_path";
    public static final String EXTRA_QR_PAYLOAD = "qr_payload";
    public static final String EXTRA_ERROR_CODE = "error_code";

    private static final int REQ_CAMERA_PERM = 9001;
    private static final int MAX_IMAGE_EDGE = 2800;
    private static final double NATIVE_BLUR_THRESHOLD = 24.0;
    private static final double NATIVE_LOW_LIGHT_THRESHOLD = 72.0;

    private String mode = "camera";
    private boolean darkMode = true;
    private boolean useRearCamera = true;
    private boolean torchEnabled = false;
    private boolean cameraRunning = false;
    private boolean pausedWithLiveCamera = false;

    private PreviewView previewView;
    private FrameLayout cameraContainer;
    private FrameLayout previewContainer;
    private ImageView capturedImageView;
    private TextView previewQualityBanner;
    private View scanLineView;
    private ObjectAnimator scanAnimator;
    private TextView statusLabel;
    private Button torchButton;
    private Button captureButton;
    private ProgressBar busySpinner;

    private ProcessCameraProvider cameraProvider;
    private Camera activeCamera;
    private ImageCapture imageCapture;
    private BarcodeScanner barcodeScanner;
    private ExecutorService analysisExecutor;
    private final AtomicBoolean qrHandled = new AtomicBoolean(false);

    private Bitmap currentBitmap;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        mode = getIntent().getStringExtra(EXTRA_MODE);
        if (!"qr".equals(mode)) {
            mode = "camera";
        }
        darkMode = getIntent().getBooleanExtra(EXTRA_DARK_MODE, true);
        analysisExecutor = Executors.newSingleThreadExecutor();

        buildUi();

        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
                == PackageManager.PERMISSION_GRANTED) {
            startCamera();
        } else {
            ActivityCompat.requestPermissions(
                    this,
                    new String[] { Manifest.permission.CAMERA },
                    REQ_CAMERA_PERM
            );
        }
    }

    private int dp(int val) {
        return Math.round(
                TypedValue.applyDimension(
                        TypedValue.COMPLEX_UNIT_DIP,
                        val,
                        getResources().getDisplayMetrics()
                )
        );
    }

    private GradientDrawable roundedBg(int fillColor, int strokeColor, int radiusDp) {
        GradientDrawable gd = new GradientDrawable();
        gd.setColor(fillColor);
        gd.setCornerRadius(dp(radiusDp));
        if (strokeColor != 0) {
            gd.setStroke(dp(1), strokeColor);
        }
        return gd;
    }

    private Button makePillButton(String text, int bgColor, int textColor, int borderColor) {
        Button btn = new Button(this);
        btn.setText(text);
        btn.setAllCaps(false);
        btn.setTextColor(textColor);
        btn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        btn.setBackground(roundedBg(bgColor, borderColor, 14));
        btn.setPadding(dp(14), dp(10), dp(14), dp(10));
        return btn;
    }

    private void buildUi() {
        int pageBg = darkMode ? Color.parseColor("#0A1128") : Color.parseColor("#F5F7FC");
        int cardBg = darkMode ? Color.parseColor("#101B3C") : Color.parseColor("#FFFFFF");
        int cardBorder = darkMode ? Color.parseColor("#25376B") : Color.parseColor("#E7EBF3");
        int primaryText = darkMode ? Color.WHITE : Color.parseColor("#101B3C");
        int mutedText = darkMode ? Color.parseColor("#94A3B8") : Color.parseColor("#718096");
        int accentBlue = Color.parseColor("#4361EE");

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(pageBg);
        root.setFitsSystemWindows(true);
        setContentView(root);

        // Top Header Bar
        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(dp(16), dp(14), dp(16), dp(12));

        TextView titleView = new TextView(this);
        titleView.setText("qr".equals(mode) ? "Scan QR Code" : "Smart Camera Receipt Scan");
        titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        titleView.setTextColor(primaryText);
        titleView.getPaint().setFakeBoldText(true);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(
                0,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                1f
        );
        header.addView(titleView, titleLp);

        Button closeBtn = makePillButton("Close", cardBg, primaryText, cardBorder);
        closeBtn.setOnClickListener(v -> cancelAndFinish(null));
        header.addView(closeBtn);
        root.addView(header);

        // Status subtitle
        statusLabel = new TextView(this);
        statusLabel.setText(
                "qr".equals(mode)
                        ? "Point your camera at a UPI, merchant, or invoice QR code"
                        : "Place the complete receipt inside the frame • Tap preview to focus"
        );
        statusLabel.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        statusLabel.setTextColor(mutedText);
        statusLabel.setPadding(dp(16), 0, dp(16), dp(10));
        root.addView(statusLabel);

        // Main Stage (Camera + Preview switcher)
        FrameLayout stage = new FrameLayout(this);
        LinearLayout.LayoutParams stageLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f
        );
        stageLp.setMargins(dp(16), 0, dp(16), dp(12));
        stage.setBackground(roundedBg(Color.BLACK, cardBorder, 18));
        stage.setClipToOutline(true);
        root.addView(stage, stageLp);

        cameraContainer = new FrameLayout(this);
        stage.addView(
                cameraContainer,
                new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                )
        );

        previewView = new PreviewView(this);
        previewView.setScaleType(PreviewView.ScaleType.FILL_CENTER);
        cameraContainer.addView(
                previewView,
                new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                )
        );

        // Reticle Frame + Animated Laser Scan Line (tall rectangle for receipts, square for QR)
        int reticleW = "qr".equals(mode) ? dp(230) : dp(270);
        int reticleH = "qr".equals(mode) ? dp(230) : dp(370);
        FrameLayout reticle = new FrameLayout(this);
        reticle.setBackground(
                roundedBg(
                        Color.TRANSPARENT,
                        "qr".equals(mode)
                                ? Color.parseColor("#8B78F6")
                                : Color.parseColor("#4361EE"),
                        18
                )
        );
        FrameLayout.LayoutParams retLp = new FrameLayout.LayoutParams(reticleW, reticleH);
        retLp.gravity = Gravity.CENTER;
        cameraContainer.addView(reticle, retLp);

        scanLineView = new View(this);
        scanLineView.setBackgroundColor(
                "qr".equals(mode)
                        ? Color.parseColor("#8B78F6")
                        : Color.parseColor("#13B887")
        );
        FrameLayout.LayoutParams lineLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                dp(3)
        );
        lineLp.setMargins(dp(12), dp(8), dp(12), 0);
        reticle.addView(scanLineView, lineLp);

        scanAnimator = ObjectAnimator.ofFloat(scanLineView, "translationY", 0f, reticleH - dp(20));
        scanAnimator.setDuration(1500);
        scanAnimator.setRepeatCount(ValueAnimator.INFINITE);
        scanAnimator.setRepeatMode(ValueAnimator.REVERSE);
        scanAnimator.setInterpolator(new LinearInterpolator());
        scanAnimator.start();

        if (!"qr".equals(mode)) {
            TextView topTip = new TextView(this);
            topTip.setText("Place the complete receipt inside the frame.");
            topTip.setTextColor(Color.WHITE);
            topTip.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
            topTip.setGravity(Gravity.CENTER);
            topTip.setBackground(roundedBg(Color.parseColor("#CC101B3C"), Color.parseColor("#554361EE"), 12));
            topTip.setPadding(dp(12), dp(6), dp(12), dp(6));
            FrameLayout.LayoutParams topTipLp = new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
            );
            topTipLp.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
            topTipLp.topMargin = dp(12);
            cameraContainer.addView(topTip, topTipLp);

            TextView bottomTip = new TextView(this);
            bottomTip.setText("Keep your camera steady.  •  Make sure the receipt is clearly visible.");
            bottomTip.setTextColor(Color.parseColor("#E2E8F0"));
            bottomTip.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
            bottomTip.setGravity(Gravity.CENTER);
            bottomTip.setBackground(roundedBg(Color.parseColor("#CC101B3C"), 0, 12));
            bottomTip.setPadding(dp(12), dp(6), dp(12), dp(6));
            FrameLayout.LayoutParams bottomTipLp = new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
            );
            bottomTipLp.gravity = Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL;
            bottomTipLp.bottomMargin = dp(12);
            cameraContainer.addView(bottomTip, bottomTipLp);
        }

        // Captured Receipt Preview Container (hidden during live camera)
        previewContainer = new FrameLayout(this);
        previewContainer.setVisibility(View.GONE);
        previewContainer.setBackgroundColor(pageBg);
        stage.addView(
                previewContainer,
                new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                )
        );

        capturedImageView = new ImageView(this);
        capturedImageView.setScaleType(ImageView.ScaleType.FIT_CENTER);
        previewContainer.addView(
                capturedImageView,
                new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                )
        );

        previewQualityBanner = new TextView(this);
        previewQualityBanner.setVisibility(View.GONE);
        previewQualityBanner.setTextColor(Color.parseColor("#FEF3C7"));
        previewQualityBanner.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        previewQualityBanner.setGravity(Gravity.CENTER);
        previewQualityBanner.setPadding(dp(12), dp(8), dp(12), dp(8));
        previewQualityBanner.setBackground(roundedBg(Color.parseColor("#D978350F"), Color.parseColor("#F59E0B"), 12));
        FrameLayout.LayoutParams warnLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        warnLp.gravity = Gravity.TOP;
        warnLp.setMargins(dp(12), dp(12), dp(12), 0);
        previewContainer.addView(previewQualityBanner, warnLp);

        busySpinner = new ProgressBar(this);
        busySpinner.setVisibility(View.GONE);
        FrameLayout.LayoutParams spinLp = new FrameLayout.LayoutParams(dp(44), dp(44));
        spinLp.gravity = Gravity.CENTER;
        stage.addView(busySpinner, spinLp);

        // Live Camera Bottom Controls
        LinearLayout cameraControls = new LinearLayout(this);
        cameraControls.setOrientation(LinearLayout.HORIZONTAL);
        cameraControls.setGravity(Gravity.CENTER);
        cameraControls.setPadding(dp(16), dp(6), dp(16), dp(18));

        Button flipBtn = makePillButton("Flip", cardBg, primaryText, cardBorder);
        flipBtn.setOnClickListener(v -> {
            useRearCamera = !useRearCamera;
            torchEnabled = false;
            startCamera();
        });
        cameraControls.addView(flipBtn);

        torchButton = makePillButton("Flash", cardBg, primaryText, cardBorder);
        LinearLayout.LayoutParams torchLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        torchLp.setMargins(dp(10), 0, dp(10), 0);
        torchButton.setVisibility(View.GONE);
        torchButton.setOnClickListener(v -> toggleTorch());
        cameraControls.addView(torchButton, torchLp);

        if ("camera".equals(mode)) {
            captureButton = makePillButton("Capture Photo", accentBlue, Color.WHITE, 0);
            captureButton.setOnClickListener(v -> takePhoto());
            cameraControls.addView(captureButton);
        }

        // Preview Action Controls (Retake | Rotate | Process Receipt)
        LinearLayout previewControls = new LinearLayout(this);
        previewControls.setOrientation(LinearLayout.HORIZONTAL);
        previewControls.setGravity(Gravity.CENTER);
        previewControls.setPadding(dp(16), dp(6), dp(16), dp(18));
        previewControls.setVisibility(View.GONE);

        Button retakeBtn = makePillButton("Retake", cardBg, primaryText, cardBorder);
        retakeBtn.setOnClickListener(v -> {
            recycleCurrentBitmap();
            if (previewQualityBanner != null) previewQualityBanner.setVisibility(View.GONE);
            previewContainer.setVisibility(View.GONE);
            cameraContainer.setVisibility(View.VISIBLE);
            previewControls.setVisibility(View.GONE);
            cameraControls.setVisibility(View.VISIBLE);
            statusLabel.setText("Place the complete receipt inside the frame • Tap preview to focus");
            startCamera();
        });

        Button rotateBtn = makePillButton("Rotate 90°", cardBg, primaryText, cardBorder);
        LinearLayout.LayoutParams rotLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        rotLp.setMargins(dp(10), 0, dp(10), 0);
        rotateBtn.setOnClickListener(v -> rotateCapturedBitmap());

        Button processBtn = makePillButton(
                "Confirm & Scan",
                Color.parseColor("#13B887"),
                Color.WHITE,
                0
        );
        processBtn.setOnClickListener(v -> confirmCapturedImage());

        previewControls.addView(retakeBtn);
        previewControls.addView(rotateBtn, rotLp);
        previewControls.addView(processBtn);

        cameraContainer.setTag(new LinearLayout[] { cameraControls, previewControls });
        root.addView(cameraControls);
        root.addView(previewControls);
    }

    @Override
    public void onRequestPermissionsResult(
            int requestCode,
            @NonNull String[] permissions,
            @NonNull int[] grantResults
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_CAMERA_PERM) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                startCamera();
            } else {
                cancelAndFinish("permission_denied");
            }
        }
    }

    private void startCamera() {
        ListenableFuture<ProcessCameraProvider> future = ProcessCameraProvider.getInstance(this);
        future.addListener(
                () -> {
                    try {
                        cameraProvider = future.get();
                        bindCameraUseCases();
                    } catch (Exception ex) {
                        cancelAndFinish("camera_unavailable");
                    }
                },
                ContextCompat.getMainExecutor(this)
        );
    }

    private void bindCameraUseCases() {
        if (cameraProvider == null || isFinishing() || isDestroyed()) return;
        cameraProvider.unbindAll();

        CameraSelector selector = useRearCamera
                ? CameraSelector.DEFAULT_BACK_CAMERA
                : CameraSelector.DEFAULT_FRONT_CAMERA;

        Preview preview = new Preview.Builder().build();
        preview.setSurfaceProvider(previewView.getSurfaceProvider());

        try {
            if ("qr".equals(mode)) {
                if (barcodeScanner == null) {
                    BarcodeScannerOptions opts = new BarcodeScannerOptions.Builder()
                            .setBarcodeFormats(Barcode.FORMAT_QR_CODE)
                            .build();
                    barcodeScanner = BarcodeScanning.getClient(opts);
                }

                ImageAnalysis analysis = new ImageAnalysis.Builder()
                        .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                        .build();
                analysis.setAnalyzer(analysisExecutor, this::analyzeQrFrame);

                activeCamera = cameraProvider.bindToLifecycle(this, selector, preview, analysis);
            } else {
                int targetRotation = previewView.getDisplay() != null
                        ? previewView.getDisplay().getRotation()
                        : android.view.Surface.ROTATION_0;
                imageCapture = new ImageCapture.Builder()
                        .setCaptureMode(ImageCapture.CAPTURE_MODE_MAXIMIZE_QUALITY)
                        .setTargetRotation(targetRotation)
                        .build();
                activeCamera = cameraProvider.bindToLifecycle(this, selector, preview, imageCapture);
            }
            cameraRunning = true;
            configureAutofocusAndTapToFocus();
            boolean hasFlash = activeCamera.getCameraInfo().hasFlashUnit();
            torchButton.setVisibility(hasFlash ? View.VISIBLE : View.GONE);
            torchButton.setText(torchEnabled ? "Flash On" : "Flash");
        } catch (Exception ex) {
            if (useRearCamera) {
                useRearCamera = false;
                bindCameraUseCases();
            } else {
                cancelAndFinish("camera_unavailable");
            }
        }
    }

    private void configureAutofocusAndTapToFocus() {
        if (activeCamera == null || previewView == null) return;
        previewView.post(() -> {
            try {
                if (activeCamera == null || !cameraRunning) return;
                MeteringPoint centerPt = previewView.getMeteringPointFactory()
                        .createPoint(previewView.getWidth() / 2f, previewView.getHeight() / 2f);
                FocusMeteringAction centerFocus = new FocusMeteringAction.Builder(
                        centerPt,
                        FocusMeteringAction.FLAG_AF | FocusMeteringAction.FLAG_AE
                ).setAutoCancelDuration(4, TimeUnit.SECONDS).build();
                activeCamera.getCameraControl().startFocusAndMetering(centerFocus);
            } catch (Exception ignored) {}
        });

        previewView.setOnTouchListener((v, event) -> {
            if (event.getAction() == MotionEvent.ACTION_UP && activeCamera != null && cameraRunning) {
                try {
                    MeteringPoint tapPt = previewView.getMeteringPointFactory()
                            .createPoint(event.getX(), event.getY());
                    FocusMeteringAction action = new FocusMeteringAction.Builder(
                            tapPt,
                            FocusMeteringAction.FLAG_AF | FocusMeteringAction.FLAG_AE
                    ).setAutoCancelDuration(3, TimeUnit.SECONDS).build();
                    activeCamera.getCameraControl().startFocusAndMetering(action);
                    if (!"qr".equals(mode)) {
                        statusLabel.setText("Focusing on receipt... hold steady and tap Capture Photo");
                    }
                } catch (Exception ignored) {}
                return true;
            }
            return true;
        });
    }

    @SuppressWarnings("UnsafeOptInUsageError")
    private void analyzeQrFrame(@NonNull ImageProxy imageProxy) {
        if (qrHandled.get() || imageProxy.getImage() == null) {
            imageProxy.close();
            return;
        }
        InputImage inputImage = InputImage.fromMediaImage(
                imageProxy.getImage(),
                imageProxy.getImageInfo().getRotationDegrees()
        );
        barcodeScanner
                .process(inputImage)
                .addOnSuccessListener(barcodes -> {
                    if (qrHandled.get() || barcodes == null || barcodes.isEmpty()) return;
                    for (Barcode bc : barcodes) {
                        String raw = bc.getRawValue();
                        if (raw != null && !raw.trim().isEmpty()) {
                            if (qrHandled.compareAndSet(false, true)) {
                                String payload = raw.trim();
                                runOnUiThread(() -> returnQrResult(payload));
                            }
                            break;
                        }
                    }
                })
                .addOnCompleteListener(task -> imageProxy.close());
    }

    private void toggleTorch() {
        if (activeCamera == null || !activeCamera.getCameraInfo().hasFlashUnit()) return;
        torchEnabled = !torchEnabled;
        activeCamera.getCameraControl().enableTorch(torchEnabled);
        torchButton.setText(torchEnabled ? "Flash On" : "Flash");
    }

    private void takePhoto() {
        if (imageCapture == null || !cameraRunning) return;
        busySpinner.setVisibility(View.VISIBLE);
        if (captureButton != null) captureButton.setEnabled(false);

        File rawTempFile = new File(getCacheDir(), "fintrack_raw_capture.jpg");
        ImageCapture.OutputFileOptions outputOpts =
                new ImageCapture.OutputFileOptions.Builder(rawTempFile).build();

        imageCapture.takePicture(
                outputOpts,
                ContextCompat.getMainExecutor(this),
                new ImageCapture.OnImageSavedCallback() {
                    @Override
                    public void onImageSaved(@NonNull ImageCapture.OutputFileResults results) {
                        stopCameraHardware();
                        loadCapturedBitmap(rawTempFile);
                    }

                    @Override
                    public void onError(@NonNull ImageCaptureException exception) {
                        busySpinner.setVisibility(View.GONE);
                        if (captureButton != null) captureButton.setEnabled(true);
                        statusLabel.setText("Capture failed — please try again.");
                    }
                }
        );
    }

    private void loadCapturedBitmap(File rawFile) {
        try {
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(rawFile.getAbsolutePath(), bounds);

            int sample = 1;
            int maxDim = Math.max(bounds.outWidth, bounds.outHeight);
            while (maxDim / sample > MAX_IMAGE_EDGE) {
                sample *= 2;
            }

            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inSampleSize = sample;
            Bitmap decoded = BitmapFactory.decodeFile(rawFile.getAbsolutePath(), opts);
            if (decoded == null) {
                busySpinner.setVisibility(View.GONE);
                if (captureButton != null) captureButton.setEnabled(true);
                startCamera();
                return;
            }

            int rotDeg = 0;
            try {
                ExifInterface exif = new ExifInterface(rawFile.getAbsolutePath());
                int orient = exif.getAttributeInt(
                        ExifInterface.TAG_ORIENTATION,
                        ExifInterface.ORIENTATION_NORMAL
                );
                if (orient == ExifInterface.ORIENTATION_ROTATE_90) rotDeg = 90;
                else if (orient == ExifInterface.ORIENTATION_ROTATE_180) rotDeg = 180;
                else if (orient == ExifInterface.ORIENTATION_ROTATE_270) rotDeg = 270;
            } catch (Exception ignored) {}

            // Clean transient raw camera file promptly
            //noinspection ResultOfMethodCallIgnored
            rawFile.delete();

            if (rotDeg != 0) {
                Matrix m = new Matrix();
                m.postRotate(rotDeg);
                Bitmap rotated = Bitmap.createBitmap(
                        decoded, 0, 0, decoded.getWidth(), decoded.getHeight(), m, true
                );
                if (rotated != decoded) decoded.recycle();
                decoded = rotated;
            }

            recycleCurrentBitmap();
            currentBitmap = decoded;
            capturedImageView.setImageBitmap(currentBitmap);

            double[] qualityStats = analyzeBitmapQuality(currentBitmap);
            double blurVariance = qualityStats[0];
            double meanLuma = qualityStats[1];
            boolean isBlurry = blurVariance < NATIVE_BLUR_THRESHOLD;
            boolean isLowLight = meanLuma < NATIVE_LOW_LIGHT_THRESHOLD;

            if (previewQualityBanner != null) {
                if (isBlurry) {
                    previewQualityBanner.setBackground(
                            roundedBg(Color.parseColor("#E678350F"), Color.parseColor("#F59E0B"), 12)
                    );
                    previewQualityBanner.setTextColor(Color.parseColor("#FEF3C7"));
                    previewQualityBanner.setText(
                            "Receipt appears blurry — tap Retake and hold camera steady for highest accuracy."
                    );
                    previewQualityBanner.setVisibility(View.VISIBLE);
                } else if (isLowLight) {
                    previewQualityBanner.setBackground(
                            roundedBg(Color.parseColor("#E61E3A8A"), Color.parseColor("#60A5FA"), 12)
                    );
                    previewQualityBanner.setTextColor(Color.parseColor("#DBEAFE"));
                    previewQualityBanner.setText(
                            "Dim lighting detected — auto shadow cleanup & contrast boost will be applied."
                    );
                    previewQualityBanner.setVisibility(View.VISIBLE);
                } else {
                    previewQualityBanner.setVisibility(View.GONE);
                }
            }

            LinearLayout[] bars = (LinearLayout[]) cameraContainer.getTag();
            LinearLayout cameraControls = bars[0];
            LinearLayout previewControls = bars[1];

            cameraContainer.setVisibility(View.GONE);
            previewContainer.setVisibility(View.VISIBLE);
            cameraControls.setVisibility(View.GONE);
            previewControls.setVisibility(View.VISIBLE);
            statusLabel.setText(
                    isBlurry
                            ? "Image blurry — tap Retake for best accuracy, or Confirm & Scan anyway"
                            : "Review framing & clarity, then tap Confirm & Scan"
            );
        } finally {
            busySpinner.setVisibility(View.GONE);
            if (captureButton != null) captureButton.setEnabled(true);
        }
    }

    private double[] analyzeBitmapQuality(Bitmap bmp) {
        if (bmp == null || bmp.getWidth() < 16 || bmp.getHeight() < 16) {
            return new double[] { 0.0, 128.0 };
        }
        int maxSide = Math.max(bmp.getWidth(), bmp.getHeight());
        double scale = Math.min(1.0, 280.0 / maxSide);
        int sw = Math.max(16, (int) Math.round(bmp.getWidth() * scale));
        int sh = Math.max(16, (int) Math.round(bmp.getHeight() * scale));
        Bitmap tiny = Bitmap.createScaledBitmap(bmp, sw, sh, true);
        int[] pixels = new int[sw * sh];
        tiny.getPixels(pixels, 0, sw, 0, 0, sw, sh);
        if (tiny != bmp) {
            tiny.recycle();
        }

        double[] luma = new double[sw * sh];
        double lumaSum = 0.0;
        for (int i = 0; i < pixels.length; i++) {
            int p = pixels[i];
            double y = 0.299 * Color.red(p) + 0.587 * Color.green(p) + 0.114 * Color.blue(p);
            luma[i] = y;
            lumaSum += y;
        }
        double meanLuma = lumaSum / pixels.length;

        double lapSum = 0.0;
        double lapSqSum = 0.0;
        int count = 0;
        for (int y = 1; y < sh - 1; y++) {
            int row = y * sw;
            for (int x = 1; x < sw - 1; x++) {
                int idx = row + x;
                double lap = -4.0 * luma[idx]
                        + luma[idx - 1]
                        + luma[idx + 1]
                        + luma[idx - sw]
                        + luma[idx + sw];
                lapSum += lap;
                lapSqSum += lap * lap;
                count++;
            }
        }
        double variance = 0.0;
        if (count > 0) {
            double mean = lapSum / count;
            variance = (lapSqSum / count) - (mean * mean);
        }
        return new double[] { variance, meanLuma };
    }

    private void rotateCapturedBitmap() {
        if (currentBitmap == null) return;
        Matrix m = new Matrix();
        m.postRotate(90f);
        Bitmap next = Bitmap.createBitmap(
                currentBitmap,
                0,
                0,
                currentBitmap.getWidth(),
                currentBitmap.getHeight(),
                m,
                true
        );
        if (next != currentBitmap) {
            currentBitmap.recycle();
            currentBitmap = next;
        }
        capturedImageView.setImageBitmap(currentBitmap);
    }

    private void confirmCapturedImage() {
        if (currentBitmap == null) return;
        busySpinner.setVisibility(View.VISIBLE);
        try {
            File outFile = new File(getCacheDir(), "fintrack_processed_receipt.jpg");
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                currentBitmap.compress(Bitmap.CompressFormat.JPEG, 97, fos);
            }
            stopCameraHardware();
            Intent res = new Intent();
            res.putExtra(EXTRA_RESULT_TYPE, "image");
            res.putExtra(EXTRA_FILE_PATH, outFile.getAbsolutePath());
            setResult(RESULT_OK, res);
            finish();
        } catch (Exception ex) {
            busySpinner.setVisibility(View.GONE);
            statusLabel.setText("Could not save captured receipt image.");
        }
    }

    private void returnQrResult(String payload) {
        stopCameraHardware();
        Intent res = new Intent();
        res.putExtra(EXTRA_RESULT_TYPE, "qr");
        res.putExtra(EXTRA_QR_PAYLOAD, payload);
        setResult(RESULT_OK, res);
        finish();
    }

    private void stopCameraHardware() {
        cameraRunning = false;
        if (activeCamera != null && torchEnabled) {
            try {
                activeCamera.getCameraControl().enableTorch(false);
            } catch (Exception ignored) {}
            torchEnabled = false;
        }
        if (cameraProvider != null) {
            try {
                cameraProvider.unbindAll();
            } catch (Exception ignored) {}
        }
    }

    private void cancelAndFinish(String errorCode) {
        stopCameraHardware();
        Intent res = new Intent();
        if (errorCode != null) {
            res.putExtra(EXTRA_ERROR_CODE, errorCode);
        }
        setResult(RESULT_CANCELED, res);
        finish();
    }

    private void recycleCurrentBitmap() {
        if (currentBitmap != null && !currentBitmap.isRecycled()) {
            currentBitmap.recycle();
        }
        currentBitmap = null;
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (
            pausedWithLiveCamera
            && !qrHandled.get()
            && previewContainer != null
            && previewContainer.getVisibility() != View.VISIBLE
            && ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
                == PackageManager.PERMISSION_GRANTED
        ) {
            pausedWithLiveCamera = false;
            startCamera();
        }
    }

    @Override
    protected void onPause() {
        pausedWithLiveCamera = cameraRunning;
        stopCameraHardware();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        stopCameraHardware();
        recycleCurrentBitmap();
        if (scanAnimator != null) scanAnimator.cancel();
        if (barcodeScanner != null) {
            try {
                barcodeScanner.close();
            } catch (Exception ignored) {}
        }
        if (analysisExecutor != null) analysisExecutor.shutdownNow();
        super.onDestroy();
    }
}
