package __PACKAGE__

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat

/** Exposed to the web UI as window.TBNative */
class TBBridge(private val ctx: Context) {
  @JavascriptInterface
  fun start(): Boolean {
    LocationService.clear()
    return try {
      ContextCompat.startForegroundService(ctx, Intent(ctx, LocationService::class.java))
      true
    } catch (e: Exception) { false }
  }

  @JavascriptInterface
  fun stop() { ctx.stopService(Intent(ctx, LocationService::class.java)) }

  @JavascriptInterface
  fun drain(): String = LocationService.drain()

  @JavascriptInterface
  fun running(): Boolean = LocationService.running

  @JavascriptInterface
  fun hasPermission(): Boolean =
    ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
}

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val wanted = mutableListOf(
      Manifest.permission.ACCESS_FINE_LOCATION,
      Manifest.permission.ACCESS_COARSE_LOCATION
    )
    if (Build.VERSION.SDK_INT >= 33) wanted.add(Manifest.permission.POST_NOTIFICATIONS)
    val missing = wanted.filter {
      ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED
    }
    if (missing.isNotEmpty()) ActivityCompat.requestPermissions(this, missing.toTypedArray(), 1001)
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    webView.addJavascriptInterface(TBBridge(this), "TBNative")
  }
}
