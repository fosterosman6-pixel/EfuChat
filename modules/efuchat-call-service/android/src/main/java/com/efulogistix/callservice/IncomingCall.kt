package com.efulogistix.callservice

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Person
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.net.Uri
import android.os.Build

/**
 * The ringing "incoming call" notification, posted by the phone itself when a call push arrives, so it
 * rings on the lock screen and with the app closed, like a normal phone call. It opens the call screen
 * full screen (screen locked) and has Answer / Decline buttons. It stops by itself after 45 seconds.
 */
object IncomingCall {
  private const val CHANNEL = "efuchat_incoming_calls"
  private const val TIMEOUT_MS = 45_000L

  private fun id(callId: String) = 0x5ca11 + (callId.hashCode() and 0xffff)

  private fun openIntent(context: Context, callId: String, action: String, code: Int): PendingIntent {
    val uri = Uri.parse("efuchat://call/$callId" + if (action.isEmpty()) "" else "?$action=1")
    val intent = Intent(Intent.ACTION_VIEW, uri).apply {
      setPackage(context.packageName)
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
      putExtra(EXTRA_CALL, true)
    }
    return PendingIntent.getActivity(context, id(callId) + code, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  private fun channel(context: Context, manager: NotificationManager) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    if (manager.getNotificationChannel(CHANNEL) != null) return
    val ch = NotificationChannel(CHANNEL, "Incoming calls (ringing)", NotificationManager.IMPORTANCE_HIGH)
    val res = context.resources.getIdentifier("efuchat_ring", "raw", context.packageName)
    val sound = if (res != 0) Uri.parse("android.resource://${context.packageName}/$res") else android.provider.Settings.System.DEFAULT_RINGTONE_URI
    ch.setSound(sound, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
    ch.enableVibration(true)
    ch.vibrationPattern = longArrayOf(0, 800, 800, 800, 800, 800)
    ch.lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    manager.createNotificationChannel(ch)
  }

  fun show(context: Context, callId: String, name: String, video: Boolean, callStyle: Boolean = true) {
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    channel(context, manager)
    val full = openIntent(context, callId, "", 0)
    val answer = openIntent(context, callId, "answer", 1)
    val decline = openIntent(context, callId, "decline", 2)
    val text = if (video) "Incoming video call" else "Incoming voice call"
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(context, CHANNEL) else @Suppress("DEPRECATION") Notification.Builder(context)
    builder
      .setSmallIcon(context.applicationInfo.icon)
      .setContentTitle(name)
      .setContentText(text)
      .setCategory(Notification.CATEGORY_CALL)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setAutoCancel(true)
      .setContentIntent(full)
      .setFullScreenIntent(full, true)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) builder.setTimeoutAfter(TIMEOUT_MS)
    if (callStyle && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      val person = Person.Builder().setName(name).setImportant(true).build()
      builder.setStyle(Notification.CallStyle.forIncomingCall(person, decline, answer))
    } else {
      @Suppress("DEPRECATION")
      builder.setPriority(Notification.PRIORITY_MAX)
      builder.addAction(Notification.Action.Builder(null, "Decline", decline).build())
      builder.addAction(Notification.Action.Builder(null, "Answer", answer).build())
    }
    val n = builder.build()
    n.flags = n.flags or Notification.FLAG_INSISTENT // keep ringing until answered, declined or timed out
    manager.notify(TAG, id(callId), n)
  }

  /** After a ring nobody answered: a quiet "Missed call" in place of the ringing one. Tap opens the app. */
  fun missed(context: Context, callId: String, name: String, text: String) {
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    val channel = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager.getNotificationChannel("messages") != null) "messages" else CHANNEL
    val open = PendingIntent.getActivity(
      context, id(callId) + 3,
      context.packageManager.getLaunchIntentForPackage(context.packageName) ?: Intent(),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(context, channel) else @Suppress("DEPRECATION") Notification.Builder(context)
    val n = builder
      .setSmallIcon(context.applicationInfo.icon)
      .setContentTitle(name)
      .setContentText(text)
      .setCategory(Notification.CATEGORY_MISSED_CALL)
      .setContentIntent(open)
      .setAutoCancel(true)
      .build()
    manager.notify(TAG, id(callId), n)
  }

  fun cancel(context: Context, callId: String) {
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    manager.cancel(TAG, id(callId))
  }

  const val TAG = "efuchat-call"
  const val EXTRA_CALL = "efuchat_incoming_call"
}
