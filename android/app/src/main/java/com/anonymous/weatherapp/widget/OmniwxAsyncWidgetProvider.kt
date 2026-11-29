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
  protected fun deferWhileAppVisible(context: Context): Boolean {
    if (!OmniwxWidgetRuntime.isAppVisible(context)) return false
    OmniwxWidgetExecutor.cancelPendingWork()
    OmniwxWidgetScheduler.schedule(context)
    return true
  }

  override fun onReceive(context: Context, intent: Intent) {
    if (deferWhileAppVisible(context)) return
    val pendingResult = goAsync()
    OmniwxWidgetExecutor.execute(
      task = { super.onReceive(context, intent) },
      done = { pendingResult.finish() },
    )
  }
}
