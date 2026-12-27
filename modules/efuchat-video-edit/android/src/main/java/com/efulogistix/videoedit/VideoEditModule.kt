package com.efulogistix.videoedit

import android.content.Context
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.media3.common.Effect
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.Brightness
import androidx.media3.effect.Contrast
import androidx.media3.effect.Crop
import androidx.media3.effect.HslAdjustment
import androidx.media3.effect.Presentation
import androidx.media3.effect.RgbAdjustment
import androidx.media3.effect.RgbFilter
import androidx.media3.effect.ScaleAndRotateTransformation
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.ProgressHolder
import androidx.media3.transformer.Transformer
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Edits a video on the phone before it is uploaded: keep a part (trim), cut a frame (crop), turn it (rotate),
 * colour it (filter). The result is a new MP4 in the app cache, at most 1280 px on its long side.
 */
@UnstableApi
class VideoEditModule : Module() {
  private val main = Handler(Looper.getMainLooper())
  private var running: Transformer? = null

  override fun definition() = ModuleDefinition {
    Name("EfuchatVideoEdit")
    Events("onProgress")

    /** Size as shown (rotation applied), rotation and length of a video. */
    AsyncFunction("info") { uri: String ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      val r = MediaMetadataRetriever()
      try {
        r.setDataSource(context, Uri.parse(uri))
        val w = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
        val h = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
        val rot = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
        val ms = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
        val turned = rot == 90 || rot == 270
        mapOf("width" to if (turned) h else w, "height" to if (turned) w else h, "rotation" to rot, "durationMs" to ms)
      } finally {
        r.release()
      }
    }

    /**
     * options: startMs, endMs (trim); crop {left, top, right, bottom} as 0..1 of the picture as shown;
     * rotate (0/90/180/270, clockwise); filter (normal, bright, warm, cool, mono, vivid, fade, night).
     */
    AsyncFunction("edit") { uri: String, options: Map<String, Any?>, promise: Promise ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      main.post {
        try {
          start(context, uri, options, promise)
        } catch (e: Exception) {
          promise.reject("ERR_EDIT", e.message ?: "Could not edit the video", e)
        }
      }
    }

    Function("cancel") {
      main.post { running?.cancel(); running = null }
      true
    }
  }

  private fun num(o: Map<String, Any?>, k: String) = (o[k] as? Number)?.toDouble()

