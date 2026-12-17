package com.puggynote.desktop

import android.annotation.SuppressLint
import android.content.res.Configuration
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.view.MotionEvent
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  override val handleBackNavigation: Boolean = false
  private var activeWebView: WebView? = null

  @Volatile
  private var lastStylusTimeMs: Long = 0L

  @Volatile
  private var stylusCurrentlyDown: Boolean = false

  @Volatile
  private var hardwarePalmActive: Boolean = false

  @Volatile
  private var lastPalmTimeMs: Long = 0L

  private fun inspectMotionEvent(ev: MotionEvent) {
    val action = ev.actionMasked
    val upIdx = if (
      action == MotionEvent.ACTION_UP ||
      action == MotionEvent.ACTION_POINTER_UP ||
      action == MotionEvent.ACTION_CANCEL
    ) {
      ev.actionIndex
    } else {
      -1
    }
    val density = resources.displayMetrics.density.coerceAtLeast(1f)
    val now = SystemClock.uptimeMillis()

    var sawStylus = false
    var anyStylusDown = false
    var nonStylusActive = 0
    var palmDetected = false

    val count = ev.pointerCount
    for (i in 0 until count) {
      val tool = ev.getToolType(i)
      val isStylus = tool == MotionEvent.TOOL_TYPE_STYLUS || tool == MotionEvent.TOOL_TYPE_ERASER
      val isLifting = action == MotionEvent.ACTION_CANCEL || i == upIdx
      if (isStylus) {
        sawStylus = true
        if (!isLifting) {
          anyStylusDown = true
        }
      } else if (!isLifting) {
        nonStylusActive += 1
        // MotionEvent.TOOL_TYPE_PALM == 5 (API 33+)
        val majorDp = ev.getTouchMajor(i) / density
        val minorDp = ev.getTouchMinor(i) / density
        if (tool == 5 || majorDp >= 25f || minorDp >= 20f) {
          palmDetected = true
        }
      }
    }

    if (nonStylusActive >= 3) {
      palmDetected = true
    }

    if (sawStylus) {
      lastStylusTimeMs = now
    }
    if (action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_CANCEL) {
      stylusCurrentlyDown = false
      hardwarePalmActive = false
    } else {
      stylusCurrentlyDown = anyStylusDown
      hardwarePalmActive = palmDetected
    }
    if (palmDetected) {
      lastPalmTimeMs = now
    }
  }

  override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
    inspectMotionEvent(ev)
    return super.dispatchTouchEvent(ev)
  }

  override fun dispatchGenericMotionEvent(ev: MotionEvent): Boolean {
    inspectMotionEvent(ev)
    return super.dispatchGenericMotionEvent(ev)
  }

  private inner class PuggyAndroidBridge {
    @JavascriptInterface
    fun setSystemBarStyle(bgHex: String, isLight: Boolean) {
      runOnUiThread {
        try {
          findViewById<View>(android.R.id.content).setBackgroundColor(Color.parseColor(bgHex))
        } catch (_: IllegalArgumentException) {
          // Ignore malformed color values from JS
        }
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        controller.isAppearanceLightStatusBars = isLight
        controller.isAppearanceLightNavigationBars = isLight
      }
    }

    @JavascriptInterface
    fun getStylusElapsedMs(): Long {
      val prev = lastStylusTimeMs
      if (prev <= 0L) return 999_999L
      return (SystemClock.uptimeMillis() - prev).coerceAtLeast(0L)
    }

    @JavascriptInterface
    fun isStylusDown(): Boolean = stylusCurrentlyDown

    @JavascriptInterface
    fun isPalmActive(): Boolean {
      if (hardwarePalmActive) return true
      val lastPalm = lastPalmTimeMs
      return lastPalm > 0L && (SystemClock.uptimeMillis() - lastPalm) < 350L
    }

    @JavascriptInterface
    fun isInMultiWindow(): Boolean =
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && isInMultiWindowMode
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge(
      statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
      navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT)
    )
    super.onCreate(savedInstanceState)

    val contentView = findViewById<View>(android.R.id.content)
    contentView.setBackgroundColor(Color.parseColor("#161618"))
    val controller = WindowCompat.getInsetsController(window, window.decorView)
    controller.isAppearanceLightStatusBars = false
    controller.isAppearanceLightNavigationBars = false

    ViewCompat.setOnApplyWindowInsetsListener(contentView) { view, windowInsets ->
      val insets = windowInsets.getInsets(
        WindowInsetsCompat.Type.systemBars()
          or WindowInsetsCompat.Type.displayCutout()
          or WindowInsetsCompat.Type.ime()
      )
      view.setPadding(insets.left, insets.top, insets.right, insets.bottom)
      WindowInsetsCompat.CONSUMED
    }

    onBackPressedDispatcher.addCallback(
      this,
      object : OnBackPressedCallback(true) {
        override fun handleOnBackPressed() {
          val webView = activeWebView
          if (webView != null) {
            webView.evaluateJavascript(
              "(function(){try{return !!(window.__puggyHandleBack && window.__puggyHandleBack());}catch(e){return false;}})()"
            ) { result ->
              if (result != "true") {
                runOnUiThread { moveTaskToBack(true) }
              }
            }
          } else {
            moveTaskToBack(true)
          }
        }
      }
    )
  }

  override fun onPause() {
    super.onPause()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && isInMultiWindowMode) {
      activeWebView?.let { wv ->
        wv.onResume()
        wv.resumeTimers()
      }
    }
  }

  override fun onResume() {
    super.onResume()
    activeWebView?.let { wv ->
      wv.onResume()
      wv.resumeTimers()
    }
  }

  override fun onTopResumedActivityChanged(isTopResumedActivity: Boolean) {
    super.onTopResumedActivityChanged(isTopResumedActivity)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && isInMultiWindowMode) {
      activeWebView?.let { wv ->
        wv.onResume()
        wv.resumeTimers()
      }
    }
  }

  override fun onMultiWindowModeChanged(isInMultiWindowMode: Boolean, newConfig: Configuration) {
    super.onMultiWindowModeChanged(isInMultiWindowMode, newConfig)
    activeWebView?.let { wv ->
      wv.onResume()
      wv.resumeTimers()
    }
  }

  @SuppressLint("JavascriptInterface")
  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    activeWebView = webView
    webView.setLayerType(View.LAYER_TYPE_HARDWARE, null)
    webView.addJavascriptInterface(PuggyAndroidBridge(), "PuggyAndroid")
  }
}
