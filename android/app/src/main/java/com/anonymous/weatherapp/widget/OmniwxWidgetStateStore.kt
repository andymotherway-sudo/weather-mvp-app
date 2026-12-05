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
  private const val LEGACY_FILE_NAME = "omniwx-widget-state.json"

  @Synchronized
  fun readString(context: Context, key: String): String? {
    // Each value has its own atomic file. A single shared JSON document made
    // writes individually safe but allowed the app and widget processes to
    // overwrite each other's keys during a refresh.
    read(fileFor(context, key)).optString(key, "").takeIf { it.isNotBlank() }?.let { return it }
    return read(File(context.filesDir, LEGACY_FILE_NAME)).optString(key, "").takeIf { it.isNotBlank() }
  }

  @Synchronized
  fun writeString(context: Context, key: String, value: String?) {
    val state = JSONObject()
    if (!value.isNullOrBlank()) state.put(key, value)
    write(fileFor(context, key), state)
  }

  private fun fileFor(context: Context, key: String): File {
    val safeKey = key.replace(Regex("[^A-Za-z0-9._-]"), "_")
    return File(context.filesDir, "omniwx-widget-state-$safeKey.json")
  }

  private fun read(target: File): JSONObject {
    val file = AtomicFile(target)
    val input = runCatching { file.openRead() }.getOrNull() ?: return JSONObject()
    return input.use { stream ->
      runCatching { JSONObject(stream.bufferedReader().readText()) }.getOrDefault(JSONObject())
    }
  }

  private fun write(target: File, state: JSONObject) {
    val file = AtomicFile(target)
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
