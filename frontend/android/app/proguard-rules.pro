# Keep Capacitor native plugins, JS bridge methods, and activity callbacks intact under R8
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod
-keep class com.fintrack.app.** { *; }
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod <methods>;
    @com.getcapacitor.annotation.ActivityCallback <methods>;
    @com.getcapacitor.annotation.PermissionCallback <methods>;
    @android.webkit.JavascriptInterface <methods>;
}
-keep class * extends com.getcapacitor.Plugin {
    public <methods>;
}
-dontwarn com.google.errorprone.annotations.**
