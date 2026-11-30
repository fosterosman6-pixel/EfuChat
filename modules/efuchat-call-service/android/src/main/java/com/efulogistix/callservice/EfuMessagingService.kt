package com.efulogistix.callservice

import com.google.firebase.messaging.RemoteMessage
import expo.modules.notifications.service.ExpoFirebaseMessagingService

/**
 * Receives pushes before expo-notifications does. A call ring is shown by the phone itself as a ringing,
 * full-screen call notification (works with the app closed and the screen locked); everything else goes
 * on to expo-notifications as before.
 */
class EfuMessagingService : ExpoFirebaseMessagingService() {
  override fun onMessageReceived(remoteMessage: RemoteMessage) {
    val data = remoteMessage.data
    val callId = data["callId"]
    if (data["kind"] == "call_ring" && !callId.isNullOrEmpty()) {
      val name = data["fromName"] ?: "EfuChat"
      val video = data["callKind"] == "video"
      try {
        IncomingCall.show(applicationContext, callId, name, video)
      } catch (e: Exception) {
        // Some phones refuse the call style; ring with a plain notification with Answer / Decline instead.
        try {
          IncomingCall.show(applicationContext, callId, name, video, callStyle = false)
        } catch (e2: Exception) {}
      }
      return
    }
    if (data["kind"] == "call_end" && !callId.isNullOrEmpty()) {
      try {
        IncomingCall.cancel(applicationContext, callId)
        if (data["missed"] == "1") IncomingCall.missed(applicationContext, callId, data["fromName"] ?: "EfuChat", data["body"] ?: "Missed call")
      } catch (e: Exception) {}
    }
    super.onMessageReceived(remoteMessage)
  }
}
