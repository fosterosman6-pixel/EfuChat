package com.efulogistix.callservice

import android.content.Intent
import android.os.Build
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class CallServiceModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("EfuchatCallService")

    Function("start") { title: String, text: String, video: Boolean ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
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

    Function("stop") {
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      context.stopService(Intent(context, CallForegroundService::class.java))
      true
    }
  }
}
