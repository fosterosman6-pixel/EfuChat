package com.efulogistix.callservice

import android.Manifest
import android.app.Activity
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class CallServiceModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("EfuchatCallService")

    Function("start") { title: String, text: String, video: Boolean ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      // Without the microphone the service is not allowed to start, so do not try (it would close the app).
      if (context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) return@Function false
      val intent = Intent(context, CallForegroundService::class.java)
        .putExtra("title", title)
        .putExtra("text", text)
        .putExtra("video", video)
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent) else context.startService(intent)
        true
      } catch (e: Exception) {
        false
      }
    }

    // A call opened from the ringing notification may show over the lock screen; switched off again when the call ends.
    OnActivityEntersForeground { appContext.currentActivity?.let { checkIntent(it, it.intent) } }
    OnNewIntent { intent -> appContext.currentActivity?.let { checkIntent(it, intent) } }

    Function("overLockScreen") { on: Boolean ->
      appContext.currentActivity?.let { a -> a.runOnUiThread { overLock(a, on) } }
      true
    }

    Function("cancelIncoming") { callId: String ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      IncomingCall.cancel(context, callId)
      true
    }

    /** What could stop calls ringing on this phone: full-screen call permission and battery limits. */
    Function("ringStatus") {
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      val fullScreen = if (Build.VERSION.SDK_INT >= 34) nm.canUseFullScreenIntent() else true
      val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
      val battery = pm.isIgnoringBatteryOptimizations(context.packageName)
      mapOf("fullScreen" to fullScreen, "battery" to battery)
    }

    Function("openFullScreenSettings") {
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      val intent = if (Build.VERSION.SDK_INT >= 34) Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:${context.packageName}"))
      else Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
      context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      true
    }

    Function("openBatterySettings") {
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      try {
        context.startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:${context.packageName}")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      } catch (e: Exception) {
        context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
      true
    }

    Function("stop") {
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      context.stopService(Intent(context, CallForegroundService::class.java))
      true
    }
  }

  private fun checkIntent(activity: Activity, intent: Intent?) {
    if (intent?.getBooleanExtra(IncomingCall.EXTRA_CALL, false) == true) {
      activity.runOnUiThread { overLock(activity, true) }
      intent.data?.lastPathSegment?.let { id -> appContext.reactContext?.let { IncomingCall.cancel(it, id) } }
    }
  }

  private fun overLock(activity: Activity, on: Boolean) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      activity.setShowWhenLocked(on)
      activity.setTurnScreenOn(on)
    }
  }
}
