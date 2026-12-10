import { useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Loader2 } from "lucide-react";
import { authApi } from "../services/api";

function OfficialGoogleIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
      />
    </svg>
  );
}

let gsiLoadPromise = null;
function loadGoogleIdentityScript() {
  if (typeof window === "undefined") return Promise.reject(new Error("No window"));
  if (window.google?.accounts?.id) return Promise.resolve();
  if (gsiLoadPromise) return gsiLoadPromise;

  gsiLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) {
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () => reject(new Error("Failed to load Google Sign-In.")));
      return;
    }
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Failed to load Google Sign-In script."));
    document.head.appendChild(script);
  });
  return gsiLoadPromise;
}

export default function GoogleSignInButton({
  label = "Continue with Google",
  disabled = false,
  onCredential,
  onError,
  onConfigRequired,
}) {
  const isNative = Capacitor.isNativePlatform();
  const [clientId, setClientId] = useState(
    () => (import.meta.env.VITE_GOOGLE_CLIENT_ID || "").trim()
  );
  const [gisReady, setGisReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const gisHostRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    if (clientId) return undefined;
    authApi
      .googleConfig()
      .then((cfg) => {
        if (!cancelled && cfg?.configured && cfg?.client_id) {
          setClientId(cfg.client_id);
        }
      })
      .catch(() => {
        // Non-blocking capability check
      });
    return () => {
      cancelled = true;
    };
  }, [clientId]);

  useEffect(() => {
    if (!clientId || isNative) return undefined;
    let cancelled = false;

    loadGoogleIdentityScript()
      .then(() => {
        if (cancelled || !window.google?.accounts?.id || !gisHostRef.current) return;
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: async (response) => {
            if (!response?.credential) {
              onError?.("Google Sign-In was cancelled or returned no credential.");
              return;
            }
            setLoading(true);
            try {
              await onCredential?.(response.credential);
            } catch (err) {
              onError?.(err?.message || "Google authentication failed.");
            } finally {
              setLoading(false);
            }
          },
          cancel_on_tap_outside: true,
        });

        gisHostRef.current.innerHTML = "";
        window.google.accounts.id.renderButton(gisHostRef.current, {
          type: "standard",
          theme: "outline",
          size: "large",
          text: label.toLowerCase().includes("up") ? "signup_with" : "continue_with",
          shape: "rectangular",
          logo_alignment: "center",
          width: gisHostRef.current.offsetWidth || 360,
        });
        setGisReady(true);
      })
      .catch(() => {
        if (!cancelled) setGisReady(false);
      });

    return () => {
      cancelled = true;
    };
  }, [clientId, isNative, label, onCredential, onError]);

  const handleFallbackClick = () => {
    if (disabled || loading) return;
    if (isNative) {
      onConfigRequired?.(
        "Native Android Google Sign-In requires google-services.json, your Android OAuth Client ID (with app SHA-1), and GOOGLE_CLIENT_ID configured on the backend."
      );
      return;
    }
    if (!clientId) {
      onConfigRequired?.(
        "Google Sign-In requires GOOGLE_CLIENT_ID (backend) and VITE_GOOGLE_CLIENT_ID (frontend) environment variables to be configured."
      );
      return;
    }
    if (window.google?.accounts?.id) {
      try {
        window.google.accounts.id.prompt((notification) => {
          if (notification.isNotDisplayed() || notification.isSkippedMoment()) {
            onError?.(
              "Google Sign-In popup was blocked or dismissed by the browser. Please allow popups and try again."
            );
          }
        });
      } catch {
        onError?.("Could not open Google Sign-In prompt.");
      }
    } else {
      onError?.("Google Identity Services could not be loaded. Check your connection.");
    }
  };

  return (
    <div className="w-full relative">
      {clientId && !isNative && (
        <div
          ref={gisHostRef}
          className={`w-full flex justify-center overflow-hidden rounded-xl ${
            gisReady ? "min-h-[44px]" : "hidden"
          } ${disabled || loading ? "pointer-events-none opacity-60" : ""}`}
        />
      )}

      {(!clientId || isNative || !gisReady) && (
        <button
          type="button"
          onClick={handleFallbackClick}
          disabled={disabled || loading}
          aria-label={label}
          className="w-full h-11 inline-flex items-center justify-center gap-3 px-4 rounded-xl border border-[#E7EBF3] dark:border-white/15 bg-white dark:bg-[#16244C] hover:bg-[#F5F7FC] dark:hover:bg-[#1E2F5E] text-[#101B3C] dark:text-white text-sm font-semibold shadow-sm transition-all disabled:opacity-60 active:scale-[0.99]"
        >
          {loading ? (
            <Loader2 className="w-4 h-4 animate-spin text-[#4361EE]" />
          ) : (
            <OfficialGoogleIcon />
          )}
          <span>{loading ? "Signing in with Google..." : label}</span>
        </button>
      )}
    </div>
  );
}
