package com.fintrack.app;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.MultiFormatWriter;
import com.google.zxing.common.BitMatrix;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;

@CapacitorPlugin(name = "FinTrackScanner")
public class FinTrackScannerPlugin extends Plugin {

    private static final int MAX_FILE_BYTES = 10 * 1024 * 1024;

    @PluginMethod
    public void openCameraScanner(PluginCall call) {
        String mode = call.getString("mode", "camera");
        boolean darkMode = Boolean.TRUE.equals(call.getBoolean("darkMode", true));

        Intent intent = new Intent(getContext(), NativeReceiptScannerActivity.class);
        intent.putExtra(NativeReceiptScannerActivity.EXTRA_MODE, mode);
        intent.putExtra(NativeReceiptScannerActivity.EXTRA_DARK_MODE, darkMode);

        startActivityForResult(call, intent, "handleScannerResult");
    }

    @ActivityCallback
    private void handleScannerResult(PluginCall call, ActivityResult result) {
        if (call == null) return;

        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null) {
            String errCode = data != null
                    ? data.getStringExtra(NativeReceiptScannerActivity.EXTRA_ERROR_CODE)
                    : null;
            JSObject res = new JSObject();
            res.put("status", errCode != null ? errCode : "cancelled");
            call.resolve(res);
            return;
        }

        String resultType = data.getStringExtra(NativeReceiptScannerActivity.EXTRA_RESULT_TYPE);
        if ("qr".equals(resultType)) {
            String qrPayload = data.getStringExtra(NativeReceiptScannerActivity.EXTRA_QR_PAYLOAD);
            if (qrPayload == null || qrPayload.trim().isEmpty()) {
                JSObject res = new JSObject();
                res.put("status", "cancelled");
                call.resolve(res);
                return;
            }
            try {
                String qrPngB64 = encodeQrAsBase64Png(qrPayload);
                JSObject res = new JSObject();
                res.put("status", "qr_decoded");
                res.put("qrPayload", qrPayload);
                res.put("qrPngBase64", qrPngB64);
                res.put("mimeType", "image/png");
                res.put("name", "qr-scan.png");
                call.resolve(res);
            } catch (Exception ex) {
                call.reject("Could not package decoded QR payload.", ex);
            }
            return;
        }

        String filePath = data.getStringExtra(NativeReceiptScannerActivity.EXTRA_FILE_PATH);
        if (filePath == null || filePath.trim().isEmpty()) {
            JSObject res = new JSObject();
            res.put("status", "cancelled");
            call.resolve(res);
            return;
        }

        File file = new File(filePath);
        try {
            byte[] bytes = readBytesLimited(new FileInputStream(file), MAX_FILE_BYTES);
            // Delete transient captured JPEG promptly after reading into memory
            //noinspection ResultOfMethodCallIgnored
            file.delete();

            JSObject res = new JSObject();
            res.put("status", "captured");
            res.put("mimeType", "image/jpeg");
            res.put("name", "camera-receipt.jpg");
            res.put("base64", Base64.encodeToString(bytes, Base64.NO_WRAP));
            call.resolve(res);
        } catch (Exception ex) {
            //noinspection ResultOfMethodCallIgnored
            file.delete();
            call.reject("Could not read captured receipt image.", ex);
        }
    }

    @PluginMethod
    public void pickReceiptDocument(PluginCall call) {
        boolean imagesOnly = Boolean.TRUE.equals(call.getBoolean("imagesOnly", false));

        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        if (imagesOnly) {
            intent.setType("image/*");
            intent.putExtra(
                    Intent.EXTRA_MIME_TYPES,
                    new String[] {
                        "image/jpeg",
                        "image/png",
                        "image/webp",
                        "image/heic",
                        "image/heif",
                    }
            );
        } else {
            intent.setType("*/*");
            intent.putExtra(
                    Intent.EXTRA_MIME_TYPES,
                    new String[] {
                        "image/jpeg",
                        "image/png",
                        "image/webp",
                        "image/heic",
                        "image/heif",
                        "application/pdf",
                    }
            );
        }

        startActivityForResult(call, intent, "handleDocumentPicked");
    }

    @ActivityCallback
    private void handleDocumentPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;

        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            JSObject res = new JSObject();
            res.put("status", "cancelled");
            call.resolve(res);
            return;
        }

        Uri uri = data.getData();
        try {
            String name = queryDisplayName(uri);
            String mimeType = getContext().getContentResolver().getType(uri);
            if (mimeType == null || mimeType.trim().isEmpty()) {
                mimeType = name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "image/jpeg";
            }

            InputStream stream = getContext().getContentResolver().openInputStream(uri);
            if (stream == null) {
                call.reject("Could not open selected receipt file.");
                return;
            }
            byte[] bytes = readBytesLimited(stream, MAX_FILE_BYTES);

            JSObject res = new JSObject();
            res.put("status", "picked");
            res.put("name", name);
            res.put("mimeType", mimeType);
            res.put("size", bytes.length);
            res.put("base64", Base64.encodeToString(bytes, Base64.NO_WRAP));
            call.resolve(res);
        } catch (IllegalArgumentException sizeEx) {
            call.reject(sizeEx.getMessage());
        } catch (Exception ex) {
            call.reject("Could not read selected file. Ensure it is a valid image or PDF.", ex);
        }
    }

    @PluginMethod
    public void getClipboardText(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            String text = "";
            try {
                ClipboardManager clipboard = (ClipboardManager) getContext()
                        .getSystemService(Context.CLIPBOARD_SERVICE);
                if (clipboard != null && clipboard.hasPrimaryClip()) {
                    ClipData clip = clipboard.getPrimaryClip();
                    if (clip != null && clip.getItemCount() > 0) {
                        CharSequence cs = clip.getItemAt(0).coerceToText(getContext());
                        if (cs != null) {
                            text = cs.toString().trim();
                        }
                    }
                }
            } catch (Exception ignored) {}

            JSObject res = new JSObject();
            res.put("text", text);
            call.resolve(res);
        });
    }

    private String queryDisplayName(Uri uri) {
        String fallback = "receipt-upload";
        try (Cursor cursor = getContext().getContentResolver().query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String found = cursor.getString(idx);
                    if (found != null && !found.trim().isEmpty()) {
                        return found.trim();
                    }
                }
            }
        } catch (Exception ignored) {}
        return fallback;
    }

    private static byte[] readBytesLimited(InputStream in, int maxBytes) throws Exception {
        try (InputStream src = in; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[16384];
            int total = 0;
            int n;
            while ((n = src.read(buf)) != -1) {
                total += n;
                if (total > maxBytes) {
                    throw new IllegalArgumentException("Receipt file exceeds the 10 MB size limit.");
                }
                out.write(buf, 0, n);
            }
            return out.toByteArray();
        }
    }

    private static String encodeQrAsBase64Png(String payload) throws Exception {
        int size = 360;
        BitMatrix matrix = new MultiFormatWriter().encode(
                payload,
                BarcodeFormat.QR_CODE,
                size,
                size
        );
        Bitmap bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        for (int x = 0; x < size; x++) {
            for (int y = 0; y < size; y++) {
                bmp.setPixel(x, y, matrix.get(x, y) ? Color.BLACK : Color.WHITE);
            }
        }
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        bmp.compress(Bitmap.CompressFormat.PNG, 100, baos);
        bmp.recycle();
        return Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
    }
}
