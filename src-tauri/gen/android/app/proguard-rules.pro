# Add project specific ProGuard rules here.
# Keep Android WebView JavaScript bridge methods intact in release builds.
-keepattributes *Annotation*
-keepclassmembers class com.puggynote.desktop.MainActivity$PuggyAndroidBridge {
   @android.webkit.JavascriptInterface <methods>;
}