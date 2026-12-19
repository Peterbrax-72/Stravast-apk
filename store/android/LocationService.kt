package __PACKAGE__

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat
import java.util.Locale

/** Foreground service that keeps collecting GPS fixes while the screen is off or the app is in the background. */
class LocationService : Service(), LocationListener {

  companion object {
    private val buffer = ArrayList<String>()
    @Volatile var running = false

    fun clear() { synchronized(buffer) { buffer.clear() } }

    /** Returns all fixes since the last call as a JSON array string, and empties the buffer. */
    fun drain(): String {
      synchronized(buffer) {
        val s = "[" + buffer.joinToString(",") + "]"
        buffer.clear()
        return s
      }
    }
  }

  private var lm: LocationManager? = null

  override fun onBind(intent: Intent?): IBinder? = null

  @SuppressLint("MissingPermission")
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val channelId = "trailblaze_rec"
    if (Build.VERSION.SDK_INT >= 26) {
      val ch = NotificationChannel(channelId, "Recording", NotificationManager.IMPORTANCE_LOW)
      (getSystemService(NOTIFICATION_SERVICE) as NotificationManager).createNotificationChannel(ch)
    }
    val launch = packageManager.getLaunchIntentForPackage(packageName)
    val pi = android.app.PendingIntent.getActivity(
      this, 0, launch, android.app.PendingIntent.FLAG_IMMUTABLE or android.app.PendingIntent.FLAG_UPDATE_CURRENT
    )
    val notif: Notification = NotificationCompat.Builder(this, channelId)
      .setContentTitle("Trailblaze is recording")
      .setContentText("Tap to return to your activity")
      .setSmallIcon(applicationInfo.icon)
      .setOngoing(true)
      .setContentIntent(pi)
      .build()
    if (Build.VERSION.SDK_INT >= 29) {
      startForeground(7001, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
    } else {
      startForeground(7001, notif)
    }

    try {
      lm = getSystemService(LOCATION_SERVICE) as LocationManager
      lm?.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000L, 0f, this, Looper.getMainLooper())
      running = true
    } catch (e: SecurityException) {
      running = false
      stopSelf()
    } catch (e: Exception) {
      running = false
      stopSelf()
    }
    return START_NOT_STICKY
  }

  override fun onLocationChanged(loc: Location) {
    val alt = if (loc.hasAltitude()) String.format(Locale.US, "%.1f", loc.altitude) else "null"
    val acc = if (loc.hasAccuracy()) String.format(Locale.US, "%.1f", loc.accuracy) else "null"
    val json = String.format(
      Locale.US, "{\"lat\":%.6f,\"lon\":%.6f,\"alt\":%s,\"acc\":%s,\"t\":%d}",
      loc.latitude, loc.longitude, alt, acc, loc.time
    )
    synchronized(buffer) {
      buffer.add(json)
      if (buffer.size > 20000) buffer.removeAt(0)
    }
  }

  // Required explicitly so devices below API 30 do not hit AbstractMethodError.
  @Deprecated("Deprecated in Java")
  override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
  override fun onProviderEnabled(provider: String) {}
  override fun onProviderDisabled(provider: String) {}

  override fun onDestroy() {
    try { lm?.removeUpdates(this) } catch (e: Exception) {}
    running = false
    super.onDestroy()
  }
}