  private fun start(context: Context, uri: String, o: Map<String, Any?>, promise: Promise) {
    // Picture size as shown, to keep the result at most 1280 px on its long side.
    var w = 0
    var h = 0
    MediaMetadataRetriever().apply {
      try {
        setDataSource(context, Uri.parse(uri))
        val vw = extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
        val vh = extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
        val rot = extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
        if (rot == 90 || rot == 270) { w = vh; h = vw } else { w = vw; h = vh }
      } finally {
        release()
      }
    }

    val item = MediaItem.Builder().setUri(Uri.parse(uri))
    val startMs = num(o, "startMs")?.toLong() ?: 0L
    val endMs = num(o, "endMs")?.toLong()
    if (startMs > 0 || endMs != null) {
      val clip = MediaItem.ClippingConfiguration.Builder().setStartPositionMs(startMs)
      if (endMs != null && endMs > startMs) clip.setEndPositionMs(endMs)
      item.setClippingConfiguration(clip.build())
    }

    val effects = mutableListOf<Effect>()
    @Suppress("UNCHECKED_CAST")
    val crop = o["crop"] as? Map<String, Any?>
    if (crop != null) {
      val l = (num(crop, "left") ?: 0.0).coerceIn(0.0, 1.0)
      val t = (num(crop, "top") ?: 0.0).coerceIn(0.0, 1.0)
      val r = (num(crop, "right") ?: 1.0).coerceIn(0.0, 1.0)
      val b = (num(crop, "bottom") ?: 1.0).coerceIn(0.0, 1.0)
      if (r - l > 0.05 && b - t > 0.05 && (l > 0.001 || t > 0.001 || r < 0.999 || b < 0.999)) {
        // Crop takes -1..1 with y pointing up.
        effects.add(Crop((l * 2 - 1).toFloat(), (r * 2 - 1).toFloat(), (1 - b * 2).toFloat(), (1 - t * 2).toFloat()))
        w = (w * (r - l)).roundToInt()
        h = (h * (b - t)).roundToInt()
      }
    }
    // A phone recording can carry a turn in its file (rotation tag). Bake it into the picture so the saved video plays upright everywhere.
    val sourceTurn = run {
      val r = MediaMetadataRetriever()
      try { r.setDataSource(context, Uri.parse(uri)); r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0 } catch (e: Exception) { 0 } finally { r.release() }
    }
    val turn = ((sourceTurn % 360) + 360) % 360
    if (turn != 0) {
      effects.add(ScaleAndRotateTransformation.Builder().setRotationDegrees((360 - turn).toFloat()).build())
      if (turn == 90 || turn == 270) { val x = w; w = h; h = x }
    }
    val rotate = ((num(o, "rotate") ?: 0.0).toInt() % 360 + 360) % 360
    if (rotate != 0) {
      // Media3 turns counter-clockwise for positive degrees; the app means clockwise.
      effects.add(ScaleAndRotateTransformation.Builder().setRotationDegrees((360 - rotate).toFloat()).build())
      if (rotate == 90 || rotate == 270) { val x = w; w = h; h = x }
    }
    when (o["filter"] as? String) {
      "bright" -> effects.add(Brightness(0.12f))
      "warm" -> effects.add(RgbAdjustment.Builder().setRedScale(1.12f).setGreenScale(1.02f).setBlueScale(0.84f).build())
      "cool" -> effects.add(RgbAdjustment.Builder().setRedScale(0.88f).setGreenScale(1.0f).setBlueScale(1.14f).build())
      "mono" -> effects.add(RgbFilter.createGrayscaleFilter())
      "vivid" -> { effects.add(HslAdjustment.Builder().adjustSaturation(35f).build()); effects.add(Contrast(0.15f)) }
      "fade" -> { effects.add(Contrast(-0.25f)); effects.add(Brightness(0.06f)) }
      "night" -> { effects.add(RgbAdjustment.Builder().setRedScale(0.85f).setGreenScale(0.95f).setBlueScale(1.18f).build()); effects.add(Brightness(-0.08f)) }
    }
    val long = max(w, h)
    if (long > 1280 && w > 0 && h > 0) {
      val k = 1280.0 / long
      val ow = ((w * k).roundToInt() / 2) * 2
      val oh = ((h * k).roundToInt() / 2) * 2
      effects.add(Presentation.createForWidthAndHeight(ow, oh, Presentation.LAYOUT_SCALE_TO_FIT))
    }

    val edited = EditedMediaItem.Builder(item.build()).setEffects(Effects(listOf(), effects)).build()
    val out = File(context.cacheDir, "efuchat-edit-${System.currentTimeMillis()}.mp4")
    val holder = ProgressHolder()
    var done = false
    val transformer = Transformer.Builder(context)
      .setVideoMimeType(MimeTypes.VIDEO_H264)
      .setAudioMimeType(MimeTypes.AUDIO_AAC)
      .addListener(object : Transformer.Listener {
        override fun onCompleted(composition: Composition, exportResult: ExportResult) {
          done = true
          running = null
          promise.resolve(Uri.fromFile(out).toString())
        }

        override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
          done = true
          running = null
          out.delete()
          promise.reject("ERR_EDIT", exportException.message ?: "Could not edit the video", exportException)
        }
      })
      .build()
    running = transformer
    transformer.start(edited, out.absolutePath)
    val tick = object : Runnable {
      override fun run() {
        if (done || running !== transformer) return
        if (transformer.getProgress(holder) == Transformer.PROGRESS_STATE_AVAILABLE) {
          sendEvent("onProgress", mapOf("progress" to holder.progress / 100.0))
        }
        main.postDelayed(this, 300)
      }
    }
    main.postDelayed(tick, 300)
  }
}
