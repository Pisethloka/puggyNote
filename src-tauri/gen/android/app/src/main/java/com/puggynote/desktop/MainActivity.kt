package com.puggynote.desktop

import android.annotation.SuppressLint
import android.content.ClipData
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Message
import android.os.SystemClock
import android.provider.OpenableColumns
import android.provider.Settings
import android.text.InputType
import android.text.TextUtils
import android.util.Base64
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.PopupMenu
import android.widget.ProgressBar
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import java.io.BufferedInputStream
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLDecoder
import java.net.URLEncoder
import java.security.MessageDigest
import org.json.JSONObject
import kotlin.math.hypot
import kotlin.math.roundToInt

class MainActivity : TauriActivity() {
  override val handleBackNavigation: Boolean = false
  private var activeWebView: WebView? = null

  private var floatingOverlayContainer: FrameLayout? = null
  private var floatingPillContainer: LinearLayout? = null
  private var floatingWebView: WebView? = null
  private var floatingUrlEdit: EditText? = null
  private var floatingTitleText: TextView? = null
  private var floatingBackBtn: Button? = null
  private var floatingForwardBtn: Button? = null
  private var floatingProgressBar: ProgressBar? = null
  private var floatingPinBtn: Button? = null
  private var floatingDesktopMode: Boolean = false
  private var floatingZoomPercent: Int = 100
  private var floatingResizeLeftHandle: View? = null
  private var floatingResizeRightHandle: View? = null
  private var floatingPinLocked: Boolean = false
  private var floatingOpacityStep: Int = 0
  private var floatingIsOpen: Boolean = false
  private var floatingIsMinimized: Boolean = false

  @Volatile
  private var lastStylusTimeMs: Long = 0L

  @Volatile
  private var stylusCurrentlyDown: Boolean = false

  @Volatile
  private var stylusButtonDown: Boolean = false

  @Volatile
  private var pendingIntentJson: String? = null

  @Volatile
  private var hardwarePalmActive: Boolean = false

  @Volatile
  private var lastPalmTimeMs: Long = 0L

  private val overlayLoc = IntArray(2)
  private var cachedDensity: Float = 1f

  @Volatile
  private var updateDownloadRunning: Boolean = false

  @Volatile
  private var updateCancelRequested: Boolean = false

  @Volatile
  private var pendingUpdateApkPath: String? = null

  @Volatile
  private var awaitingInstallPermission: Boolean = false

  @Volatile
  private var lastUpdateStateJson: String =
    """{"state":"idle","downloadedBytes":0,"totalBytes":0,"progressPercent":0}"""

