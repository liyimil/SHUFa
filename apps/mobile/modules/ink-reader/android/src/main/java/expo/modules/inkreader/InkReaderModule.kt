package expo.modules.inkreader

import android.graphics.BitmapFactory
import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.chinese.ChineseTextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

class InkReaderModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("InkReader")
    AsyncFunction("read") { uri: String, promise: Promise ->
      try {
        val context = requireNotNull(appContext.reactContext)
        val root = File(context.filesDir, "calligraphy-artwork-draft-v1").canonicalFile
        val parsed = Uri.parse(uri)
        require(parsed.scheme == "file")
        val file = File(requireNotNull(parsed.path)).canonicalFile
        require(file.parentFile == root && file.name.startsWith("draft-") && file.isFile)
        val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.path, options)
        require(options.outWidth in 1..32768 && options.outWidth == options.outHeight)
        while (options.outWidth / options.inSampleSize.coerceAtLeast(1) > 1024) {
          options.inSampleSize = options.inSampleSize.coerceAtLeast(1) * 2
        }
        options.inJustDecodeBounds = false
        val bitmap = requireNotNull(BitmapFactory.decodeFile(file.path, options))
        val reader = TextRecognition.getClient(ChineseTextRecognizerOptions.Builder().build())
        try {
          reader.process(InputImage.fromBitmap(bitmap, 0)).addOnCompleteListener { task ->
            try {
              if (task.isSuccessful) {
                promise.resolve(task.result.text.trim().takeIf { it.length == 1 })
              } else {
                promise.reject("INK_READER", "Recognition failed", null)
              }
            } finally {
              reader.close()
              bitmap.recycle()
            }
          }
        } catch (e: Exception) {
          reader.close()
          bitmap.recycle()
          throw e
        }
      } catch (e: Exception) {
        promise.reject("INK_READER", "Local text recognition unavailable", null)
      }
    }
  }
}
