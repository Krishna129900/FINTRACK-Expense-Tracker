package com.fintrack.app;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;

public class MainActivity extends BridgeActivity {

    private String cachedAndroidBridgeJs;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(FinTrackScannerPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        if (getBridge() != null) {
            getBridge().addWebViewListener(new WebViewListener() {
                @Override
                public void onPageLoaded(WebView webView) {
                    injectAndroidBridge(webView);
                }
            });
        }
    }

    private void injectAndroidBridge(WebView webView) {
        if (webView == null) return;
        String js = loadAndroidBridgeScript();
        if (js != null && !js.isEmpty()) {
            webView.post(() -> webView.evaluateJavascript(js, null));
        }
    }

    private String loadAndroidBridgeScript() {
        if (cachedAndroidBridgeJs != null) {
            return cachedAndroidBridgeJs;
        }
        try (
            BufferedReader reader = new BufferedReader(
                new InputStreamReader(
                    getAssets().open("fintrack-android.js"),
                    StandardCharsets.UTF_8
                )
            )
        ) {
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) {
                sb.append(line).append('\n');
            }
            cachedAndroidBridgeJs = sb.toString();
            return cachedAndroidBridgeJs;
        } catch (Exception ex) {
            return null;
        }
    }
}