  private fun inspectMotionEvent(ev: MotionEvent) {
    val overlay = floatingOverlayContainer
    if (overlay != null && overlay.visibility == View.VISIBLE && overlay.width > 0 && overlay.height > 0) {
      overlay.getLocationOnScreen(overlayLoc)
      val rx = ev.rawX
      val ry = ev.rawY
      if (rx >= overlayLoc[0] && rx <= overlayLoc[0] + overlay.width && ry >= overlayLoc[1] && ry <= overlayLoc[1] + overlay.height) {
        return
      }
    }

    val action = ev.actionMasked
    val isHover =
      action == MotionEvent.ACTION_HOVER_ENTER ||
      action == MotionEvent.ACTION_HOVER_MOVE ||
      action == MotionEvent.ACTION_HOVER_EXIT
    val density = cachedDensity
    val now = SystemClock.uptimeMillis()

    if (isHover) {
      var anyStylusHover = false
      for (i in 0 until ev.pointerCount) {
        val tool = ev.getToolType(i)
        if (tool == MotionEvent.TOOL_TYPE_STYLUS || tool == MotionEvent.TOOL_TYPE_ERASER) {
          anyStylusHover = true
          break
        }
      }
      // Hovering above the glass must never lock stylusCurrentlyDown=true
      stylusCurrentlyDown = false
      if (anyStylusHover && action != MotionEvent.ACTION_HOVER_EXIT) {
        lastStylusTimeMs = now
        stylusButtonDown =
          (ev.buttonState and (MotionEvent.BUTTON_STYLUS_PRIMARY or MotionEvent.BUTTON_STYLUS_SECONDARY)) != 0
      } else {
        stylusButtonDown = false
      }
      return
    }

    val upIdx = if (
      action == MotionEvent.ACTION_UP ||
      action == MotionEvent.ACTION_POINTER_UP ||
      action == MotionEvent.ACTION_CANCEL
    ) {
      ev.actionIndex
    } else {
      -1
    }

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
        if (tool == 5 || majorDp >= 34f || minorDp >= 28f) {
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
      stylusButtonDown = false
      hardwarePalmActive = false
    } else {
      stylusCurrentlyDown = anyStylusDown
      stylusButtonDown =
        anyStylusDown &&
        (ev.buttonState and (MotionEvent.BUTTON_STYLUS_PRIMARY or MotionEvent.BUTTON_STYLUS_SECONDARY)) != 0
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
    fun isStylusButtonDown(): Boolean = stylusButtonDown

    @JavascriptInterface
    fun consumePendingAndroidIntent(): String {
      val value = pendingIntentJson ?: ""
      pendingIntentJson = null
      return value
    }

    @JavascriptInterface
    fun openExternalUrl(rawUrl: String): Boolean {
      val trimmed = rawUrl.trim()
      if (!trimmed.startsWith("https://") && !trimmed.startsWith("http://")) {
        return false
      }
      return try {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(trimmed)).apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        runOnUiThread {
          try {
            startActivity(intent)
          } catch (_: Exception) {
            // Ignore if no browser handler is installed
          }
        }
        true
      } catch (_: Exception) {
        false
      }
    }

    @JavascriptInterface
    fun supportsInAppApkUpdate(): Boolean = true

    @JavascriptInterface
    fun getApkUpdateStatus(): String = lastUpdateStateJson

    @JavascriptInterface
    fun cancelApkUpdate(): Boolean {
      updateCancelRequested = true
      return true
    }

    @JavascriptInterface
    fun installPendingApk(): Boolean {
      val path = pendingUpdateApkPath ?: return false
      val file = File(path)
      if (!file.exists()) return false
      return launchApkInstaller(file)
    }

    @JavascriptInterface
    fun startApkUpdate(rawUrl: String, expectedSha256: String, versionLabel: String): Boolean {
      val initialUrl = rawUrl.trim()
      if (!isAllowedApkUrl(initialUrl, isInitial = true)) {
        emitUpdateState("error", 0L, 0L, 0, "Invalid update download link.")
        return false
      }
      if (updateDownloadRunning) {
        return true
      }
      updateDownloadRunning = true
      updateCancelRequested = false
      val normalizedHash = expectedSha256.trim().lowercase()
      val safeVer = versionLabel.trim().replace(Regex("[^0-9A-Za-z._-]"), "").ifEmpty { "latest" }
      emitUpdateState("downloading", 0L, 0L, 0, null)

      Thread({
        val updatesDir = File(cacheDir, "updates")
        if (!updatesDir.exists()) {
          updatesDir.mkdirs()
        }
        val partFile = File(updatesDir, "puggyNote-$safeVer.apk.part")
        val targetFile = File(updatesDir, "puggyNote-$safeVer.apk")
        var conn: HttpURLConnection? = null
        try {
          if (partFile.exists()) partFile.delete()
          var currentUrl = initialUrl
          var hops = 0
          while (true) {
            if (!isAllowedApkUrl(currentUrl, isInitial = hops == 0)) {
              throw SecurityException("Blocked redirect to untrusted host.")
            }
            val nextConn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
              instanceFollowRedirects = false
              requestMethod = "GET"
              connectTimeout = 15000
              readTimeout = 30000
              setRequestProperty("Accept", "application/vnd.android.package-archive, application/octet-stream, */*")
            }
            val code = nextConn.responseCode
            if (code in 300..399) {
              val location = nextConn.getHeaderField("Location")
              nextConn.disconnect()
              if (location.isNullOrBlank() || hops >= 6) {
                throw IllegalStateException("Too many redirects while downloading update.")
              }
              currentUrl = URL(URL(currentUrl), location).toString()
              hops += 1
              continue
            }
            conn = nextConn
            if (code !in 200..299) {
              throw IllegalStateException("Download server returned HTTP $code.")
            }
            break
          }

          val activeConn = conn ?: throw IllegalStateException("Could not open update connection.")
          val totalBytes = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            activeConn.contentLengthLong
          } else {
            activeConn.contentLength.toLong()
          }.coerceAtLeast(0L)
          val maxApkBytes = 120L * 1024L * 1024L
          if (totalBytes > maxApkBytes) {
            throw IllegalStateException("Update file exceeds the 120 MB safety limit.")
          }

          val digest = MessageDigest.getInstance("SHA-256")
          val buffer = ByteArray(32768)
          var downloaded = 0L
          var lastPct = -1
          var lastEmitMs = 0L

          BufferedInputStream(activeConn.inputStream, 32768).use { input ->
            FileOutputStream(partFile).use { output ->
              while (true) {
                if (updateCancelRequested) {
                  output.flush()
                  partFile.delete()
                  emitUpdateState("cancelled", downloaded, totalBytes, 0, "Download cancelled.")
                  return@Thread
                }
                val read = input.read(buffer)
                if (read < 0) break
                downloaded += read.toLong()
                if (downloaded > maxApkBytes) {
                  partFile.delete()
                  throw IllegalStateException("Update file exceeds the 120 MB safety limit.")
                }
                digest.update(buffer, 0, read)
                output.write(buffer, 0, read)

                val pct = if (totalBytes > 0L) {
                  ((downloaded * 100L) / totalBytes).toInt().coerceIn(0, 100)
                } else {
                  0
                }
                val nowMs = SystemClock.uptimeMillis()
                if (pct != lastPct || nowMs - lastEmitMs >= 100L) {
                  lastPct = pct
                  lastEmitMs = nowMs
                  emitUpdateState("downloading", downloaded, totalBytes, pct, null)
                }
              }
              output.flush()
            }
          }

          if (downloaded <= 0L) {
            partFile.delete()
            throw IllegalStateException("Downloaded update file was empty.")
          }

          emitUpdateState("verifying", downloaded, if (totalBytes > 0L) totalBytes else downloaded, 100, null)
          val actualHash = digest.digest().joinToString("") { b -> "%02x".format(b) }
          if (normalizedHash.length == 64 && actualHash != normalizedHash) {
            partFile.delete()
            emitUpdateState("error", 0L, 0L, 0, "Download checksum verification failed. Please retry.")
            return@Thread
          }

          updatesDir.listFiles()?.forEach { f ->
            if (f.name != partFile.name && f.isFile) {
              f.delete()
            }
          }
          if (targetFile.exists()) targetFile.delete()
          if (!partFile.renameTo(targetFile)) {
            partFile.copyTo(targetFile, overwrite = true)
            partFile.delete()
          }
          pendingUpdateApkPath = targetFile.absolutePath
          launchApkInstaller(targetFile)
        } catch (ex: Exception) {
          partFile.delete()
          val msg = ex.message?.takeIf { it.isNotBlank() }?.take(160)
            ?: "Could not download update. Check your connection and try again."
          emitUpdateState("error", 0L, 0L, 0, msg)
        } finally {
          conn?.disconnect()
          updateDownloadRunning = false
        }
      }, "puggy-apk-update").start()
      return true
    }

    @JavascriptInterface
    fun webdavDownload(rawUrl: String, authHeader: String): String {
      val out = JSONObject()
      return try {
        val url = URL(rawUrl.trim())
        if (url.protocol != "http" && url.protocol != "https") {
          out.put("status", 400).put("error", "Invalid protocol")
          return out.toString()
        }
        val conn = (url.openConnection() as HttpURLConnection).apply {
          requestMethod = "GET"
          connectTimeout = 15000
          readTimeout = 30000
          if (authHeader.isNotBlank()) setRequestProperty("Authorization", authHeader)
        }
        val code = conn.responseCode
        if (code == 404) {
          conn.disconnect()
          return out.put("status", 404).put("base64", "").toString()
        }
        if (code !in 200..299) {
          conn.disconnect()
          return out.put("status", code).put("error", "Remote server returned HTTP $code").toString()
        }
        val bytes = conn.inputStream.use { it.readBytes() }
        conn.disconnect()
        if (bytes.size > 55 * 1024 * 1024) {
          return out.put("status", 413).put("error", "Archive exceeds 55 MB limit").toString()
        }
        out.put("status", code).put("base64", Base64.encodeToString(bytes, Base64.NO_WRAP)).toString()
      } catch (ex: Exception) {
        out.put("status", 500).put("error", ex.message ?: "Download failed").toString()
      }
    }

    @JavascriptInterface
    fun webdavUpload(rawUrl: String, authHeader: String, base64Body: String): String {
      val out = JSONObject()
      return try {
        val url = URL(rawUrl.trim())
        if (url.protocol != "http" && url.protocol != "https") {
          out.put("status", 400).put("error", "Invalid protocol")
          return out.toString()
        }
        val bytes = Base64.decode(base64Body, Base64.DEFAULT)
        if (bytes.size > 55 * 1024 * 1024) {
          return out.put("status", 413).put("error", "Archive exceeds 55 MB limit").toString()
        }
        val conn = (url.openConnection() as HttpURLConnection).apply {
          requestMethod = "PUT"
          doOutput = true
          connectTimeout = 15000
          readTimeout = 30000
          setRequestProperty("Content-Type", "application/zip")
          if (authHeader.isNotBlank()) setRequestProperty("Authorization", authHeader)
          setFixedLengthStreamingMode(bytes.size)
        }
        conn.outputStream.use { it.write(bytes) }
        val code = conn.responseCode
        conn.disconnect()
        if (code in 200..299) {
          out.put("status", code).toString()
        } else {
          out.put("status", code).put("error", "Remote server returned HTTP $code").toString()
        }
      } catch (ex: Exception) {
        out.put("status", 500).put("error", ex.message ?: "Upload failed").toString()
      }
    }

    @JavascriptInterface
    fun isPalmActive(): Boolean {
      if (hardwarePalmActive) return true
      val lastPalm = lastPalmTimeMs
      return lastPalm > 0L && (SystemClock.uptimeMillis() - lastPalm) < 350L
    }

    @JavascriptInterface
    fun isInMultiWindow(): Boolean =
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && isInMultiWindowMode

    @JavascriptInterface
    fun hasNativeFloatingBrowser(): Boolean = true

    @JavascriptInterface
    fun isFloatingBrowserOpen(): Boolean = floatingIsOpen

    @JavascriptInterface
    fun openFloatingBrowser(rawUrl: String) {
      val safeUrl = sanitizeExplicitHttpUrl(rawUrl) ?: return
      runOnUiThread {
        openNativeFloatingBrowser(safeUrl)
      }
    }

    @JavascriptInterface
    fun closeFloatingBrowser() {
      runOnUiThread {
        closeNativeFloatingBrowser()
      }
    }

    @JavascriptInterface
    fun shareBase64File(filename: String, mimeType: String, base64Data: String): Boolean {
      return try {
        val cleanName = filename.replace(Regex("[^a-zA-Z0-9._-]"), "_")
          .ifBlank { "puggynote-export.pdf" }
        val bytes = Base64.decode(base64Data, Base64.DEFAULT)
        val outDir = File(cacheDir, "exports").apply { mkdirs() }
        val outFile = File(outDir, cleanName)
        outFile.writeBytes(bytes)
        val uri = FileProvider.getUriForFile(
          this@MainActivity,
          "${packageName}.fileprovider",
          outFile
        )
        runOnUiThread {
          val sendIntent = Intent(Intent.ACTION_SEND).apply {
            type = mimeType
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(Intent.EXTRA_SUBJECT, cleanName)
            clipData = ClipData.newRawUri(cleanName, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
          }
          startActivity(Intent.createChooser(sendIntent, "Share note"))
        }
        true
      } catch (_: Exception) {
        false
      }
    }
  }

  private fun dp(value: Int): Int =
    if (value <= 0) 0 else (value * resources.displayMetrics.density).roundToInt().coerceAtLeast(1)

  private fun sanitizeExplicitHttpUrl(raw: String): String? {
    val trimmed = raw.replace(Regex("[\\u0000-\\u001F\\u007F]"), "").trim()
    if (trimmed.isEmpty()) return null
    val lower = trimmed.lowercase()
    if (!lower.startsWith("http://") && !lower.startsWith("https://")) return null
    return try {
      val uri = Uri.parse(trimmed)
      val scheme = uri.scheme?.lowercase()
      val host = uri.host
      if ((scheme == "http" || scheme == "https") && !host.isNullOrBlank()) {
        uri.toString()
      } else {
        null
      }
    } catch (_: Exception) {
      null
    }
  }

  private fun resolveFloatingInput(raw: String): String? {
    val trimmed = raw.replace(Regex("[\\u0000-\\u001F\\u007F]"), "").trim()
    if (trimmed.isEmpty()) return null
    val schemeMatch = Regex("^([a-zA-Z][a-zA-Z0-9+.-]*):").find(trimmed)
    if (schemeMatch != null) {
      val scheme = schemeMatch.groupValues[1].lowercase()
      return if (scheme == "http" || scheme == "https") {
        sanitizeExplicitHttpUrl(trimmed)
      } else {
        null
      }
    }
    val hasSpaces = trimmed.any { it.isWhitespace() }
    val lower = trimmed.lowercase()
    val looksLikeHost =
      !hasSpaces &&
      (trimmed.contains('.') ||
        lower == "localhost" ||
        lower.startsWith("localhost:") ||
        lower.startsWith("localhost/"))
    return if (looksLikeHost) {
      val probe = try {
        Uri.parse("https://$trimmed")
      } catch (_: Exception) {
        null
      }
      val host = probe?.host?.lowercase() ?: return null
      val scheme = if (host == "localhost" || host == "127.0.0.1") "http://" else "https://"
      sanitizeExplicitHttpUrl("$scheme$trimmed")
    } else {
      val q = URLEncoder.encode(trimmed, "UTF-8")
      "https://www.google.com/search?q=$q"
    }
  }

  private fun updateFloatingNavState(url: String? = null) {
    val wv = floatingWebView
    val canBack = wv?.canGoBack() == true
    val canFwd = wv?.canGoForward() == true
    floatingBackBtn?.apply {
      isEnabled = canBack
      alpha = if (canBack) 1.0f else 0.4f
    }
    floatingForwardBtn?.apply {
      isEnabled = canFwd
      alpha = if (canFwd) 1.0f else 0.4f
    }
    if (!url.isNullOrBlank() && url != "about:blank") {
      val host = try {
        Uri.parse(url).host?.removePrefix("www.")?.takeIf { it.isNotBlank() }
      } catch (_: Exception) {
        null
      }
      val baseTitle = host ?: "Float"
      floatingTitleText?.text = if (floatingPinLocked) "$baseTitle (Pinned)" else baseTitle
      if (floatingUrlEdit?.hasFocus() != true) {
        floatingUrlEdit?.setText(url)
      }
    }
  }

  private fun floatingUserAgent(): String =
    if (floatingDesktopMode) {
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    } else {
      "Mozilla/5.0 (Linux; Android 14; Tablet) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    }

  private fun notifyMultiWindowChanged(active: Boolean) {
    activeWebView?.post {
      activeWebView?.evaluateJavascript(
        "window.dispatchEvent(new CustomEvent('puggy:multiwindow',{detail:{active:$active}}));",
        null
      )
    }
  }

  private fun makeRoundedCard(bgColor: Int, strokeColor: Int, radiusDp: Int): GradientDrawable =
    GradientDrawable().apply {
      setColor(bgColor)
      setStroke(dp(1), strokeColor)
      cornerRadius = dp(radiusDp).toFloat()
    }

  private fun makeHeaderBtn(label: String, bgHex: String = "#302D35", textHex: String = "#F4EFF2"): Button =
    Button(this).apply {
      text = label
      isAllCaps = false
      setTextColor(Color.parseColor(textHex))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
      setPadding(dp(8), 0, dp(8), 0)
      minWidth = dp(34)
      minimumWidth = dp(34)
      minHeight = 0
      minimumHeight = 0
      maxLines = 1
      gravity = Gravity.CENTER
      background = makeRoundedCard(Color.parseColor(bgHex), Color.parseColor("#4A4452"), 8)
    }

  private fun wrapBtnLp(endMarginDp: Int = 5): LinearLayout.LayoutParams =
    LinearLayout.LayoutParams(
      LinearLayout.LayoutParams.WRAP_CONTENT,
      dp(34)
    ).apply { marginEnd = dp(endMarginDp) }

  private fun updateFloatingPinUi() {
    val curTitle = floatingTitleText?.text?.toString()?.removeSuffix(" (Pinned)")?.ifBlank { "Float" } ?: "Float"
    floatingTitleText?.text = if (floatingPinLocked) "$curTitle (Pinned)" else curTitle
    val vis = if (floatingPinLocked) View.GONE else View.VISIBLE
    floatingResizeLeftHandle?.visibility = vis
    floatingResizeRightHandle?.visibility = vis
  }

  private fun applyFloatingOpacity() {
    val alphas = floatArrayOf(1.0f, 0.85f, 0.68f)
    val a = alphas[floatingOpacityStep % alphas.size]
    floatingOverlayContainer?.alpha = a
    floatingPillContainer?.alpha = a
  }

  private fun applyFloatingWebZoom() {
    floatingWebView?.let { wv ->
      wv.settings.textZoom = 100
      val factor = floatingZoomPercent / 100.0
      val js =
        "(function(){try{" +
          "var m=document.querySelector('meta[name=viewport]');" +
          "if(!m){m=document.createElement('meta');m.name='viewport';document.head&&document.head.appendChild(m);}" +
          "if(m){var c=(m.getAttribute('content')||'width=device-width, initial-scale=1').replace(/user-scalable\\s*=\\s*[^,;]+/ig,'').replace(/maximum-scale\\s*=\\s*[^,;]+/ig,'');" +
          "m.setAttribute('content',c+', maximum-scale=5.0, user-scalable=yes');}" +
          "var root=document.documentElement;" +
          "var oldZ=parseFloat(root.style.zoom)||1;" +
          "var newZ=${factor};" +
          "if(Math.abs(oldZ-newZ)>0.001){" +
          "var cx=(window.scrollX+window.innerWidth*0.5)/oldZ;" +
          "var cy=(window.scrollY+window.innerHeight*0.5)/oldZ;" +
          "root.style.zoom=Math.abs(newZ-1)<0.001?'':String(newZ);" +
          "requestAnimationFrame(function(){" +
          "var tx=Math.max(0,cx*newZ-window.innerWidth*0.5);" +
          "var ty=Math.max(0,cy*newZ-window.innerHeight*0.5);" +
          "window.scrollTo(tx,ty);" +
          "});}" +
          "}catch(e){}})();"
      wv.evaluateJavascript(js, null)
    }
  }

  private fun clampFloatingViewsToParent(parent: FrameLayout) {
    val pw = parent.width
    val ph = parent.height
    if (pw <= 0 || ph <= 0) return
    val m = dp(8)
    floatingOverlayContainer?.let { panel ->
      val lp = panel.layoutParams as? FrameLayout.LayoutParams
      if (lp != null) {
        val w = lp.width.coerceIn(dp(240), (pw - m * 2).coerceAtLeast(dp(240)))
        val h = lp.height.coerceIn(dp(200), (ph - m * 2).coerceAtLeast(dp(200)))
        val left = lp.leftMargin.coerceIn(m, (pw - w - m).coerceAtLeast(m))
        val top = lp.topMargin.coerceIn(dp(44), (ph - h - m).coerceAtLeast(dp(44)))
        if (lp.width != w || lp.height != h || lp.leftMargin != left || lp.topMargin != top) {
          lp.width = w
          lp.height = h
          lp.leftMargin = left
          lp.topMargin = top
          panel.layoutParams = lp
        }
      }
    }
    floatingPillContainer?.let { pill ->
      val lp = pill.layoutParams as? FrameLayout.LayoutParams
      if (lp != null) {
        val w = pill.measuredWidth.coerceAtLeast(dp(150))
        val h = pill.measuredHeight.coerceAtLeast(dp(44))
        val left = lp.leftMargin.coerceIn(m, (pw - w - m).coerceAtLeast(m))
        val top = lp.topMargin.coerceIn(dp(44), (ph - h - m).coerceAtLeast(dp(44)))
        if (lp.leftMargin != left || lp.topMargin != top) {
          lp.leftMargin = left
          lp.topMargin = top
          pill.layoutParams = lp
        }
      }
    }
  }

  @SuppressLint("ClickableViewAccessibility", "SetJavaScriptEnabled")
  private fun ensureFloatingOverlay(): FrameLayout? {
    val root = findViewById<ViewGroup>(android.R.id.content) as? FrameLayout ?: return null
    floatingOverlayContainer?.let { return it }

    val parentW = root.width.takeIf { it > 0 } ?: resources.displayMetrics.widthPixels
    val parentH = root.height.takeIf { it > 0 } ?: resources.displayMetrics.heightPixels
    val defaultW = minOf(dp(420), (parentW * 0.48f).roundToInt()).coerceAtLeast(dp(280))
    val defaultH = minOf(dp(520), (parentH * 0.62f).roundToInt()).coerceAtLeast(dp(300))
    val startLeft = (parentW - defaultW - dp(12)).coerceAtLeast(dp(8))
    val startTop = dp(60)

    val panel = FrameLayout(this).apply {
      background = makeRoundedCard(Color.parseColor("#1E1D21"), Color.parseColor("#3E3845"), 16)
      elevation = dp(20).toFloat()
      clipToOutline = true
      isClickable = true
      setOnTouchListener { _, _ -> true }
      visibility = View.GONE
    }
    val panelLp = FrameLayout.LayoutParams(defaultW, defaultH).apply {
      gravity = Gravity.TOP or Gravity.START
      leftMargin = startLeft
      topMargin = startTop
    }

    val col = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      layoutParams = FrameLayout.LayoutParams(
        FrameLayout.LayoutParams.MATCH_PARENT,
        FrameLayout.LayoutParams.MATCH_PARENT
      )
    }

    // Row 1: Simple draggable navigation bar
    val header = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setBackgroundColor(Color.parseColor("#27252B"))
      setPadding(dp(8), dp(4), dp(8), dp(4))
      layoutParams = LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        dp(44)
      )
    }

    val btnBack = makeHeaderBtn("\u2190").apply {
      contentDescription = "Floating browser back"
      isEnabled = false
      alpha = 0.4f
      setOnClickListener {
        floatingWebView?.let { if (it.canGoBack()) it.goBack() }
      }
    }
    floatingBackBtn = btnBack

    val btnForward = makeHeaderBtn("\u2192").apply {
      contentDescription = "Floating browser forward"
      isEnabled = false
      alpha = 0.4f
      setOnClickListener {
        floatingWebView?.let { if (it.canGoForward()) it.goForward() }
      }
    }
    floatingForwardBtn = btnForward

    val btnReload = makeHeaderBtn("\u21BB").apply {
      contentDescription = "Reload floating browser"
      setOnClickListener { floatingWebView?.reload() }
    }

    val titleBadge = TextView(this).apply {
      text = "Float"
      setTextColor(Color.parseColor("#F4EFF2"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
      gravity = Gravity.CENTER
      maxLines = 1
      ellipsize = TextUtils.TruncateAt.END
      setPadding(dp(8), 0, dp(8), 0)
      layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1f)
    }
    floatingTitleText = titleBadge

    val btnMin = makeHeaderBtn("\u2013").apply {
      contentDescription = "Minimize floating browser to pill"
      setOnClickListener {
        floatingIsMinimized = true
        floatingOverlayContainer?.visibility = View.GONE
        floatingPillContainer?.visibility = View.VISIBLE
      }
    }
    val btnClose = makeHeaderBtn("\u00D7", "#3A272D", "#F4B8C4").apply {
      contentDescription = "Close floating browser"
      setOnClickListener { closeNativeFloatingBrowser() }
    }

    floatingPinBtn = null
    header.addView(btnBack, wrapBtnLp(4))
    header.addView(btnForward, wrapBtnLp(4))
    header.addView(btnReload, wrapBtnLp(6))
    header.addView(titleBadge)
    header.addView(btnMin, wrapBtnLp(4))
    header.addView(btnClose, wrapBtnLp(0))

    // Attach drag gesture to header bar
    var dragDownRawX = 0f
    var dragDownRawY = 0f
    var dragStartLeft = 0
    var dragStartTop = 0
    header.setOnTouchListener { _, ev ->
      if (floatingPinLocked) return@setOnTouchListener false
      val lp = panel.layoutParams as? FrameLayout.LayoutParams ?: return@setOnTouchListener false
      when (ev.actionMasked) {
        MotionEvent.ACTION_DOWN -> {
          dragDownRawX = ev.rawX
          dragDownRawY = ev.rawY
          dragStartLeft = lp.leftMargin
          dragStartTop = lp.topMargin
          true
        }
        MotionEvent.ACTION_MOVE -> {
          val m = dp(8)
          val maxL = (root.width - lp.width - m).coerceAtLeast(m)
          val maxT = (root.height - lp.height - m).coerceAtLeast(dp(44))
          lp.leftMargin = (dragStartLeft + (ev.rawX - dragDownRawX).roundToInt()).coerceIn(m, maxL)
          lp.topMargin = (dragStartTop + (ev.rawY - dragDownRawY).roundToInt()).coerceIn(dp(44), maxT)
          panel.layoutParams = lp
          true
        }
        else -> false
      }
    }

    // Row 2: Clean search / address bar + Sites menu
    val urlRow = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setBackgroundColor(Color.parseColor("#222026"))
      setPadding(dp(8), dp(4), dp(8), dp(4))
      layoutParams = LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        dp(44)
      )
    }

    val urlInput = EditText(this).apply {
      hint = "Search or enter website..."
      setHintTextColor(Color.parseColor("#8E8796"))
      setTextColor(Color.parseColor("#F4EFF2"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
      inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
      imeOptions = EditorInfo.IME_ACTION_GO
      isSingleLine = true
      setSelectAllOnFocus(true)
      setPadding(dp(10), dp(4), dp(10), dp(4))
      background = makeRoundedCard(Color.parseColor("#161518"), Color.parseColor("#3E3845"), 8)
      layoutParams = LinearLayout.LayoutParams(0, dp(34), 1f).apply { marginEnd = dp(6) }
    }
    floatingUrlEdit = urlInput

    val loadEnteredUrl = {
      val resolved = resolveFloatingInput(urlInput.text?.toString().orEmpty())
      if (resolved != null) {
        urlInput.clearFocus()
        getSystemService(InputMethodManager::class.java)
          ?.hideSoftInputFromWindow(urlInput.windowToken, 0)
        floatingWebView?.loadUrl(resolved)
        updateFloatingNavState(resolved)
      }
    }
    urlInput.setOnEditorActionListener { _, actionId, _ ->
      if (actionId == EditorInfo.IME_ACTION_GO || actionId == EditorInfo.IME_ACTION_DONE) {
        loadEnteredUrl()
        true
      } else {
        false
      }
    }

    val btnSites = makeHeaderBtn("Sites").apply {
      contentDescription = "Quick websites and floating browser options"
      setOnClickListener { anchor ->
        val popup = PopupMenu(this@MainActivity, anchor)
        val sites = listOf(
          1 to ("Google" to "https://www.google.com"),
          2 to ("YouTube" to "https://m.youtube.com"),
          3 to ("ChatGPT" to "https://chatgpt.com"),
          4 to ("Wikipedia" to "https://en.wikipedia.org"),
          5 to ("Telegram Web" to "https://web.telegram.org/k/"),
          6 to ("Desmos" to "https://www.desmos.com/calculator"),
          7 to ("Google Translate" to "https://translate.google.com"),
          8 to ("GitHub" to "https://github.com")
        )
        for ((id, pair) in sites) {
          popup.menu.add(0, id, id, pair.first)
        }
        popup.menu.add(1, 20, 20, "Zoom In (+)")
        popup.menu.add(1, 21, 21, "Zoom Out (-)")
        popup.menu.add(1, 22, 22, "Reset Zoom (${floatingZoomPercent}%)")
        val desktopLabel = if (floatingDesktopMode) "Mobile Site" else "Desktop Site"
        popup.menu.add(2, 30, 30, desktopLabel)
        val curAlpha = floatArrayOf(1.0f, 0.85f, 0.68f)[floatingOpacityStep % 3]
        popup.menu.add(2, 31, 31, "Opacity: ${(curAlpha * 100).roundToInt()}%")
        popup.menu.add(2, 32, 32, if (floatingPinLocked) "Unpin Window" else "Pin Window")

        popup.setOnMenuItemClickListener { item ->
          val matchedSite = sites.firstOrNull { it.first == item.itemId }
          if (matchedSite != null) {
            val targetUrl = matchedSite.second.second
            urlInput.setText(targetUrl)
            floatingWebView?.loadUrl(targetUrl)
            updateFloatingNavState(targetUrl)
            true
          } else {
            when (item.itemId) {
              20 -> {
                floatingZoomPercent = (floatingZoomPercent + 20).coerceAtMost(220)
                applyFloatingWebZoom()
                true
              }
              21 -> {
                floatingZoomPercent = (floatingZoomPercent - 20).coerceAtLeast(60)
                applyFloatingWebZoom()
                true
              }
              22 -> {
                floatingZoomPercent = 100
                applyFloatingWebZoom()
                true
              }
              30 -> {
                floatingDesktopMode = !floatingDesktopMode
                floatingWebView?.settings?.userAgentString = floatingUserAgent()
                floatingWebView?.reload()
                true
              }
              31 -> {
                floatingOpacityStep = (floatingOpacityStep + 1) % 3
                applyFloatingOpacity()
                true
              }
              32 -> {
                floatingPinLocked = !floatingPinLocked
                updateFloatingPinUi()
                true
              }
              else -> false
            }
          }
        }
        popup.show()
      }
    }

    val btnGo = makeHeaderBtn("Go", "#E18D9F", "#1E1D21").apply {
      setOnClickListener { loadEnteredUrl() }
    }

    urlRow.addView(btnSites, wrapBtnLp(6))
    urlRow.addView(urlInput)
    urlRow.addView(btnGo, wrapBtnLp(0))

    // Crisp 2dp loading progress bar
    val progressBar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
      max = 100
      progress = 0
      visibility = View.GONE
      layoutParams = LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        dp(2)
      )
      progressDrawable?.setColorFilter(
        Color.parseColor("#E18D9F"),
        android.graphics.PorterDuff.Mode.SRC_IN
      )
    }
    floatingProgressBar = progressBar

    // Sandboxed hardware-accelerated WebView (NO PuggyAndroidBridge attached!)
    val fWeb = WebView(this).apply {
      setLayerType(View.LAYER_TYPE_HARDWARE, null)
      setOnTouchListener { v, _ ->
        v.parent?.requestDisallowInterceptTouchEvent(true)
        false
      }
      layoutParams = LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        0,
        1f
      )
      settings.javaScriptEnabled = true
      settings.domStorageEnabled = true
      @Suppress("DEPRECATION")
      settings.databaseEnabled = true
      settings.useWideViewPort = true
      settings.loadWithOverviewMode = true
      settings.mediaPlaybackRequiresUserGesture = false
      settings.javaScriptCanOpenWindowsAutomatically = false
      settings.setSupportMultipleWindows(true)
      settings.setSupportZoom(true)
      settings.builtInZoomControls = true
      settings.displayZoomControls = false
      settings.allowFileAccess = false
      settings.allowContentAccess = false
      settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
      settings.userAgentString = floatingUserAgent()

      val cookies = CookieManager.getInstance()
      cookies.setAcceptCookie(true)
      cookies.setAcceptThirdPartyCookies(this, true)

      webChromeClient = object : WebChromeClient() {
        override fun onProgressChanged(view: WebView?, newProgress: Int) {
          super.onProgressChanged(view, newProgress)
          floatingProgressBar?.let { bar ->
            if (newProgress in 1..99) {
              bar.visibility = View.VISIBLE
              bar.progress = newProgress
            } else {
              bar.visibility = View.GONE
            }
          }
          updateFloatingNavState()
        }

        override fun onCreateWindow(
          view: WebView?,
          isDialog: Boolean,
          isUserGesture: Boolean,
          resultMsg: Message?
        ): Boolean {
          if (!isUserGesture) return false
          val obj = resultMsg?.obj as? WebView.WebViewTransport ?: return false
          var cleaned = false
          val transport = WebView(this@MainActivity)
          val destroyOnce = {
            if (!cleaned) {
              cleaned = true
              transport.post {
                transport.stopLoading()
                transport.destroy()
              }
            }
          }
          transport.apply {
            settings.javaScriptEnabled = false
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            webViewClient = object : WebViewClient() {
              override fun shouldOverrideUrlLoading(
                v: WebView?,
                request: WebResourceRequest?
              ): Boolean {
                val safe = request?.url?.toString()?.let { sanitizeExplicitHttpUrl(it) }
                if (safe != null) {
                  floatingWebView?.loadUrl(safe)
                }
                destroyOnce()
                return true
              }

              override fun onPageFinished(v: WebView?, url: String?) {
                destroyOnce()
              }

              override fun onReceivedError(
                v: WebView?,
                request: WebResourceRequest?,
                error: android.webkit.WebResourceError?
              ) {
                destroyOnce()
              }
            }
          }
          transport.postDelayed({ destroyOnce() }, 5000L)
          obj.webView = transport
          resultMsg.sendToTarget()
          return true
        }

        override fun onPermissionRequest(request: PermissionRequest?) {
          if (request == null) return
          val originScheme = request.origin?.scheme?.lowercase()
          val allowed = if (originScheme == "https") {
            request.resources.filter {
              it == PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID
            }
          } else {
            emptyList()
          }
          if (allowed.isNotEmpty()) {
            request.grant(allowed.toTypedArray())
          } else {
            request.deny()
          }
        }
      }

      webViewClient = object : WebViewClient() {
        override fun shouldOverrideUrlLoading(
          view: WebView?,
          request: WebResourceRequest?
        ): Boolean {
          val raw = request?.url?.toString() ?: return true
          val scheme = request.url?.scheme?.lowercase()
          if (scheme == "http" || scheme == "https") {
            return false
          }
          if (scheme == "intent") {
            val fallback = try {
              android.content.Intent.parseUri(raw, android.content.Intent.URI_INTENT_SCHEME)
                .getStringExtra("browser_fallback_url")
            } catch (_: Exception) {
              null
            }
            val safe = fallback?.let { sanitizeExplicitHttpUrl(it) }
            if (safe != null) {
              view?.loadUrl(safe)
            }
            return true
          }
          return true
        }

        override fun doUpdateVisitedHistory(view: WebView?, url: String?, isReload: Boolean) {
          super.doUpdateVisitedHistory(view, url, isReload)
          updateFloatingNavState(url)
        }

        override fun onPageFinished(view: WebView?, url: String?) {
          super.onPageFinished(view, url)
          updateFloatingNavState(url)
          applyFloatingWebZoom()
        }
      }
    }
    floatingWebView = fWeb

    col.addView(header)
    col.addView(urlRow)
    col.addView(progressBar)
    col.addView(fWeb)
    panel.addView(col)

    // Subtle translucent bottom-left and bottom-right resize handles
    val makeResizeHandle = { isLeftCorner: Boolean ->
      val grip = View(this).apply {
        contentDescription = if (isLeftCorner) "Resize bottom left" else "Resize bottom right"
        background = makeRoundedCard(Color.parseColor("#33E18D9F"), Color.parseColor("#88E18D9F"), 6)
      }
      var resDownX = 0f
      var resDownY = 0f
      var startL = 0
      var startW = 0
      var startH = 0
      grip.setOnTouchListener { _, ev ->
        if (floatingPinLocked) return@setOnTouchListener false
        val lp = panel.layoutParams as? FrameLayout.LayoutParams ?: return@setOnTouchListener false
        when (ev.actionMasked) {
          MotionEvent.ACTION_DOWN -> {
            resDownX = ev.rawX
            resDownY = ev.rawY
            startL = lp.leftMargin
            startW = lp.width
            startH = lp.height
            true
          }
          MotionEvent.ACTION_MOVE -> {
            val dx = (ev.rawX - resDownX).roundToInt()
            val dy = (ev.rawY - resDownY).roundToInt()
            val m = dp(8)
            val minW = dp(280)
            val maxW = (root.width * 0.92f).roundToInt().coerceAtLeast(minW)
            val minH = dp(220)
            val maxH = (root.height * 0.84f).roundToInt().coerceAtLeast(minH)
            if (isLeftCorner) {
              val limitW = minOf(maxW, startL + startW - m).coerceAtLeast(minW)
              val nextW = (startW - dx).coerceIn(minW, limitW)
              val nextL = (startL + (startW - nextW)).coerceAtLeast(m)
              lp.width = nextW
              lp.leftMargin = nextL
            } else {
              val limitW = minOf(maxW, root.width - startL - m).coerceAtLeast(minW)
              lp.width = (startW + dx).coerceIn(minW, limitW)
            }
            val limitH = minOf(maxH, root.height - lp.topMargin - m).coerceAtLeast(minH)
            lp.height = (startH + dy).coerceIn(minH, limitH)
            panel.layoutParams = lp
            true
          }
          else -> false
        }
      }
      val hLp = FrameLayout.LayoutParams(dp(24), dp(24)).apply {
        gravity = Gravity.BOTTOM or (if (isLeftCorner) Gravity.START else Gravity.END)
        bottomMargin = dp(4)
        marginStart = if (isLeftCorner) dp(4) else 0
        marginEnd = if (isLeftCorner) 0 else dp(4)
      }
      panel.addView(grip, hLp)
      grip
    }
    floatingResizeLeftHandle = makeResizeHandle(true)
    floatingResizeRightHandle = makeResizeHandle(false)

    // Draggable minimized pill
    val pill = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      background = makeRoundedCard(Color.parseColor("#27252B"), Color.parseColor("#E18D9F"), 22)
      elevation = dp(18).toFloat()
      setPadding(dp(12), dp(4), dp(8), dp(4))
      visibility = View.GONE
    }
    val pillText = TextView(this).apply {
      text = "Floating App"
      setTextColor(Color.parseColor("#F4EFF2"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
      setPadding(0, 0, dp(8), 0)
    }
    val pillClose = makeHeaderBtn("X", "#3A272D", "#F4B8C4").apply {
      setOnClickListener { closeNativeFloatingBrowser() }
    }
    pill.addView(pillText)
    pill.addView(pillClose, LinearLayout.LayoutParams(dp(30), dp(30)))
    val pillLp = FrameLayout.LayoutParams(
      FrameLayout.LayoutParams.WRAP_CONTENT,
      dp(44)
    ).apply {
      gravity = Gravity.TOP or Gravity.START
      leftMargin = (parentW - dp(164)).coerceAtLeast(dp(8))
      topMargin = dp(64)
    }

    var pillDownRawX = 0f
    var pillDownRawY = 0f
    var pillStartL = 0
    var pillStartT = 0
    var pillMoved = false
    pill.setOnTouchListener { _, ev ->
      val lp = pill.layoutParams as? FrameLayout.LayoutParams ?: return@setOnTouchListener false
      when (ev.actionMasked) {
        MotionEvent.ACTION_DOWN -> {
          pillDownRawX = ev.rawX
          pillDownRawY = ev.rawY
          pillStartL = lp.leftMargin
          pillStartT = lp.topMargin
          pillMoved = false
          true
        }
        MotionEvent.ACTION_MOVE -> {
          val dx = ev.rawX - pillDownRawX
          val dy = ev.rawY - pillDownRawY
          if (hypot(dx.toDouble(), dy.toDouble()) > dp(8)) {
            pillMoved = true
          }
          if (pillMoved && !floatingPinLocked) {
            val m = dp(8)
            val maxL = (root.width - pill.measuredWidth.coerceAtLeast(dp(140)) - m).coerceAtLeast(m)
            val maxT = (root.height - dp(44) - m).coerceAtLeast(dp(44))
            lp.leftMargin = (pillStartL + dx.roundToInt()).coerceIn(m, maxL)
            lp.topMargin = (pillStartT + dy.roundToInt()).coerceIn(dp(44), maxT)
            pill.layoutParams = lp
          }
          true
        }
        MotionEvent.ACTION_UP -> {
          if (!pillMoved) {
            floatingIsMinimized = false
            pill.visibility = View.GONE
            panel.visibility = View.VISIBLE
            panel.bringToFront()
          }
          true
        }
        else -> false
      }
    }

    root.addView(panel, panelLp)
    root.addView(pill, pillLp)
    root.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ ->
      clampFloatingViewsToParent(root)
    }

    floatingOverlayContainer = panel
    floatingPillContainer = pill
    updateFloatingPinUi()
    applyFloatingOpacity()
    return panel
  }

  private fun openNativeFloatingBrowser(url: String) {
    val panel = ensureFloatingOverlay() ?: return
    floatingIsOpen = true
    floatingIsMinimized = false
    floatingPillContainer?.visibility = View.GONE
    panel.visibility = View.VISIBLE
    panel.bringToFront()
    floatingUrlEdit?.setText(url)
    floatingTitleText?.text = try {
      Uri.parse(url).host?.removePrefix("www.")?.takeIf { it.isNotBlank() } ?: "Float"
    } catch (_: Exception) {
      "Float"
    }
    floatingWebView?.onResume()
    floatingWebView?.resumeTimers()
    floatingWebView?.loadUrl(url)
    updateFloatingNavState(url)
  }

  private fun closeNativeFloatingBrowser() {
    floatingIsOpen = false
    floatingIsMinimized = false
    floatingProgressBar?.visibility = View.GONE
    floatingOverlayContainer?.visibility = View.GONE
    floatingPillContainer?.visibility = View.GONE
    floatingWebView?.loadUrl("about:blank")
    floatingWebView?.onPause()
  }

  private fun resolveDisplayName(uri: Uri, fallback: String): String {
    return try {
      contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
        if (c.moveToFirst()) {
          val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
          if (idx >= 0) c.getString(idx)?.takeIf { it.isNotBlank() } else null
        } else {
          null
        }
      } ?: fallback
    } catch (_: Exception) {
      fallback
    }
  }

  private fun handleIncomingIntent(intent: Intent?) {
    if (intent == null) return
    val shortcutAction = intent.getStringExtra("puggy_action")
    if (shortcutAction == "new_note" || shortcutAction == "search" || shortcutAction == "focus") {
      pendingIntentJson = JSONObject().put("action", shortcutAction).toString()
      activeWebView?.post {
        activeWebView?.evaluateJavascript(
          "window.dispatchEvent(new CustomEvent('puggy:android-intent'));",
          null
        )
      }
      return
    }

    if (intent.action == Intent.ACTION_SEND) {
      val mime = intent.type ?: ""
      if (mime.startsWith("text/")) {
        val sharedText = intent.getStringExtra(Intent.EXTRA_TEXT)?.trim()
        if (!sharedText.isNullOrEmpty()) {
          pendingIntentJson = JSONObject()
            .put("action", "share_text")
            .put("text", sharedText)
            .toString()
          activeWebView?.post {
            activeWebView?.evaluateJavascript(
              "window.dispatchEvent(new CustomEvent('puggy:android-intent'));",
              null
            )
          }
        }
        return
      }

      val streamUri: Uri? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
      } else {
        @Suppress("DEPRECATION")
        intent.getParcelableExtra(Intent.EXTRA_STREAM)
      }
      if (streamUri != null) {
        Thread {
          try {
            val bytes = contentResolver.openInputStream(streamUri)?.use { input ->
              val maxBytes = 20 * 1024 * 1024
              val buffer = input.readBytes()
              if (buffer.size > maxBytes) null else buffer
            } ?: return@Thread
            val isPdf = mime.equals("application/pdf", ignoreCase = true) ||
              streamUri.toString().lowercase().endsWith(".pdf")
            val filename = resolveDisplayName(streamUri, if (isPdf) "shared.pdf" else "shared.png")
            val json = JSONObject()
              .put("action", if (isPdf) "share_pdf" else "share_image")
              .put("filename", filename)
              .put("mimeType", if (mime.isNotBlank()) mime else if (isPdf) "application/pdf" else "image/png")
              .put("base64", Base64.encodeToString(bytes, Base64.NO_WRAP))
              .toString()
            pendingIntentJson = json
            runOnUiThread {
              activeWebView?.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('puggy:android-intent'));",
                null
              )
            }
          } catch (_: Exception) {
            // Ignore unreadable external URI
          }
        }.start()
      }
    }
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    handleIncomingIntent(intent)
  }

  private fun isAllowedApkUrl(rawUrl: String, isInitial: Boolean): Boolean {
    return try {
      val uri = Uri.parse(rawUrl)
      if (!"https".equals(uri.scheme, ignoreCase = true)) return false
      val host = (uri.host ?: "").lowercase()
      val path = uri.path ?: ""
      if (isInitial) {
        (host == "github.com" && path.startsWith("/Pisethloka/puggyNote/")) ||
          host == "objects.githubusercontent.com" ||
          host == "release-assets.githubusercontent.com"
      } else {
        host == "github.com" || host.endsWith(".githubusercontent.com")
      }
    } catch (_: Exception) {
      false
    }
  }

  private fun emitUpdateState(
    state: String,
    downloaded: Long,
    total: Long,
    percent: Int,
    message: String?
  ) {
    val obj = JSONObject()
      .put("state", state)
      .put("downloadedBytes", downloaded)
      .put("totalBytes", total)
      .put("progressPercent", percent.coerceIn(0, 100))
    if (!message.isNullOrBlank()) {
      obj.put("message", message)
    }
    val json = obj.toString()
    lastUpdateStateJson = json
    runOnUiThread {
      activeWebView?.evaluateJavascript(
        "window.dispatchEvent(new CustomEvent('puggy:android-update',{detail:JSON.parse(${JSONObject.quote(json)})}));",
        null
      )
    }
  }

  private fun launchApkInstaller(apkFile: File): Boolean {
    if (!apkFile.exists()) {
      emitUpdateState("error", 0L, 0L, 0, "Downloaded APK was not found. Please retry.")
      return false
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !packageManager.canRequestPackageInstalls()) {
      awaitingInstallPermission = true
      pendingUpdateApkPath = apkFile.absolutePath
      emitUpdateState(
        "needs-permission",
        apkFile.length(),
        apkFile.length(),
        100,
        "Allow installs from this source for puggyNote, then return to finish updating."
      )
      runOnUiThread {
        try {
          val settingsIntent = Intent(
            Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
            Uri.parse("package:$packageName")
          ).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          }
          startActivity(settingsIntent)
        } catch (_: Exception) {
          emitUpdateState("error", 0L, 0L, 0, "Could not open Android install permission settings.")
        }
      }
      return false
    }

    awaitingInstallPermission = false
    return try {
      val contentUri = FileProvider.getUriForFile(this, "$packageName.fileprovider", apkFile)
      val installIntent = Intent(Intent.ACTION_VIEW).apply {
        setDataAndType(contentUri, "application/vnd.android.package-archive")
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      emitUpdateState("installing", apkFile.length(), apkFile.length(), 100, null)
      runOnUiThread {
        try {
          startActivity(installIntent)
        } catch (_: Exception) {
          emitUpdateState("error", 0L, 0L, 0, "Could not open Android installer. Try opening the Releases page.")
        }
      }
      true
    } catch (_: Exception) {
      emitUpdateState("error", 0L, 0L, 0, "Could not prepare APK installer. Please retry.")
      false
    }
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge(
      statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
      navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT)
    )
    super.onCreate(savedInstanceState)
    cachedDensity = resources.displayMetrics.density.coerceAtLeast(1f)
    Thread({
      try {
        val updatesDir = File(cacheDir, "updates")
        if (updatesDir.exists()) {
          val cutoff = System.currentTimeMillis() - 24L * 60L * 60L * 1000L
          updatesDir.listFiles()?.forEach { f ->
            if (f.isFile && f.lastModified() < cutoff) {
              f.delete()
            }
          }
        }
      } catch (_: Exception) {
        // Ignore stale cache cleanup errors
      }
    }, "puggy-update-clean").start()
    handleIncomingIntent(intent)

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

  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (!hasFocus) {
      stylusCurrentlyDown = false
      stylusButtonDown = false
      hardwarePalmActive = false
    }
  }

  override fun onPause() {
    stylusCurrentlyDown = false
    stylusButtonDown = false
    hardwarePalmActive = false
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
    if (awaitingInstallPermission) {
      val path = pendingUpdateApkPath
      if (path != null) {
        val apkFile = File(path)
        if (apkFile.exists() && (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || packageManager.canRequestPackageInstalls())) {
          launchApkInstaller(apkFile)
        }
      }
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
    notifyMultiWindowChanged(isInMultiWindowMode)
  }

  @SuppressLint("JavascriptInterface")
  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    activeWebView = webView
    webView.overScrollMode = View.OVER_SCROLL_NEVER
    webView.isVerticalScrollBarEnabled = false
    webView.settings.cacheMode = WebSettings.LOAD_DEFAULT
    webView.setLayerType(View.LAYER_TYPE_HARDWARE, null)
    webView.addJavascriptInterface(PuggyAndroidBridge(), "PuggyAndroid")
    notifyMultiWindowChanged(
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && isInMultiWindowMode
    )
  }

  override fun onDestroy() {
    floatingWebView?.let { wv ->
      (wv.parent as? ViewGroup)?.removeView(wv)
      wv.stopLoading()
      wv.destroy()
    }
    floatingWebView = null
    floatingOverlayContainer = null
    floatingPillContainer = null
    super.onDestroy()
  }
}
