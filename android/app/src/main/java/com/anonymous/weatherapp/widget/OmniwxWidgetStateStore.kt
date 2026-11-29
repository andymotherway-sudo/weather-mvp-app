package com.anonymous.weatherapp.widget

import android.content.Context
import android.util.AtomicFile
import org.json.JSONObject
import java.io.File

/**
 * Atomic handoff between the React Native app process and the isolated
 * launcher-widget process. SharedPreferences multi-process mode is deprecated
 * and can return stale values, while this file is read fresh for each widget job.
 */
object OmniwxWidgetStateStore {
  private const val FILE_NAME = "omniwx-widget-state.json"

  @Synchronized
  fun readString(context: Context, key: String): String? =
    read(context).optString(key, "").takeIf { it.isNotBlank() }

  @Synchronized
  fun writeString(context: Context, key: String, value: String?) {
    val state = read(context)
    if (value.isNullOrBlank()) state.remove(key) else state.put(key, value)
    write(context, state)
  }

  private fun read(context: Context): JSONObject {
    val file = AtomicFile(File(context.filesDir, FILE_NAME))
    val input = runCatching { file.openRead() }.getOrNull() ?: return JSONObject()
    return input.use { stream ->
      runCatching { JSONObject(stream.bufferedReader().readText()) }.getOrDefault(JSONObject())
    }
  }

  private fun write(context: Context, state: JSONObject) {
    val file = AtomicFile(File(context.filesDir, FILE_NAME))
    var output: java.io.FileOutputStream? = null
    try {
      output = file.startWrite()
      output.write(state.toString().toByteArray(Charsets.UTF_8))
      file.finishWrite(output)
      output = null
    } catch (error: Exception) {
      output?.let { file.failWrite(it) }
      throw error
    }
  }
}
