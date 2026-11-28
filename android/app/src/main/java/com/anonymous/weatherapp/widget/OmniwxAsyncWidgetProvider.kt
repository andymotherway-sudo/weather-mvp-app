package com.anonymous.weatherapp.widget

import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent

/**
 * Keeps the process alive until an asynchronous widget refresh has completed.
 * AppWidgetProvider otherwise returns from its broadcast before its worker can
 * read the shared cache or publish the RemoteViews update.
 */
abstract class OmniwxAsyncWidgetProvider : AppWidgetProvider() {
  override fun onReceive(context: Context, intent: Intent) {
    val pendingResult = goAsync()
    OmniwxWidgetExecutor.execute(
      task = { super.onReceive(context, intent) },
      done = { pendingResult.finish() },
    )
  }
}
